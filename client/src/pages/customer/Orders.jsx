import { useState } from 'react'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, ACTIVE } from '@features/store'
import { PageHeader, EmptyState } from '@components/ui/kit'
import OrderRow from '@features/orders/OrderRow'
import { DEMO_MODE } from '@services/config'
import { getGuestDiningContext } from '@features/guestDining'

const TABS = {
  All: () => true,
  'In progress': (o) => ACTIVE.includes(o.status) || o.status === 'pending_payment',
  Finished: (o) => !ACTIVE.includes(o.status) && o.status !== 'pending_payment',
}

export default function CustomerOrders() {
  const { user, guestSession } = useAuth()
  const [tab, setTab] = useState('All')
  const allOrders = useRestaurant((s) => s.orders)
  const guestDining = !user && getGuestDiningContext()
  const orders = allOrders
    .filter((o) => user ? o.customerId === user.email : !DEMO_MODE || o.guestSessionId === guestSession?.id)
    .filter((o) => user || !guestDining || o.restaurantSlug === guestDining.slug)
    .filter(TABS[tab])
  return (
    <>
      <PageHeader title="My orders" text={user ? undefined : 'Your guest orders are saved in this browser. No account is needed.'} />
      <div className="flex gap-2 mb-5">
        {Object.keys(TABS).map((t) => <button key={t} className={`chip ${tab === t ? 'chip-on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {orders.length
        ? <div className="space-y-3">{orders.map((o) => <OrderRow key={o.id} order={o} />)}</div>
        : <EmptyState title="Nothing here yet" text="Orders you place show up in this list." to="/restaurants" action="Find a restaurant" />}
    </>
  )
}
