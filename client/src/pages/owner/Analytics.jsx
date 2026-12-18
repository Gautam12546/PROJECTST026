import { DEMO_MODE } from '@services/config'
import Bars from '@features/charts/Bars'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { SALES_BY_DAY, SALES_BY_HOUR, TOP_DISHES } from '@features/demoData'
import { inr } from '@utils/format'
import { Stat } from './Dashboard'

export default function OwnerAnalytics() {
  const orders = useRestaurant((s) => s.shopOrders)
  const served = orders.filter((o) => o.status === 'served')
  const rated = orders.filter((o) => o.rating)
  const revenue = served.reduce((s, o) => s + o.total, 0)
  return (
    <>
      <PageHeader
        title="Analytics"
        text={
          DEMO_MODE
            ? 'Charts show sample history. Totals use this browser’s orders.'
            : 'Served orders and ratings from the latest 500 orders.'
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Served revenue" value={inr(revenue)} />
        <Stat label="Average order" value={served.length ? inr(revenue / served.length) : 'No data'} />
        <Stat
          label="Average rating"
          value={
            rated.length
              ? (rated.reduce((s, o) => s + o.rating, 0) / rated.length).toFixed(1)
              : 'No ratings'
          }
        />
      </div>
      {DEMO_MODE ? (
        <div className="grid gap-4 mt-4 xl:grid-cols-2">
          <Bars
            title="Revenue by day"
            note="Sample week"
            data={SALES_BY_DAY}
            dataKey="revenue"
            format={inr}
          />
          <Bars
            title="Revenue by hour"
            note="Sample day"
            data={SALES_BY_HOUR}
            dataKey="revenue"
            format={inr}
          />
          <Bars
            title="Plates sold"
            note="Sample week, top six dishes"
            data={TOP_DISHES}
            dataKey="sold"
            horizontal
          />
        </div>
      ) : (
        <div className="mt-5">
          <Bars
            title="Plates sold"
            note="Served orders"
            data={Object.entries(
              served
                .flatMap((o) => o.items)
                .reduce((m, i) => {
                  m[i.name] = (m[i.name] || 0) + i.qty
                  return m
                }, Object.create(null)),
            )
              .map(([label, sold]) => ({ label, sold }))
              .sort((a, b) => b.sold - a.sold)
              .slice(0, 8)}
            dataKey="sold"
            horizontal
          />
        </div>
      )}
    </>
  )
}
