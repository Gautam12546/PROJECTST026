import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Minus, Plus, Search, Clock3, Armchair, ShoppingBag, Sparkles } from 'lucide-react'
import Plate from '@components/ui/Plate'
import AskMenu from './AskMenu'
import TableServices from './TableServices'
import { useRestaurant, cartLines } from '@features/store'
import { inr, longDate } from '@utils/format'
import { getGuestDiningContext } from '@features/guestDining'

const FILTERS = ['vegetarian', 'vegan', 'jain', 'gluten-free', 'spicy']

export function Stepper({ id, qty, name, stock, wide = false }) {
  const addToCart = useRestaurant((s) => s.addToCart)
  const open = useRestaurant((s) => s.restaurant.acceptingOrders)
  const atLimit = typeof stock === 'number' && qty >= stock
  if (!qty)
    return (
      <button
        className={`btn-outline-gold btn-sm ${wide ? 'w-full' : ''}`}
        disabled={open === false}
        title={open === false ? 'This restaurant is not taking orders right now' : undefined}
        onClick={() => addToCart(id)}
        aria-label={`Add ${name}`}
      >
        <Plus className="w-4 h-4" aria-hidden="true" /> Add
      </button>
    )
  return (
    <div
      className={`inline-flex items-center justify-between gap-3 rounded-xl border border-restro-gold bg-restro-gold/10 px-2 py-1.5 ${wide ? 'w-full' : ''}`}
    >
      <button onClick={() => addToCart(id, -1)} aria-label={`Remove one ${name}`} className="p-1 text-restro-gold">
        <Minus className="w-4 h-4" />
      </button>
      <span className="font-mono w-5 text-center font-semibold" aria-live="polite">{qty}</span>
      <button disabled={atLimit} onClick={() => addToCart(id, 1)} aria-label={`Add one ${name}`} className="p-1 text-restro-gold disabled:opacity-40">
        <Plus className="w-4 h-4" />
      </button>
    </div>
  )
}

export function DishCard({ m, qty }) {
  return (
    <li className={`dish-card ${m.available ? '' : 'opacity-60'}`}>
      <Plate item={m} className="dish-art" />
      <h3 className="font-display text-[1.22rem] font-bold leading-[1.15] min-h-[2.8rem] flex items-center">{m.name}</h3>
      <div className="flex flex-wrap justify-center gap-1 mt-2 min-h-[1.4rem]">
        {m.tags.slice(0, 2).map((t) => (
          <span key={t} className="tag">{t}</span>
        ))}
      </div>
      <p className="font-mono text-lg font-semibold text-restro-gold mt-3">{inr(m.price)}</p>
      <p className="text-xs text-restro-text-muted flex items-center gap-1 mt-0.5">
        <Clock3 size={12} aria-hidden="true" /> about {m.prep} min
        {m.available && typeof m.stock === 'number' && m.stock > 0 && m.stock <= 5 && (
          <span className="text-restro-gold ml-1">· {m.stock} left</span>
        )}
      </p>
      <div className="mt-4 w-full">
        {m.available ? (
          <Stepper id={m.id} name={m.name} qty={qty} stock={m.stock} wide />
        ) : (
          <span className="block text-sm text-restro-text-muted py-2">Sold out today</span>
        )}
      </div>
    </li>
  )
}

/** Category tabs, search, order type and the dish grid. Used on the home page and /menu. */
export function MenuBrowser({ limit, showFilters = false, id = 'menu' }) {
  const { menu, cart, categories, setOrderType, restaurant } = useRestaurant()
  const [category, setCategory] = useState('All')
  const [filters, setFilters] = useState([])
  const [foodType, setFoodType] = useState('all')
  const [search, setSearch] = useState('')

  const tabs = useMemo(() => {
    const present = new Set(menu.map((m) => m.category))
    return ['All', ...new Set([...categories.filter((c) => present.has(c)), ...present])]
  }, [menu, categories])
  const count = (c) => (c === 'All' ? menu.length : menu.filter((m) => m.category === c).length)

  const visible = menu
    .filter((m) => category === 'All' || m.category === category)
    .filter((m) => filters.every((f) => m.tags.includes(f)))
    .filter((m) => {
      if (foodType === 'all') return true
      const vegetarian = m.tags.some((tag) => ['vegetarian', 'vegan', 'jain'].includes(tag.toLowerCase()))
      return foodType === 'veg' ? vegetarian : !vegetarian
    })
    .filter((m) => `${m.name} ${m.desc}`.toLowerCase().includes(search.trim().toLowerCase()))
  const shown = limit ? visible.slice(0, limit) : visible
  const toggle = (f) => setFilters((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]))

  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">{longDate()}</p>
          <h2 id={`${id}-title`} className="font-display text-display-md mt-2">Our menu</h2>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-restro-text-muted" aria-hidden="true" />
          <input
            className="input !rounded-full pl-11 !py-2.5 text-sm"
            placeholder="Search for dishes, spice, diet…"
            aria-label="Search dishes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div role="tablist" aria-label="Menu categories" className="flex gap-7 overflow-x-auto border-b border-restro-border mt-8 -mx-4 px-4 sm:mx-0 sm:px-0">
        {tabs.map((c) => (
          <button key={c} role="tab" aria-selected={category === c} className="tab" onClick={() => setCategory(c)}>
            {c} <span className="text-restro-text-muted/70 text-xs ml-0.5">{count(c)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 mt-6">
        <div className="flex items-center gap-4 flex-wrap">
          <p className="font-display text-xl font-semibold">Choose dishes</p>
          <div className="inline-flex rounded-full border border-restro-border p-1 bg-restro-bg-elevated" role="group" aria-label="Order type">
            {[['dine-in', 'Dine in', Armchair], ['takeaway', 'Takeaway', ShoppingBag]].map(([v, label, Icon]) => (
              <button
                key={v}
                onClick={() => setOrderType(v)}
                aria-pressed={cart.type === v}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm transition-colors ${cart.type === v ? 'bg-restro-gold text-restro-on-brand font-medium' : 'text-restro-text-secondary hover:text-restro-text-primary'}`}
              >
                <Icon size={14} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          {cart.type === 'dine-in' && cart.tableId && (
            <span className="text-sm text-restro-gold bg-restro-gold/10 rounded-full px-3 py-1">Table {cart.tableId}</span>
          )}
        </div>
        {showFilters && (
          <div className="flex flex-wrap gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Food type">
              {[['all', 'All food'], ['veg', 'Veg'], ['nonveg', 'Non-veg']].map(([value, label]) => (
                <button key={value} onClick={() => setFoodType(value)} aria-pressed={foodType === value} className={`chip ${foodType === value ? 'chip-on' : ''}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Dietary filters">
            {FILTERS.map((f) => (
              <button key={f} onClick={() => toggle(f)} aria-pressed={filters.includes(f)} className={`chip capitalize ${filters.includes(f) ? 'chip-on' : ''}`}>
                {f}
              </button>
            ))}
            </div>
          </div>
        )}
      </div>

      {!shown.length ? (
        <div className="panel p-10 mt-10 text-center">
          <p className="text-restro-text-secondary mb-4">
            {menu.length ? 'No dishes match these filters.' : 'The menu is being prepared. Please check back soon.'}
          </p>
          {menu.length > 0 && (
            <button className="btn-secondary btn-sm" onClick={() => { setFilters([]); setFoodType('all'); setSearch(''); setCategory('All') }}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 sm:gap-x-5 gap-y-2 mt-4">
          {shown.map((m) => (
            <DishCard key={m.id} m={m} qty={cart.items[m.id]} />
          ))}
        </ul>
      )}
      {limit && visible.length > limit && (
        <div className="text-center mt-10">
          <Link to={`/r/${restaurant.slug}/menu`} className="btn-outline-gold">View the full menu</Link>
        </div>
      )}
    </section>
  )
}

export function ClosedNotice() {
  const name = useRestaurant((s) => s.restaurant.name)
  return (
    <section role="status" className="panel mx-auto max-w-xl p-8 text-center sm:p-12">
      <p className="eyebrow justify-center">Restro</p>
      <h1 className="mt-4 font-display text-heading-xl">Restaurant currently unavailable</h1>
      <p className="mt-3 text-restro-text-secondary">{name} is not accepting orders right now. Please check back later.</p>
      <Link to="/restaurants" className="btn-secondary mt-7">Browse restaurants</Link>
    </section>
  )
}

export function CartBar() {
  const { menu, cart } = useRestaurant()
  const lines = cartLines(cart, menu)
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const count = lines.reduce((s, l) => s + l.qty, 0)
  const guestDining = getGuestDiningContext()
  if (!count) return null
  return (
    <div className={`fixed ${guestDining ? 'bottom-20 md:bottom-4' : 'bottom-4'} inset-x-4 z-30 flex justify-center pointer-events-none`}>
      <Link to="/customer/cart" className="btn-primary pointer-events-auto w-full max-w-md justify-between shadow-gold">
        <span>View cart, {count} {count === 1 ? 'item' : 'items'}</span>
        <span className="font-mono">{inr(total)}</span>
      </Link>
    </div>
  )
}

export default function MenuView({ tableId, tableToken = null }) {
  const restaurant = useRestaurant((s) => s.restaurant)
  const activeToken = useRestaurant((s) => (s.cart.tableId === tableId ? tableToken || s.cart.tableToken : tableToken))
  if (restaurant.acceptingOrders === false)
    return <main className="mx-auto max-w-7xl px-4 py-16 md:px-8"><ClosedNotice /></main>
  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6 pb-32">
      <header className="text-center max-w-2xl mx-auto mb-12">
        <p className="eyebrow both">{restaurant.cuisine}</p>
        <h1 className="font-display text-display-lg mt-3">{restaurant.name}</h1>
        <p className="text-restro-text-secondary mt-3">
          Open {restaurant.hours}. Everything is cooked to order.
          {tableId ? ` You are ordering for table ${tableId}.` : ''}
        </p>
      </header>
      {tableId && <TableServices tableId={tableId} tableToken={activeToken} />}
      <MenuBrowser showFilters />
      <section className="mt-20 grid gap-8 lg:grid-cols-[2fr_3fr] items-center panel p-6 sm:p-10">
        <div>
          <p className="eyebrow"><Sparkles size={14} aria-hidden="true" /> Not sure?</p>
          <h2 className="font-display text-display-sm mt-3">Ask in your own words</h2>
          <p className="text-restro-text-secondary mt-3 max-w-md">
            Tell us your budget, your diet or your mood. Suggestions come only from dishes that are available right now.
          </p>
        </div>
        <AskMenu />
      </section>
      <CartBar />
    </div>
  )
}
