import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { ZodError } from 'zod'
import { auth } from './auth.js'
import { restaurant } from './restaurant.js'
import { billing } from './billing.js'
import { paymentsRouter } from './payments.js'
import { aiRoutes } from './ai/routes.js'

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

export function createApp(db, cfg, adapters = {}) {
  const app = express(),
    sessions = auth(db, cfg)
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
      // Origin header cannot be a cross-site browser request, so it is only accepted without a session.
      if (!SAFE.has(req.method)) {
        const origin = req.headers.origin
        const ok = origin ? allowed.has(origin) : !req.cookies?.sid
        if (!ok) return res.status(403).json({ message: 'Invalid origin.' })
      }
      next()
    },
    rateLimit({ windowMs: 60000, limit: 240, standardHeaders: true, legacyHeaders: false }),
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
  app.use('/api/auth', sessions.router)
  app.use('/api/ai', aiRoutes(db, cfg, adapters))
  app.use('/api', restaurant(db, cfg, adapters), billing(db, cfg, adapters), paymentsRouter(db, cfg, adapters))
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
    console.error(req.method, req.originalUrl.split('?')[0], err.name, err.message)
    res.status(500).json({ message: 'The request could not be completed.' })
  })
  return app
}
