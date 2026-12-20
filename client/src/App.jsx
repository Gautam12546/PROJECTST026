import { Routes, Route, useLocation, useParams, Navigate } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import Layout from './layouts/Layout'
import PublicLayout from './layouts/PublicLayout'
import Skeleton from './components/ui/Skeleton'
import ErrorBoundary from './components/ui/ErrorBoundary'
import { useAuth } from '@contexts/AuthContext'
import { DEMO_MODE, API_BASE_URL } from '@services/config'
import { expired } from '@services/api'
import { useLive } from '@features/live'
import Assistant from '@features/ai/Assistant'
import AssistantPage from './pages/AssistantPage'
import GuestHelp from './pages/customer/GuestHelp'
import { getGuestDiningContext, isGuestDiningPathAllowed } from '@features/guestDining'

// Public pages
const Landing = lazy(() => import('./pages/Landing'))
const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'))
const VerifyEmail = lazy(() => import('./pages/auth/VerifyEmail'))
const AcceptStaffInvite = lazy(() => import('./pages/auth/AcceptStaffInvite'))
const Directory = lazy(() => import('./pages/shop/Directory'))
const ShopScope = lazy(() => import('./pages/shop/ShopScope'))
const Storefront = lazy(() => import('./pages/Storefront'))
const RestaurantMenu = lazy(() => import('./pages/customer/RestaurantMenu'))
const QRMenu = lazy(() => import('./pages/customer/QRMenu'))
const TableToken = lazy(() => import('./pages/customer/TableToken'))
const ScanQR = lazy(() => import('./pages/ScanQR'))

// Protected customer pages
const CustomerDashboard = lazy(() => import('./pages/customer/Dashboard'))
const CustomerOrders = lazy(() => import('./pages/customer/Orders'))
const CustomerOrderDetail = lazy(() => import('./pages/customer/OrderDetail'))
const CustomerCart = lazy(() => import('./pages/customer/Cart'))
const CustomerCheckout = lazy(() => import('./pages/customer/Checkout'))
const CustomerProfile = lazy(() => import('./pages/customer/Profile'))

// Protected owner pages
const OwnerDashboard = lazy(() => import('./pages/owner/Dashboard'))
const OwnerRestaurant = lazy(() => import('./pages/owner/Restaurant'))
const OwnerMenu = lazy(() => import('./pages/owner/Menu'))
const OwnerOrders = lazy(() => import('./pages/owner/Orders'))
const OwnerAnalytics = lazy(() => import('./pages/owner/Analytics'))
const OwnerStaff = lazy(() => import('./pages/owner/Staff'))
const OwnerQR = lazy(() => import('./pages/owner/QR'))
const OwnerAlerts = lazy(() => import('./pages/owner/Alerts'))
const OwnerAIStudio = lazy(() => import('./pages/owner/AIStudio'))
const OwnerSettings = lazy(() => import('./pages/owner/Settings'))
const OwnerNewShop = lazy(() => import('./pages/owner/NewShop'))
const OwnerBilling = lazy(() => import('./pages/owner/Billing'))
const OwnerPayments = lazy(() => import('./pages/owner/Payments'))

// Admin pages
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))

// 404
const NotFound = lazy(() => import('./pages/NotFound'))

// Links and QR codes printed by the single-restaurant version keep working.
const ToMenu = () => <Navigate to={`/r/${useParams().slug}/menu`} replace />
const ToTable = () => {
  const { restaurantId, tableId } = useParams()
  return <Navigate to={`/r/${restaurantId}/table/${tableId}`} replace />
}

function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      // Do not return the call: some browsers return a promise, which React rejects as an effect result.
      window.scrollTo(0, 0)
      return undefined
    }
    // The target may not be mounted yet (lazy pages), so retry briefly.
    let tries = 0
    const timer = setInterval(() => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (el || ++tries > 20) {
        clearInterval(timer)
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 80)
    return () => clearInterval(timer)
  }, [pathname, hash])
  return null
}

function App() {
  const { pathname } = useLocation()

  const { user, guestSession, loading, offline } = useAuth()
  const identity = user?.id || user?.email || (guestSession ? `guest:${guestSession.id}` : 'visitor')
  const { ready, error, identity: active, slug, shops, sseConnected } = useLive()
  const selectedShop = shops.find((shop) => shop.slug === slug)
  const subscriptionActive = selectedShop?.plan?.status === 'active'
  const assistantAllowed =
    !user ||
    user.role === 'customer' ||
    user.role === 'admin' ||
    (['owner', 'staff'].includes(user.role) && subscriptionActive)
  const managesSlug = Boolean(
    user &&
      slug &&
      (user.role === 'admin' ||
        (subscriptionActive &&
          shops.some((s) => s.slug === slug) &&
          (user.role === 'owner' || (user.role === 'staff' && user.staffActive !== false)))),
  )
  useEffect(() => {
    if (DEMO_MODE || loading || offline) return
    useLive.getState().start(identity)
  }, [identity, loading, offline])
  useEffect(() => {
    if (DEMO_MODE || loading || offline || !ready || (!user && !guestSession) || typeof EventSource === 'undefined') {
      useLive.getState().setSseConnected(false)
      return
    }
    const url = `${API_BASE_URL}/events${managesSlug ? `?slug=${encodeURIComponent(slug)}` : ''}`
    const source = new EventSource(url, { withCredentials: true })
    const onReady = () => useLive.getState().setSseConnected(true)
    const onOrder = () => useLive.getState().refresh()
    const onService = (e) => {
      try {
        const payload = JSON.parse(e.data)
        if (payload.type === 'created') useLive.getState().bumpServiceAlert()
      } catch {
        // Ignore malformed event data.
      }
      useLive.getState().refresh()
    }
    const onExpired = () => {
      useLive.getState().setSseConnected(false)
      source.close()
      expired()
    }
    source.addEventListener('ready', onReady)
    source.addEventListener('order', onOrder)
    source.addEventListener('service', onService)
    source.addEventListener('expired', onExpired)
    source.onerror = () => {
      useLive.getState().setSseConnected(false)
    }
    return () => {
      useLive.getState().setSseConnected(false)
      source.close()
    }
  }, [identity, loading, offline, ready, user, guestSession, managesSlug, slug])
  useEffect(() => {
    if (DEMO_MODE || loading || offline) return
    const intervalMs = sseConnected ? 60000 : 15000
    const timer = setInterval(() => {
      if (!document.hidden) useLive.getState().refresh()
    }, intervalMs)
    const onVisible = () => {
      if (!document.hidden) useLive.getState().refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [identity, loading, offline, sseConnected])
  useEffect(() => {
    const refreshSubscription = () => useLive.getState().refresh()
    window.addEventListener('restro:subscription-required', refreshSubscription)
    return () => window.removeEventListener('restro:subscription-required', refreshSubscription)
  }, [])
  if (offline || (!DEMO_MODE && error && !ready))
    return (
      <main role="alert" className="max-w-md mx-auto my-20 panel p-8">
        <h1 className="font-display text-heading-lg">Restaurant unavailable</h1>
        <p className="my-4">{error || 'Please check your connection and the API service.'}</p>
        <button className="btn-primary" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    )
  if (loading || (!DEMO_MODE && (!ready || active !== identity))) return <Skeleton />
  if (user?.role === 'owner' && pathname === '/ai-assistant') {
    if (!shops.length) return <Navigate to="/owner/new" replace />
    if (!subscriptionActive) return <Navigate to="/owner/billing" replace />
  }
  if (user?.role === 'staff' && pathname === '/ai-assistant' && !subscriptionActive)
    return <Navigate to="/owner/orders" replace />
  const guestDining = !user && guestSession && getGuestDiningContext()
  if (guestDining && !isGuestDiningPathAllowed(pathname))
    return <Navigate to={`/r/${guestDining.slug}/table/${guestDining.tableId}`} replace />
  return (
    <>
      {error && (
        <div className="p-3 text-center bg-restro-error-bg text-restro-error" role="status">
          Could not refresh. Showing the last loaded records.
        </div>
      )}
      <ScrollManager />
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<Skeleton />}>
          <Routes>
            {/* Public routes with header and footer */}
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Landing />} />
              <Route path="/ai-assistant" element={<AssistantPage />} />
              <Route path="/scan" element={<ScanQR />} />
              <Route path="/t/:token" element={<TableToken />} />
              <Route path="/menu/:slug/:tableNumber" element={<TableToken />} />
              <Route path="/restaurants" element={<Directory />} />
              <Route path="/r/:slug" element={<ShopScope />}>
                <Route index element={<Storefront />} />
                <Route path="menu" element={<RestaurantMenu />} />
                <Route path="table/:tableId" element={<QRMenu />} />
              </Route>
              <Route path="/menu" element={<Navigate to="/restaurants" replace />} />
              <Route path="/restaurant/:slug" element={<ToMenu />} />
              <Route path="/qr/:restaurantId/:tableId" element={<ToTable />} />
              <Route path="/start" element={<Navigate to="/register?as=owner" replace />} />
              <Route path="/features" element={<Navigate to="/#how" replace />} />
              <Route path="/pricing" element={<Navigate to="/#pricing" replace />} />
              <Route path="*" element={<NotFound />} />
            </Route>

            {/* Sign in and account recovery */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/verify-email/:token" element={<VerifyEmail />} />
            <Route path="/staff/accept/:token" element={<AcceptStaffInvite />} />

            {/* Guest checkout and tracking; account-only pages stay protected. */}
            <Route element={<Layout role="customer" guestAllowed />}>
              <Route path="/customer/orders" element={<CustomerOrders />} />
              <Route path="/customer/orders/:orderId" element={<CustomerOrderDetail />} />
              <Route path="/customer/cart" element={<CustomerCart />} />
              <Route path="/customer/checkout" element={<CustomerCheckout />} />
              <Route path="/customer/help" element={<GuestHelp />} />
            </Route>
            <Route element={<Layout role="customer" />}>
              <Route path="/customer/dashboard" element={<CustomerDashboard />} />
              <Route path="/customer/profile" element={<CustomerProfile />} />
            </Route>

            {/* Protected owner routes */}
            <Route element={<Layout role="owner" />}>
              <Route path="/owner/dashboard" element={<OwnerDashboard />} />
              <Route path="/owner/restaurant" element={<OwnerRestaurant />} />
              <Route path="/owner/menu" element={<OwnerMenu />} />
              <Route path="/owner/orders" element={<OwnerOrders />} />
              <Route path="/owner/analytics" element={<OwnerAnalytics />} />
              <Route path="/owner/staff" element={<OwnerStaff />} />
              <Route path="/owner/qr" element={<OwnerQR />} />
              <Route path="/owner/alerts" element={<OwnerAlerts />} />
              <Route path="/owner/ai-studio" element={<OwnerAIStudio />} />
              <Route path="/owner/settings" element={<OwnerSettings />} />
              <Route path="/owner/new" element={<OwnerNewShop />} />
              <Route path="/owner/billing" element={<OwnerBilling />} />
              <Route path="/owner/payments" element={<OwnerPayments />} />
            </Route>

            {/* Admin routes */}
            <Route element={<Layout role="admin" />}>
              <Route path="/admin" element={<AdminDashboard />} />
            </Route>
          </Routes>
        </Suspense>
      </ErrorBoundary>
      {assistantAllowed && (
        <ErrorBoundary key={'chat-' + identity + '-' + (slug || 'platform')}>
          <Assistant />
        </ErrorBoundary>
      )}
    </>
  )
}

export default App
