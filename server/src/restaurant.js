import { Router } from 'express'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { id, clean, fail, restrict } from './config.js'
import { guestOrderAuthorized, hashTrackingToken, orderActorFilter, requireOrderActor } from './guest.js'
import { ARTS, DEFAULT_CATEGORIES, LOOK, LOOK_FALLBACK, defaultTables } from './data/seed.js'
import { startCheckout } from './payments.js'
import { DEFAULT_LOW_STOCK_THRESHOLD, DEFAULT_TIMEZONE, getDashboardStats, isValidTimezone } from './dashboard.js'
import { expirePendingOrders, reserveOrderStock, restoreOrderStock } from './stock.js'
import {
  hasShopPermission,
  isManager,
  manage,
  planStatus,
  requireShopPermission,
  shapeShop,
  shopLoader,
  slugSchema,
  slugify,
} from './tenant.js'

const hex = z.string().regex(/^#[\da-fA-F]{6}$/)
// Photos are optional; a dish without one gets a drawn plate. Only web or same-site paths are accepted.
const image = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https?:\/\//i.test(v) || v.startsWith('/'), 'Use an http(s) link or a /path.')
const category = clean(30)

const item = z
  .object({
    name: clean(120),
    category,
    price: z.number().int().min(1).max(100000),
    desc: z.string().trim().max(250).default(''),
    available: z.boolean().default(true),
    tags: z.array(clean(30)).max(12).default([]),
    prep: z.number().int().min(0).max(600).default(15),
    stock: z.number().int().min(0).max(100000).nullable().optional(),
    art: z.enum(ARTS).optional(),
    colors: z.array(hex).length(3).optional(),
    image: image.default(''),
  })
  .strict()
const staffMember = z
  .object({
    name: clean(80),
    email: z.string().trim().email().max(254).toLowerCase(),
    role: z.enum(['Floor', 'Kitchen', 'Manager']),
  })
  .strict()
const categories = z
  .array(category)
  .min(1)
  .max(12)
  .refine((list) => new Set(list.map((c) => c.toLowerCase())).size === list.length, 'Category names must be different.')
const info = z.object({
  name: clean(80),
  address: clean(200),
  hours: clean(120),
  logo: image.default(''),
  cuisine: z.string().trim().max(120).default(''),
  about: z.string().trim().max(1000).default(''),
  tagline: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(30).default(''),
  email: z.union([z.literal(''), z.string().trim().email().max(254)]).default(''),
  categories: categories.optional(),
  wifiName: z.string().trim().max(64).optional(),
  wifiPassword: z.string().trim().max(64).optional(),
  clearWifiPassword: z.boolean().optional(),
  timezone: z.string().trim().min(1).max(64).refine(isValidTimezone, 'Choose a valid timezone.').optional(),
  lowStockThreshold: z.number().int().min(0).max(1000).optional(),
})
const created = info
  .extend({
    address: z.string().trim().max(200).default(''),
    hours: z.string().trim().max(120).default('12:00 pm to 11:00 pm'),
    slug: slugSchema.optional(),
    tables: z.number().int().min(1).max(60).default(8),
  })
  .strict()
const tablesSchema = z
  .array(z.object({ id: z.number().int().min(1).max(999), seats: z.number().int().min(1).max(30) }).strict())
  .min(1)
  .max(60)
  .refine((list) => new Set(list.map((t) => t.id)).size === list.length, 'Table numbers must be different.')
const orderSchema = z
  .object({
    type: z.enum(['dine-in', 'takeaway']).default('dine-in'),
    note: z.string().trim().max(200).default(''),
    payment: z.enum(['table', 'counter', 'online']),
    tableId: z.number().int().nullish(),
    customerName: clean(80).optional(),
    customerPhone: z.string().trim().max(30).optional(),
    items: z
      .array(z.object({ id, qty: z.number().int().min(1).max(20) }).strict())
      .min(1)
      .max(100),
  })
  .strict()
const publicName = (name = '') => {
  const [first, ...rest] = String(name).trim().split(/\s+/)
  return rest.length ? `${first} ${rest.at(-1)[0].toUpperCase()}.` : first || 'Guest'
}
const MAX_SHOPS_PER_OWNER = 5
const MAX_DISHES = 300
const STAFF_INVITE_TTL_MS = 7 * 24 * 3600000
const SERVICE_COOLDOWN_MS = 60000
const SERVICE_TTL_MS = 24 * 3600000
const shapeService = ({ id: reqId, tableId, type, status, createdAt, cooldownUntil }) => ({
  id: reqId,
  tableId,
  type,
  status,
  createdAt,
  cooldownUntil,
})

export function restaurant(db, cfg, adapters = {}) {
  const r = Router()
  const shops = db.collection('restaurants'),
    menu = db.collection('menu'),
    orders = db.collection('orders'),
    staff = db.collection('staff'),
    users = db.collection('users'),
    sessions = db.collection('sessions'),
    serviceRequests = db.collection('service_requests'),
    serviceCooldowns = db.collection('service_cooldowns')
  const noId = { projection: { _id: 0 } }
  const noOrderSecrets = { projection: { _id: 0, guestSessionId: 0, trackingTokenHash: 0 } }
  const load = shopLoader(db)
  const owns = restrict('owner', 'admin')
  const shopKey = (req) => `${ipKeyGenerator(req.ip)}:${String(req.params.slug || '').toLowerCase()}`
  const publicLimit = (limit, byShop = true) =>
    rateLimit({
      windowMs: 60000,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      ...(byShop ? { keyGenerator: shopKey } : {}),
    })
  const pruneService = () => serviceRequests.deleteMany({ createdAt: { $lt: Date.now() - SERVICE_TTL_MS } })

  // ---- Platform level ----------------------------------------------------------------------

  // Public directory: only restaurants with a live plan are listed.
  r.get('/restaurants', publicLimit(60, false), async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60).toLowerCase()
    const rows = await shops.find({}).sort({ createdAt: -1 }).limit(400).toArray()
    const list = rows
      .filter((s) => planStatus(s) === 'active')
      .filter((s) => !q || [s.name, s.cuisine, s.address, s.tagline].join(' ').toLowerCase().includes(q))
      .slice(0, 60)
      .map((s) => ({ slug: s.slug, name: s.name, tagline: s.tagline || '', cuisine: s.cuisine || '', address: s.address || '' }))
    res.json(list)
  })

  r.post('/restaurants', owns, async (req, res) => {
    const input = created.parse(req.body)
    if (req.user.role === 'owner' && (await shops.countDocuments({ ownerId: req.user._id })) >= MAX_SHOPS_PER_OWNER)
      fail(409, `You can run up to ${MAX_SHOPS_PER_OWNER} restaurants from one account.`)
    const { slug: wanted, tables, ...rest } = input
    const base = wanted || slugify(input.name)
    for (let attempt = 0; attempt < 6; attempt++) {
      const slug = attempt === 0 ? base : wanted ? fail(409, 'This web address is taken. Try another.') : `${base}-${attempt + 1}`.slice(0, 40)
      const shop = {
        _id: randomUUID(),
        slug,
        ownerId: req.user._id,
        ...rest,
        categories: rest.categories || DEFAULT_CATEGORIES,
        timezone: rest.timezone || DEFAULT_TIMEZONE,
        lowStockThreshold: rest.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
        tables: defaultTables(tables),
        plan: { paidUntil: null },
        suspended: false,
        createdAt: Date.now(),
      }
      try {
        await shops.insertOne(shop)
        return res.status(201).json({ slug })
      } catch (e) {
        if (e.code !== 11000) throw e
      }
    }
    fail(409, 'Could not find a free web address. Try another name.')
  })

  r.get('/my/restaurants', restrict('owner', 'admin', 'staff'), async (req, res) => {
    const filter =
      req.user.role === 'admin' ? {} :
        req.user.role === 'staff' ? { _id: req.user.restaurantId } :
          { ownerId: req.user._id }
    const rows = await shops.find(filter).sort({ createdAt: 1 }).limit(100).toArray()
    res.json(rows.map((s) => shapeShop(s, isManager(req.user, s))))
  })

  // Everything about the signed-in person that does not belong to one restaurant.
  r.get('/me/overview', async (req, res) => {
    const u = req.user
    if (!u) {
      if (req.guestSession) await expirePendingOrders(db, adapters.hub)
      const guestOrders = req.guestSession
        ? await orders
            .find({ guestSessionId: req.guestSession.id }, noOrderSecrets)
            .sort({ createdAt: -1 })
            .limit(200)
            .toArray()
        : []
      return res.json({
        viewer: req.guestSession ? `guest:${req.guestSession.id}` : null,
        shops: [],
        orders: guestOrders,
        accounts: [],
        tickets: [],
        restaurants: [],
      })
    }
    await expirePendingOrders(db, adapters.hub)
    const admin = u.role === 'admin'
    const [mine, myOrders, accounts, tickets, everyShop] = await Promise.all([
      u.role === 'customer'
        ? []
        : u.role === 'staff'
          ? shops.find({ _id: u.restaurantId }).limit(1).toArray()
          : shops.find(admin ? {} : { ownerId: u._id }).sort({ createdAt: 1 }).limit(100).toArray(),
      orders.find({ userId: u._id }, noOrderSecrets).sort({ createdAt: -1 }).limit(200).toArray(),
      admin ? db.collection('users').find({}, { projection: { _id: 0, email: 1, name: 1, role: 1 } }).limit(500).toArray() : [],
      admin ? db.collection('tickets').find({}).sort({ createdAt: -1 }).limit(50).toArray() : [],
      admin ? shops.find({}).sort({ createdAt: -1 }).limit(500).toArray() : [],
    ])
    res.json({
      viewer: u._id,
      shops: mine.map((s) => shapeShop(s, isManager(u, s))),
      orders: myOrders,
      accounts,
      tickets,
      restaurants: everyShop.map((s) => shapeShop(s, true)),
    })
  })

  r.patch('/admin/restaurants/:slug', restrict('admin'), async (req, res) => {
    const { suspended } = z.object({ suspended: z.boolean() }).strict().parse(req.body)
    const hit = await shops.updateOne({ slug: String(req.params.slug) }, { $set: { suspended } })
    if (!hit.matchedCount) fail(404, 'Restaurant not found.')
    res.sendStatus(204)
  })

  // ---- One restaurant ----------------------------------------------------------------------

  const one = Router({ mergeParams: true })
  one.use(load)

  one.get('/state', publicLimit(180), async (req, res) => {
    const { shop, user } = req
    const manager = isManager(user, shop)
    const canReadOrders = hasShopPermission(user, shop, 'orders.read')
    const canReadServices = hasShopPermission(user, shop, 'service.read')
    if (manager) {
      await pruneService()
      await expirePendingOrders(db, adapters.hub, Date.now(), shop._id)
    }
    const [items, records, team, requests] = await Promise.all([
      menu.find({ restaurantId: shop._id }, noId).limit(MAX_DISHES).toArray(),
      canReadOrders ? orders.find({ restaurantId: shop._id, status: { $ne: 'pending_payment' } }, noOrderSecrets).sort({ createdAt: -1 }).limit(500).toArray() : [],
      manager ? staff.find({ restaurantId: shop._id }, { projection: { _id: 0, inviteTokenHash: 0, userId: 0 } }).toArray() : [],
      canReadServices
        ? serviceRequests
            .find({ restaurantId: shop._id, status: 'open' }, { projection: { _id: 0, openKey: 0 } })
            .sort({ createdAt: 1 })
            .limit(100)
            .toArray()
        : [],
    ])
    res.json({
      restaurant: shapeShop(shop, manager),
      menu: items,
      orders: records,
      staff: team,
      serviceRequests: requests,
      tables: shop.tables || [],
      categories: shop.categories || DEFAULT_CATEGORIES,
    })
  })

  // Public: real guest reviews only. Nothing is invented when there are none.
  one.get('/reviews', publicLimit(120), async (req, res) => {
    const restaurantId = req.shop._id
    const [list, stats] = await Promise.all([
      orders
        .find(
          { restaurantId, review: { $type: 'string', $ne: '' }, rating: { $gte: 1 } },
          { projection: { _id: 0, rating: 1, review: 1, customerName: 1, createdAt: 1 } },
        )
        .sort({ createdAt: -1 })
        .limit(12)
        .toArray(),
      orders
        .aggregate([
          { $match: { restaurantId, rating: { $gte: 1 } } },
          { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$rating' } } },
        ])
        .toArray(),
    ])
    res.json({
      count: stats[0]?.count || 0,
      average: stats[0] ? Math.round(stats[0].average * 10) / 10 : null,
      reviews: list.map(({ customerName, ...rest }) => ({ ...rest, name: publicName(customerName) })),
    })
  })

  // Public: WiFi credentials only for guests at a valid table of an active restaurant.
  one.get('/wifi', publicLimit(30), async (req, res) => {
    if (planStatus(req.shop) !== 'active') fail(403, 'This restaurant is not taking orders right now.')
    const tableId = z.coerce.number().int().min(1).max(999).parse(req.query.tableId)
    if (!(req.shop.tables || []).some((t) => t.id === tableId)) fail(400, 'Choose a valid table.')
    res.json({ wifiName: req.shop.wifiName || '', wifiPassword: req.shop.wifiPassword || '' })
  })

  // Public: one-tap table service request ("Call waiter" or "Request bill") with atomic cooldown and one open slot per table + type.
  one.post('/table-service', publicLimit(30), async (req, res) => {
    const { shop } = req
    if (planStatus(shop) !== 'active') fail(403, 'This restaurant is not taking orders right now.')
    const input = z.object({ tableId: z.number().int().min(1).max(999), type: z.enum(['waiter', 'bill']) }).strict().parse(req.body)
    if (!(shop.tables || []).some((t) => t.id === input.tableId)) fail(400, 'Choose a valid table.')
    await pruneService()

    const openKey = `${shop._id}:${input.tableId}:${input.type}`
    const existing = await serviceRequests.findOne({ openKey })
    if (existing) return res.status(200).json({ ...shapeService(existing), repeated: true })

    const now = Date.now()
    const cooldownUntil = now + SERVICE_COOLDOWN_MS
    try {
      await serviceCooldowns.updateOne(
        { _id: openKey, until: { $lte: now } },
        { $set: { until: cooldownUntil, expiresAt: new Date(now + SERVICE_TTL_MS) } },
        { upsert: true },
      )
    } catch (e) {
      if (e.code !== 11000) throw e
      const concurrent = await serviceRequests.findOne({ openKey })
      if (concurrent) return res.status(200).json({ ...shapeService(concurrent), repeated: true })
      const cd = await serviceCooldowns.findOne({ _id: openKey })
      const until = cd?.until || cooldownUntil
      const retryAfterSeconds = Math.max(1, Math.ceil((until - now) / 1000))
      return res.status(429).json({
        message: `Please wait ${retryAfterSeconds}s before requesting again.`,
        retryAfterSeconds,
        cooldownUntil: until,
      })
    }

    const doc = {
      id: randomUUID(),
      openKey,
      restaurantId: shop._id,
      restaurantSlug: shop.slug,
      tableId: input.tableId,
      type: input.type,
      status: 'open',
      userId: req.user?._id || null,
      createdAt: now,
      cooldownUntil,
      expiresAt: new Date(now + SERVICE_TTL_MS),
    }
    try {
      await serviceRequests.insertOne(doc)
    } catch (e) {
      if (e.code !== 11000) throw e
      const concurrent = await serviceRequests.findOne({ openKey })
      if (concurrent) return res.status(200).json({ ...shapeService(concurrent), repeated: true })
      throw e
    }
    adapters.hub?.emitService(doc, 'created')
    res.status(201).json({ ...shapeService(doc), repeated: false })
  })

  one.patch('/table-service/:id', requireShopPermission('service.resolve'), async (req, res) => {
    z.object({ status: z.literal('done') }).strict().parse(req.body)
    const hit = await serviceRequests.findOneAndUpdate(
      { id: id.parse(req.params.id), restaurantId: req.shop._id, status: 'open' },
      { $set: { status: 'done', resolvedAt: Date.now(), resolvedBy: req.user._id }, $unset: { openKey: '' } },
      { returnDocument: 'after' },
    )
    const updated = hit?.value ?? hit
    if (!updated) fail(404, 'Service request not found.')
    adapters.hub?.emitService(updated, 'resolved')
    res.sendStatus(204)
  })

  // Manager-only aggregated dashboard stats (uses restaurant's timezone, never loads all orders).
  one.get('/dashboard', requireShopPermission('analytics.read'), async (req, res) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(30).default(7) }).parse(req.query)
    await expirePendingOrders(db, adapters.hub, Date.now(), req.shop._id)
    res.json(await getDashboardStats(db, req.shop, { days }))
  })

  one.post('/orders', requireOrderActor, async (req, res) => {
    const { shop } = req
    if (planStatus(shop) !== 'active') fail(403, 'This restaurant is not taking orders right now.')
    const input = orderSchema.parse(req.body)
    if (!req.user && !input.customerName) fail(400, 'Enter your name to place a guest order.')
    if (input.payment === 'online' && !shop.payments?.keyId) fail(400, 'This restaurant does not accept online payment.')
    if (input.type === 'dine-in' && !(shop.tables || []).some((t) => t.id === input.tableId))
      fail(400, 'Choose a valid table.')
    // Merge repeated lines so a dish listed twice is priced once.
    const wanted = new Map()
    for (const line of input.items) wanted.set(line.id, Math.min(20, (wanted.get(line.id) || 0) + line.qty))
    await expirePendingOrders(db, adapters.hub, Date.now(), shop._id)
    const reservation = await reserveOrderStock(db, shop._id, wanted.entries())
    if (!reservation.ok) fail(409, reservation.message)
    const lines = [...wanted].map(([id, qty]) => {
      const { name, price } = reservation.byId.get(id)
      return { id, qty, name, price }
    })
    const trackingToken = req.user ? null : randomBytes(32).toString('hex')
    const order = {
      ...input,
      tableId: input.type === 'takeaway' ? null : input.tableId,
      id: randomUUID(),
      restaurantId: shop._id,
      restaurantSlug: shop.slug,
      restaurantName: shop.name,
      items: lines,
      stockReserved: reservation.reserved,
      userId: req.user?._id || null,
      ...(req.user ? {} : { guestSessionId: req.guestSession.id, trackingTokenHash: hashTrackingToken(trackingToken) }),
      customerId: req.user?.email || null,
      customerName: req.user?.name || input.customerName,
      customerPhone: req.user?.phone || input.customerPhone || '',
      createdAt: Date.now(),
      // An online order reaches the kitchen only after the guest's payment is confirmed.
      status: input.payment === 'online' ? 'pending_payment' : 'placed',
      ...(input.payment === 'online' ? { paymentStatus: 'unpaid' } : {}),
      total: lines.reduce((n, l) => n + l.qty * l.price, 0),
    }
    try {
      await orders.insertOne(order)
      if (input.payment !== 'online') {
        adapters.hub?.emitOrder(order, 'created')
        return res.status(201).json({ id: order.id, ...(trackingToken ? { trackingToken } : {}) })
      }
      const payment = await startCheckout(db, cfg, adapters, shop, order)
      adapters.hub?.emitOrder(order, 'created')
      res.status(201).json({ id: order.id, payment, ...(trackingToken ? { trackingToken } : {}) })
    } catch (e) {
      await orders.deleteOne({ id: order.id }).catch(() => {})
      await restoreOrderStock(db, shop._id, reservation.reserved)
      throw e
    }
  })

  one.get('/orders/:id', requireOrderActor, async (req, res) => {
    const order = await orders.findOne(
      { id: id.parse(req.params.id), restaurantId: req.shop._id, ...orderActorFilter(req) },
      noId,
    )
    if (!order || (!req.user && !guestOrderAuthorized(req, order))) fail(404, 'Order not found.')
    const { guestSessionId: _guestSessionId, trackingTokenHash: _trackingTokenHash, ...safeOrder } = order
    res.json(safeOrder)
  })

  one.patch('/orders/:id', requireOrderActor, async (req, res) => {
    const change = z
      .union([
        z.object({ rating: z.number().int().min(1).max(5), review: z.string().trim().max(400).optional() }).strict(),
        z.object({ status: z.enum(['preparing', 'ready', 'served', 'cancelled']) }).strict(),
      ])
      .parse(req.body)
    const match = { id: id.parse(req.params.id), restaurantId: req.shop._id }
    if (change.rating) {
      if (!req.user) fail(403, 'Sign in to leave a review.')
      Object.assign(match, { userId: req.user._id, status: 'served' })
    } else if (change.status === 'cancelled') {
      // A guest can cancel before the kitchen starts, but not an order they already paid for online
      // (that needs a refund from the restaurant).
      if (hasShopPermission(req.user, req.shop, 'orders.reject')) {
        Object.assign(match, { status: 'placed', paymentStatus: { $ne: 'paid' } })
      } else if (req.user?.role === 'staff') {
        fail(403, 'Only restaurant managers can reject orders.')
      } else if (req.user) {
        Object.assign(match, { userId: req.user._id, status: { $in: ['placed', 'pending_payment'] }, paymentStatus: { $ne: 'paid' } })
      } else {
        const owner = await orders.findOne({ ...match, guestSessionId: req.guestSession.id })
        if (!owner || !guestOrderAuthorized(req, owner)) fail(404, 'Order not found.')
        Object.assign(match, { guestSessionId: req.guestSession.id, status: { $in: ['placed', 'pending_payment'] }, paymentStatus: { $ne: 'paid' } })
      }
    } else {
      if (!hasShopPermission(req.user, req.shop, 'orders.advance')) fail(403, 'Kitchen access required.')
      match.status = { preparing: 'placed', ready: 'preparing', served: 'ready' }[change.status]
    }
    const result = await orders.findOneAndUpdate(match, { $set: change }, { returnDocument: 'after' })
    const updated = result?.value ?? result
    if (!updated) fail(409, 'Order unavailable or already updated.')
    if (change.status === 'cancelled') await restoreOrderStock(db, req.shop._id, updated.stockReserved)
    adapters.hub?.emitOrder(updated, 'updated')
    res.sendStatus(204)
  })

  // ---- Owner tools for this restaurant -----------------------------------------------------

  one.put('/', requireShopPermission('restaurant.write'), async (req, res) => {
    const { categories: next, wifiName, wifiPassword, clearWifiPassword, ...rest } = info.parse(req.body)
    const patch = { ...rest, ...(next ? { categories: next } : {}) }
    if (wifiName !== undefined) {
      patch.wifiName = wifiName
      if (wifiName === '') patch.wifiPassword = ''
    }
    if (clearWifiPassword) patch.wifiPassword = ''
    else if (wifiPassword !== undefined && wifiPassword !== '') patch.wifiPassword = wifiPassword
    await shops.updateOne({ _id: req.shop._id }, { $set: patch })
    res.sendStatus(204)
  })

  one.put('/tables', requireShopPermission('tables.write'), async (req, res) => {
    const tables = tablesSchema.parse(req.body?.tables).sort((a, b) => a.id - b.id)
    await shops.updateOne({ _id: req.shop._id }, { $set: { tables } })
    res.sendStatus(204)
  })

  one.post('/menu', requireShopPermission('menu.write'), async (req, res) => {
    const dish = item.parse(req.body)
    if (!(req.shop.categories || DEFAULT_CATEGORIES).includes(dish.category)) fail(400, 'Choose one of your menu categories.')
    if ((await menu.countDocuments({ restaurantId: req.shop._id })) >= MAX_DISHES) fail(409, 'Menu is full.')
    const [art, colors] = LOOK[dish.category] || LOOK_FALLBACK
    const doc = { art, colors, ...dish, id: randomUUID(), restaurantId: req.shop._id }
    if (doc.stock === 0) doc.available = false
    if (doc.stock === null || doc.stock === undefined) delete doc.stock
    await menu.insertOne(doc)
    res.sendStatus(201)
  })
  one.patch('/menu/:id', requireShopPermission('menu.write'), async (req, res) => {
    const patch = item
      .pick({ name: true, category: true, price: true, available: true, desc: true, image: true, tags: true, prep: true, stock: true })
      .partial()
      .parse(req.body)
    if (!Object.keys(patch).length) fail(400, 'Nothing to change.')
    if (patch.category && !(req.shop.categories || DEFAULT_CATEGORIES).includes(patch.category))
      fail(400, 'Choose one of your menu categories.')
    if (patch.stock === 0) patch.available = false
    const update = {}
    if (patch.stock === null) {
      delete patch.stock
      update.$unset = { stock: '' }
    }
    if (Object.keys(patch).length) update.$set = patch
    const hit = await menu.updateOne({ id: id.parse(req.params.id), restaurantId: req.shop._id }, update)
    if (!hit.matchedCount) fail(404, 'Dish not found.')
    res.sendStatus(204)
  })
  one.post('/staff', manage, async (req, res) => {
    const member = staffMember.parse(req.body)
    const existing = await staff.findOne({ restaurantId: req.shop._id, email: member.email })
    if (existing?.status === 'active') fail(409, 'This staff member already has active access.')
    const account = await users.findOne({ email: member.email })
    const canReactivate =
      existing?.status === 'revoked' &&
      account?.role === 'staff' &&
      account.disabled &&
      account.staffId === existing.id &&
      account.restaurantId === req.shop._id
    if (account && !canReactivate) fail(409, 'That email already belongs to an account.')

    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + STAFF_INVITE_TTL_MS)
    const invite = {
      ...member,
      restaurantId: req.shop._id,
      restaurantSlug: req.shop.slug,
      status: 'invited',
      inviteTokenHash: hashTrackingToken(token),
      inviteExpiresAt: expiresAt,
    }
    let staffId = existing?.id
    if (existing) {
      await staff.updateOne({ id: existing.id, restaurantId: req.shop._id }, { $set: invite })
    } else {
      staffId = randomUUID()
      await staff.insertOne({ ...invite, id: staffId, createdAt: Date.now() })
    }
    res.status(201).json({
      id: staffId,
      inviteUrl: `${cfg.APP_ORIGIN}/staff/accept/${token}`,
      expiresAt: expiresAt.getTime(),
    })
  })
  for (const [path, collection] of [['menu', menu]]) {
    one.delete('/' + path + '/:id', manage, async (req, res) => {
      const hit = await collection.deleteOne({ id: id.parse(req.params.id), restaurantId: req.shop._id })
      if (!hit.deletedCount) fail(404, 'Record not found.')
      res.sendStatus(204)
    })
  }
  one.delete('/staff/:id', manage, async (req, res) => {
    const member = await staff.findOneAndUpdate(
      { id: id.parse(req.params.id), restaurantId: req.shop._id, status: { $ne: 'revoked' } },
      { $set: { status: 'revoked', revokedAt: Date.now() }, $unset: { inviteTokenHash: '', inviteExpiresAt: '' } },
      { returnDocument: 'after' },
    )
    if (!member) fail(404, 'Staff member not found.')
    if (member.userId) {
      await users.updateOne(
        { _id: member.userId, role: 'staff', restaurantId: req.shop._id },
        { $set: { staffActive: false, disabled: true } },
      )
      await sessions.deleteMany({ userId: member.userId })
      adapters.hub?.closeUser(member.userId)
    }
    res.sendStatus(204)
  })

  r.use('/restaurants/:slug', one)
  return r
}
