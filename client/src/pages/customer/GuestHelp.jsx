import { useParams } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { PageHeader } from '@components/ui/kit'
import TableServices from '@features/menu/TableServices'
import { useRestaurant } from '@features/store'
import { getGuestDiningContext } from '@features/guestDining'

export default function GuestHelp() {
  const { tableId: routeTableId } = useParams()
  const restaurant = useRestaurant((s) => s.restaurant)
  const cart = useRestaurant((s) => s.cart)
  const tableId = Number(routeTableId || getGuestDiningContext()?.tableId || cart.tableId)

  return (
    <>
      <PageHeader title="How can we help?" text={`${restaurant.name} · Table ${tableId}`} />
      {tableId ? (
        <TableServices tableId={tableId} />
      ) : (
        <p className="panel p-5 text-sm text-restro-text-secondary">Choose a table QR code to call the restaurant team.</p>
      )}
      <section className="panel p-6 mt-6">
        <div className="flex items-start gap-4">
          <span className="grid place-items-center w-11 h-11 rounded-2xl bg-restro-gold/10 text-restro-gold shrink-0">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-heading-md">Ask Restro AI</h2>
            <p className="text-sm text-restro-text-secondary mt-1">Ask about this restaurant’s menu, prices, opening hours, or your order.</p>
            <button
              type="button"
              className="btn-primary btn-sm mt-4"
              onClick={() => window.dispatchEvent(new CustomEvent('restro:ask'))}
            >
              Ask a question
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
