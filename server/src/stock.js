export const PENDING_PAYMENT_TTL_MS = 30 * 60 * 1000

/**
 * Atomically reserves stock for tracked dishes (numeric `stock`).
 * Untracked dishes (`stock == null`) are verified available without decrementing.
 * Rolls back prior reservations if any dish fails or lacks sufficient stock.
 */
export async function reserveOrderStock(db, shopId, wantedEntries) {
  const menu = db.collection('menu')
  const sorted = [...wantedEntries].sort(([a], [b]) => a.localeCompare(b))
  const ids = sorted.map(([id]) => id)
  const dishes = await menu.find({ restaurantId: shopId, id: { $in: ids }, available: true }).toArray()
  if (dishes.length !== sorted.length) return { ok: false, message: 'A dish is unavailable. Check your cart.', dishes: [] }

  const byId = new Map(dishes.map((d) => [d.id, d]))
  const reserved = []
  const updatedDishes = []

  for (const [dishId, qty] of sorted) {
    const dish = byId.get(dishId)
    if (typeof dish.stock !== 'number') continue
    const hit = await menu.findOneAndUpdate(
      { restaurantId: shopId, id: dishId, available: true, stock: { $gte: qty } },
      { $inc: { stock: -qty } },
      { returnDocument: 'after' },
    )
    const next = hit?.value ?? hit
    if (!next) {
      await restoreOrderStock(db, shopId, reserved)
      return { ok: false, message: `Not enough stock for ${dish.name}.`, dishes: [] }
    }
    reserved.push({ id: dishId, qty })
    updatedDishes.push(next)
    if (next.stock <= 0) {
      await menu.updateOne({ restaurantId: shopId, id: dishId, stock: { $lte: 0 } }, { $set: { available: false } })
    }
  }

  return { ok: true, reserved, byId, updatedDishes }
}

/**
 * Restores only the quantities recorded in `stockReserved` when an order was placed.
 * Re-enables `available` ONLY when the dish is currently at zero stock, so a dish
 * disabled manually by the owner stays disabled. Advances `lowStockEpoch` if stock
 * rises from at/below `threshold` back above `threshold`.
 */
export async function restoreOrderStock(db, shopId, stockReserved = [], threshold = 5) {
  if (!Array.isArray(stockReserved) || !stockReserved.length) return
  const menu = db.collection('menu')
  for (const item of stockReserved) {
    if (!item?.id || !Number.isInteger(item.qty) || item.qty <= 0) continue
    const atZero = await menu.findOneAndUpdate(
      { restaurantId: shopId, id: item.id, stock: 0 },
      { $inc: { stock: item.qty }, $set: { available: true } },
      { returnDocument: 'after' },
    )
    const nextZero = atZero?.value ?? atZero
    if (nextZero) {
      if (nextZero.stock > threshold) {
        await menu.updateOne({ restaurantId: shopId, id: item.id }, { $inc: { lowStockEpoch: 1 } })
      }
      continue
    }
    const prev = await menu.findOne({ restaurantId: shopId, id: item.id, stock: { $type: 'number', $gt: 0 } })
    if (!prev) continue
    const hit = await menu.findOneAndUpdate(
      { restaurantId: shopId, id: item.id, stock: { $type: 'number', $gt: 0 } },
      { $inc: { stock: item.qty } },
      { returnDocument: 'after' },
    )
    const next = hit?.value ?? hit
    if (next && prev.stock <= threshold && next.stock > threshold) {
      await menu.updateOne({ restaurantId: shopId, id: item.id }, { $inc: { lowStockEpoch: 1 } })
    }
  }
}

/**
 * Cancels unpaid online or UPI orders older than 30 minutes and restores their reserved stock.
 * Uses an atomic `status: 'pending_payment'` filter so concurrent calls never double-restore.
 */
export async function expirePendingOrders(db, hub = null, now = Date.now(), shopId = null) {
  const orders = db.collection('orders')
  const cutoff = now - PENDING_PAYMENT_TTL_MS
  const filter = {
    ...(shopId ? { restaurantId: shopId } : {}),
    status: 'pending_payment',
    createdAt: { $lte: cutoff },
  }
  const candidates = await orders.find(filter, { projection: { _id: 0, id: 1 } }).limit(50).toArray()
  let expiredCount = 0
  for (const candidate of candidates) {
    const claimed = await orders.findOneAndUpdate(
      { id: candidate.id, status: 'pending_payment', createdAt: { $lte: cutoff } },
      { $set: { status: 'cancelled', cancelReason: 'payment_expired', expiredAt: now } },
      { returnDocument: 'after' },
    )
    const updated = claimed?.value ?? claimed
    if (!updated) continue
    expiredCount++
    const shop = await db.collection('restaurants').findOne({ _id: updated.restaurantId })
    await restoreOrderStock(db, updated.restaurantId, updated.stockReserved, shop?.lowStockThreshold ?? 5)
    hub?.emitOrder(updated, 'updated')
  }
  return expiredCount
}
