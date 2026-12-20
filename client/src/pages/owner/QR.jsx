import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { PUBLIC_URL } from '@services/config'

const download = (number) => {
  const svg = document.getElementById(`qr-${number}`)
  if (!svg) return
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `table-${number}.svg` })
  a.click()
  URL.revokeObjectURL(url)
}

export default function OwnerQR() {
  const { slug, name } = useRestaurant((s) => s.restaurant)
  const managerTables = useRestaurant((s) => s.managerTables)
  const fetchTables = useRestaurant((s) => s.fetchTables)
  const addTable = useRestaurant((s) => s.addTable)
  const removeTable = useRestaurant((s) => s.removeTable)

  const nextNum = (managerTables.reduce((m, t) => Math.max(m, t.number || 0), 0) || 0) + 1
  const [number, setNumber] = useState('')
  const [seats, setSeats] = useState('4')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (slug) fetchTables()
  }, [slug, fetchTables])

  const onAdd = async (e) => {
    e.preventDefault()
    if (busy) return
    const num = Math.round(Number(number || nextNum))
    const seatCount = Math.max(1, Math.min(30, Math.round(Number(seats) || 4)))
    if (!Number.isInteger(num) || num < 1 || num > 999) return toast.error('Enter a table number between 1 and 999.')
    setBusy(true)
    const created = await addTable({ number: num, seats: seatCount })
    setBusy(false)
    if (created) {
      setNumber('')
      toast.success(`Table ${num} added`)
    }
  }

  const onRemove = async (t) => {
    if (!window.confirm(`Remove Table ${t.number}? Its printed QR code will stop working.`)) return
    const ok = await removeTable(t.id)
    if (ok) toast.success(`Table ${t.number} removed`)
  }

  const base = PUBLIC_URL || window.location.origin
  return (
    <>
      <PageHeader
        title="Table QR codes"
        text={`Each QR opens ${name} at that table using a unique /t/ token. Codes point to ${base}. Set VITE_PUBLIC_URL before printing.`}
      >
        <div className="flex items-center gap-3 print:hidden">
          <button className="btn-secondary" onClick={() => window.print()}>Print all</button>
        </div>
      </PageHeader>

      <form onSubmit={onAdd} className="panel p-4 mb-6 flex flex-wrap items-end gap-4 print:hidden">
        <Field label="Table number" id="tableNumber">
          <input
            id="tableNumber"
            type="number"
            min="1"
            max="999"
            className="input !w-36 !py-2 font-mono"
            placeholder={String(nextNum)}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </Field>
        <Field label="Seats" id="tableSeats">
          <input
            id="tableSeats"
            type="number"
            min="1"
            max="30"
            className="input !w-28 !py-2 font-mono"
            value={seats}
            onChange={(e) => setSeats(e.target.value)}
          />
        </Field>
        <button className="btn-primary btn-sm" disabled={busy}>
          <Plus size={16} aria-hidden="true" /> Add table
        </button>
      </form>

      <ul className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {managerTables.map((t) => {
          const url = `${base}/t/${t.token}`
          return (
            <li key={t.id} className="rounded-2xl bg-white text-[#1C1712] p-4 text-center break-inside-avoid flex flex-col">
              <p className="font-display font-bold">{name}</p>
              <QRCodeSVG id={`qr-${t.number}`} value={url} size={200} marginSize={2} className="w-full h-auto my-2" />
              <p className="font-display text-xl">Table {t.number}</p>
              <p className="text-xs text-black/60">{t.seats} seats</p>
              <div className="flex justify-center items-center gap-3 mt-3 text-sm print:hidden">
                <button type="button" className="underline" onClick={() => download(t.number)}>Download</button>
                <Link className="underline" to={`/t/${t.token}`}>Test</Link>
                <button
                  type="button"
                  className="text-[#B91C1C] inline-flex items-center gap-1 hover:underline"
                  onClick={() => onRemove(t)}
                  aria-label={`Remove Table ${t.number}`}
                >
                  <Trash2 size={14} aria-hidden="true" /> Remove
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
