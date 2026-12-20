// The built-in assistant: no API key, no network. Answers come from each restaurant's own data.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { config } from '../src/config.js'
import { indexes } from '../src/db.js'
import { fakeDb } from './helpers/fakeDb.js'

const cfg = config({ NODE_ENV: 'test' })
const origin = cfg.APP_ORIGIN
let db, app, A, B, ownerA, ownerB, guest, menuA
const post = (a, path) => a.post('/api/' + path).set('Origin', origin)
async function who(name, role = 'customer') {
  const a = request.agent(app)
  await post(a, 'auth/register').send({ name, email: `${name}@example.org`, password: 'fictional-test-password', role }).expect(200)
  return a
}
async function openShop(owner, name, extra = {}) {
  const { body } = await post(owner, 'restaurants').send({ name, address: '12 Lake Road, Pune', hours: '11am to 11pm', phone: '+91 98765 43210', ...extra }).expect(201)
  const { body: o } = await post(owner, `restaurants/${body.slug}/subscription`).send({}).expect(201)
  await post(owner, `restaurants/${body.slug}/subscription/verify`).send({ orderId: o.orderId }).expect(200)
  return body.slug
}
const dish = (name, price, category, tags = [], prep = 10, desc = '') => ({ name, price, category, tags, prep, desc })
/** Ask the assistant and return the final turn from the event stream. */
async function ask(agent, message, slug, page = 'general', tableId, conversationId) {
  const res = await post(agent, 'ai/chat')
    .send({ message, slug, page, ...(tableId ? { tableId } : {}), ...(conversationId ? { conversationId } : {}) })
    .expect(200)
  const events = res.text.split('\n\n').filter((e) => e.startsWith('event:')).map((e) => ({ type: e.match(/^event: (\w+)/)[1], data: JSON.parse(e.match(/data: (.*)$/m)[1]) }))
  const error = events.find((e) => e.type === 'error')
  assert.ok(!error, error && error.data.message)
  const streamed = events.filter((e) => e.type === 'delta').map((e) => e.data.text).join('')
  const done = { ...events.find((e) => e.type === 'done').data, conversationId: events.find((e) => e.type === 'session').data.conversationId }
  assert.equal(streamed, done.answer, 'the streamed text equals the saved answer')
  return done
}
const upload = (agent, slug, name, body, visibility = 'guest') =>
  agent.post('/api/ai/ingest').set('Origin', origin).field('slug', slug).field('visibility', visibility).attach('file', Buffer.from(body), name)

before(async () => {
  assert.equal(cfg.OPENAI_API_KEY, undefined)
  assert.equal(cfg.ASSISTANT_MODE, 'local')
  db = fakeDb()
  await indexes(db)
  app = createApp(db, cfg) // no model, no embeddings: only the built-in assistant
  ownerA = await who('ownerA', 'owner')
  ownerB = await who('ownerB', 'owner')
  guest = await who('diner')
  A = await openShop(ownerA, 'Alpha Kitchen')
  B = await openShop(ownerB, 'Beta Bistro')
  for (const d of [
    dish('Paneer Tikka', 240, 'Starters', ['vegetarian', 'spicy', 'gluten-free'], 14, 'Charred paneer with mint chutney'),
    dish('Hara Bhara Kebab', 190, 'Starters', ['vegetarian'], 12, 'Spinach and pea patties'),
    dish('Chicken Seekh Kebab', 290, 'Starters', ['spicy'], 16, 'Minced chicken on skewers'),
    dish('Jain Dal Makhani', 220, 'Mains', ['vegetarian', 'jain', 'gluten-free'], 15, 'Black lentils, no onion or garlic'),
    dish('Butter Chicken', 340, 'Mains', [], 20, 'Creamy tomato gravy'),
    dish('Vegan Buddha Bowl', 260, 'Mains', ['vegetarian', 'vegan'], 12),
    dish('Gulab Jamun', 120, 'Desserts', ['vegetarian'], 5, 'Warm milk dumplings in syrup'),
    dish('Masala Chai', 60, 'Drinks', ['vegetarian'], 4),
  ])
    await post(ownerA, `restaurants/${A}/menu`).send(d).expect(201)
  await post(ownerB, `restaurants/${B}/menu`).send(dish('Beta secret pasta', 410, 'Mains', ['vegetarian'])).expect(201)
  menuA = (await request(app).get(`/api/restaurants/${A}/state`)).body.menu
})

test('Menu questions: diet, budget, category, price and comparison', async () => {
  const veg = await ask(guest, 'Which vegetarian mains cost under ₹300?', A, 'menu')
  assert.match(veg.answer, /Jain Dal Makhani/)
  assert.match(veg.answer, /Vegan Buddha Bowl/)
  assert.doesNotMatch(veg.answer, /Butter Chicken|Paneer Tikka|Gulab/)
  assert.equal(veg.sources[0].title, 'Current menu')

  assert.match((await ask(guest, 'Which Jain dishes are available?', A)).answer, /Jain Dal Makhani/)
  const dessert = await ask(guest, 'What desserts cost less than ₹150?', A)
  assert.match(dessert.answer, /Gulab Jamun/)
  assert.doesNotMatch(dessert.answer, /Chai/)
  assert.match((await ask(guest, 'How much is the paneer tikka?', A)).answer, /₹240/)
  assert.match((await ask(guest, 'Suggest a drink under ₹150', A)).answer, /Masala Chai/)
  assert.match((await ask(guest, 'non veg starters', A)).answer, /Chicken Seekh Kebab/)
  const table = await ask(guest, 'Compare the vegetarian starters', A)
  assert.match(table.answer, /\| Dish \| Price/)
  assert.match((await ask(guest, 'what is your cheapest dish', A)).answer.split('\n').find((l) => l.startsWith('- ')), /Masala Chai/)
  // Nothing matches: say so and offer the closest dish instead of inventing one.
  const none = await ask(guest, 'a dessert under ₹50', A)
  assert.match(none.answer, /closest is \*\*Gulab Jamun\*\*/)
  // Allergy wording never claims safety.
  assert.match((await ask(guest, 'I am allergic to nuts, what is gluten free?', A)).answer, /confirm with the staff/)
})

test('Restaurant details, payments and cancelling come from that restaurant', async () => {
  assert.match((await ask(guest, 'When is the restaurant open?', A)).answer, /11am to 11pm/)
  assert.match((await ask(guest, 'what is the address', A)).answer, /12 Lake Road/)
  assert.match((await ask(guest, 'phone number?', A)).answer, /98765 43210/)
  const pay = await ask(guest, 'How can I pay at the table?', A)
  assert.match(pay.answer, /pay at the counter/)
  assert.doesNotMatch(pay.answer, /online/i) // Alpha has not connected Razorpay
  assert.match((await ask(guest, 'What is the cancellation policy?', A)).answer, /My orders/)
})

test('Orders: guests see only their own; only the restaurant owner sees its kitchen queue', async () => {
  assert.match((await ask(guest, 'Show my recent orders', A)).answer, /no orders/)
  const table2Token = (await ownerA.get(`/api/restaurants/${A}/tables`).expect(200)).body.find((table) => table.number === 2).token
  const order = { type: 'dine-in', tableId: 2, tableToken: table2Token, note: '', payment: 'table', items: [{ id: menuA.find((m) => m.name === 'Paneer Tikka').id, qty: 2 }] }
  const placed = (await post(guest, `restaurants/${A}/orders`).send(order).expect(201)).body
  const mine = await ask(guest, 'What’s the status of my last order?', A, 'orders')
  assert.match(mine.answer, new RegExp(placed.id.slice(-4).toUpperCase()))
  assert.match(mine.answer, /received by the kitchen/)
  assert.match(mine.answer, /2× Paneer Tikka/)
  const other = await who('someoneelse')
  assert.match((await ask(other, 'my orders', A)).answer, /no orders/)

  assert.match((await ask(guest, 'Summarize the active kitchen queue', A)).answer, /only visible to the restaurant owner/)
  assert.match((await ask(ownerB, 'Summarize the active kitchen queue', A, 'work')).answer, /only visible to the restaurant owner/)
  const queue = await ask(ownerA, 'Summarize the active kitchen queue', A, 'work')
  assert.match(queue.answer, /1 active order/)
  assert.match(queue.answer, /table 2/)
  assert.match(queue.answer, /2× Paneer Tikka/)
  assert.match((await ask(ownerA, 'How many orders today?', A, 'work')).answer, /1 order, ₹480/)
  assert.match((await ask(ownerA, 'what are the best sellers', A, 'work')).answer, /Paneer Tikka.*2 ordered/)
  assert.equal((await ask(ownerB, 'Summarize the active kitchen queue', B, 'work')).answer.includes('empty'), true) // B never sees A's order
})

test('Anonymous table guests can use restaurant-scoped AI without exposing another session or restaurant history', async () => {
  const anonymous = request.agent(app)
  const { body: session } = await post(anonymous, 'auth/guest-session').send({}).expect(200)
  const tableId = (await request(app).get(`/api/restaurants/${A}/state`).expect(200)).body.tables[0].id
  const tableIdB = (await request(app).get(`/api/restaurants/${B}/state`).expect(200)).body.tables[0].id
  const tableToken = (await ownerA.get(`/api/restaurants/${A}/tables`).expect(200)).body.find((table) => table.number === tableId).token
  const dishId = menuA.find((m) => m.name === 'Paneer Tikka').id
  const order = (
    await post(anonymous, `restaurants/${A}/orders`)
      .send({ type: 'dine-in', tableId, tableToken, note: '', payment: 'table', customerName: 'Anonymous diner', items: [{ id: dishId, qty: 1 }] })
      .expect(201)
  ).body

  const ownOrders = await ask(anonymous, 'Show my recent orders', A, 'orders', tableId)
  assert.match(ownOrders.answer, new RegExp(order.id.slice(-4).toUpperCase()))
  assert.match(ownOrders.answer, /Paneer Tikka/)
  assert.match((await ask(anonymous, 'Show my recent orders', B, 'orders', tableIdB, ownOrders.conversationId)).answer, /no orders/)
  assert.equal((await ask(anonymous, 'open the restaurants', A, 'general', tableId)).action.route, `/r/${A}/table/${tableId}`)
  assert.equal((await ask(anonymous, 'help me open a support ticket', A, 'orders', tableId)).action, null)
  await post(anonymous, 'ai/chat').send({ message: 'hello', slug: A }).expect(200)

  const stranger = request.agent(app)
  const { body: strangerSession } = await post(stranger, 'auth/guest-session').send({}).expect(200)
  assert.match((await ask(stranger, 'Show my recent orders', A, 'orders', tableId)).answer, /no orders/)
  const ownTurns = await db.collection('turns').find({ guestSessionId: session.guest.id }).toArray()
  assert.ok(ownTurns.length > 0)
  const [restaurantA, restaurantB] = await Promise.all([
    db.collection('restaurants').findOne({ slug: A }),
    db.collection('restaurants').findOne({ slug: B }),
  ])
  const sharedConversation = ownTurns.filter((turn) => turn.conversationId === ownOrders.conversationId)
  assert.deepEqual(
    new Set(sharedConversation.map((turn) => String(turn.restaurantId))),
    new Set([String(restaurantA._id), String(restaurantB._id)]),
  )
  assert.equal((await db.collection('turns').find({ guestSessionId: strangerSession.guest.id }).toArray()).length, 1)
})

test('Documents: uploaded by a restaurant, found by keywords, kept inside that restaurant and its audience', async () => {
  await upload(ownerA, A, 'house-rules.md', '# House rules\n\nOur Wi-Fi password is alphawifi2026. Children under ten eat free on Sundays.\n\nWe do not take table reservations for groups above twelve.').expect(201)
  await upload(ownerA, A, 'staff-service-guidelines.md', '# Staff service guidelines\n\nGreet every table within two minutes. Offer water before taking the order.', 'staff').expect(201)
  await upload(ownerB, B, 'beta-rules.md', '# Beta rules\n\nThe Beta Wi-Fi password is betawifi.').expect(201)

  const wifi = await ask(guest, 'What is the wifi password?', A)
  assert.match(wifi.answer, /alphawifi2026/)
  assert.doesNotMatch(wifi.answer, /betawifi/)
  assert.equal(wifi.sources[0].source, 'house-rules.md')
  assert.match((await ask(guest, 'do kids eat free?', A)).answer, /Children under ten eat free/)
  // Staff-only: the owner finds it, a guest does not.
  assert.match((await ask(ownerA, 'Find our staff service guidelines', A, 'work')).answer, /Greet every table/)
  assert.match((await ask(guest, 'Find our staff service guidelines', A)).answer, /couldn’t find/)
  // Another restaurant's documents stay with that restaurant.
  assert.match((await ask(guest, 'wifi password', B)).answer, /betawifi/)
  assert.doesNotMatch((await ask(guest, 'wifi password', B)).answer, /alphawifi/)
  // Replacing text with nonsense finds nothing rather than inventing an answer.
  assert.match((await ask(guest, 'quantum zeppelin schedule', A)).answer, /couldn’t find/)
})

test('Pages, support tickets and owner help', async () => {
  assert.deepEqual((await ask(ownerA, 'Open the kitchen board', A, 'work')).action, { kind: 'navigate', route: '/owner/orders', label: 'Open kitchen' })
  assert.match((await ask(guest, 'open the kitchen board', A)).answer, /only available to the restaurant owner/)
  assert.equal((await ask(guest, 'Open my cart', A)).action.route, '/customer/cart')
  assert.equal((await ask(guest, 'go to the menu', A)).action.route, `/r/${A}/menu`)
  assert.equal((await ask(guest, 'open the admin page', A)).action, null)
  const ticket = await ask(guest, 'Help me open a support ticket about a cold dish', A, 'orders')
  assert.equal(ticket.action.kind, 'supportTicket')
  // Nothing is sent until the person confirms; a stranger cannot confirm it.
  const confirm = (a) => post(a, 'ai/confirm').send({ conversationId: ticket.conversationId, actionId: ticket.action.id })
  await confirm(await who('stranger')).expect(404)
  await confirm(guest).expect(200)
  assert.match((await ask(ownerA, 'How do I print table QR codes?', A, 'work')).answer, /QR codes/)
  assert.match((await ask(ownerA, 'how do I connect razorpay?', A, 'work')).answer, /Online payments/)
  // Without a restaurant, menu questions point to the directory.
  const nowhere = await ask(guest, 'what vegetarian dishes do you have?')
  assert.equal(nowhere.action.route, '/restaurants')
  assert.match((await ask(guest, 'hello', A)).answer, /Hello/)
})

test('Another restaurant\'s menu never leaks, and unknown restaurants are refused', async () => {
  assert.doesNotMatch((await ask(guest, 'what is on the menu', A)).answer, /Beta secret pasta/)
  assert.match((await ask(guest, 'beta secret pasta price', B)).answer, /₹410/)
  await post(guest, 'ai/chat').send({ message: 'hi', slug: 'no-such-place', page: 'menu' }).expect(404)
})
