import { useEffect, useState } from 'react'
import { UsersRound, Clock3, IndianRupee, Utensils, Receipt, Store, CircleUserRound, AlertTriangle, TrendingUp, UtensilsCrossed } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { PageHeader, Stars, StatusBadge } from '@components/ui/kit'
import { useRestaurant, floorFrom, ACTIVE, TABLE_STATES, orderPlace } from '@features/store'
import { DEMO_MODE } from '@services/config'
import { inr } from '@utils/format'

const INK = 'rgb(var(--secondary))'
const SERIES = '#D4AF6A'

export function Stat({ label, value, note }) {
  const Icon =
    {
      Revenue: IndianRupee,
      'Average order': IndianRupee,
      'Orders today': Receipt,
      'Open tickets': Receipt,
      'Busy tables': Utensils,
      'Tables with orders': Utensils,
      'Menu items': UtensilsCrossed,
      'Longest wait': Clock3,
      Accounts: CircleUserRound,
      Restaurants: Store,
      'Open orders': Receipt,
      'Served value': IndianRupee,
    }[label] || UsersRound
  return (
    <div className="panel p-5 transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm font-medium text-restro-text-secondary">{label}</p>
        <span className="rounded-xl p-2 bg-restro-gold/10 text-restro-gold">
          <Icon size={17} aria-hidden="true" />
        </span>
      </div>
      <p className="font-display text-display-sm mt-1">{value}</p>
      {note && <p className="text-xs text-restro-text-muted mt-1">{note}</p>}
    </div>
  )
}

function SevenDaySalesChart({ sales = [], timezone, totalRevenue = 0, totalOrders = 0 }) {
  const [metric, setMetric] = useState('revenue')
  const [asTable, setAsTable] = useState(false)
  const tick = { fill: INK, fontSize: 12 }
  const format = metric === 'revenue' ? inr : (v) => `${v} ${v === 1 ? 'order' : 'orders'}`

  return (
    <figure className="panel p-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <figcaption>
          <h2 className="font-display text-heading-sm">7-day sales</h2>
          <p className="text-xs text-restro-text-muted">
            {totalOrders} paid or served {totalOrders === 1 ? 'order' : 'orders'} · {inr(totalRevenue)} · {timezone}
          </p>
        </figcaption>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-full border border-restro-border p-0.5 bg-restro-bg-elevated" role="group" aria-label="Sales metric">
            {[['revenue', 'Revenue'], ['orders', 'Orders']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={metric === key}
                onClick={() => setMetric(key)}
                className={`px-3 py-1 rounded-full text-xs transition-colors ${metric === key ? 'bg-restro-gold text-restro-on-brand font-medium' : 'text-restro-text-secondary hover:text-restro-text-primary'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="chip text-xs !py-1" onClick={() => setAsTable(!asTable)}>
            {asTable ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-restro-border text-restro-text-muted text-xs">
                <th scope="col" className="text-left font-medium py-2">Day</th>
                <th scope="col" className="text-right font-medium py-2">Orders</th>
                <th scope="col" className="text-right font-medium py-2">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((d) => (
                <tr key={d.date} className="border-b border-restro-border/60">
                  <th scope="row" className="text-left font-normal py-2">
                    {d.label} <span className="text-xs text-restro-text-muted ml-1">{d.date}</span>
                  </th>
                  <td className="text-right font-mono">{d.orders}</td>
                  <td className="text-right font-mono">{inr(d.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sales} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%">
              <CartesianGrid stroke="rgb(var(--line))" horizontal vertical={false} />
              <XAxis dataKey="label" tick={tick} axisLine={{ stroke: '#3A2F26' }} tickLine={false} />
              <YAxis
                tick={tick}
                axisLine={false}
                tickLine={false}
                width={48}
                allowDecimals={metric === 'revenue'}
                tickFormatter={(v) => (metric === 'revenue' && v >= 1000 ? `${v / 1000}k` : v)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                labelFormatter={(_label, payload) => {
                  const row = payload?.[0]?.payload
                  return row ? `${row.label} (${row.date})` : _label
                }}
                formatter={(v) => [format(v), metric === 'revenue' ? 'Revenue' : 'Orders']}
                contentStyle={{ background: '#1E1813', border: '1px solid #3A2F26', borderRadius: 12 }}
                labelStyle={{ color: '#F6EFE0' }}
                itemStyle={{ color: '#F6EFE0' }}
              />
              <Bar dataKey={metric} fill={SERIES} maxBarSize={32} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  )
}

export default function OwnerDashboard() {
  const slug = useRestaurant((s) => s.slug)
  const orders = useRestaurant((s) => s.shopOrders)
  const menu = useRestaurant((s) => s.menu)
  const tables = useRestaurant((s) => s.tables)
  const restaurant = useRestaurant((s) => s.restaurant)
  const liveDashboard = useRestaurant((s) => s.dashboard)
  const fetchDashboard = useRestaurant((s) => s.fetchDashboard)
  const [demoDashboard, setDemoDashboard] = useState(null)

  useEffect(() => {
    let active = true
    if (!slug) return undefined
    fetchDashboard(7).then((data) => {
      if (active && DEMO_MODE && data) setDemoDashboard(data)
    })
    return () => {
      active = false
    }
  }, [slug, orders, menu, restaurant.timezone, restaurant.lowStockThreshold, fetchDashboard])

  const data = DEMO_MODE ? demoDashboard : liveDashboard
  const summary = data?.summary || {
    ordersToday: 0,
    revenueToday: 0,
    openTickets: orders.filter((o) => ACTIVE.includes(o.status)).length,
    busyTables: 0,
    totalTables: tables.length,
    menuCount: menu.length,
    availableMenuCount: menu.filter((m) => m.available).length,
    totalOrders: 0,
    totalRevenue: 0,
    averageOrderValue: 0,
  }
  const open = orders.filter((o) => ACTIVE.includes(o.status))
  const floor = floorFrom(orders, tables)
  const topDishes = data?.topDishes || []
  const lowStock = data?.lowStock || []
  const reviews = data?.reviews || { count: 0, average: null, recent: [] }

  return (
    <>
      <PageHeader title="Tonight’s service" text="Sales, busy tables, stock alerts and recent guest feedback.">
        <Link to="/owner/orders" className="btn-primary">
          Open kitchen board
        </Link>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Orders today"
          value={summary.ordersToday}
          note={`Today’s sales: ${inr(summary.revenueToday)}`}
        />
        <Stat
          label="Busy tables"
          value={`${summary.busyTables} of ${summary.totalTables}`}
          note={`${summary.openTickets} open ${summary.openTickets === 1 ? 'ticket' : 'tickets'}`}
        />
        <Stat
          label="Menu items"
          value={summary.menuCount}
          note={`${summary.availableMenuCount} available`}
        />
        <Stat
          label="Average order"
          value={summary.totalOrders ? inr(summary.averageOrderValue) : 'No data'}
          note={`7-day paid & served (${summary.totalOrders})`}
        />
      </div>

      <div className="grid gap-4 mt-4 xl:grid-cols-[3fr_2fr]">
        <SevenDaySalesChart
          sales={data?.sales || []}
          timezone={data?.timezone || restaurant.timezone || 'Asia/Kolkata'}
          totalRevenue={summary.totalRevenue}
          totalOrders={summary.totalOrders}
        />
        <section className="panel p-5">
          <h2 className="font-display text-heading-sm mb-4">Floor</h2>
          <ul className="space-y-2">
            {floor.map((t) => (
              <li key={t.id} className="flex items-center justify-between text-sm">
                <span className="font-mono">T{t.id}</span>
                <span className="flex items-center gap-2 text-restro-text-secondary">
                  {TABLE_STATES[t.state].label}
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ background: TABLE_STATES[t.state].color }}
                    aria-hidden="true"
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 mt-4 lg:grid-cols-3">
        <section className="panel p-5">
          <h2 className="font-display text-heading-sm flex items-center gap-2 mb-4">
            <TrendingUp size={17} className="text-restro-gold" aria-hidden="true" />
            Top 5 dishes this week
          </h2>
          {topDishes.length ? (
            <ol className="space-y-3">
              {topDishes.map((d, idx) => (
                <li key={d.name} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-restro-gold mr-2">{idx + 1}.</span>
                    {d.name}
                  </span>
                  <span className="font-mono text-xs text-restro-text-secondary shrink-0">
                    {d.sold} sold · {inr(d.revenue)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-restro-text-secondary">No paid or served dishes in the last 7 days yet.</p>
          )}
        </section>

        <section className="panel p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-heading-sm flex items-center gap-2">
              <AlertTriangle size={17} className="text-restro-gold" aria-hidden="true" />
              Low-stock items
            </h2>
            <Link to="/owner/menu" className="text-xs text-restro-gold hover:underline">
              Manage menu
            </Link>
          </div>
          {lowStock.length ? (
            <ul className="space-y-2.5">
              {lowStock.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{item.name}</span>
                  <span
                    className={`font-mono text-xs px-2 py-0.5 rounded-full shrink-0 ${
                      item.stock === 0
                        ? 'bg-restro-error-bg text-restro-error'
                        : 'bg-restro-warning-bg text-restro-gold'
                    }`}
                  >
                    {item.stock === 0 ? '0 left · Sold out' : `${item.stock} left`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-restro-text-secondary">
              No dishes at or below {data?.lowStockThreshold ?? 5} in stock.
            </p>
          )}
        </section>

        <section className="panel p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-heading-sm">Recent reviews</h2>
            {reviews.average !== null && (
              <span className="flex items-center gap-1.5 text-sm">
                <Stars value={reviews.average} size={14} />
                <span className="font-mono font-semibold">{reviews.average.toFixed(1)}</span>
                <span className="text-xs text-restro-text-muted">({reviews.count})</span>
              </span>
            )}
          </div>
          {reviews.recent.length ? (
            <ul className="space-y-3">
              {reviews.recent.map((rv) => (
                <li key={rv.id} className="border-b border-restro-border/60 pb-2.5 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-restro-text-primary">{rv.name}</span>
                    <Stars value={rv.rating} size={12} />
                  </div>
                  <p className="text-sm text-restro-text-secondary mt-1 line-clamp-2">{rv.review}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-restro-text-secondary">No written guest reviews yet.</p>
          )}
        </section>
      </div>

      <section className="mt-8">
        <h2 className="font-display text-heading-md mb-3">Open tickets</h2>
        <ul className="panel divide-y divide-restro-border">
          {open.map((o) => (
            <li key={o.id} className="p-4 flex flex-wrap justify-between gap-3">
              <span>
                {orderPlace(o)}:{' '}
                <span className="text-restro-text-secondary">
                  {o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}
                </span>
              </span>
              <StatusBadge status={o.status} />
            </li>
          ))}
          {!open.length && <li className="p-6 text-restro-text-secondary">All tickets are served.</li>}
        </ul>
      </section>
    </>
  )
}
