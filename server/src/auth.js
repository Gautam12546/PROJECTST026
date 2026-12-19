import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomBytes, randomUUID, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { fail, restrict, clean } from './config.js'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = (raw) => createHash('sha256').update(raw).digest('hex')
const email = z.string().trim().email().max(254).toLowerCase()
const password = z.string().min(8).max(256)
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
export async function hashPassword(value) {
  const salt = random()
  return salt + ':' + (await derive(password.parse(value), salt, 64, options)).toString('hex')
}
const profile = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  phone: u.phone,
  diet: u.diet,
  verified: !!u.verified,
  ...(u.role === 'staff' ? { staffRole: u.staffRole, restaurantSlug: u.restaurantSlug } : {}),
})
export function auth(db, cfg, hub = null) {
  const users = db.collection('users'),
    sessions = db.collection('sessions'),
    guestSessions = db.collection('guest_sessions'),
    staff = db.collection('staff')
  const GUEST_TTL_MS = 30 * 24 * 3600000
  const cookie = {
    httpOnly: true,
    sameSite: cfg.COOKIE_SAMESITE,
    secure: cfg.NODE_ENV === 'production',
    path: '/api',
    ...(cfg.COOKIE_DOMAIN ? { domain: cfg.COOKIE_DOMAIN } : {}),
  }
  const router = Router()
  const throttle = rateLimit({
    limit: 20,
    windowMs: 900000,
    standardHeaders: true,
    legacyHeaders: false,
  })
  async function identify(req, res, next) {
    if (req.cookies.sid) {
      const session = await sessions.findOne({
        _id: digest(req.cookies.sid),
        expiresAt: { $gt: new Date() },
      })
      if (session) {
        const user = await users.findOne(
          { _id: session.userId },
          {
            projection: {
              name: 1,
              email: 1,
              role: 1,
              phone: 1,
              diet: 1,
              verified: 1,
              staffRole: 1,
              restaurantId: 1,
              restaurantSlug: 1,
              staffActive: 1,
              disabled: 1,
            },
          },
        )
        if (user && !user.disabled && (user.role !== 'staff' || user.staffActive)) {
          req.user = user
          req.session = { id: session._id, expiresAt: new Date(session.expiresAt).getTime() }
        } else if (user) {
          await sessions.deleteOne({ _id: session._id })
        }
      }
    }
    if (req.cookies.guest_sid) {
      const session = await guestSessions.findOne({
        _id: digest(req.cookies.guest_sid),
        expiresAt: { $gt: new Date() },
      })
      if (session)
        req.guestSession = {
          id: session._id,
          expiresAt: new Date(session.expiresAt).getTime(),
        }
    }
    next()
  }
  async function login(req, res, user, remember = false) {
    const raw = random(),
      ttl = (remember ? 30 * 24 : 12) * 3600000
    if (req.cookies.sid) {
      const old = digest(req.cookies.sid)
      await sessions.deleteOne({ _id: old })
      hub?.closeSession(old)
    }
    await sessions.insertOne({
      _id: digest(raw),
      userId: user._id,
      expiresAt: new Date(Date.now() + ttl),
    })
    res.cookie('sid', raw, remember ? { ...cookie, maxAge: ttl } : cookie).json({ user: profile(user) })
  }
  async function mail(user, type) {
    const token = random()
    await users.updateOne(
      { _id: user._id },
      { $set: { [type]: { hash: digest(token), until: new Date(Date.now() + 1800000) } } },
    )
    const reset = type === 'reset'
    const url = cfg.APP_ORIGIN + '/' + (reset ? 'reset-password' : 'verify-email') + '/' + token
    await nodemailer.createTransport(cfg.SMTP_URL).sendMail({
      from: cfg.MAIL_FROM,
      to: user.email,
      subject: reset ? 'Reset your Restro AI password' : 'Verify your Restro AI email',
      text: 'Open this link within 30 minutes.\n' + url,
    })
  }
  router.post('/guest-session', async (req, res) => {
    if (req.user) return res.json({ guest: null })
    const expiresAt = new Date(Date.now() + GUEST_TTL_MS)
    let guestSession = req.guestSession
    let raw = req.cookies.guest_sid
    if (guestSession) {
      await guestSessions.updateOne({ _id: guestSession.id }, { $set: { expiresAt } })
    } else {
      raw = random()
      guestSession = { id: digest(raw) }
      await guestSessions.insertOne({ _id: guestSession.id, expiresAt, createdAt: new Date() })
    }
    res.cookie('guest_sid', raw, { ...cookie, maxAge: GUEST_TTL_MS }).json({
      guest: { id: guestSession.id, expiresAt: expiresAt.getTime() },
    })
  })
  router.post('/staff-invites/:token/accept', throttle, async (req, res) => {
    const token = z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.token)
    const { password: newPassword } = z.object({ password }).strict().parse(req.body)
    const tokenHash = digest(token)
    const invite = await staff.findOne({
      inviteTokenHash: tokenHash,
      inviteExpiresAt: { $gt: new Date() },
      status: 'invited',
    })
    if (!invite) fail(404, 'This staff invite is invalid or expired.')

    let user = await users.findOne({ email: invite.email })
    const reactivating = Boolean(
      user &&
        user.role === 'staff' &&
        user.disabled &&
        user.staffId === invite.id &&
        user.restaurantId === invite.restaurantId,
    )
    if (user && !reactivating) fail(409, 'An account already uses this email. Ask the owner to invite another address.')

    const credentials = {
      name: invite.name,
      email: invite.email,
      role: 'staff',
      password: await hashPassword(newPassword),
      restaurantId: invite.restaurantId,
      restaurantSlug: invite.restaurantSlug,
      staffId: invite.id,
      staffRole: invite.role,
      staffActive: true,
      disabled: false,
    }
    if (reactivating) {
      await users.updateOne({ _id: user._id, disabled: true }, { $set: credentials })
      user = { ...user, ...credentials }
    } else {
      user = { _id: randomUUID(), ...credentials, createdAt: new Date() }
      try {
        await users.insertOne(user)
      } catch (e) {
        if (e.code === 11000) fail(409, 'An account already uses this email. Ask the owner to invite another address.')
        throw e
      }
    }

    const activated = await staff.updateOne(
      { id: invite.id, restaurantId: invite.restaurantId, inviteTokenHash: tokenHash, status: 'invited' },
      {
        $set: { userId: user._id, status: 'active', joinedAt: Date.now() },
        $unset: { inviteTokenHash: '', inviteExpiresAt: '' },
      },
    )
    if (!activated.matchedCount) {
      await users.updateOne({ _id: user._id }, { $set: { disabled: true, staffActive: false } })
      fail(409, 'This staff invite has already been used or revoked.')
    }
    await login(req, res, user)
  })
  router.post('/register', throttle, async (req, res) => {
    const b = z
      .object({
        email,
        password,
        name: clean(80),
        // Anyone can sign up as a diner. Restaurant owners choose "owner" and publish a shop for the monthly plan.
        role: z.enum(['customer', 'owner']).default('customer'),
      })
      .strict()
      .parse(req.body)
    const user = {
      _id: randomUUID(),
      name: b.name,
      email: b.email,
      role: b.role,
      password: await hashPassword(b.password),
      createdAt: new Date(),
    }
    try {
      await users.insertOne(user)
    } catch (e) {
      if (e.code === 11000) fail(409, 'An account with this email already exists. Try signing in.')
      throw e
    }
    if (cfg.SMTP_URL && cfg.MAIL_FROM)
      mail(user, 'verify').catch(() => console.warn('Verification delivery failed'))
    await login(req, res, user)
  })
  router.post('/login', throttle, async (req, res) => {
    const b = z
      .object({ email, password: z.string().max(256), remember: z.boolean().optional() })
      .strict()
      .parse(req.body)
    const user = await users.findOne({ email: b.email })
    const [salt, key] = (user?.password || random() + ':' + '0'.repeat(128)).split(':')
    const candidate = await derive(b.password, salt, 64, options)
    if (!timingSafeEqual(candidate, Buffer.from(key, 'hex')) || !user || user.disabled || (user.role === 'staff' && !user.staffActive))
      fail(401, 'Invalid email or password.')
    await login(req, res, user, b.remember)
  })
  router.get('/me', restrict(), (req, res) => res.json(profile(req.user)))
  router.post('/logout', async (req, res) => {
    if (req.cookies.sid) {
      const old = digest(req.cookies.sid)
      await sessions.deleteOne({ _id: old })
      hub?.closeSession(old)
    }
    res.clearCookie('sid', cookie).sendStatus(204)
  })
  router.put('/profile', restrict(), async (req, res) => {
    const patch = z
      .object({
        name: clean(80),
        phone: z.string().trim().max(30).default(''),
        diet: z.string().trim().max(80).default(''),
      })
      .strict()
      .parse(req.body)
    await users.updateOne({ _id: req.user._id }, { $set: patch })
    res.json({ ...profile(req.user), ...patch })
  })
  for (const [route, type] of [
    ['forgot-password', 'reset'],
    ['resend-verification', 'verify'],
  ]) {
    router.post('/' + route, throttle, async (req, res) => {
      if (!cfg.SMTP_URL || !cfg.MAIL_FROM) fail(503, 'Email delivery is not configured.')
      const user = await users.findOne({ email: email.parse(req.body?.email) })
      if (user) mail(user, type).catch(() => console.warn('Account email delivery failed'))
      res.sendStatus(202)
    })
  }
  for (const [route, type] of [
    ['reset-password', 'reset'],
    ['verify-email', 'verify'],
  ]) {
    router.post('/' + route, throttle, async (req, res) => {
      const token = z.string().length(64).parse(req.body?.token)
      const patch =
        type === 'verify' ? { verified: true } : { password: await hashPassword(req.body?.password) }
      const user = await users.findOneAndUpdate(
        { [type + '.hash']: digest(token), [type + '.until']: { $gt: new Date() } },
        { $set: patch, $unset: { [type]: '' } },
      )
      if (!user) fail(400, 'Link is invalid or expired.')
      if (type === 'reset') {
        await sessions.deleteMany({ userId: user._id })
        hub?.closeUser(user._id)
      }
      res.sendStatus(204)
    })
  }
  return { identify, router }
}
