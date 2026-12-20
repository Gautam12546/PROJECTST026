import { Outlet, Navigate, Link, useLocation } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import Sidebar from '@components/layout/Sidebar'
import Skeleton from '@components/ui/Skeleton'
import { useRestaurant } from '@features/store'
import { useMyShops } from '@features/shops'
import { STATUS_LABEL } from '@utils/plan'
import { homeFor, staffCanAccessPath } from '@utils/roles'
import GuestExperienceShell from '@components/layout/GuestExperienceShell'
import { getGuestDiningContext } from '@features/guestDining'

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

// Owner pages work on one restaurant at a time. Make sure the store is showing one of this owner's restaurants.
function OwnerScope() {
  const { pathname } = useLocation()
  const shops = useMyShops()
  const slug = useRestaurant((s) => s.slug)
  const loaded = useRestaurant((s) => s.shopLoaded)
  const select = useRestaurant((s) => s.select)
  const target = shops.some((s) => s.slug === slug) ? slug : shops[0]?.slug
  useEffect(() => {
    if (target) select(target)
  }, [target, select])
  if (pathname === '/owner/new') return <Outlet />
  if (!shops.length) return <Navigate to="/owner/new" replace />
  if (!target || slug !== target || !loaded) return <Skeleton />
  return (
    <>
      <PlanBanner />
      <Outlet />
    </>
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

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar role={role} />
      <main className="flex-1 min-w-0 p-4 sm:p-7 lg:p-10 !pb-28">
        <div className="max-w-6xl mx-auto">
          <Suspense fallback={<Skeleton />}>{role === 'owner' ? <OwnerScope /> : <Outlet />}</Suspense>
        </div>
      </main>
    </div>
  )
}

export default Layout
