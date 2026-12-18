import { Link, useMatch } from 'react-router-dom'
import { Clock, MapPin, Phone } from 'lucide-react'
import { Logo } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { DEMO_MODE } from '@services/config'

function PlatformFooter() {
  return (
    <footer className="border-t border-restro-border bg-restro-bg-elevated">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="text-restro-text-secondary text-sm mt-5 max-w-xs leading-relaxed">Restaurant pages, menus and table QR codes for independent restaurants and cafés.</p>
        </div>
        <nav aria-label="Platform">
          <h2 className="font-display text-lg font-semibold mb-3 text-restro-gold">Restro</h2>
          <ul className="space-y-2.5 text-sm text-restro-text-secondary">
            <li><Link className="hover:text-restro-gold" to="/restaurants">Restaurants</Link></li>
            <li><Link className="hover:text-restro-gold" to="/#how">How it works</Link></li>
            <li><Link className="hover:text-restro-gold" to="/#pricing">Pricing</Link></li>
          </ul>
        </nav>
        <nav aria-label="Account">
          <h2 className="font-display text-lg font-semibold mb-3 text-restro-gold">Account</h2>
          <ul className="space-y-2.5 text-sm text-restro-text-secondary">
            <li><Link className="hover:text-restro-gold" to="/login">Sign in</Link></li>
            <li><Link className="hover:text-restro-gold" to="/register">Create account</Link></li>
            <li><Link className="hover:text-restro-gold" to="/register?as=owner">Open your restaurant</Link></li>
          </ul>
        </nav>
      </div>
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-5 border-t border-restro-border text-sm text-restro-text-muted flex flex-wrap justify-between gap-2">
        <span>© {new Date().getFullYear()} Restro. All rights reserved.</span>
        <span>{DEMO_MODE ? 'Demo mode: sample data, saved only in this browser.' : 'Guests pay the restaurant directly.'}</span>
      </div>
    </footer>
  )
}

export default function Footer() {
  const onShop = useMatch('/r/:slug/*')
  const r = useRestaurant((s) => s.restaurant) || {}
  if (!onShop || !r.slug) return <PlatformFooter />
  const base = `/r/${r.slug}`
  return (
    <footer className="border-t border-restro-border bg-restro-bg-elevated">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.3fr]">
        <div>
          <Logo name={r.name} to={base} />
          <p className="text-restro-text-secondary text-sm mt-5 max-w-xs leading-relaxed">{r.tagline || r.about}</p>
        </div>
        <nav aria-label="Guests">
          <h2 className="font-display text-lg font-semibold mb-3 text-restro-gold">Explore</h2>
          <ul className="space-y-2.5 text-sm text-restro-text-secondary">
            <li><Link className="hover:text-restro-gold" to={`${base}/menu`}>Menu</Link></li>
            <li><Link className="hover:text-restro-gold" to={`${base}#specials`}>Chef’s selection</Link></li>
            <li><Link className="hover:text-restro-gold" to={`${base}#reviews`}>Reviews</Link></li>
            <li><Link className="hover:text-restro-gold" to="/ai-assistant">Ask the assistant</Link></li>
            <li><Link className="hover:text-restro-gold" to="/restaurants">Other restaurants</Link></li>
          </ul>
        </nav>
        <nav aria-label="Account">
          <h2 className="font-display text-lg font-semibold mb-3 text-restro-gold">Account</h2>
          <ul className="space-y-2.5 text-sm text-restro-text-secondary">
            <li><Link className="hover:text-restro-gold" to="/login">Sign in</Link></li>
            <li><Link className="hover:text-restro-gold" to="/register">Create account</Link></li>
            <li><Link className="hover:text-restro-gold" to="/customer/orders">My orders</Link></li>
          </ul>
        </nav>
        <div>
          <h2 className="font-display text-lg font-semibold mb-3 text-restro-gold">Visit us</h2>
          <ul className="space-y-3 text-sm text-restro-text-secondary">
            {r.address && <li className="flex gap-3"><MapPin size={16} className="mt-0.5 shrink-0 text-restro-gold" aria-hidden="true" />{r.address}</li>}
            {r.hours && <li className="flex gap-3"><Clock size={16} className="mt-0.5 shrink-0 text-restro-gold" aria-hidden="true" />{r.hours}</li>}
            {r.phone && <li className="flex gap-3"><Phone size={16} className="mt-0.5 shrink-0 text-restro-gold" aria-hidden="true" /><a href={`tel:${r.phone.replace(/\s/g, '')}`} className="hover:text-restro-gold">{r.phone}</a></li>}
          </ul>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-5 border-t border-restro-border text-sm text-restro-text-muted flex flex-wrap justify-between gap-2">
        <span>© {new Date().getFullYear()} {r.name}. All rights reserved.</span>
        <span>{DEMO_MODE ? 'Demo mode: sample data, saved only in this browser.' : <>Powered by <Link to="/" className="hover:text-restro-gold">Restro</Link></>}</span>
      </div>
    </footer>
  )
}
