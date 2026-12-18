// Multi-restaurant behaviour: onboarding, the owner plan, payments, tenant isolation, QR/table ordering.
// Uses an in-memory database double, so it runs anywhere with no MongoDB.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { hmac } from '../src/billing.js'
import { migrateLegacy, seedSample } from '../src/seed.js'
import { lookup } from '../src/ai/tools.js'
import { slugify, planStatus } from '../src/tenant.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test' })
const origin = cfg.APP_ORIGIN
let db, app
const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
const put = (a, path) => a.put('/api/' + path).set('Origin', origin)
const patch = (a, path) => a.patch('/api/' + path).set('Origin', origin)
const del = (a, path) => a.delete('/api/' + path).set('Origin', origin)
async function who(name, role = 'customer', server = app) {
  const a = request.agent(server)
  await post(a, 'auth/register').send({ name, email: `${name}@example.org`, password: 'fictional-test-password', role }).expect(200)
  return a
}
async function openShop(owner, name, extra = {}) {
  const { body } = await post(owner, 'restaurants').send({ name, address: '1 Test Road', ...extra }).expect(201)
  await pay(owner, body.slug)
  return body.slug
}
async function pay(owner, slug, server = app) {
  const { body } = await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)
  return post(owner, `restaurants/${slug}/subscription/verify`).send({ orderId: body.orderId })
}
const dish = (extra = {}) => ({ name: 'Test dish', category: 'Mains', price: 100, ...extra })

before(async () => {
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg)
})

test('Plan settings and slug rules', () => {
  assert.equal(cfg.PLAN_PRICE_INR, 99)
  assert.equal(cfg.PAYMENT_MODE, 'mock')
  assert.equal(config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test' }).PAYMENT_MODE, 'off')
  assert.equal(config({ RAZORPAY_KEY_ID: 'a', RAZORPAY_KEY_SECRET: 'b' }).PAYMENT_MODE, 'razorpay')
  assert.throws(() => config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test', PAYMENT_MODE: 'mock' }), /production/)
  assert.throws(() => config({ PAYMENT_MODE: 'razorpay' }), /RAZORPAY_KEY_ID/)
  assert.equal(slugify("Café Déjà Vu!!"), 'cafe-deja-vu')
  assert.equal(slugify('  ## '), 'my-restaurant')
  assert.equal(slugify('ab'), 'ab-restaurant')
  assert.equal(slugify('Admin'), 'admin-place')
  assert.equal(planStatus({ plan: { paidUntil: Date.now() + 1000 } }), 'active')
  assert.equal(planStatus({ plan: { paidUntil: Date.now() - 1000 } }), 'expired')
  assert.equal(planStatus({ plan: {} }), 'unpaid')
})

test('Owners sign up, create a shop, and it stays hidden until the plan is paid', async () => {
  const anon = request(app)
  assert.deepEqual((await anon.get('/api/plan')).body, { priceInr: 99, periodDays: 30, mode: 'mock' })
  await post(anon, 'auth/register').send({ name: 'x', email: 'x@example.org', password: 'fictional-test-password', role: 'admin' }).expect(400)
  const diner = await who('diner')
  await post(diner, 'restaurants').send({ name: 'Nope' }).expect(403)
  const owner = await who('owner1', 'owner')
  assert.equal((await owner.get('/api/auth/me')).body.role, 'owner')
  const { body } = await post(owner, 'restaurants').send({ name: 'Green Leaf Café', cuisine: 'South Indian' }).expect(201)
  assert.equal(body.slug, 'green-leaf-cafe')
  // Same name again gets a free address instead of an error; a taken custom address is refused.
  assert.equal((await post(await who('owner2', 'owner'), 'restaurants').send({ name: 'Green Leaf Café' }).expect(201)).body.slug, 'green-leaf-cafe-2')
  await post(owner, 'restaurants').send({ name: 'Other', slug: 'green-leaf-cafe' }).expect(409)
  await post(owner, 'restaurants').send({ name: 'Other', slug: 'admin' }).expect(400)
  // Unpaid: invisible to the public and to other accounts, visible to its owner.
  await request(app).get('/api/restaurants/green-leaf-cafe/state').expect(404)
  await diner.get('/api/restaurants/green-leaf-cafe/state').expect(404)
  const mine = await owner.get('/api/restaurants/green-leaf-cafe/state').expect(200)
  assert.equal(mine.body.restaurant.plan.status, 'unpaid')
  assert.equal(mine.body.restaurant.acceptingOrders, false)
  assert.equal((await request(app).get('/api/restaurants')).body.length, 0)
  // A customer cannot take orders from an unpaid shop even by guessing the address.
  await post(diner, 'restaurants/green-leaf-cafe/orders').send({ payment: 'counter', type: 'takeaway', items: [{ id: 'x', qty: 1 }] }).expect(404)
})

test('Paying the plan publishes the shop; paying twice is harmless; strangers cannot pay for it', async () => {
  const owner = await who('payer', 'owner')
  const { body } = await post(owner, 'restaurants').send({ name: 'Plan Test' }).expect(201)
  const stranger = await who('stranger', 'owner')
  await post(stranger, `restaurants/${body.slug}/subscription`).send({}).expect(404)
  const order = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  assert.equal(order.amount, 9900)
  assert.equal(order.mode, 'mock')
  const first = (await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: order.orderId }).expect(200)).body
  assert.equal(first.status, 'active')
  assert.ok(Math.abs(first.paidUntil - (Date.now() + 30 * 86400000)) < 60000)
  const again = (await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: order.orderId }).expect(200)).body
  assert.equal(again.paidUntil, first.paidUntil)
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: 'mock_unknown' }).expect(404)
  await request(app).get(`/api/restaurants/${body.slug}/state`).expect(200)
  assert.ok((await request(app).get('/api/restaurants')).body.some((s) => s.slug === body.slug))
  // Renewing adds a period to the remaining time instead of replacing it.
  const renewed = (await pay(owner, body.slug)).body
  assert.ok(Math.abs(renewed.paidUntil - (first.paidUntil + 30 * 86400000)) < 5)
})

test('Each restaurant has its own menu, tables and orders; owners cannot touch each other’s shops', async () => {
  const a = await who('ownerA', 'owner'),
    b = await who('ownerB', 'owner')
  const sa = await openShop(a, 'Alpha Kitchen'),
    sb = await openShop(b, 'Beta Bistro')
  await post(a, `restaurants/${sa}/menu`).send(dish({ name: 'Alpha curry', price: 150 })).expect(201)
  await post(b, `restaurants/${sb}/menu`).send(dish({ name: 'Beta pasta', price: 220 })).expect(201)
  await post(b, `restaurants/${sa}/menu`).send(dish()).expect(403)
  await post(a, `restaurants/${sa}/menu`).send(dish({ category: 'Sushi' })).expect(400)
  const menuA = (await request(app).get(`/api/restaurants/${sa}/state`)).body.menu
  const menuB = (await request(app).get(`/api/restaurants/${sb}/state`)).body.menu
  assert.deepEqual(menuA.map((m) => m.name), ['Alpha curry'])
  assert.deepEqual(menuB.map((m) => m.name), ['Beta pasta'])
  await patch(b, `restaurants/${sb}/menu/${menuA[0].id}`).send({ price: 1 }).expect(404)
  await del(b, `restaurants/${sb}/menu/${menuA[0].id}`).expect(404)
  await patch(a, `restaurants/${sa}/menu/${menuA[0].id}`).send({ price: 160 }).expect(204)

  const diner = await who('hungry')
  const order = { type: 'dine-in', tableId: 2, note: '', payment: 'table', items: [{ id: menuA[0].id, qty: 2 }] }
  await post(diner, `restaurants/${sb}/orders`).send(order).expect(409) // A's dish is not on B's menu
  const placed = (await post(diner, `restaurants/${sa}/orders`).send(order).expect(201)).body
  await post(diner, `restaurants/${sa}/orders`).send({ ...order, tableId: 99 }).expect(400)
  // Only the owner of A sees A's orders; B sees none; the diner sees their own across restaurants.
  assert.equal((await a.get(`/api/restaurants/${sa}/state`)).body.orders.length, 1)
  assert.equal((await b.get(`/api/restaurants/${sa}/state`)).body.orders.length, 0)
  assert.equal((await request(app).get(`/api/restaurants/${sa}/state`)).body.orders.length, 0)
  assert.equal((await diner.get('/api/me/overview')).body.orders[0].restaurantSlug, sa)
  assert.equal((await diner.get('/api/me/overview')).body.orders[0].total, 320)
  // Kitchen board: only A's owner may move A's order.
  await patch(b, `restaurants/${sa}/orders/${placed.id}`).send({ status: 'preparing' }).expect(403)
  await patch(b, `restaurants/${sb}/orders/${placed.id}`).send({ status: 'preparing' }).expect(409)
  await patch(a, `restaurants/${sa}/orders/${placed.id}`).send({ status: 'preparing' }).expect(204)
  // Tables are per shop.
  await put(a, `restaurants/${sa}/tables`).send({ tables: [{ id: 1, seats: 2 }, { id: 2, seats: 4 }, { id: 3, seats: 6 }] }).expect(204)
  await put(b, `restaurants/${sa}/tables`).send({ tables: [{ id: 1, seats: 2 }] }).expect(403)
  await put(a, `restaurants/${sa}/tables`).send({ tables: [{ id: 1, seats: 2 }, { id: 1, seats: 4 }] }).expect(400)
  assert.equal((await request(app).get(`/api/restaurants/${sa}/state`)).body.tables.length, 3)
  // Settings and categories.
  await put(a, `restaurants/${sa}`).send({ name: 'Alpha Kitchen', address: '2 New Road', hours: '9 to 9', categories: ['Dosa', 'Mains'] }).expect(204)
  await post(a, `restaurants/${sa}/menu`).send(dish({ category: 'Dosa' })).expect(201)
  await put(b, `restaurants/${sa}`).send({ name: 'Hijack', address: 'x', hours: 'x' }).expect(403)
  assert.equal((await request(app).get(`/api/restaurants/${sa}/state`)).body.restaurant.name, 'Alpha Kitchen')
  // The AI's data tool is scoped to one restaurant, and the kitchen queue to its owner.
  const shopA = await db.collection('restaurants').findOne({ slug: sa })
  const u = await db.collection('users').findOne({ email: 'hungry@example.org' })
  const owners = await db.collection('users').findOne({ email: 'ownera@example.org' })
  const rows = await lookup(db, u, { resource: 'menu', search: null, orderId: null }, shopA)
  assert.deepEqual(rows.map((r) => r.name).sort(), ['Alpha curry', 'Test dish'])
  assert.deepEqual(await lookup(db, u, { resource: 'kitchen', search: null, orderId: null }, shopA), [])
  assert.equal((await lookup(db, owners, { resource: 'kitchen', search: null, orderId: null }, shopA)).length, 1)
  assert.deepEqual(await lookup(db, u, { resource: 'menu', search: null, orderId: null }, null), [])
})

test('Reviews belong to the restaurant that was rated', async () => {
  const o1 = await who('rev1', 'owner'),
    o2 = await who('rev2', 'owner'),
    guest = await who('reviewer')
  const s1 = await openShop(o1, 'Review One'),
    s2 = await openShop(o2, 'Review Two')
  await post(o1, `restaurants/${s1}/menu`).send(dish({ name: 'Plain rice' })).expect(201)
  const dishId = (await request(app).get(`/api/restaurants/${s1}/state`)).body.menu[0].id
  const { body } = await post(guest, `restaurants/${s1}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: dishId, qty: 1 }] }).expect(201)
  for (const status of ['preparing', 'ready', 'served']) await patch(o1, `restaurants/${s1}/orders/${body.id}`).send({ status }).expect(204)
  await patch(guest, `restaurants/${s2}/orders/${body.id}`).send({ rating: 5 }).expect(409)
  await patch(guest, `restaurants/${s1}/orders/${body.id}`).send({ rating: 4, review: 'Lovely rice.' }).expect(204)
  const one = (await request(app).get(`/api/restaurants/${s1}/reviews`)).body
  assert.equal(one.count, 1)
  assert.equal(one.average, 4)
  assert.equal(one.reviews[0].review, 'Lovely rice.')
  const two = (await request(app).get(`/api/restaurants/${s2}/reviews`)).body
  assert.deepEqual([two.count, two.average, two.reviews.length], [0, null, 0])
})

test('When the plan runs out, ordering stops but the owner keeps access; the admin can suspend a shop', async () => {
  const owner = await who('lapse', 'owner'),
    guest = await who('lateguest'),
    admin = await who('boss')
  await db.collection('users').updateOne({ email: 'boss@example.org' }, { $set: { role: 'admin' } })
  const slug = await openShop(owner, 'Lapse Diner')
  await post(owner, `restaurants/${slug}/menu`).send(dish()).expect(201)
  const id = (await request(app).get(`/api/restaurants/${slug}/state`)).body.menu[0].id
  const order = { type: 'takeaway', note: '', payment: 'counter', items: [{ id, qty: 1 }] }
  await post(guest, `restaurants/${slug}/orders`).send(order).expect(201)
  await db.collection('restaurants').updateOne({ slug }, { $set: { 'plan.paidUntil': Date.now() - 1000 } })
  await post(guest, `restaurants/${slug}/orders`).send(order).expect(403)
  const view = (await request(app).get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(view.restaurant.acceptingOrders, false)
  assert.equal(view.restaurant.plan, undefined) // plan details are for the owner only
  assert.ok(!(await request(app).get('/api/restaurants')).body.some((s) => s.slug === slug))
  assert.equal((await owner.get(`/api/restaurants/${slug}/state`)).body.restaurant.plan.status, 'expired')
  await pay(owner, slug)
  await post(guest, `restaurants/${slug}/orders`).send(order).expect(201)
  // Suspension
  await patch(owner, `admin/restaurants/${slug}`).send({ suspended: true }).expect(403)
  await patch(admin, `admin/restaurants/${slug}`).send({ suspended: true }).expect(204)
  await request(app).get(`/api/restaurants/${slug}/state`).expect(404)
  assert.equal((await owner.get(`/api/restaurants/${slug}/state`)).body.restaurant.plan.status, 'suspended')
  const all = (await admin.get('/api/me/overview')).body
  assert.ok(all.restaurants.some((s) => s.slug === slug) && all.accounts.length > 3)
})

test('Razorpay: signed checkout, rejected forgeries and the webhook', async () => {
  const keys = { RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: 'test-secret', RAZORPAY_WEBHOOK_SECRET: 'hook-secret', NODE_ENV: 'test' }
  const rcfg = config(keys)
  assert.equal(rcfg.PAYMENT_MODE, 'razorpay')
  const created = []
  const razorpay = { createOrder: async (o) => (created.push(o), { id: 'order_' + created.length }) }
  const rapp = createApp(db, rcfg, { razorpay })
  const owner = await who('rzp', 'owner', rapp)
  const slug = (await post(owner, 'restaurants').send({ name: 'Razor Cafe' }).expect(201)).body.slug
  const sub = (await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)).body
  assert.deepEqual([sub.mode, sub.orderId, sub.amount, sub.keyId], ['razorpay', 'order_1', 9900, 'rzp_test_key'])
  assert.equal(created[0].amount, 9900)
  const verify = (extra) => post(owner, `restaurants/${slug}/subscription/verify`).send({ orderId: 'order_1', ...extra })
  await verify({}).expect(400)
  await verify({ paymentId: 'pay_1', signature: 'f'.repeat(64) }).expect(400)
  assert.equal((await owner.get(`/api/restaurants/${slug}/state`)).body.restaurant.plan.status, 'unpaid')
  const good = hmac('test-secret', 'order_1|pay_1')
  assert.equal((await verify({ paymentId: 'pay_1', signature: good }).expect(200)).body.status, 'active')
  // Webhook for a second payment, e.g. the buyer closed the tab after paying.
  const sub2 = (await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)).body
  const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: sub2.orderId } } } }
  const raw = JSON.stringify(payload)
  const hook = (sig) => request(rapp).post('/api/billing/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).send(raw)
  await hook('bad').expect(400)
  const before = (await db.collection('restaurants').findOne({ slug })).plan.paidUntil
  await hook(hmac('hook-secret', raw)).expect(200)
  await hook(hmac('hook-secret', raw)).expect(200) // a retry must not extend twice
  const after = (await db.collection('restaurants').findOne({ slug })).plan.paidUntil
  assert.equal(after - before, 30 * 86400000)
  // Test mode is refused where real payments are configured.
  await post(owner, `restaurants/${slug}/subscription/verify`).send({ orderId: 'mock_1' }).expect(404)
  // Production without keys: subscribing is refused with a clear message.
  const off = createApp(db, config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test' }))
  assert.equal((await request(off).get('/api/plan')).body.mode, 'off')
})

test('A database from the single-restaurant version is upgraded in place', async () => {
  const old = fakeDb()
  await indexes(old) // the real database enforces unique addresses; the upgrade must respect that
  await old.collection('users').insertOne({ _id: 'u-owner', role: 'owner', email: 'o@example.org', createdAt: new Date() })
  await old.collection('restaurants').insertOne({ _id: 'main', slug: 'spice-route', name: 'Spice Route', cuisine: 'x', hours: 'x', address: 'x', about: 'x' })
  await old.collection('menu').insertMany([{ id: 'm1', name: 'A', category: 'Mains', price: 1, available: true }])
  await old.collection('orders').insertOne({ id: 'o1', status: 'served', total: 1, items: [] })
  assert.equal(await migrateLegacy(old, cfg, () => {}), true)
  assert.equal(await migrateLegacy(old, cfg, () => {}), false)
  const shop = await old.collection('restaurants').findOne({ slug: 'spice-route' })
  assert.equal(shop.ownerId, 'u-owner')
  assert.equal(planStatus(shop), 'active')
  assert.equal((await old.collection('menu').findOne({ id: 'm1' })).restaurantId, shop._id)
  assert.equal((await old.collection('orders').findOne({ id: 'o1' })).restaurantSlug, 'spice-route')
  assert.equal(await old.collection('restaurants').countDocuments({}), 1)
  // The development sample shop is free, complete and added once.
  // An upgrade interrupted half way (old record already moved aside) can be run again.
  const retry = fakeDb()
  await indexes(retry)
  await retry.collection('restaurants').insertOne({ _id: 'main', legacySlug: 'spice-route', name: 'Spice Route' })
  assert.equal(await migrateLegacy(retry, cfg, () => {}), true)
  assert.equal((await retry.collection('restaurants').findOne({ slug: 'spice-route' })).name, 'Spice Route')
  const fresh = fakeDb()
  await seedSample(fresh, () => {})
  await seedSample(fresh, () => {})
  assert.equal(await fresh.collection('restaurants').countDocuments({}), 1)
  assert.equal(await fresh.collection('menu').countDocuments({}), 14)
})

test('Online order payments settle into the restaurant that took the order, using that restaurant’s own keys', async () => {
  const calls = []
  let failNext = false
  const razorpayFor = (keyId, secret) => ({
    ping: async () => !secret.startsWith('wrong'),
    createOrder: async (o) => {
      if (failNext) throw Object.assign(new Error('down'), { status: 500 })
      calls.push({ keyId, ...o })
      return { id: `order_${keyId.slice(-4)}_${calls.length}` }
    },
  })
  const papp = createApp(db, cfg, { razorpayFor })
  const KEYS = {
    A: { keyId: 'rzp_test_AAAAAAAA', keySecret: 'secret-of-A-123456' },
    B: { keyId: 'rzp_live_BBBBBBBB', keySecret: 'secret-of-B-123456' },
  }
  const ownerA = await who('payowna', 'owner', papp),
    ownerB = await who('payownb', 'owner', papp),
    diner = await who('payer1', 'customer', papp),
    other = await who('payer2', 'customer', papp)
  const sa = await openShop(ownerA, 'Pay Alpha'),
    sb = await openShop(ownerB, 'Pay Beta')
  const dishOf = async (owner, slug) => {
    await post(owner, `restaurants/${slug}/menu`).send(dish({ price: 150 })).expect(201)
    return (await request(papp).get(`/api/restaurants/${slug}/state`)).body.menu[0].id
  }
  const [da, dbb] = [await dishOf(ownerA, sa), await dishOf(ownerB, sb)]
  const order = (id, extra = {}) => ({ type: 'takeaway', note: '', payment: 'online', items: [{ id, qty: 2 }], ...extra })

  // Not possible until the restaurant connects its own account.
  await post(diner, `restaurants/${sa}/orders`).send(order(da)).expect(400)
  assert.equal((await request(papp).get(`/api/restaurants/${sa}/state`)).body.restaurant.onlinePayments, false)

  // Connecting: format check, Razorpay's own check, ownership.
  await put(ownerA, `restaurants/${sa}/payments`).send({ keyId: 'nope', keySecret: 'secret-of-A-123456' }).expect(400)
  await put(ownerA, `restaurants/${sa}/payments`).send({ ...KEYS.A, keySecret: 'wrong-secret-123456' }).expect(400)
  await put(ownerB, `restaurants/${sa}/payments`).send(KEYS.A).expect(403)
  await put(ownerA, `restaurants/${sa}/payments`).send({ ...KEYS.A, webhookSecret: 'hook-secret-A' }).expect(204)
  await put(ownerB, `restaurants/${sb}/payments`).send(KEYS.B).expect(204)

  // The secrets are encrypted at rest and never sent to a browser.
  const stored = JSON.stringify(await db.collection('restaurants').findOne({ slug: sa }))
  assert.ok(!stored.includes('secret-of-A-123456') && !stored.includes('hook-secret-A'))
  const ownerView = (await ownerA.get(`/api/restaurants/${sa}/state`)).body.restaurant
  assert.deepEqual(ownerView.payments, { keyId: KEYS.A.keyId, mode: 'test', hasWebhook: true })
  const publicView = (await request(papp).get(`/api/restaurants/${sa}/state`)).body.restaurant
  assert.equal(publicView.onlinePayments, true)
  assert.ok(!JSON.stringify(publicView).includes('rzp_'))
  assert.equal((await ownerB.get(`/api/restaurants/${sb}/state`)).body.restaurant.payments.mode, 'live')

  // Each order is created with the keys of the restaurant that took it.
  const oa = (await post(diner, `restaurants/${sa}/orders`).send(order(da)).expect(201)).body
  const ob = (await post(diner, `restaurants/${sb}/orders`).send(order(dbb)).expect(201)).body
  assert.equal(oa.payment.keyId, KEYS.A.keyId)
  assert.equal(ob.payment.keyId, KEYS.B.keyId)
  assert.deepEqual(calls.map((c) => [c.keyId, c.amount]), [[KEYS.A.keyId, 30000], [KEYS.B.keyId, 30000]])
  assert.equal(calls[0].notes.restaurant, sa)
  // Unpaid online orders stay away from the kitchen but the guest can see them.
  assert.equal((await ownerA.get(`/api/restaurants/${sa}/state`)).body.orders.length, 0)
  const seen = (await diner.get('/api/me/overview')).body.orders.find((o) => o.id === oa.id)
  assert.deepEqual([seen.status, seen.paymentStatus], ['pending_payment', 'unpaid'])
  await patch(ownerA, `restaurants/${sa}/orders/${oa.id}`).send({ status: 'preparing' }).expect(409)
  // Retrying payment reuses the same Razorpay order.
  const again = (await post(diner, `restaurants/${sa}/orders/${oa.id}/pay`).send({}).expect(200)).body
  assert.equal(again.orderId, oa.payment.orderId)
  assert.equal(calls.length, 2)

  // Verification: a signature made with another restaurant's secret, or another guest, is rejected.
  const verify = (who, slug, id, body) => post(who, `restaurants/${slug}/orders/${id}/pay/verify`).send(body)
  const sigA = hmac(KEYS.A.keySecret, `${oa.payment.orderId}|pay_A1`)
  await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: hmac(KEYS.B.keySecret, `${oa.payment.orderId}|pay_A1`) }).expect(400)
  await verify(other, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(404)
  assert.equal((await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(200)).body.paid, true)
  await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(200) // harmless repeat
  const kitchen = (await ownerA.get(`/api/restaurants/${sa}/state`)).body.orders
  assert.deepEqual(kitchen.map((o) => [o.id, o.status, o.paymentStatus]), [[oa.id, 'placed', 'paid']])
  assert.equal((await ownerB.get(`/api/restaurants/${sb}/state`)).body.orders.length, 0) // B's is still unpaid
  // A paid online order cannot be cancelled by the guest (it would need a refund); an unpaid one can.
  await patch(diner, `restaurants/${sa}/orders/${oa.id}`).send({ status: 'cancelled' }).expect(409)
  await patch(diner, `restaurants/${sb}/orders/${ob.id}`).send({ status: 'cancelled' }).expect(204)

  // Webhook: the restaurant's own secret only, and only for the full amount.
  const oc = (await post(diner, `restaurants/${sa}/orders`).send(order(da)).expect(201)).body
  const event = (amount, orderId = oc.payment.orderId) => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_W', order_id: orderId, amount } } } })
  const hook = (slug, raw, secret) => request(papp).post(`/api/billing/webhook/${slug}`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', hmac(secret, raw)).send(raw)
  const status = async () => (await ownerA.get(`/api/restaurants/${sa}/state`)).body.orders.find((o) => o.id === oc.id)?.status
  await hook(sa, event(30000), 'hook-secret-B').expect(400)
  await hook(sa, event(100), 'hook-secret-A').expect(200)
  assert.equal(await status(), undefined) // wrong amount: ignored
  await hook(sa, event(30000), 'hook-secret-A').expect(200)
  assert.equal(await status(), 'placed')
  await hook(sb, event(30000), 'hook-secret-A').expect(404) // B has no webhook secret

  // A payment service outage leaves no half-created order behind.
  failNext = true
  const before = (await diner.get('/api/me/overview')).body.orders.length
  await post(diner, `restaurants/${sa}/orders`).send(order(da)).expect(502)
  failNext = false
  assert.equal((await diner.get('/api/me/overview')).body.orders.length, before)

  // Disconnecting turns online payment off again.
  await del(ownerA, `restaurants/${sa}/payments`).expect(204)
  assert.equal((await request(papp).get(`/api/restaurants/${sa}/state`)).body.restaurant.onlinePayments, false)
  await post(diner, `restaurants/${sa}/orders`).send(order(da)).expect(400)
  // Cash and counter orders are untouched by all of this.
  await post(diner, `restaurants/${sa}/orders`).send(order(da, { payment: 'counter' })).expect(201)
})
