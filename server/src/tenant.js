import { z } from 'zod'
import { fail } from './config.js'
import { DEFAULT_ALERTS } from './notify.js'

// Words that would clash with app routes or look official.
export const RESERVED = new Set([
  'api', 'admin', 'owner', 'customer', 'login', 'register', 'start', 'menu', 'mine', 'new', 'r', 't',
  'scan', 'qr', 'pricing', 'restaurants', 'restaurant', 'assistant', 'ai-assistant', 'static', 'assets',
  'forgot-password', 'reset-password', 'verify-email', 'support', 'help', 'about', 'null', 'undefined',
])

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'Use 3 to 40 letters, numbers or hyphens.')
  .refine((s) => !s.includes('--') && !RESERVED.has(s), 'This address is not available. Try another.')

export function slugify(name = '') {
  let s = String(name)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34)
    .replace(/-+$/g, '')
  if (s.length < 3) s = s ? s + '-restaurant' : 'my-restaurant'
  if (RESERVED.has(s)) s += '-place'
  return s
}

/** unpaid: never paid. active: paid and in date. expired: period ended. suspended: blocked by the platform. */
export function planStatus(shop, now = Date.now(), allowSample = process.env.NODE_ENV !== 'production') {
  if (!shop) return 'unpaid'
  if (shop.suspended) return 'suspended'
  if (shop.sample && allowSample) return 'active'
  const until = shop.plan?.paidUntil
  if (!until) return 'unpaid'
  return until > now ? 'active' : 'expired'
}

export const isManager = (user, shop) =>
  Boolean(user && shop && (user.role === 'admin' || (user.role === 'owner' && shop.ownerId === user._id)))

const STAFF_PERMISSIONS = {
  Manager: ['orders.read', 'orders.advance', 'orders.reject', 'orders.payment', 'service.read', 'service.resolve', 'menu.write', 'tables.write', 'restaurant.write', 'analytics.read'],
  Kitchen: ['orders.read', 'orders.advance'],
  Floor: ['service.read', 'service.resolve'],
}

export const isRestaurantStaff = (user, shop) =>
  Boolean(
    user &&
      shop &&
      user.role === 'staff' &&
      user.staffActive &&
      !user.disabled &&
      user.restaurantId === shop._id &&
      STAFF_PERMISSIONS[user.staffRole],
  )

export const hasShopPermission = (user, shop, permission) =>
  isManager(user, shop) ||
  (isRestaurantStaff(user, shop) && STAFF_PERMISSIONS[user.staffRole].includes(permission))

export function subscriptionRequired(res) {
  return res.status(403).json({
    success: false,
    code: 'SUBSCRIPTION_REQUIRED',
    message: 'Please activate your subscription to access this feature.',
  })
}

export function requireActiveSubscription(req, res, next) {
  if (!req.user) fail(401, 'Sign in to continue.')
  if (!isManager(req.user, req.shop) && !isRestaurantStaff(req.user, req.shop))
    fail(403, 'This account does not have permission.')
  if (req.user.role !== 'admin' && planStatus(req.shop) !== 'active')
    return subscriptionRequired(res)
  next()
}

export function requireShopPermission(permission) {
  return (req, res, next) => {
    if (!req.user) fail(401, 'Sign in to continue.')
    if (!hasShopPermission(req.user, req.shop, permission)) fail(403, 'This account does not have permission.')
    if (req.user.role !== 'admin' && planStatus(req.shop) !== 'active')
      return requireActiveSubscription(req, res, next)
    next()
  }
}

/** What the browser may know about a shop. Owner-only fields appear only for managers. */
export function shapeShop(shop, manage = false, now = Date.now(), includePlan = false) {
  const status = planStatus(shop, now)
  const out = {
    slug: shop.slug,
    name: shop.name,
    logo: shop.logo || '',
    tagline: shop.tagline || '',
    cuisine: shop.cuisine || '',
    hours: shop.hours || '',
    address: shop.address || '',
    phone: shop.phone || '',
    email: shop.email || '',
    about: shop.about || '',
    acceptingOrders: status === 'active',
    hasWifi: Boolean(shop.wifiName),
    // Whether guests can pay online. The keys themselves never leave the server.
    onlinePayments: Boolean(shop.payments?.keyId),
    counterPayments: shop.paymentOptions?.counterEnabled !== false,
  }
  if (manage)
    Object.assign(out, {
      id: shop._id,
      timezone: shop.timezone || 'Asia/Kolkata',
      lowStockThreshold: shop.lowStockThreshold ?? 5,
      wifiName: shop.wifiName || '',
      hasWifiPassword: Boolean(shop.wifiPassword),
      alerts: {
        phone: shop.alerts?.phone || '',
        dailySummaryTime: shop.alerts?.dailySummaryTime || DEFAULT_ALERTS.dailySummaryTime,
        events: { ...DEFAULT_ALERTS.events, ...(shop.alerts?.events || {}) },
      },
      plan: { status, paidUntil: shop.plan?.paidUntil || null, sample: Boolean(shop.sample) },
      suspended: Boolean(shop.suspended),
      createdAt: shop.createdAt,
      payments: shop.payments?.keyId
        ? { keyId: shop.payments.keyId, mode: shop.payments.mode, hasWebhook: Boolean(shop.payments.webhookSealed) }
        : null,
      counterPayments: shop.paymentOptions?.counterEnabled !== false,
    })
  else if (includePlan)
    out.plan = { status, paidUntil: shop.plan?.paidUntil || null, sample: Boolean(shop.sample) }
  return out
}

/**
 * Express middleware for routes under /restaurants/:slug. Loads the shop into req.shop.
 * Shops that were never paid for, or were suspended, exist only for their owner and the platform admin.
 */
export function shopLoader(db) {
  return async (req, _res, next) => {
    const shop = await db.collection('restaurants').findOne({ slug: String(req.params.slug || '').toLowerCase() })
    if (!shop) return next(Object.assign(new Error('Restaurant not found.'), { status: 404, expose: true }))
    const status = planStatus(shop)
    if (!isManager(req.user, shop) && (status === 'unpaid' || status === 'suspended'))
      return next(Object.assign(new Error('Restaurant not found.'), { status: 404, expose: true }))
    req.shop = shop
    next()
  }
}

export function manage(req, _res, next) {
  if (!req.user) fail(401, 'Sign in to continue.')
  if (!isManager(req.user, req.shop)) fail(403, 'Only the owner of this restaurant can do that.')
  next()
}
