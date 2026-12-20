import MenuView from '@features/menu/MenuView'
import { useRestaurant } from '@features/store'
import { useSEO } from '@utils/seo'

export default function RestaurantMenu() {
  const { restaurant, cart } = useRestaurant()
  useSEO({ title: `Menu | ${restaurant.name}` })
  return (
    <MenuView
      tableId={cart.type === 'dine-in' ? cart.tableId : null}
      tableToken={cart.type === 'dine-in' ? cart.tableToken : null}
    />
  )
}
