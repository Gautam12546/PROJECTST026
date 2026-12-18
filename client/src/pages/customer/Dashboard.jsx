import { Link } from 'react-router-dom'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant, ACTIVE } from '@features/store'
import { PageHeader, EmptyState } from '@components/ui/kit'
import OrderRow from '@features/orders/OrderRow'

export default function CustomerDashboard() {
  const { user } = useAuth()
  const orders = useRestaurant((s) => s.orders).filter((o) => o.customerId === user.email)
  const active = orders.filter((o) => ACTIVE.includes(o.status))
  const past = orders.filter((o) => !ACTIVE.includes(o.status)).slice(0, 3)

  return (
    <>
      <PageHeader title={`Hello, ${user.name}`} text="Your live orders appear here.">
        <Link to="/restaurants" className="btn-primary">Find a restaurant</Link>
      </PageHeader>
      {active.length
        ? <div className="space-y-3">{active.map((o) => <OrderRow key={o.id} order={o} />)}</div>
        : <EmptyState title="No order in progress" text="Choose a restaurant, order from its menu and track it from the kitchen to your table." to="/restaurants" action="Find a restaurant" />}
      {past.length > 0 && (
        <>
          <h2 className="font-display text-heading-md mt-10 mb-3">Recent orders</h2>
          <div className="space-y-3">{past.map((o) => <OrderRow key={o.id} order={o} />)}</div>
        </>
      )}
    </>
  )
}
