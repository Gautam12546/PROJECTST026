import { z } from 'zod'
import { clean, fail } from '../config.js'

export function cosine(a, b) {
  if (a.length !== b.length) throw Error('Embedding dimensions do not match')
  let dot = 0,
    aa = 0,
    bb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    aa += a[i] ** 2
    bb += b[i] ** 2
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0
}
export function fuse(vector, keywords, k) {
  const hits = new Map()
  for (const list of [vector, keywords]) {
    list.forEach((row, i) => {
      const key = row.docId + ':' + row.ordinal
      const hit = hits.get(key) || { ...row, rankScore: 0 }
      hit.rankScore += 1 / (60 + i + 1)
      hits.set(key, hit)
    })
  }
  return [...hits.values()].sort((a, b) => b.rankScore - a.rankScore).slice(0, k)
}
const querySchema = z
  .object({
    query: clean(500),
    source: clean(180).optional(),
    k: z.number().int().min(1).max(8).default(4),
  })
  .strict()
const fields = {
  _id: 0,
  source: 1,
  title: 1,
  text: 1,
  docId: 1,
  ordinal: 1,
  createdAt: 1,
  visibility: 1,
  restaurantId: 1,
}
/**
 * scope.shopId: the restaurant being asked about (its own documents plus platform-wide ones).
 * scope.staff: whether the asker manages that restaurant and may read staff-only documents.
 */
export async function retrieve(db, mode, embed, user, params, scope = {}) {
  const { query, source, k } = querySchema.parse(params)
  const staff = scope.staff ?? ['admin', 'owner'].includes(user.role)
  const allowed = staff ? ['guest', 'staff'] : ['guest']
  const filter = {
    visibility: { $in: allowed },
    restaurantId: { $in: [scope.shopId, 'platform'].filter(Boolean) },
    active: true,
    ...(source ? { source } : {}),
  }
  const chunks = db.collection('chunks'),
    limit = k * 4
  const [v] = await embed([query])
  let vector = []
  if (mode === 'atlas') {
    vector = await chunks
      .aggregate([
        {
          $vectorSearch: {
            index: 'restro_chunks',
            path: 'embedding',
            filter,
            queryVector: v,
            numCandidates: limit * 20,
            limit,
          },
        },
        { $match: filter },
        { $project: { ...fields, score: { $meta: 'vectorSearchScore' } } },
      ])
      .toArray()
    vector = vector.filter((hit) => hit.score >= 0.65)
  } else {
    let count = 0
    for await (const doc of chunks.find(filter, { projection: { ...fields, embedding: 1 } })) {
      if (++count > 3000) fail(503, 'Local search limit reached. Enable the Atlas index.')
      const { embedding, ...row } = doc
      if (!embedding) continue
      const score = cosine(embedding, v)
      if (score >= 0.3) {
        vector.push({ ...row, score })
        vector.sort((a, b) => b.score - a.score)
        if (vector.length > limit) vector.pop()
      }
    }
  }
  const terms = (query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(
    (t) =>
      ![
        'the',
        'what',
        'where',
        'which',
        'how',
        'does',
        'with',
        'our',
        'are',
        'can',
        'and',
        'for',
        'is',
        'of',
        'to',
        'do',
        'my',
        'you',
        'have',
        'your',
      ].includes(t),
  )
  const keywords = terms.length
    ? await chunks
        .find(
          { ...filter, $text: { $search: terms.join(' ') } },
          { projection: { ...fields, score: { $meta: 'textScore' } } },
        )
        .sort({ score: { $meta: 'textScore' } })
        .limit(limit)
        .toArray()
    : []
  return fuse(vector, keywords, k)
}
