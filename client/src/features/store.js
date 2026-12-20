import { DEMO_MODE } from '@services/config'
import { useLive } from './live'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import toast from 'react-hot-toast'
import { demoSeed } from './demoData'
import { planStatus, DAY } from '@utils/plan'

const STORAGE_KEY = 'restro_demo_v3'
export const NEXT_STATUS = { placed: 'preparing', preparing: 'ready', ready: 'served' }
export const ACTIVE = ['placed', 'preparing', 'ready']
export const freshCart = (slug = null) => ({ slug, type: 'dine-in', tableId: null, tableToken: null, items: {} })
const PERIOD_DAYS = 30
const demoToken = (slug, num) => `demo_${slug.replace(/[^a-z0-9]/gi, '').slice(0, 10)}_t${num}`
const withTokens = (shop) =>
  (shop.tables || []).map((t) => ({
    id: t.id,
    number: t.number ?? t.id,
    seats: t.seats ?? 4,
    tableName: t.tableName || `Table ${t.number ?? t.id}`,
    isActive: t.isActive !== false,
    token: t.token || demoToken(shop.slug, t.number ?? t.id),
  }))

/** What the screens see for one restaurant. Mirrors the shape the live store builds from the API. */
function view(all, slug) {
  const shop = all.shops.find((s) => s.slug === slug)
  const base = { orders: all.orders, shops: all.shops, restaurants: all.shops, shopLoaded: Boolean(shop), notFound: Boolean(slug) && !shop }
  if (!shop) return { ...base, restaurant: {}, menu: [], tables: [], managerTables: [], categories: [], staff: [], shopOrders: [], serviceRequests: [], notifications: [], notifyProvider: 'mock' }
  const { tables: _rawTables, categories, ownerEmail: _o, plan, payments, wifiPassword, ...rest } = shop
  const managerTables = withTokens(shop)
  const tables = managerTables.filter((table) => table.isActive).map(({ number, seats, tableName }) => ({ id: number, number, seats, tableName }))
  const status = planStatus(shop)
  return {
    ...base,
    restaurant: {
      ...rest,
      timezone: shop.timezone || 'Asia/Kolkata',
      lowStockThreshold: shop.lowStockThreshold ?? 5,
      alerts: shop.alerts || {
        phone: '',
        dailySummaryTime: '21:00',
        events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: false },
      },
      hasWifi: Boolean(shop.wifiName),
      hasWifiPassword: Boolean(wifiPassword),
      onlinePayments: Boolean(payments),
      payments: payments || null,
      acceptingOrders: status === 'active',
      plan: { status, paidUntil: plan?.paidUntil || null, sample: Boolean(shop.sample) },
    },
    menu: all.menu.filter((m) => m.restaurantSlug === slug),
    tables,
    managerTables,
    categories,
    staff: all.staff.filter((p) => p.restaurantSlug === slug),
    // Orders waiting for an online payment are not the kitchen's yet.
    shopOrders: all.orders.filter((o) => o.restaurantSlug === slug && o.status !== 'pending_payment'),
    serviceRequests: (all.serviceRequests || []).filter((r) => r.restaurantSlug === slug && r.status === 'open'),
    notifications: (all.notifications || []).filter((n) => n.restaurantSlug === slug).slice(0, 50),
    notifyProvider: 'mock',
  }
}
const slugify = (name) =>
  String(name).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34) || 'my-restaurant'

const initial = () => {
  const all = demoSeed()
  return { all, slug: null, cart: freshCart(), ...view(all, null) }
}

export const useRestaurant = !DEMO_MODE
  ? useLive
  : create(
      persist(
        (set, get) => {
          // Apply a change to the raw data, then rebuild what the screens read.
          const edit = (fn) =>
            set((s) => {
              const all = fn(s.all)
              return { all, ...view(all, s.slug) }
            })
          const editShop = (patch) =>
            edit((all) => ({ ...all, shops: all.shops.map((x) => (x.slug === get().slug ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)) }))
          return {
            ...initial(),

            select: (slug) => {
              if (get().slug === slug && get().shopLoaded) return
              set((s) => ({ slug, ...(s.cart.slug && s.cart.slug !== slug ? { cart: freshCart(slug) } : {}), ...view(s.all, slug) }))
            },

            addToCart: (id, delta = 1) =>
              set((s) => {
                const items = { ...s.cart.items }
                const qty = (items[id] || 0) + delta
                if (qty <= 0) delete items[id]
                else items[id] = Math.min(qty, 20)
                return { cart: { ...s.cart, slug: s.slug, items } }
              }),
            setTable: (tableId, tableToken = null) => set((s) => ({ cart: { ...s.cart, slug: s.slug, tableId, tableToken, type: 'dine-in' } })),
            setOrderType: (type) =>
              set((s) => ({ cart: { ...s.cart, slug: s.slug, type } })),
            clearCart: () => set((s) => ({ cart: freshCart(s.slug) })),

            placeOrder: ({ type = 'dine-in', tableId, note = '', payment, customerId, customerName, customerPhone, guestSessionId }) => {
              const { cart, menu, restaurant } = get()
              if (!restaurant.acceptingOrders) return null
              const items = Object.entries(cart.items).flatMap(([id, qty]) => {
                const m = menu.find((x) => x.id === id)
                return m && m.available ? [{ id, name: m.name, price: m.price, qty }] : []
              })
              if (!items.length) return null
              for (const line of items) {
                const dish = menu.find((m) => m.id === line.id)
                if (typeof dish?.stock === 'number' && dish.stock < line.qty) return null
              }
              const stockReserved = items
                .filter((line) => typeof menu.find((m) => m.id === line.id)?.stock === 'number')
                .map((line) => ({ id: line.id, qty: line.qty }))
              const order = {
                id: `ord-${Date.now().toString(36)}`,
                restaurantSlug: restaurant.slug,
                restaurantName: restaurant.name,
                type,
                tableId: type === 'takeaway' ? null : tableId,
                note,
                payment,
                customerId,
                customerName,
                customerPhone,
                guestSessionId,
                items,
                stockReserved,
                total: items.reduce((sum, i) => sum + i.price * i.qty, 0),
                status: payment === 'online' ? 'pending_payment' : 'placed',
                ...(payment === 'online' ? { paymentStatus: 'unpaid' } : {}),
                createdAt: Date.now(),
              }
              edit((all) => ({
                ...all,
                menu: all.menu.map((m) => {
                  const res = stockReserved.find((r) => r.id === m.id)
                  if (!res) return m
                  const nextStock = Math.max(0, m.stock - res.qty)
                  return { ...m, stock: nextStock, available: nextStock <= 0 ? false : m.available }
                }),
                orders: [order, ...all.orders],
              }))
              if (payment !== 'online') set({ cart: freshCart(restaurant.slug) })
              return order
            },
            // Online payment is simulated here; live mode uses the restaurant's own Razorpay keys.
            payOrder: (id) =>
              edit((all) => ({
                ...all,
                orders: all.orders.map((o) => (o.id === id && o.status === 'pending_payment' ? { ...o, status: 'placed', paymentStatus: 'paid', paidAt: Date.now() } : o)),
              })),
            savePayments: async ({ keyId }) => {
              editShop({ payments: { keyId, mode: keyId.startsWith('rzp_live_') ? 'live' : 'test', hasWebhook: false } })
              return true
            },
            removePayments: async () => {
              editShop((x) => {
                const { payments: _p, ...rest } = x
                return rest
              })
              return true
            },
            savePaymentOptions: async ({ counterEnabled }) => {
              editShop({ counterPayments: counterEnabled })
              return true
            },
            setStatus: (id, status) =>
              edit((all) => {
                const target = all.orders.find((o) => o.id === id)
                const restoring = status === 'cancelled' && target && target.status !== 'cancelled' ? target.stockReserved || [] : []
                return {
                  ...all,
                  menu: restoring.length
                    ? all.menu.map((m) => {
                        const r = restoring.find((x) => x.id === m.id)
                        if (!r || typeof m.stock !== 'number') return m
                        const nextStock = m.stock + r.qty
                        return { ...m, stock: nextStock, available: m.stock === 0 ? true : m.available }
                      })
                    : all.menu,
                  orders: all.orders.map((o) => (o.id === id ? { ...o, status } : o)),
                }
              }),
            markOrderPaid: (id) =>
              edit((all) => ({
                ...all,
                orders: all.orders.map((order) =>
                  order.id === id && order.payment !== 'online'
                    ? { ...order, paymentStatus: 'paid', paidAt: Date.now() }
                    : order,
                ),
              })),
            rateOrder: (id, rating, review = '') =>
              edit((all) => ({
                ...all,
                orders: all.orders.map((o) => (o.id === id ? { ...o, rating, ...(review ? { review } : {}) } : o)),
              })),

            updateItem: (id, patch) =>
              edit((all) => ({
                ...all,
                menu: all.menu.map((m) => {
                  if (m.id !== id) return m
                  const next = { ...m, ...patch }
                  if (next.stock === 0) next.available = false
                  if (next.stock === null) delete next.stock
                  return next
                }),
              })),
            addItem: (item) =>
              edit((all) => {
                const doc = { ...item, id: `m-${Date.now().toString(36)}`, restaurantSlug: get().slug, available: item.stock === 0 ? false : true }
                if (doc.stock === null || doc.stock === undefined) delete doc.stock
                return { ...all, menu: [...all.menu, doc] }
              }),
            removeItem: (id) => edit((all) => ({ ...all, menu: all.menu.filter((m) => m.id !== id) })),

            updateRestaurant: (patch) => {
              const { clearWifiPassword, wifiPassword, ...rest } = patch || {}
              const next = { ...rest }
              if (rest.wifiName === '') next.wifiPassword = ''
              if (clearWifiPassword) next.wifiPassword = ''
              else if (wifiPassword) next.wifiPassword = wifiPassword
              edit((all) => ({
                ...all,
                shops: all.shops.map((x) => (x.slug === get().slug ? { ...x, ...next } : x)),
                notifications:
                  next.alerts?.phone === ''
                    ? (all.notifications || []).map((n) => (n.restaurantSlug === get().slug ? { ...n, to: '••••' } : n))
                    : all.notifications || [],
              }))
            },
            setTables: (tables) => editShop({ tables }),
            fetchTables: async () => get().managerTables,
            addTable: async ({ number, seats = 4 }) => {
              const num = Number(number)
              const existing = get().managerTables
              if (existing.some((t) => t.number === num)) {
                toast.error(`Table ${num} already exists.`)
                return false
              }
              const created = { id: num, number: num, seats: Number(seats) || 4, tableName: `Table ${num}`, isActive: true, token: `${demoToken(get().slug, num)}_${Date.now().toString(36)}` }
              editShop((s) => ({ ...s, tables: [...withTokens(s), created].sort((a, b) => a.number - b.number) }))
              return created
            },
            addTablesBulk: async ({ startNumber, endNumber, seats = 4 }) => {
              const current = get().managerTables
              const present = new Set(current.map((table) => table.number))
              const created = []
              const skippedExisting = []
              const skippedCapacity = []
              for (let num = startNumber; num <= endNumber; num++) {
                if (present.has(num)) {
                  skippedExisting.push(num)
                  continue
                }
                if (current.length + created.length >= 60) {
                  skippedCapacity.push(num)
                  continue
                }
                created.push({ id: num, number: num, seats, tableName: `Table ${num}`, isActive: true, token: `${demoToken(get().slug, num)}_${Date.now().toString(36)}_${num}` })
              }
              if (created.length) editShop((s) => ({ ...s, tables: [...withTokens(s), ...created].sort((a, b) => a.number - b.number) }))
              return { created, skippedExisting, skippedCapacity }
            },
            updateTable: async (id, patch) => {
              const table = get().managerTables.find((item) => item.id === id)
              if (!table) return false
              editShop((s) => ({ ...s, tables: withTokens(s).map((item) => item.id === id ? { ...item, ...patch } : item) }))
              return { ...table, ...patch }
            },
            regenerateTableToken: async (id) => {
              const table = get().managerTables.find((item) => item.id === id)
              if (!table) return false
              const updated = { ...table, token: `${demoToken(get().slug, table.number)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}` }
              editShop((s) => ({ ...s, tables: withTokens(s).map((item) => item.id === id ? updated : item) }))
              return updated
            },
            removeTable: async (id) => {
              const target = get().managerTables.find((t) => t.id === id || t.number === id)
              if (!target) return false
              const hasOpen = get().shopOrders.some((o) => o.tableId === target.number && ACTIVE.includes(o.status))
              if (hasOpen) {
                toast.error(`Table ${target.number} has open orders and cannot be deleted.`)
                return false
              }
              editShop((s) => ({ ...s, tables: withTokens(s).filter((t) => t.id !== target.id) }))
              return true
            },
            resolveToken: (token) => {
              for (const s of get().all.shops) {
                const hit = withTokens(s).find((t) => t.token === token && t.isActive)
                if (hit) return { slug: s.slug, tableNumber: hit.number, seats: hit.seats }
              }
              return null
            },
            addStaff: (person) =>
              edit((all) => ({ ...all, staff: [...all.staff, { ...person, id: `s-${Date.now()}`, restaurantSlug: get().slug }] })),
            removeStaff: (id) => edit((all) => ({ ...all, staff: all.staff.filter((p) => p.id !== id) })),
            requestService: async (tableToken, type) => {
              const slug = get().slug
              const tbl = get().managerTables.find((t) => t.token === tableToken && t.isActive)
              if (!tbl) return { ok: false, status: 403, message: 'Scan the QR code on your table to call a waiter or request the bill.' }
              const tableId = tbl.number
              const now = Date.now()
              const existing = (get().all.serviceRequests || []).find(
                (r) => r.restaurantSlug === slug && r.tableId === tableId && r.type === type && r.status === 'open',
              )
              if (existing) return { ok: true, data: { ...existing, repeated: true } }
              const lastDone = (get().all.serviceCooldowns || {})[`${slug}:${tableId}:${type}`] || 0
              if (lastDone > now) {
                const retryAfterSeconds = Math.max(1, Math.ceil((lastDone - now) / 1000))
                return { ok: false, status: 429, retryAfterSeconds, cooldownUntil: lastDone, message: `Please wait ${retryAfterSeconds}s before requesting again.` }
              }
              const doc = {
                id: `srv-${Date.now().toString(36)}`,
                restaurantSlug: slug,
                tableId,
                type,
                status: 'open',
                createdAt: now,
                cooldownUntil: now + 60000,
              }
              edit((all) => ({
                ...all,
                serviceRequests: [...(all.serviceRequests || []), doc],
                serviceCooldowns: { ...(all.serviceCooldowns || {}), [`${slug}:${tableId}:${type}`]: doc.cooldownUntil },
              }))
              return { ok: true, data: { ...doc, repeated: false } }
            },
            resolveService: async (id) => {
              edit((all) => ({
                ...all,
                serviceRequests: (all.serviceRequests || []).map((r) => (r.id === id ? { ...r, status: 'done' } : r)),
              }))
              return true
            },
            fetchNotifications: async () => get().notifications,
            sendTestAlert: async () => {
              const phone = get().restaurant.alerts?.phone
              if (!phone) {
                toast.error('Save an alert phone number in Restaurant settings first.')
                return false
              }
              const doc = {
                id: `ntf-${Date.now().toString(36)}`,
                restaurantSlug: get().slug,
                type: 'test',
                channel: 'whatsapp',
                to: `${phone.slice(0, 3)}••••${phone.slice(-4)}`,
                message: `Test alert for ${get().restaurant.name}. Simulated: not sent to WhatsApp.`,
                status: 'mock_sent',
                simulated: true,
                notice: 'Simulated: not sent to WhatsApp',
                createdAt: Date.now(),
              }
              edit((all) => ({ ...all, notifications: [doc, ...(all.notifications || [])] }))
              return true
            },
            fetchDashboard: async (days = 7) => {
              const { restaurant, menu, tables, shopOrders } = get()
              const tz = restaurant.timezone || 'Asia/Kolkata'
              const threshold = restaurant.lowStockThreshold ?? 5
              const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
              const dayNames = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' })
              const todayStr = fmt.format(new Date())
              const [y, m, d] = todayStr.split('-').map(Number)
              const buckets = Array.from({ length: days }, (_, idx) => {
                const dt = new Date(Date.UTC(y, m - 1, d - (days - 1 - idx), 12))
                return { date: dt.toISOString().slice(0, 10), label: dayNames.format(dt), orders: 0, revenue: 0 }
              })
              const byDate = new Map(buckets.map((b) => [b.date, b]))
              const qualifying = shopOrders.filter(
                (o) =>
                  o.status !== 'cancelled' &&
                  o.status !== 'pending_payment' &&
                  !(o.payment === 'online' && o.paymentStatus !== 'paid') &&
                  (o.paymentStatus === 'paid' || o.status === 'served'),
              )
              const dishMap = new Map()
              let totalOrders = 0,
                totalRevenue = 0
              for (const o of qualifying) {
                const dateKey = fmt.format(new Date(o.createdAt))
                const bucket = byDate.get(dateKey)
                if (!bucket) continue
                bucket.orders += 1
                bucket.revenue += o.total || 0
                totalOrders += 1
                totalRevenue += o.total || 0
                for (const it of o.items || []) {
                  const prev = dishMap.get(it.name) || { name: it.name, sold: 0, revenue: 0 }
                  prev.sold += it.qty || 1
                  prev.revenue += (it.qty || 1) * (it.price || 0)
                  dishMap.set(it.name, prev)
                }
              }
              const active = shopOrders.filter((o) => ACTIVE.includes(o.status))
              const busyTables = new Set(active.map((o) => o.tableId).filter((id) => id != null)).size
              const rated = shopOrders.filter((o) => o.rating >= 1)
              const recent = rated
                .filter((o) => typeof o.review === 'string' && o.review.trim() !== '')
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, 5)
                .map((o) => ({
                  id: o.id,
                  rating: o.rating,
                  review: o.review,
                  name: String(o.customerName || '').trim().split(/\s+/)[0] || 'Guest',
                  createdAt: o.createdAt,
                }))
              const todayBucket = buckets[buckets.length - 1]
              return {
                timezone: tz,
                days,
                lowStockThreshold: threshold,
                sales: buckets,
                summary: {
                  ordersToday: todayBucket.orders,
                  revenueToday: todayBucket.revenue,
                  openTickets: active.length,
                  busyTables,
                  totalTables: tables.length,
                  menuCount: menu.length,
                  availableMenuCount: menu.filter((i) => i.available).length,
                  totalOrders,
                  totalRevenue,
                  averageOrderValue: totalOrders ? Math.round(totalRevenue / totalOrders) : 0,
                },
                topDishes: [...dishMap.values()].sort((a, b) => b.sold - a.sold || b.revenue - a.revenue).slice(0, 5),
                reviews: {
                  count: rated.length,
                  average: rated.length ? Math.round((rated.reduce((s, o) => s + o.rating, 0) / rated.length) * 10) / 10 : null,
                  recent,
                },
                lowStock: menu
                  .filter((i) => typeof i.stock === 'number' && i.stock <= threshold)
                  .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name)),
              }
            },

            // Platform: owners open a restaurant, then pay the plan to publish it.
            createShop: async (body, ownerEmail) => {
              let slug = body.slug || slugify(body.name),
                n = 1
              while (get().all.shops.some((s) => s.slug === slug)) slug = `${slugify(body.name)}-${++n}`
              const tables = Array.from({ length: body.tables || 8 }, (_, i) => ({ id: i + 1, seats: 4 }))
              const { tables: _t, ...rest } = body
              const shop = {
                hours: '12:00 pm to 11:00 pm', address: '', phone: '', email: '', about: '', tagline: '', cuisine: '',
                ...rest, slug, ownerEmail, tables, categories: ['Starters', 'Mains', 'Desserts', 'Drinks'],
                plan: { paidUntil: null }, suspended: false,
              }
              edit((all) => ({ ...all, shops: [...all.shops, shop] }))
              return { slug }
            },
            payShop: (slug) =>
              edit((all) => ({
                ...all,
                shops: all.shops.map((s) =>
                  s.slug === slug ? { ...s, plan: { paidUntil: Math.max(Date.now(), s.plan?.paidUntil || 0) + PERIOD_DAYS * DAY } } : s,
                ),
              })),
            suspendShop: (slug, suspended) =>
              edit((all) => ({ ...all, shops: all.shops.map((s) => (s.slug === slug ? { ...s, suspended } : s)) })),
            reset: () => set(initial()),
          }
        },
        {
          name: STORAGE_KEY,
          partialize: (s) => ({ all: s.all, slug: s.slug, cart: s.cart }),
          merge: (saved, current) => {
            const all = saved?.all || current.all
            const slug = saved?.slug ?? null
            return { ...current, ...saved, all, slug, ...view(all, slug) }
          },
        },
      ),
    )

// Keep other open tabs (for example a kitchen screen) in step.
if (DEMO_MODE && typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) useRestaurant.persist.rehydrate()
  })
}

export const TABLE_STATES = {
  free: { label: 'Free', color: '#8A7F70' },
  waiting: { label: 'Order sent', color: '#D4AF6A' },
  cooking: { label: 'Cooking', color: '#DE805A' },
  ready: { label: 'Food ready', color: '#80C08E' },
}

export function floorFrom(orders, tables = []) {
  return tables.map((t) => {
    const open = orders.filter((o) => o.tableId === t.id && ACTIVE.includes(o.status))
    let state = 'free'
    if (open.some((o) => o.status === 'ready')) state = 'ready'
    else if (open.some((o) => o.status === 'preparing')) state = 'cooking'
    else if (open.length) state = 'waiting'
    return { ...t, state, orders: open }
  })
}

export const cartLines = (cart, menu) =>
  Object.entries(cart.items).flatMap(([id, qty]) => {
    const item = menu.find((m) => m.id === id)
    return item ? [{ ...item, qty }] : []
  })

export const orderPlace = (o) => (o.tableId ? `Table ${o.tableId}` : 'Takeaway')
