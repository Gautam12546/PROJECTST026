import { randomUUID } from 'node:crypto'
import { tool } from 'ai'
import { z } from 'zod'
import { clean, id, fail } from '../config.js'
import { retrieve } from '../knowledge/retrieve.js'
import { isManager } from '../tenant.js'

const staffOnly = ['analytics', 'kitchen', 'billing']
const paths = (shop, guestSessionId, tableId) => ({
  menu: shop ? (guestSessionId && tableId ? `/r/${shop.slug}/table/${tableId}` : `/r/${shop.slug}/menu`) : '/',
  orders: '/customer/orders',
  cart: '/customer/cart',
  profile: '/customer/profile',
  kitchen: '/owner/orders',
  analytics: '/owner/analytics',
  billing: '/owner/billing',
  admin: '/admin',
})
const destinations = Object.keys(paths(null))
export const schemas = {
  searchKnowledgeBase: z.object({ query: clean(500), source: clean(180).nullable() }).strict(),
  queryAppDatabase: z
    .object({
      resource: z.enum(['menu', 'myOrders', 'kitchen', 'restaurant']),
      search: z.string().max(100).nullable(),
      orderId: id.nullable(),
    })
    .strict(),
  executeAppAction: z
    .object({
      action: z.enum(['navigate', 'supportTicket']),
      destination: z.enum(destinations).nullable(),
      summary: clean(500).nullable(),
    })
    .strict(),
}
export async function lookup(db, user, input, shop = null, guestSessionId = null) {
  const { resource, search, orderId } = schemas.queryAppDatabase.parse(input)
  if (resource === 'restaurant') {
    if (!shop) return []
    const { name, tagline, hours, address, cuisine, about, phone } = shop
    return [{ name, tagline, hours, address, cuisine, about, phone }]
  }
  if (resource === 'menu') {
    if (!shop) return []
    const rows = await db
      .collection('menu')
      .find(
        { restaurantId: shop._id, available: true },
        { projection: { _id: 0, id: 1, name: 1, price: 1, desc: 1, category: 1, tags: 1, prep: 1 } },
      )
      .limit(200)
      .toArray()
    const needle = search?.trim().toLowerCase()
    return rows
      .filter(
        (r) =>
          !needle || [r.name, r.category, ...r.tags, r.desc].join(' ').toLowerCase().includes(needle),
      )
      .slice(0, 30)
  }
  // The kitchen queue exists only for the restaurant's own owner; nobody else sees other people's orders.
  if (resource === 'kitchen' && !isManager(user, shop)) return []
  const where =
    resource === 'kitchen'
      ? { restaurantId: shop._id, status: { $in: ['placed', 'preparing', 'ready'] } }
      : guestSessionId
        ? { guestSessionId, ...(shop ? { restaurantId: shop._id } : {}) }
        : { userId: user._id, ...(shop ? { restaurantId: shop._id } : {}) }
  if (orderId) where.id = orderId
  return db
    .collection('orders')
    .find(where, {
      projection: {
        _id: 0,
        id: 1,
        status: 1,
        total: 1,
        createdAt: 1,
        tableId: 1,
        restaurantName: 1,
        'items.name': 1,
        'items.qty': 1,
      },
    })
    .sort({ createdAt: -1 })
    .limit(8)
    .toArray()
}
export function createTools({ db, cfg, user, guestSessionId, tableId, embed, send, state, shop = null }) {
  const add = (title, text, extra = {}) => {
    const source = { id: state.sources.length + 1, title, excerpt: text.slice(0, 2600), ...extra }
    state.sources.push(source)
    return source
  }
  function guarded(name, description, status, run) {
    return tool({
      description,
      inputSchema: schemas[name],
      execute: async (raw) => {
        if (++state.calls > 4) return { error: 'Tool limit reached.' }
        const args = schemas[name].parse(raw)
        send('status', { message: status })
        return run(args)
      },
    })
  }
  return {
    searchKnowledgeBase: guarded(
      'searchKnowledgeBase',
      'Search uploaded guidance, FAQs and policies. Use null for source unless the exact filename is known.',
      'Searching knowledge base…',
      async ({ query, source }) => {
        const hits = await retrieve(
          db,
          cfg.VECTOR_MODE,
          embed,
          user,
          { query, source: source || undefined },
          { shopId: shop?._id, staff: isManager(user, shop) },
        )
        return hits.map((h) =>
          add(h.title, h.text, {
            source: h.source,
            chunk: h.ordinal + 1,
            docId: h.docId,
            visibility: h.visibility,
          }),
        )
      },
    ),
    queryAppDatabase: guarded(
      'queryAppDatabase',
      'Read menu prices in INR, restaurant information, the signed-in user’s orders or staff kitchen queue. For the full available menu set search to null. Use null for unknown orderId.',
      'Checking records…',
      async (args) => {
        const rows = await lookup(db, user, args, shop, guestSessionId)
        if (!rows.length) return []
        const title = {
          myOrders: 'My orders',
          kitchen: 'Kitchen board',
          menu: 'Current menu',
          restaurant: 'Restaurant details',
        }[args.resource]
        const result = []
        for (let i = 0; i < rows.length; i += 7) {
          const batch = rows.slice(i, i + 7)
          result.push(
            add(title, JSON.stringify(batch), {
              source: 'Restaurant database',
              ...(args.resource === 'menu'
                ? { items: batch.map(({ id, name, price, prep }) => ({ id, name, price, prep })) }
                : {}),
            }),
          )
        }
        return result
      },
    ),
    executeAppAction: guarded(
      'executeAppAction',
      'Offer a page link or draft a support ticket only on explicit request. Tickets require a short summary and separate user approval. Use null for unused parameters.',
      'Preparing an action…',
      async ({ action, destination, summary }) => {
        if (state.action) return { status: 'Only one action per turn.' }
        if (action === 'navigate') {
          if (guestSessionId && (!['menu', 'cart', 'orders'].includes(destination) || !shop))
            return { status: 'Unavailable' }
          if (
            !destination ||
            (staffOnly.includes(destination) && user.role === 'customer') ||
            (destination === 'menu' && !shop) ||
            (destination === 'admin' && user.role !== 'admin')
          )
            return { status: 'Unavailable' }
          state.action = { kind: 'navigate', route: paths(shop, guestSessionId, tableId)[destination], label: 'Open ' + destination }
        } else {
          if (guestSessionId) return { status: 'Unavailable' }
          if (!summary) return { status: 'Missing details' }
          state.action = {
            kind: 'supportTicket',
            id: randomUUID(),
            summary,
            expiresAt: new Date(Date.now() + 10 * 60000),
          }
        }
        return { status: 'Proposed only', kind: state.action.kind }
      },
    ),
  }
}
export async function confirmTicket(db, user, value) {
  const { conversationId, actionId } = z
    .object({ conversationId: z.string().uuid(), actionId: z.string().uuid() })
    .strict()
    .parse(value)
  const turns = db.collection('turns')
  const turn = await turns.findOne({
    userId: user._id,
    conversationId,
    'action.id': actionId,
    'action.kind': 'supportTicket',
    'action.expiresAt': { $gt: new Date() },
    expiresAt: { $gt: new Date() },
  })
  if (!turn) fail(404, 'This request is unavailable or expired.')
  // A unique document key makes retries safe even if the first HTTP response was lost.
  await db
    .collection('tickets')
    .updateOne(
      { _id: actionId },
      {
        $setOnInsert: {
          userId: user._id,
          email: user.email,
          summary: turn.action.summary,
          createdAt: new Date(),
          status: 'open',
        },
      },
      { upsert: true },
    )
  await turns.updateOne({ _id: turn._id }, { $set: { 'action.confirmed': true } })
  return { id: actionId, status: 'open' }
}
