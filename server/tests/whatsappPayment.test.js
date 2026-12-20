import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { lookup } from '../src/ai/tools.js'
import { PENDING_PAYMENT_TTL_MS, expirePendingOrders } from '../src/stock.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test', TRUST_PROXY_HOPS: 1, NOTIFY_PROVIDER: 'mock' })
const origin = cfg.APP_ORIGIN
let db, app

const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
const put = (a, path) => a.put('/api/' + path).set('Origin', origin)
const patch = (a, path) => a.patch('/api/' + path).set('Origin', origin)

async function who(name, role = 'customer') {
  const a = request.agent(app)
  await post(a, 'auth/register')
    .send({ name, email: `${name}@example.org`, password: 'fictional-test-password', role })
    .expect(200)
  return a
}

async function openShop(owner, name) {
  const { body } = await post(owner, 'restaurants').send({ name, address: '1 Test Road', tables: 3 }).expect(201)
  const sub = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: sub.orderId }).expect(200)
  return body.slug
}

async function acceptStaff(owner, slug, role, key) {
  const inv = (await post(owner, `restaurants/${slug}/staff`).send({ name: key, email: `${key}@example.org`, role }).expect(201)).body
  const token = new URL(inv.inviteUrl).pathname.split('/').pop()
  const agent = request.agent(app)
  await post(agent, `auth/staff-invites/${token}/accept`).send({ password: `${key}-pass-123` }).expect(200)
  return agent
}

before(async () => {
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg)
})

test('Customer name/phone E.164 normalization, settings permissions, UPI link encoding, and payment method guards', async () => {
  const owner = await who('wpOwner', 'owner')
  const slug = await openShop(owner, 'Spice & Grill')
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Paneer Roll', category: 'Mains', price: 180, stock: 10 }).expect(201)
  const dishId = (await owner.get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  const kitchen = await acceptStaff(owner, slug, 'Kitchen', 'wpkitchen')
  const floor = await acceptStaff(owner, slug, 'Floor', 'wpfloor')
  const manager = await acceptStaff(owner, slug, 'Manager', 'wpmanager')

  // Kitchen and Floor get 403 on restaurant settings; Manager succeeds
  for (const denied of [kitchen, floor]) {
    await put(denied, `restaurants/${slug}`)
      .send({ name: 'Spice & Grill', address: '1 Test Road', hours: '9 to 10', whatsappPhone: '9876543210', upiId: 'spice@okicici' })
      .expect(403)
  }

  // Enabling upiWhatsapp requires both whatsappPhone and upiId
  await put(manager, `restaurants/${slug}`)
    .send({
      name: 'Spice & Grill',
      address: '1 Test Road',
      hours: '9 to 10',
      paymentMethods: { online: false, upiWhatsapp: true, counter: true },
    })
    .expect(400)

  // Invalid UPI ID rejected
  await put(manager, `restaurants/${slug}`)
    .send({
      name: 'Spice & Grill',
      address: '1 Test Road',
      hours: '9 to 10',
      whatsappPhone: '9876543210',
      upiId: 'not-a-upi',
      paymentMethods: { online: false, upiWhatsapp: true, counter: true },
    })
    .expect(400)

  // Manager saves valid WhatsApp phone (10-digit Indian -> normalized +91) and UPI ID
  await put(manager, `restaurants/${slug}`)
    .send({
      name: 'Spice & Grill',
      address: '1 Test Road',
      hours: '9 to 10',
      whatsappPhone: '98765-43210',
      upiId: 'spice@okicici',
      paymentMethods: { online: false, upiWhatsapp: true, counter: false },
    })
    .expect(204)

  const shopDoc = await db.collection('restaurants').findOne({ slug })
  assert.equal(shopDoc.whatsappPhone, '+919876543210')

  const guest = request.agent(app)
  await post(guest, 'auth/guest-session').send({}).expect(200)

  // Validation: name too short / too long / bad phone / disabled payment / customer paymentRef
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'A', customerPhone: '9876543210', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'A'.repeat(61), customerPhone: '9876543210', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Ravi Kumar', customerPhone: '1234567890', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'takeaway', payment: 'counter', customerName: 'Ravi Kumar', customerPhone: '9876543210', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Ravi Kumar', customerPhone: '9876543210', paymentRef: 'FAKE1234', items: [{ id: dishId, qty: 1 }] })
    .expect(400)

  // Valid 10-digit Indian phone & valid +country phone store E.164 and compute server UPI/WhatsApp links
  const created = (
    await post(guest, `restaurants/${slug}/orders`)
      .send({
        type: 'takeaway',
        payment: 'upi_whatsapp',
        customerName: 'Ravi Kumar',
        customerPhone: '0 91234-56789',
        items: [{ id: dishId, qty: 2 }],
      })
      .expect(201)
  ).body

  assert.equal(created.upiDetails.upiId, 'spice@okicici')
  assert.equal(created.upiDetails.amount, '360.00')
  assert.ok(created.upiDetails.upiLink.includes('am=360.00'))
  assert.ok(created.upiDetails.upiLink.includes('pn=Spice%20%26%20Grill'))
  assert.ok(created.upiDetails.upiLink.includes('pa=spice%40okicici'))
  assert.ok(created.upiDetails.whatsappLink.startsWith('https://wa.me/919876543210?text='))
  assert.ok(created.upiDetails.whatsappLink.includes('360.00'))
  assert.ok(created.upiDetails.whatsappLink.includes(encodeURIComponent(`#${created.id.slice(-4).toUpperCase()}`)))

  const storedOrder = await db.collection('orders').findOne({ id: created.id })
  assert.equal(storedOrder.customerPhone, '+919123456789')
  assert.equal(storedOrder.status, 'pending_payment')
  assert.equal(storedOrder.paymentStatus, 'unpaid')

  const intlGuest = await who('intlCust')
  const intlCreated = (
    await post(intlGuest, `restaurants/${slug}/orders`)
      .send({
        type: 'takeaway',
        payment: 'upi_whatsapp',
        customerName: 'Alex Smith',
        customerPhone: '+1 (415) 555-2671',
        items: [{ id: dishId, qty: 1 }],
      })
      .expect(201)
  ).body
  assert.equal((await db.collection('orders').findOne({ id: intlCreated.id })).customerPhone, '+14155552671')

  // Guest can read upiDetails ONLY with trackingToken; without it -> 404 and no payment details
  await guest.get(`/api/restaurants/${slug}/orders/${created.id}`).expect(404)
  await guest
    .get(`/api/restaurants/${slug}/orders/${created.id}`)
    .set('X-Order-Tracking-Token', 'wrong-token')
    .expect(404)
  const verified = (
    await guest
      .get(`/api/restaurants/${slug}/orders/${created.id}`)
      .set('X-Order-Tracking-Token', created.trackingToken)
      .expect(200)
  ).body
  assert.equal(verified.upiDetails.amount, '360.00')
  assert.equal(verified.status, 'pending_payment')

  // /me/overview omits upiDetails, customerPhone, and customerName
  const overview = (await guest.get('/api/me/overview').expect(200)).body
  assert.equal(overview.orders[0].upiDetails, undefined)
  assert.equal(overview.orders[0].customerPhone, undefined)
  assert.equal(overview.orders[0].customerName, undefined)
})

test('Permissions, kitchen hiding, optional UPI reference, idempotent confirm, atomic reject, and privacy', async () => {
  const owner = await who('wpFlowOwner', 'owner')
  const slug = await openShop(owner, 'Counter Bistro')
  await put(owner, `restaurants/${slug}`)
    .send({
      name: 'Counter Bistro',
      address: '2 Market St',
      hours: '10 to 10',
      whatsappPhone: '+919988776655',
      upiId: 'counter@ybl',
      paymentMethods: { online: false, upiWhatsapp: true, counter: true },
      alerts: {
        phone: '+919988776655',
        dailySummaryTime: '21:00',
        events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: false },
      },
    })
    .expect(204)
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Masala Chai', category: 'Drinks', price: 60, stock: 5 }).expect(201)
  const chaiId = (await owner.get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  const kitchen = await acceptStaff(owner, slug, 'Kitchen', 'wfkitchen')
  const floor = await acceptStaff(owner, slug, 'Floor', 'wffloor')
  const manager = await acceptStaff(owner, slug, 'Manager', 'wfmanager')
  const diner = request.agent(app)
  await post(diner, 'auth/guest-session').send({}).expect(200)

  const ord1 = (
    await post(diner, `restaurants/${slug}/orders`)
      .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Private Priya', customerPhone: '9876500001', items: [{ id: chaiId, qty: 2 }] })
      .expect(201)
  ).body

  // Stock is reserved immediately (5 -> 3), but Kitchen sees neither pending order nor awaitingPayments
  assert.equal((await db.collection('menu').findOne({ id: chaiId })).stock, 3)
  const kitchenStateBefore = (await kitchen.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(kitchenStateBefore.orders.length, 0)
  assert.equal(kitchenStateBefore.awaitingPayments.length, 0)
  await post(kitchen, `restaurants/${slug}/orders/${ord1.id}/confirm-payment`).send({}).expect(403)
  await post(kitchen, `restaurants/${slug}/orders/${ord1.id}/reject-payment`).send({}).expect(403)

  // Floor has orders.confirm (can confirm/reject) but NOT orders.read -> receives awaitingPayments WITHOUT customerName/Phone
  const floorState = (await floor.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(floorState.orders.length, 0)
  assert.equal(floorState.awaitingPayments.length, 1)
  assert.equal(floorState.awaitingPayments[0].id, ord1.id)
  assert.equal(floorState.awaitingPayments[0].customerName, undefined)
  assert.equal(floorState.awaitingPayments[0].customerPhone, undefined)

  // Manager/owner see customer details on awaitingPayments; invalid paymentRef is rejected
  const mgrStateBefore = (await manager.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(mgrStateBefore.awaitingPayments.length, 1)
  assert.equal(mgrStateBefore.awaitingPayments[0].customerPhone, '+919876500001')
  await post(floor, `restaurants/${slug}/orders/${ord1.id}/confirm-payment`).send({ paymentRef: 'ab' }).expect(400)

  // Floor confirms payment with optional 4-12 char paymentRef
  const firstConfirm = (
    await post(floor, `restaurants/${slug}/orders/${ord1.id}/confirm-payment`)
      .send({ paymentRef: 'UTR12345678' })
      .expect(200)
  ).body
  assert.equal(firstConfirm.alreadyConfirmed, false)
  assert.equal(firstConfirm.order.customerPhone, undefined) // Floor lacks orders.read
  assert.equal(firstConfirm.order.paymentRef, 'UTR12345678')
  assert.ok(firstConfirm.order.confirmedBy)
  assert.ok(firstConfirm.order.confirmedAt)

  // Idempotent repeat confirm by manager keeps original confirmer/time and fires only 1 alert
  const secondConfirm = (
    await post(manager, `restaurants/${slug}/orders/${ord1.id}/confirm-payment`)
      .send({ paymentRef: 'DIFFERENT99' })
      .expect(200)
  ).body
  assert.equal(secondConfirm.alreadyConfirmed, true)
  assert.equal(secondConfirm.order.confirmedAt, firstConfirm.order.confirmedAt)
  assert.equal(secondConfirm.order.paymentRef, 'UTR12345678')

  const notifs = (await owner.get(`/api/restaurants/${slug}/notifications`).expect(200)).body.notifications
  assert.equal(notifs.filter((n) => n.type === 'newOrder').length, 1)
  assert.ok(!JSON.stringify(notifs).includes('Private Priya'))
  assert.ok(!JSON.stringify(notifs).includes('9876500001'))

  // Now Kitchen sees the confirmed order, and Manager gets receiptWhatsappLink
  const kitchenStateAfter = (await kitchen.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(kitchenStateAfter.orders.length, 1)
  assert.equal(kitchenStateAfter.orders[0].status, 'placed')
  const mgrOrderAfter = (await manager.get(`/api/restaurants/${slug}/state`).expect(200)).body.orders[0]
  assert.ok(mgrOrderAfter.receiptWhatsappLink.startsWith('https://wa.me/919876500001?text='))
  assert.ok(mgrOrderAfter.receiptWhatsappLink.includes('Counter%20Bistro'))

  // Guest polls GET /orders/:id with trackingToken and sees confirmed receipt (status=placed, paymentStatus=paid, tax, total)
  const guestReceipt = (
    await diner
      .get(`/api/restaurants/${slug}/orders/${ord1.id}`)
      .set('X-Order-Tracking-Token', ord1.trackingToken)
      .expect(200)
  ).body
  assert.equal(guestReceipt.status, 'placed')
  assert.equal(guestReceipt.paymentStatus, 'paid')
  assert.equal(guestReceipt.tax, 0)
  assert.equal(guestReceipt.total, 120)

  // Atomic reject cancels pending_payment order and restores stock ONCE
  const ord2 = (
    await post(diner, `restaurants/${slug}/orders`)
      .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Reject Guest', customerPhone: '9876500002', items: [{ id: chaiId, qty: 2 }] })
      .expect(201)
  ).body
  assert.equal((await db.collection('menu').findOne({ id: chaiId })).stock, 1)
  await post(floor, `restaurants/${slug}/orders/${ord2.id}/reject-payment`).send({}).expect(200)
  assert.equal((await db.collection('menu').findOne({ id: chaiId })).stock, 3)
  await post(manager, `restaurants/${slug}/orders/${ord2.id}/reject-payment`).send({}).expect(409)
  assert.equal((await db.collection('menu').findOne({ id: chaiId })).stock, 3)

  // Public views & AI assistant never leak customer phone/name or shop UPI/WhatsApp secrets
  const pubState = JSON.stringify((await request(app).get(`/api/restaurants/${slug}/state`).expect(200)).body)
  const pubDir = JSON.stringify((await request(app).get('/api/restaurants').expect(200)).body)
  const t1 = (await owner.get(`/api/restaurants/${slug}/tables`).expect(200)).body[0]
  const tokView = JSON.stringify((await request(app).get(`/api/t/${t1.token}`).expect(200)).body)
  const shopDoc = await db.collection('restaurants').findOne({ slug })
  const aiRes = JSON.stringify(await lookup(db, { _id: 'cust', role: 'customer' }, { resource: 'restaurant', search: null, orderId: null }, shopDoc))
  for (const s of [pubState, pubDir, tokView, aiRes]) {
    assert.ok(!s.includes('Private Priya'))
    assert.ok(!s.includes('9876500001'))
    assert.ok(!s.includes('counter@ybl'))
    assert.ok(!s.includes('+919988776655'))
  }

  // Legacy orders without customerPhone/customerName/tax still appear safely for staff
  await db.collection('orders').insertOne({
    id: 'legacy-upi-free',
    restaurantId: shopDoc._id,
    restaurantSlug: slug,
    status: 'placed',
    payment: 'counter',
    total: 90,
    items: [{ id: chaiId, name: 'Masala Chai', qty: 1, price: 60 }],
    createdAt: Date.now() - 1000,
  })
  const mgrOrders = (await manager.get(`/api/restaurants/${slug}/state`).expect(200)).body.orders
  assert.ok(mgrOrders.some((o) => o.id === 'legacy-upi-free'))
})

test('Stock-hoarding cap (max 3 unpaid per phone and per IP+shop) and 30-minute auto-cancel', async () => {
  const owner = await who('hoardOwner', 'owner')
  const slug = await openShop(owner, 'Hoard Guard')
  await put(owner, `restaurants/${slug}`)
    .send({
      name: 'Hoard Guard',
      address: '3 Guard Way',
      hours: '9 to 9',
      whatsappPhone: '9876512345',
      upiId: 'hoard@oksbi',
      paymentMethods: { online: false, upiWhatsapp: true, counter: true },
    })
    .expect(204)
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Thali', category: 'Mains', price: 200, stock: 10 }).expect(201)
  const thaliId = (await owner.get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  const diner = request.agent(app)
  await post(diner, 'auth/guest-session').send({}).expect(200)

  // Per-phone cap of 3 across different client IPs
  for (let i = 1; i <= 3; i++) {
    await post(diner, `restaurants/${slug}/orders`)
      .set('X-Forwarded-For', `10.0.0.${i}`)
      .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Hoarder', customerPhone: '9876509999', items: [{ id: thaliId, qty: 1 }] })
      .expect(201)
  }
  const phoneBlocked = await post(diner, `restaurants/${slug}/orders`)
    .set('X-Forwarded-For', '10.0.0.4')
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Hoarder', customerPhone: '9876509999', items: [{ id: thaliId, qty: 1 }] })
    .expect(429)
  assert.match(phoneBlocked.body.message, /3 unpaid orders/i)
  assert.equal((await db.collection('menu').findOne({ id: thaliId })).stock, 7)

  // Per-IP+restaurant cap of 3 across different phone numbers
  const sharedIp = '10.0.9.50'
  for (let i = 1; i <= 3; i++) {
    await post(diner, `restaurants/${slug}/orders`)
      .set('X-Forwarded-For', sharedIp)
      .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Guest ' + i, customerPhone: `987650001${i}`, items: [{ id: thaliId, qty: 1 }] })
      .expect(201)
  }
  await post(diner, `restaurants/${slug}/orders`)
    .set('X-Forwarded-For', sharedIp)
    .send({ type: 'takeaway', payment: 'upi_whatsapp', customerName: 'Guest 4', customerPhone: '9876500014', items: [{ id: thaliId, qty: 1 }] })
    .expect(429)
  assert.equal((await db.collection('menu').findOne({ id: thaliId })).stock, 4)

  // Age all pending_payment orders past 30 min -> expirePendingOrders cancels them and restores all reserved stock
  const shopDoc = await db.collection('restaurants').findOne({ slug })
  await db.collection('orders').updateMany(
    { restaurantId: shopDoc._id, status: 'pending_payment' },
    { $set: { createdAt: Date.now() - PENDING_PAYMENT_TTL_MS - 1000 } },
  )
  const expired = await expirePendingOrders(db, null, Date.now(), shopDoc._id)
  assert.equal(expired, 6)
  assert.equal((await db.collection('menu').findOne({ id: thaliId })).stock, 10)
})
