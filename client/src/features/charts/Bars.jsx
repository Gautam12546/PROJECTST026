import { useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'

const INK = 'rgb(var(--secondary))'
const SERIES = '#D4AF6A'

export default function Bars({ title, data, dataKey, format = String, horizontal = false, note }) {
  const [asTable, setAsTable] = useState(false)
  const tick = { fill: INK, fontSize: 12 }
  return (
    <figure className="panel p-5 min-w-0">
      <div className="flex items-start justify-between gap-3 mb-4">
        <figcaption>
          <h2 className="font-display text-heading-sm">{title}</h2>
          {note && <p className="text-xs text-restro-text-muted">{note}</p>}
        </figcaption>
        <button className="chip text-xs" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button>
      </div>
      {asTable ? (
        <div className="h-72 overflow-auto">
          <table className="w-full text-sm">
            <tbody>{data.map((d) => <tr key={d.label} className="border-b border-restro-border"><th scope="row" className="text-left font-normal py-2">{d.label}</th><td className="text-right font-mono">{format(d[dataKey])}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%">
              <CartesianGrid stroke="rgb(var(--line))" vertical={horizontal} horizontal={!horizontal} />
              {horizontal ? (
                <>
                  <XAxis type="number" tick={tick} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="label" width={130} tick={tick} axisLine={false} tickLine={false} />
                </>
              ) : (
                <>
                  <XAxis dataKey="label" tick={tick} axisLine={{ stroke: '#3A2F26' }} tickLine={false} />
                  <YAxis tick={tick} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                </>
              )}
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} formatter={(v) => [format(v), title]}
                contentStyle={{ background: '#1E1813', border: '1px solid #3A2F26', borderRadius: 12 }} labelStyle={{ color: '#F6EFE0' }} itemStyle={{ color: '#F6EFE0' }} />
              <Bar dataKey={dataKey} fill={SERIES} maxBarSize={28} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  )
}
