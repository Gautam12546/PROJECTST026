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

export const DEFAULT_PAYMENT_METHODS = {
  online: true,
  upiWhatsapp: false,
  counter: true,
}

export const maskPhone = (phone = '') => {
  const s = String(phone || '').trim()
  if (!s) return ''
  if (s.length <= 4) return '••••'
  return `${s.slice(0, 3)}${'•'.repeat(Math.max(4, s.length - 7))}${s.slice(-4)}`
}

export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')

export const formatAmount2 = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2)

/**
 * Normalizes Indian 10-digit mobile numbers (`6-9XXXXXXXXX` or leading `0`) to `+91...`
 * and accepts `+country` international numbers in E.164 (`+[1-9]XXXXXX...`, 8–15 digits).
 * Returns null if invalid.
 */
export function normalizeCustomerPhone(raw = '') {
  const compact = String(raw || '').trim().replace(/[\s\-().]/g, '')
  if (!compact) return null
  if (/^0?[6-9]\d{9}$/.test(compact)) {
    const ten = compact.startsWith('0') ? compact.slice(1) : compact
    return `+91${ten}`
  }
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact
  return null
}

export function buildWhatsappLink(phoneE164 = '', text = '') {
  const digits = String(phoneE164 || '').replace(/\D/g, '')
  if (!digits) return ''
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(text || ''))}`
}

export function buildUpiLink({ upiId, shopName, orderId, total }) {
  const shortCode = `#${String(orderId || '').slice(-4).toUpperCase()}`
  const amount = formatAmount2(total)
  const note = `Order ${shortCode} at ${String(shopName || 'Restaurant').trim()}`
  return (
    `upi://pay?pa=${encodeURIComponent(String(upiId || '').trim())}` +
    `&pn=${encodeURIComponent(String(shopName || 'Restaurant').trim())}` +
    `&am=${encodeURIComponent(amount)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(note)}`
  )
}

export function buildUpiProofWhatsappText({ shopName, orderId, total }) {
  const shortCode = `#${String(orderId || '').slice(-4).toUpperCase()}`
  return `Hi ${String(shopName || 'Restaurant').trim()}, I paid Rs. ${formatAmount2(total)} via UPI for order ${shortCode}. Please confirm my payment.`
}

export function buildReceiptText({ shopName, order }) {
  const shortCode = `#${String(order?.id || '').slice(-4).toUpperCase()}`
  const items = (order?.items || []).map((i) => `${i.qty} x ${i.name} (Rs. ${formatAmount2(Number(i.qty || 1) * Number(i.price || 0))})`).join('\n')
  const tax = formatAmount2(order?.tax ?? 0)
  const total = formatAmount2(order?.total ?? 0)
  const payLabel =
    order?.payment === 'online'
      ? 'Paid online'
      : order?.payment === 'upi_whatsapp'
        ? 'Paid via UPI'
        : order?.payment === 'table'
          ? 'Pay at table'
          : 'Pay at counter'
  const ts = new Date(order?.confirmedAt || order?.paidAt || order?.createdAt || Date.now()).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return [
    `Receipt - ${String(shopName || order?.restaurantName || 'Restaurant').trim()}`,
    `Order ${shortCode}`,
    ...(items ? ['', items, ''] : []),
    `Tax: Rs. ${tax}`,
    `Total: Rs. ${total}`,
    `Payment: ${payLabel}${order?.paymentRef ? ` (Ref: ${order.paymentRef})` : ''}`,
    `Time: ${ts}`,
  ].join('\n')
}

export function createWhatsappProvider(cfg = {}, adapters = {}) {
  if (adapters.whatsappProvider) return adapters.whatsappProvider
  const mode = cfg.WHATSAPP_PROVIDER || 'click_to_chat'
  return {
    mode,
    buildProofLink({ whatsappPhone, shopName, orderId, total }) {
      if (mode === 'off') return ''
      return buildWhatsappLink(whatsappPhone, buildUpiProofWhatsappText({ shopName, orderId, total }))
    },
    buildReceiptLink({ shopName, order }) {
      if (mode === 'off' || !order?.customerPhone) return ''
      return buildWhatsappLink(order.customerPhone, buildReceiptText({ shopName, order }))
    },
    async send({ to, text }) {
      // Placeholder for future WhatsApp Business API delivery without changing route handlers.
      return { ok: true, mode, link: buildWhatsappLink(to, text) }
    },
  }
}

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

  const whatsapp = createWhatsappProvider(cfg, adapters)

  return {
    providerName: provider?.name || 'off',
    whatsapp,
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
