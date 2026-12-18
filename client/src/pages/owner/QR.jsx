import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { Minus, Plus } from 'lucide-react'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { PUBLIC_URL } from '@services/config'

const download = (id) => {
  const svg = document.getElementById(`qr-${id}`)
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `table-${id}.svg` })
  a.click()
  URL.revokeObjectURL(url)
}

export default function OwnerQR() {
  const { slug, name } = useRestaurant((s) => s.restaurant)
  const tables = useRestaurant((s) => s.tables)
  const setTables = useRestaurant((s) => s.setTables)
  const resize = (count) => {
    const next = Math.max(1, Math.min(60, count))
    if (next < tables.length && !window.confirm(`Remove table${tables.length - next > 1 ? 's' : ''} ${next + 1} to ${tables.length}? Their printed QR codes will stop working.`)) return
    setTables(Array.from({ length: next }, (_, i) => tables[i] || { id: i + 1, seats: 4 }))
  }
  const base = PUBLIC_URL || window.location.origin
  return (
    <>
      <PageHeader title="Table QR codes" text={`Each code opens ${name} at that table. Codes point to ${base}. Set VITE_PUBLIC_URL to your live address before printing.`}>
        <div className="flex items-center gap-3 print:hidden">
          <div className="inline-flex items-center gap-2 rounded-xl border border-restro-border px-2 py-1" role="group" aria-label="Number of tables">
            <button className="p-1.5" onClick={() => resize(tables.length - 1)} aria-label="One fewer table"><Minus size={16} /></button>
            <span className="font-mono text-sm w-16 text-center">{tables.length} tables</span>
            <button className="p-1.5" onClick={() => resize(tables.length + 1)} aria-label="One more table"><Plus size={16} /></button>
          </div>
          <button className="btn-secondary" onClick={() => window.print()}>Print all</button>
        </div>
      </PageHeader>
      <ul className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {tables.map((t) => (
          <li key={t.id} className="rounded-2xl bg-white text-[#1C1712] p-4 text-center break-inside-avoid">
            <p className="font-display font-bold">{name}</p>
            <QRCodeSVG id={`qr-${t.id}`} value={`${base}/r/${slug}/table/${t.id}`} size={200} marginSize={2} className="w-full h-auto my-2" />
            <p className="font-display text-xl">Table {t.id}</p>
            <div className="flex justify-center gap-3 mt-2 text-sm print:hidden">
              <button className="underline" onClick={() => download(t.id)}>Download</button>
              <Link className="underline" to={`/r/${slug}/table/${t.id}`}>Test</Link>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
