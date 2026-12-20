const TOKEN_RE = /^\/t\/([A-Za-z0-9_-]{8,64})\/?$/
const LEGACY_RE = /^\/r\/([a-z0-9-]+)\/table\/(\d{1,3})\/?$/i

/**
 * Parses a scanned QR string or URL into an in-app table route.
 * Accepts full http(s) URLs or relative paths for `/t/<token>` and legacy `/r/<slug>/table/<n>`.
 * Rejects unrelated URLs so scanning never triggers an off-site redirect.
 */
export function parseTableQrTarget(raw = '') {
  const text = String(raw || '').trim()
  if (!text) return null
  let pathname = ''
  try {
    if (text.startsWith('/')) {
      pathname = new URL(text, 'http://localhost').pathname
    } else {
      const parsed = new URL(text)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
      pathname = parsed.pathname
    }
  } catch {
    return null
  }

  const tokenMatch = pathname.match(TOKEN_RE)
  if (tokenMatch) {
    return { kind: 'token', token: tokenMatch[1], path: `/t/${tokenMatch[1]}` }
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
