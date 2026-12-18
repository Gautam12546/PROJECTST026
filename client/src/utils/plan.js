// Plan helpers shared by the demo store and the owner screens.
export const DAY = 86400000

/** unpaid: never paid. active: paid and in date. expired: period ended. suspended: blocked by the platform. */
export function planStatus(shop, now = Date.now()) {
  if (!shop) return 'unpaid'
  if (shop.suspended) return 'suspended'
  if (shop.sample) return 'active'
  const until = shop.plan?.paidUntil
  if (!until) return 'unpaid'
  return until > now ? 'active' : 'expired'
}

export const daysLeft = (paidUntil, now = Date.now()) => Math.max(0, Math.ceil((paidUntil - now) / DAY))

export const STATUS_LABEL = {
  unpaid: 'Not published',
  active: 'Live',
  expired: 'Plan ended',
  suspended: 'Suspended',
}
