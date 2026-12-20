import { Link } from 'react-router-dom'
import { useRestaurant, cartLines } from '@features/store'
import { PageHeader, EmptyState } from '@components/ui/kit'
import Plate from '@components/ui/Plate'
import { Stepper } from '@features/menu/MenuView'
import { inr } from '@utils/format'
import { useMenuPath } from '@features/shops'

export default function Cart() {
  const { cart, menu } = useRestaurant()
  const menuPath = useMenuPath()
  const lines = cartLines(cart, menu)
  const total = lines.filter((l) => l.available).reduce((s, l) => s + l.price * l.qty, 0)
  if (!lines.length) return <EmptyState title="Your cart is empty" text="Add a few dishes and they will wait here." to={menuPath} action="Open the menu" />
  return (
    <>
      <PageHeader title="Cart" text={cart.type === 'takeaway' ? 'For takeaway' : cart.tableToken ? `Dine in · Table ${cart.tableId} (automatically detected)` : 'Scan a table QR code to dine in, or choose takeaway at checkout.'} />
      <ul className="panel divide-y divide-restro-border">
        {lines.map((l) => (
          <li key={l.id} className="p-4 flex flex-wrap items-center gap-4">
            <Plate item={l} className="w-16 h-16" />
            <div className="flex-1 min-w-[140px]">
              <p className="font-display font-semibold">{l.name}</p>
              <p className="text-sm text-restro-text-secondary">{l.available ? `${inr(l.price)} each` : 'Sold out. It will not be ordered.'}</p>
            </div>
            <Stepper id={l.id} name={l.name} qty={l.qty} stock={l.stock} />
            <span className="font-mono w-20 text-right">{inr(l.price * l.qty)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-4 mt-6">
        <p className="font-display text-heading-lg">Total <span className="font-mono">{inr(total)}</span></p>
        <div className="flex gap-3">
          <Link to={menuPath} className="btn-secondary">Add more</Link>
          {total > 0 && <Link to="/customer/checkout" className="btn-primary">Go to checkout</Link>}
        </div>
      </div>
    </>
  )
}
