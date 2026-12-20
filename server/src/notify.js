import { randomUUID } from 'node:crypto'
import { DEFAULT_TIMEZONE, getDashboardStats, isValidTimezone } from './dashboard.js'

export const ALERT_RETENTION_DAYS = 30
export const ALERT_TTL_MS = ALERT_RETENTION_DAYS * 86400000
export const DEFAULT_MAX_PER_MINUTE = 20

export const DEFAULT_ALERTS = {
  phone: '',
  dailySummaryTime: '21:00',
  events: {
    newOrder: true,
    callWaiter: true,
    requestBill: true,
    lowStock: true,
    dailySummary: false,
  },
}

export const maskPhone = (phone = '') => {
  const s = String(phone || '').trim()
  if (!s) return ''
  if (s.length <= 4) return '••••'
  return `${s.slice(0, 3)}${'•'.repeat(Math.max(4, s.length - 7))}${s.slice(-4)}`
}

export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')

export function createMockProvider(db) {
  return {
    name: 'mock',
    async send({ restaurantId, type, to, message, dedupeKey, now }) {
      const doc = {
        id: randomUUID(),
        restaurantId,
        type,
        channel: 'whatsapp',
        to: maskPhone(to),
        message: String(message).slice(0, 240),
        status: 'mock_sent',
        simulated: true,
        notice: 'Simulated: not sent to WhatsApp',
        ...(dedupeKey ? { dedupeKey } : {}),
        createdAt: now,
        expiresAt: new Date(now + ALERT_TTL_MS),
      }
      await db.collection('notifications').insertOne(doc)
      return doc
    },
  }
}

export function createNotifier(db, cfg, adapters = {}) {
  const provider =
    adapters.notifyProvider !== undefined
      ? adapters.notifyProvider
      : cfg.NOTIFY_PROVIDER === 'off'
        ? null
        : createMockProvider(db)
  const maxPerMinute = adapters.alertMaxPerMinute ?? cfg.ALERT_RATE_LIMIT_PER_MIN ?? DEFAULT_MAX_PER_MINUTE
  const log = adapters.log || console.warn
  const notifications = db.collection('notifications')
  const rateLimits = db.collection('alert_rate_limits')

  async function prune(now = Date.now()) {
    await notifications.deleteMany({ createdAt: { $lt: now - ALERT_TTL_MS } })
  }

  async function consumeRateLimit(restaurantId, type, now) {
    const minute = Math.floor(now / 60000)
    const key = `${restaurantId}:${minute}`
    try {
      await rateLimits.updateOne(
        { _id: key, count: { $lt: maxPerMinute } },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now + 120000) } },
        { upsert: true },
      )
      return true
    } catch (e) {
      if (e.code !== 11000) throw e
      const updated = await rateLimits.findOneAndUpdate(
        { _id: key },
        { $inc: { dropped: 1 } },
        { returnDocument: 'after' },
      )
      const rec = updated?.value ?? updated
      log('Alert dropped by per-minute rate limit', {
        restaurantId,
        type,
        dropped: rec?.dropped || 1,
      })
      return false
    }
  }

  async function notify({ shop, type, message, eventKey = null, now = Date.now(), isTest = false }) {
    try {
      if (!provider) return { ok: false, reason: 'provider_off' }
      const phone = shop?.alerts?.phone
      if (!phone) return { ok: false, reason: 'no_phone' }
      if (!isTest && !shop?.alerts?.events?.[type]) return { ok: false, reason: 'disabled' }

      const dedupeKey = eventKey ? `${shop._id}:${eventKey}` : null
      if (dedupeKey && (await notifications.findOne({ dedupeKey }))) {
        return { ok: false, reason: 'duplicate' }
      }
      if (!(await consumeRateLimit(shop._id, type, now))) {
        return { ok: false, reason: 'rate_limited' }
      }

      const record = await provider.send({
        restaurantId: shop._id,
        type,
        to: phone,
        message,
        dedupeKey,
        now,
      })
      return { ok: true, record }
    } catch (e) {
      if (e?.code === 11000) return { ok: false, reason: 'duplicate' }
      log('Alert delivery failed', { restaurantId: shop?._id, type, error: e?.message || 'unknown' })
      return { ok: false, reason: 'error' }
    }
  }

  return {
    providerName: provider?.name || 'off',
    notify,
    prune,
  }
}

export function localClock(timeZone = DEFAULT_TIMEZONE, now = Date.now()) {
  const tz = isValidTimezone(timeZone) ? timeZone : DEFAULT_TIMEZONE
  const d = new Date(now)
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  )
  const hh = parts.hour === '24' ? '00' : parts.hour
  return { timezone: tz, date, hhmm: `${hh}:${parts.minute}` }
}

/**
 * Checks all shops with daily summaries enabled. Sends once per local date once local time
 * has reached `alerts.dailySummaryTime` (including recovery on startup if the server was down).
 */
export async function runDailySummaries(db, notifier, now = Date.now()) {
  if (!notifier || notifier.providerName === 'off') return 0
  const shops = await db
    .collection('restaurants')
    .find({
      'alerts.phone': { $type: 'string', $ne: '' },
      'alerts.events.dailySummary': true,
    })
    .toArray()

  let sent = 0
  for (const shop of shops) {
    try {
      const { date, hhmm } = localClock(shop.timezone || DEFAULT_TIMEZONE, now)
      const target = shop.alerts?.dailySummaryTime || DEFAULT_ALERTS.dailySummaryTime
      if (hhmm < target) continue
      const eventKey = `summary:${date}`
      const dedupeKey = `${shop._id}:${eventKey}`
      if (await db.collection('notifications').findOne({ dedupeKey })) continue
      const stats = await getDashboardStats(db, shop, { days: 1, now })
      const res = await notifier.notify({
        shop,
        type: 'dailySummary',
        eventKey,
        now,
        message: `Daily summary (${date}): ${stats.summary.ordersToday} orders, ${inr(stats.summary.revenueToday)} revenue.`,
      })
      if (res.ok) sent++
    } catch {
      // Never throw from summary sweep.
    }
  }
  return sent
}
