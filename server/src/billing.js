import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { fail, restrict } from './config.js'
import { manage, planStatus, shopLoader } from './tenant.js'

const DAY = 86400000

export const hmac = (secret, text) => createHmac('sha256', secret).update(text).digest('hex')
export function safeEqual(a = '', b = '') {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}
/** Razorpay Checkout signs "order_id|payment_id" with the key secret. */
export const checkoutSignatureOk = (secret, orderId, paymentId, signature) =>
  safeEqual(hmac(secret, `${orderId}|${paymentId}`), signature)

/** Minimal Razorpay REST client (Orders API) for one set of keys. Replaceable in tests. */
export function razorpayClient({ keyId, keySecret }) {
  const headers = { Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64') }
  const call = (path, init = {}) =>
    fetch('https://api.razorpay.com/v1' + path, {
      ...init,
      headers: { ...headers, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(15000),
    })
  return {
    async createOrder({ amount, receipt, notes }) {
      const res = await call('/orders', { method: 'POST', body: JSON.stringify({ amount, currency: 'INR', receipt, notes }) })
      if (!res.ok) throw Object.assign(new Error('Razorpay refused the order'), { status: res.status })
      return res.json()
    },
    /** true when Razorpay accepts these keys, false when it rejects them. */
    async ping() {
      const res = await call('/orders?count=1')
      if (res.status === 401) return false
      if (!res.ok) throw Object.assign(new Error('Razorpay is not reachable'), { status: res.status })
      return true
    },
  }
}
/** Client for a restaurant's own keys (or the platform's), honouring a test double passed as adapters.razorpayFor. */
export const gatewayFor = (adapters, keyId, keySecret) =>
  adapters.razorpayFor ? adapters.razorpayFor(keyId, keySecret) : razorpayClient({ keyId, keySecret })

/** Extends the plan by one period, counted from the later of now and the current paid-until date. */
export async function activate(db, cfg, shopId, paymentId) {
  const shops = db.collection('restaurants')
  const shop = await shops.findOne({ _id: shopId })
  const now = Date.now()
  const from = Math.max(now, shop.plan?.paidUntil || 0)
  const paidUntil = from + cfg.PLAN_PERIOD_DAYS * DAY
  await shops.updateOne({ _id: shopId }, { $set: { plan: { paidUntil, lastPaymentId: paymentId, paidAt: now } } })
  return paidUntil
}

/** Marks the payment paid exactly once and extends the plan. Safe to call twice (client verify + webhook). */
export async function settle(db, cfg, orderId, gatewayPaymentId) {
  const payments = db.collection('payments')
  const claimed = await payments.findOneAndUpdate(
    { _id: orderId, status: 'created' },
    { $set: { status: 'paid', paidAt: Date.now(), gatewayPaymentId: gatewayPaymentId || null } },
  )
  const record = claimed?.value ?? claimed
  if (!record || record.status !== 'created') return null
  return activate(db, cfg, record.restaurantId, orderId)
}

export function billing(db, cfg, adapters = {}) {
  const r = Router()
  const payments = db.collection('payments')
  const gateway = () => adapters.razorpay || razorpayClient({ keyId: cfg.RAZORPAY_KEY_ID, keySecret: cfg.RAZORPAY_KEY_SECRET })
  const plan = () => ({
    priceInr: cfg.PLAN_PRICE_INR,
    periodDays: cfg.PLAN_PERIOD_DAYS,
    mode: cfg.PAYMENT_MODE,
  })

  r.get('/plan', rateLimit({ windowMs: 60000, limit: 120, standardHeaders: true, legacyHeaders: false }), (_req, res) => res.json(plan()))

  // Razorpay calls this when a payment is captured, which covers a customer who closes the tab after paying.
  r.post('/billing/webhook', async (req, res) => {
    if (cfg.PAYMENT_MODE !== 'razorpay' || !cfg.RAZORPAY_WEBHOOK_SECRET) return res.sendStatus(404)
    const given = req.headers['x-razorpay-signature']
    if (!req.rawBody || !safeEqual(hmac(cfg.RAZORPAY_WEBHOOK_SECRET, req.rawBody), given)) return res.sendStatus(400)
    const event = req.body?.event
    const entity = req.body?.payload?.payment?.entity
    if (['payment.captured', 'order.paid'].includes(event) && entity?.order_id)
      await settle(db, cfg, entity.order_id, entity.id)
    res.sendStatus(200)
  })

  const shop = Router({ mergeParams: true })
  shop.use(restrict(), shopLoader(db), manage)

  shop.post('/', async (req, res) => {
    if (cfg.PAYMENT_MODE === 'off')
      fail(503, 'Payments are not set up on this server yet. The platform owner must add Razorpay keys.')
    const amount = cfg.PLAN_PRICE_INR * 100
    const orderId = cfg.PAYMENT_MODE === 'mock' ? 'mock_' + randomUUID() : null
    let remote = null
    if (cfg.PAYMENT_MODE === 'razorpay') {
      try {
        remote = await gateway().createOrder({
          amount,
          receipt: 'shop_' + req.shop.slug.slice(0, 30) + '_' + Date.now().toString(36),
          notes: { restaurant: req.shop.slug },
        })
      } catch (e) {
        console.error('Payment order failed', e.status || '', e.message)
        fail(502, 'The payment service is not reachable. Please try again.')
      }
    }
    const id = orderId || remote.id
    await payments.insertOne({
      _id: id,
      restaurantId: req.shop._id,
      ownerId: req.user._id,
      amount,
      mode: cfg.PAYMENT_MODE,
      status: 'created',
      createdAt: Date.now(),
    })
    res.status(201).json({
      mode: cfg.PAYMENT_MODE,
      orderId: id,
      amount,
      currency: 'INR',
      keyId: cfg.PAYMENT_MODE === 'razorpay' ? cfg.RAZORPAY_KEY_ID : undefined,
    })
  })

  shop.post('/verify', async (req, res) => {
    const b = z
      .object({
        orderId: z.string().min(1).max(80),
        paymentId: z.string().max(80).optional(),
        signature: z.string().max(200).optional(),
      })
      .strict()
      .parse(req.body)
    const record = await payments.findOne({ _id: b.orderId, restaurantId: req.shop._id })
    if (!record) fail(404, 'Payment not found.')
    if (record.status === 'created') {
      const proven =
        record.mode === 'mock'
          ? cfg.PAYMENT_MODE === 'mock'
          : cfg.PAYMENT_MODE === 'razorpay' &&
            Boolean(b.paymentId && b.signature) &&
            checkoutSignatureOk(cfg.RAZORPAY_KEY_SECRET, b.orderId, b.paymentId, b.signature)
      if (!proven) fail(400, 'Payment could not be verified. If money was deducted it will be applied shortly.')
      await settle(db, cfg, b.orderId, b.paymentId)
    }
    const fresh = await db.collection('restaurants').findOne({ _id: req.shop._id })
    res.json({ status: planStatus(fresh), paidUntil: fresh.plan?.paidUntil || null })
  })

  r.use('/restaurants/:slug/subscription', shop)
  return r
}
