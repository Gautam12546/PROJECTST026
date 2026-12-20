import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Armchair, ShoppingBag } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, cartLines } from '@features/store'
import { PageHeader, Field } from '@components/ui/kit'
import { inr } from '@utils/format'
import { payForOrder } from '@features/shops'
import { DEMO_MODE } from '@services/config'

export default function Checkout() {
  const navigate = useNavigate()
  const { user, guestSession } = useAuth()
  const { cart, menu, tables, setTable, setOrderType, placeOrder, restaurant } = useRestaurant()
  const [note, setNote] = useState(user?.diet ? `Diet: ${user.diet}` : '')
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [payment, setPayment] = useState('counter')
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const [sending, setSending] = useState(false)
  const lines = cartLines(cart, menu).filter((l) => l.available)
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const takeaway = cart.type === 'takeaway'
  const canPayOnline = Boolean(restaurant.onlinePayments)
  const online = canPayOnline && payment === 'online'
  const chosen = takeaway && payment === 'table' ? 'counter' : payment

  if (done) return <Navigate to={`/customer/orders/${done}`} replace />
  if (!lines.length && !sending) return <Navigate to="/customer/cart" replace />

  const submit = async (e) => {
    e.preventDefault()
    if (sending) return
    if (!takeaway && !cart.tableId) return setError('Choose the table you are sitting at.')
    setSending(true)
    const order = await placeOrder({
      type: cart.type,
      tableId: takeaway ? null : cart.tableId,
      tableToken: takeaway ? null : cart.tableToken,
      note: note.trim(),
      payment: online ? 'online' : takeaway ? 'counter' : payment,
      customerId: user?.email,
      customerName: user?.name || guestName.trim(),
      customerPhone: user?.phone || guestPhone.trim(),
      guestSessionId: guestSession?.id,
    })
    if (!order) return setSending(false)
    if (online) {
      // The money goes to this restaurant's own Razorpay account. If the guest closes the window,
      // the order stays "awaiting payment" and can be paid or cancelled from the order page.
      const paid = await payForOrder(
        { id: order.id, restaurantSlug: restaurant.slug, restaurantName: restaurant.name },
        { name: user?.name || guestName.trim(), email: user?.email },
        order.trackingToken,
      )
      if (paid) toast.success(`Paid ${inr(total)} to ${restaurant.name}`)
    } else toast.success('Order sent to the kitchen')
    setDone(order.id)
    navigate(`/customer/orders/${order.id}`, { replace: true })
  }

  return (
    <>
      <PageHeader title="Checkout" text={`Review your order from ${restaurant.name || 'the restaurant'} and send it to the kitchen.`} />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="panel p-6 space-y-7">
          <div>
            <p className="label">How would you like to eat?</p>
            <div className="grid grid-cols-2 gap-3">
              {[['dine-in', 'Dine in', 'At your table', Armchair], ['takeaway', 'Takeaway', 'Collect at the counter', ShoppingBag]].map(([v, label, sub, Icon]) => (
                <button
                  type="button"
                  key={v}
                  aria-pressed={cart.type === v}
                  onClick={() => { setOrderType(v); setError('') }}
                  className={`text-left rounded-xl border p-4 transition-colors ${cart.type === v ? 'border-restro-gold bg-restro-gold/10' : 'border-restro-border hover:border-restro-gold/50'}`}
                >
                  <Icon size={20} className="text-restro-gold" aria-hidden="true" />
                  <p className="font-display text-lg font-semibold mt-2">{label}</p>
                  <p className="text-xs text-restro-text-muted">{sub}</p>
                </button>
              ))}
            </div>
          </div>
          {!takeaway && (
            <div>
              <p className="label">Your table</p>
              <div className="flex flex-wrap gap-2">
                {tables.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    aria-pressed={cart.tableId === t.id}
                    onClick={() => { setTable(t.id); setError('') }}
                    className={`chip font-mono ${cart.tableId === t.id ? 'chip-on' : ''}`}
                    title={`Seats ${t.seats}`}
                  >
                    T{t.id}
                  </button>
                ))}
              </div>
              {error && <p className="text-restro-error text-sm mt-2" role="alert">{error}</p>}
            </div>
          )}
          <Field label="Special cooking instructions (optional)" id="note">
            <textarea id="note" className="input" rows="3" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {!user && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="guest-name">
                <input id="guest-name" className="input" maxLength={80} required value={guestName} onChange={(e) => setGuestName(e.target.value)} />
              </Field>
              <Field label="Phone (optional)" id="guest-phone">
                <input id="guest-phone" className="input" type="tel" maxLength={30} value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
              </Field>
            </div>
          )}
          {(!takeaway || canPayOnline) && (
            <fieldset>
              <legend className="label">Payment</legend>
              {[
                ...(canPayOnline ? [['online', 'Pay online now (UPI, cards, netbanking)']] : []),
                ['counter', 'Pay at the counter'],
                ...(takeaway ? [] : [['table', 'Ask for the bill at the table']]),
              ].map(([v, l]) => (
                <label key={v} className="flex items-center gap-3 py-1.5">
                  <input type="radio" name="pay" checked={chosen === v} onChange={() => setPayment(v)} className="accent-restro-gold" />
                  {l}
                </label>
              ))}
              <p className="text-xs text-restro-text-muted mt-2">
                {canPayOnline
                  ? `Online payments go straight to ${restaurant.name || 'the restaurant'} through Razorpay. We never see your card details.`
                  : DEMO_MODE ? 'The demo never asks for card details.' : 'This restaurant takes payment in person. We never ask for card details here.'}
              </p>
            </fieldset>
          )}
          {takeaway && !canPayOnline && <p className="text-sm text-restro-text-secondary">Takeaway orders are paid at the counter when you collect.</p>}
        </div>
        <div className="panel p-6 self-start lg:sticky lg:top-24">
          <h2 className="font-display text-heading-md mb-4">Your order</h2>
          <ul className="space-y-2.5">
            {lines.map((l) => (
              <li key={l.id} className="flex justify-between gap-3">
                <span>{l.qty} × {l.name}</span>
                <span className="font-mono">{inr(l.qty * l.price)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-restro-border mt-5 pt-4 font-semibold text-lg">
            <span>Total</span>
            <span className="font-mono text-restro-gold">{inr(total)}</span>
          </div>
          <button disabled={sending} className="btn-primary w-full mt-6">{sending ? (online ? 'Opening payment…' : 'Sending…') : online ? `Pay ${inr(total)} and send` : 'Send order'}</button>
        </div>
      </form>
    </>
  )
}
