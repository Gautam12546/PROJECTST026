import { Link } from 'react-router-dom'
import { ArrowUpRight, MapPin, UtensilsCrossed } from 'lucide-react'

export function RestaurantCard({ shop }) {
  return (
    <li>
      <Link to={`/r/${shop.slug}`} className="panel p-6 h-full flex flex-col hover:border-restro-gold/60 transition-colors group">
        <span className="grid place-items-center w-12 h-12 rounded-full border border-restro-gold/50 bg-restro-gold/10 text-restro-gold">
          <UtensilsCrossed size={20} aria-hidden="true" />
        </span>
        <h3 className="font-display text-heading-md mt-4">{shop.name}</h3>
        {shop.cuisine && <p className="text-[0.7rem] uppercase tracking-[0.2em] text-restro-gold mt-1">{shop.cuisine}</p>}
        {shop.tagline && <p className="text-restro-text-secondary text-sm mt-3 flex-1 leading-relaxed">{shop.tagline}</p>}
        <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-restro-border text-sm">
          <span className="flex items-center gap-1.5 text-restro-text-muted min-w-0"><MapPin size={14} className="shrink-0" aria-hidden="true" /><span className="truncate">{shop.address || 'Order online'}</span></span>
          <span className="inline-flex items-center gap-1 text-restro-gold font-medium group-hover:gap-2 transition-all shrink-0">Menu <ArrowUpRight size={15} aria-hidden="true" /></span>
        </div>
      </Link>
    </li>
  )
}
