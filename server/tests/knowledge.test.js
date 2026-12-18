import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { extract, ingest } from '../src/knowledge/ingest.js'
import { tokens, chunkText } from '../src/knowledge/chunk.js'
import { cosine, fuse, retrieve } from '../src/knowledge/retrieve.js'

test('Unicode document splits near sentence boundaries with bounded overlap', () => {
  const raw = 'A new paragraph about our late seating rules. कुल ₹250 for two. 🍲\n\n'.repeat(120).trim()
  const chunks = chunkText(raw)
  assert.ok(chunks.length > 3)
  assert.equal(chunks.at(-1).tokenEnd, tokens(raw).length)
  chunks.forEach(({ tokenStart, tokenEnd, text }, i) => {
    assert.ok(!text.includes('\ufffd'))
    if (i < chunks.length - 1) assert.ok(tokenEnd - tokenStart <= 480 && tokenEnd - tokenStart >= 395)
    if (i) assert.ok(Math.abs(chunks[i - 1].tokenEnd - tokenStart - 80) < 4)
  })
  assert.throws(() => chunkText('   '), /readable/)
})
test('PDF parsing extracts text on multiple pages and rejects invalid PDF contents', async () => {
  const pdf = await PDFDocument.create()
  pdf.addPage().drawText('Dinner begins at six.')
  pdf.addPage().drawText('Last orders at ten.')
  const text = await extract({ originalname: 'hours.pdf', buffer: Buffer.from(await pdf.save()) })
  assert.match(text, /Dinner begins at six\./)
  assert.match(text, /Last orders at ten\./)
  await assert.rejects(
    extract({ originalname: 'hours.pdf', buffer: Buffer.from('incorrect header') }),
    /type/,
  )
})
test('Cosine similarity and rank fusion deduplicate overlapping results', () => {
  assert.equal(cosine([1, 0], [0, 2]), 0)
  assert.equal(cosine([1, 0], [-1, 0]), -1)
  const a = { docId: 'a', ordinal: 1 },
    b = { docId: 'b', ordinal: 1 }
  assert.deepEqual(
    fuse([a, b], [b], 2).map((x) => x.docId),
    ['b', 'a'],
  )
})
test('Atlas pipeline applies metadata filters before and after nearest neighbor search', async () => {
  let pipeline
  const db = {
    collection: () => ({
      aggregate: (p) => {
        pipeline = p
        return { toArray: async () => [] }
      },
      find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }),
    }),
  }
  await retrieve(
    db,
    'atlas',
    async () => [[1, 0]],
    { role: 'customer' },
    { query: 'dinner', source: 'hours.md', k: 3 },
  )
  const first = pipeline[0].$vectorSearch
  assert.deepEqual(first.filter, {
    visibility: { $in: ['guest'] },
    restaurantId: { $in: ['platform'] },
    active: true,
    source: 'hours.md',
  })
  assert.deepEqual(pipeline[1].$match, first.filter)
  assert.equal(first.index, 'restro_chunks')
})
test('A failed embedding batch removes partial documents and chunks', async () => {
  const deleted = []
  const db = {
    collection: (name) => ({
      insertOne: async () => {},
      deleteMany: async () => deleted.push(name),
      deleteOne: async () => deleted.push(name),
    }),
  }
  await assert.rejects(
    ingest(db, { originalname: 'a.txt', buffer: Buffer.from('Some text') }, {}, async () => [[4]], 'a'),
    /mismatched/,
  )
  assert.deepEqual(deleted, ['chunks', 'documents'])
})
test('Missing or fabricated citations are replaced with an abstention', async () => {
  const { validateCitations } = await import('../src/ai/agent.js')
  const sources = [{ id: 1 }]
  assert.match(validateCitations('Unreferenced', sources), /couldn’t verify/)
  assert.match(validateCitations('Mixed [1] [42]', sources), /couldn’t verify/)
  assert.equal(validateCitations('Cited [1]', sources), 'Cited [1]')
})
