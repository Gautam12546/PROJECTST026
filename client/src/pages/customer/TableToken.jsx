import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import api from '@services/api'
import { DEMO_MODE } from '@services/config'
import { EmptyState } from '@components/ui/kit'
import Skeleton from '@components/ui/Skeleton'
import MenuView from '@features/menu/MenuView'
import { saveGuestDiningContext } from '@features/guestDining'
import { useRestaurant } from '@features/store'
import { useSEO } from '@utils/seo'

// Opened by scanning a table's QR code: /t/<token>
export default function TableToken() {
  const { token } = useParams()
  const select = useRestaurant((s) => s.select)
  const setTable = useRestaurant((s) => s.setTable)
  const currentSlug = useRestaurant((s) => s.restaurant.slug)
  const restaurantName = useRestaurant((s) => s.restaurant.name)
  const notFound = useRestaurant((s) => s.notFound)
  const [resolved, setResolved] = useState({ status: 'loading', slug: null, tableNumber: null })

  useEffect(() => {
    let alive = true
    setResolved({ status: 'loading', slug: null, tableNumber: null })
    if (DEMO_MODE) {
      const hit = useRestaurant.getState().resolveToken?.(token)
      setResolved(hit ? { status: 'ok', slug: hit.slug, tableNumber: hit.tableNumber } : { status: 'error', slug: null, tableNumber: null })
      return undefined
    }
    api
      .get(`/t/${encodeURIComponent(token || '')}`)
      .then((r) => {
        if (alive) setResolved({ status: 'ok', slug: r.data.slug, tableNumber: r.data.tableNumber })
      })
      .catch((e) => {
        if (alive)
          setResolved({
            status: e.response?.data?.message === 'Restaurant currently unavailable.' ? 'unavailable' : 'error',
            slug: null,
            tableNumber: null,
          })
      })
    return () => {
      alive = false
    }
  }, [token])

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
  if (resolved.status === 'error' || resolved.status === 'unavailable' || (currentSlug === resolved.slug && notFound)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <EmptyState
          title={resolved.status === 'unavailable' ? 'Restaurant currently unavailable' : 'This table code is not valid'}
          text={resolved.status === 'unavailable' ? 'This restaurant is not accepting orders right now. Please check back later.' : 'Ask a member of staff for a new QR code, or browse open restaurants.'}
          to="/restaurants"
          action="Browse restaurants"
        />
      </div>
    )
  }
  if (currentSlug !== resolved.slug) return <Skeleton className="py-32" />
  return <MenuView tableId={resolved.tableNumber} tableToken={token} />
}
