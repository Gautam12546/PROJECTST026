const STORAGE_KEY = 'restro:guest-dining'
const SLUG = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/

export function getGuestDiningContext() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (
      value &&
      typeof value.slug === 'string' &&
      SLUG.test(value.slug) &&
      Number.isInteger(value.tableId) &&
      value.tableId > 0
    )
      return { slug: value.slug, tableId: value.tableId }
  } catch {
    return null
  }
  return null
}

export function saveGuestDiningContext(slug, tableId) {
  if (typeof slug !== 'string' || !SLUG.test(slug) || !Number.isInteger(tableId) || tableId < 1)
    return false
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ slug, tableId }))
    return true
  } catch {
    return false
  }
}

export function isGuestDiningPathAllowed(pathname) {
  return (
    /^\/r\/[a-z0-9][a-z0-9-]{1,58}[a-z0-9]\/table\/\d+$/.test(pathname) ||
    /^\/menu\/[a-z0-9][a-z0-9-]{1,58}[a-z0-9]\/\d{1,3}$/.test(pathname) ||
    /^\/t\/[A-Za-z0-9_-]{8,80}$/.test(pathname) ||
    /^\/staff\/accept\/[a-f0-9]{64}$/.test(pathname) ||
    pathname === '/customer/cart' ||
    pathname === '/customer/checkout' ||
    pathname === '/customer/help' ||
    pathname === '/customer/orders' ||
    /^\/customer\/orders\/[^/]+$/.test(pathname)
  )
}
