import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { z } from 'zod'
import { restrict, fail, clean } from '../config.js'
import { isManager, planStatus, subscriptionRequired } from '../tenant.js'
import { upload, ingest } from '../knowledge/ingest.js'
import { confirmTicket } from './tools.js'
import { runAgent, providers, usesModel } from './agent.js'
import { runLocal } from './local.js'

const chat = z
  .object({
    message: clean(2400),
    conversationId: z.string().uuid().optional(),
    page: z.enum(['menu', 'orders', 'work', 'cart', 'general']).default('general'),
    slug: z.string().trim().toLowerCase().max(60).optional(),
    tableId: z.number().int().min(1).max(10000).optional(),
  })
  .strict()
const publicTurn = ({ _id, message, answer, sources, action, createdAt }) => ({
  id: _id,
  message,
  answer,
  sources,
  action,
  createdAt,
})
/** A short, safe reason for the person, without leaking provider internals or keys. */
export function explain(e, cfg) {
  const status = e?.statusCode
  const text = String(e?.message || '')
  if (status === 401 || /incorrect api key|invalid api key/i.test(text)) return 'The OpenAI key was rejected. Check OPENAI_API_KEY in server/.env and restart the API.'
  if (status === 429 || /quota|rate limit/i.test(text)) return 'OpenAI refused the request: quota or rate limit reached. Check billing on your OpenAI account.'
  if (status === 404 || /model.*(not exist|not found|access)/i.test(text)) return `The model ${cfg.OPENAI_MODEL} is not available to this key. Set OPENAI_MODEL in server/.env to one you can use.`
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN/i.test(text + (e?.cause?.code || ''))) return 'The API server cannot reach OpenAI. Check its internet connection.'
  return 'Could not complete this response. Check the AI service and retry.'
}
export function aiRoutes(db, cfg, adapters) {
  const r = Router(),
    turns = db.collection('turns'),
    services = providers(cfg, adapters)
  // The built-in assistant costs nothing per question, so it allows more than the paid OpenAI one.
  const limit = (n) =>
    rateLimit({
      windowMs: 60000,
      limit: usesModel(cfg, adapters) ? n : n * 4,
      keyGenerator: (req) => String(req.user?._id || req.guestSession?.id || ipKeyGenerator(req.ip)),
    })
  const staffRole = restrict('owner', 'admin')
  const shops = db.collection('restaurants')
  const find = async (slug) => (slug ? shops.findOne({ slug: String(slug).toLowerCase() }) : null)
  // A restaurant owner manages documents for their own shop; only the platform admin manages shared ones.
  async function target(req, slug, res) {
    if (!slug) {
      if (req.user.role !== 'admin') fail(403, 'Choose a restaurant first.')
      return 'platform'
    }
    const shop = await find(slug)
    if (!shop || !isManager(req.user, shop)) fail(404, 'Restaurant not found.')
    if (req.user.role !== 'admin' && planStatus(shop) !== 'active') {
      subscriptionRequired(res)
      return null
    }
    return shop._id
  }
  r.post('/ingest', staffRole, limit(5), upload, async (req, res) => {
    const { slug, ...fields } = req.body || {}
    const scope = await target(req, slug, res)
    if (!scope) return
    res.status(201).json(await ingest(db, req.file, fields, services.embed, req.user._id, scope))
  })
  r.get('/knowledge', staffRole, async (req, res) => {
    const scope = await target(req, req.query.slug, res)
    if (!scope) return
    res.json(await db.collection('documents').find({ restaurantId: scope }).sort({ createdAt: -1 }).limit(100).toArray())
  })
  r.delete('/knowledge/:id', staffRole, async (req, res) => {
    const docId = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.params.id)
    const record = await db.collection('documents').findOne({ _id: docId, status: 'ready' })
    if (!record) fail(404, 'Document not found.')
    const shop = record.restaurantId === 'platform' ? null : await shops.findOne({ _id: record.restaurantId })
    if (record.restaurantId === 'platform' ? req.user.role !== 'admin' : !isManager(req.user, shop))
      fail(404, 'Document not found.')
    if (shop && req.user.role !== 'admin' && planStatus(shop) !== 'active') return subscriptionRequired(res)
    await db.collection('chunks').deleteMany({ docId })
    await db.collection('documents').deleteOne({ _id: docId })
    res.sendStatus(204)
  })
  r.post('/confirm', restrict('customer', 'owner', 'admin'), limit(10), async (req, res) =>
    res.json(await confirmTicket(db, req.user, req.body)),
  )
  const scope = (req) => ({ userId: req.user._id, role: req.user.role, expiresAt: { $gt: new Date() } })
  r.get('/conversations', restrict('customer', 'owner', 'admin'), async (req, res) => {
    const list = await turns
      .aggregate([
        { $match: scope(req) },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$conversationId',
            label: { $last: '$message' },
            updatedAt: { $first: '$createdAt' },
          },
        },
        { $sort: { updatedAt: -1 } },
        { $limit: 25 },
      ])
      .toArray()
    res.json(list)
  })
  r.get('/conversations/:id', restrict('customer', 'owner', 'admin'), async (req, res) => {
    const conversationId = z.string().uuid().parse(req.params.id)
    const history = await turns
      .find({ ...scope(req), conversationId })
      .sort({ createdAt: -1 })
      .limit(40)
      .toArray()
    res.json(history.reverse().map(publicTurn))
  })
  r.post('/chat', limit(15), async (req, res) => {
    if (!req.user && !req.guestSession) fail(401, 'Start a guest session or sign in to use Restro AI.')
    const guest = !req.user
    const { message, page, slug, tableId, conversationId = randomUUID() } = chat.parse(req.body)
    if (guest && (!slug || !tableId)) fail(400, 'Open this restaurant’s table QR menu to use Restro AI.')
    const shop = await find(slug)
    // A shop that is not public yet may only be questioned by its owner.
    if (slug && (!shop || (!isManager(req.user, shop) && ['unpaid', 'suspended'].includes(planStatus(shop)))))
      fail(404, 'Restaurant not found.')
    if (shop && req.user?.role !== 'admin' && planStatus(shop) !== 'active') {
      if (isManager(req.user, shop)) return subscriptionRequired(res)
      fail(404, 'Restaurant currently unavailable.')
    }
    if (guest && !shop.tables?.some((table) => table.id === tableId)) fail(404, 'Restaurant table not found.')
    const user = req.user || { _id: `guest:${req.guestSession.id}`, role: 'customer' }
    const history = guest
      ? await turns
          .find({ guestSessionId: req.guestSession.id, restaurantId: shop._id, conversationId }, { projection: { message: 1, answer: 1 } })
          .sort({ createdAt: -1 })
          .limit(6)
          .toArray()
      : await turns
          .find({ ...scope(req), conversationId }, { projection: { message: 1, answer: 1 } })
          .sort({ createdAt: -1 })
          .limit(6)
          .toArray()
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)])
    res.on('close', () => controller.abort())
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders()
    const send = (event, payload) => {
      if (!res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
    }
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 12000)
    try {
      send('session', { conversationId })
      const ctx = {
        db,
        cfg,
        user,
        guestSessionId: req.guestSession?.id,
        tableId,
        message,
        page,
        shop,
        history: history.reverse(),
        send,
        signal,
      }
      // Built-in assistant by default (no API key); the OpenAI agent only when asked for.
      const response = usesModel(cfg, adapters) ? await runAgent({ ...ctx, ...services }) : await runLocal(ctx)
      signal.throwIfAborted()
      const turn = {
        ...response,
        _id: randomUUID(),
        message,
        conversationId,
        ...(guest
          ? { guestSessionId: req.guestSession.id, restaurantId: shop._id }
          : { userId: req.user._id }),
        role: user.role,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + cfg.CHAT_RETENTION_DAYS * 86400000),
      }
      await turns.insertOne(turn)
      send('done', publicTurn(turn))
    } catch (e) {
      if (!controller.signal.aborted) {
        const cause = e?.lastError || e
        console.error('Chat interrupted:', cause?.name, cause?.statusCode ?? '', String(cause?.message || '').slice(0, 300))
        send('error', { message: signal.aborted ? 'The response took too long.' : explain(cause, cfg) })
      }
    } finally {
      clearInterval(heartbeat)
      res.end()
    }
  })
  return r
}
