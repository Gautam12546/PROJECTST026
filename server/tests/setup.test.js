import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { connect } from '../src/db.js'
import { config } from '../src/config.js'
import { createApp } from '../src/app.js'
import request from 'supertest'

test('Fresh setup is repeatable and the seeded admin can sign in without a provider key', async () => {
  const server = await MongoMemoryServer.create({
    binary: { version: '7.0.24' },
    instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
  })
  const env = {
    MONGODB_URI: server.getUri('setup'),
    ADMIN_EMAIL: 'admin@example.org',
    ADMIN_PASSWORD: randomUUID(),
    OWNER_EMAIL: 'owner@example.org',
    OWNER_PASSWORD: randomUUID(),
    VECTOR_MODE: 'local',
    NODE_ENV: 'test',
  }
  const { db, client } = await connect(env.MONGODB_URI)
  try {
    for (let n = 0; n < 2; n++)
      await promisify(execFile)(process.execPath, ['src/setup.js', '--sample-menu'], {
        env: { ...process.env, ...env },
      })
    assert.equal(await db.collection('menu').countDocuments(), 14)
    assert.equal(await db.collection('users').countDocuments(), 2)
    const cfg = config(env)
    const admin = request.agent(createApp(db, cfg))
    const login = await admin
      .post('/api/auth/login')
      .set('Origin', cfg.APP_ORIGIN)
      .send({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
      .expect(200)
    assert.equal(login.body.user.role, 'admin')
    const snapshot = await admin.get('/api/me/overview').expect(200)
    assert.equal(snapshot.body.accounts.length, 2)
    assert.equal(snapshot.body.restaurants[0].slug, 'spice-route')
    await admin.post('/api/ai/chat').set('Origin', cfg.APP_ORIGIN).send({ message: 'Hello' }).expect(200) // built-in assistant, no key needed
  } finally {
    await client.close()
    await server.stop()
  }
})
