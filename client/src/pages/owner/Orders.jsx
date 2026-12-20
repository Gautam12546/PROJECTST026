import { useEffect, useRef, useState } from 'react'
import { BellRing, Check, Receipt, Volume2, VolumeX } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant, NEXT_STATUS, orderPlace } from '@features/store'
import { useAuth } from '@contexts/AuthContext'
import { clock, minutesSince, shortId } from '@utils/format'
import { useNow } from '@utils/useNow'

const COLUMNS = [
  ['placed', 'New', 'Start cooking'],
  ['preparing', 'Cooking', 'Mark ready'],
  ['ready', 'At the pass', 'Mark served'],
]

function playAlertSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const now = ctx.currentTime
    for (const [offset, freq] of [[0, 784], [0.14, 1046.5]]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + offset)
      gain.gain.setValueAtTime(0.001, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.3)
    }
    setTimeout(() => ctx.close().catch(() => {}), 700)
  } catch {
    // Ignore audio errors when blocked by browser autoplay settings.
  }
}

export default function KitchenBoard() {
  const { shopOrders: orders, serviceRequests = [], setStatus, markOrderPaid, resolveService } = useRestaurant()
  const { user } = useAuth()
  const canViewOrders = user?.role !== 'staff' || ['Manager', 'Kitchen'].includes(user.staffRole)
  const canViewServices = user?.role !== 'staff' || ['Manager', 'Floor'].includes(user.staffRole)
  const floorView = user?.role === 'staff' && user.staffRole === 'Floor'
  const sseConnected = useRestaurant((s) => s.sseConnected)
  const now = useNow()
  const [sound, setSound] = useState(true)
  const seenRef = useRef(null)
  const seenOrdersRef = useRef(null)

  useEffect(() => {
    const ids = new Set(serviceRequests.map((r) => r.id))
    if (seenRef.current === null) {
      seenRef.current = ids
      return
    }
    const fresh = serviceRequests.filter((r) => !seenRef.current.has(r.id))
    seenRef.current = ids
    if (fresh.length && sound) playAlertSound()
  }, [serviceRequests, sound])

  useEffect(() => {
    const ids = new Set(orders.map((order) => order.id))
    if (seenOrdersRef.current === null) {
      seenOrdersRef.current = ids
      return
    }
    const fresh = [...ids].some((id) => !seenOrdersRef.current.has(id))
    seenOrdersRef.current = ids
    if (fresh && sound) playAlertSound()
  }, [orders, sound])

  const markDone = async (req) => {
    if ((await resolveService(req.id)) === false) return
    toast.success(`Table ${req.tableId} ${req.type === 'bill' ? 'bill request' : 'waiter call'} done`)
  }

  return (
    <>
      <PageHeader
        title={floorView ? 'Table requests' : 'Kitchen board'}
        text={floorView ? 'Waiter calls and bill requests for your restaurant.' : sseConnected ? 'Oldest tickets first. Updates live automatically.' : 'Oldest tickets first. Updates automatically every 15 seconds.'}
      >
        <button
          type="button"
          className="btn-secondary btn-sm"
          aria-pressed={sound}
          onClick={() => setSound((s) => !s)}
        >
          {sound ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
          {sound ? 'Alert sound on' : 'Alert sound muted'}
        </button>
      </PageHeader>

      {canViewServices && serviceRequests.length > 0 && (
        <section aria-label="Table alerts" className="panel border-restro-gold/50 bg-restro-gold/5 p-4 mb-6">
          <h2 className="font-display text-heading-sm flex items-center gap-2 text-restro-gold mb-3">
            <BellRing size={18} aria-hidden="true" />
            Table alerts ({serviceRequests.length})
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {serviceRequests.map((r) => (
              <li key={r.id} className="rounded-xl border border-restro-gold/40 bg-restro-bg-card p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display font-bold text-lg flex items-center gap-2">
                    {r.type === 'bill' ? <Receipt size={16} className="text-restro-gold shrink-0" aria-hidden="true" /> : <BellRing size={16} className="text-restro-gold shrink-0" aria-hidden="true" />}
                    Table {r.tableId}
                  </p>
                  <p className="text-sm text-restro-text-secondary">
                    {r.type === 'bill' ? 'Request bill' : 'Call waiter'} · {minutesSince(r.createdAt, now)} min ago
                  </p>
                </div>
                <button type="button" className="btn-primary btn-sm shrink-0" onClick={() => markDone(r)}>
                  <Check size={15} aria-hidden="true" /> Mark done
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {floorView && serviceRequests.length === 0 && (
        <p className="panel p-6 text-center text-restro-text-secondary">No waiter or bill requests are waiting.</p>
      )}

      {canViewOrders && (
        <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map(([status, title, action]) => {
          const list = orders.filter((o) => o.status === status).sort((a, b) => a.createdAt - b.createdAt)
          return (
            <section key={status} className="rounded-2xl bg-restro-bg-elevated border border-restro-border p-3" aria-label={title}>
              <h2 className="font-display text-heading-sm px-1 mb-3 flex justify-between">{title}<span className="font-mono text-restro-text-muted">{list.length}</span></h2>
              <ul className="space-y-3">
                {list.map((o) => {
                  const mins = minutesSince(o.createdAt, now)
                  const canReject = status === 'placed' && o.paymentStatus !== 'paid' && (user?.role !== 'staff' || user.staffRole === 'Manager')
                  const canMarkPaid = o.payment !== 'online' && o.paymentStatus !== 'paid' &&
                    (user?.role !== 'staff' || user.staffRole === 'Manager')
                  return (
                    <li key={o.id} className="rounded-lg bg-[#F6F0E4] text-[#1C1712] shadow-card p-4">
                      <div className="flex justify-between items-baseline">
                        <span className="font-display font-bold text-xl">{orderPlace(o)}</span>
                        <span className={`font-mono text-sm px-1.5 rounded ${mins >= 15 && status !== 'ready' ? 'bg-[#B91C1C] text-white' : ''}`}>{mins} min</span>
                      </div>
                      <p className="font-mono text-xs opacity-60">{shortId(o.id)} at {clock(o.createdAt)}</p>
                      <p className={`text-xs font-semibold mt-1 ${o.paymentStatus === 'paid' ? 'text-[#166534]' : 'text-[#92400E]'}`}>
                        {o.paymentStatus === 'paid' ? 'PAID' : o.payment === 'online' ? 'ONLINE PAYMENT PENDING' : o.payment === 'table' ? 'Bill at the table' : 'Collect at the counter'}
                      </p>
                      <ul className="my-3 border-y border-dashed border-[#1C1712]/30 py-2 space-y-1">
                        {o.items.map((i) => <li key={i.id}><span className="font-mono font-medium">{i.qty} ×</span> {i.name}</li>)}
                      </ul>
                      {o.note && <p className="text-sm font-medium mb-3">Note: {o.note}</p>}
                      <div className="grid gap-2">
                        <button className="btn btn-sm w-full bg-[#1C1712] text-[#F6F0E4] hover:bg-black" onClick={() => setStatus(o.id, NEXT_STATUS[status])}>
                          {status === 'placed' ? 'Accept & start cooking' : action}
                        </button>
                        {canReject && (
                          <button
                            className="btn-ghost btn-sm w-full text-[#9F2D22] hover:bg-[#9F2D22]/10"
                            onClick={() => window.confirm('Reject this order and return reserved stock to the menu?') && setStatus(o.id, 'cancelled')}
                          >
                            Reject order
                          </button>
                        )}
                        {canMarkPaid && (
                          <button
                            className="btn-secondary btn-sm w-full"
                            onClick={async () => {
                              if (await markOrderPaid(o.id)) toast.success(`Payment for order ${shortId(o.id)} recorded.`)
                            }}
                          >
                            Mark payment paid
                          </button>
                        )}
                        {status === 'placed' && o.paymentStatus === 'paid' && (
                          <p className="text-xs text-[#694D28]">Paid online orders need a Razorpay refund before they can be rejected.</p>
                        )}
                      </div>
                    </li>
                  )
                })}
                {!list.length && <li className="text-sm text-restro-text-muted px-1 py-6 text-center">No tickets here.</li>}
              </ul>
            </section>
          )
        })}
        </div>
      )}
    </>
  )
}
