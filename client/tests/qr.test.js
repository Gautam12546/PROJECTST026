import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTableQrTarget } from '../src/features/qr/scanUrl.js'

test('parseTableQrTarget accepts hybrid, legacy-token and legacy table URLs and rejects invalid ones', () => {
  assert.deepEqual(parseTableQrTarget('https://restro.example/t/AbCdEf1234567890'), {
    kind: 'token',
    token: 'AbCdEf1234567890',
    path: '/t/AbCdEf1234567890',
  })
  assert.deepEqual(parseTableQrTarget('http://localhost:3000/t/xYz_123-456/'), {
    kind: 'token',
    token: 'xYz_123-456',
    path: '/t/xYz_123-456',
  })
  assert.deepEqual(parseTableQrTarget('/t/token123456'), {
    kind: 'token',
    token: 'token123456',
    path: '/t/token123456',
  })
  assert.deepEqual(parseTableQrTarget('https://restro.example/r/spice-route/table/4'), {
    kind: 'legacy',
    slug: 'spice-route',
    tableId: 4,
    path: '/r/spice-route/table/4',
  })
  assert.deepEqual(parseTableQrTarget('https://restro.example/menu/spice-route/4?token=secureToken123'), {
    kind: 'restaurant-table',
    slug: 'spice-route',
    tableId: 4,
    token: 'secureToken123',
    path: '/menu/spice-route/4?token=secureToken123',
  })

  // Unrelated / malformed / non-http schemes rejected
  assert.equal(parseTableQrTarget('https://evil.example/login'), null)
  assert.equal(parseTableQrTarget('javascript:alert(1)'), null)
  assert.equal(parseTableQrTarget('https://restro.example/t/short'), null)
  assert.equal(parseTableQrTarget('https://restro.example/menu/spice-route/4'), null)
  assert.equal(parseTableQrTarget('https://restro.example/menu/spice-route/4?token=short'), null)
  assert.equal(parseTableQrTarget('not a url'), null)
})
