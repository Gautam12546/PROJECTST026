// Table model, random QR tokens, /t/<token>, proof-of-table access, deletion guards, and idempotent migration.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { migrateTables } from '../src/tables.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test' })
const origin = cfg.APP_ORIGIN
let db, app

const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
const put = (a, path) => a.put('/api/' + path).set('Origin', origin)
const patch = (a, path) => a.patch('/api/' + path).set('Origin', origin)
const del = (a, path) => a.delete('/api/' + path).set('Origin', origin)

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
  await post(owner, `restaurants/${body.slug}/menu`).send({ name: 'Paneer Curry', category: 'Mains', price: 220 }).expect(201)
  return body.slug
}

before(async () => {
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg)
})

test('Table model stores owner, number, and random token; /state never exposes tokens', async () => {
  const ownerA = await who('tblOwnerA', 'owner')
  const ownerB = await who('tblOwnerB', 'owner')
  const guest = await who('tblGuest', 'customer')
  const slugA = await openShop(ownerA, 'Table House A')
  const slugB = await openShop(ownerB, 'Table House B')

  // Public and guest /state must NEVER contain table tokens
  const anonState = (await request(app).get(`/api/restaurants/${slugA}/state`).expect(200)).body
  const guestState = (await guest.get(`/api/restaurants/${slugA}/state`).expect(200)).body
  const ownerState = (await ownerA.get(`/api/restaurants/${slugA}/state`).expect(200)).body
  assert.equal(anonState.tables.length, 3)
  assert.ok(anonState.tables.every((t) => t.token === undefined && typeof t.number === 'number'))
  assert.ok(guestState.tables.every((t) => t.token === undefined))
  assert.ok(ownerState.tables.every((t) => t.token === undefined))

  // Only the manager of that restaurant can read tokens via GET /tables
  await request(app).get(`/api/restaurants/${slugA}/tables`).expect(401)
  await guest.get(`/api/restaurants/${slugA}/tables`).expect(403)
  await ownerB.get(`/api/restaurants/${slugA}/tables`).expect(403)

  const tablesA = (await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body
  const tablesB = (await ownerB.get(`/api/restaurants/${slugB}/tables`).expect(200)).body
  assert.equal(tablesA.length, 3)
  assert.ok(tablesA.every((t) => typeof t.token === 'string' && t.token.length >= 16))
  // Tokens are globally unique across restaurants
  const allTokens = new Set([...tablesA, ...tablesB].map((t) => t.token))
  assert.equal(allTokens.size, tablesA.length + tablesB.length)

  // DB record has ownerId, number, token
  const ownerDoc = await db.collection('users').findOne({ email: 'tblownera@example.org' })
  const rawRow = await db.collection('tables').findOne({ id: tablesA[0].id })
  assert.equal(rawRow.ownerId, ownerDoc._id)
  assert.equal(rawRow.number, 1)

  // Owner can add a table; duplicate table number is rejected; non-owner rejected
  await post(guest, `restaurants/${slugA}/tables`).send({ number: 4, seats: 6 }).expect(403)
  await post(ownerB, `restaurants/${slugA}/tables`).send({ number: 4, seats: 6 }).expect(403)
  await post(ownerA, `restaurants/${slugA}/tables`).send({ number: 1, seats: 4 }).expect(409)
  const created = (await post(ownerA, `restaurants/${slugA}/tables`).send({ number: 12, seats: 6 }).expect(201)).body
  assert.equal(created.number, 12)
  assert.equal(created.seats, 6)
  assert.ok(typeof created.token === 'string' && created.token.length >= 16)
})

test('Token route /api/t/:token resolves menu and proves table presence; legacy URLs stay restricted to menu & ordering', async () => {
  const owner = await who('tokOwner', 'owner')
  const guest = await who('tokGuest', 'customer')
  const slug = await openShop(owner, 'Token Bistro')
  await put(owner, `restaurants/${slug}`)
    .send({ name: 'Token Bistro', address: '1 Rd', hours: '9-9', wifiName: 'Bistro5G', wifiPassword: 'pass-table-only' })
    .expect(204)

  const table2 = (await owner.get(`/api/restaurants/${slug}/tables`).expect(200)).body.find((t) => t.number === 2)
  const dishId = (await request(app).get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  // /api/t/:token resolves active shop and table number; unknown or suspended returns 404
  await request(app).get('/api/t/unknown_token_value').expect(404)
  const resolved = (await request(app).get(`/api/t/${table2.token}`).expect(200)).body
  assert.deepEqual(resolved, { slug, tableNumber: 2, seats: 4 })
  const hybrid = (
    await post(request(app), 'tables/resolve')
      .send({ slug, tableNumber: 2, token: table2.token })
      .expect(200)
  ).body
  assert.deepEqual(hybrid, { slug, tableNumber: 2, seats: 4 })
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: 3, token: table2.token }).expect(404)
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: 2, token: 'wrong_token_123' }).expect(404)

  // Unpaid/suspended restaurant token returns 404
  await db.collection('restaurants').updateOne({ slug }, { $set: { suspended: true } })
  await request(app).get(`/api/t/${table2.token}`).expect(404)
  await db.collection('restaurants').updateOne({ slug }, { $set: { suspended: false } })

  await patch(owner, `restaurants/${slug}/tables/${table2.id}`).send({ isActive: false }).expect(200)
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: 2, token: table2.token }).expect(404)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'dine-in', tableId: 2, note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  const rotated = (await post(owner, `restaurants/${slug}/tables/${table2.id}/regenerate-token`).send({}).expect(200)).body
  assert.notEqual(rotated.token, table2.token)
  await request(app).get(`/api/t/${table2.token}`).expect(404)
  await patch(owner, `restaurants/${slug}/tables/${table2.id}`).send({ isActive: true }).expect(200)
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: 2, token: table2.token }).expect(404)
  await post(request(app), 'tables/resolve').send({ slug, tableNumber: 2, token: rotated.token }).expect(200)

  // WiFi and table-service require tableToken, rejecting legacy tableId
  await request(app).get(`/api/restaurants/${slug}/wifi?tableId=2`).expect(400)
  await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=bad_token_123`).expect(403)
  const wifi = (await request(app).get(`/api/restaurants/${slug}/wifi?tableToken=${rotated.token}`).expect(200)).body
  assert.deepEqual(wifi, { wifiName: 'Bistro5G', wifiPassword: 'pass-table-only' })

  await post(request(app), `restaurants/${slug}/table-service`).send({ tableId: 2, type: 'waiter' }).expect(400)
  await post(request(app), `restaurants/${slug}/table-service`).send({ tableToken: 'bad_token_123', type: 'bill' }).expect(403)
  const srv = (await post(request(app), `restaurants/${slug}/table-service`).send({ tableToken: rotated.token, type: 'bill' }).expect(201)).body
  assert.equal(srv.tableId, 2)

  // Dine-in orders must use the scanned table token; client-supplied table IDs are not authoritative.
  const byToken = (
    await post(guest, `restaurants/${slug}/orders`)
      .send({ type: 'dine-in', tableToken: rotated.token, note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
      .expect(201)
  ).body
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'dine-in', tableId: 1, note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'dine-in', tableId: 1, tableToken: rotated.token, note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
    .expect(400)
  await post(guest, `restaurants/${slug}/orders`)
    .send({ type: 'dine-in', tableToken: 'bad_token_123', note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
    .expect(400)

  const orders = (await owner.get(`/api/restaurants/${slug}/state`)).body.orders
  assert.equal(orders.find((o) => o.id === byToken.id).tableId, 2)
})

test('Deleting a table refuses if open orders exist and preserves old order snapshots once deleted', async () => {
  const owner = await who('delOwner', 'owner')
  const guest = await who('delGuest', 'customer')
  const stranger = await who('delStranger', 'owner')
  const slug = await openShop(owner, 'Delete Guard Grill')

  const table3 = (await owner.get(`/api/restaurants/${slug}/tables`).expect(200)).body.find((t) => t.number === 3)
  const dishId = (await request(app).get(`/api/restaurants/${slug}/state`)).body.menu[0].id

  const ord = (
    await post(guest, `restaurants/${slug}/orders`)
      .send({ type: 'dine-in', tableToken: table3.token, note: '', payment: 'table', items: [{ id: dishId, qty: 1 }] })
      .expect(201)
  ).body

  // Refused while open order exists, and non-owner cannot delete
  await del(stranger, `restaurants/${slug}/tables/${table3.id}`).expect(403)
  await del(owner, `restaurants/${slug}/tables/${table3.id}`).expect(409)

  // Serve the order, then deletion succeeds
  for (const s of ['preparing', 'ready', 'served']) await patch(owner, `restaurants/${slug}/orders/${ord.id}`).send({ status: s }).expect(204)
  await del(owner, `restaurants/${slug}/tables/${table3.id}`).expect(204)

  // Old QR token now returns 404, while old order snapshot stays intact
  await request(app).get(`/api/t/${table3.token}`).expect(404)
  const snapshot = (await owner.get(`/api/restaurants/${slug}/state`)).body.orders.find((o) => o.id === ord.id)
  assert.equal(snapshot.tableId, 3)
  assert.equal(snapshot.items[0].name, 'Paneer Curry')
})

test('Bulk table creation skips occupied numbers and keeps token URLs isolated by restaurant', async () => {
  const ownerA = await who('bulkOwnerA', 'owner')
  const ownerB = await who('bulkOwnerB', 'owner')
  const slugA = await openShop(ownerA, 'Bulk QR A')
  const slugB = await openShop(ownerB, 'Bulk QR B')

  const result = (
    await post(ownerA, `restaurants/${slugA}/tables/bulk`)
      .send({ startNumber: 1, endNumber: 5, seats: 6 })
      .expect(201)
  ).body
  assert.deepEqual(result.created.map((table) => table.number), [4, 5])
  assert.deepEqual(result.skippedExisting, [1, 2, 3])
  assert.deepEqual(result.skippedCapacity, [])

  const tableA = result.created[0]
  await post(ownerB, `restaurants/${slugB}/tables`).send({ number: 4, seats: 4 }).expect(201)
  const tableB = (await ownerB.get(`/api/restaurants/${slugB}/tables`).expect(200)).body.find((table) => table.number === 4)
  assert.notEqual(tableA.token, tableB.token)
  await post(request(app), 'tables/resolve').send({ slug: slugB, tableNumber: 4, token: tableA.token }).expect(404)
  await post(request(app), 'tables/resolve').send({ slug: slugA, tableNumber: 4, token: tableB.token }).expect(404)

  const updated = (await patch(ownerA, `restaurants/${slugA}/tables/${tableA.id}`).send({ tableName: 'Patio', seats: 8, isActive: false }).expect(200)).body
  assert.equal(updated.tableName, 'Patio')
  assert.equal(updated.seats, 8)
  assert.equal(updated.isActive, false)
  assert.equal((await ownerA.get(`/api/restaurants/${slugA}/tables`).expect(200)).body.find((table) => table.id === tableA.id).token, tableA.token)
})

test('Migration creates missing Table records idempotently without duplicate tokens or altering numbers/seats', async () => {
  const migDb = fakeDb()
  await indexes(migDb)
  await migDb.collection('restaurants').insertOne({
    _id: 'shop-mig-1',
    slug: 'legacy-place',
    name: 'Legacy Place',
    ownerId: 'owner-1',
    tables: [
      { id: 1, seats: 2 },
      { id: 5, seats: 8 },
    ],
  })

  await migrateTables(migDb)
  const firstRun = await migDb.collection('tables').find({ restaurantId: 'shop-mig-1' }).sort({ number: 1 }).toArray()
  assert.equal(firstRun.length, 2)
  assert.deepEqual(
    firstRun.map((t) => ({ number: t.number, seats: t.seats, ownerId: t.ownerId })),
    [
      { number: 1, seats: 2, ownerId: 'owner-1' },
      { number: 5, seats: 8, ownerId: 'owner-1' },
    ],
  )

  // Running migration a second time creates zero duplicates and preserves existing tokens
  await migrateTables(migDb)
  const secondRun = await migDb.collection('tables').find({ restaurantId: 'shop-mig-1' }).sort({ number: 1 }).toArray()
  assert.equal(secondRun.length, 2)
  assert.deepEqual(
    secondRun.map((t) => t.token),
    firstRun.map((t) => t.token),
  )
})
