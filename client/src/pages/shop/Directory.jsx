import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ScanLine, Search } from 'lucide-react'
import { RestaurantCard } from '@features/shops/Directory'
import { useDirectory } from '@features/shops'
import { useSEO } from '@utils/seo'

export default function DirectoryPage() {
  const [q, setQ] = useState('')
  const { list, loaded, error } = useDirectory(q)
  useSEO({ title: 'Restaurants | Restro' })
  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-14 pb-28">
      <header className="max-w-2xl">
        <p className="eyebrow">Order now</p>
        <h1 className="font-display text-display-md mt-2">Restaurants on Restro</h1>
        <p className="text-restro-text-secondary mt-3">Sitting at a restaurant? Scan the QR code on your table to open its menu directly.</p>
      </header>
      <div className="flex flex-wrap items-center gap-3 mt-8">
        <div className="relative w-full sm:w-96">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-restro-text-muted" aria-hidden="true" />
          <input className="input !rounded-full pl-11 !py-2.5 text-sm" placeholder="Search by name, cuisine or area" aria-label="Search restaurants" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Link to="/scan" className="btn-outline-gold btn-sm">
          <ScanLine size={16} aria-hidden="true" /> Scan table QR
        </Link>
      </div>
      {error && <p role="alert" className="text-restro-error mt-6">{error}</p>}
      {loaded && !list.length && !error && (
        <p className="panel p-10 mt-8 text-center text-restro-text-secondary">{q ? 'No restaurant matches that search.' : 'No restaurants are open yet.'}</p>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-8">
        {list.map((s) => <RestaurantCard key={s.slug} shop={s} />)}
      </ul>
    </div>
  )
}
