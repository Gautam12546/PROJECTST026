import ThemeToggle from '@components/ui/ThemeToggle'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, LayoutDashboard, Store, UtensilsCrossed, ChefHat, BarChart3, Bot, QrCode, Users, Settings, ReceiptText, ShoppingBag, User, LogOut, ShieldCheck, CreditCard, ExternalLink, Wallet, Bell, BellRing } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import { Logo } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { useMyShops } from '@features/shops'
import { STATUS_LABEL } from '@utils/plan'

const NAV = {
  owner: [
    ['/owner/dashboard', 'Dashboard', LayoutDashboard], ['/owner/orders', 'Kitchen board', ChefHat],
    ['/owner/menu', 'Menu', UtensilsCrossed], ['/owner/analytics', 'Analytics', BarChart3],
    ['/owner/qr', 'Table QR codes', QrCode], ['/owner/alerts', 'Alerts', Bell], ['/owner/ai-studio', 'AI studio', Bot],
    ['/owner/restaurant', 'Restaurant', Store], ['/owner/staff', 'Staff', Users], ['/owner/payments', 'Online payments', Wallet], ['/owner/billing', 'Plan and billing', CreditCard], ['/owner/settings', 'Settings', Settings],
  ],
  staff: {
    Manager: [
      ['/owner/dashboard', 'Dashboard', LayoutDashboard], ['/owner/orders', 'Kitchen board', ChefHat],
      ['/owner/menu', 'Menu', UtensilsCrossed], ['/owner/analytics', 'Analytics', BarChart3],
      ['/owner/qr', 'Table QR codes', QrCode], ['/owner/restaurant', 'Restaurant', Store],
    ],
    Kitchen: [['/owner/orders', 'Kitchen board', ChefHat]],
    Floor: [['/owner/orders', 'Table requests', BellRing]],
  },
  customer: [
    ['/customer/dashboard', 'Home', LayoutDashboard], ['/restaurants', 'Find a restaurant', UtensilsCrossed],
    ['/customer/cart', 'Cart', ShoppingBag], ['/customer/orders', 'My orders', ReceiptText], ['/customer/profile', 'Profile', User],
  ],
  admin: [['/admin', 'Platform overview', ShieldCheck], ['/owner/dashboard', 'Owner view', LayoutDashboard]],
}

// Owners can run several restaurants; this picks which one the dashboard is showing.
function ShopSwitcher() {
  const shops = useMyShops()
  const slug = useRestaurant((s) => s.slug)
  const select = useRestaurant((s) => s.select)
  const navigate = useNavigate()
  const current = shops.find((s) => s.slug === slug)
  return (
    <div className="mb-3 rounded-xl border border-restro-border bg-restro-bg-card p-3">
      <label htmlFor="shop-switch" className="text-[0.65rem] uppercase tracking-[0.2em] text-restro-text-muted">Restaurant</label>
      <select id="shop-switch" className="input !py-2 mt-1.5 text-sm" value={current?.slug || ''} onChange={(e) => e.target.value === '__new' ? navigate('/owner/new') : select(e.target.value)}>
        {shops.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        <option value="__new">+ Add a restaurant</option>
      </select>
      {current && (
        <div className="flex items-center justify-between gap-2 mt-2.5 text-xs">
          <span className={current.plan?.status === 'active' ? 'text-restro-success' : 'text-restro-gold'}>{STATUS_LABEL[current.plan?.status] || ''}</span>
          {current.plan?.status === 'active' && <Link to={`/r/${current.slug}`} className="inline-flex items-center gap-1 text-restro-text-secondary hover:text-restro-gold">View page <ExternalLink size={12} aria-hidden="true" /></Link>}
        </div>
      )}
    </div>
  )
}

export default function Sidebar({ role }) {
  const { user, guestSession, logout } = useAuth()
  const restaurantName = useRestaurant((s) => s.restaurant.name)
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [pathname])
  const navigate = useNavigate()
  // Leave the private page first, so the next sign-in does not return to this account's screen.
  const signOut = async () => { navigate('/'); await logout() }
  const links = role === 'customer' && !user && guestSession
    ? NAV.customer.filter(([to]) => ['/restaurants', '/customer/cart', '/customer/orders'].includes(to))
    : role === 'staff'
      ? NAV.staff[user?.staffRole] || []
      : NAV[role]

  return (
    <aside className="lg:w-64 lg:shrink-0 lg:h-screen lg:sticky lg:top-0 bg-restro-bg-elevated border-b lg:border-b-0 lg:border-r border-restro-border z-40 sticky top-0 flex flex-col">
      <div className="h-16 px-5 flex items-center justify-between">
        <Logo /><div className="ml-auto"><ThemeToggle /></div>
        <button className="lg:hidden p-2" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Toggle navigation">
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <div className={`${open ? 'flex' : 'hidden'} lg:flex flex-col flex-1 min-h-0 px-3 pb-4 max-h-[calc(100vh-4rem)]`}>
        {role === 'owner' && <ShopSwitcher />}
        {role === 'staff' && (
          <div className="mb-3 rounded-xl border border-restro-border bg-restro-bg-card p-3">
            <p className="text-[0.65rem] uppercase tracking-[0.2em] text-restro-text-muted">Restaurant access</p>
            <p className="text-sm font-medium mt-1 truncate">{restaurantName}</p>
            <p className="text-xs text-restro-text-muted mt-1">{user?.staffRole} role</p>
          </div>
        )}
        <nav className="flex-1 overflow-y-auto space-y-1" aria-label={`${role} navigation`}>
          {[...links, ...(user || role !== 'customer' ? [['/ai-assistant', 'AI assistant', Bot]] : [])].map(([to, label, Icon]) => (
            <NavLink key={to} to={to} className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${isActive ? 'bg-restro-gold/10 text-restro-gold' : 'text-restro-text-secondary hover:text-restro-text-primary hover:bg-restro-bg-card'}`}>
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-restro-border pt-3 mt-3 flex items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{user?.name || 'Guest session'}</p>
            <p className="text-xs text-restro-text-muted truncate">{user?.email || 'Orders saved in this browser'}</p>
          </div>
          {user
            ? <button onClick={signOut} className="p-2 rounded-lg hover:bg-restro-bg-card" aria-label="Sign out"><LogOut className="w-4 h-4" /></button>
            : <div className="flex items-center gap-2 text-xs">
                <Link to="/login" className="text-restro-gold">Sign in</Link>
                <Link to="/register" className="text-restro-gold">Sign up</Link>
              </div>}
        </div>
      </div>
    </aside>
  )
}
