import { create } from 'zustand'
import toast from 'react-hot-toast'
import api from '@services/api'
import { saveGuestTrackingToken } from './guestOrders'

const CONTEXT_KEY = 'restro:context'
const freshCart = (slug = null) => ({ slug, type: 'dine-in', tableId: null, tableToken: null, items: {} })
const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(CONTEXT_KEY) || '{}')
  } catch {
    return {}
  }
}
const remember = (slug, cart) => {
  try {
    localStorage.setItem(CONTEXT_KEY, JSON.stringify({ slug, cart }))
  } catch {
    // Private mode: the cart simply will not survive a reload.
  }
}
// Everything that belongs to one restaurant. Reset whenever the restaurant changes.
const emptyShop = () => ({ restaurant: {}, menu: [], staff: [], tables: [], managerTables: [], categories: [], shopOrders: [], serviceRequests: [], notifications: [], notifyProvider: 'mock', dashboard: null, shopLoaded: false, notFound: false })
const emptyAccount = () => ({ orders: [], shops: [], restaurants: [], accounts: [], tickets: [] })

let generation = 0,
  request = 0
export const useLive = create((set, get) => {
  async function refresh() {
    const version = ++request
    const slug = get().slug
    try {
      const [overview, shop] = await Promise.all([
        api.get('/me/overview').then((r) => r.data),
        slug
          ? api
              .get(`/restaurants/${slug}/state`)
              .then((r) => r.data)
              .catch((e) => (e.response?.status === 404 ? null : Promise.reject(e)))
          : null,
      ])
      if (version !== request || slug !== get().slug) return
      if ((overview.viewer || 'visitor') !== get().identity) {
        // The signed-in account changed (for example in another tab): start clean.
        window.location.reload()
        return
      }
      set({
        ...emptyAccount(),
        ...overview,
        ...(slug
          ? shop
            ? {
                ...emptyShop(),
                restaurant: shop.restaurant,
                menu: shop.menu,
                staff: shop.staff,
                tables: shop.tables,
                managerTables: get().managerTables,
                categories: shop.categories,
                shopOrders: shop.orders,
                serviceRequests: shop.serviceRequests || [],
                shopLoaded: true,
              }
            : { ...emptyShop(), notFound: true }
          : emptyShop()),
        ready: true,
        error: '',
      })
    } catch (e) {
      if (version === request) set({ error: e.message })
    }
  }
  async function mutate(method, url, data, { scoped = true } = {}) {
    const current = generation
    const slug = get().slug
    try {
      const result = await api.request({ method, url: scoped ? `/restaurants/${slug}${url}` : url, data })
      if (current !== generation) return false
      await refresh()
      return result.data || true
    } catch (e) {
      toast.error(e.message)
      return false
    }
  }
  const saved = remembered()
  return {
    ...emptyShop(),
    ...emptyAccount(),
    slug: saved.slug || null,
    cart: saved.cart?.slug === saved.slug ? { ...freshCart(saved.slug), ...saved.cart } : freshCart(saved.slug || null),
    identity: null,
    ready: false,
    error: '',
    sseConnected: false,
    serviceAlertSeq: 0,
    refresh,
    setSseConnected: (sseConnected) => set({ sseConnected }),
    bumpServiceAlert: () => set((s) => ({ serviceAlertSeq: s.serviceAlertSeq + 1 })),
    clear() {
      generation++
      request++
      set({ ...emptyShop(), ...emptyAccount(), cart: freshCart(get().slug), identity: null, ready: false })
    },
    start(identity) {
      generation++
      request++
      set({ ...emptyShop(), ...emptyAccount(), identity, ready: false })
      return refresh()
    },
    /** Choose which restaurant the screens are showing. Safe to call on every render of a restaurant page. */
    select(slug) {
      if (!slug || (get().slug === slug && (get().shopLoaded || get().notFound))) return
      const cart = get().cart.slug && get().cart.slug !== slug ? freshCart(slug) : { ...get().cart, slug }
      generation++
      set({ ...emptyShop(), slug, cart })
      remember(slug, cart)
      return refresh()
    },
    addToCart(id, delta = 1) {
      const cart = get().cart
      const items = { ...cart.items }
      items[id] = Math.min(20, (items[id] || 0) + delta)
      if (items[id] <= 0) delete items[id]
      const next = { ...cart, slug: get().slug, items }
      set({ cart: next })
      remember(get().slug, next)
    },
    setTable(tableId, tableToken = null) {
      const next = { ...get().cart, slug: get().slug, tableId, tableToken, type: 'dine-in' }
      set({ cart: next })
      remember(get().slug, next)
    },
    setOrderType(type) {
      const cart = get().cart
      const next = { ...cart, slug: get().slug, type }
      set({ cart: next })
      remember(get().slug, next)
    },
    clearCart() {
      const next = freshCart(get().slug)
      set({ cart: next })
      remember(get().slug, next)
    },
    async placeOrder({ type = 'dine-in', tableId, tableToken = null, note, payment, customerName, customerPhone }) {
      const items = Object.entries(get().cart.items)
        .filter(([id]) => get().menu.some((m) => m.id === id && m.available))
        .map(([id, qty]) => ({ id, qty }))
      const activeToken = tableToken || (get().cart.tableId === tableId ? get().cart.tableToken : null)
      const tablePayload = type === 'dine-in' ? (activeToken ? { tableToken: activeToken } : { tableId }) : {}
      const body = {
        type,
        note,
        payment,
        items,
        ...tablePayload,
        ...(customerName ? { customerName } : {}),
        ...(customerPhone ? { customerPhone } : {}),
      }
      const order = await mutate('post', '/orders', body)
      if (order) {
        if (order.trackingToken && !saveGuestTrackingToken(order.id, order.trackingToken))
          toast.error('Order placed, but browser storage is unavailable. Keep this page open to track it.')
        if (body.payment !== 'online') get().clearCart()
      }
      return order
    },
    setStatus: (id, status) => mutate('patch', '/orders/' + id, { status }),
    markOrderPaid: (id) => mutate('patch', `/orders/${id}/payment`, {}),
    async updateGuestOrderStatus(slug, id, status, trackingToken) {
      try {
        await api.patch(
          `/restaurants/${slug}/orders/${id}`,
          { status },
          { headers: { 'X-Order-Tracking-Token': trackingToken } },
        )
        await refresh()
        return true
      } catch (e) {
        toast.error(e.message)
        return false
      }
    },
    rateOrder(id, rating, review) {
      // A guest can rate an order at a restaurant other than the one on screen.
      const slug = get().orders.find((o) => o.id === id)?.restaurantSlug || get().slug
      return mutate('patch', `/restaurants/${slug}/orders/${id}`, review ? { rating, review } : { rating }, { scoped: false })
    },
    addItem: (dish) => mutate('post', '/menu', dish),
    updateItem: (id, body) => mutate('patch', '/menu/' + id, body),
    removeItem: (id) => mutate('delete', '/menu/' + id),
    updateRestaurant: (body) => mutate('put', '', body),
    // The restaurant's own Razorpay account: guest payments settle there.
    savePayments: (body) => mutate('put', '/payments', body),
    removePayments: () => mutate('delete', '/payments'),
    savePaymentOptions: (body) => mutate('put', '/payments/options', body),
    setTables: (tables) => mutate('put', '/tables', { tables }),
    async fetchTables() {
      const slug = get().slug
      if (!slug) return []
      try {
        const res = await api.get(`/restaurants/${slug}/tables`)
        if (get().slug === slug) set({ managerTables: res.data })
        return res.data
      } catch (e) {
        toast.error(e.message)
        return []
      }
    },
    async addTable(body) {
      const created = await mutate('post', '/tables', body)
      if (created) await get().fetchTables()
      return created
    },
    async addTablesBulk(body) {
      const result = await mutate('post', '/tables/bulk', body)
      if (result) await get().fetchTables()
      return result
    },
    async updateTable(id, body) {
      const updated = await mutate('patch', '/tables/' + id, body)
      if (updated) await get().fetchTables()
      return updated
    },
    async regenerateTableToken(id) {
      const updated = await mutate('post', '/tables/' + id + '/regenerate-token', {})
      if (updated) await get().fetchTables()
      return updated
    },
    async removeTable(id) {
      const ok = await mutate('delete', '/tables/' + id)
      if (ok) await get().fetchTables()
      return ok
    },
    addStaff: (body) => mutate('post', '/staff', body),
    removeStaff: (id) => mutate('delete', '/staff/' + id),
    async requestService(tableToken, type) {
      const slug = get().slug
      if (!slug) return { ok: false, message: 'Restaurant not selected.' }
      try {
        const res = await api.post(`/restaurants/${slug}/table-service`, { tableToken, type })
        return { ok: true, data: res.data }
      } catch (e) {
        const data = e.response?.data || {}
        return {
          ok: false,
          status: e.response?.status,
          retryAfterSeconds: data.retryAfterSeconds,
          cooldownUntil: data.cooldownUntil,
          message: data.message || e.message,
        }
      }
    },
    resolveService: (id) => mutate('patch', '/table-service/' + id, { status: 'done' }),
    async fetchDashboard(days = 7) {
      const slug = get().slug
      if (!slug) return null
      try {
        const res = await api.get(`/restaurants/${slug}/dashboard`, { params: { days } })
        if (get().slug === slug) set({ dashboard: res.data })
        return res.data
      } catch (e) {
        toast.error(e.message)
        return null
      }
    },
    async fetchNotifications() {
      const slug = get().slug
      if (!slug) return []
      try {
        const res = await api.get(`/restaurants/${slug}/notifications`)
        if (get().slug === slug) {
          set({ notifications: res.data.notifications || [], notifyProvider: res.data.provider || 'mock' })
        }
        return res.data.notifications || []
      } catch (e) {
        toast.error(e.message)
        return []
      }
    },
    async sendTestAlert() {
      const slug = get().slug
      if (!slug) return false
      try {
        await api.post(`/restaurants/${slug}/notifications/test`, {})
        await get().fetchNotifications()
        return true
      } catch (e) {
        toast.error(e.message)
        return false
      }
    },
    // Platform
    async createShop(body) {
      const result = await mutate('post', '/restaurants', body, { scoped: false })
      return result && result !== true ? result : false
    },
    suspendShop: (slug, suspended) => mutate('patch', `/admin/restaurants/${slug}`, { suspended }, { scoped: false }),
  }
})
