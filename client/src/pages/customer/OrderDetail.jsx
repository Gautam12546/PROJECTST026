import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, Star } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, orderPlace } from '@features/store'
import { PageHeader, EmptyState, StatusBadge } from '@components/ui/kit'
import { clock, inr, shortId } from '@utils/format'
import { payForOrder } from '@features/shops'
import { DEMO_MODE } from '@services/config'
import api from '@services/api'
import { getGuestTrackingToken } from '@features/guestOrders'
import { getGuestDiningContext } from '@features/guestDining'

const STAGES = [['placed', 'Order sent'], ['preparing', 'Cooking'], ['ready', 'Ready at the pass'], ['served', 'Served']]

export default function OrderDetail() {
  const { orderId } = useParams()
  const { user, guestSession } = useAuth()
  const { orders, setStatus, updateGuestOrderStatus, rateOrder } = useRestaurant()
  const [stars, setStars] = useState(0)
  const [review, setReview] = useState('')
  const [paying, setPaying] = useState(false)
  const [guestAccess, setGuestAccess] = useState({ verified: false, error: '' })
  const guestDining = !user && getGuestDiningContext()
  const summary = orders.find((o) =>
    o.id === orderId &&
    (user || !guestDining || o.restaurantSlug === guestDining.slug) &&
    (user ? o.customerId === user.email : !DEMO_MODE || o.guestSessionId === guestSession?.id),
  )
  const accountOrder = user ? orders.find((o) => o.id === orderId && o.customerId === user.email) : null
  useEffect(() => {
    if (user || DEMO_MODE || !guestSession || !summary?.restaurantSlug) return
    const trackingToken = getGuestTrackingToken(orderId)
    if (!trackingToken) {
      setGuestAccess({ verified: false, error: 'This browser does not have the secure tracking token for this order.' })
      return
    }
    let active = true
    setGuestAccess({ verified: false, error: '' })
    api
      .get(`/restaurants/${summary.restaurantSlug}/orders/${orderId}`, {
        headers: { 'X-Order-Tracking-Token': trackingToken },
      })
      .then(() => active && setGuestAccess({ verified: true, error: '' }))
      .catch((e) => active && setGuestAccess({ verified: false, error: e.message }))
    return () => {
      active = false
    }
  }, [user, guestSession, orderId, summary?.restaurantSlug])
  const order = user ? accountOrder : DEMO_MODE ? summary : guestAccess.verified ? summary : null
  if (!order) {
    if (!user && guestSession && summary && !guestAccess.error)
      return <p className="panel p-6 text-sm text-restro-text-secondary" role="status">Verifying your secure order link…</p>
    return <EmptyState title="Order not found" text={guestAccess.error || 'It may belong to another account or browser.'} to="/customer/orders" action="Back to my orders" />
  }
  const trackingToken = !user && !DEMO_MODE ? getGuestTrackingToken(order.id) : null
  const receiptDate = new Date(order.createdAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const pay = async () => {
    setPaying(true)
    await payForOrder(order, { name: user?.name || order.customerName, email: user?.email }, trackingToken)
    setPaying(false)
  }
  const cancel = async () => {
    const result = user || DEMO_MODE
      ? await setStatus(order.id, 'cancelled')
      : await updateGuestOrderStatus(order.restaurantSlug, order.id, 'cancelled', trackingToken)
    if (result === false) return
    toast.success('Order cancelled')
  }
  const stage = STAGES.findIndex(([s]) => s === order.status)

  return (
    <>
      <PageHeader title={`Order ${shortId(order.id)}`} text={`${orderPlace(order)}, sent at ${clock(order.createdAt)}`}>
        <div className="flex items-center gap-3 print:hidden">
          <StatusBadge status={order.status} />
          <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>Print / Save receipt</button>
        </div>
      </PageHeader>

      {order.status === 'pending_payment' && (
        <section className="panel p-6 border-restro-gold/40 print:hidden" aria-label="Payment needed">
          <h2 className="font-display text-heading-md">Payment needed</h2>
          <p className="text-restro-text-secondary mt-1">
            Pay {inr(order.total)} to {order.restaurantName || 'the restaurant'} and your order goes straight to their kitchen. It has not been sent yet.
          </p>
          <div className="flex flex-wrap gap-3 mt-5">
            <button className="btn-primary" disabled={paying} onClick={pay}>{paying ? 'Opening payment…' : `Pay ${inr(order.total)}`}</button>
            <button className="btn-secondary" disabled={paying} onClick={cancel}>Cancel order</button>
          </div>
        </section>
      )}

      {order.status !== 'cancelled' && order.status !== 'pending_payment' && (
        <ol className="panel p-6 grid sm:grid-cols-4 gap-4 print:hidden" aria-label="Order progress">
          {STAGES.map(([key, label], i) => (
            <li key={key} aria-current={i === stage ? 'step' : undefined}>
              <div className={`h-1.5 rounded-full ${i <= stage ? 'bg-restro-gold' : 'bg-restro-border'}`} />
              <p className={`mt-2 text-sm flex items-center gap-1.5 ${i <= stage ? 'text-restro-text-primary' : 'text-restro-text-muted'}`}>
                {i < stage && <Check className="w-4 h-4 text-restro-success" aria-hidden="true" />}{label}
              </p>
            </li>
          ))}
        </ol>
      )}
      {DEMO_MODE && stage >= 0 && stage < 3 && (
        <p className="text-sm text-restro-text-muted mt-3">To move this order along, sign in as the demo owner and open the kitchen board.</p>
      )}

      <div className="panel p-6 mt-6">
        <header className="border-b border-restro-border pb-4 mb-4">
          <p className="font-display text-heading-md">{order.restaurantName}</p>
          <p className="text-sm text-restro-text-secondary mt-1">Order {order.id} · {orderPlace(order)} · {receiptDate}</p>
        </header>
        <ul className="space-y-2">
          {order.items.map((i) => <li key={i.id} className="flex justify-between"><span>{i.qty} × {i.name}</span><span className="font-mono">{inr(i.qty * i.price)}</span></li>)}
        </ul>
        <div className="flex justify-between border-t border-restro-border mt-4 pt-4 font-semibold"><span>Total</span><span className="font-mono">{inr(order.total)}</span></div>
        {order.note && <p className="text-sm text-restro-text-secondary mt-3">Note: {order.note}</p>}
        <p className="text-sm text-restro-text-secondary mt-3">
          Payment: {order.paymentStatus === 'paid' ? 'Paid online' : order.payment === 'online' ? 'Awaiting online payment' : order.payment === 'table' ? 'Pay at the table' : 'Cash at the counter'}
        </p>
      </div>

      {order.status === 'placed' && order.paymentStatus === 'paid' && (
        <p className="text-sm text-restro-text-secondary mt-6 print:hidden">Paid online. To cancel or get a refund, ask the restaurant.</p>
      )}
      {order.status === 'placed' && order.paymentStatus !== 'paid' && (
        <button className="btn-secondary mt-6 print:hidden" onClick={cancel}>Cancel order</button>
      )}
      {user && order.status === 'served' && (
        <div className="panel p-6 mt-6">
          <h2 className="font-display text-heading-md">{order.rating ? 'Thank you for your review' : 'How was it?'}</h2>
          <div className="flex gap-1 mt-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" disabled={!!order.rating} onClick={() => setStars(n)} aria-label={`${n} out of 5`} aria-pressed={(order.rating || stars) === n} className="p-1">
                <Star className={`w-8 h-8 ${n <= (order.rating || stars) ? 'text-restro-gold fill-restro-gold' : 'text-restro-text-muted'}`} />
              </button>
            ))}
          </div>
          {order.rating ? (
            order.review && <p className="text-restro-text-secondary mt-3">“{order.review}”</p>
          ) : (
            <form
              className="mt-4 space-y-3"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!stars) return toast.error('Choose a star rating first.')
                if ((await rateOrder(order.id, stars, review.trim())) === false) return
                toast.success('Thank you. Your review is saved.')
              }}
            >
              <label htmlFor="review" className="label">Tell others about your meal (optional)</label>
              <textarea id="review" rows="3" maxLength={400} className="input" value={review} onChange={(e) => setReview(e.target.value)} placeholder="What did you enjoy most?" />
              <p className="text-xs text-restro-text-muted">Your first name and last initial are shown with a written review.</p>
              <button className="btn-primary">Submit review</button>
            </form>
          )}
        </div>
      )}
    </>
  )
}
