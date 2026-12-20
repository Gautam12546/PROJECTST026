import { createHash, timingSafeEqual } from 'node:crypto'
import { fail } from './config.js'

export const hashTrackingToken = (token) => createHash('sha256').update(token).digest('hex')

export function trackingTokenMatches(order, token) {
  if (!order?.trackingTokenHash || typeof token !== 'string' || token.length > 256) return false
  const expected = Buffer.from(order.trackingTokenHash)
  const actual = Buffer.from(hashTrackingToken(token))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function requireOrderActor(req, _res, next) {
  if (!req.user && !req.guestSession) fail(401, 'Start a guest session or sign in to continue.')
  next()
}

export const orderActorFilter = (req) =>
  req.user ? { userId: req.user._id } : { guestSessionId: req.guestSession.id }

export const guestOrderAuthorized = (req, order) =>
  Boolean(
    req.guestSession &&
      String(order.guestSessionId) === String(req.guestSession.id) &&
      trackingTokenMatches(order, req.get('X-Order-Tracking-Token')),
  )
