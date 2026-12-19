import multer from 'multer'
import { extname, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { clean, fail } from '../config.js'
import { chunkText } from './chunk.js'

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024, fields: 4, fieldSize: 512 },
}).single('file')
export async function extract(file) {
  if (!file) fail(400, 'Select one PDF, Markdown, or text file.')
  const ext = extname(file.originalname).toLowerCase()
  const pdf = file.buffer.subarray(0, 5).toString() === '%PDF-'
  if (!['.md', '.markdown', '.txt', '.pdf'].includes(ext) || pdf !== (ext === '.pdf'))
    fail(415, 'File type does not match an accepted document.')
  if (!pdf) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(file.buffer)
    } catch {
      fail(422, 'Please upload UTF-8 text.')
    }
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({
    data: new Uint8Array(file.buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > 150) fail(413, 'Maximum 150 pages.')
    let text = ''
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      text += content.items.map((t) => t.str + (t.hasEOL ? '\n' : ' ')).join('') + '\n\n'
      page.cleanup()
      if (text.length > 400000) fail(413, 'Split this PDF into smaller files.')
    }
    return text
  } catch (e) {
    if (e.expose) throw e
    fail(422, 'This PDF could not be read. Check encryption or export as text.')
  } finally {
    await task.destroy()
  }
}

/** scope is a restaurant id, or 'platform' for documents every restaurant's assistant may use. */
export async function ingest(db, file, body, embed, actor, scope = 'platform') {
  const { title, visibility } = z
    .object({ title: clean(160).optional(), visibility: z.enum(['guest', 'staff']).default('staff') })
    .strict()
    .parse(body)
  const text = await extract(file)
  const source = basename(file.originalname)
    .split('')
    .filter((c) => c.charCodeAt(0) >= 32)
    .join('')
    .slice(0, 180)
  const docId = createHash('sha256')
    .update(scope + '\0' + visibility + '\0' + text)
    .digest('hex')
  const docs = db.collection('documents'),
    chunks = db.collection('chunks')
  const meta = { source, title: title || source, visibility, restaurantId: scope, createdAt: new Date() }
  const rows = chunkText(text)
  await docs.insertOne({
    _id: docId,
    ...meta,
    createdBy: actor,
    count: rows.length,
    status: 'processing',
  })
  try {
    for (let i = 0; i < rows.length; i += 32) {
      const batch = rows.slice(i, i + 32)
      // Without an embedding service the built-in assistant searches the text by keywords instead.
      const vectors = embed ? await embed(batch.map((row) => row.text)) : null
      if (
        vectors &&
        (vectors.length !== batch.length || vectors.some((v) => v.length !== 1536 || !v.every(Number.isFinite)))
      )
        fail(502, 'Embedding service returned a mismatched vector.')
      await chunks.insertMany(
        batch.map((row, j) => ({ ...row, ...meta, docId, ...(vectors ? { embedding: vectors[j] } : {}), active: false })),
      )
    }
    await chunks.updateMany({ docId }, { $set: { active: true } })
    await docs.updateOne({ _id: docId }, { $set: { status: 'ready' } })
    return { id: docId, ...meta, count: rows.length }
  } catch (e) {
    await chunks.deleteMany({ docId })
    await docs.deleteOne({ _id: docId })
    throw e
  }
}
