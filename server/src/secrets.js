import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

// Restaurants' Razorpay secrets are stored encrypted (AES-256-GCM) so a copy of the database alone is not enough to use them.
const key = (cfg) => {
  if (!cfg.SECRETS_KEY)
    throw Object.assign(new Error('Online payments need SECRETS_KEY to be set on the server.'), { status: 503, expose: true })
  return createHash('sha256').update(cfg.SECRETS_KEY).digest()
}

export function seal(cfg, text) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(cfg), iv)
  const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64')).join('.')
}

export function unseal(cfg, sealed) {
  const [iv, tag, body] = String(sealed).split('.').map((p) => Buffer.from(p, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', key(cfg), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
}
