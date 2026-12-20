import { Router } from 'express'
import { z } from 'zod'
import { id, fail } from './config.js'
import { gatewayFor, checkoutSignatureOk, hmac, safeEqual } from './billing.js'
import { seal, unseal } from './secrets.js'
import { inr } from './notify.js'
import { expirePendingOrders } from './stock.js'
import { manage, requireActiveSubscription, requireShopPermission, shopLoader } from './tenant.js'
import { guestOrderAuthorized, orderActorFilter } from './guest.js'

/**
 * Guests' online payments. Each restaurant connects ITS OWN Razorpay account, and every order is created
 * with that restaurant's keys, so the money settles in that restaurant's account and nowhere else.
 * The platform never receives or holds guests' money.
 */

export const keysOf = (cfg, shop) => {
  const p = shop.payments
  if (!p?.keyId || !p.secretSealed) return null
  return { keyId: p.keyId, keySecret: unseal(cfg, p.secretSealed) }
}

/** Creates (or reuses) the Razorpay order for a pending order, using the restaurant's own keys. */
export async function startCheckout(db, cfg, adapters, shop, order) {
  const keys = keysOf(cfg, shop)
  if (!keys) fail(400, 'This restaurant does not accept online payment.')
  let gatewayOrderId = order.gatewayOrderId
  const amount = order.total * 100
  if (!gatewayOrderId) {
    try {
      const remote = await gatewayFor(adapters, keys.keyId, keys.keySecret).createOrder({
        amount,
        receipt: order.id,
        notes: { restaurant: shop.slug, order: order.id },
      })
      gatewayOrderId = remote.id
    } catch (e) {
      console.error('Restaurant payment order failed', shop.slug, e.status || '', e.message)
      fail(502, 'The payment service is not reachable. Please try again, or pay at the restaurant.')
    }
    await db
      .collection('orders')
      .updateOne({ id: order.id, restaurantId: shop._id, status: 'pending_payment' }, { $set: { gatewayOrderId } })
  }
  return { mode: 'razorpay', keyId: keys.keyId, orderId: gatewayOrderId, amount, currency: 'INR' }
}

async function verifyCapturedPayment(adapters, keys, order, paymentId) {
  const gateway = gatewayFor(adapters, keys.keyId, keys.keySecret)
  if (!gateway.fetchPayment) fail(502, 'Payment verification is unavailable. Please retry shortly.')
  let payment
  try {
    payment = await gateway.fetchPayment(paymentId)
    if (
      payment.status === 'authorized' &&
      payment.order_id === order.gatewayOrderId &&
      payment.amount === order.total * 100 &&
      payment.currency === 'INR'
    ) {
      if (!gateway.capturePayment) fail(502, 'Payment capture is unavailable. Please retry shortly.')
      payment = await gateway.capturePayment(paymentId, order.total * 100)
    }
  } catch {
    fail(502, 'Payment verification is delayed. Your order is safe; please retry shortly.')
  }
  if (
    payment?.id !== paymentId ||
    payment.order_id !== order.gatewayOrderId ||
    payment.amount !== order.total * 100 ||
    payment.currency !== 'INR' ||
    payment.status !== 'captured'
  )
    fail(400, 'Payment is not captured for this order.')
  return payment
}

/** Moves an order from "awaiting payment" to "placed" exactly once. */
async function settleOrder(db, filter, gatewayPaymentId, adapters = {}) {
  const res = await db
    .collection('orders')
    .findOneAndUpdate(
      { ...filter, status: 'pending_payment' },
      { $set: { status: 'placed', paymentStatus: 'paid', paidAt: Date.now(), gatewayPaymentId: gatewayPaymentId || null } },
      { returnDocument: 'after' },
    )
  const updated = res?.value ?? res
  if (updated) {
    await recordOrderPayment(db, updated)
    adapters.hub?.emitOrder(updated, 'updated')
    if (adapters.notifier) {
      const shop = await db.collection('restaurants').findOne({ _id: updated.restaurantId })
      if (shop) {
        const count = (updated.items || []).reduce((n, i) => n + (i.qty || 1), 0)
        const place = updated.tableId ? `Table ${updated.tableId}` : 'Takeaway'
        await adapters.notifier.notify({
          shop,
          type: 'newOrder',
          eventKey: `order:${updated.id}`,
          message: `New order #${String(updated.id).slice(-4).toUpperCase()} · ${place} · ${count} items · ${inr(updated.total)}`,
        })
      }
    }
    return updated
  }
  const alreadyPaid = await db.collection('orders').findOne({ ...filter, status: 'placed', paymentStatus: 'paid' })
  if (alreadyPaid) await recordOrderPayment(db, alreadyPaid)
  return alreadyPaid
}

async function recordOrderPayment(db, order) {
  if (order.paymentStatus !== 'paid' || !order.gatewayPaymentId) return
  const entry = {
    _id: `${String(order.restaurantId)}:${order.id}`,
    restaurantId: order.restaurantId,
    orderId: order.id,
    gatewayPaymentId: order.gatewayPaymentId,
    amountPaise: order.total * 100,
    currency: 'INR',
    direction: 'credit',
    paidAt: order.paidAt,
  }
  const ledger = db.collection('restaurant_wallet_ledger')
  try {
    await ledger.insertOne(entry)
  } catch (e) {
    if (e.code !== 11000) throw e
    const existing = await ledger.findOne({ _id: entry._id })
    if (
      !existing ||
      String(existing.restaurantId) !== String(entry.restaurantId) ||
      existing.orderId !== entry.orderId ||
      existing.gatewayPaymentId !== entry.gatewayPaymentId ||
      existing.amountPaise !== entry.amountPaise
    )
      throw e
  }
}

const keysSchema = z
  .object({
    keyId: z.string().trim().regex(/^rzp_(test|live)_[A-Za-z0-9]{8,40}$/, 'That does not look like a Razorpay Key ID (rzp_test_… or rzp_live_…).'),
    keySecret: z.string().trim().min(10).max(80),
    webhookSecret: z.string().trim().max(80).optional(),
  })
  .strict()

export function paymentsRouter(db, cfg, adapters = {}) {
  const r = Router()
  const shops = db.collection('restaurants')
  const orders = db.collection('orders')
  const load = shopLoader(db)

  // Razorpay calls this for a restaurant's own payments (covers a guest who closes the page after paying).
  // Enter this address and a secret in the restaurant's Razorpay dashboard, then save the secret in Online payments.
  r.post('/billing/webhook/:slug', async (req, res) => {
    const shop = await shops.findOne({ slug: String(req.params.slug).toLowerCase() })
    if (!shop?.payments?.webhookSealed) return res.sendStatus(404)
    const given = req.headers['x-razorpay-signature']
    if (!req.rawBody || !safeEqual(hmac(unseal(cfg, shop.payments.webhookSealed), req.rawBody), given)) return res.sendStatus(400)
    const entity = req.body?.payload?.payment?.entity
    if (req.body?.event === 'payment.captured' && entity?.order_id) {
      const order = await orders.findOne({ restaurantId: shop._id, gatewayOrderId: entity.order_id })
      if (
        order &&
        entity.status === 'captured' &&
        entity.amount === order.total * 100 &&
        entity.currency === 'INR'
      )
        await settleOrder(db, { id: order.id, restaurantId: shop._id }, entity.id, adapters)
    }
    res.sendStatus(200)
  })

  const shop = Router({ mergeParams: true })
  shop.use(load)

  shop.put('/payments', manage, requireActiveSubscription, async (req, res) => {
    const b = keysSchema.parse(req.body)
    let accepted
    try {
      accepted = await gatewayFor(adapters, b.keyId, b.keySecret).ping()
    } catch {
      fail(502, 'Razorpay could not be reached to check these keys. Please try again.')
    }
    if (!accepted) fail(400, 'Razorpay did not accept these keys. Copy the Key ID and Key Secret again from your Razorpay dashboard.')
    const payments = {
      keyId: b.keyId,
      secretSealed: seal(cfg, b.keySecret),
      webhookSealed: b.webhookSecret ? seal(cfg, b.webhookSecret) : null,
      mode: b.keyId.startsWith('rzp_live_') ? 'live' : 'test',
      connectedAt: Date.now(),
    }
    await shops.updateOne({ _id: req.shop._id }, { $set: { payments } })
    res.sendStatus(204)
  })
  shop.put('/payments/options', manage, requireActiveSubscription, async (req, res) => {
    const { counterEnabled } = z.object({ counterEnabled: z.boolean() }).strict().parse(req.body)
    await shops.updateOne({ _id: req.shop._id }, { $set: { 'paymentOptions.counterEnabled': counterEnabled } })
    res.sendStatus(204)
  })
  shop.delete('/payments', manage, requireActiveSubscription, async (req, res) => {
    await shops.updateOne({ _id: req.shop._id }, { $unset: { payments: '' } })
    res.sendStatus(204)
  })

  shop.get('/payments/ledger', manage, requireActiveSubscription, async (req, res) => {
    const entries = await db
      .collection('restaurant_wallet_ledger')
      .find(
        { restaurantId: req.shop._id },
        { projection: { _id: 0, orderId: 1, gatewayPaymentId: 1, amountPaise: 1, currency: 1, direction: 1, paidAt: 1 } },
      )
      .sort({ paidAt: -1 })
      .limit(100)
      .toArray()
    res.json({ entries })
  })

  shop.patch('/orders/:id/payment', requireShopPermission('orders.payment'), async (req, res) => {
    z.object({}).strict().parse(req.body)
    const orderId = id.parse(req.params.id)
    const updatedResult = await orders.findOneAndUpdate(
      {
        id: orderId,
        restaurantId: req.shop._id,
        payment: { $in: ['counter', 'table'] },
        status: { $in: ['placed', 'preparing', 'ready', 'served'] },
        paymentStatus: { $ne: 'paid' },
      },
      { $set: { paymentStatus: 'paid', paidAt: Date.now() } },
      { returnDocument: 'after' },
    )
    const updated = updatedResult?.value ?? updatedResult
    if (!updated) {
      const current = await orders.findOne({ id: orderId, restaurantId: req.shop._id })
      if (current?.paymentStatus === 'paid') return res.json({ paid: true })
      fail(409, 'This order cannot be marked paid.')
    }
    adapters.hub?.emitOrder(updated, 'updated')
    res.json({ paid: true })
  })

  // Guest: start (or restart) payment for their own unpaid online order.
  const mine = async (req) => {
    if (!req.user && !req.guestSession) fail(401, 'Sign in or start a guest session to continue.')
    await expirePendingOrders(db, adapters.hub, Date.now(), req.shop._id)
    const order = await orders.findOne({
      id: id.parse(req.params.id),
      restaurantId: req.shop._id,
      ...orderActorFilter(req),
    })
    if (!order || (!req.user && !guestOrderAuthorized(req, order))) fail(404, 'Order not found.')
    return order
  }
  const reconcileOrder = async (shop, order) => {
    const keys = keysOf(cfg, shop)
    if (!keys || !order.gatewayOrderId) return null
    const gateway = gatewayFor(adapters, keys.keyId, keys.keySecret)
    if (!gateway.fetchOrderPayments) return null
    let response
    try {
      response = await gateway.fetchOrderPayments(order.gatewayOrderId)
    } catch {
      fail(503, 'Payment confirmation is being checked. Please retry shortly before making another payment.')
    }
    const payments = Array.isArray(response) ? response : response.items || []
    for (const payment of payments) {
      if (
        payment.order_id !== order.gatewayOrderId ||
        payment.amount !== order.total * 100 ||
        payment.currency !== 'INR' ||
        !['authorized', 'captured'].includes(payment.status)
      )
        continue
      await verifyCapturedPayment(adapters, keys, order, payment.id)
      return settleOrder(db, { id: order.id, restaurantId: shop._id }, payment.id, adapters)
    }
    return null
  }
  shop.post('/orders/:id/pay', async (req, res) => {
    const order = await mine(req)
    if (order.status !== 'pending_payment') fail(409, 'This order is not waiting for payment.')
    const reconciled = await reconcileOrder(req.shop, order)
    if (reconciled) return res.json({ paid: true, status: 'placed' })
    res.json(await startCheckout(db, cfg, adapters, req.shop, order))
  })
  shop.post('/orders/:id/pay/verify', async (req, res) => {
    const b = z.object({ paymentId: z.string().min(1).max(80), signature: z.string().min(1).max(200) }).strict().parse(req.body)
    const order = await mine(req)
    if (order.status !== 'pending_payment') {
      if (order.paymentStatus === 'paid') await recordOrderPayment(db, order)
      return res.json({ status: order.status, paid: order.paymentStatus === 'paid' })
    }
    const keys = keysOf(cfg, req.shop)
    if (!keys || !order.gatewayOrderId || !checkoutSignatureOk(keys.keySecret, order.gatewayOrderId, b.paymentId, b.signature))
      fail(400, 'Payment could not be verified. If money was deducted it will be confirmed shortly.')
    await verifyCapturedPayment(adapters, keys, order, b.paymentId)
    const settled = await settleOrder(db, { id: order.id, restaurantId: req.shop._id }, b.paymentId, adapters)
    if (!settled) fail(409, 'This order is no longer waiting for payment.')
    res.json({ status: 'placed', paid: true })
  })

  r.use('/restaurants/:slug', shop)
  return r
}
