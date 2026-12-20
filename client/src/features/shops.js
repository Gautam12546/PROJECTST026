import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import api from '@services/api'
import { DEMO_MODE } from '@services/config'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant } from './store'
import { planStatus } from '@utils/plan'
import { getGuestDiningContext } from './guestDining'

/** Where "order food" should lead: the restaurant on screen, or the directory when none is chosen. */
export const useMenuPath = () =>
  useRestaurant((s) => {
    if (!s.restaurant.slug) return '/restaurants'
    const guestDining = getGuestDiningContext()
    return guestDining?.slug === s.restaurant.slug
      ? `/r/${guestDining.slug}/table/${guestDining.tableId}`
      : `/r/${s.restaurant.slug}/menu`
  })

const DEMO_PLAN = { priceInr: null, periodDays: null, mode: 'mock' }

/** Price and period of the owner plan, as configured on the server. */
export function usePlan() {
  const [plan, setPlan] = useState(DEMO_PLAN)
  const [loading, setLoading] = useState(!DEMO_MODE)
  const [error, setError] = useState('')
  useEffect(() => {
    if (DEMO_MODE) return
    let alive = true
    api.get('/plan')
      .then((r) => {
        if (alive) setPlan(r.data)
      })
      .catch((e) => {
        if (alive) setError(e.message)
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])
  return { ...plan, loading, error }
}

/** Restaurants listed on the public directory. */
export function useDirectory(query = '') {
  const demoShops = useRestaurant((s) => s.shops)
  const [live, setLive] = useState({ list: [], loaded: false, error: '' })
  useEffect(() => {
    if (DEMO_MODE) return
    let alive = true
    const timer = setTimeout(() => {
      api
        .get('/restaurants', { params: query ? { q: query } : {} })
        .then((r) => alive && setLive({ list: r.data, loaded: true, error: '' }))
        .catch((e) => alive && setLive({ list: [], loaded: true, error: e.message }))
    }, query ? 250 : 0)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])
  return useMemo(() => {
    if (!DEMO_MODE) return live
    const q = query.trim().toLowerCase()
    const list = demoShops
      .filter((s) => planStatus(s) === 'active')
      .filter((s) => !q || [s.name, s.cuisine, s.address, s.tagline].join(' ').toLowerCase().includes(q))
      .map(({ slug, name, tagline, cuisine, address }) => ({ slug, name, tagline, cuisine, address }))
    return { list, loaded: true, error: '' }
  }, [demoShops, live, query])
}

/** The restaurants the signed-in owner runs (everything, for the platform admin). */
export function useMyShops() {
  const { user } = useAuth()
  const all = useRestaurant((s) => s.shops)
  return useMemo(() => {
    if (!user) return []
    if (!DEMO_MODE) return all
    return user.role === 'admin' ? all : all.filter((s) => s.ownerEmail === user.email)
  }, [all, user])
}

let razorpayScript
const loadRazorpay = () =>
  (razorpayScript ||= new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve()
    const el = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', async: true })
    el.onload = resolve
    el.onerror = () => {
      razorpayScript = null
      reject(new Error('Could not load the payment window. Check your connection.'))
    }
    document.head.append(el)
  }))

/**
 * Open Razorpay Checkout and resolve { paymentId, signature }, or null when the person closes
 * the window or the payment fails. The caller verifies the result on the server.
 */
export async function openCheckout({ keyId, orderId, amount, currency, name = 'Restro', description, prefill }) {
  await loadRazorpay()
  return new Promise((resolve) => {
    const checkout = new window.Razorpay({
      key: keyId,
      order_id: orderId,
      amount,
      currency,
      name,
      description,
      prefill,
      theme: { color: '#C9A15A' },
      modal: { ondismiss: () => resolve(null) },
      handler: (res) => resolve({ paymentId: res.razorpay_payment_id, signature: res.razorpay_signature }),
    })
    checkout.on('payment.failed', (e) => {
      toast.error(e.error?.description || 'Payment failed. Try again.')
      resolve({ failed: true })
    })
    checkout.open()
  })
}

/**
 * Pay the owner plan for one restaurant. Resolves true when the plan is active.
 * Live mode uses Razorpay Checkout (or the server's labelled test mode); demo mode just marks it paid.
 */
export async function payForPlan(slug, { name, email } = {}) {
  const store = useRestaurant.getState()
  if (DEMO_MODE) {
    store.payShop(slug)
    toast.success('Plan active (demo)')
    return true
  }
  try {
    const { data: order } = await api.post(`/restaurants/${slug}/subscription`, {})
    const verify = async (extra = {}) => {
      await api.post(`/restaurants/${slug}/subscription/verify`, { orderId: order.orderId, ...extra })
      await useRestaurant.getState().refresh()
      toast.success('Payment received. Your restaurant is live.')
      return true
    }
    if (order.mode === 'mock') return await verify()
    const paid = await openCheckout({ ...order, description: 'Restaurant plan', prefill: { name, email } })
    if (!paid) {
      await api.post(`/restaurants/${slug}/subscription/failed`, { orderId: order.orderId, status: 'cancelled' })
      toast('Payment cancelled. You can try again when you are ready.')
      return false
    }
    if (paid.failed) {
      await api.post(`/restaurants/${slug}/subscription/failed`, { orderId: order.orderId, status: 'failed' })
      return false
    }
    return await verify(paid)
  } catch (e) {
    toast.error(e.message)
    return false
  }
}

/**
 * Pay for a guest order. The money goes to the restaurant that took the order: the server opens the
 * payment with that restaurant's own Razorpay keys. Resolves true once the payment is confirmed.
 */
export async function payForOrder(order, { name, email } = {}, trackingToken) {
  const store = useRestaurant.getState()
  if (DEMO_MODE) {
    store.payOrder(order.id)
    toast.success('Payment received (demo)')
    return true
  }
  try {
    const base = `/restaurants/${order.restaurantSlug}/orders/${order.id}`
    const config = trackingToken ? { headers: { 'X-Order-Tracking-Token': trackingToken } } : {}
    const { data: checkout } = await api.post(`${base}/pay`, {}, config)
    if (checkout.paid) {
      await store.refresh()
      toast.success('Payment confirmed. Your order is with the kitchen.')
      return true
    }
    window.dispatchEvent(new Event('restro:payment-open'))
    let paid
    try {
      paid = await openCheckout({
        ...checkout,
        name: order.restaurantName || 'Restaurant',
        description: `Order at ${order.restaurantName || 'the restaurant'}`,
        prefill: { name, email },
      })
    } finally {
      window.dispatchEvent(new Event('restro:payment-close'))
    }
    if (!paid) {
      toast('Payment not completed. Your cart is saved; retry when you are ready.')
      return false
    }
    if (paid.failed) return false
    await api.post(`${base}/pay/verify`, paid, config)
    await store.refresh()
    toast.success('Payment received. Your order is with the kitchen.')
    return true
  } catch (e) {
    toast.error(e.message)
    return false
  }
}
