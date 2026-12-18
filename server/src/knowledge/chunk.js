import { getEncoding } from 'js-tiktoken'
import { fail } from '../config.js'

const tokenizer = getEncoding('cl100k_base')
export function tokens(text) {
  return tokenizer.encode(text, [], [])
}
const validBoundary = (ids, at) =>
  !tokenizer.decode(ids.slice(Math.max(0, at - 6), at)).endsWith('\ufffd')
export function chunkText(raw) {
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!text || text.includes('\0')) fail(422, 'Upload a readable text document. Scans need OCR first.')
  if (text.length > 400000) fail(413, 'Split this document into smaller files.')
  const ids = tokens(text)
  if (ids.length > 100000) fail(413, 'Maximum 100,000 tokens per document.')
  const rows = []
  for (let start = 0; start < ids.length;) {
    let end = Math.min(start + 480, ids.length)
    if (end < ids.length) {
      // Prefer paragraphs, then complete sentences, within the target window.
      let sentence = 0
      for (let at = end; at >= start + 400; at--) {
        const tail = tokenizer.decode(ids.slice(at - 7, at))
        if (/\n\n$/.test(tail)) {
          end = at
          break
        }
        if (!sentence && /[.!?।。]\s*$|\n$/.test(tail)) sentence = at
        if (at === start + 400 && sentence) end = sentence
      }
      while (!validBoundary(ids, end)) end--
    }
    rows.push({
      ordinal: rows.length,
      text: tokenizer.decode(ids.slice(start, end)),
      tokenStart: start,
      tokenEnd: end,
    })
    if (end === ids.length) break
    start = end - 80
    while (!validBoundary(ids, start)) start++
  }
  return rows
}
