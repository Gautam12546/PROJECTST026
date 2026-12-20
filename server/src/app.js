import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { ZodError, z } from 'zod'
import { auth } from './auth.js'
import { fail } from './config.js'
import { createNotifier } from './notify.js'
import { createHub } from './realtime.js'
import { hasShopPermission, isManager, planStatus } from './tenant.js'
import { restaurant } from './restaurant.js'
import { billing } from './billing.js'
import { paymentsRouter } from './payments.js'
import { aiRoutes } from './ai/routes.js'

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

export function createApp(db, cfg, adapters = {}) {
  const app = express(),
    hub = adapters.hub || createHub(),
    notifier = adapters.notifier || createNotifier(db, cfg, adapters),
    sessions = auth(db, cfg, hub)
  app.locals.hub = hub
  app.locals.notifier = notifier
  const allowed = new Set(cfg.APP_ORIGINS)
  app.disable('x-powered-by')
  if (cfg.TRUST_PROXY_HOPS) app.set('trust proxy', cfg.TRUST_PROXY_HOPS)
  // This is a JSON API consumed from another origin, so it must opt in to cross-origin reads.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }), cookieParser())
  app.use(
    '/api',
    cors({
      origin: (origin, done) => done(null, !origin || allowed.has(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      maxAge: 600,
    }),
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      // CSRF guard: a state-changing request must come from the client origin. A request with no
      // Origin header cannot be a cross-site browser request, so it is only accepted without a session cookie.
      if (!SAFE.has(req.method)) {
        const origin = req.headers.origin
        const ok = origin ? allowed.has(origin) : !req.cookies?.sid && !req.cookies?.guest_sid
        if (!ok) return res.status(403).json({ message: 'Invalid origin.' })
      }
      next()
    },
    rateLimit({
      windowMs: 60000,
      limit: 240,
      standardHeaders: true,
      legacyHeaders: false,
      // /state, /events, and public endpoints apply their own tailored limits for shared restaurant WiFi.
      skip: (req) => req.path === '/events' || /^\/restaurants\/[^/]+\/state$/.test(req.path),
    }),
    express.json({ limit: '48kb', verify: (req, _res, buf) => { req.rawBody = buf } }),
    sessions.identify,
  )
  app.get('/', (_req, res) => res.json({ name: 'Restro API', docs: '/api/health' }))
  app.get('/api/health', async (_req, res) => {
    try {
      await db.command({ ping: 1 })
      res.json({ ok: true, db: true, ai: true, assistant: adapters.model || cfg.ASSISTANT_MODE === 'openai' ? 'openai' : 'built-in', payments: cfg.PAYMENT_MODE })
    } catch {
      res.status(503).json({ ok: false, db: false })
    }
  })
  app.get('/api/events', async (req, res) => {
    if (!req.user && !req.guestSession) fail(401, 'Sign in or start a guest session to continue.')
    const { slug } = z
      .object({
        slug: z
          .string()
          .trim()
          .toLowerCase()
          .min(1)
          .max(60)
          .regex(/^[a-z0-9-]+$/)
          .optional(),
      })
      .strict()
      .parse(req.query)
    let shop = null
    if (slug) {
      shop = await db.collection('restaurants').findOne({ slug })
      if (!shop || (!isManager(req.user, shop) && ['unpaid', 'suspended'].includes(planStatus(shop))))
        fail(404, 'Restaurant not found.')
      if (
        !hasShopPermission(req.user, shop, 'orders.read') &&
        !hasShopPermission(req.user, shop, 'service.read')
      )
        fail(403, 'This account does not have permission to subscribe to restaurant events.')
    }
    const client = hub.subscribe(req, res, {
      userId: req.user?._id || `guest:${req.guestSession.id}`,
      sessionHash: req.session?.id || req.guestSession?.id || null,
      sessionExpiresAt: req.session?.expiresAt || req.guestSession?.expiresAt || null,
      shopId: shop?._id || null,
      shopEvents:
        req.user?.role === 'staff'
          ? req.user.staffRole === 'Manager'
            ? ['order', 'service']
            : req.user.staffRole === 'Kitchen'
              ? ['order']
              : ['service']
          : null,
    })
    if (!client) return res.status(429).json({ message: 'Too many live connections open.' })
  })
  const scopedAdapters = { ...adapters, hub, notifier }
  app.use('/api/auth', sessions.router)
  app.use('/api/ai', aiRoutes(db, cfg, scopedAdapters))
  app.use('/api', restaurant(db, cfg, scopedAdapters), billing(db, cfg, scopedAdapters), paymentsRouter(db, cfg, scopedAdapters))
  app.use((_req, res) => res.status(404).json({ message: 'Endpoint not found.' }))
  app.use((err, req, res, _next) => {
    if (res.headersSent) return res.end()
    if (err instanceof ZodError)
      return res.status(400).json({
        message: err.issues[0]?.message?.startsWith('Required')
          ? 'Some required fields are missing.'
          : 'Invalid input. Check the fields and try again.',
      })
    if (err.code === 11000) return res.status(409).json({ message: 'This record already exists.' })
    if (err.name === 'MulterError' || err.type === 'entity.too.large')
      return res.status(413).json({ message: 'Upload one file up to 5 MB.' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON.' })
    if (err.expose && err.status < 600) return res.status(err.status).json({ message: err.message })
    console.error(
      req.method,
      req.originalUrl.split('?')[0].replace(/(\/api\/t\/)[^/]+/, '$1[redacted]'),
      err.name,
      err.message,
    )
    res.status(500).json({ message: 'The request could not be completed.' })
  })
  return app
}
