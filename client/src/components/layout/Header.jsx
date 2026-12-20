import ThemeToggle from '@components/ui/ThemeToggle'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useMatch } from 'react-router-dom'
import { Menu, X, ShoppingBag, ScanLine } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant } from '@features/store'
import { Logo } from '@components/ui/kit'
import { homeFor } from '@utils/roles'

const PLATFORM_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/restaurants', label: 'Restaurants' },
  { to: '/scan', label: 'Scan QR' },
  { to: '/#how', label: 'How it works', hash: true },
  { to: '/#pricing', label: 'Pricing', hash: true },
]
const shopNav = (base) => [
  { to: base, label: 'Home', end: true },
  { to: `${base}/menu`, label: 'Menu' },
  { to: `${base}#specials`, label: 'Chef’s selection', hash: true },
  { to: `${base}#reviews`, label: 'Reviews', hash: true },
  { to: `${base}#contact`, label: 'Contact', hash: true },
]

export default function Header() {
  const { user, guestSession, isAuthenticated, logout } = useAuth()
  const onShop = useMatch('/r/:slug/*')
  const shopName = useRestaurant((s) => s.restaurant.name)
  const shopLogo = useRestaurant((s) => s.restaurant.logo)
  const NAV = onShop ? shopNav(`/r/${onShop.params.slug.toLowerCase()}`) : PLATFORM_NAV
  const count = useRestaurant((s) => Object.values(s.cart.items).reduce((a, b) => a + b, 0))
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()
  const landing = pathname === '/'
  useEffect(() => {
    setOpen(false)
  }, [pathname])
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  const linkClass = ({ isActive }) =>
    `relative text-sm font-medium transition-colors py-1 ${isActive ? 'text-restro-gold' : 'text-restro-text-secondary hover:text-restro-text-primary'}`
  const item = (n, extra = '') =>
    n.hash ? (
      <Link key={n.to} to={n.to} className={`${linkClass({ isActive: false })} ${extra}`}>
        {n.label}
      </Link>
    ) : (
      <NavLink key={n.to} to={n.to} end={n.end} className={(s) => `${linkClass(s)} ${extra}`}>
        {n.label}
      </NavLink>
    )

  const account = isAuthenticated ? (
    <>
      <Link to={homeFor(user.role, user.staffRole)} className="btn-outline-gold btn-sm">
        My account
      </Link>
      <button onClick={logout} className="btn-ghost btn-sm">
        Sign out
      </button>
    </>
  ) : (
    <>
      {guestSession && !landing && <Link to="/customer/orders" className="btn-outline-gold btn-sm">My orders</Link>}
      <Link to={landing ? '/login?as=owner' : '/login'} className="btn-outline-gold btn-sm">
        {landing ? 'Owner Login' : 'Login'}
      </Link>
      <Link to={landing ? '/register?as=owner' : onShop ? '/register' : '/register?as=owner'} className="btn-primary btn-sm">
        {landing ? 'Owner Signup' : onShop ? 'Join' : 'Open your restaurant'}
      </Link>
    </>
  )

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-300 ${scrolled ? 'bg-restro-bg/85 backdrop-blur-xl border-b border-restro-border/70' : 'bg-transparent border-b border-transparent'}`}
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8 h-[72px] flex items-center justify-between gap-4">
        <Logo {...(onShop && shopName ? { name: shopName, imageUrl: shopLogo, to: `/r/${onShop.params.slug.toLowerCase()}` } : {})} />
        <nav className="hidden lg:flex items-center gap-8" aria-label="Main">
          {NAV.map((n) => item(n))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            to="/scan"
            className="inline-grid place-items-center w-9 h-9 rounded-xl text-restro-text-secondary hover:bg-restro-bg-elevated hover:text-restro-text-primary"
            aria-label="Scan table QR"
            title="Scan table QR"
          >
            <ScanLine className="w-5 h-5" />
          </Link>
          <ThemeToggle />
          {(onShop || count > 0) && <Link
            to="/customer/cart"
            className="relative inline-grid place-items-center w-9 h-9 rounded-xl hover:bg-restro-bg-elevated"
            aria-label={`Cart, ${count} items`}
          >
            <ShoppingBag className="w-5 h-5" />
            {count > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[1.15rem] h-[1.15rem] px-1 rounded-full bg-restro-gold text-restro-on-brand text-[0.68rem] font-semibold flex items-center justify-center">
                {count}
              </span>
            )}
          </Link>}
          <div className="hidden lg:flex items-center gap-2 ml-1">{account}</div>
          <button
            className="lg:hidden inline-grid place-items-center w-9 h-9"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label="Toggle menu"
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div className="lg:hidden border-t border-restro-border bg-restro-bg/95 backdrop-blur-xl px-4 py-5 space-y-4">
          {NAV.map((n) => item(n, 'block text-base'))}
          <div className="flex gap-2 pt-2">{account}</div>
        </div>
      )}
    </header>
  )
}
