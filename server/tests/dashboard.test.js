// Owner dashboard aggregation, timezone boundaries, privacy, cross-restaurant isolation, and atomic stock tests.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { getDashboardStats } from '../src/dashboard.js'
import { expirePendingOrders, PENDING_PAYMENT_TTL_MS } from '../src/stock.js'
import { hmac } from '../src/billing.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test' })
const origin = cfg.APP_ORIGIN
let db, app

const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
const put = (a, path) => a.put('/api/' + path).set('Origin', origin)
const patch = (a, path) => a.patch('/api/' + path).set('Origin', origin)
const del = (a, path) => a.delete('/api/' + path).set('Origin', origin)

async function who(name, role = 'customer', fullName = name) {
  const a = request.agent(app)
  await post(a, 'auth/register')
    .send({ name: fullName, email: `${name}@example.org`, password: 'fictional-test-password', role })
    .expect(200)
  return a
}

async function openShop(owner, name) {
  const { body } = await post(owner, 'restaurants').send({ name, address: '1 Test Avenue' }).expect(201)
  const sub = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: sub.orderId }).expect(200)
  return body.slug
}

before(async () => {
  db = fakeDb()
  await indexes(db)
  let gatewayOrderId = ''
  let amount = 0
  app = createApp(db, cfg, {
    razorpayFor: () => ({
      ping: async () => true,
      createOrder: async (order) => {
        amount = order.amount
        gatewayOrderId = 'rzp_ord_' + randomUUID().slice(0, 8)
        return { id: gatewayOrderId, amount }
      },
      fetchPayment: async (id) => ({ id, order_id: gatewayOrderId, amount, currency: 'INR', status: 'captured' }),
      capturePayment: async (id, value) => ({ id, order_id: gatewayOrderId, amount: value, currency: 'INR', status: 'captured' }),
    }),
  })
})

test('Dashboard enforces ownership, isolation, first-name-only reviews, top-5 snapshot, and qualifying order rules', async () => {
  const ownerA = await who('dashownerA', 'owner', 'Owner Alpha')
  const ownerB = await who('dashownerB', 'owner', 'Owner Beta')
  const guest = await who('dashguest', 'customer', 'Priya Sharma')
  const slugA = await openShop(ownerA, 'Dash Kitchen A')
  const slugB = await openShop(ownerB, 'Dash Kitchen B')

  await db.collection('users').updateOne({ email: 'dashguest@example.org' }, { $set: { phone: '+91 99999 88888' } })

  // Access control
  await request(app).get(`/api/restaurants/${slugA}/dashboard`).expect(401)
  await guest.get(`/api/restaurants/${slugA}/dashboard`).expect(403)
  await ownerB.get(`/api/restaurants/${slugA}/dashboard`).expect(403)

  // Add dishes to A and B
  await post(ownerA, `restaurants/${slugA}/menu`).send({ name: 'Old Name Biryani', category: 'Mains', price: 250, stock: 10 }).expect(201)
  await post(ownerA, `restaurants/${slugA}/menu`).send({ name: 'Masala Chai', category: 'Drinks', price: 50, stock: 2 }).expect(201)
  await post(ownerB, `restaurants/${slugB}/menu`).send({ name: 'Beta Pizza', category: 'Mains', price: 400 }).expect(201)

  const menuA = (await ownerA.get(`/api/restaurants/${slugA}/state`)).body.menu
  const biryani = menuA.find((m) => m.name === 'Old Name Biryani')
  const chai = menuA.find((m) => m.name === 'Masala Chai')
  const pizzaB = (await ownerB.get(`/api/restaurants/${slugB}/state`)).body.menu[0]
  const tableTokens = (await ownerA.get(`/api/restaurants/${slugA}/tables`)).body
  const table1Token = tableTokens.find((table) => table.number === 1).token
  const table2Token = tableTokens.find((table) => table.number === 2).token

  // Place & serve an order on A with Biryani
  const o1 = (
    await post(guest, `restaurants/${slugA}/orders`)
      .send({ type: 'dine-in', tableId: 1, tableToken: table1Token, note: '', payment: 'table', items: [{ id: biryani.id, qty: 2 }] })
      .expect(201)
  ).body
  for (const s of ['preparing', 'ready', 'served']) await patch(ownerA, `restaurants/${slugA}/orders/${o1.id}`).send({ status: s }).expect(204)
  await patch(guest, `restaurants/${slugA}/orders/${o1.id}`).send({ rating: 5, review: 'Fantastic biryani!' }).expect(204)

  // Place another active order at Table 2 (not served yet -> busy table, NOT counted in sales)
  await post(guest, `restaurants/${slugA}/orders`)
    .send({ type: 'dine-in', tableId: 2, tableToken: table2Token, note: '', payment: 'table', items: [{ id: chai.id, qty: 1 }] })
    .expect(201)

  // Place a cancelled order (must be skipped in sales)
  const oCancel = (
    await post(guest, `restaurants/${slugA}/orders`)
      .send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: biryani.id, qty: 1 }] })
      .expect(201)
  ).body
  await patch(guest, `restaurants/${slugA}/orders/${oCancel.id}`).send({ status: 'cancelled' }).expect(204)

  // Connect online payments & create an unpaid online order (must be skipped in sales) and a paid online order (must be counted!)
  await put(ownerA, `restaurants/${slugA}/payments`).send({ keyId: 'rzp_test_12345678', keySecret: 'secret-12345678' }).expect(204)
  await post(guest, `restaurants/${slugA}/orders`)
    .send({ type: 'takeaway', note: '', payment: 'online', items: [{ id: biryani.id, qty: 1 }] })
    .expect(201)
  const oPaid = (
    await post(guest, `restaurants/${slugA}/orders`)
      .send({ type: 'takeaway', note: '', payment: 'online', items: [{ id: biryani.id, qty: 1 }] })
      .expect(201)
  ).body
  const sig = hmac('secret-12345678', `${oPaid.payment.orderId}|pay_dash_1`)
  await post(guest, `restaurants/${slugA}/orders/${oPaid.id}/pay/verify`).send({ paymentId: 'pay_dash_1', signature: sig }).expect(200)

  // Place & serve an order on B (must never leak into A)
  const ob = (
    await post(guest, `restaurants/${slugB}/orders`)
      .send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: pizzaB.id, qty: 3 }] })
      .expect(201)
  ).body
  for (const s of ['preparing', 'ready', 'served']) await patch(ownerB, `restaurants/${slugB}/orders/${ob.id}`).send({ status: s }).expect(204)

  // Delete the Biryani from the menu to prove top-5 uses order line snapshots!
  await del(ownerA, `restaurants/${slugA}/menu/${biryani.id}`).expect(204)

  // Add 5 more historical reviews on A to verify limit=5 and first-name-only privacy
  const shopA = await db.collection('restaurants').findOne({ slug: slugA })
  for (let i = 1; i <= 5; i++) {
    await db.collection('orders').insertOne({
      id: `rev-extra-${i}`,
      restaurantId: shopA._id,
      restaurantSlug: slugA,
      status: 'served',
      payment: 'counter',
      total: 100,
      items: [{ id: chai.id, name: 'Masala Chai', qty: 1, price: 50 }],
      customerId: `secret${i}@example.org`,
      customerName: `Rohan Verma ${i}`,
      phone: '+91 11111 22222',
      rating: 4,
      review: `Comment number ${i}`,
      createdAt: Date.now() - i * 60000,
    })
  }

  const dashA = (await ownerA.get(`/api/restaurants/${slugA}/dashboard`).expect(200)).body
  assert.equal(dashA.sales.length, 7)
  // Today includes o1 (served, 500) + oPaid (paid online, 250) + 5 inserted served (500) = 7 orders, 1250
  assert.equal(dashA.summary.ordersToday, 7)
  assert.equal(dashA.summary.revenueToday, 1250)
  assert.equal(dashA.summary.busyTables, 1) // Table 2 is open
  assert.equal(dashA.summary.openTickets, 2) // Table 2 + oPaid (placed)
  assert.equal(dashA.summary.menuCount, 1) // Biryani was deleted; Chai remains
  assert.equal(dashA.lowStock.length, 1)
  assert.equal(dashA.lowStock[0].name, 'Masala Chai')
  assert.equal(dashA.lowStock[0].stock, 1) // 2 - 1 ordered

  // Snapshot preserves deleted dish in Top 5
  assert.equal(dashA.topDishes[0].name, 'Masala Chai')
  assert.equal(dashA.topDishes[1].name, 'Old Name Biryani')
  assert.equal(dashA.topDishes[1].sold, 3) // 2 from o1 + 1 from oPaid

  // Reviews: average of 5 + five 4s = 25/6 -> 4.2, latest 5 only, first name only, zero email/phone
  assert.equal(dashA.reviews.count, 6)
  assert.equal(dashA.reviews.average, 4.2)
  assert.equal(dashA.reviews.recent.length, 5)
  assert.equal(dashA.reviews.recent[0].name, 'Priya')
  const serialized = JSON.stringify(dashA)
  assert.ok(!serialized.includes('Sharma'))
  assert.ok(!serialized.includes('Verma'))
  assert.ok(!serialized.includes('@example.org'))
  assert.ok(!serialized.includes('99999'))
  assert.ok(!serialized.includes('Beta Pizza'))

  // Shop B dashboard sees only Shop B
  const dashB = (await ownerB.get(`/api/restaurants/${slugB}/dashboard`).expect(200)).body
  assert.equal(dashB.summary.ordersToday, 1)
  assert.equal(dashB.summary.revenueToday, 1200)
  assert.equal(dashB.topDishes[0].name, 'Beta Pizza')
})

test('Dashboard uses restaurant timezone day boundaries and date ranges accurately', async () => {
  const owner = await who('tzowner', 'owner')
  const slug = await openShop(owner, 'Timezone Diner')
  const shop = await db.collection('restaurants').findOne({ slug })

  // 2026-12-19T20:00:00Z = 2026-12-20 01:30 in Asia/Kolkata (+05:30), 2026-12-19 15:00 in America/New_York (-05:00)
  const lateUtc = Date.UTC(2026, 11, 19, 20, 0, 0)
  // 8 days earlier from 2026-12-20 IST (outside 7-day range, inside 14-day range)
  const eightDaysAgo = Date.UTC(2026, 11, 12, 10, 0, 0)
  const now = Date.UTC(2026, 11, 20, 6, 0, 0) // 2026-12-20 11:30 IST / 2026-12-20 01:00 EST

  await db.collection('orders').insertMany([
    {
      id: 'tz-order-1',
      restaurantId: shop._id,
      status: 'served',
      payment: 'counter',
      total: 300,
      items: [{ id: 'x', name: 'Dosa', qty: 2, price: 150 }],
      createdAt: lateUtc,
    },
    {
      id: 'tz-order-old',
      restaurantId: shop._id,
      status: 'served',
      payment: 'counter',
      total: 500,
      items: [{ id: 'x', name: 'Idli', qty: 5, price: 100 }],
      createdAt: eightDaysAgo,
    },
  ])

  const ist7 = await getDashboardStats(db, { ...shop, timezone: 'Asia/Kolkata' }, { days: 7, now })
  assert.equal(ist7.sales.length, 7)
  assert.equal(ist7.sales[6].date, '2026-12-20')
  assert.equal(ist7.sales[6].orders, 1)
  assert.equal(ist7.sales[6].revenue, 300)
  // Empty days filled with zeros
  assert.equal(ist7.sales[0].orders, 0)
  assert.equal(ist7.sales[0].revenue, 0)
  assert.equal(ist7.summary.totalRevenue, 300) // 8-day-old order excluded

  // Switch to America/New_York: same instant `lateUtc` belongs to 2026-12-19, NOT today (2026-12-20)
  const ny7 = await getDashboardStats(db, { ...shop, timezone: 'America/New_York' }, { days: 7, now })
  assert.equal(ny7.sales[6].date, '2026-12-20')
  assert.equal(ny7.sales[6].orders, 0)
  assert.equal(ny7.sales[5].date, '2026-12-19')
  assert.equal(ny7.sales[5].orders, 1)
  assert.equal(ny7.sales[5].revenue, 300)

  // 14-day range includes the 8-day-old order
  const ist14 = await getDashboardStats(db, { ...shop, timezone: 'Asia/Kolkata' }, { days: 14, now })
  assert.equal(ist14.sales.length, 14)
  assert.equal(ist14.summary.totalOrders, 2)
  assert.equal(ist14.summary.totalRevenue, 800)

  // Invalid timezone rejected on settings update
  await put(owner, `restaurants/${slug}`)
    .send({ name: 'Timezone Diner', address: '1 Ave', hours: '9-9', timezone: 'Mars/Olympus' })
    .expect(400)
  await put(owner, `restaurants/${slug}`)
    .send({ name: 'Timezone Diner', address: '1 Ave', hours: '9-9', timezone: 'America/New_York', lowStockThreshold: 3 })
    .expect(204)
})

test('Stock prevents concurrent oversell, restores zero-stock availability, respects manual disable, ignores legacy orders, and expires unpaid online orders after 30 min', async () => {
  const owner = await who('stkowner', 'owner')
  const g1 = await who('stkg1', 'customer')
  const g2 = await who('stkg2', 'customer')
  const slug = await openShop(owner, 'Stock Kitchen')
  const shop = await db.collection('restaurants').findOne({ slug })

  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Limited Tart', category: 'Desserts', price: 200, stock: 2 }).expect(201)
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Manual Off', category: 'Mains', price: 180, stock: 4 }).expect(201)
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Unlimited Soup', category: 'Starters', price: 120 }).expect(201)

  const list = (await owner.get(`/api/restaurants/${slug}/state`)).body.menu
  const tart = list.find((m) => m.name === 'Limited Tart')
  const manual = list.find((m) => m.name === 'Manual Off')
  const soup = list.find((m) => m.name === 'Unlimited Soup')

  // Concurrent orders for last 2 tarts: exactly 1 succeeds, 1 gets 409 (no oversell)
  const [r1, r2] = await Promise.all([
    post(g1, `restaurants/${slug}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: tart.id, qty: 2 }] }),
    post(g2, `restaurants/${slug}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: tart.id, qty: 2 }] }),
  ])
  const statuses = [r1.status, r2.status].sort((a, b) => a - b)
  assert.deepEqual(statuses, [201, 409])

  const winner = r1.status === 201 ? { agent: g1, id: r1.body.id } : { agent: g2, id: r2.body.id }
  let tartDoc = await db.collection('menu').findOne({ id: tart.id })
  assert.equal(tartDoc.stock, 0)
  assert.equal(tartDoc.available, false)

  // Cancelling restores stock and re-enables availability ONLY because stock was 0
  await patch(winner.agent, `restaurants/${slug}/orders/${winner.id}`).send({ status: 'cancelled' }).expect(204)
  // Double-cancel is rejected (409) and doesn't double-restore
  await patch(winner.agent, `restaurants/${slug}/orders/${winner.id}`).send({ status: 'cancelled' }).expect(409)
  tartDoc = await db.collection('menu').findOne({ id: tart.id })
  assert.equal(tartDoc.stock, 2)
  assert.equal(tartDoc.available, true)

  // Manual disable while stock > 0: cancelling must restore stock WITHOUT re-enabling available
  const mOrd = (
    await post(g1, `restaurants/${slug}/orders`)
      .send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: manual.id, qty: 2 }] })
      .expect(201)
  ).body
  await patch(owner, `restaurants/${slug}/menu/${manual.id}`).send({ available: false }).expect(204)
  await patch(g1, `restaurants/${slug}/orders/${mOrd.id}`).send({ status: 'cancelled' }).expect(204)
  const manualDoc = await db.collection('menu').findOne({ id: manual.id })
  assert.equal(manualDoc.stock, 4)
  assert.equal(manualDoc.available, false)

  // Legacy order (no stockReserved recorded) must NOT add stock on cancel
  await db.collection('orders').insertOne({
    id: 'legacy-order-1',
    restaurantId: shop._id,
    restaurantSlug: slug,
    userId: (await db.collection('users').findOne({ email: 'stkg1@example.org' }))._id,
    status: 'placed',
    payment: 'counter',
    total: 200,
    items: [{ id: tart.id, name: 'Limited Tart', qty: 2, price: 200 }],
    createdAt: Date.now(),
  })
  await patch(g1, `restaurants/${slug}/orders/legacy-order-1`).send({ status: 'cancelled' }).expect(204)
  assert.equal((await db.collection('menu').findOne({ id: tart.id })).stock, 2)

  // Pending online order older than 30 minutes auto-cancels and restores stock atomically once
  await put(owner, `restaurants/${slug}/payments`).send({ keyId: 'rzp_test_ABCDEFGH', keySecret: 'secret-ABCDEFGH' }).expect(204)
  const pendingOrd = (
    await post(g1, `restaurants/${slug}/orders`)
      .send({ type: 'takeaway', note: '', payment: 'online', items: [{ id: tart.id, qty: 2 }, { id: soup.id, qty: 1 }] })
      .expect(201)
  ).body
  assert.equal((await db.collection('menu').findOne({ id: tart.id })).stock, 0)
  assert.equal((await db.collection('menu').findOne({ id: tart.id })).available, false)

  // Fast-forward createdAt past 30 minutes
  await db.collection('orders').updateOne({ id: pendingOrd.id }, { $set: { createdAt: Date.now() - PENDING_PAYMENT_TTL_MS - 1000 } })

  // Concurrent expiry sweeps restore stock at most once
  const [c1, c2] = await Promise.all([expirePendingOrders(db), expirePendingOrders(db)])
  assert.equal(c1 + c2, 1)
  const expiredDoc = await db.collection('orders').findOne({ id: pendingOrd.id })
  assert.equal(expiredDoc.status, 'cancelled')
  assert.equal(expiredDoc.cancelReason, 'payment_expired')
  tartDoc = await db.collection('menu').findOne({ id: tart.id })
  assert.equal(tartDoc.stock, 2)
  assert.equal(tartDoc.available, true)
  // Unlimited soup stayed untracked
  assert.equal((await db.collection('menu').findOne({ id: soup.id })).stock, undefined)
})
