import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import api from '@services/api'
import { DEMO_MODE } from '@services/config'
import { EmptyState } from '@components/ui/kit'
import Skeleton from '@components/ui/Skeleton'
import MenuView from '@features/menu/MenuView'
import { saveGuestDiningContext } from '@features/guestDining'
import { useRestaurant } from '@features/store'
import { useSEO } from '@utils/seo'

const tokenStorageKey = (slug, number) => `restro:qr-proof:${slug}:${number}`

function readStoredToken(slug, number) {
  try {
    return sessionStorage.getItem(tokenStorageKey(slug, number)) || ''
  } catch {
    return ''
  }
}

function storeToken(slug, number, token) {
  try {
    sessionStorage.setItem(tokenStorageKey(slug, number), token)
  } catch {
    // The QR still works for this page view when session storage is unavailable.
  }
}

// Accepts current /menu/<slug>/<number>?token=... and previously printed /t/<token> links.
export default function TableToken() {
  const { token: legacyToken, slug: routeSlug, tableNumber: routeNumber } = useParams()
  const location = useLocation()
  const urlToken = new URLSearchParams(location.search).get('token') || ''
  const tableNumber = Number(routeNumber)
  const token = legacyToken || urlToken || readStoredToken(routeSlug, routeNumber)
  const select = useRestaurant((s) => s.select)
  const setTable = useRestaurant((s) => s.setTable)
  const currentSlug = useRestaurant((s) => s.restaurant.slug)
  const restaurantName = useRestaurant((s) => s.restaurant.name)
  const notFound = useRestaurant((s) => s.notFound)
  const [resolved, setResolved] = useState({ status: 'loading', slug: null, tableNumber: null })

  useEffect(() => {
    let alive = true
    setResolved({ status: 'loading', slug: null, tableNumber: null })
    if (urlToken) {
      storeToken(routeSlug, routeNumber, urlToken)
      window.history.replaceState(window.history.state, '', location.pathname)
    }
    if (!token) {
      setResolved({ status: 'error', slug: null, tableNumber: null })
      return undefined
    }
    if (DEMO_MODE) {
      const hit = useRestaurant.getState().resolveToken?.(token)
      const matchesRoute = !routeSlug || (hit?.slug === routeSlug && hit?.tableNumber === tableNumber)
      setResolved(hit && matchesRoute ? { status: 'ok', slug: hit.slug, tableNumber: hit.tableNumber } : { status: 'error', slug: null, tableNumber: null })
      return undefined
    }
    const resolve = routeSlug
      ? api.post('/tables/resolve', { slug: routeSlug, tableNumber, token })
      : api.post('/tables/resolve-token', { token })
    resolve
      .then((r) => {
        if (alive) {
          if (!routeSlug) {
            storeToken(r.data.slug, r.data.tableNumber, token)
            window.history.replaceState(window.history.state, '', `/menu/${r.data.slug}/${r.data.tableNumber}`)
          }
          setResolved({ status: 'ok', slug: r.data.slug, tableNumber: r.data.tableNumber })
        }
      })
      .catch((e) => {
        if (alive) {
          const message = e.response?.data?.message || ''
          setResolved({
            status: /restaurant currently unavailable/i.test(message)
              ? 'unavailable'
              : /table is currently unavailable/i.test(message)
                ? 'table-unavailable'
                : 'error',
            slug: null,
            tableNumber: null,
          })
        }
      })
    return () => {
      alive = false
    }
  }, [legacyToken, location.pathname, routeNumber, routeSlug, tableNumber, token, urlToken])

  useEffect(() => {
    if (resolved.status === 'ok' && resolved.slug) select(resolved.slug)
  }, [resolved.status, resolved.slug, select])

  useEffect(() => {
    if (resolved.status === 'ok' && currentSlug === resolved.slug && resolved.tableNumber) {
      setTable(resolved.tableNumber, token)
      saveGuestDiningContext(resolved.slug, resolved.tableNumber)
    }
  }, [resolved.status, resolved.slug, resolved.tableNumber, currentSlug, token, setTable])

  useSEO({ title: restaurantName ? `Table ${resolved.tableNumber} | ${restaurantName}` : 'Table menu | Restro' })

  if (resolved.status === 'loading') return <Skeleton className="py-32" />
  if (resolved.status === 'error' || resolved.status === 'unavailable' || resolved.status === 'table-unavailable' || (currentSlug === resolved.slug && notFound)) {
    const tableUnavailable = resolved.status === 'table-unavailable'
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <EmptyState
          title={tableUnavailable ? 'This table is unavailable' : resolved.status === 'unavailable' ? 'Restaurant currently unavailable' : 'This table code is not valid'}
          text={tableUnavailable ? 'This table is temporarily disabled. Please ask the restaurant team for help.' : resolved.status === 'unavailable' ? 'This restaurant is not accepting orders right now. Please check back later.' : 'Ask a member of staff for a new QR code, or browse open restaurants.'}
          to="/restaurants"
          action="Browse restaurants"
        />
      </div>
    )
  }
  if (currentSlug !== resolved.slug) return <Skeleton className="py-32" />
  return <MenuView tableId={resolved.tableNumber} tableToken={token} />
}
