const TOKEN_KEY = 'restro:guest-order-tokens'
const memoryTokens = new Map()

export function saveGuestTrackingToken(orderId, token) {
  memoryTokens.set(orderId, token)
  try {
    const stored = JSON.parse(localStorage.getItem(TOKEN_KEY) || '{}')
    stored[orderId] = token
    localStorage.setItem(TOKEN_KEY, JSON.stringify(stored))
    return true
  } catch {
    return false
  }
}

export function getGuestTrackingToken(orderId) {
  if (memoryTokens.has(orderId)) return memoryTokens.get(orderId)
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) || '{}')[orderId] || null
  } catch {
    return null
  }
}
