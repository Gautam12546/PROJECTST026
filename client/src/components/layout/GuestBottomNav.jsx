import { NavLink } from 'react-router-dom'
import { ClipboardList, HelpCircle, ShoppingBag, UtensilsCrossed } from 'lucide-react'

export default function GuestBottomNav({ slug, tableId }) {
  const items = [
    { to: `/r/${slug}/table/${tableId}`, label: 'Menu', Icon: UtensilsCrossed, end: true },
    { to: '/customer/cart', label: 'Cart', Icon: ShoppingBag },
    { to: '/customer/orders', label: 'My Orders', Icon: ClipboardList },
    { to: '/customer/help', label: 'Help', Icon: HelpCircle },
  ]

  return (
    <nav aria-label="Guest navigation" className="guest-bottom-nav fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t border-restro-border bg-restro-bg/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] print:hidden md:hidden">
      {items.map(({ to, label, Icon, end }) => (
        <NavLink
          key={label}
          to={to}
          end={end}
          className={({ isActive }) =>
            `min-h-16 flex flex-col items-center justify-center gap-1 text-[0.68rem] font-medium transition-colors ${isActive ? 'text-restro-gold' : 'text-restro-text-muted hover:text-restro-text-primary'}`
          }
        >
          <Icon className="w-5 h-5" aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
