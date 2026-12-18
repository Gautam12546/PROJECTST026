import { Link } from 'react-router-dom'
import { StatusBadge } from '@components/ui/kit'
import { clock, inr, shortId } from '@utils/format'
import { orderPlace } from '@features/store'

export default function OrderRow({ order }) {
  return (
    <Link to={`/customer/orders/${order.id}`} className="panel p-4 flex flex-wrap items-center justify-between gap-3 hover:border-restro-gold/60 transition-colors">
      <div className="min-w-0">
        <p className="font-display font-semibold">{order.restaurantName ? `${order.restaurantName} · ` : ''}{orderPlace(order)} <span className="font-mono text-sm text-restro-text-muted">{shortId(order.id)}</span></p>
        <p className="text-sm text-restro-text-secondary truncate">{order.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>
      </div>
      <div className="flex items-center gap-4">
        <span className="text-sm text-restro-text-muted">{clock(order.createdAt)}</span>
        <span className="font-mono">{inr(order.total)}</span>
        <StatusBadge status={order.status} />
      </div>
    </Link>
  )
}
