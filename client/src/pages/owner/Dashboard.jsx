import { UsersRound, Clock3, IndianRupee, Utensils, Receipt, Store, CircleUserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import Bars from '@features/charts/Bars'
import { PageHeader, StatusBadge } from '@components/ui/kit'
import { useRestaurant, floorFrom, ACTIVE, TABLE_STATES, orderPlace } from '@features/store'
import { DEMO_MODE } from '@services/config'
import { SALES_BY_HOUR } from '@features/demoData'
import { inr, minutesSince } from '@utils/format'
import { useNow } from '@utils/useNow'

export function Stat({ label, value, note }) {
  const Icon =
    {
      Revenue: IndianRupee,
      'Open tickets': Receipt,
      'Tables with orders': Utensils,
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

export default function OwnerDashboard() {
  const orders = useRestaurant((s) => s.shopOrders)
  const now = useNow()
  const open = orders.filter((o) => ACTIVE.includes(o.status))
  const served = orders.filter((o) => o.status === 'served')
  const liveRevenue = served.reduce((s, o) => s + o.total, 0)
  const sample = DEMO_MODE ? SALES_BY_HOUR.reduce((s, h) => s + h.revenue, 0) : 0
  const tables = floorFrom(orders, useRestaurant((s) => s.tables))

  return (
    <>
      <PageHeader title="Tonight’s service" text="Open tickets and tables update as orders move.">
        <Link to="/owner/orders" className="btn-primary">
          Open kitchen board
        </Link>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Revenue"
          value={inr(sample + liveRevenue)}
          note={DEMO_MODE ? 'Includes sample sales' : 'Served · last 500 orders'}
        />
        <Stat label="Open tickets" value={open.length} />
        <Stat
          label="Tables with orders"
          value={`${tables.filter((t) => t.orders.length).length} of ${tables.length}`}
        />
        <Stat
          label="Longest wait"
          value={
            open.length ? `${Math.max(...open.map((o) => minutesSince(o.createdAt, now)))} min` : 'None'
          }
        />
      </div>
      <div className="grid gap-4 mt-4 xl:grid-cols-[3fr_2fr]">
        <Bars
          title="Revenue by hour"
          note={DEMO_MODE ? 'Sample day' : 'Served orders · local time'}
          data={
            DEMO_MODE
              ? SALES_BY_HOUR
              : Array.from({ length: 24 }, (_, i) => ({
                  label: i + 'h',
                  revenue: served
                    .filter((o) => new Date(o.createdAt).getHours() === i)
                    .reduce((s, o) => s + o.total, 0),
                }))
          }
          dataKey="revenue"
          format={inr}
        />
        <section className="panel p-5">
          <h2 className="font-display text-heading-sm mb-4">Floor</h2>
          <ul className="space-y-2">
            {tables.map((t) => (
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
