import { MongoClient } from 'mongodb'

export async function connect(uri) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 })
  try {
    await client.connect()
    await client.db().command({ ping: 1 })
  } catch (e) {
    await client.close().catch(() => {})
    const host = uri.replace(/\/\/[^@/]*@/, '//***@')
    throw Error(
      `Cannot reach MongoDB at ${host}\n` +
        '  Start it with:  docker compose up -d   (from the project root)\n' +
        '  or install MongoDB 7+ locally, or set MONGODB_URI to a MongoDB Atlas connection string.\n' +
        `  Driver said: ${e.message}`,
    )
  }
  return { client, db: client.db() }
}
export async function indexes(db) {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('guest_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('restaurants').createIndex({ slug: 1 }, { unique: true, sparse: true }),
    db.collection('restaurants').createIndex({ ownerId: 1 }),
    db.collection('payments').createIndex({ restaurantId: 1, createdAt: -1 }),
    db.collection('restaurant_wallet_ledger').createIndex({ restaurantId: 1, paidAt: -1 }),
    db.collection('orders').createIndex({ id: 1 }, { unique: true }),
    db.collection('orders').createIndex({ restaurantId: 1, createdAt: -1 }),
    db.collection('orders').createIndex({ restaurantId: 1, status: 1, createdAt: -1 }),
    // Supports per-phone / per-IP unpaid order caps (stock-hoarding guard).
    // Retention policy note: purge or anonymize `customerName`, `customerPhone`, and `createdIpHash`
    // from settled/cancelled orders after 90 days while retaining anonymous line totals for reporting.
    db.collection('orders').createIndex({ restaurantId: 1, customerPhone: 1, status: 1 }, { sparse: true }),
    db.collection('orders').createIndex({ restaurantId: 1, createdIpHash: 1, status: 1 }, { sparse: true }),
    db.collection('orders').createIndex({ guestSessionId: 1, createdAt: -1 }, { sparse: true }),
    db.collection('orders').createIndex({ status: 1, createdAt: 1 }),
    db.collection('orders').createIndex({ userId: 1, createdAt: -1 }),
    db.collection('orders').createIndex({ createdAt: -1 }),
    db.collection('orders').createIndex({ restaurantId: 1, review: 1, createdAt: -1 }, { sparse: true }),
    db.collection('orders').createIndex({ restaurantId: 1, rating: 1, createdAt: -1 }, { sparse: true }),
    db.collection('menu').createIndex({ id: 1 }, { unique: true }),
    db.collection('menu').createIndex({ restaurantId: 1 }),
    db.collection('menu').createIndex({ restaurantId: 1, stock: 1 }, { sparse: true }),
    db.collection('staff').createIndex({ id: 1 }, { unique: true }),
    db.collection('staff').createIndex({ restaurantId: 1 }),
    db.collection('tables').createIndex({ id: 1 }, { unique: true }),
    db.collection('tables').createIndex({ token: 1 }, { unique: true }),
    db.collection('tables').createIndex({ restaurantId: 1, number: 1 }, { unique: true }),
    db.collection('tables').createIndex({ restaurantId: 1 }),
    db.collection('service_requests').createIndex({ id: 1 }, { unique: true }),
    db.collection('service_requests').createIndex({ openKey: 1 }, { unique: true, sparse: true }),
    db.collection('service_requests').createIndex({ restaurantId: 1, status: 1, createdAt: -1 }),
    db.collection('service_requests').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('service_cooldowns').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('notifications').createIndex({ id: 1 }, { unique: true }),
    db.collection('notifications').createIndex({ restaurantId: 1, createdAt: -1 }),
    db.collection('notifications').createIndex({ dedupeKey: 1 }, { unique: true, sparse: true }),
    db.collection('notifications').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('alert_rate_limits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('turns').createIndex({ userId: 1, conversationId: 1, createdAt: -1 }),
    db.collection('turns').createIndex({ guestSessionId: 1, restaurantId: 1, conversationId: 1, createdAt: -1 }, { sparse: true }),
    db.collection('turns').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('chunks').createIndex({ title: 'text', text: 'text' }, { default_language: 'none' }),
    db.collection('chunks').createIndex({ docId: 1, ordinal: 1 }, { unique: true }),
    db.collection('chunks').createIndex({ visibility: 1, source: 1 }),
  ])
}
