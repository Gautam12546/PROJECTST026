import { Router } from 'express'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { id, clean, fail, restrict } from './config.js'
import { guestOrderAuthorized, hashTrackingToken, orderActorFilter, requireOrderActor } from './guest.js'
import { ARTS, DEFAULT_CATEGORIES, LOOK, LOOK_FALLBACK, defaultTables } from './data/seed.js'
import { startCheckout } from './payments.js'
import { DEFAULT_ALERTS, inr } from './notify.js'
import { DEFAULT_LOW_STOCK_THRESHOLD, DEFAULT_TIMEZONE, getDashboardStats, isValidTimezone } from './dashboard.js'
import { expirePendingOrders, reserveOrderStock, restoreOrderStock } from './stock.js'
import { ensureShopTables, generateTableToken, managerTable, MAX_TABLES, publicTable, syncLegacyTablesField } from './tables.js'
import {
  hasShopPermission,
  isManager,
  manage,
  planStatus,
  requireActiveSubscription,
  requireShopPermission,
  subscriptionRequired,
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
const alertsSchema = z
  .object({
    phone: z.union([
      z.literal(''),
      z.string().trim().regex(/^\+[1-9]\d{6,14}$/, 'Enter phone in international format, e.g. +919876543210.'),
    ]),
    dailySummaryTime: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour) format.')
      .default(DEFAULT_ALERTS.dailySummaryTime),
    events: z
      .object({
        newOrder: z.boolean().default(true),
        callWaiter: z.boolean().default(true),
        requestBill: z.boolean().default(true),
        lowStock: z.boolean().default(true),
        dailySummary: z.boolean().default(false),
      })
      .strict(),
  })
  .strict()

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
  alerts: alertsSchema.optional(),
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
const tokenSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid table QR code.')
const tableCreateSchema = z
  .object({
    number: z.number().int().min(1).max(999),
    seats: z.number().int().min(1).max(30).default(4),
    tableName: z.string().trim().max(80).default(''),
  })
  .strict()
const tableBulkSchema = z
  .object({
    startNumber: z.number().int().min(1).max(999),
    endNumber: z.number().int().min(1).max(999),
    seats: z.number().int().min(1).max(30).default(4),
  })
  .strict()
  .refine(({ startNumber, endNumber }) => endNumber >= startNumber && endNumber - startNumber < MAX_TABLES, {
    message: `Choose an inclusive range of at most ${MAX_TABLES} tables.`,
  })
const tableUpdateSchema = z
  .object({
    tableName: z.string().trim().min(1).max(80).optional(),
    seats: z.number().int().min(1).max(30).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, 'Choose at least one table detail to update.')
const orderSchema = z
  .object({
    type: z.enum(['dine-in', 'takeaway']).default('dine-in'),
    note: z.string().trim().max(200).default(''),
    payment: z.enum(['table', 'counter', 'online']),
    tableId: z.number().int().nullish(),
    tableToken: tokenSchema.nullish(),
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
    tablesCol = db.collection('tables'),
    users = db.collection('users'),
    sessions = db.collection('sessions'),
    serviceRequests = db.collection('service_requests'),
    serviceCooldowns = db.collection('service_cooldowns')
  const noId = { projection: { _id: 0 } }
  const noOrderSecrets = { projection: { _id: 0, guestSessionId: 0, trackingTokenHash: 0 } }
  const load = shopLoader(db)
  const owns = restrict('owner', 'admin')
  const activeManage = [manage, requireActiveSubscription]
  const shopKey = (req) => `${ipKeyGenerator(req.ip)}:${String(req.params.slug || '').toLowerCase()}`
  const publicLimit = (limit, byShop = true) =>
    rateLimit({
      windowMs: 60000,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      ...(byShop ? { keyGenerator: shopKey } : {}),
    })
  const testAlertLimit = rateLimit({
    windowMs: 3600000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?._id || ipKeyGenerator(req.ip),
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
        await ensureShopTables(db, shop)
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
    res.json(
      rows.map((s) => {
        const ownerView = isManager(req.user, s)
        const mayManage = ownerView && (req.user.role === 'admin' || planStatus(s) === 'active')
        return shapeShop(s, mayManage, Date.now(), true)
      }),
    )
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
      shops: mine.map((s) => {
        const ownerView = isManager(u, s)
        const mayManage = ownerView && (admin || planStatus(s) === 'active')
        return shapeShop(s, mayManage, Date.now(), true)
      }),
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

  // Public: resolve a scanned table QR token without putting the secret in API request URLs.
  r.post('/tables/resolve', publicLimit(60, false), async (req, res) => {
    const input = z
      .object({
        slug: slugSchema,
        tableNumber: z.number().int().min(1).max(999),
        token: tokenSchema,
      })
      .strict()
      .parse(req.body)
    const shop = await shops.findOne({ slug: input.slug })
    if (!shop || planStatus(shop) !== 'active') fail(404, 'Restaurant currently unavailable.')
    await ensureShopTables(db, shop)
    const table = await tablesCol.findOne({
      restaurantId: shop._id,
      number: input.tableNumber,
      token: input.token,
    })
    if (!table) fail(404, 'This table QR code is not valid.')
    if (table.isActive === false) fail(404, 'This table is currently unavailable.')
    res.set('Cache-Control', 'no-store')
    res.json({ slug: shop.slug, tableNumber: table.number, seats: table.seats })
  })

  r.post('/tables/resolve-token', publicLimit(60, false), async (req, res) => {
    const { token } = z.object({ token: tokenSchema }).strict().parse(req.body)
    const table = await tablesCol.findOne({ token })
    if (!table || table.isActive === false) fail(404, 'This table QR code is not valid.')
    const shop = await shops.findOne({ _id: table.restaurantId })
    if (!shop || planStatus(shop) !== 'active') fail(404, 'Restaurant currently unavailable.')
    res.set('Cache-Control', 'no-store')
    res.json({ slug: shop.slug, tableNumber: table.number, seats: table.seats })
  })

  // Backward compatibility for already printed /t/<token> QR codes.
  r.get('/t/:token', publicLimit(60, false), async (req, res) => {
    const token = tokenSchema.parse(req.params.token)
    const table = await tablesCol.findOne({ token })
    if (!table) fail(404, 'Table QR code not found.')
    if (table.isActive === false) fail(404, 'This table is currently unavailable.')
    const shop = await shops.findOne({ _id: table.restaurantId })
    if (!shop || planStatus(shop) !== 'active') fail(404, 'Restaurant currently unavailable.')
    res.set('Cache-Control', 'no-store')
    res.json({ slug: shop.slug, tableNumber: table.number, seats: table.seats })
  })

  // ---- One restaurant ----------------------------------------------------------------------

  const one = Router({ mergeParams: true })
  one.use(load)

  one.get('/state', publicLimit(180), async (req, res) => {
    const { shop, user } = req
    const manager = isManager(user, shop)
    const status = planStatus(shop)
    if (status !== 'active' && user?.role !== 'admin') {
      if (!manager && status !== 'expired') fail(404, 'Restaurant not found.')
      return res.json({
        restaurant: shapeShop(shop, false, Date.now(), manager),
        menu: [],
        orders: [],
        staff: [],
        serviceRequests: [],
        tables: [],
        categories: [],
      })
    }
    const canReadOrders = hasShopPermission(user, shop, 'orders.read')
    const canReadServices = hasShopPermission(user, shop, 'service.read')
    if (manager) {
      await pruneService()
      await expirePendingOrders(db, adapters.hub, Date.now(), shop._id)
    }
    const [items, records, team, requests, shopTables] = await Promise.all([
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
      ensureShopTables(db, shop),
    ])
    res.json({
      restaurant: shapeShop(shop, manager),
      menu: items,
      orders: records,
      staff: team,
      serviceRequests: requests,
      tables: shopTables.filter((table) => table.isActive !== false).map(publicTable),
      categories: shop.categories || DEFAULT_CATEGORIES,
    })
  })

  // Public: real guest reviews only. Nothing is invented when there are none.
  one.get('/reviews', publicLimit(120), async (req, res) => {
    if (planStatus(req.shop) !== 'active') fail(404, 'Restaurant currently unavailable.')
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

  // Public: WiFi credentials only for guests proving presence via the table's QR token.
  one.get('/wifi', publicLimit(30), async (req, res) => {
    if (planStatus(req.shop) !== 'active') fail(403, 'Restaurant currently unavailable.')
    const tableToken = tokenSchema.parse(req.get('X-Table-Token') || req.query.tableToken)
    await ensureShopTables(db, req.shop)
    const table = await tablesCol.findOne({ restaurantId: req.shop._id, token: tableToken, isActive: { $ne: false } })
    if (!table) fail(403, 'Scan the QR code on your table to view WiFi details.')
    res.set('Cache-Control', 'no-store')
    res.json({ wifiName: req.shop.wifiName || '', wifiPassword: req.shop.wifiPassword || '' })
  })

  // Public: one-tap table service request ("Call waiter" or "Request bill") requiring the table QR token.
  one.post('/table-service', publicLimit(30), async (req, res) => {
    const { shop } = req
    if (planStatus(shop) !== 'active') fail(403, 'Restaurant currently unavailable.')
    const input = z.object({ tableToken: tokenSchema, type: z.enum(['waiter', 'bill']) }).strict().parse(req.body)
    await ensureShopTables(db, shop)
    const table = await tablesCol.findOne({ restaurantId: shop._id, token: input.tableToken, isActive: { $ne: false } })
    if (!table) fail(403, 'Scan the QR code on your table to call a waiter or request the bill.')
    const tableNumber = table.number
    await pruneService()

    const openKey = `${shop._id}:${tableNumber}:${input.type}`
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
      tableId: tableNumber,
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
    await adapters.notifier?.notify({
      shop,
      type: input.type === 'bill' ? 'requestBill' : 'callWaiter',
      eventKey: `service:${doc.id}`,
      message: input.type === 'bill' ? `Bill requested at Table ${tableNumber}.` : `Waiter requested at Table ${tableNumber}.`,
    })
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
    if (input.payment !== 'online' && shop.paymentOptions?.counterEnabled === false)
      fail(400, 'This restaurant is not accepting pay-at-counter orders.')
    let resolvedTableId = null
    if (input.type === 'dine-in') {
      const shopTables = await ensureShopTables(db, shop)
      if (input.tableToken) {
        const byToken = shopTables.find((t) => t.token === input.tableToken && t.isActive !== false)
        if (!byToken) fail(400, 'Invalid table QR code.')
        if (input.tableId != null && input.tableId !== byToken.number) fail(400, 'The selected table does not match this QR code.')
        resolvedTableId = byToken.number
      } else {
        fail(400, 'Scan a valid table QR code before placing a dine-in order.')
      }
    }
    const { tableToken: _tt, ...orderInput } = input
    // Merge repeated lines so a dish listed twice is priced once.
    const wanted = new Map()
    for (const line of orderInput.items) wanted.set(line.id, Math.min(20, (wanted.get(line.id) || 0) + line.qty))
    await expirePendingOrders(db, adapters.hub, Date.now(), shop._id)
    const reservation = await reserveOrderStock(db, shop._id, wanted.entries())
    if (!reservation.ok) fail(409, reservation.message)
    const lines = [...wanted].map(([id, qty]) => {
      const { name, price } = reservation.byId.get(id)
      return { id, qty, name, price }
    })
    const trackingToken = req.user ? null : randomBytes(32).toString('hex')
    const order = {
      ...orderInput,
      tableId: orderInput.type === 'takeaway' ? null : resolvedTableId,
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
      paymentStatus: input.payment === 'online' ? 'unpaid' : 'pending',
      total: lines.reduce((n, l) => n + l.qty * l.price, 0),
    }
    try {
      await orders.insertOne(order)
      const notifyLowStock = async () => {
        const threshold = shop.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD
        for (const d of reservation.updatedDishes || []) {
          if (d.stock <= threshold) {
            await adapters.notifier?.notify({
              shop,
              type: 'lowStock',
              eventKey: `lowstock:${d.id}:e${d.lowStockEpoch || 0}`,
              message: d.stock === 0 ? `Out of stock: ${d.name} (0 left).` : `Low stock: ${d.name} (${d.stock} left).`,
            })
          }
        }
      }
      if (input.payment !== 'online') {
        adapters.hub?.emitOrder(order, 'created')
        const count = lines.reduce((n, l) => n + l.qty, 0)
        await adapters.notifier?.notify({
          shop,
          type: 'newOrder',
          eventKey: `order:${order.id}`,
          message: `New order #${String(order.id).slice(-4).toUpperCase()} · ${order.tableId ? `Table ${order.tableId}` : 'Takeaway'} · ${count} items · ${inr(order.total)}`,
        })
        await notifyLowStock()
        return res.status(201).json({ id: order.id, ...(trackingToken ? { trackingToken } : {}) })
      }
      const payment = await startCheckout(db, cfg, adapters, shop, order)
      adapters.hub?.emitOrder(order, 'created')
      await notifyLowStock()
      res.status(201).json({ id: order.id, payment, ...(trackingToken ? { trackingToken } : {}) })
    } catch (e) {
      await orders.deleteOne({ id: order.id }).catch(() => {})
      await restoreOrderStock(db, shop._id, reservation.reserved, shop.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD)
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
        if (req.user.role !== 'admin' && planStatus(req.shop) !== 'active') return subscriptionRequired(res)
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
      if (req.user.role !== 'admin' && planStatus(req.shop) !== 'active') return subscriptionRequired(res)
      match.status = { preparing: 'placed', ready: 'preparing', served: 'ready' }[change.status]
    }
    const result = await orders.findOneAndUpdate(match, { $set: change }, { returnDocument: 'after' })
    const updated = result?.value ?? result
    if (!updated) fail(409, 'Order unavailable or already updated.')
    if (change.status === 'cancelled')
      await restoreOrderStock(db, req.shop._id, updated.stockReserved, req.shop.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD)
    adapters.hub?.emitOrder(updated, 'updated')
    res.sendStatus(204)
  })

  // ---- Owner tools for this restaurant -----------------------------------------------------

  one.put('/', requireShopPermission('restaurant.write'), async (req, res) => {
    const { categories: next, wifiName, wifiPassword, clearWifiPassword, alerts, ...rest } = info.parse(req.body)
    if (alerts !== undefined && !isManager(req.user, req.shop)) {
      fail(403, 'Only the restaurant owner can manage alert settings.')
    }
    const patch = { ...rest, ...(next ? { categories: next } : {}) }
    if (wifiName !== undefined) {
      patch.wifiName = wifiName
      if (wifiName === '') patch.wifiPassword = ''
    }
    if (clearWifiPassword) patch.wifiPassword = ''
    else if (wifiPassword !== undefined && wifiPassword !== '') patch.wifiPassword = wifiPassword
    if (alerts !== undefined) {
      patch.alerts = alerts
      if (alerts.phone === '') {
        await db.collection('notifications').updateMany({ restaurantId: req.shop._id }, { $set: { to: '••••' } })
      }
    }
    await shops.updateOne({ _id: req.shop._id }, { $set: patch })
    res.sendStatus(204)
  })

  one.get('/notifications', ...activeManage, async (req, res) => {
    await adapters.notifier?.prune()
    const list = await db
      .collection('notifications')
      .find({ restaurantId: req.shop._id }, { projection: { _id: 0, dedupeKey: 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray()
    res.json({
      provider: adapters.notifier?.providerName || 'mock',
      notifications: list,
    })
  })

  one.post('/notifications/test', ...activeManage, testAlertLimit, async (req, res) => {
    if (!req.shop.alerts?.phone) fail(400, 'Save an alert phone number in Restaurant settings first.')
    if (!adapters.notifier || adapters.notifier.providerName === 'off')
      fail(503, 'Alerts are turned off on this server.')
    const out = await adapters.notifier.notify({
      shop: req.shop,
      type: 'test',
      isTest: true,
      message: `Test alert for ${req.shop.name}. Simulated: not sent to WhatsApp.`,
    })
    if (!out.ok) {
      if (out.reason === 'rate_limited') fail(429, 'Too many alerts sent this minute. Try again shortly.')
      fail(502, 'Could not record test alert.')
    }
    const { _id: _docId, dedupeKey: _dk, ...record } = out.record
    res.status(201).json({ notification: record })
  })

  one.get('/tables', requireShopPermission('tables.write'), async (req, res) => {
    const rows = await ensureShopTables(db, req.shop)
    res.json(rows.map(managerTable))
  })

  one.post('/tables', requireShopPermission('tables.write'), async (req, res) => {
    const input = tableCreateSchema.parse(req.body)
    const existing = await ensureShopTables(db, req.shop)
    if (existing.length >= MAX_TABLES) fail(409, `Maximum ${MAX_TABLES} tables per restaurant.`)
    if (existing.some((t) => t.number === input.number)) fail(409, `Table ${input.number} already exists.`)
    const doc = {
      id: randomUUID(),
      restaurantId: req.shop._id,
      ownerId: req.shop.ownerId || req.user._id,
      number: input.number,
      seats: input.seats,
      tableName: input.tableName || `Table ${input.number}`,
      isActive: true,
      token: generateTableToken(),
      createdAt: Date.now(),
    }
    await tablesCol.insertOne(doc)
    await syncLegacyTablesField(db, req.shop._id)
    res.status(201).json(managerTable(doc))
  })

  one.post('/tables/bulk', requireShopPermission('tables.write'), async (req, res) => {
    const input = tableBulkSchema.parse(req.body)
    const existing = await ensureShopTables(db, req.shop)
    const existingNumbers = new Set(existing.map((table) => table.number))
    const capacity = Math.max(0, MAX_TABLES - existing.length)
    const created = []
    const skippedExisting = []
    const skippedCapacity = []
    for (let number = input.startNumber; number <= input.endNumber; number++) {
      if (existingNumbers.has(number)) {
        skippedExisting.push(number)
        continue
      }
      if (created.length >= capacity) {
        skippedCapacity.push(number)
        continue
      }
      const doc = {
        id: randomUUID(),
        restaurantId: req.shop._id,
        ownerId: req.shop.ownerId || req.user._id,
        number,
        seats: input.seats,
        tableName: `Table ${number}`,
        isActive: true,
        token: generateTableToken(),
        createdAt: Date.now(),
      }
      try {
        await tablesCol.insertOne(doc)
        created.push(managerTable(doc))
      } catch (e) {
        if (e.code !== 11000) throw e
        if (!(await tablesCol.findOne({ restaurantId: req.shop._id, number }))) throw e
        skippedExisting.push(number)
      }
    }
    if (created.length) await syncLegacyTablesField(db, req.shop._id)
    res.status(201).json({ created, skippedExisting, skippedCapacity })
  })

  one.patch('/tables/:id', requireShopPermission('tables.write'), async (req, res) => {
    const patch = tableUpdateSchema.parse(req.body)
    const table = await tablesCol.findOneAndUpdate(
      { id: id.parse(req.params.id), restaurantId: req.shop._id },
      { $set: { ...patch, updatedAt: Date.now() } },
      { returnDocument: 'after' },
    )
    const updated = table?.value ?? table
    if (!updated) fail(404, 'Table not found.')
    res.json(managerTable(updated))
  })

  one.post('/tables/:id/regenerate-token', manage, requireActiveSubscription, async (req, res) => {
    const result = await tablesCol.findOneAndUpdate(
      { id: id.parse(req.params.id), restaurantId: req.shop._id },
      { $set: { token: generateTableToken(), updatedAt: Date.now() } },
      { returnDocument: 'after' },
    )
    const updated = result?.value ?? result
    if (!updated) fail(404, 'Table not found.')
    res.json(managerTable(updated))
  })

  one.delete('/tables/:id', requireShopPermission('tables.write'), async (req, res) => {
    await ensureShopTables(db, req.shop)
    const table = await tablesCol.findOne({ id: id.parse(req.params.id), restaurantId: req.shop._id })
    if (!table) fail(404, 'Table not found.')
    const openCount = await orders.countDocuments({
      restaurantId: req.shop._id,
      tableId: table.number,
      status: { $in: ['pending_payment', 'placed', 'preparing', 'ready'] },
    })
    if (openCount > 0) fail(409, `Table ${table.number} has open orders and cannot be deleted.`)
    await tablesCol.deleteOne({ id: table.id, restaurantId: req.shop._id })
    await syncLegacyTablesField(db, req.shop._id)
    res.sendStatus(204)
  })

  one.put('/tables', requireShopPermission('tables.write'), async (req, res) => {
    const desired = tablesSchema.parse(req.body?.tables).sort((a, b) => a.id - b.id)
    const current = await ensureShopTables(db, req.shop)
    const wantedSet = new Set(desired.map((t) => t.id))
    const removed = current.filter((t) => !wantedSet.has(t.number))
    if (removed.length) {
      const openCount = await orders.countDocuments({
        restaurantId: req.shop._id,
        tableId: { $in: removed.map((t) => t.number) },
        status: { $in: ['pending_payment', 'placed', 'preparing', 'ready'] },
      })
      if (openCount > 0) fail(409, 'Cannot remove a table with open orders.')
      await tablesCol.deleteMany({ restaurantId: req.shop._id, number: { $in: removed.map((t) => t.number) } })
    }
    const byNum = new Map(current.map((t) => [t.number, t]))
    for (const t of desired) {
      const hit = byNum.get(t.id)
      if (hit) {
        if (hit.seats !== t.seats) await tablesCol.updateOne({ id: hit.id }, { $set: { seats: t.seats } })
      } else {
        await tablesCol.insertOne({
          id: randomUUID(),
          restaurantId: req.shop._id,
          ownerId: req.shop.ownerId || req.user._id,
          number: t.id,
          seats: t.seats,
          tableName: `Table ${t.id}`,
          isActive: true,
          token: generateTableToken(),
          createdAt: Date.now(),
        })
      }
    }
    await syncLegacyTablesField(db, req.shop._id)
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
    const dishId = id.parse(req.params.id)
    const prevDish = await menu.findOne({ id: dishId, restaurantId: req.shop._id })
    if (!prevDish) fail(404, 'Dish not found.')
    if (patch.stock === 0) patch.available = false
    const update = {}
    if (patch.stock === null) {
      delete patch.stock
      update.$unset = { stock: '' }
    } else if (typeof patch.stock === 'number') {
      const threshold = req.shop.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD
      if (typeof prevDish.stock === 'number' && prevDish.stock <= threshold && patch.stock > threshold) {
        update.$inc = { lowStockEpoch: 1 }
      }
    }
    if (Object.keys(patch).length) update.$set = patch
    await menu.updateOne({ id: dishId, restaurantId: req.shop._id }, update)
    res.sendStatus(204)
  })
  one.post('/staff', ...activeManage, async (req, res) => {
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
    one.delete('/' + path + '/:id', ...activeManage, async (req, res) => {
      const hit = await collection.deleteOne({ id: id.parse(req.params.id), restaurantId: req.shop._id })
      if (!hit.deletedCount) fail(404, 'Record not found.')
      res.sendStatus(204)
    })
  }
  one.delete('/staff/:id', ...activeManage, async (req, res) => {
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
