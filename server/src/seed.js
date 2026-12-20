import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { hashPassword } from './auth.js'
import { RESTAURANT, MENU, DEFAULT_CATEGORIES, TABLES } from './data/seed.js'
import { ensureShopTables, migrateTables } from './tables.js'

const DAY = 86400000

/** Databases from the single-restaurant version keep one record with _id "main". Turn it into the first shop. */
export async function migrateLegacy(db, cfg, log = console.log) {
  const shops = db.collection('restaurants')
  const old = await shops.findOne({ _id: 'main' })
  if (!old) return false
  const { _id, legacySlug, ...rest } = old
  const slug = rest.slug || legacySlug || 'restaurant'
  // The old record keeps the address until it is deleted, and addresses are unique. Move it aside first
  // (remembering it, in case the upgrade is interrupted and has to run again).
  if (rest.slug) await shops.updateOne({ _id: 'main' }, { $set: { legacySlug: rest.slug }, $unset: { slug: '' } })
  let shop = await shops.findOne({ slug })
  if (!shop) {
    const owner = await db.collection('users').findOne({ role: 'owner' }, { sort: { createdAt: 1 } })
    shop = {
      _id: randomUUID(),
      ...rest,
      slug,
      ownerId: owner?._id || null,
      categories: DEFAULT_CATEGORIES,
      tables: TABLES,
      // The existing restaurant gets one free period so nothing goes offline during the upgrade.
      plan: { paidUntil: Date.now() + cfg.PLAN_PERIOD_DAYS * DAY },
      suspended: false,
      createdAt: Date.now(),
    }
    await shops.insertOne(shop)
  }
  const tag = { restaurantId: shop._id }
  const missing = { restaurantId: { $exists: false } }
  await db.collection('menu').updateMany(missing, { $set: tag })
  await db.collection('staff').updateMany(missing, { $set: tag })
  // Uploaded knowledge belonged to the one restaurant.
  await db.collection('documents').updateMany(missing, { $set: tag })
  await db.collection('chunks').updateMany(missing, { $set: tag })
  await db.collection('orders').updateMany(missing, { $set: { ...tag, restaurantSlug: shop.slug, restaurantName: shop.name } })
  await shops.deleteOne({ _id: 'main' })
  log(`Upgraded the existing restaurant to "${shop.slug}".`)
  return true
}

/** A free sample restaurant so a fresh development database is not empty. Never created in production by default. */
export async function seedSample(db, log = console.log) {
  const shops = db.collection('restaurants')
  if (await shops.findOne({ slug: RESTAURANT.slug })) return
  const owner = await db.collection('users').findOne({ role: 'owner' }, { sort: { createdAt: 1 } })
  const shop = {
    _id: randomUUID(),
    ...RESTAURANT,
    ownerId: owner?._id || null,
    categories: DEFAULT_CATEGORIES,
    tables: TABLES,
    sample: true,
    plan: { paidUntil: null },
    suspended: false,
    createdAt: Date.now(),
  }
  await shops.insertOne(shop)
  await ensureShopTables(db, shop)
  await db.collection('menu').insertMany(
    MENU.map((dish) => ({ ...dish, id: `${shop.slug}-${dish.id}`, restaurantId: shop._id, available: true })),
  )
  log(`Added the sample restaurant "${shop.slug}" with ${MENU.length} dishes.`)
}

/**
 * Idempotent bootstrap. Safe to run on every start:
 *  - upgrades a single-restaurant database
 *  - creates the admin / owner accounts supplied in the environment (never changes existing roles)
 *  - optionally adds the sample restaurant
 */
export async function bootstrap(db, cfg, { sampleMenu = false, env = process.env, log = console.log } = {}) {
  for (const role of ['admin', 'owner']) {
    const prefix = role.toUpperCase()
    if (!env[prefix + '_EMAIL']) continue
    const email = z.string().email().parse(env[prefix + '_EMAIL']).toLowerCase()
    const password = env[prefix + '_PASSWORD']
    if (!password || password.length < 12) throw Error(`Choose at least 12 characters for ${prefix}_PASSWORD.`)
    const existing = await db.collection('users').findOne({ email })
    if (existing && existing.role !== role) throw Error(`${email} already exists with another role.`)
    if (!existing) {
      await db.collection('users').insertOne({
        _id: randomUUID(),
        name: role === 'admin' ? 'Administrator' : 'Owner',
        email,
        role,
        password: await hashPassword(password),
        verified: true,
        createdAt: new Date(),
      })
      log(`Created ${role} account ${email}.`)
    }
  }
  await migrateLegacy(db, cfg, log)
  if (sampleMenu) await seedSample(db, log)
  await migrateTables(db)
}
