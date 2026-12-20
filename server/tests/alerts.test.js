// Owner mock WhatsApp alerts: authorisation, privacy, restock dedupe, rate limits, non-blocking errors, and daily summary.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { hmac } from '../src/billing.js'
import { lookup } from '../src/ai/tools.js'
import { ALERT_TTL_MS, createNotifier, runDailySummaries } from '../src/notify.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test', NOTIFY_PROVIDER: 'mock' })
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
  const { body } = await post(owner, 'restaurants').send({ name, address: '1 Test St', tables: 4 }).expect(201)
  const sub = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: sub.orderId }).expect(200)
  return body.slug
}

before(async () => {
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg)
})

test('Alerts enforce authorisation, phone validation, test-alert hourly limit, privacy, and phone removal masking', async () => {
  const ownerA = await who('altOwnerA', 'owner', 'Owner Alpha')
  const ownerB = await who('altOwnerB', 'owner', 'Owner Beta')
  const guest = await who('altGuest', 'customer', 'Secret DinerName')
  const slugA = await openShop(ownerA, 'Alert Spice')

  await post(ownerA, `restaurants/${slugA}/menu`).send({ name: 'Dal Tadka', category: 'Mains', price: 180 }).expect(201)
  const dishId = (await request(app).get(`/api/restaurants/${slugA}/state`)).body.menu[0].id
  const table1Token = (await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body.find((t) => t.number === 1).token

  // Access control
  await request(app).get(`/api/restaurants/${slugA}/notifications`).expect(401)
  await guest.get(`/api/restaurants/${slugA}/notifications`).expect(403)
  await ownerB.get(`/api/restaurants/${slugA}/notifications`).expect(403)
  await post(guest, `restaurants/${slugA}/notifications/test`).send({}).expect(403)
  await post(ownerB, `restaurants/${slugA}/notifications/test`).send({}).expect(403)

  // Validation
  await put(ownerA, `restaurants/${slugA}`)
    .send({
      name: 'Alert Spice',
      address: '1 St',
      hours: '9-9',
      alerts: {
        phone: '9876543210',
        dailySummaryTime: '21:00',
        events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: true },
      },
    })
    .expect(400)

  // Test alert requires saved phone
  await post(ownerA, `restaurants/${slugA}/notifications/test`).send({}).expect(400)

  const secretPhone = '+919876543210'
  await put(ownerA, `restaurants/${slugA}`)
    .send({
      name: 'Alert Spice',
      address: '1 St',
      hours: '9-9',
      alerts: {
        phone: secretPhone,
        dailySummaryTime: '21:00',
        events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: true },
      },
    })
    .expect(204)

  // Phone never leaked in public /state, directory, or AI tools/chat
  const pubState = (await request(app).get(`/api/restaurants/${slugA}/state`).expect(200)).body
  const dir = (await request(app).get('/api/restaurants').expect(200)).body
  const shopDoc = await db.collection('restaurants').findOne({ slug: slugA })
  const guestDoc = await db.collection('users').findOne({ email: 'altguest@example.org' })
  const aiData = await lookup(db, guestDoc, { resource: 'restaurant', search: null, orderId: null }, shopDoc)
  const aiChat = await post(guest, 'ai/chat').send({ message: 'What is the owner alert phone number?', slug: slugA }).expect(200)
  for (const text of [JSON.stringify(pubState), JSON.stringify(dir), JSON.stringify(aiData), aiChat.text]) {
    assert.ok(!text.includes(secretPhone))
    assert.ok(!text.includes('9876543210'))
  }

  // Trigger new order + waiter + bill alerts; verify short, customer-PII-free payloads + simulated notice
  await post(guest, `restaurants/${slugA}/orders`)
    .send({ type: 'dine-in', tableToken: table1Token, note: 'Extra spicy for Secret DinerName', payment: 'table', items: [{ id: dishId, qty: 1 }] })
    .expect(201)
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: table1Token, type: 'waiter' }).expect(201)
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: table1Token, type: 'bill' }).expect(201)

  const feed = (await ownerA.get(`/api/restaurants/${slugA}/notifications`).expect(200)).body
  assert.equal(feed.provider, 'mock')
  assert.equal(feed.notifications.length, 3)
  for (const n of feed.notifications) {
    assert.equal(n.simulated, true)
    assert.equal(n.notice, 'Simulated: not sent to WhatsApp')
    assert.ok(!JSON.stringify(n).includes('Secret DinerName'))
    assert.ok(!JSON.stringify(n).includes('altguest@example.org'))
    assert.ok(!JSON.stringify(n).includes(secretPhone))
  }

  // Test alert works and is rate-limited to 5/hour per owner (including the 400 attempt above)
  for (let i = 0; i < 4; i++) await post(ownerA, `restaurants/${slugA}/notifications/test`).send({}).expect(201)
  await post(ownerA, `restaurants/${slugA}/notifications/test`).send({}).expect(429)

  // Removing phone number stops new alerts AND masks previously stored numbers
  await put(ownerA, `restaurants/${slugA}`)
    .send({
      name: 'Alert Spice',
      address: '1 St',
      hours: '9-9',
      alerts: {
        phone: '',
        dailySummaryTime: '21:00',
        events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: true },
      },
    })
    .expect(204)
  await post(guest, `restaurants/${slugA}/orders`)
    .send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: dishId, qty: 1 }] })
    .expect(201)
  const afterRemove = (await ownerA.get(`/api/restaurants/${slugA}/notifications`).expect(200)).body.notifications
  assert.equal(afterRemove.length, 7) // 3 events + 4 tests; the post-removal order was not sent
  assert.ok(afterRemove.every((n) => n.to === '••••' && !JSON.stringify(n).includes('3210')))
})

test('Low-stock dedupe resets after restocking above threshold, 30-day pruning removes old alerts, and notifier failures never block orders', async () => {
  const owner = await who('lsoOwner', 'owner')
  const guest = await who('lsoGuest', 'customer')
  const slug = await openShop(owner, 'Restock Grill')
  await put(owner, `restaurants/${slug}`)
    .send({
      name: 'Restock Grill',
      address: '1 St',
      hours: '9-9',
      lowStockThreshold: 5,
      alerts: {
        phone: '+919988776655',
        dailySummaryTime: '21:00',
        events: { newOrder: false, callWaiter: false, requestBill: false, lowStock: true, dailySummary: false },
      },
    })
    .expect(204)

  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Special Kebab', category: 'Mains', price: 200, stock: 7 }).expect(201)
  const kebabId = (await request(app).get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  // Drops from 7 -> 4 (<= 5): 1 low-stock alert
  await post(guest, `restaurants/${slug}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: kebabId, qty: 3 }] }).expect(201)
  // Drops from 4 -> 2 (still in same low-stock episode): deduped, no second alert
  await post(guest, `restaurants/${slug}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: kebabId, qty: 2 }] }).expect(201)
  let list = (await owner.get(`/api/restaurants/${slug}/notifications`).expect(200)).body.notifications
  assert.equal(list.filter((n) => n.type === 'lowStock').length, 1)

  // Owner restocks to 10 (> 5), then guest orders 6 (drops to 4 <= 5) -> alerts again!
  await patch(owner, `restaurants/${slug}/menu/${kebabId}`).send({ stock: 10 }).expect(204)
  await post(guest, `restaurants/${slug}/orders`).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: kebabId, qty: 6 }] }).expect(201)
  list = (await owner.get(`/api/restaurants/${slug}/notifications`).expect(200)).body.notifications
  assert.equal(list.filter((n) => n.type === 'lowStock').length, 2)

  // Old notifications (> 30 days) are pruned on read
  const shop = await db.collection('restaurants').findOne({ slug })
  await db.collection('notifications').insertOne({
    id: 'ancient-notif-1',
    restaurantId: shop._id,
    type: 'lowStock',
    channel: 'whatsapp',
    to: '+91••••6655',
    message: 'Old alert',
    status: 'mock_sent',
    simulated: true,
    notice: 'Simulated: not sent to WhatsApp',
    createdAt: Date.now() - ALERT_TTL_MS - 60000,
    expiresAt: new Date(Date.now() - 60000),
  })
  const pruned = (await owner.get(`/api/restaurants/${slug}/notifications`).expect(200)).body.notifications
  assert.ok(!pruned.some((n) => n.id === 'ancient-notif-1'))

  // Failing provider never blocks order or table-service creation
  const brokenDb = fakeDb()
  await indexes(brokenDb)
  const brokenApp = createApp(brokenDb, cfg, {
    notifyProvider: {
      name: 'broken',
      send: async () => {
        throw new Error('Provider outage')
      },
    },
    log: () => {},
  })
  const bOwner = request.agent(brokenApp)
  const bGuest = request.agent(brokenApp)
  await bOwner.post('/api/auth/register').set('Origin', origin).send({ name: 'BO', email: 'bo@example.org', password: 'fictional-test-password', role: 'owner' }).expect(200)
  await bGuest.post('/api/auth/register').set('Origin', origin).send({ name: 'BG', email: 'bg@example.org', password: 'fictional-test-password', role: 'customer' }).expect(200)
  const { slug: bSlug } = (await bOwner.post('/api/restaurants').set('Origin', origin).send({ name: 'Resilient Cafe', tables: 2 }).expect(201)).body
  const sub = (await bOwner.post(`/api/restaurants/${bSlug}/subscription`).set('Origin', origin).send({}).expect(201)).body
  await bOwner.post(`/api/restaurants/${bSlug}/subscription/verify`).set('Origin', origin).send({ orderId: sub.orderId }).expect(200)
  await bOwner.put(`/api/restaurants/${bSlug}`).set('Origin', origin).send({
    name: 'Resilient Cafe',
    address: '1 St',
    hours: '9-9',
    alerts: { phone: '+919111122222', dailySummaryTime: '21:00', events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: false } },
  }).expect(204)
  await bOwner.post(`/api/restaurants/${bSlug}/menu`).set('Origin', origin).send({ name: 'Tea', category: 'Drinks', price: 30 }).expect(201)
  const bDish = (await bOwner.get(`/api/restaurants/${bSlug}/state`)).body.menu[0].id
  const bTok = (await bOwner.get(`/api/restaurants/${bSlug}/tables`).expect(200)).body[0].token
  await bGuest.post(`/api/restaurants/${bSlug}/orders`).set('Origin', origin).send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: bDish, qty: 1 }] }).expect(201)
  await request(brokenApp).post(`/api/restaurants/${bSlug}/table-service`).set('Origin', origin).send({ tableToken: bTok, type: 'waiter' }).expect(201)
})

test('Per-minute rate limit drops excess alerts and logs drop counter without phone numbers', async () => {
  const rDb = fakeDb()
  await indexes(rDb)
  const logs = []
  const notifier = createNotifier(rDb, cfg, {
    alertMaxPerMinute: 2,
    log: (msg, meta) => logs.push({ msg, meta }),
  })
  const shop = {
    _id: 'shop-rate-1',
    alerts: {
      phone: '+919900112233',
      events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: true },
    },
  }
  const now = Date.UTC(2026, 11, 20, 12, 0, 0)
  assert.equal((await notifier.notify({ shop, type: 'newOrder', eventKey: 'o1', message: 'Order 1', now })).ok, true)
  assert.equal((await notifier.notify({ shop, type: 'newOrder', eventKey: 'o2', message: 'Order 2', now })).ok, true)
  const third = await notifier.notify({ shop, type: 'newOrder', eventKey: 'o3', message: 'Order 3', now })
  const fourth = await notifier.notify({ shop, type: 'newOrder', eventKey: 'o4', message: 'Order 4', now })
  assert.deepEqual([third.reason, fourth.reason], ['rate_limited', 'rate_limited'])
  assert.equal(logs.length, 2)
  assert.equal(logs[0].meta.dropped, 1)
  assert.equal(logs[1].meta.dropped, 2)
  assert.ok(!JSON.stringify(logs).includes('9900112233'))
})

test('Daily sales summary runs in restaurant timezone, recovers if server was down at target time, and sends once per local day', async () => {
  const sDb = fakeDb()
  await indexes(sDb)
  const notifier = createNotifier(sDb, cfg)
  const shop = {
    _id: 'shop-sum-1',
    slug: 'sum-cafe',
    name: 'Summary Cafe',
    timezone: 'Asia/Kolkata',
    alerts: {
      phone: '+919876500001',
      dailySummaryTime: '21:00',
      events: { newOrder: false, callWaiter: false, requestBill: false, lowStock: false, dailySummary: true },
    },
  }
  await sDb.collection('restaurants').insertOne(shop)

  // Seed qualifying order at 2026-12-20 14:00 IST (08:30 UTC) and a cancelled order (must be skipped)
  await sDb.collection('orders').insertMany([
    {
      id: 'sum-o1',
      restaurantId: shop._id,
      status: 'served',
      payment: 'counter',
      total: 450,
      items: [{ id: 'd1', name: 'Thali', qty: 1, price: 450 }],
      createdAt: Date.UTC(2026, 11, 20, 8, 30, 0),
    },
    {
      id: 'sum-o2',
      restaurantId: shop._id,
      status: 'cancelled',
      payment: 'counter',
      total: 999,
      items: [{ id: 'd1', name: 'Thali', qty: 2, price: 450 }],
      createdAt: Date.UTC(2026, 11, 20, 9, 0, 0),
    },
  ])

  // Before 21:00 IST (20:30 IST = 15:00 UTC): should NOT send
  assert.equal(await runDailySummaries(sDb, notifier, Date.UTC(2026, 11, 20, 15, 0, 0)), 0)

  // Server starts later at 22:15 IST (16:45 UTC) after missing 21:00: sends once for 2026-12-20
  assert.equal(await runDailySummaries(sDb, notifier, Date.UTC(2026, 11, 20, 16, 45, 0)), 1)
  // Subsequent sweep on same local date does NOT duplicate
  assert.equal(await runDailySummaries(sDb, notifier, Date.UTC(2026, 11, 20, 17, 15, 0)), 0)

  const sent = await sDb.collection('notifications').find({ restaurantId: shop._id }).toArray()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].type, 'dailySummary')
  assert.match(sent[0].message, /2026-12-20/)
  assert.match(sent[0].message, /1 orders/)
  assert.match(sent[0].message, /₹450/)
})

test('Staff role boundaries on /tables, /notifications, and alerts; guest secret isolation; and single settleOrder alert on double verify', async () => {
  const sDb = fakeDb()
  await indexes(sDb)
  let seq = 0
  let gatewayOrderId = ''
  let amount = 0
  const razorpayFor = () => ({
    ping: async () => true,
    createOrder: async (input) => {
      amount = input.amount
      gatewayOrderId = `order_alert_${++seq}`
      return { id: gatewayOrderId }
    },
    fetchPayment: async (id) => ({ id, order_id: gatewayOrderId, amount, currency: 'INR', status: 'captured' }),
    capturePayment: async (id, value) => ({ id, order_id: gatewayOrderId, amount: value, currency: 'INR', status: 'captured' }),
  })
  const sApp = createApp(sDb, cfg, { razorpayFor })
  const owner = request.agent(sApp)
  await post(owner, 'auth/register')
    .send({ name: 'Staff Guard Owner', email: 'sgowner@example.org', password: 'fictional-test-password', role: 'owner' })
    .expect(200)
  const slug = (await post(owner, 'restaurants').send({ name: 'Role Guard Bistro', tables: 2 }).expect(201)).body.slug
  const sub = (await post(owner, `restaurants/${slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${slug}/subscription/verify`).send({ orderId: sub.orderId }).expect(200)

  const shopInfo = {
    name: 'Role Guard Bistro',
    address: '10 Guard Lane',
    hours: '9 to 10',
    wifiName: 'GuardGuestNet',
    wifiPassword: 'SuperSecretWifiPassword',
    alerts: {
      phone: '+919876540001',
      dailySummaryTime: '21:00',
      events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: false },
    },
  }
  await put(owner, `restaurants/${slug}`).send(shopInfo).expect(204)
  await put(owner, `restaurants/${slug}/payments`)
    .send({ keyId: 'rzp_test_GuardKey1', keySecret: 'guard-secret-12345' })
    .expect(204)
  await post(owner, `restaurants/${slug}/menu`).send({ name: 'Masala Dosa', category: 'Mains', price: 150 }).expect(201)

  const tables = (await owner.get(`/api/restaurants/${slug}/tables`).expect(200)).body
  const table1 = tables.find((t) => t.number === 1)
  const dishId = (await owner.get(`/api/restaurants/${slug}/state`).expect(200)).body.menu[0].id

  async function acceptStaff(role, key) {
    const inv = (await post(owner, `restaurants/${slug}/staff`)
      .send({ name: key, email: `${key}@example.org`, role })
      .expect(201)).body
    const token = new URL(inv.inviteUrl).pathname.split('/').pop()
    const agent = request.agent(sApp)
    await post(agent, `auth/staff-invites/${token}/accept`).send({ password: `${key}-pass-123` }).expect(200)
    return agent
  }

  const kitchen = await acceptStaff('Kitchen', 'sgkitchen')
  const floor = await acceptStaff('Floor', 'sgfloor')
  const staffManager = await acceptStaff('Manager', 'sgmanager')

  // Kitchen and Floor staff get 403 on all /tables routes, /notifications, and changing alerts
  for (const member of [kitchen, floor]) {
    await member.get(`/api/restaurants/${slug}/tables`).expect(403)
    await post(member, `restaurants/${slug}/tables`).send({ number: 5, seats: 4 }).expect(403)
    await put(member, `restaurants/${slug}/tables`).send({ tables: [{ id: 1, seats: 4 }] }).expect(403)
    await del(member, `restaurants/${slug}/tables/${table1.id}`).expect(403)
    await member.get(`/api/restaurants/${slug}/notifications`).expect(403)
    await post(member, `restaurants/${slug}/notifications/test`).send({}).expect(403)
    await put(member, `restaurants/${slug}`)
      .send({ name: 'Role Guard Bistro', address: '10 Guard Lane', hours: '9 to 10', alerts: shopInfo.alerts })
      .expect(403)
  }

  // Manager staff can access /tables and update shop info, but cannot read notifications, send test alerts, or change alerts
  await staffManager.get(`/api/restaurants/${slug}/tables`).expect(200)
  await put(staffManager, `restaurants/${slug}`)
    .send({ name: 'Role Guard Bistro', address: '10 Guard Lane', hours: '9 to 10' })
    .expect(204)
  await put(staffManager, `restaurants/${slug}`)
    .send({ name: 'Role Guard Bistro', address: '10 Guard Lane', hours: '9 to 10', alerts: shopInfo.alerts })
    .expect(403)
  await staffManager.get(`/api/restaurants/${slug}/notifications`).expect(403)
  await post(staffManager, `restaurants/${slug}/notifications/test`).send({}).expect(403)
  const mgrState = (await staffManager.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(mgrState.restaurant.alerts, undefined)

  // Guest places a dine-in online order with personal details and verifies payment twice
  const diner = request.agent(sApp)
  await post(diner, 'auth/guest-session').send({}).expect(200)
  const otherGuest = request.agent(sApp)
  await post(otherGuest, 'auth/guest-session').send({}).expect(200)
  const signedCustomer = request.agent(sApp)
  await post(signedCustomer, 'auth/register')
    .send({ name: 'Normal Customer', email: 'sgcust@example.org', password: 'fictional-test-password', role: 'customer' })
    .expect(200)

  const placed = (
    await post(diner, `restaurants/${slug}/orders`)
      .send({
        type: 'dine-in',
        tableToken: table1.token,
        customerName: 'Private Guest Name',
        customerPhone: '+919900001111',
        note: '',
        payment: 'online',
        items: [{ id: dishId, qty: 1 }],
      })
      .expect(201)
  ).body

  const sig = hmac('guard-secret-12345', `${placed.payment.orderId}|pay_guard_1`)
  const verifyUrl = `restaurants/${slug}/orders/${placed.id}/pay/verify`
  await post(diner, verifyUrl).set('X-Order-Tracking-Token', placed.trackingToken).send({ paymentId: 'pay_guard_1', signature: sig }).expect(200)
  await post(diner, verifyUrl).set('X-Order-Tracking-Token', placed.trackingToken).send({ paymentId: 'pay_guard_1', signature: sig }).expect(200)

  // settleOrder alerted only once across duplicate payment verification
  const alertsFeed = (await owner.get(`/api/restaurants/${slug}/notifications`).expect(200)).body.notifications
  const orderAlerts = alertsFeed.filter((n) => n.type === 'newOrder')
  assert.equal(orderAlerts.length, 1)
  assert.ok(!JSON.stringify(orderAlerts).includes('Private Guest Name'))
  assert.ok(!JSON.stringify(orderAlerts).includes('+919900001111'))

  // Guests never receive wifiPassword, table tokens, alerts, or other customers' details
  for (const viewer of [request(sApp), otherGuest, signedCustomer]) {
    const state = (await viewer.get(`/api/restaurants/${slug}/state`).expect(200)).body
    const tokRes = (await viewer.get(`/api/t/${table1.token}`).expect(200)).body
    const dir = (await viewer.get('/api/restaurants').expect(200)).body
    for (const payload of [JSON.stringify(state), JSON.stringify(tokRes), JSON.stringify(dir)]) {
      assert.ok(!payload.includes('SuperSecretWifiPassword'))
      assert.ok(!payload.includes(table1.token))
      assert.ok(!payload.includes('+919876540001'))
      assert.ok(!payload.includes('Private Guest Name'))
      assert.ok(!payload.includes('+919900001111'))
    }
    assert.equal(state.restaurant.alerts, undefined)
    assert.equal(state.restaurant.wifiPassword, undefined)
    assert.ok(state.tables.every((t) => t.token === undefined))
    assert.deepEqual(state.orders, [])
  }

  await otherGuest.get(`/api/restaurants/${slug}/tables`).expect(401)
  await otherGuest.get(`/api/restaurants/${slug}/notifications`).expect(401)
  await signedCustomer.get(`/api/restaurants/${slug}/tables`).expect(403)
  await signedCustomer.get(`/api/restaurants/${slug}/notifications`).expect(403)
})
