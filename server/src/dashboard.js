export const DEFAULT_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_LOW_STOCK_THRESHOLD = 5

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz.trim() })
    return true
  } catch {
    return false
  }
}

function startOfZonedDayMs(year, month, day, timeZone) {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0)
  let guess = targetUtc
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]))
    const hr = parts.hour === '24' ? 0 : Number(parts.hour)
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      hr,
      Number(parts.minute),
      Number(parts.second),
      0,
    )
    guess += targetUtc - asUtc
  }
  return guess
}

export function getDayWindow(timeZone = DEFAULT_TIMEZONE, days = 7, now = Date.now()) {
  const tz = isValidTimezone(timeZone) ? timeZone : DEFAULT_TIMEZONE
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now))
  const [y, m, d] = todayStr.split('-').map(Number)
  const dayNames = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' })
  const buckets = []
  for (let offset = days - 1; offset >= 0; offset--) {
    const cal = new Date(Date.UTC(y, m - 1, d - offset))
    const cy = cal.getUTCFullYear()
    const cm = cal.getUTCMonth() + 1
    const cd = cal.getUTCDate()
    const date = `${cy}-${String(cm).padStart(2, '0')}-${String(cd).padStart(2, '0')}`
    const startMs = startOfZonedDayMs(cy, cm, cd, tz)
    buckets.push({
      date,
      label: dayNames.format(new Date(startMs + 12 * 3600000)),
      startMs,
    })
  }
  return {
    timezone: tz,
    todayDate: todayStr,
    todayStartMs: buckets[buckets.length - 1].startMs,
    rangeStartMs: buckets[0].startMs,
    buckets,
  }
}

const firstNameOnly = (name = '') => String(name).trim().split(/\s+/)[0] || 'Guest'

export async function getDashboardStats(db, shop, { days = 7, now = Date.now() } = {}) {
  const orders = db.collection('orders')
  const menu = db.collection('menu')
  const win = getDayWindow(shop.timezone || DEFAULT_TIMEZONE, days, now)
  const aggTz = win.timezone === 'UTC' ? 'Etc/UTC' : win.timezone
  const threshold = shop.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD

  const qualifyingMatch = {
    restaurantId: shop._id,
    createdAt: { $gte: win.rangeStartMs, $lte: now },
    status: { $nin: ['cancelled', 'pending_payment'] },
    $or: [
      { paymentStatus: 'paid' },
      { status: 'served', payment: { $ne: 'online' } },
    ],
  }

  const [dailyRows, topDishes, activeRows, ratingStats, recentReviews, menuCount, availableMenuCount, lowStock] =
    await Promise.all([
      orders
        .aggregate([
          { $match: qualifyingMatch },
          {
            $project: {
              _id: 0,
              day: { $dateToString: { format: '%Y-%m-%d', date: { $toDate: '$createdAt' }, timezone: aggTz } },
              total: 1,
            },
          },
          {
            $group: {
              _id: '$day',
              orders: { $sum: 1 },
              revenue: { $sum: '$total' },
            },
          },
        ])
        .toArray(),
      orders
        .aggregate([
          { $match: qualifyingMatch },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.name',
              sold: { $sum: '$items.qty' },
              revenue: { $sum: { $multiply: ['$items.qty', '$items.price'] } },
            },
          },
          { $sort: { sold: -1, revenue: -1, _id: 1 } },
          { $limit: 5 },
          { $project: { _id: 0, name: '$_id', sold: 1, revenue: 1 } },
        ])
        .toArray(),
      orders
        .aggregate([
          { $match: { restaurantId: shop._id, status: { $in: ['placed', 'preparing', 'ready'] } } },
          {
            $group: {
              _id: null,
              openTickets: { $sum: 1 },
              busyTableIds: { $addToSet: '$tableId' },
            },
          },
        ])
        .toArray(),
      orders
        .aggregate([
          { $match: { restaurantId: shop._id, rating: { $gte: 1 } } },
          { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$rating' } } },
        ])
        .toArray(),
      orders
        .find(
          { restaurantId: shop._id, review: { $type: 'string', $ne: '' }, rating: { $gte: 1 } },
          { projection: { _id: 0, id: 1, rating: 1, review: 1, customerName: 1, createdAt: 1 } },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      menu.countDocuments({ restaurantId: shop._id }),
      menu.countDocuments({ restaurantId: shop._id, available: true }),
      menu
        .find(
          { restaurantId: shop._id, stock: { $type: 'number', $lte: threshold } },
          { projection: { _id: 0, id: 1, name: 1, category: 1, stock: 1, available: 1 } },
        )
        .sort({ stock: 1, name: 1 })
        .limit(50)
        .toArray(),
    ])

  const byDay = new Map(dailyRows.map((r) => [r._id, r]))
  const sales = win.buckets.map(({ date, label }) => {
    const hit = byDay.get(date)
    return {
      date,
      label,
      orders: hit?.orders || 0,
      revenue: hit?.revenue || 0,
    }
  })

  const todayBucket = sales[sales.length - 1] || { orders: 0, revenue: 0 }
  const totalOrders = sales.reduce((s, d) => s + d.orders, 0)
  const totalRevenue = sales.reduce((s, d) => s + d.revenue, 0)
  const openTickets = activeRows[0]?.openTickets || 0
  const busyTables = (activeRows[0]?.busyTableIds || []).filter((id) => id != null).length

  return {
    timezone: win.timezone,
    days,
    lowStockThreshold: threshold,
    sales,
    summary: {
      ordersToday: todayBucket.orders,
      revenueToday: todayBucket.revenue,
      openTickets,
      busyTables,
      totalTables: (shop.tables || []).length,
      menuCount,
      availableMenuCount,
      totalOrders,
      totalRevenue,
      averageOrderValue: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
    },
    topDishes,
    reviews: {
      count: ratingStats[0]?.count || 0,
      average: ratingStats[0] ? Math.round(ratingStats[0].average * 10) / 10 : null,
      recent: recentReviews.map(({ customerName, ...rest }) => ({
        ...rest,
        name: firstNameOnly(customerName),
      })),
    },
    lowStock,
  }
}
