export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN')

export const clock = (ts) =>
  new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

export const minutesSince = (ts, now = Date.now()) => Math.max(0, Math.floor((now - ts) / 60000))

export const shortId = (id = '') => '#' + id.slice(-4).toUpperCase()

export const longDate = (d = new Date()) =>
  d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })

export const mapsLink = (address = '') =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)

/** Dark-mode friendly colour helpers for the drawn dishes. */
export function shade(hex, amount) {
  const n = parseInt(hex.replace('#', ''), 16)
  const mix = (c) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)))
  const r = mix((n >> 16) & 255),
    g = mix((n >> 8) & 255),
    b = mix(n & 255)
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
}
