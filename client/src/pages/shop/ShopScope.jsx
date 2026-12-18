import { Outlet, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { EmptyState } from '@components/ui/kit'
import Skeleton from '@components/ui/Skeleton'
import { useRestaurant } from '@features/store'

/** Loads the restaurant named in the address (/r/:slug/...) and shows its pages. */
export default function ShopScope() {
  const { slug } = useParams()
  const select = useRestaurant((s) => s.select)
  const current = useRestaurant((s) => s.restaurant.slug)
  const notFound = useRestaurant((s) => s.notFound)
  const storeSlug = useRestaurant((s) => s.slug)
  useEffect(() => {
    select(slug.toLowerCase())
  }, [slug, select])
  if (storeSlug === slug.toLowerCase() && notFound)
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <EmptyState title="Restaurant not found" text="Check the link or the QR code, or browse the restaurants that are open." to="/restaurants" action="Browse restaurants" />
      </div>
    )
  if (current !== slug.toLowerCase()) return <Skeleton className="py-32" />
  return <Outlet />
}
