import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getGuestDiningContext,
  isGuestDiningPathAllowed,
  saveGuestDiningContext,
} from '../src/features/guestDining.js'

test('Guest dining context persists valid table scope and restricts navigation', () => {
  const values = new Map()
  globalThis.localStorage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  }

  assert.equal(saveGuestDiningContext('spice-route', 3), true)
  assert.deepEqual(getGuestDiningContext(), { slug: 'spice-route', tableId: 3 })
  assert.equal(saveGuestDiningContext('../admin', 3), false)
  assert.equal(isGuestDiningPathAllowed('/r/spice-route/table/3'), true)
  assert.equal(isGuestDiningPathAllowed('/t/valid_table_token_123'), true)
  assert.equal(isGuestDiningPathAllowed('/t/bad'), false)
  assert.equal(isGuestDiningPathAllowed(`/staff/accept/${'a'.repeat(64)}`), true)
  assert.equal(isGuestDiningPathAllowed('/staff/accept/not-a-token'), false)
  assert.equal(isGuestDiningPathAllowed('/customer/cart'), true)
  assert.equal(isGuestDiningPathAllowed('/customer/orders/order-id'), true)
  for (const path of ['/', '/restaurants', '/login', '/register', '/owner/new', '/admin', '/r/other/menu'])
    assert.equal(isGuestDiningPathAllowed(path), false, path)
})
