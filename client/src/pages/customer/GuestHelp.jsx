import { useParams } from 'react-router-dom'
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
    </>
  )
}
