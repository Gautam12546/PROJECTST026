import { z } from 'zod'
import { clean } from '../config.js'

// Words that carry no meaning for searching.
const STOP = new Set(
  `a an the and or of to for in on at is are was were be do does did can could would should will i me my we our you your it its this that these those
what which when where who whom how why there any some all about find show tell give list please have has had get got want need like available info information
with without from into than then also just only more most very much many am if no not but as by so up out too im ive dont don ll`.split(/\s+/),
)
/** Lower-cases and trims a word to a rough stem: "dishes" -> "dish", "cakes" -> "cake", "policies" -> "policy". */
export function stem(word) {
  let w = word.toLowerCase()
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && /(ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1)
  return w
}
export const words = (text) => (String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).map(stem)
export const meaningful = (text) => words(text).filter((w) => w.length > 1 && !STOP.has(w))

const querySchema = z
  .object({ query: clean(500), source: clean(180).optional(), k: z.number().int().min(1).max(6).default(3) })
  .strict()

/** The most relevant paragraph(s) of a chunk for these terms, trimmed for display. */
function excerptOf(text, terms) {
  const parts = text.split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z0-9#*-])/).map((p) => p.trim()).filter(Boolean)
  const scored = parts.map((p, i) => ({ p, i, s: terms.filter((t) => words(p).includes(t)).length }))
  const best = scored.reduce((a, b) => (b.s > a.s ? b : a), scored[0] || { p: text, i: 0, s: 0 })
  let out = best.p
  const next = parts[best.i + 1]
  if (out.length < 280 && next) out += '\n' + next
  return out.length > 700 ? out.slice(0, 697).trimEnd() + '…' : out
}

/**
 * Plain keyword search over the restaurant's uploaded documents. No API, no embeddings:
 * every term is weighed by how rare it is among the candidate chunks, and titles count extra.
 */
export async function retrieveKeywords(db, user, params, scope = {}) {
  const { query, source, k } = querySchema.parse(params)
  const staff = scope.staff ?? ['admin', 'owner'].includes(user.role)
  const filter = {
    visibility: { $in: staff ? ['guest', 'staff'] : ['guest'] },
    restaurantId: { $in: [scope.shopId, 'platform'].filter(Boolean) },
    active: true,
    ...(source ? { source } : {}),
  }
  const terms = [...new Set(meaningful(query))]
  if (!terms.length) return []
  const rows = await db
    .collection('chunks')
    .find(filter, { projection: { _id: 0, source: 1, title: 1, text: 1, docId: 1, ordinal: 1, visibility: 1 } })
    .limit(3000)
    .toArray()
  if (!rows.length) return []
  const tokenised = rows.map((r) => ({ r, body: words(r.text), head: words(`${r.title} ${r.source}`) }))
  const df = Object.fromEntries(terms.map((t) => [t, tokenised.filter((x) => x.body.includes(t) || x.head.includes(t)).length]))
  const scored = []
  for (const { r, body, head } of tokenised) {
    let score = 0,
      hit = 0
    for (const t of terms) {
      const tf = body.filter((w) => w === t).length
      const inHead = head.includes(t)
      if (!tf && !inHead) continue
      hit++
      const idf = Math.log(1 + rows.length / (1 + df[t]))
      score += idf * (Math.min(tf, 4) + (inHead ? 3 : 0))
    }
    // Most of the question's words must appear, or this is a coincidence.
    if (hit && hit / terms.length >= (terms.length > 2 ? 0.5 : terms.length === 2 ? 0.5 : 1)) scored.push({ r, score: score * (hit / terms.length) })
  }
  scored.sort((a, b) => b.score - a.score)
  const picked = []
  for (const { r, score } of scored) {
    // Chunks overlap; skip a neighbour of one already chosen.
    if (picked.some((p) => p.docId === r.docId && Math.abs(p.ordinal - r.ordinal) <= 1)) continue
    picked.push({ ...r, score, excerpt: excerptOf(r.text, terms) })
    if (picked.length === k) break
  }
  return picked
}
