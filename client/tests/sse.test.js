import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readEvents } from '../src/services/events.js'

test('SSE reader handles split UTF-8, heartbeat, CRLF and a missing completion event', async () => {
  const bytes = new TextEncoder().encode(
    ': ping\r\n\r\nevent: delta\r\ndata: {"text":"₹300 🍴"}\r\n\r\nevent: done\ndata: {"id":1}\n\n',
  )
  const stream = new ReadableStream({
    start(c) {
      for (const n of bytes) c.enqueue(Uint8Array.of(n))
      c.close()
    },
  })
  const seen = []
  await readEvents(stream, (type, d) => seen.push([type, d]))
  assert.deepEqual(seen, [
    ['delta', { text: '₹300 🍴' }],
    ['done', { id: 1 }],
  ])
  await assert.rejects(
    readEvents(new Response('event: delta\ndata: {}\n\n').body, () => {}),
    /interrupted/,
  )
})

