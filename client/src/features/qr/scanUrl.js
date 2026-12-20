const TOKEN_RE = /^\/t\/([A-Za-z0-9_-]{8,64})\/?$/
const LEGACY_RE = /^\/r\/([a-z0-9-]+)\/table\/(\d{1,3})\/?$/i
const RESTAURANT_TABLE_RE = /^\/menu\/([a-z0-9][a-z0-9-]{1,58}[a-z0-9])\/(\d{1,3})\/?$/i

/**
 * Parses a scanned QR string or URL into an in-app table route.
 * Accepts full http(s) URLs or relative paths for `/t/<token>` and legacy `/r/<slug>/table/<n>`.
 * Rejects unrelated URLs so scanning never triggers an off-site redirect.
 */
export function parseTableQrTarget(raw = '') {
  const text = String(raw || '').trim()
  if (!text) return null
  let pathname = ''
  let search = new URLSearchParams()
  try {
    if (text.startsWith('/')) {
      const parsed = new URL(text, 'http://localhost')
      pathname = parsed.pathname
      search = parsed.searchParams
    } else {
      const parsed = new URL(text)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
      pathname = parsed.pathname
      search = parsed.searchParams
    }
  } catch {
    return null
  }

  const tokenMatch = pathname.match(TOKEN_RE)
  if (tokenMatch) {
    return { kind: 'token', token: tokenMatch[1], path: `/t/${tokenMatch[1]}` }
  }
  const restaurantTableMatch = pathname.match(RESTAURANT_TABLE_RE)
  if (restaurantTableMatch) {
    const slug = restaurantTableMatch[1].toLowerCase()
    const tableId = Number(restaurantTableMatch[2])
    const token = search.get('token') || ''
    if (tableId >= 1 && tableId <= 999 && /^[A-Za-z0-9_-]{8,64}$/.test(token))
      return { kind: 'restaurant-table', slug, tableId, token, path: `/menu/${slug}/${tableId}?token=${encodeURIComponent(token)}` }
  }
  const legacyMatch = pathname.match(LEGACY_RE)
  if (legacyMatch) {
    const slug = legacyMatch[1].toLowerCase()
    const tableId = Number(legacyMatch[2])
    if (tableId >= 1 && tableId <= 999) {
      return { kind: 'legacy', slug, tableId, path: `/r/${slug}/table/${tableId}` }
    }
  }
  return null
}
