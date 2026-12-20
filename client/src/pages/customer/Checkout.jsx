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
import { normalizeCustomerPhone, validateCustomerName } from '@utils/customer'

export default function Checkout() {
  const navigate = useNavigate()
  const { user, guestSession } = useAuth()
  const { cart, menu, tables, setTable, setOrderType, placeOrder, restaurant } = useRestaurant()
  const [note, setNote] = useState(user?.diet ? `Diet: ${user.diet}` : '')
  const [customerName, setCustomerName] = useState(user?.name || '')
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '')
  const methods = restaurant.paymentMethods || {
    online: Boolean(restaurant.onlinePayments),
    upiWhatsapp: false,
    counter: true,
  }
  const canPayOnline = Boolean(restaurant.onlinePayments) && Boolean(methods.online)
  const canPayUpi = Boolean(methods.upiWhatsapp)
  const canPayCounter = Boolean(methods.counter)
  const defaultPayment = canPayOnline ? 'online' : canPayUpi ? 'upi_whatsapp' : 'counter'
  const [payment, setPayment] = useState(defaultPayment)
  const [errors, setErrors] = useState({})
  const [done, setDone] = useState(null)
  const [sending, setSending] = useState(false)
  const lines = cartLines(cart, menu).filter((l) => l.available)
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const takeaway = cart.type === 'takeaway'
  const availableOptions = [
    ...(canPayOnline ? [['online', 'Pay online now (Razorpay: UPI, cards, netbanking)']] : []),
    ...(canPayUpi ? [['upi_whatsapp', 'UPI + WhatsApp (pay & confirm with staff)']] : []),
    ...(canPayCounter ? [['counter', 'Pay at the counter']] : []),
    ...(canPayCounter && !takeaway ? [['table', 'Ask for the bill at the table']] : []),
  ]
  const chosen = availableOptions.some(([v]) => v === payment)
    ? payment
    : availableOptions[0]?.[0] || 'counter'
  const online = chosen === 'online'
  const upiWhatsapp = chosen === 'upi_whatsapp'

  if (done) return <Navigate to={`/customer/orders/${done}`} replace />
  if (!lines.length && !sending) return <Navigate to="/customer/cart" replace />

  const submit = async (e) => {
    e.preventDefault()
    if (sending) return
    const nextErrors = {}
    if (!takeaway && !cart.tableId) nextErrors.table = 'Choose the table you are sitting at.'
    const validName = validateCustomerName(customerName)
    if (!validName) nextErrors.customerName = 'Enter your name (2 to 60 characters).'
    const normalizedPhone = normalizeCustomerPhone(customerPhone)
    if (!normalizedPhone) nextErrors.customerPhone = 'Enter a 10-digit Indian number or +country phone number.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSending(true)
    const order = await placeOrder({
      type: cart.type,
      tableId: takeaway ? null : cart.tableId,
      tableToken: takeaway ? null : cart.tableToken,
      note: note.trim(),
      payment: chosen,
      customerId: user?.email,
      customerName: validName,
      customerPhone: normalizedPhone,
      guestSessionId: guestSession?.id,
    })
    if (!order) return setSending(false)
    if (online) {
      // The money goes to this restaurant's own Razorpay account. If the guest closes the window,
      // the order stays "awaiting payment" and can be paid or cancelled from the order page.
      const paid = await payForOrder(
        { id: order.id, restaurantSlug: restaurant.slug, restaurantName: restaurant.name },
        { name: validName, email: user?.email },
        order.trackingToken,
      )
      if (paid) toast.success(`Paid ${inr(total)} to ${restaurant.name}`)
    } else if (upiWhatsapp) {
      toast.success('Order placed — follow the UPI instructions to complete payment')
    } else {
      toast.success('Order sent to the kitchen')
    }
    setDone(order.id)
    navigate(`/customer/orders/${order.id}`, { replace: true })
  }

  return (
    <>
      <PageHeader title="Checkout" text={`Review your order from ${restaurant.name || 'the restaurant'} and place it.`} />
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="panel p-6 space-y-7">
          <div>
            <p className="label">How would you like to eat?</p>
            <div className="grid grid-cols-2 gap-3">
              {[['dine-in', 'Dine in', 'At your table', Armchair], ['takeaway', 'Takeaway', 'Collect at the counter', ShoppingBag]].map(([v, label, sub, Icon]) => (
                <button
                  type="button"
                  key={v}
                  aria-pressed={cart.type === v}
                  onClick={() => { setOrderType(v); setErrors((er) => ({ ...er, table: '' })) }}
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
                    onClick={() => { setTable(t.id); setErrors((er) => ({ ...er, table: '' })) }}
                    className={`chip font-mono ${cart.tableId === t.id ? 'chip-on' : ''}`}
                    title={`Seats ${t.seats}`}
                  >
                    T{t.id}
                  </button>
                ))}
              </div>
              {errors.table && <p className="text-restro-error text-sm mt-2" role="alert">{errors.table}</p>}
            </div>
          )}
          <div className="space-y-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="customer-name" error={errors.customerName}>
                <input
                  id="customer-name"
                  className="input"
                  minLength={2}
                  maxLength={60}
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </Field>
              <Field label="Phone number" id="customer-phone" error={errors.customerPhone}>
                <input
                  id="customer-phone"
                  className="input font-mono"
                  type="tel"
                  maxLength={30}
                  required
                  placeholder="+919876543210 or 9876543210"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </Field>
            </div>
            <p className="text-xs text-restro-text-muted">Used only for this order and receipt.</p>
          </div>
          <Field label="Special cooking instructions (optional)" id="note">
            <textarea id="note" className="input" rows="3" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {availableOptions.length > 0 && (
            <fieldset>
              <legend className="label">Payment</legend>
              {availableOptions.map(([v, l]) => (
                <label key={v} className="flex items-center gap-3 py-1.5">
                  <input type="radio" name="pay" checked={chosen === v} onChange={() => setPayment(v)} className="accent-restro-gold" />
                  {l}
                </label>
              ))}
              <p className="text-xs text-restro-text-muted mt-2">
                {online
                  ? `Online payments go straight to ${restaurant.name || 'the restaurant'} through Razorpay. We never see your card details.`
                  : upiWhatsapp
                    ? `Pay via your UPI app and message ${restaurant.name || 'the restaurant'} on WhatsApp so staff can confirm your order.`
                    : DEMO_MODE ? 'The demo never asks for card details.' : 'This restaurant takes payment directly. We never ask for card details here.'}
              </p>
            </fieldset>
          )}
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
          <button disabled={sending} className="btn-primary w-full mt-6">
            {sending
              ? (online ? 'Opening payment…' : 'Sending…')
              : online
                ? `Pay ${inr(total)} and send`
                : upiWhatsapp
                  ? `Place order (${inr(total)})`
                  : 'Send order'}
          </button>
        </div>
      </form>
    </>
  )
}
