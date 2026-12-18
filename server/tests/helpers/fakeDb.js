// A small in-memory stand-in for the MongoDB driver, built on the `mingo` query engine.
// It lets the API tests run anywhere, with no database process. It covers what this app uses
// (equality, $in, $gt, $exists, $type, updates, simple aggregation, unique indexes) but NOT
// $text or $vectorSearch: those are exercised by tests/integration.test.js against real MongoDB.
import { Query, Aggregator } from 'mingo'
import { update as applyUpdate } from 'mingo/updater'

const dup = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
const clone = (v) => structuredClone(v)
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)

function project(doc, projection) {
  if (!projection) return clone(doc)
  const keys = Object.entries(projection).filter(([k]) => k !== '_id')
  const include = keys.some(([, v]) => v)
  let out
  if (include) {
    out = {}
    for (const [path] of keys.filter(([, v]) => v)) {
      const parts = path.split('.')
      const put = (src, dst, i) => {
        const k = parts[i]
        if (src == null || src[k] === undefined) return
        if (i === parts.length - 1) dst[k] = clone(src[k])
        else if (Array.isArray(src[k])) {
          dst[k] ||= src[k].map(() => ({}))
          src[k].forEach((item, n) => put(item, dst[k][n], i + 1))
        } else put(src[k], (dst[k] ||= {}), i + 1)
      }
      put(doc, out, 0)
    }
    if (projection._id !== 0 && doc._id !== undefined) out._id = doc._id
  } else {
    out = clone(doc)
    for (const [path] of keys) delete out[path]
    if (projection._id === 0) delete out._id
  }
  return out
}

class Cursor {
  constructor(rows, projection) {
    this.rows = rows
    this.projection = projection
  }
  sort(spec) {
    const entries = Object.entries(spec)
    this.rows = [...this.rows].sort((a, b) => {
      for (const [k, dir] of entries) {
        const x = get(a, k),
          y = get(b, k)
        if (x < y) return -dir
        if (x > y) return dir
      }
      return 0
    })
    return this
  }
  limit(n) {
    this.rows = this.rows.slice(0, n)
    return this
  }
  async toArray() {
    return this.rows.map((r) => project(r, this.projection))
  }
  async *[Symbol.asyncIterator]() {
    for (const r of this.rows) yield project(r, this.projection)
  }
}

class Collection {
  constructor(name) {
    this.name = name
    this.docs = []
    this.unique = []
  }
  async createIndex(spec, opts = {}) {
    if (opts.unique) this.unique.push({ keys: Object.keys(spec), sparse: Boolean(opts.sparse) })
  }
  #check(doc, ignore) {
    if (doc._id !== undefined && this.docs.some((d) => d !== ignore && d._id === doc._id)) throw dup()
    for (const { keys, sparse } of this.unique) {
      const vals = keys.map((k) => get(doc, k))
      if (vals.every((v) => v === undefined) && sparse) continue
      if (this.docs.some((d) => d !== ignore && keys.every((k, i) => get(d, k) === vals[i]))) throw dup()
    }
  }
  #match(filter = {}) {
    return this.docs.filter((d) => new Query(filter).test(d))
  }
  async insertOne(doc) {
    const copy = clone(doc)
    this.#check(copy)
    this.docs.push(copy)
    return { acknowledged: true, insertedId: copy._id }
  }
  async insertMany(list) {
    for (const d of list) await this.insertOne(d)
    return { insertedCount: list.length }
  }
  async findOne(filter, opts = {}) {
    let rows = this.#match(filter)
    if (opts.sort) rows = new Cursor(rows).sort(opts.sort).rows
    return rows[0] ? project(rows[0], opts.projection) : null
  }
  find(filter, opts = {}) {
    return new Cursor(this.#match(filter), opts.projection)
  }
  async countDocuments(filter) {
    return this.#match(filter).length
  }
  async #update(target, update, upsert, filter) {
    if (!target) {
      if (!upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
      const seed = {}
      for (const [k, v] of Object.entries(filter || {})) if (!k.startsWith('$') && typeof v !== 'object') seed[k] = v
      const fresh = { ...seed, ...clone(update.$setOnInsert || {}) }
      const { $setOnInsert, ...rest } = update
      if (Object.keys(rest).length) applyUpdate(fresh, rest)
      await this.insertOne(fresh)
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
    }
    const { $setOnInsert, ...rest } = update
    const draft = clone(target)
    if (Object.keys(rest).length) applyUpdate(draft, rest)
    this.#check(draft, target)
    Object.keys(target).forEach((k) => delete target[k])
    Object.assign(target, draft)
    return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
  }
  async updateOne(filter, update, opts = {}) {
    return this.#update(this.#match(filter)[0], update, opts.upsert, filter)
  }
  async updateMany(filter, update) {
    const hits = this.#match(filter)
    for (const t of hits) await this.#update(t, update)
    return { matchedCount: hits.length, modifiedCount: hits.length }
  }
  async findOneAndUpdate(filter, update, opts = {}) {
    const target = this.#match(filter)[0]
    if (!target) return null
    const before = clone(target)
    await this.#update(target, update, false, filter)
    return opts.returnDocument === 'after' ? clone(target) : before
  }
  async deleteOne(filter) {
    const hit = this.#match(filter)[0]
    if (hit) this.docs.splice(this.docs.indexOf(hit), 1)
    return { deletedCount: hit ? 1 : 0 }
  }
  async deleteMany(filter) {
    const hits = this.#match(filter)
    this.docs = this.docs.filter((d) => !hits.includes(d))
    return { deletedCount: hits.length }
  }
  aggregate(pipeline) {
    return { toArray: async () => new Aggregator(pipeline).run(this.docs.map(clone)) }
  }
}

export function fakeDb() {
  const collections = new Map()
  return {
    collection(name) {
      if (!collections.has(name)) collections.set(name, new Collection(name))
      return collections.get(name)
    },
    command: async () => ({ ok: 1 }),
  }
}
