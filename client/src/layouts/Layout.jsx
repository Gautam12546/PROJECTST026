import { Outlet, Navigate, Link, useLocation, useNavigate } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { AlertTriangle, LogOut } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import Sidebar from '@components/layout/Sidebar'
import Skeleton from '@components/ui/Skeleton'
import { useRestaurant } from '@features/store'
import { useMyShops } from '@features/shops'
import { STATUS_LABEL } from '@utils/plan'
import { homeFor, staffCanAccessPath } from '@utils/roles'
import GuestExperienceShell from '@components/layout/GuestExperienceShell'
import { getGuestDiningContext } from '@features/guestDining'
import { Logo } from '@components/ui/kit'
import ThemeToggle from '@components/ui/ThemeToggle'

const ALLOWED = { customer: ['customer', 'owner', 'admin'], owner: ['owner', 'admin', 'staff'], admin: ['admin'] }

function PlanBanner() {
  const { pathname } = useLocation()
  const r = useRestaurant((s) => s.restaurant)
  const status = r.plan?.status
  if (!status || status === 'active' || pathname === '/owner/billing') return null
  const text = {
    unpaid: `${r.name} is not published yet. Guests cannot see it until you activate the plan.`,
    expired: `The plan for ${r.name} has ended, so guests cannot order. Renew to go live again.`,
    suspended: `${r.name} was suspended by the platform. Contact support to have it restored.`,
  }[status]
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-restro-gold/40 bg-restro-gold/10 px-5 py-3.5">
      <p className="flex items-center gap-2.5 text-sm"><AlertTriangle size={18} className="text-restro-gold shrink-0" aria-hidden="true" /><span><strong>{STATUS_LABEL[status]}.</strong> {text}</span></p>
      {status !== 'suspended' && <Link to="/owner/billing" className="btn-primary btn-sm">{status === 'unpaid' ? 'Activate plan' : 'Renew plan'}</Link>}
    </div>
  )
}

function LimitedShell({ shops, slug, select, logout, children }) {
  const navigate = useNavigate()
  const current = shops.find((shop) => shop.slug === slug)
  const signOut = async () => {
    navigate('/')
    await logout()
  }
  return (
    <div className="min-h-screen">
      <header className="flex min-h-16 items-center justify-between gap-4 border-b border-restro-border bg-restro-bg-elevated px-4 sm:px-7">
        <Logo />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          {shops.length > 1 && (
            <label className="sr-only" htmlFor="limited-shop-switch">Select restaurant</label>
          )}
          {shops.length > 1 && (
            <select
              id="limited-shop-switch"
              className="input !w-auto !py-2 text-sm"
              value={current?.slug || ''}
              onChange={(event) => select(event.target.value)}
            >
              {shops.map((shop) => <option key={shop.slug} value={shop.slug}>{shop.name}</option>)}
            </select>
          )}
          <button onClick={signOut} className="btn-ghost btn-sm" aria-label="Sign out">
            <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-7 sm:py-12">{children}</main>
    </div>
  )
}

// Owner pages work on one restaurant at a time. Make sure the store is showing one of this owner's restaurants.
function OwnerScope() {
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  const shops = useMyShops()
  const slug = useRestaurant((s) => s.slug)
  const loaded = useRestaurant((s) => s.shopLoaded)
  const restaurant = useRestaurant((s) => s.restaurant)
  const select = useRestaurant((s) => s.select)
  const target = shops.some((s) => s.slug === slug) ? slug : shops[0]?.slug
  const paidUntil = restaurant.plan?.paidUntil
  useEffect(() => {
    if (target) select(target)
  }, [target, select])
  useEffect(() => {
    if (!paidUntil || user?.role === 'admin') return undefined
    const timer = setTimeout(() => useRestaurant.getState().refresh?.(), Math.max(0, paidUntil - Date.now() + 1000))
    return () => clearTimeout(timer)
  }, [paidUntil, user?.role])

  if (!shops.length && pathname !== '/owner/new') return <Navigate to="/owner/new" replace />
  if (!shops.length || pathname === '/owner/new' && user?.role !== 'owner')
    return (
      <LimitedShell shops={shops} slug={slug} select={select} logout={logout}>
        <Outlet />
      </LimitedShell>
    )
  if (!target || slug !== target || !loaded) return <Skeleton />

  const status = restaurant.plan?.status
  const inactive = user?.role !== 'admin' && status !== 'active'
  if (inactive && user?.role === 'staff')
    return (
      <LimitedShell shops={shops} slug={slug} select={select} logout={logout}>
        <section className="panel mx-auto max-w-xl p-7 sm:p-10 text-center">
          <p className="eyebrow justify-center">{STATUS_LABEL[status] || 'Subscription inactive'}</p>
          <h1 className="mt-4 font-display text-heading-xl">Restaurant access is paused</h1>
          <p className="mt-3 text-restro-text-secondary">The subscription for {restaurant.name} is {status || 'inactive'}. Please contact the restaurant owner to restore access.</p>
        </section>
      </LimitedShell>
    )
  if (inactive && pathname !== '/owner/billing') return <Navigate to="/owner/billing" replace />
  if (inactive)
    return (
      <LimitedShell shops={shops} slug={slug} select={select} logout={logout}>
        <Outlet />
      </LimitedShell>
    )

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar role={user?.role === 'staff' ? 'staff' : 'owner'} />
      <main className="flex-1 min-w-0 p-4 sm:p-7 lg:p-10 !pb-28">
        <div className="max-w-6xl mx-auto">
      <PlanBanner />
          <Suspense fallback={<Skeleton />}><Outlet /></Suspense>
        </div>
      </main>
    </div>
  )
}

function Layout({ role, guestAllowed = false }) {
  const { loading, hasRole, user, guestSession } = useAuth()
  const location = useLocation()
  const guestDining = !user && guestSession && getGuestDiningContext()

  if (loading) return <Skeleton />
  if (!hasRole(ALLOWED[role]) && !(role === 'customer' && guestAllowed && !user && guestSession)) {
    return <Navigate to="/login" state={{ from: location, role }} replace />
  }
  if (role === 'owner' && user?.role === 'staff' && !staffCanAccessPath(user.staffRole, location.pathname))
    return <Navigate to={homeFor('staff', user.staffRole)} replace />

  if (role === 'customer' && guestAllowed && guestDining)
    return <GuestExperienceShell><Outlet /></GuestExperienceShell>
  if (role === 'owner') return <OwnerScope />

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar role={role} />
      <main className="flex-1 min-w-0 p-4 sm:p-7 lg:p-10 !pb-28">
        <div className="max-w-6xl mx-auto">
          <Suspense fallback={<Skeleton />}><Outlet /></Suspense>
        </div>
      </main>
    </div>
  )
}

export default Layout
