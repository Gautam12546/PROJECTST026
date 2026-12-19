import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { HelpCircle, ShoppingBag, ClipboardList, UtensilsCrossed } from 'lucide-react'
import { Logo } from '@components/ui/kit'
import Skeleton from '@components/ui/Skeleton'
import { useRestaurant } from '@features/store'
import { getGuestDiningContext } from '@features/guestDining'
import GuestBottomNav from './GuestBottomNav'

export default function GuestExperienceShell({ children }) {
  const params = useParams()
  const { pathname } = useLocation()
  const route = pathname.match(/^\/r\/([^/]+)\/table\/(\d+)$/)
  const isQrRoute = Boolean(route)
  const saved = getGuestDiningContext()
  const slug = (params.slug || route?.[1] || saved?.slug || '').toLowerCase()
  const tableId = Number(params.tableId || route?.[2] || saved?.tableId || 0)
  const restaurant = useRestaurant((s) => s.restaurant)
  const select = useRestaurant((s) => s.select)
  const cart = useRestaurant((s) => s.cart)
  const count = Object.values(cart.items).reduce((sum, qty) => sum + qty, 0)
  const menuPath = slug && tableId ? `/r/${slug}/table/${tableId}` : '/restaurants'

  useEffect(() => {
    if (!isQrRoute && slug && restaurant.slug !== slug) select(slug)
  }, [isQrRoute, slug, restaurant.slug, select])

  if (!slug || !tableId || restaurant.slug !== slug) return <Skeleton className="py-32" />

  return (
    <div className="min-h-screen flex flex-col bg-restro-bg">
      <header className="sticky top-0 z-40 border-b border-restro-border bg-restro-bg/90 backdrop-blur-xl print:hidden">
        <div className="max-w-6xl mx-auto min-h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <Logo name={restaurant.name} imageUrl={restaurant.logo} to={menuPath} />
          <nav aria-label="Guest navigation" className="hidden md:flex items-center gap-5">
            {[
              [`/r/${slug}/table/${tableId}`, 'Menu', UtensilsCrossed],
              ['/customer/cart', 'Cart', ShoppingBag],
              ['/customer/orders', 'My Orders', ClipboardList],
              ['/customer/help', 'Help', HelpCircle],
            ].map(([to, label, Icon]) => (
              <NavLink key={label} to={to} end={label === 'Menu'} className={({ isActive }) => `inline-flex items-center gap-1.5 text-sm ${isActive ? 'text-restro-gold' : 'text-restro-text-secondary hover:text-restro-text-primary'}`}>
                <Icon className="w-4 h-4" aria-hidden="true" />{label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-restro-gold/40 bg-restro-gold/10 px-3 py-1 text-sm font-medium text-restro-gold">
              Table {tableId}
            </span>
            <Link to="/customer/cart" className="relative grid place-items-center w-10 h-10 rounded-xl hover:bg-restro-bg-elevated" aria-label={`Cart, ${count} items`}>
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              {count > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-restro-gold text-restro-on-brand text-xs font-semibold grid place-items-center">{count}</span>}
            </Link>
          </div>
        </div>
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-28 sm:pb-32 print:pb-0">
        {children || <Outlet />}
      </main>
      <GuestBottomNav slug={slug} tableId={tableId} />
    </div>
  )
}
