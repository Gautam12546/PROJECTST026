import { PageHeader } from '@components/ui/kit'
import { useRestaurant, NEXT_STATUS, orderPlace } from '@features/store'
import { clock, minutesSince, shortId } from '@utils/format'
import { useNow } from '@utils/useNow'

const COLUMNS = [
  ['placed', 'New', 'Start cooking'],
  ['preparing', 'Cooking', 'Mark ready'],
  ['ready', 'At the pass', 'Mark served'],
]

export default function KitchenBoard() {
  const { shopOrders: orders, setStatus } = useRestaurant()
  const now = useNow()
  return (
    <>
      <PageHeader title="Kitchen board" text="Oldest tickets first. The live board refreshes every 15 seconds." />
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map(([status, title, action]) => {
          const list = orders.filter((o) => o.status === status).sort((a, b) => a.createdAt - b.createdAt)
          return (
            <section key={status} className="rounded-2xl bg-restro-bg-elevated border border-restro-border p-3" aria-label={title}>
              <h2 className="font-display text-heading-sm px-1 mb-3 flex justify-between">{title}<span className="font-mono text-restro-text-muted">{list.length}</span></h2>
              <ul className="space-y-3">
                {list.map((o) => {
                  const mins = minutesSince(o.createdAt, now)
                  return (
                    <li key={o.id} className="rounded-lg bg-[#F6F0E4] text-[#1C1712] shadow-card p-4">
                      <div className="flex justify-between items-baseline">
                        <span className="font-display font-bold text-xl">{orderPlace(o)}</span>
                        <span className={`font-mono text-sm px-1.5 rounded ${mins >= 15 && status !== 'ready' ? 'bg-[#B91C1C] text-white' : ''}`}>{mins} min</span>
                      </div>
                      <p className="font-mono text-xs opacity-60">{shortId(o.id)} at {clock(o.createdAt)}</p>
                      <p className={`text-xs font-semibold mt-1 ${o.paymentStatus === 'paid' ? 'text-[#166534]' : 'text-[#92400E]'}`}>
                        {o.paymentStatus === 'paid' ? 'PAID ONLINE' : o.payment === 'table' ? 'Bill at the table' : 'Collect at the counter'}
                      </p>
                      <ul className="my-3 border-y border-dashed border-[#1C1712]/30 py-2 space-y-1">
                        {o.items.map((i) => <li key={i.id}><span className="font-mono font-medium">{i.qty} ×</span> {i.name}</li>)}
                      </ul>
                      {o.note && <p className="text-sm font-medium mb-3">Note: {o.note}</p>}
                      <button className="btn btn-sm w-full bg-[#1C1712] text-[#F6F0E4] hover:bg-black" onClick={() => setStatus(o.id, NEXT_STATUS[status])}>{action}</button>
                    </li>
                  )
                })}
                {!list.length && <li className="text-sm text-restro-text-muted px-1 py-6 text-center">No tickets here.</li>}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}
