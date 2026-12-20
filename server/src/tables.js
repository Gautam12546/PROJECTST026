import { randomBytes, randomUUID } from 'node:crypto'

export const MAX_TABLES = 60

export const generateTableToken = () => randomBytes(16).toString('base64url')

export const publicTable = ({ number, seats, tableName }) => ({ id: number, number, seats, tableName: tableName || `Table ${number}` })

export const managerTable = ({ id, number, seats, token, tableName, isActive, createdAt }) => ({
  id,
  number,
  seats,
  token,
  tableName: tableName || `Table ${number}`,
  isActive: isActive !== false,
  createdAt,
})

/**
 * Ensures every table in `shop.tables` has a corresponding record in the `tables` collection
 * with an owner, table number, seat count, and random token. Safe to run repeatedly.
 */
export async function ensureShopTables(db, shop) {
  if (!shop?._id) return []
  const tables = db.collection('tables')
  const existing = await tables.find({ restaurantId: shop._id }).sort({ number: 1 }).toArray()
  const existingNumbers = new Set(existing.map((t) => t.number))
  let added = false

  for (const legacy of shop.tables || []) {
    const number = Number(legacy.number ?? legacy.id)
    if (!Number.isInteger(number) || number < 1 || number > 999 || existingNumbers.has(number)) continue
    existingNumbers.add(number)
    const seats = Math.max(1, Math.min(30, Math.round(Number(legacy.seats) || 4)))
    const doc = {
      id: randomUUID(),
      restaurantId: shop._id,
      ownerId: shop.ownerId || null,
      number,
      seats,
      tableName: legacy.tableName || `Table ${number}`,
      isActive: true,
      token: generateTableToken(),
      createdAt: Date.now(),
    }
    try {
      await tables.insertOne(doc)
      existing.push(doc)
      added = true
    } catch (e) {
      if (e.code !== 11000) throw e
      const concurrent = await tables.findOne({ restaurantId: shop._id, number })
      if (concurrent) existing.push(concurrent)
    }
  }

  if (added) existing.sort((a, b) => a.number - b.number)
  return existing
}

export async function syncLegacyTablesField(db, shopId) {
  const rows = await db.collection('tables').find({ restaurantId: shopId }).sort({ number: 1 }).toArray()
  await db.collection('restaurants').updateOne(
    { _id: shopId },
    { $set: { tables: rows.map((t) => ({ id: t.number, seats: t.seats })) } },
  )
  return rows
}

/** Idempotent migration across all restaurants. */
export async function migrateTables(db) {
  const shops = await db.collection('restaurants').find({}).toArray()
  for (const shop of shops) {
    await ensureShopTables(db, shop)
  }
}
