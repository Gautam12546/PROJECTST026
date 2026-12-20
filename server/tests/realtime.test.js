// Realtime SSE, table services, WiFi access control, and public rate-limit tests.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { lookup } from '../src/ai/tools.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test' })
const origin = cfg.APP_ORIGIN
let db, app, server, baseUrl

const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
const put = (a, path) => a.put('/api/' + path).set('Origin', origin)
const patch = (a, path) => a.patch('/api/' + path).set('Origin', origin)

async function who(name, role = 'customer') {
  const a = request.agent(app)
  const res = await post(a, 'auth/register')
    .send({ name, email: `${name}@example.org`, password: 'fictional-test-password', role })
    .expect(200)
  a._sidCookie = res.headers['set-cookie']?.[0]?.split(';')[0] || ''
  return a
}

async function openShop(owner, name) {
  const { body } = await post(owner, 'restaurants').send({ name, address: '1 Test Street' }).expect(201)
  const sub = (await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)).body
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: sub.orderId }).expect(200)
  await post(owner, `restaurants/${body.slug}/menu`)
    .send({ name: `${name} Dish`, category: 'Mains', price: 150 })
    .expect(201)
  return body.slug
}

const cookieOf = (agent) => agent._sidCookie || ''

function openSse(path, cookie) {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl + path)
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: 'GET',
        headers: cookie ? { Cookie: cookie } : {},
      },
      (res) => {
        const events = []
        let buf = ''
        let closed = false
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          buf += chunk
          const frames = buf.split(/\r?\n\r?\n/)
          buf = frames.pop()
          for (const frame of frames) {
            if (!frame || frame.startsWith(':')) continue
            const event = frame.match(/^event:\s*(\w+)/m)?.[1]
            const data = frame.match(/^data:\s*(.+)$/m)?.[1]
            if (event && data) events.push({ event, data: JSON.parse(data) })
          }
        })
        res.on('end', () => {
          closed = true
        })
        res.on('close', () => {
          closed = true
        })
        resolve({
          status: res.statusCode,
          headers: res.headers,
          events,
          isClosed: () => closed,
          close: () =>
            new Promise((done) => {
              if (closed) return done()
              res.once('close', done)
              req.destroy()
              setTimeout(done, 50)
            }),
        })
      },
    )
    req.on('error', reject)
    req.end()
  })
}

async function waitFor(fn, timeoutMs = 1500) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 20))
  }
  throw new Error('Timed out waiting for condition')
}

before(async () => {
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg)
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      baseUrl = `http://127.0.0.1:${addr.port}`
      resolve()
    })
  })
})

after(async () => {
  await new Promise((resolve) => server?.close(resolve) || resolve())
})

test('WiFi password is excluded from /state, directory and AI responses, and requires a valid table on an active shop', async () => {
  const owner = await who('wifiowner', 'owner')
  const guest = await who('wifiguest', 'customer')
  const stranger = await who('wifistranger', 'owner')
  const slug = await openShop(owner, 'WiFi Cafe')

  await put(guest, `restaurants/${slug}`).send({ name: 'WiFi Cafe', address: '1 Road', hours: '9-9', wifiName: 'Hack' }).expect(403)
  await put(stranger, `restaurants/${slug}`).send({ name: 'WiFi Cafe', address: '1 Road', hours: '9-9', wifiName: 'Hack' }).expect(403)
  await put(owner, `restaurants/${slug}`)
    .send({
      name: 'WiFi Cafe',
      address: '1 Road',
      hours: '9-9',
      wifiName: 'CafeGuest5G',
      wifiPassword: 'secret-wifi-password-99',
    })
    .expect(204)

  // Absent from public and owner /state
  const publicState = (await request(app).get(`/api/restaurants/${slug}/state`).expect(200)).body
  const ownerState = (await owner.get(`/api/restaurants/${slug}/state`).expect(200)).body
  assert.equal(publicState.restaurant.wifiName, undefined)
  assert.equal(publicState.restaurant.wifiPassword, undefined)
  assert.equal(publicState.restaurant.hasWifi, true)
  assert.equal(ownerState.restaurant.wifiName, 'CafeGuest5G')
  assert.equal(ownerState.restaurant.hasWifiPassword, true)
  assert.equal(ownerState.restaurant.wifiPassword, undefined)
  assert.ok(!JSON.stringify(publicState).includes('secret-wifi-password-99'))
  assert.ok(!JSON.stringify(ownerState).includes('secret-wifi-password-99'))

  // Absent from directory
  const dir = (await request(app).get('/api/restaurants').expect(200)).body
  assert.ok(dir.some((s) => s.slug === slug))
  assert.ok(!JSON.stringify(dir).includes('secret-wifi-password-99'))
  assert.ok(!JSON.stringify(dir).includes('CafeGuest5G'))

  // Absent from AI tool lookup and AI chat response
  const shopDoc = await db.collection('restaurants').findOne({ slug })
  const guestDoc = await db.collection('users').findOne({ email: 'wifiguest@example.org' })
  const aiLookup = await lookup(db, guestDoc, { resource: 'restaurant', search: null, orderId: null }, shopDoc)
  assert.ok(!JSON.stringify(aiLookup).includes('secret-wifi-password-99'))
  assert.ok(!JSON.stringify(aiLookup).includes('CafeGuest5G'))
  const aiChat = await post(guest, 'ai/chat').send({ message: 'What is the wifi password?', slug }).expect(200)
  assert.ok(!aiChat.text.includes('secret-wifi-password-99'))
  assert.ok(!aiChat.text.includes('CafeGuest5G'))

  // Requires valid tableToken on /wifi (legacy tableId is refused)
  const ownerTables = (await owner.get(`/api/restaurants/${slug}/tables`).expect(200)).body
  const tok2 = ownerTables.find((t) => t.number === 2).token
  await request(app).get(`/api/restaurants/${slug}/wifi`).expect(400)
  await request(app).get(`/api/restaurants/${slug}/wifi?tableId=2`).expect(400)
  await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=wrongtoken123`).expect(403)
  const wifiRes = (await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=${tok2}`).expect(200)).body
  assert.deepEqual(wifiRes, { wifiName: 'CafeGuest5G', wifiPassword: 'secret-wifi-password-99' })

  // Blocked when shop is expired or unpaid
  await db.collection('restaurants').updateOne({ slug }, { $set: { 'plan.paidUntil': Date.now() - 1000 } })
  await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=${tok2}`).expect(403)
  await db.collection('restaurants').updateOne({ slug }, { $set: { 'plan.paidUntil': Date.now() + 86400000 } })

  // /wifi is rate-limited (30/min, including the requests above)
  let limited = false
  for (let i = 0; i < 30; i++) {
    const res = await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=${tok2}`)
    if (res.status === 429) {
      limited = true
      break
    }
    assert.equal(res.status, 200)
  }
  assert.equal(limited, true)
})

test('Table service enforces validation, single open request, atomic cooldown, 24h cleanup, and owner-only resolution', async () => {
  const ownerA = await who('srvownerA', 'owner')
  const ownerB = await who('srvownerB', 'owner')
  const guest = await who('srvguest', 'customer')
  const slugA = await openShop(ownerA, 'Service Bistro')
  const slugB = await openShop(ownerB, 'Other Bistro')
  const tokA1 = (await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body.find((t) => t.number === 1).token

  // Validation and tableToken proof
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableId: 1, type: 'waiter' }).expect(400)
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: 'unknown_token_123', type: 'waiter' }).expect(403)
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'invalid' }).expect(400)
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'waiter', extra: 1 }).expect(400)

  // Unauthenticated table guest can create one open request
  const first = (await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'waiter' }).expect(201)).body
  assert.equal(first.status, 'open')
  assert.equal(first.tableId, 1)
  assert.equal(first.repeated, false)

  // Repeating while open returns the existing one without creating a second
  const repeat = (await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'waiter' }).expect(200)).body
  assert.equal(repeat.id, first.id)
  assert.equal(repeat.repeated, true)

  // Separate type ("bill") at the same table has its own slot
  const bill = (await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'bill' }).expect(201)).body
  assert.notEqual(bill.id, first.id)

  // Only Owner A sees serviceRequests in /state
  assert.equal((await ownerA.get(`/api/restaurants/${slugA}/state`).expect(200)).body.serviceRequests.length, 2)
  assert.equal((await ownerB.get(`/api/restaurants/${slugA}/state`).expect(200)).body.serviceRequests.length, 0)
  assert.equal((await guest.get(`/api/restaurants/${slugA}/state`).expect(200)).body.serviceRequests.length, 0)
  assert.equal((await request(app).get(`/api/restaurants/${slugA}/state`).expect(200)).body.serviceRequests.length, 0)

  // Authorisation on PATCH
  await patch(guest, `restaurants/${slugA}/table-service/${first.id}`).send({ status: 'done' }).expect(403)
  await patch(ownerB, `restaurants/${slugA}/table-service/${first.id}`).send({ status: 'done' }).expect(403)
  await patch(ownerB, `restaurants/${slugB}/table-service/${first.id}`).send({ status: 'done' }).expect(404)
  await patch(ownerA, `restaurants/${slugA}/table-service/${first.id}`).send({ status: 'done' }).expect(204)

  // Cooldown is still enforced atomically even after staff marks done
  const blocked = await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA1, type: 'waiter' }).expect(429)
  assert.ok(blocked.body.retryAfterSeconds >= 1)

  // Requests older than 24 hours are deleted automatically
  const shopA = await db.collection('restaurants').findOne({ slug: slugA })
  await db.collection('service_requests').insertOne({
    id: 'old-req-24h',
    restaurantId: shopA._id,
    restaurantSlug: slugA,
    tableId: 2,
    type: 'waiter',
    status: 'open',
    createdAt: Date.now() - 25 * 3600000,
    expiresAt: new Date(Date.now() - 3600000),
  })
  const stateAfterPrune = (await ownerA.get(`/api/restaurants/${slugA}/state`).expect(200)).body
  assert.ok(!stateAfterPrune.serviceRequests.some((r) => r.id === 'old-req-24h'))
  assert.equal(await db.collection('service_requests').findOne({ id: 'old-req-24h' }), null)

  // Public /state allows >= 120 requests per minute per IP + restaurant (shared WiFi)
  for (let i = 0; i < 125; i++) await request(app).get(`/api/restaurants/${slugA}/state`).expect(200)
})

test('SSE enforces auth, proxy headers, connection limits, tenant/guest isolation, and closes on logout', async () => {
  const ownerA = await who('sseownerA', 'owner')
  const ownerB = await who('sseownerB', 'owner')
  const guest1 = await who('sseguest1', 'customer')
  const guest2 = await who('sseguest2', 'customer')
  const slugA = await openShop(ownerA, 'SSE Kitchen A')
  const slugB = await openShop(ownerB, 'SSE Kitchen B')
  const dishA = (await request(app).get(`/api/restaurants/${slugA}/state`)).body.menu[0].id

  const [cookieOwnerA, cookieOwnerB, cookieGuest1, cookieGuest2] = [
    cookieOf(ownerA),
    cookieOf(ownerB),
    cookieOf(guest1),
    cookieOf(guest2),
  ]

  // Unauthenticated and unauthorized subscriptions rejected
  const unauth = await openSse('/api/events', '')
  assert.equal(unauth.status, 401)
  await unauth.close()

  const guestShopSub = await openSse(`/api/events?slug=${slugA}`, cookieGuest1)
  assert.equal(guestShopSub.status, 403)
  await guestShopSub.close()

  const crossOwnerSub = await openSse(`/api/events?slug=${slugA}`, cookieOwnerB)
  assert.equal(crossOwnerSub.status, 403)
  await crossOwnerSub.close()

  // Valid streams: proxy headers and isolation
  const sOwnerA = await openSse(`/api/events?slug=${slugA}`, cookieOwnerA)
  const sOwnerB = await openSse(`/api/events?slug=${slugB}`, cookieOwnerB)
  const sGuest1 = await openSse('/api/events', cookieGuest1)
  const sGuest2 = await openSse('/api/events', cookieGuest2)

  assert.equal(sOwnerA.status, 200)
  assert.equal(sOwnerA.headers['x-accel-buffering'], 'no')
  assert.match(sOwnerA.headers['cache-control'], /no-transform/)
  await waitFor(() => sOwnerA.events.some((e) => e.event === 'ready'))
  await waitFor(() => sGuest1.events.some((e) => e.event === 'ready'))

  // Guest 1 places order at Shop A (Table 1); Guest 2 is also at Table 1 -> Guest 2 must NOT receive it; Owner B must NOT receive it
  const ord = (
    await post(guest1, `restaurants/${slugA}/orders`)
      .send({ type: 'dine-in', tableId: 1, note: '', payment: 'table', items: [{ id: dishA, qty: 1 }] })
      .expect(201)
  ).body

  await waitFor(() => sOwnerA.events.some((e) => e.event === 'order' && e.data.order.id === ord.id))
  await waitFor(() => sGuest1.events.some((e) => e.event === 'order' && e.data.order.id === ord.id))

  // Owner A updates order status
  await patch(ownerA, `restaurants/${slugA}/orders/${ord.id}`).send({ status: 'preparing' }).expect(204)
  await waitFor(() => sGuest1.events.some((e) => e.event === 'order' && e.data.order.status === 'preparing'))

  // Guest calls waiter at Shop A -> only Owner A receives service event
  const tokA3 = (await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body.find((t) => t.number === 3).token
  await post(request(app), `restaurants/${slugA}/table-service`).send({ tableToken: tokA3, type: 'waiter' }).expect(201)
  await waitFor(() => sOwnerA.events.some((e) => e.event === 'service' && e.data.request.tableId === 3))

  // Assert strict isolation: Guest 2 got zero order/service events, Owner B got zero Shop A events
  assert.equal(sGuest2.events.filter((e) => e.event !== 'ready').length, 0)
  assert.equal(sOwnerB.events.filter((e) => e.event !== 'ready').length, 0)
  assert.equal(sGuest1.events.filter((e) => e.event === 'service').length, 0)

  // Connection limit per user (max 5)
  const extras = []
  for (let i = 0; i < 4; i++) {
    const s = await openSse('/api/events', cookieGuest2)
    assert.equal(s.status, 200)
    extras.push(s)
  }
  const sixth = await openSse('/api/events', cookieGuest2)
  assert.equal(sixth.status, 429)
  await sixth.close()
  for (const s of extras) await s.close()

  // Closing a stream removes dead listener from hub
  await sGuest2.close()
  await waitFor(() => app.locals.hub.stats().connections === 3)

  // Logout closes active SSE stream for that session
  await post(guest1, 'auth/logout').expect(204)
  await waitFor(() => sGuest1.isClosed())

  // Session expiry closes active SSE stream automatically
  const shortUser = await who('shortlived', 'customer')
  const { createHash } = await import('node:crypto')
  const rawSid = decodeURIComponent(cookieOf(shortUser).replace(/^sid=/, ''))
  const sidHash = createHash('sha256').update(rawSid).digest('hex')
  await db.collection('sessions').updateOne({ _id: sidHash }, { $set: { expiresAt: new Date(Date.now() + 120) } })
  const sShort = await openSse('/api/events', cookieOf(shortUser))
  assert.equal(sShort.status, 200)
  await waitFor(() => sShort.isClosed(), 1500)
  assert.ok(sShort.events.some((e) => e.event === 'expired'))

  await Promise.all([sOwnerA.close(), sOwnerB.close(), sGuest1.close(), sShort.close()])
  await waitFor(() => app.locals.hub.stats().connections === 0)
})
