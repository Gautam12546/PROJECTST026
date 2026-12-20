import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import MenuView from '@features/menu/MenuView'
import { EmptyState } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { saveGuestDiningContext } from '@features/guestDining'

// Opened by scanning a table's QR code: /r/:slug/table/:tableId
export default function QRMenu() {
  const { tableId } = useParams()
  const slug = useRestaurant((s) => s.restaurant.slug)
  const tables = useRestaurant((s) => s.tables)
  const unavailable = useRestaurant((s) => s.restaurant.acceptingOrders === false)
  const setTable = useRestaurant((s) => s.setTable)
  const table = tables.find((t) => t.id === Number(tableId))

  useEffect(() => {
    if (table) {
      saveGuestDiningContext(slug, table.id)
      setTable(table.id, null)
    }
  }, [slug, table, setTable])

  if (unavailable) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <EmptyState title="Restaurant currently unavailable" text="This restaurant is not accepting orders right now. Please check back later." to="/restaurants" action="Browse restaurants" />
      </div>
    )
  }
  if (!table) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <EmptyState title="This table code is not valid" text="Ask a member of staff for a new code, or open the menu directly." to={`/r/${slug}/menu`} action="Open the menu" />
      </div>
    )
  }
  return <MenuView tableId={table.id} tableToken={null} />
}
