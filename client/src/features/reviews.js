import { useEffect, useMemo, useState } from 'react'
import api from '@services/api'
import { DEMO_MODE } from '@services/config'
import { useRestaurant } from './store'

const publicName = (name = '') => {
  const [first, ...rest] = String(name).trim().split(/\s+/)
  return rest.length ? `${first} ${rest.at(-1)[0].toUpperCase()}.` : first || 'Guest'
}

/** Real guest reviews. Live mode reads the API; demo mode reads the sample orders. */
export function useReviews() {
  const allOrders = useRestaurant((s) => s.orders)
  const slug = useRestaurant((s) => s.restaurant.slug)
  const orders = useMemo(() => allOrders.filter((o) => o.restaurantSlug === slug), [allOrders, slug])
  const [live, setLive] = useState({ count: 0, average: null, reviews: [], loaded: false })
  useEffect(() => {
    if (DEMO_MODE || !slug) return
    let alive = true
    setLive({ count: 0, average: null, reviews: [], loaded: false })
    api
      .get(`/restaurants/${slug}/reviews`)
      .then((r) => alive && setLive({ ...r.data, loaded: true }))
      .catch(() => alive && setLive((l) => ({ ...l, loaded: true })))
    return () => {
      alive = false
    }
  }, [slug])
  return useMemo(() => {
    if (!DEMO_MODE) return live
    const rated = orders.filter((o) => o.rating)
    const reviews = rated
      .filter((o) => o.review)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => ({ rating: o.rating, review: o.review, name: publicName(o.customerName), createdAt: o.createdAt }))
    return {
      loaded: true,
      count: rated.length,
      average: rated.length ? Math.round((rated.reduce((s, o) => s + o.rating, 0) / rated.length) * 10) / 10 : null,
      reviews,
    }
  }, [orders, live])
}
