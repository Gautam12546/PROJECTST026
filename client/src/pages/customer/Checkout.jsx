import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Armchair, Banknote, CreditCard, ShoppingBag } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, cartLines } from '@features/store'
import { PageHeader, Field } from '@components/ui/kit'
import { inr } from '@utils/format'
import { payForOrder } from '@features/shops'
import { DEMO_MODE } from '@services/config'
import { getGuestTrackingToken } from '@features/guestOrders'

const pendingKey = (guestId, slug) => `restro:pending-online:${guestId || 'account'}:${slug}`

export default function Checkout() {
  const navigate = useNavigate()
  const { user, guestSession } = useAuth()
  const {
    cart,
    menu,
    orders,
    ready,
    clearCart,
    setOrderType,
    placeOrder,
    restaurant,
  } = useRestaurant()
  const [note, setNote] = useState(user?.diet ? `Diet: ${user.diet}` : '')
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [payment, setPayment] = useState(restaurant.onlinePayments && !restaurant.counterPayments ? 'online' : 'counter')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingOrder, setPendingOrder] = useState(null)
  const [pendingOrderId, setPendingOrderId] = useState(() => {
    try {
      return sessionStorage.getItem(pendingKey(guestSession?.id, restaurant.slug)) || ''
    } catch {
      return ''
    }
  })

  const lines = cartLines(cart, menu).filter((line) => line.available)
  const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0)
  const checkoutType = pendingOrder?.type || cart.type
  const takeaway = checkoutType === 'takeaway'
  const displayedLines = pendingOrder?.items || lines
  const displayedTotal = pendingOrder?.total ?? total
  const canPayOnline = Boolean(restaurant.onlinePayments)
  const canPayCounter = restaurant.counterPayments !== false
  const online = canPayOnline && payment === 'online'
  const dineInReady = takeaway || Boolean(pendingOrder ? pendingOrder.tableId : cart.tableId && cart.tableToken)
  const payable = canPayOnline || canPayCounter

  useEffect(() => {
    if (!pendingOrderId) return
    const stored = orders.find((order) => order.id === pendingOrderId)
    if (stored) {
      setPendingOrder(stored)
      setPayment('online')
      return
    }
    if (ready) {
      setPendingOrderId('')
      try {
        sessionStorage.removeItem(pendingKey(guestSession?.id, restaurant.slug))
      } catch {
        // The current page can still retry while it remains open.
      }
    }
  }, [guestSession?.id, orders, pendingOrderId, ready, restaurant.slug])

  useEffect(() => {
    if (pendingOrder?.status !== 'placed' || pendingOrder.paymentStatus !== 'paid') return
    clearCart()
    setPendingOrder(null)
    setPendingOrderId('')
    try {
      sessionStorage.removeItem(pendingKey(guestSession?.id, restaurant.slug))
    } catch {
      // The order has already been paid and no longer needs a retry marker.
    }
  }, [clearCart, guestSession?.id, pendingOrder, restaurant.slug])

  if (!lines.length && !sending) return <Navigate to="/customer/cart" replace />
  if (pendingOrder?.status === 'placed' && pendingOrder.paymentStatus === 'paid')
    return <Navigate to={`/customer/orders/${pendingOrder.id}`} replace />

  const setPending = (order) => {
    setPendingOrder(order)
    setPendingOrderId(order.id)
    try {
      sessionStorage.setItem(pendingKey(guestSession?.id, restaurant.slug), order.id)
    } catch {
      // The order can still be retried while the checkout remains open.
    }
  }

  const clearPending = () => {
    setPendingOrder(null)
    setPendingOrderId('')
    try {
      sessionStorage.removeItem(pendingKey(guestSession?.id, restaurant.slug))
    } catch {
      // Nothing else depends on session storage.
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (sending) return
    if (!dineInReady) {
      setError('Scan a valid table QR code before placing a dine-in order, or choose Takeaway.')
      return
    }
    if (!payable) {
      setError('This restaurant is not accepting orders right now. Please contact the restaurant.')
      return
    }
    if (!user && !guestName.trim()) {
      setError('Enter your name to continue.')
      return
    }
    if (pendingOrder && !online) {
      setError('An online payment is still pending for this order. Retry that payment before starting another order.')
      return
    }

    setError('')
    setSending(true)
    try {
      if (online) {
        let order = pendingOrder
        if (!order) {
          order = await placeOrder({
            type: cart.type,
            tableId: takeaway ? null : cart.tableId,
            tableToken: takeaway ? null : cart.tableToken,
            note: note.trim(),
            payment: 'online',
            customerName: user?.name || guestName.trim(),
            customerPhone: user?.phone || guestPhone.trim(),
          })
          if (!order) {
            setError('We could not create the order. Please check your cart and try again.')
            return
          }
          order = {
            ...order,
            restaurantSlug: restaurant.slug,
            restaurantName: restaurant.name,
            type: cart.type,
            tableId: takeaway ? null : cart.tableId,
            items: lines.map(({ id, name, price, qty }) => ({ id, name, price, qty })),
            total,
            status: 'pending_payment',
            paymentStatus: 'unpaid',
          }
          setPending(order)
        }

        const paid = await payForOrder(
          { ...order, restaurantSlug: restaurant.slug, restaurantName: restaurant.name },
          { name: user?.name || guestName.trim(), email: user?.email },
          getGuestTrackingToken(order.id),
        )
        if (!paid) {
          setError('Payment could not be completed. Your cart is saved; retry payment to place this order.')
          return
        }
        clearCart()
        clearPending()
        toast.success(`Payment successful — your order is with ${restaurant.name}.`)
        navigate(`/customer/orders/${order.id}`, { replace: true })
        return
      }

      const order = await placeOrder({
        type: cart.type,
        tableId: takeaway ? null : cart.tableId,
        tableToken: takeaway ? null : cart.tableToken,
        note: note.trim(),
        payment: 'counter',
        customerName: user?.name || guestName.trim(),
        customerPhone: user?.phone || guestPhone.trim(),
      })
      if (!order) {
        setError('We could not create the order. Please check your cart and try again.')
        return
      }
      toast.success('Order sent to the kitchen. Pay at the counter when you collect.')
      navigate(`/customer/orders/${order.id}`, { replace: true })
    } catch (e) {
      setError(e.message || 'Could not place your order. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <PageHeader title="Checkout" text={`Review your order from ${restaurant.name || 'the restaurant'} before placing it.`} />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="panel p-6 space-y-7">
          <div>
            <p className="label">Dining type</p>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['dine-in', 'Dine in', 'At your table', Armchair],
                ['takeaway', 'Takeaway', 'Collect at the counter', ShoppingBag],
              ].map(([value, label, description, Icon]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={cart.type === value}
                  disabled={Boolean(pendingOrder)}
                  onClick={() => { setOrderType(value); setError('') }}
                  className={`text-left rounded-xl border p-4 transition-colors disabled:opacity-60 ${cart.type === value ? 'border-restro-gold bg-restro-gold/10' : 'border-restro-border hover:border-restro-gold/50'}`}
                >
                  <Icon size={20} className="text-restro-gold" aria-hidden="true" />
                  <p className="font-display text-lg font-semibold mt-2">{label}</p>
                  <p className="text-xs text-restro-text-muted">{description}</p>
                </button>
              ))}
            </div>
            {!takeaway && (
              <p className="mt-3 flex items-center gap-2 text-sm text-restro-text-secondary" role="status">
                <Armchair size={16} className="text-restro-gold" aria-hidden="true" />
                {cart.tableToken
                  ? <>Table: <strong className="text-restro-text-primary">Table {pendingOrder?.tableId || cart.tableId} (automatically detected)</strong></>
                  : pendingOrder?.tableId
                    ? <>Table: <strong className="text-restro-text-primary">Table {pendingOrder.tableId} (automatically detected)</strong></>
                  : 'Scan a valid table QR code before placing a dine-in order.'}
              </p>
            )}
            {takeaway && <p className="mt-3 text-sm text-restro-text-secondary">Please collect your takeaway order from the counter.</p>}
          </div>

          <section aria-labelledby="checkout-items-heading">
            <h2 id="checkout-items-heading" className="label">Your items</h2>
            <ul className="space-y-2">
              {displayedLines.map((line) => (
                <li key={line.id} className="flex justify-between gap-3 text-sm">
                  <span>{line.qty} × {line.name}</span>
                  <span className="font-mono">{inr(line.qty * line.price)}</span>
                </li>
              ))}
            </ul>
          </section>

          <Field label="Special cooking instructions (optional)" id="note">
            <textarea id="note" className="input" rows="3" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          {!user && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="guest-name">
                <input id="guest-name" className="input" maxLength={80} required value={guestName} onChange={(event) => setGuestName(event.target.value)} />
              </Field>
              <Field label="Phone (optional)" id="guest-phone">
                <input id="guest-phone" className="input" type="tel" maxLength={30} value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} />
              </Field>
            </div>
          )}

          <fieldset>
            <legend className="label">Payment method</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {canPayOnline && (
                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${payment === 'online' ? 'border-restro-gold bg-restro-gold/10' : 'border-restro-border'}`}>
                  <input type="radio" name="payment" value="online" checked={payment === 'online'} disabled={Boolean(pendingOrder)} onChange={() => setPayment('online')} className="mt-1 accent-restro-gold" />
                  <CreditCard className="mt-0.5 shrink-0 text-restro-gold" size={20} aria-hidden="true" />
                  <span><strong className="block">Pay online</strong><span className="text-xs text-restro-text-muted">UPI, cards, net banking and supported wallets</span></span>
                </label>
              )}
              {canPayCounter && (
                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${payment === 'counter' ? 'border-restro-gold bg-restro-gold/10' : 'border-restro-border'}`}>
                  <input type="radio" name="payment" value="counter" checked={payment === 'counter'} disabled={Boolean(pendingOrder)} onChange={() => setPayment('counter')} className="mt-1 accent-restro-gold" />
                  <Banknote className="mt-0.5 shrink-0 text-restro-gold" size={20} aria-hidden="true" />
                  <span><strong className="block">Pay at counter</strong><span className="text-xs text-restro-text-muted">Pay directly to restaurant staff</span></span>
                </label>
              )}
            </div>
            {online && <p className="mt-3 text-xs text-restro-text-muted">Secure checkout by Razorpay. Payment is processed by {restaurant.name}’s connected account.</p>}
            {!payable && <p className="mt-3 text-sm text-restro-error" role="alert">This restaurant has no available payment method right now.</p>}
            {pendingOrder && <p className="mt-3 text-xs text-restro-text-muted">This order is awaiting payment. Retry checkout to avoid creating a duplicate order.</p>}
          </fieldset>
          {error && <p className="text-sm text-restro-error" role="alert">{error}</p>}
        </div>

        <aside className="panel p-6 self-start lg:sticky lg:top-24">
          <h2 className="font-display text-heading-md mb-4">Bill summary</h2>
          <div className="flex justify-between text-sm">
            <span>Items subtotal</span>
            <span className="font-mono">{inr(displayedTotal)}</span>
          </div>
          <div className="flex justify-between border-t border-restro-border mt-4 pt-4 font-semibold text-lg">
            <span>Grand total</span>
            <span className="font-mono text-restro-gold">{inr(displayedTotal)}</span>
          </div>
          <button
            disabled={sending || !payable || !dineInReady || (!user && !guestName.trim()) || Boolean(pendingOrder && !online)}
            className="btn-primary w-full mt-6"
          >
            {sending
              ? online ? 'Processing payment…' : 'Sending order…'
              : online
                ? `${pendingOrder ? 'Retry payment' : 'Pay'} ${inr(displayedTotal)} & Place Order`
                : `Place Order — ${inr(displayedTotal)}`}
          </button>
          {DEMO_MODE && <p className="mt-3 text-xs text-restro-text-muted">Demo checkout only; no real payment is made.</p>}
        </aside>
      </form>
    </>
  )
}
