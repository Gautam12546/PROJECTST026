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
    async fetchPayment(paymentId) {
      const res = await call('/payments/' + encodeURIComponent(paymentId))
      if (!res.ok) throw Object.assign(new Error('Razorpay could not confirm the payment'), { status: res.status })
      return res.json()
    },
    async capturePayment(paymentId, amount) {
      const res = await call('/payments/' + encodeURIComponent(paymentId) + '/capture', {
        method: 'POST',
        body: JSON.stringify({ amount, currency: 'INR' }),
      })
      if (!res.ok) throw Object.assign(new Error('Razorpay could not capture the payment'), { status: res.status })
      return res.json()
    },
    async fetchOrderPayments(orderId) {
      const res = await call('/orders/' + encodeURIComponent(orderId) + '/payments')
      if (!res.ok) throw Object.assign(new Error('Razorpay could not reconcile this order'), { status: res.status })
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

/** Extends the plan by one period and applies each owner payment order once. */
export async function activate(db, cfg, shopId, ownerId, orderId, paymentId) {
  const shops = db.collection('restaurants')
  for (let attempt = 0; attempt < 10; attempt++) {
    const shop = await shops.findOne({ _id: shopId })
    if (!shop || String(shop.ownerId) !== String(ownerId)) return null
    const applied = shop.plan?.appliedOrderIds || []
    if (
      applied.includes(orderId) ||
      shop.plan?.lastOrderId === orderId ||
      shop.plan?.lastPaymentId === orderId
    )
      return shop.plan?.paidUntil || null

    const now = Date.now()
    const previousUntil = shop.plan?.paidUntil
    const paidUntil = Math.max(now, previousUntil || 0) + cfg.PLAN_PERIOD_DAYS * DAY
    const filter = {
      _id: shopId,
      ownerId,
      'plan.appliedOrderIds': { $ne: orderId },
      'plan.lastOrderId': { $ne: orderId },
      'plan.lastPaymentId': { $ne: orderId },
      'plan.paidUntil': previousUntil === undefined ? { $exists: false } : previousUntil,
    }
    const update = await shops.updateOne(
      filter,
      {
        $set: {
          'plan.paidUntil': paidUntil,
          'plan.lastPaymentId': paymentId,
          'plan.lastOrderId': orderId,
          'plan.paidAt': now,
        },
        $addToSet: { 'plan.appliedOrderIds': orderId },
      },
    )
    if (update.matchedCount) return paidUntil
  }
  throw new Error('Could not apply the subscription payment after concurrent updates.')
}

/** Marks only a captured, correctly-associated payment as paid, then extends the plan once. */
export async function settle(db, cfg, orderId, gatewayPaymentId, proof = {}) {
  const payments = db.collection('payments')
  const record = await payments.findOne({ _id: orderId })
  if (!record || record.mode !== cfg.PAYMENT_MODE) return null
  if (record.mode === 'mock') {
    if (cfg.PAYMENT_MODE !== 'mock') return null
  } else if (
    !gatewayPaymentId ||
    proof.order_id !== orderId ||
    proof.amount !== record.amount ||
    proof.currency !== 'INR' ||
    proof.status !== 'captured'
  ) {
    return null
  }

  if (record.status === 'created' || record.status === 'pending') {
    const claimed = await payments.updateOne(
      { _id: orderId, status: { $in: ['created', 'pending'] } },
      {
        $set: {
          status: 'paid',
          paidAt: Date.now(),
          gatewayPaymentId: gatewayPaymentId || orderId,
          activationVersion: 1,
        },
      },
    )
    if (!claimed.matchedCount) {
      const current = await payments.findOne({ _id: orderId })
      if (current?.status !== 'paid' || current.gatewayPaymentId !== (gatewayPaymentId || orderId)) return null
    }
  } else if (record.status !== 'paid' || record.gatewayPaymentId !== (gatewayPaymentId || orderId)) {
    return null
  }

  return activate(db, cfg, record.restaurantId, record.ownerId, orderId, gatewayPaymentId || orderId)
}

export async function migrateSubscriptionPayments(db) {
  const payments = db.collection('payments')
  const legacy = await payments.find({ status: 'paid', activationVersion: { $exists: false } }).toArray()
  const orderIds = new Map()
  for (const payment of legacy) {
    const key = String(payment.restaurantId)
    if (!orderIds.has(key)) orderIds.set(key, { restaurantId: payment.restaurantId, ids: [] })
    orderIds.get(key).ids.push(payment._id)
  }
  for (const { restaurantId, ids } of orderIds.values()) {
    await db.collection('restaurants').updateOne(
      { _id: restaurantId },
      { $addToSet: { 'plan.appliedOrderIds': { $each: ids } } },
    )
    await payments.updateMany({ _id: { $in: ids } }, { $set: { activationVersion: 0 } })
  }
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
    if (['payment.captured', 'order.paid'].includes(event) && entity?.order_id && entity?.id)
      await settle(db, cfg, entity.order_id, entity.id, entity)
    res.sendStatus(200)
  })

  const shop = Router({ mergeParams: true })
  shop.use(restrict(), shopLoader(db), manage)

  shop.get('/', async (req, res) => {
    res.json({
      ...plan(),
      status: planStatus(req.shop),
      paidUntil: req.shop.plan?.paidUntil || null,
      activatedAt: req.shop.plan?.paidAt || null,
      paymentReference: req.shop.plan?.lastPaymentId || null,
    })
  })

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
          notes: { restaurant: req.shop.slug, restaurantId: String(req.shop._id), ownerId: String(req.user._id) },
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
      status: 'pending',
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

  shop.post('/failed', async (req, res) => {
    const b = z
      .object({
        orderId: z.string().min(1).max(80),
        status: z.enum(['failed', 'cancelled']),
      })
      .strict()
      .parse(req.body)
    await payments.updateOne(
      {
        _id: b.orderId,
        restaurantId: req.shop._id,
        ownerId: req.user._id,
        status: { $in: ['created', 'pending'] },
      },
      { $set: { status: b.status, updatedAt: Date.now() } },
    )
    res.sendStatus(204)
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
    const record = await payments.findOne({ _id: b.orderId, restaurantId: req.shop._id, ownerId: req.user._id })
    if (!record) fail(404, 'Payment not found.')
    if (record.status !== 'paid') {
      if (!['created', 'pending'].includes(record.status)) fail(409, 'This payment is no longer pending. Start a new payment attempt.')
      if (record.mode === 'mock') {
        if (cfg.PAYMENT_MODE !== 'mock') fail(400, 'Payment could not be verified.')
        await settle(db, cfg, b.orderId)
      } else {
        const signed = Boolean(
          b.paymentId &&
            b.signature &&
            cfg.PAYMENT_MODE === 'razorpay' &&
            checkoutSignatureOk(cfg.RAZORPAY_KEY_SECRET, b.orderId, b.paymentId, b.signature),
        )
        if (!signed) fail(400, 'Payment could not be verified. If money was deducted it will be applied shortly.')
        let payment
        try {
          payment = await gateway().fetchPayment(b.paymentId)
        } catch (e) {
          console.error('Payment verification failed', e.status || '', e.message)
          fail(502, 'Razorpay could not confirm the payment yet. Please retry verification shortly.')
        }
        const applied = await settle(db, cfg, b.orderId, b.paymentId, payment)
        if (!applied) fail(400, 'Razorpay has not confirmed a captured payment for this order.')
      }
    }
    const fresh = await db.collection('restaurants').findOne({ _id: req.shop._id })
    res.json({ status: planStatus(fresh), paidUntil: fresh.plan?.paidUntil || null })
  })

  r.use('/restaurants/:slug/subscription', shop)
  return r
}
