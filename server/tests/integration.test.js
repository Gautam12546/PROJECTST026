import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { MockLanguageModelV3, simulateReadableStream } from 'ai/test'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { connect, indexes } from '../src/db.js'
import { lookup, schemas } from '../src/ai/tools.js'
import { retrieve } from '../src/knowledge/retrieve.js'
import { seedSample } from '../src/seed.js'

let instance,
  db,
  client,
  app,
  alice,
  bob,
  admin,
  owner,
  agentCalls = 0
const cfg = config({ NODE_ENV: 'test' })
const vector = (value) => [value, 1 - value, ...Array(1534).fill(0)]
const embed = async (inputs) => inputs.map((s) => vector(s.includes('no-match') ? 0 : 1))
const usage = { inputTokens: { total: 20 }, outputTokens: { total: 8 } }
let toolName = 'queryAppDatabase',
  toolInput = {},
  repeat = false,
  answer = 'Paneer Tikka is ₹240 [1].'
const model = new MockLanguageModelV3({
  doGenerate: async ({ prompt }) => {
    agentCalls++
    const done = !repeat && prompt.at(-1).role === 'tool'
    return {
      content: done
        ? [{ type: 'text', text: 'Enough evidence.' }]
        : [{ type: 'tool-call', toolCallId: randomUUID(), toolName, input: JSON.stringify(toolInput) }],
      finishReason: { unified: done ? 'stop' : 'tool-calls' },
      usage,
      warnings: [],
    }
  },
  doStream: async () => ({
    stream: simulateReadableStream({
      initialDelayInMs: null,
      chunkDelayInMs: null,
      chunks: [
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: '0' },
        ...[answer.slice(0, 5), answer.slice(5)].map((delta) => ({
          type: 'text-delta',
          id: '0',
          delta,
        })),
        { type: 'text-end', id: '0' },
        { type: 'finish', finishReason: { unified: 'stop' }, usage },
      ],
    }),
  }),
})
const post = (actor, path) => actor.post('/api/' + path).set('Origin', cfg.APP_ORIGIN)
const session = async (name, role = 'customer') => {
  const a = request.agent(app)
  const email = name + '@example.org'
  await post(a, 'auth/register').send({ name, email, password: 'fictional-test-password' }).expect(200)
  if (role !== 'customer') await db.collection('users').updateOne({ email }, { $set: { role } })
  return a
}
before(async () => {
  instance = await MongoMemoryServer.create({
    binary: { version: '7.0.24' },
    instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
  })
  ;({ db, client } = await connect(instance.getUri('test')))
  await indexes(db)
  app = createApp(db, cfg, { model, embed })
  alice = await session('alice')
  bob = await session('bob')
  owner = await session('owner', 'owner')
  admin = await session('admin', 'admin')
  await seedSample(db, () => {}) // the free sample restaurant "spice-route", owned by the first owner account
})
after(async () => {
  await client?.close()
  await instance?.stop()
})

test('Sessions, origin protection, role restrictions and logout', async () => {
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer demo:admin@demo.restro')
    .expect(401)
  await alice
    .post('/api/ai/chat')
    .set('Origin', 'https://invalid.example')
    .send({ message: 'Hi' })
    .expect(403)
  await post(alice, 'auth/register')
    .send({ role: 'admin', email: 'xx@example.org', name: 'xx', password: 'test12345678' })
    .expect(400)
  await post(alice, 'restaurants/spice-route/menu').send({}).expect(403)
  const a = request.agent(app)
  await post(a, 'auth/login').send({ email: 'alice@example.org', password: 'wrong' }).expect(401)
  const login = await post(a, 'auth/login')
    .send({ email: 'alice@example.org', password: 'fictional-test-password' })
    .expect(200)
  assert.match(login.headers['set-cookie'][0], /HttpOnly/)
  assert.equal(login.body.user.role, 'customer')
  await post(a, 'auth/logout').expect(204)
  await a.get('/api/auth/me').expect(401)
})
test('The server prices dishes, prevents cross-user reads and enforces kitchen transitions', async () => {
  const tableToken = (await owner.get('/api/restaurants/spice-route/tables').expect(200)).body.find((table) => table.number === 1).token
  const input = { type: 'dine-in', tableId: 1, tableToken, note: '', payment: 'table', items: [{ id: 'spice-route-m1', qty: 2 }] }
  await post(alice, 'restaurants/spice-route/orders')
    .send({ ...input, total: 1 })
    .expect(400)
  const {
    body: { id },
  } = await post(alice, 'restaurants/spice-route/orders').send(input).expect(201)
  assert.equal((await alice.get('/api/me/overview')).body.orders[0].total, 480)
  assert.equal((await bob.get('/api/me/overview')).body.orders.length, 0)
  const patch = (agent, status) =>
    agent
      .patch('/api/restaurants/spice-route/orders/' + id)
      .set('Origin', cfg.APP_ORIGIN)
      .send({ status })
  await patch(bob, 'cancelled').expect(409)
  await patch(alice, 'preparing').expect(403)
  await patch(owner, 'ready').expect(409)
  await patch(owner, 'preparing').expect(204)
  const u = await db.collection('users').findOne({ name: 'alice' })
  const options = { resource: 'myOrders', orderId: id, search: null }
  const shop = await db.collection('restaurants').findOne({ slug: 'spice-route' })
  assert.equal((await lookup(db, u, options, shop))[0].status, 'preparing')
  assert.deepEqual(await lookup(db, { _id: 'other', role: 'customer' }, options, shop), [])
  assert.deepEqual(await lookup(db, u, { ...options, resource: 'kitchen' }, shop), [])
  assert.equal(schemas.queryAppDatabase.safeParse({ ...options, userId: u._id }).success, false)
})
test('Admin-only ingestion, duplicate protection and hybrid search with visibility filters', async () => {
  const upload = (agent, name, content, scope) =>
    post(agent, 'ai/ingest').field('visibility', scope).attach('file', Buffer.from(content), name)
  await upload(alice, 'guide.txt', 'Private', 'staff').expect(403)
  await upload(admin, 'guide.pdf', 'Plain text', 'staff').expect(415)
  await upload(admin, 'empty.md', '   ', 'guest').expect(422)
  await upload(admin, 'staff.md', 'Kitchen staff can book shift swaps.', 'staff').expect(201)
  await upload(admin, 'guide.txt', 'Refunds are handled at the counter.', 'guest').expect(201)
  await upload(admin, 'copy.txt', 'Refunds are handled at the counter.', 'guest').expect(409)
  const hits = await retrieve(db, 'local', embed, { role: 'customer' }, { query: 'Refunds' })
  assert.deepEqual(
    hits.map((h) => h.source),
    ['guide.txt'],
  )
  assert.ok(hits[0].rankScore > 1 / 61)
  assert.equal(
    (await retrieve(db, 'local', embed, { role: 'owner' }, { query: 'swaps', source: 'staff.md' }))
      .length,
    1,
  )
  assert.equal(
    (await retrieve(db, 'local', embed, { role: 'customer' }, { query: 'swaps', source: 'staff.md' }))
      .length,
    0,
  )
})
const send = async (actor, message, extra = {}) => {
  const res = await post(actor, 'ai/chat')
    .send({ message, ...extra })
    .expect(200)
    .expect('Content-Type', /text\/event-stream/)
  const events = res.text
    .trim()
    .split('\n\n')
    .filter((x) => x.startsWith('event:'))
    .map((frame) => {
      const [event, data] = frame.split('\n')
      return { event: event.slice(7), data: JSON.parse(data.slice(6)) }
    })
  assert.equal(events.at(-1).event, 'done', res.text.slice(-350))
  return { events, conversationId: events[0].data.conversationId, ...events.at(-1).data }
}
test('AI SDK calls real tool handlers and streams deltas, sources and scoped Mongo memory', async () => {
  toolName = 'queryAppDatabase'
  toolInput = { resource: 'menu', search: 'paneer', orderId: null }
  const result = await send(alice, 'What does paneer cost?', { slug: 'spice-route' })
  assert.equal(result.events.filter((x) => x.event === 'delta').length, 2)
  assert.match(result.sources[0].excerpt, /240/)
  assert.match(result.answer, /\[1\]/)
  const url = '/api/ai/conversations/' + result.conversationId
  assert.equal((await alice.get(url)).body[0].answer, result.answer)
  assert.deepEqual((await bob.get(url)).body, [])
  toolName = 'searchKnowledgeBase'
  toolInput = { query: 'refunds', source: 'guide.txt' }
  answer = 'Go to the counter [1].'
  const follow = await send(alice, 'And refunds?', { conversationId: result.conversationId })
  assert.equal(follow.sources[0].source, 'guide.txt')
  assert.equal((await alice.get(url)).body.length, 2)
  assert.ok(
    model.doGenerateCalls
      .at(-1)
      .prompt.some((m) => JSON.stringify(m).includes('What does paneer cost?')),
  )
})
test('No evidence produces an abstention and tool loops stop after four planning calls', async () => {
  repeat = true
  agentCalls = 0
  toolName = 'searchKnowledgeBase'
  toolInput = { query: 'no-match', source: 'missing.txt' }
  const result = await send(bob, 'No information?')
  assert.equal(agentCalls, 4)
  assert.match(result.answer, /couldn’t find/)
  repeat = false
})
test('Tickets require confirmation by their author, are immutable, expire, and cannot be duplicated', async () => {
  toolName = 'executeAppAction'
  toolInput = { action: 'supportTicket', destination: null, summary: 'Please check my bill.' }
  const { conversationId, action } = await send(alice, 'Draft a ticket about my bill')
  assert.equal(await db.collection('tickets').countDocuments(), 0)
  const body = { conversationId, actionId: action.id }
  await post(bob, 'ai/confirm').send(body).expect(404)
  await post(alice, 'ai/confirm')
    .send({ ...body, summary: 'altered' })
    .expect(400)
  await post(alice, 'ai/confirm').send(body).expect(200)
  await post(alice, 'ai/confirm').send(body).expect(200)
  assert.equal(await db.collection('tickets').countDocuments(), 1)
  const second = await send(alice, 'Another ticket')
  await db
    .collection('turns')
    .updateOne({ _id: second.id }, { $set: { 'action.expiresAt': new Date(0) } })
  await post(alice, 'ai/confirm')
    .send({ conversationId: second.conversationId, actionId: second.action.id })
    .expect(404)
})
test('Navigation is allowlisted for each role', async () => {
  toolName = 'executeAppAction'
  toolInput = { action: 'navigate', destination: 'kitchen', summary: null }
  assert.equal((await send(alice, 'Open kitchen')).action, null)
  assert.equal((await send(owner, 'Open kitchen')).action.route, '/owner/orders')
})

test('Takeaway orders need no table, duplicate lines are merged, and bad tables are rejected', async () => {
  const base = { note: '', payment: 'counter' }
  const tableToken = (await owner.get('/api/restaurants/spice-route/tables').expect(200)).body.find((table) => table.number === 1).token
  await post(alice, 'restaurants/spice-route/orders').send({ ...base, type: 'dine-in', tableId: 99, tableToken, items: [{ id: 'spice-route-m1', qty: 1 }] }).expect(400)
  await post(alice, 'restaurants/spice-route/orders').send({ ...base, type: 'dine-in', tableId: 1, items: [{ id: 'spice-route-m1', qty: 1 }] }).expect(400)
  const { body } = await post(alice, 'restaurants/spice-route/orders')
    .send({ ...base, type: 'takeaway', items: [{ id: 'spice-route-m8', qty: 1 }, { id: 'spice-route-m8', qty: 2 }] })
    .expect(201)
  const mine = (await alice.get('/api/me/overview')).body.orders.find((o) => o.id === body.id)
  assert.equal(mine.tableId, null)
  assert.equal(mine.items.length, 1)
  assert.equal(mine.total, 180)
})
test('Public state exposes tables and categories; reviews list only real written reviews', async () => {
  const anon = (await request(app).get('/api/restaurants/spice-route/state').expect(200)).body
  assert.ok(anon.tables.length > 0 && anon.categories.includes('Mains'))
  assert.equal(anon.orders.length, 0)
  const empty = (await request(app).get('/api/restaurants/spice-route/reviews').expect(200)).body
  assert.equal(empty.reviews.length, 0)
  const { body } = await post(alice, 'restaurants/spice-route/orders')
    .send({ type: 'takeaway', note: '', payment: 'counter', items: [{ id: 'spice-route-m9', qty: 1 }] })
    .expect(201)
  await post(owner, 'restaurants/spice-route/orders').send({}).expect(400)
  const step = (status) => owner.patch('/api/restaurants/spice-route/orders/' + body.id).set('Origin', cfg.APP_ORIGIN).send({ status })
  await step('preparing').expect(204)
  await step('ready').expect(204)
  await step('served').expect(204)
  await alice.patch('/api/restaurants/spice-route/orders/' + body.id).set('Origin', cfg.APP_ORIGIN).send({ rating: 5, review: 'Lovely jeera rice.' }).expect(204)
  const after = (await request(app).get('/api/restaurants/spice-route/reviews').expect(200)).body
  assert.equal(after.reviews[0].review, 'Lovely jeera rice.')
  assert.match(after.reviews[0].name, /^alice$/)
  assert.equal(after.average, 5)
})
test('Several client origins are accepted, others refused, and preflight succeeds', async () => {
  const multi = createApp(db, config({ NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:3000,http://127.0.0.1:3000' }), { model, embed })
  const pre = await request(multi).options('/api/orders').set('Origin', 'http://127.0.0.1:3000').set('Access-Control-Request-Method', 'POST')
  assert.equal(pre.headers['access-control-allow-origin'], 'http://127.0.0.1:3000')
  assert.equal(pre.headers['access-control-allow-credentials'], 'true')
  const bad = await request(multi).get('/api/health').set('Origin', 'https://evil.example')
  assert.equal(bad.headers['access-control-allow-origin'], undefined)
})
