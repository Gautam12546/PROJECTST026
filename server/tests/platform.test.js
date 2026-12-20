// Multi-restaurant behaviour: onboarding, the owner plan, payments, tenant isolation, QR/table ordering.
// Uses an in-memory database double, so it runs anywhere with no MongoDB.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { hmac, migrateSubscriptionPayments, settle } from '../src/billing.js'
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
  assert.equal(planStatus({ sample: true, plan: {} }, Date.now(), false), 'unpaid')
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
  assert.deepEqual(mine.body.menu, [])
  assert.equal((await owner.get('/api/restaurants/green-leaf-cafe/subscription').expect(200)).body.status, 'unpaid')
  for (const path of [
    '/dashboard',
    '/tables',
    '/notifications',
    '/payments/ledger',
  ]) {
    const denied = await owner.get(`/api/restaurants/green-leaf-cafe${path}`).expect(403)
    assert.equal(denied.body.code, 'SUBSCRIPTION_REQUIRED')
  }
  const deniedWrite = await post(owner, 'restaurants/green-leaf-cafe/menu').send(dish()).expect(403)
  assert.equal(deniedWrite.body.code, 'SUBSCRIPTION_REQUIRED')
  assert.equal((await request(app).get('/api/restaurants')).body.length, 0)
  // A customer cannot take orders from an unpaid shop even by guessing the address.
  await post(diner, 'restaurants/green-leaf-cafe/orders').send({ payment: 'counter', type: 'takeaway', items: [{ id: 'x', qty: 1 }] }).expect(404)
})

test('Paying the plan publishes the shop; paying twice is harmless; strangers cannot pay for it', async () => {
  const owner = await who('payer', 'owner')
  const { body } = await post(owner, 'restaurants').send({ name: 'Plan Test' }).expect(201)
  const secondShop = (await post(owner, 'restaurants').send({ name: 'Plan Test Second' }).expect(201)).body
  const stranger = await who('stranger', 'owner')
  await post(stranger, `restaurants/${body.slug}/subscription`).send({}).expect(404)
  const order = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  assert.equal(order.amount, 9900)
  assert.equal(order.mode, 'mock')
  const first = (await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: order.orderId }).expect(200)).body
  assert.equal(first.status, 'active')
  assert.equal((await owner.get(`/api/restaurants/${secondShop.slug}/subscription`).expect(200)).body.status, 'unpaid')
  const secondDenied = await owner.get(`/api/restaurants/${secondShop.slug}/dashboard`).expect(403)
  assert.equal(secondDenied.body.code, 'SUBSCRIPTION_REQUIRED')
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
  const tableTokenA = (await a.get(`/api/restaurants/${sa}/tables`)).body.find((table) => table.number === 2).token
  const tableTokenB = (await b.get(`/api/restaurants/${sb}/tables`)).body.find((table) => table.number === 2).token
  assert.deepEqual(menuA.map((m) => m.name), ['Alpha curry'])
  assert.deepEqual(menuB.map((m) => m.name), ['Beta pasta'])
  await patch(b, `restaurants/${sb}/menu/${menuA[0].id}`).send({ price: 1 }).expect(404)
  await del(b, `restaurants/${sb}/menu/${menuA[0].id}`).expect(404)
  await patch(a, `restaurants/${sa}/menu/${menuA[0].id}`).send({ price: 160 }).expect(204)

  const diner = await who('hungry')
  const order = { type: 'dine-in', tableId: 2, tableToken: tableTokenA, note: '', payment: 'table', items: [{ id: menuA[0].id, qty: 2 }] }
  await post(diner, `restaurants/${sb}/orders`).send({ ...order, tableToken: tableTokenB }).expect(409) // A's dish is not on B's menu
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

test('Owner staff invites are single-use, restaurant-scoped, permission-limited, and revocable', async () => {
  const staffDb = fakeDb()
  await indexes(staffDb)
  const staffApp = createApp(staffDb, cfg)
  const ownerA = await who('staffownerA', 'owner', staffApp)
  const ownerB = await who('staffownerB', 'owner', staffApp)
  const diner = await who('staffdiner', 'customer', staffApp)
  const slugA = await openShop(ownerA, 'Staff Alpha')
  const slugB = await openShop(ownerB, 'Staff Beta')

  await put(ownerA, `restaurants/${slugA}`).send({
    name: 'Staff Alpha',
    address: '1 Test Road',
    hours: '9 to 9',
    logo: 'https://images.example.test/alpha-logo.png',
  }).expect(204)
  assert.equal((await request(staffApp).get(`/api/restaurants/${slugA}/state`).expect(200)).body.restaurant.logo, 'https://images.example.test/alpha-logo.png')
  await put(ownerA, `restaurants/${slugA}`).send({
    name: 'Staff Alpha',
    address: '1 Test Road',
    hours: '9 to 9',
    logo: 'javascript:alert(1)',
  }).expect(400)

  await post(ownerA, `restaurants/${slugA}/menu`).send(dish({ name: 'Stocked curry', stock: 3 })).expect(201)
  const dishId = (await ownerA.get(`/api/restaurants/${slugA}/state`)).body.menu[0].id
  const tablesA = (await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body
  const table1 = tablesA.find((t) => t.number === 1)
  const orderBody = { type: 'dine-in', tableId: 1, tableToken: table1.token, note: '', payment: 'counter', items: [{ id: dishId, qty: 1 }] }
  const rejected = (await post(diner, `restaurants/${slugA}/orders`).send(orderBody).expect(201)).body
  await patch(ownerA, `restaurants/${slugA}/orders/${rejected.id}`).send({ status: 'cancelled' }).expect(204)
  assert.equal((await ownerA.get(`/api/restaurants/${slugA}/state`)).body.menu[0].stock, 3)
  const placed = (await post(diner, `restaurants/${slugA}/orders`).send(orderBody).expect(201)).body
  const service = (await post(diner, `restaurants/${slugA}/table-service`).send({ tableToken: table1.token, type: 'waiter' }).expect(201)).body

  async function invite(role, name) {
    const response = await post(ownerA, `restaurants/${slugA}/staff`)
      .send({ name, email: `${name}@example.org`, role })
      .expect(201)
    const token = new URL(response.body.inviteUrl).pathname.split('/').pop()
    const stored = await staffDb.collection('staff').findOne({ id: response.body.id })
    assert.ok(stored.inviteTokenHash)
    assert.ok(!JSON.stringify(stored).includes(token))
    return { id: response.body.id, token, email: `${name}@example.org` }
  }

  const kitchenInvite = await invite('Kitchen', 'cook')
  await post(ownerB, `restaurants/${slugA}/staff`).send({ name: 'Intruder', email: 'intruder@example.org', role: 'Kitchen' }).expect(403)
  const kitchen = request.agent(staffApp)
  await post(kitchen, `auth/staff-invites/${kitchenInvite.token}/accept`).send({ password: 'kitchen-password-123' }).expect(200)
  assert.deepEqual(
    ((await kitchen.get('/api/auth/me').expect(200)).body),
    {
      id: (await staffDb.collection('users').findOne({ email: kitchenInvite.email }))._id,
      name: 'cook',
      email: kitchenInvite.email,
      role: 'staff',
      verified: false,
      staffRole: 'Kitchen',
      restaurantSlug: slugA,
    },
  )
  await post(kitchen, `auth/staff-invites/${kitchenInvite.token}/accept`).send({ password: 'kitchen-password-123' }).expect(404)
  const kitchenShops = (await kitchen.get('/api/my/restaurants').expect(200)).body
  assert.deepEqual(kitchenShops.map((s) => s.slug), [slugA])
  const kitchenState = (await kitchen.get(`/api/restaurants/${slugA}/state`).expect(200)).body
  assert.deepEqual(kitchenState.orders.map((o) => o.id), [placed.id, rejected.id])
  assert.deepEqual(kitchenState.serviceRequests, [])
  await patch(kitchen, `restaurants/${slugA}/orders/${placed.id}`).send({ status: 'preparing' }).expect(204)
  await patch(kitchen, `restaurants/${slugA}/orders/${placed.id}`).send({ status: 'cancelled' }).expect(403)
  await post(kitchen, `restaurants/${slugA}/menu`).send(dish()).expect(403)
  await kitchen.get(`/api/restaurants/${slugA}/dashboard`).expect(403)
  await kitchen.get(`/api/restaurants/${slugA}/payments/ledger`).expect(403)
  await kitchen.get(`/api/restaurants/${slugB}/dashboard`).expect(403)
  const otherState = (await kitchen.get(`/api/restaurants/${slugB}/state`).expect(200)).body
  assert.deepEqual([otherState.orders.length, otherState.staff.length, otherState.serviceRequests.length], [0, 0, 0])

  const floorInvite = await invite('Floor', 'floor')
  const floor = request.agent(staffApp)
  await post(floor, `auth/staff-invites/${floorInvite.token}/accept`).send({ password: 'floor-password-123' }).expect(200)
  const floorState = (await floor.get(`/api/restaurants/${slugA}/state`).expect(200)).body
  assert.deepEqual(floorState.orders, [])
  assert.deepEqual(floorState.serviceRequests.map((r) => r.id), [service.id])
  await patch(floor, `restaurants/${slugA}/table-service/${service.id}`).send({ status: 'done' }).expect(204)
  await patch(floor, `restaurants/${slugA}/orders/${placed.id}`).send({ status: 'ready' }).expect(403)
  await floor.get(`/api/restaurants/${slugA}/dashboard`).expect(403)

  const managerInvite = await invite('Manager', 'manager')
  const manager = request.agent(staffApp)
  await post(manager, `auth/staff-invites/${managerInvite.token}/accept`).send({ password: 'manager-password-123' }).expect(200)
  await post(manager, `restaurants/${slugA}/menu`).send(dish({ name: 'Manager-added dish' })).expect(201)
  await manager.get(`/api/restaurants/${slugA}/dashboard`).expect(200)
  await manager.get(`/api/restaurants/${slugA}/payments/ledger`).expect(403)
  await manager.get(`/api/restaurants/${slugA}/state`).expect(200)

  await del(ownerA, `restaurants/${slugA}/staff/${kitchenInvite.id}`).expect(204)
  await kitchen.get('/api/auth/me').expect(401)
  await post(kitchen, 'auth/login').send({ email: kitchenInvite.email, password: 'kitchen-password-123' }).expect(401)
  const renewed = await invite('Kitchen', 'cook')
  const reactivated = request.agent(staffApp)
  await post(reactivated, `auth/staff-invites/${renewed.token}/accept`).send({ password: 'new-kitchen-password-123' }).expect(200)
  assert.equal((await reactivated.get('/api/auth/me').expect(200)).body.staffRole, 'Kitchen')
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

test('When the plan runs out, management and ordering stop; payment renewal and admin access remain', async () => {
  const owner = await who('lapse', 'owner'),
    guest = await who('lateguest'),
    admin = await who('boss')
  await db.collection('users').updateOne({ email: 'boss@example.org' }, { $set: { role: 'admin' } })
  const slug = await openShop(owner, 'Lapse Diner')
  await post(owner, `restaurants/${slug}/menu`).send(dish()).expect(201)
  const shop = await db.collection('restaurants').findOne({ slug })
  const table = await db.collection('tables').findOne({ restaurantId: shop._id })
  await request(app).get(`/api/t/${table.token}`).expect(200)
  const id = (await request(app).get(`/api/restaurants/${slug}/state`)).body.menu[0].id
  const order = { type: 'takeaway', note: '', payment: 'counter', items: [{ id, qty: 1 }] }
  const existingOrder = (await post(guest, `restaurants/${slug}/orders`).send(order).expect(201)).body
  await db.collection('restaurants').updateOne({ slug }, { $set: { 'plan.paidUntil': Date.now() - 1000 } })
  const qrUnavailable = await request(app).get(`/api/t/${table.token}`).expect(404)
  assert.equal(qrUnavailable.body.message, 'Restaurant currently unavailable.')
  await post(guest, `restaurants/${slug}/orders`).send(order).expect(403)
  const view = (await request(app).get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(view.restaurant.acceptingOrders, false)
  assert.deepEqual(view.menu, [])
  assert.equal(view.restaurant.plan, undefined) // plan details are for the owner only
  assert.ok(!(await request(app).get('/api/restaurants')).body.some((s) => s.slug === slug))
  assert.equal((await owner.get(`/api/restaurants/${slug}/state`)).body.restaurant.plan.status, 'expired')
  const blocked = await owner.get(`/api/restaurants/${slug}/dashboard`).expect(403)
  assert.equal(blocked.body.code, 'SUBSCRIPTION_REQUIRED')
  const qrBlocked = await post(request(app), 'tables/resolve')
    .send({ slug, tableNumber: table.number, token: table.token })
    .expect(404)
  assert.equal(qrBlocked.body.message, 'Restaurant currently unavailable.')
  const tableManagementBlocked = await owner.get(`/api/restaurants/${slug}/tables`).expect(403)
  assert.equal(tableManagementBlocked.body.code, 'SUBSCRIPTION_REQUIRED')
  await owner.post(`/api/restaurants/${slug}/menu`).set('Origin', origin).send(dish()).expect(403)
  await guest.get(`/api/restaurants/${slug}/orders/${existingOrder.id}`).expect(200)
  await pay(owner, slug)
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: table.number, token: table.token }).expect(200)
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
  let paymentProof = { order_id: 'order_1', amount: 9900, currency: 'INR', status: 'captured' }
  const razorpay = {
    createOrder: async (o) => (created.push(o), { id: 'order_' + created.length }),
    fetchPayment: async (id) => ({ id, ...paymentProof }),
  }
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
  paymentProof = { ...paymentProof, status: 'authorized' }
  await verify({ paymentId: 'pay_1', signature: good }).expect(400)
  paymentProof = { ...paymentProof, status: 'captured', amount: 1 }
  await verify({ paymentId: 'pay_1', signature: good }).expect(400)
  paymentProof = { ...paymentProof, amount: 9900 }
  assert.equal((await verify({ paymentId: 'pay_1', signature: good }).expect(200)).body.status, 'active')
  // Webhook for a second payment, e.g. the buyer closed the tab after paying.
  const sub2 = (await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)).body
  const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: sub2.orderId, amount: 9900, currency: 'INR', status: 'captured' } } } }
  const raw = JSON.stringify(payload)
  const hook = (body, sig) => request(rapp).post('/api/billing/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).send(JSON.stringify(body))
  await hook(payload, 'bad').expect(400)
  const before = (await db.collection('restaurants').findOne({ slug })).plan.paidUntil
  await hook(payload, hmac('hook-secret', raw)).expect(200)
  await hook(payload, hmac('hook-secret', raw)).expect(200) // a retry must not extend twice
  const after = (await db.collection('restaurants').findOne({ slug })).plan.paidUntil
  assert.equal(after - before, 30 * 86400000)
  const duplicateOlderPayment = {
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 9900, currency: 'INR', status: 'captured' } } },
  }
  const duplicateRaw = JSON.stringify(duplicateOlderPayment)
  await hook(duplicateOlderPayment, hmac('hook-secret', duplicateRaw)).expect(200)
  assert.equal((await db.collection('restaurants').findOne({ slug })).plan.paidUntil, after)
  const cancelled = (await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${slug}/subscription/failed`).send({ orderId: cancelled.orderId, status: 'cancelled' }).expect(204)
  await post(owner, `restaurants/${slug}/subscription/verify`).send({ orderId: cancelled.orderId }).expect(409)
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

test('Previously settled subscriptions migrate safely and cannot be extended by a replayed payment', async () => {
  const legacy = fakeDb()
  await indexes(legacy)
  const ownerId = 'legacy-owner'
  const restaurantId = 'legacy-restaurant'
  const paidUntil = Date.now() + 86400000
  await legacy.collection('restaurants').insertOne({
    _id: restaurantId,
    ownerId,
    slug: 'legacy-bistro',
    plan: { paidUntil, lastPaymentId: 'legacy-order' },
  })
  await legacy.collection('payments').insertOne({
    _id: 'legacy-order',
    restaurantId,
    ownerId,
    mode: 'mock',
    status: 'paid',
    gatewayPaymentId: 'legacy-order',
    amount: 9900,
  })

  await migrateSubscriptionPayments(legacy)
  await migrateSubscriptionPayments(legacy)
  assert.deepEqual((await legacy.collection('restaurants').findOne({ _id: restaurantId })).plan.appliedOrderIds, ['legacy-order'])
  assert.equal(await settle(legacy, cfg, 'legacy-order', 'legacy-order'), paidUntil)
  assert.equal((await legacy.collection('restaurants').findOne({ _id: restaurantId })).plan.paidUntil, paidUntil)
})

test('Online order payments settle into the restaurant that took the order, using that restaurant’s own keys', async () => {
  const calls = []
  const paymentProofs = new Map()
  let failNext = false
  const razorpayFor = (keyId, secret) => ({
    ping: async () => !secret.startsWith('wrong'),
    createOrder: async (o) => {
      if (failNext) throw Object.assign(new Error('down'), { status: 500 })
      calls.push({ keyId, ...o })
      return { id: `order_${keyId.slice(-4)}_${calls.length}` }
    },
    fetchPayment: async (id) => paymentProofs.get(id),
    capturePayment: async (id, amount) => ({ ...paymentProofs.get(id), amount, status: 'captured' }),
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
  const tableTokenA = (await ownerA.get(`/api/restaurants/${sa}/tables`).expect(200)).body.find((table) => table.number === 1).token
  const tableTokenB = (await ownerB.get(`/api/restaurants/${sb}/tables`).expect(200)).body.find((table) => table.number === 1).token
  const dishOf = async (owner, slug) => {
    await post(owner, `restaurants/${slug}/menu`).send(dish({ price: 150 })).expect(201)
    return (await request(papp).get(`/api/restaurants/${slug}/state`)).body.menu[0].id
  }
  const [da, dbb] = [await dishOf(ownerA, sa), await dishOf(ownerB, sb)]
  const order = (id, tableToken, extra = {}) => ({ type: 'dine-in', tableId: 1, tableToken, note: '', payment: 'online', items: [{ id, qty: 2 }], ...extra })

  // Not possible until the restaurant connects its own account.
  await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA)).expect(400)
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
  assert.equal(publicView.counterPayments, true)
  assert.ok(!JSON.stringify(publicView).includes('rzp_'))
  assert.equal((await ownerB.get(`/api/restaurants/${sb}/state`)).body.restaurant.payments.mode, 'live')

  // Each order is created with the keys of the restaurant that took it.
  const oa = (await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA)).expect(201)).body
  const ob = (await post(diner, `restaurants/${sb}/orders`).send(order(dbb, tableTokenB)).expect(201)).body
  assert.equal(oa.payment.keyId, KEYS.A.keyId)
  assert.equal(ob.payment.keyId, KEYS.B.keyId)
  assert.equal((await diner.get('/api/me/overview')).body.orders.find((o) => o.id === oa.id).tableId, 1)
  assert.deepEqual(calls.map((c) => [c.keyId, c.amount]), [[KEYS.A.keyId, 30000], [KEYS.B.keyId, 30000]])
  assert.equal(calls[0].notes.restaurant, sa)
  assert.deepEqual((await ownerA.get(`/api/restaurants/${sa}/payments/ledger`).expect(200)).body.entries, [])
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
  const verify = (who, slug, id, body) => ({
    expect: async (status) => {
      const orderDoc = await db.collection('orders').findOne({ id })
      paymentProofs.set(body.paymentId, {
        id: body.paymentId,
        order_id: orderDoc.gatewayOrderId,
        amount: orderDoc.total * 100,
        currency: 'INR',
        status: 'captured',
      })
      return post(who, `restaurants/${slug}/orders/${id}/pay/verify`).send(body).expect(status)
    },
  })
  const sigA = hmac(KEYS.A.keySecret, `${oa.payment.orderId}|pay_A1`)
  await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: hmac(KEYS.B.keySecret, `${oa.payment.orderId}|pay_A1`) }).expect(400)
  await verify(other, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(404)
  assert.equal((await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(200)).body.paid, true)
  await verify(diner, sa, oa.id, { paymentId: 'pay_A1', signature: sigA }).expect(200) // harmless repeat
  const kitchen = (await ownerA.get(`/api/restaurants/${sa}/state`)).body.orders
  assert.deepEqual(kitchen.map((o) => [o.id, o.status, o.paymentStatus]), [[oa.id, 'placed', 'paid']])
  assert.equal((await ownerB.get(`/api/restaurants/${sb}/state`)).body.orders.length, 0) // B's is still unpaid
  const ledgerA = (await ownerA.get(`/api/restaurants/${sa}/payments/ledger`).expect(200)).body.entries
  assert.deepEqual(ledgerA.map((e) => [e.orderId, e.amountPaise, e.direction]), [[oa.id, 30000, 'credit']])
  assert.deepEqual((await ownerB.get(`/api/restaurants/${sb}/payments/ledger`).expect(200)).body.entries, [])
  await ownerB.get(`/api/restaurants/${sa}/payments/ledger`).expect(403)
  await diner.get(`/api/restaurants/${sa}/payments/ledger`).expect(403)
  // A paid online order cannot be cancelled by the guest (it would need a refund); an unpaid one can.
  await patch(diner, `restaurants/${sa}/orders/${oa.id}`).send({ status: 'cancelled' }).expect(409)
  const sigB = hmac(KEYS.B.keySecret, `${ob.payment.orderId}|pay_B1`)
  await verify(diner, sb, ob.id, { paymentId: 'pay_B1', signature: sigB }).expect(200)
  const ledgerB = (await ownerB.get(`/api/restaurants/${sb}/payments/ledger`).expect(200)).body.entries
  assert.deepEqual(ledgerB.map((e) => [e.orderId, e.amountPaise, e.direction]), [[ob.id, 30000, 'credit']])
  await patch(diner, `restaurants/${sb}/orders/${ob.id}`).send({ status: 'cancelled' }).expect(409)

  // Webhook: the restaurant's own secret only, and only for the full amount.
  const oc = (await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA)).expect(201)).body
  const event = (amount, orderId = oc.payment.orderId) => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_W', order_id: orderId, amount, currency: 'INR', status: 'captured' } } } })
  const hook = (slug, raw, secret) => request(papp).post(`/api/billing/webhook/${slug}`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', hmac(secret, raw)).send(raw)
  const status = async () => (await ownerA.get(`/api/restaurants/${sa}/state`)).body.orders.find((o) => o.id === oc.id)?.status
  await hook(sa, event(30000), 'hook-secret-B').expect(400)
  await hook(sa, event(100), 'hook-secret-A').expect(200)
  assert.equal(await status(), undefined) // wrong amount: ignored
  await hook(sa, event(30000), 'hook-secret-A').expect(200)
  await hook(sa, event(30000), 'hook-secret-A').expect(200) // repeated webhook does not add another credit
  assert.equal(await status(), 'placed')
  assert.equal((await ownerA.get(`/api/restaurants/${sa}/payments/ledger`).expect(200)).body.entries.length, 2)
  await hook(sb, event(30000), 'hook-secret-A').expect(404) // B has no webhook secret

  // A payment service outage leaves no half-created order behind.
  failNext = true
  const before = (await diner.get('/api/me/overview')).body.orders.length
  await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA)).expect(502)
  failNext = false
  assert.equal((await diner.get('/api/me/overview')).body.orders.length, before)

  // Disconnecting turns online payment off again.
  await del(ownerA, `restaurants/${sa}/payments`).expect(204)
  assert.equal((await request(papp).get(`/api/restaurants/${sa}/state`)).body.restaurant.onlinePayments, false)
  await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA)).expect(400)
  await put(ownerA, `restaurants/${sa}/payments/options`).send({ counterEnabled: false }).expect(204)
  assert.equal((await request(papp).get(`/api/restaurants/${sa}/state`)).body.restaurant.counterPayments, false)
  await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA, { payment: 'counter' })).expect(400)
  await put(ownerA, `restaurants/${sa}/payments/options`).send({ counterEnabled: true }).expect(204)
  const cash = (await post(diner, `restaurants/${sa}/orders`).send(order(da, tableTokenA, { payment: 'counter' })).expect(201)).body
  assert.equal((await db.collection('orders').findOne({ id: cash.id })).paymentStatus, 'pending')
  await patch(ownerA, `restaurants/${sa}/orders/${cash.id}/payment`).send({}).expect(200)
  assert.equal((await db.collection('orders').findOne({ id: cash.id })).paymentStatus, 'paid')
})

test('Guest checkout persists isolated sessions and tracking tokens across cash and Razorpay orders', async () => {
  const created = []
  const paymentProofs = new Map()
  const razorpayFor = (keyId) => ({
    ping: async () => true,
    createOrder: async (o) => {
      created.push({ keyId, ...o })
      return { id: `guest_order_${created.length}` }
    },
    fetchPayment: async (id) => paymentProofs.get(id),
    capturePayment: async (id, amount) => ({ ...paymentProofs.get(id), amount, status: 'captured' }),
  })
  const gapp = createApp(db, cfg, { razorpayFor })
  const owner = await who('guestowner', 'owner', gapp)
  const slug = await openShop(owner, 'Guest Table')
  const ownerB = await who('guestownerb', 'owner', gapp)
  const slugB = await openShop(ownerB, 'Guest Table B')
  const keyId = 'rzp_test_GUESTAAAA'
  const keySecret = 'guest-restaurant-secret'
  const keyIdB = 'rzp_live_GUESTBBBB'
  const keySecretB = 'guest-restaurant-b-secret'
  await put(owner, `restaurants/${slug}/payments`).send({ keyId, keySecret }).expect(204)
  await put(ownerB, `restaurants/${slugB}/payments`).send({ keyId: keyIdB, keySecret: keySecretB }).expect(204)
  await post(owner, `restaurants/${slug}/menu`).send(dish({ price: 85 })).expect(201)
  await post(ownerB, `restaurants/${slugB}/menu`).send(dish({ price: 120 })).expect(201)
  const menuId = (await owner.get(`/api/restaurants/${slug}/state`)).body.menu[0].id
  const menuIdB = (await ownerB.get(`/api/restaurants/${slugB}/state`)).body.menu[0].id
  const tableToken = (await owner.get(`/api/restaurants/${slug}/tables`)).body.find((table) => table.number === 1).token
  const tableTokenB = (await ownerB.get(`/api/restaurants/${slugB}/tables`)).body.find((table) => table.number === 1).token
  const first = request.agent(gapp)
  const second = request.agent(gapp)
  const firstSession = await post(first, 'auth/guest-session').send({}).expect(200)
  const cookie = firstSession.headers['set-cookie'].join('; ')
  const reopenedOverview = (await request(gapp).get('/api/me/overview').set('Cookie', cookie.split(';')[0]).expect(200)).body
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /Path=\/api/i)
  assert.match(cookie, /SameSite=Lax/i)
  const firstGuestId = firstSession.body.guest.id
  assert.equal(reopenedOverview.viewer, `guest:${firstGuestId}`)
  assert.equal((await post(first, 'auth/guest-session').send({}).expect(200)).body.guest.id, firstGuestId)
  const secondGuestId = (await post(second, 'auth/guest-session').send({}).expect(200)).body.guest.id
  assert.notEqual(firstGuestId, secondGuestId)

  const orderBody = (payment, customerName, id = menuId, token = tableToken) => ({
    type: 'dine-in',
    tableId: 1,
    tableToken: token,
    payment,
    customerName,
    items: [{ id, qty: 1 }],
  })
  await post(request(gapp), `restaurants/${slug}/orders`).send(orderBody('counter', 'No session')).expect(401)
  await post(first, `restaurants/${slug}/orders`).send(orderBody('counter')).expect(400)
  await first.post(`/api/restaurants/${slug}/orders`).send(orderBody('counter', 'Missing origin')).expect(403)
  const firstOrder = (await post(first, `restaurants/${slug}/orders`).send(orderBody('counter', 'Guest One')).expect(201)).body
  const secondOrder = (await post(second, `restaurants/${slug}/orders`).send(orderBody('counter', 'Guest Two')).expect(201)).body
  const onlineOrder = (await post(first, `restaurants/${slug}/orders`).send(orderBody('online', 'Guest One')).expect(201)).body
  const onlineOrderB = (await post(first, `restaurants/${slugB}/orders`).send(orderBody('online', 'Guest One', menuIdB, tableTokenB)).expect(201)).body
  assert.match(firstOrder.id, /^[\da-f-]{36}$/i)
  assert.equal(firstOrder.trackingToken.length, 64)
  assert.notEqual(firstOrder.trackingToken, secondOrder.trackingToken)
  assert.equal(onlineOrder.payment.keyId, keyId)
  assert.equal(onlineOrderB.payment.keyId, keyIdB)
  assert.deepEqual(created.map((call) => [call.keyId, call.amount]), [[keyId, 8500], [keyIdB, 12000]])

  const firstOverview = (await first.get('/api/me/overview').expect(200)).body
  const secondOverview = (await second.get('/api/me/overview').expect(200)).body
  const reopenedOrders = (
    await request(gapp).get('/api/me/overview').set('Cookie', cookie.split(';')[0]).expect(200)
  ).body.orders
  assert.equal(firstOverview.viewer, `guest:${firstGuestId}`)
  assert.deepEqual(firstOverview.orders.map((o) => o.id).sort(), [firstOrder.id, onlineOrder.id, onlineOrderB.id].sort())
  assert.deepEqual(reopenedOrders.map((o) => o.id).sort(), firstOverview.orders.map((o) => o.id).sort())
  assert.deepEqual(secondOverview.orders.map((o) => o.id), [secondOrder.id])
  assert.ok(!JSON.stringify(firstOverview).includes('trackingTokenHash'))
  await first.get(`/api/restaurants/${slug}/orders/${firstOrder.id}`).expect(404)
  await second
    .get(`/api/restaurants/${slug}/orders/${firstOrder.id}`)
    .set('X-Order-Tracking-Token', firstOrder.trackingToken)
    .expect(404)
  await first
    .get(`/api/restaurants/${slug}/orders/${secondOrder.id}`)
    .set('X-Order-Tracking-Token', secondOrder.trackingToken)
    .expect(404)
  await first
    .get(`/api/restaurants/${slug}/orders/${firstOrder.id}`)
    .set('X-Order-Tracking-Token', secondOrder.trackingToken)
    .expect(404)
  await first
    .get(`/api/restaurants/${slugB}/orders/${onlineOrder.id}`)
    .set('X-Order-Tracking-Token', onlineOrder.trackingToken)
    .expect(404)
  const ownOrder = await first
    .get(`/api/restaurants/${slug}/orders/${firstOrder.id}`)
    .set('X-Order-Tracking-Token', firstOrder.trackingToken)
    .expect(200)
  assert.equal(ownOrder.body.customerName, 'Guest One')
  assert.equal(ownOrder.body.payment, 'counter')
  assert.ok(!JSON.stringify(ownOrder.body).includes('trackingTokenHash'))

  await post(first, `restaurants/${slug}/orders/${onlineOrder.id}/pay`).send({}).expect(404)
  const checkout = await post(first, `restaurants/${slug}/orders/${onlineOrder.id}/pay`)
    .set('X-Order-Tracking-Token', onlineOrder.trackingToken)
    .send({})
    .expect(200)
  assert.equal(checkout.body.keyId, keyId)
  const signature = hmac(keySecret, `${checkout.body.orderId}|guest_payment_1`)
  await post(second, `restaurants/${slug}/orders/${onlineOrder.id}/pay/verify`)
    .set('X-Order-Tracking-Token', onlineOrder.trackingToken)
    .send({ paymentId: 'guest_payment_1', signature })
    .expect(404)
  paymentProofs.set('guest_payment_1', {
    id: 'guest_payment_1',
    order_id: onlineOrder.payment.orderId,
    amount: 8500,
    currency: 'INR',
    status: 'captured',
  })
  await post(first, `restaurants/${slug}/orders/${onlineOrder.id}/pay/verify`)
    .set('X-Order-Tracking-Token', onlineOrder.trackingToken)
    .send({ paymentId: 'guest_payment_1', signature })
    .expect(200)
  const checkoutB = await post(first, `restaurants/${slugB}/orders/${onlineOrderB.id}/pay`)
    .set('X-Order-Tracking-Token', onlineOrder.trackingToken)
    .send({})
    .expect(404)
  assert.equal(checkoutB.body.message, 'Order not found.')
  const correctCheckoutB = await post(first, `restaurants/${slugB}/orders/${onlineOrderB.id}/pay`)
    .set('X-Order-Tracking-Token', onlineOrderB.trackingToken)
    .send({})
    .expect(200)
  assert.equal(correctCheckoutB.body.keyId, keyIdB)
  await post(first, `restaurants/${slugB}/orders/${onlineOrderB.id}/pay/verify`)
    .set('X-Order-Tracking-Token', onlineOrderB.trackingToken)
    .send({ paymentId: 'guest_payment_B', signature: hmac(keySecret, `${correctCheckoutB.body.orderId}|guest_payment_B`) })
    .expect(400)
  paymentProofs.set('guest_payment_B', {
    id: 'guest_payment_B',
    order_id: onlineOrderB.payment.orderId,
    amount: 12000,
    currency: 'INR',
    status: 'captured',
  })
  await post(first, `restaurants/${slugB}/orders/${onlineOrderB.id}/pay/verify`)
    .set('X-Order-Tracking-Token', onlineOrderB.trackingToken)
    .send({ paymentId: 'guest_payment_B', signature: hmac(keySecretB, `${correctCheckoutB.body.orderId}|guest_payment_B`) })
    .expect(200)
  const ledger = (await owner.get(`/api/restaurants/${slug}/payments/ledger`).expect(200)).body.entries
  assert.deepEqual(ledger.map((entry) => [entry.orderId, entry.amountPaise]), [[onlineOrder.id, 8500]])
  const ledgerB = (await ownerB.get(`/api/restaurants/${slugB}/payments/ledger`).expect(200)).body.entries
  assert.deepEqual(ledgerB.map((entry) => [entry.orderId, entry.amountPaise]), [[onlineOrderB.id, 12000]])
})
