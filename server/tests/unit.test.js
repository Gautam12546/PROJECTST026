// Database-free checks. Run with: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { config } from '../src/config.js'
import { MENU, TABLES, CATEGORIES, LOOK, ARTS, RESTAURANT } from '../src/data/seed.js'
import { createApp } from '../src/app.js'

test('Config: defaults, lists of origins, empty env values and production rules', () => {
  const c = config({})
  assert.equal(c.PORT, 5000)
  assert.deepEqual(c.APP_ORIGINS, ['http://localhost:3000'])
  assert.deepEqual(config({ APP_ORIGIN: 'http://a.test, http://b.test:81/' }).APP_ORIGINS, ['http://a.test', 'http://b.test:81'])
  assert.equal(config({ PORT: '', OPENAI_API_KEY: '' }).PORT, 5000)
  assert.equal(config({ OPENAI_API_KEY: '' }).OPENAI_API_KEY, undefined)
  assert.throws(() => config({ NODE_ENV: 'production', APP_ORIGIN: 'http://x.test' }), /HTTPS/)
  assert.throws(() => config({ COOKIE_SAMESITE: 'none' }), /HTTPS/)
  assert.equal(config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test', COOKIE_SAMESITE: 'none' }).COOKIE_SAMESITE, 'none')
  assert.throws(() => config({ PORT: 'abc' }), /PORT/)
  assert.equal(config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test' }).SEED_SAMPLE_MENU, false)
  assert.throws(() => config({ NODE_ENV: 'production', APP_ORIGIN: 'https://x.test', SEED_SAMPLE_MENU: 'true' }), /SEED_SAMPLE_MENU/)
})
test('Seed data is internally consistent', () => {
  assert.equal(new Set(MENU.map((m) => m.id)).size, MENU.length)
  for (const m of MENU) {
    assert.ok(CATEGORIES.includes(m.category), m.name)
    assert.ok(ARTS.includes(m.art), m.name)
    assert.equal(m.colors.length, 3)
    assert.ok(Number.isInteger(m.price) && m.price > 0)
  }
  assert.deepEqual(Object.keys(LOOK).sort(), [...CATEGORIES].sort())
  assert.equal(new Set(TABLES.map((t) => t.id)).size, TABLES.length)
  assert.ok(RESTAURANT.slug && RESTAURANT.name)
})
test('API without a database: CSRF guard, CORS and unknown routes', async () => {
  const { default: request } = await import('supertest')
  const db = { command: async () => ({ ok: 1 }), collection: () => ({}) }
  const app = createApp(db, config({ NODE_ENV: 'test' }))
  const ok = await request(app).get('/api/health').set('Origin', 'http://localhost:3000')
  assert.equal(ok.body.ok, true)
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:3000')
  assert.equal(ok.headers['access-control-allow-credentials'], 'true')
  const foreign = await request(app).get('/api/health').set('Origin', 'https://evil.test')
  assert.equal(foreign.headers['access-control-allow-origin'], undefined)
  await request(app).post('/api/auth/logout').set('Origin', 'https://evil.test').expect(403)
  await request(app).post('/api/orders').set('Cookie', 'sid=abc').send({}).expect(403)
  const nf = await request(app).get('/api/nope')
  assert.equal(nf.status, 404)
  assert.equal(nf.body.message, 'Endpoint not found.')
})
