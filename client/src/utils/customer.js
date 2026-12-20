export const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/
export const PAYMENT_REF_RE = /^[A-Za-z0-9]{4,12}$/

export const formatAmount2 = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2)

export function validateCustomerName(raw = '') {
  const trimmed = String(raw || '').trim()
  if (trimmed.length < 2 || trimmed.length > 60) return null
  return trimmed
}

export function normalizeCustomerPhone(raw = '') {
  const compact = String(raw || '').trim().replace(/[\s\-().]/g, '')
  if (!compact) return null
  if (/^0?[6-9]\d{9}$/.test(compact)) {
    const ten = compact.startsWith('0') ? compact.slice(1) : compact
    return `+91${ten}`
  }
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact
  return null
}

export const PENDING_UPI_MESSAGE = 'Waiting for the restaurant to confirm your payment'
