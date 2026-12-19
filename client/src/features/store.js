import { DEMO_MODE } from '@services/config'
import { useLive } from './live'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { demoSeed } from './demoData'
import { planStatus, DAY } from '@utils/plan'

const STORAGE_KEY = 'restro_demo_v3'
export const NEXT_STATUS = { placed: 'preparing', preparing: 'ready', ready: 'served' }
export const ACTIVE = ['placed', 'preparing', 'ready']
export const freshCart = (slug = null) => ({ slug, type: 'dine-in', tableId: null, items: {} })
const PERIOD_DAYS = 30

/** What the screens see for one restaurant. Mirrors the shape the live store builds from the API. */
function view(all, slug) {
  const shop = all.shops.find((s) => s.slug === slug)
  const base = { orders: all.orders, shops: all.shops, restaurants: all.shops, shopLoaded: Boolean(shop), notFound: Boolean(slug) && !shop }
  if (!shop) return { ...base, restaurant: {}, menu: [], tables: [], categories: [], staff: [], shopOrders: [], serviceRequests: [] }
  const { tables, categories, ownerEmail: _o, plan, payments, wifiPassword, ...rest } = shop
  const status = planStatus(shop)
  return {
    ...base,
    restaurant: {
      ...rest,
      hasWifi: Boolean(shop.wifiName),
      hasWifiPassword: Boolean(wifiPassword),
      onlinePayments: Boolean(payments),
      payments: payments || null,
      acceptingOrders: status === 'active',
      plan: { status, paidUntil: plan?.paidUntil || null, sample: Boolean(shop.sample) },
    },
    menu: all.menu.filter((m) => m.restaurantSlug === slug),
    tables,
    categories,
    staff: all.staff.filter((p) => p.restaurantSlug === slug),
    // Orders waiting for an online payment are not the kitchen's yet.
    shopOrders: all.orders.filter((o) => o.restaurantSlug === slug && o.status !== 'pending_payment'),
    serviceRequests: (all.serviceRequests || []).filter((r) => r.restaurantSlug === slug && r.status === 'open'),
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
            setTable: (tableId) => set((s) => ({ cart: { ...s.cart, slug: s.slug, tableId, type: 'dine-in' } })),
            setOrderType: (type) =>
              set((s) => ({ cart: { ...s.cart, slug: s.slug, type, tableId: type === 'takeaway' ? null : s.cart.tableId } })),

            placeOrder: ({ type = 'dine-in', tableId, note = '', payment, customerId, customerName }) => {
              const { cart, menu, restaurant } = get()
              if (!restaurant.acceptingOrders) return null
              const items = Object.entries(cart.items).flatMap(([id, qty]) => {
                const m = menu.find((x) => x.id === id)
                return m && m.available ? [{ id, name: m.name, price: m.price, qty }] : []
              })
              if (!items.length) return null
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
                items,
                total: items.reduce((sum, i) => sum + i.price * i.qty, 0),
                status: payment === 'online' ? 'pending_payment' : 'placed',
                ...(payment === 'online' ? { paymentStatus: 'unpaid' } : {}),
                createdAt: Date.now(),
              }
              edit((all) => ({ ...all, orders: [order, ...all.orders] }))
              set({ cart: freshCart(restaurant.slug) })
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
            setStatus: (id, status) => edit((all) => ({ ...all, orders: all.orders.map((o) => (o.id === id ? { ...o, status } : o)) })),
            rateOrder: (id, rating, review = '') =>
              edit((all) => ({
                ...all,
                orders: all.orders.map((o) => (o.id === id ? { ...o, rating, ...(review ? { review } : {}) } : o)),
              })),

            updateItem: (id, patch) => edit((all) => ({ ...all, menu: all.menu.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
            addItem: (item) =>
              edit((all) => ({
                ...all,
                menu: [...all.menu, { ...item, id: `m-${Date.now().toString(36)}`, restaurantSlug: get().slug, available: true }],
              })),
            removeItem: (id) => edit((all) => ({ ...all, menu: all.menu.filter((m) => m.id !== id) })),

            updateRestaurant: (patch) => {
              const { clearWifiPassword, wifiPassword, ...rest } = patch || {}
              const next = { ...rest }
              if (rest.wifiName === '') next.wifiPassword = ''
              if (clearWifiPassword) next.wifiPassword = ''
              else if (wifiPassword) next.wifiPassword = wifiPassword
              editShop(next)
            },
            setTables: (tables) => editShop({ tables }),
            addStaff: (person) =>
              edit((all) => ({ ...all, staff: [...all.staff, { ...person, id: `s-${Date.now()}`, restaurantSlug: get().slug }] })),
            removeStaff: (id) => edit((all) => ({ ...all, staff: all.staff.filter((p) => p.id !== id) })),
            requestService: async (tableId, type) => {
              const slug = get().slug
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
