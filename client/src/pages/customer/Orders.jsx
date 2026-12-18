import { useState } from 'react'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, ACTIVE } from '@features/store'
import { PageHeader, EmptyState } from '@components/ui/kit'
import OrderRow from '@features/orders/OrderRow'

const TABS = { All: () => true, 'In progress': (o) => ACTIVE.includes(o.status), Finished: (o) => !ACTIVE.includes(o.status) }

export default function CustomerOrders() {
  const { user } = useAuth()
  const [tab, setTab] = useState('All')
  const orders = useRestaurant((s) => s.orders).filter((o) => o.customerId === user.email && TABS[tab](o))
  return (
    <>
      <PageHeader title="My orders" />
      <div className="flex gap-2 mb-5">
        {Object.keys(TABS).map((t) => <button key={t} className={`chip ${tab === t ? 'chip-on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {orders.length
        ? <div className="space-y-3">{orders.map((o) => <OrderRow key={o.id} order={o} />)}</div>
        : <EmptyState title="Nothing here yet" text="Orders you place show up in this list." to="/restaurants" action="Find a restaurant" />}
    </>
  )
}
