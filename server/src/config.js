import { z } from 'zod'

const origins = z
  .string()
  .default('http://localhost:3000')
  .transform((value) =>
    value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().url()).min(1))

const bool = (fallback) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === 'true' || v === '1'))

export function config(rawEnv = process.env) {
  // An empty value in .env (for example `PORT=`) means "not set".
  const env = Object.fromEntries(Object.entries(rawEnv).filter(([, v]) => v !== ''))
  const parsed = z
    .object({
      NODE_ENV: z.enum(['production', 'development', 'test']).default('development'),
      PORT: z.coerce.number().int().positive().default(5000),
      APP_ORIGIN: origins,
      MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/restro_ai'),
      VECTOR_MODE: z.enum(['atlas', 'local']).default('local'),
      // local: the built-in assistant, no API key, nothing leaves your server. openai: uses OpenAI (needs OPENAI_API_KEY).
      ASSISTANT_MODE: z.enum(['local', 'openai']).default('local'),
      OPENAI_API_KEY: z.string().optional(),
      OPENAI_MODEL: z.string().min(1).default('gpt-4.1-mini'),
      SMTP_URL: z.string().optional(),
      MAIL_FROM: z.string().optional(),
      CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
      TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
      COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
      COOKIE_DOMAIN: z.string().optional(),
      AUTO_SEED: bool(true),
      SEED_SAMPLE_MENU: bool(env.NODE_ENV !== 'production'),
      // Owner plan: one payment keeps one restaurant published for PLAN_PERIOD_DAYS.
      PLAN_PRICE_INR: z.coerce.number().int().min(1).max(100000).default(99),
      PLAN_PERIOD_DAYS: z.coerce.number().int().min(1).max(366).default(30),
      PAYMENT_MODE: z.enum(['razorpay', 'mock', 'off']).optional(),
      RAZORPAY_KEY_ID: z.string().optional(),
      RAZORPAY_KEY_SECRET: z.string().optional(),
      RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
      // Encrypts each restaurant's own Razorpay secret. Generate with: openssl rand -base64 32
      SECRETS_KEY: z.string().min(16).optional(),
      NOTIFY_PROVIDER: z.enum(['mock', 'off']).default('mock'),
      ALERT_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(600).default(20),
    })
    .safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    throw Error('Invalid server configuration:\n' + problems)
  }
  const c = parsed.data
  c.APP_ORIGINS = c.APP_ORIGIN.map((o) => new URL(o).origin)
  c.APP_ORIGIN = c.APP_ORIGINS[0]
  if (c.NODE_ENV === 'production' && c.APP_ORIGINS.some((o) => !o.startsWith('https://')))
    throw Error('Set HTTPS APP_ORIGIN value(s) in production.')
  if (c.NODE_ENV === 'production' && c.SEED_SAMPLE_MENU)
    throw Error('SEED_SAMPLE_MENU cannot be enabled in production.')
  // Development gets a fixed key so it works out of the box; production must set its own.
  if (!c.SECRETS_KEY && c.NODE_ENV !== 'production') c.SECRETS_KEY = 'restro-development-only-secrets-key'
  if (c.ASSISTANT_MODE === 'openai' && !c.OPENAI_API_KEY) throw Error('ASSISTANT_MODE=openai needs OPENAI_API_KEY. Remove it to use the built-in assistant.')
  const hasKeys = Boolean(c.RAZORPAY_KEY_ID && c.RAZORPAY_KEY_SECRET)
  // razorpay when keys exist; otherwise a clearly labelled test mode outside production.
  c.PAYMENT_MODE ??= hasKeys ? 'razorpay' : c.NODE_ENV === 'production' ? 'off' : 'mock'
  if (c.PAYMENT_MODE === 'razorpay' && !hasKeys)
    throw Error('PAYMENT_MODE=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.')
  if (c.PAYMENT_MODE === 'mock' && c.NODE_ENV === 'production')
    throw Error('PAYMENT_MODE=mock grants plans without payment and cannot be used in production.')
  if (c.COOKIE_SAMESITE === 'none' && c.NODE_ENV !== 'production')
    throw Error('COOKIE_SAMESITE=none needs HTTPS. Use NODE_ENV=production behind HTTPS, or keep "lax".')
  return c
}
export function fail(status, message) {
  throw Object.assign(new Error(message), { status, expose: true })
}
export const id = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[\w-]+$/)
export const clean = (n) => z.string().trim().min(1).max(n)
export function restrict(...roles) {
  return (req, res, next) => {
    if (!req.user) fail(401, 'Sign in to continue.')
    if (roles.length && !roles.includes(req.user.role))
      fail(403, 'This account does not have permission.')
    next()
  }
}
