import { useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { jsPDF } from 'jspdf'
import { Check, Copy, Download, FileText, Pencil, Plus, Printer, RotateCw, Search, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { PUBLIC_URL } from '@services/config'

async function qrPng(svgId) {
  const svg = document.getElementById(svgId)
  if (!svg) throw new Error('QR preview is not ready.')
  const source = new XMLSerializer().serializeToString(svg)
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1200
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the QR image.')
    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function logoPng(src) {
  if (!src) return null
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = src.startsWith('/') ? `${window.location.origin}${src}` : src
  try {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(image, 0, 0, 256, 256)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

function downloadData(data, filename) {
  const link = Object.assign(document.createElement('a'), { href: data, download: filename })
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function addPdfCard(pdf, table, image, name, logo, x, y) {
  const width = 90
  const height = 82
  pdf.setDrawColor(190, 180, 165)
  pdf.roundedRect(x, y, width, height, 3, 3)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(11)
  if (logo) pdf.addImage(logo, 'PNG', x + 5, y + 3, 10, 10)
  pdf.text(pdf.splitTextToSize(name || 'Restaurant', width - (logo ? 22 : 12)), x + (logo ? 18 : 6), y + 8, {
    maxWidth: width - (logo ? 22 : 12),
  })
  pdf.addImage(image, 'PNG', x + 18, y + 13, 54, 54)
  pdf.setFontSize(13)
  pdf.text(table.tableName || `Table ${table.number}`, x + width / 2, y + 72, { align: 'center', maxWidth: width - 12 })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.text('Scan to view menu · Powered by Restro', x + width / 2, y + 78, { align: 'center' })
}

async function makePdf(tables, name, logoSource) {
  if (!tables.length) throw new Error('There are no table QR codes to export.')
  const [images, logo] = await Promise.all([
    Promise.all(tables.map((table) => qrPng(`qr-export-${table.id}`))),
    logoPng(logoSource),
  ])
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  tables.forEach((table, index) => {
    if (index > 0 && index % 6 === 0) pdf.addPage()
    const slot = index % 6
    addPdfCard(pdf, table, images[index], name, logo, 12 + (slot % 2) * 93, 12 + Math.floor(slot / 2) * 88)
  })
  pdf.save(tables.length === 1 ? `table-${tables[0].number}.pdf` : 'table-qr-codes.pdf')
}

export default function OwnerQR() {
  const { slug, name, logo } = useRestaurant((s) => s.restaurant)
  const managerTables = useRestaurant((s) => s.managerTables)
  const fetchTables = useRestaurant((s) => s.fetchTables)
  const addTable = useRestaurant((s) => s.addTable)
  const addTablesBulk = useRestaurant((s) => s.addTablesBulk)
  const updateTable = useRestaurant((s) => s.updateTable)
  const regenerateTableToken = useRestaurant((s) => s.regenerateTableToken)
  const removeTable = useRestaurant((s) => s.removeTable)

  const nextNum = (managerTables.reduce((max, table) => Math.max(max, table.number || 0), 0) || 0) + 1
  const [number, setNumber] = useState('')
  const [seats, setSeats] = useState('4')
  const [tableName, setTableName] = useState('')
  const [startNumber, setStartNumber] = useState('1')
  const [endNumber, setEndNumber] = useState('20')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pdfJob, setPdfJob] = useState(null)
  const base = PUBLIC_URL || window.location.origin

  useEffect(() => {
    if (slug) fetchTables()
  }, [slug, fetchTables])

  useEffect(() => {
    if (!pdfJob) return undefined
    let active = true
    const exportPdf = async () => {
      try {
        await makePdf(pdfJob.tables, pdfJob.name, pdfJob.logo)
      } catch (error) {
        toast.error(error.message || 'Could not create the PDF.')
      } finally {
        if (active) {
          setPdfJob(null)
          setBusy(false)
        }
      }
    }
    exportPdf()
    return () => {
      active = false
    }
  }, [pdfJob])

  const visibleTables = useMemo(
    () =>
      managerTables.filter((table) => {
        const matchesSearch = `${table.number} ${table.tableName || ''}`.toLowerCase().includes(search.trim().toLowerCase())
        const matchesFilter = filter === 'all' || (filter === 'active' ? table.isActive !== false : table.isActive === false)
        return matchesSearch && matchesFilter
      }),
    [managerTables, search, filter],
  )

  const menuUrl = (table) => `${base}/menu/${slug}/${table.number}?token=${encodeURIComponent(table.token)}`

  const onAdd = async (event) => {
    event.preventDefault()
    if (busy) return
    const tableNumber = Math.round(Number(number || nextNum))
    const seatCount = Math.max(1, Math.min(30, Math.round(Number(seats) || 4)))
    if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 999) return toast.error('Enter a table number between 1 and 999.')
    setBusy(true)
    try {
      const created = await addTable({ number: tableNumber, seats: seatCount, tableName: tableName.trim() })
      if (created) {
        setNumber('')
        setTableName('')
        toast.success(`Table ${tableNumber} added`)
      }
    } finally {
      setBusy(false)
    }
  }

  const onBulkAdd = async (event) => {
    event.preventDefault()
    if (busy) return
    const start = Number(startNumber)
    const end = Number(endNumber)
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > 999 || end < start || end - start >= 60) {
      return toast.error('Choose a valid inclusive range of up to 60 table numbers.')
    }
    setBusy(true)
    try {
      const result = await addTablesBulk({ startNumber: start, endNumber: end, seats: Number(seats) || 4 })
      if (result) {
        const skipped = [...(result.skippedExisting || []), ...(result.skippedCapacity || [])]
        toast.success(`${result.created?.length || 0} tables added${skipped.length ? `; skipped ${skipped.length} (${skipped.join(', ')})` : ''}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const copyUrl = async (table) => {
    try {
      await navigator.clipboard.writeText(menuUrl(table))
      toast.success('Table menu URL copied.')
    } catch {
      toast.error('Could not copy the URL. Check clipboard permissions.')
    }
  }

  const downloadPng = async (table) => {
    try {
      downloadData(await qrPng(`qr-${table.id}`), `table-${table.number}.png`)
    } catch (error) {
      toast.error(error.message || 'Could not create the PNG.')
    }
  }

  const downloadPdf = (table) => {
    if (busy) return
    setBusy(true)
    setPdfJob({ tables: [table], name, logo })
  }

  const downloadAllPdf = () => {
    if (busy || !managerTables.length) return
    setBusy(true)
    setPdfJob({ tables: managerTables, name, logo })
  }

  const saveEdit = async (table) => {
    const saved = await updateTable(table.id, {
      tableName: editing.tableName.trim() || `Table ${table.number}`,
      seats: Math.max(1, Math.min(30, Number(editing.seats) || 4)),
    })
    if (saved) {
      setEditing(null)
      toast.success(`Table ${table.number} updated.`)
    }
  }

  const onRemove = async (table) => {
    if (!window.confirm(`Remove Table ${table.number}? Existing order history will remain, but this QR will stop working.`)) return
    if (await removeTable(table.id)) toast.success(`Table ${table.number} removed`)
  }

  const rotateToken = async (table) => {
    if (!window.confirm(`Regenerate Table ${table.number}'s QR token? The current printed QR code will stop working.`)) return
    if (await regenerateTableToken(table.id)) toast.success(`Table ${table.number} now has a new QR code.`)
  }

  return (
    <>
      <PageHeader title="Table QR codes" text={`Each QR identifies ${name} and its table, then validates a private table token. Codes use ${base}. Set VITE_PUBLIC_URL before printing.`}>
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <button className="btn-secondary" onClick={() => window.print()}><Printer size={16} /> Print all</button>
          <button className="btn-primary" onClick={downloadAllPdf} disabled={busy || !managerTables.length}><FileText size={16} /> Download all PDF</button>
        </div>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2 print:hidden">
        <form onSubmit={onAdd} className="panel p-4 flex flex-wrap items-end gap-4">
          <div className="w-full"><h2 className="font-display text-heading-sm">Add one table</h2></div>
          <Field label="Table number" id="tableNumber">
            <input id="tableNumber" type="number" min="1" max="999" className="input !w-32 !py-2 font-mono" placeholder={String(nextNum)} value={number} onChange={(event) => setNumber(event.target.value)} />
          </Field>
          <Field label="Table name" id="tableName">
            <input id="tableName" maxLength="80" className="input !w-40 !py-2" placeholder={`Table ${number || nextNum}`} value={tableName} onChange={(event) => setTableName(event.target.value)} />
          </Field>
          <Field label="Seats" id="tableSeats">
            <input id="tableSeats" type="number" min="1" max="30" className="input !w-24 !py-2 font-mono" value={seats} onChange={(event) => setSeats(event.target.value)} />
          </Field>
          <button className="btn-primary btn-sm" disabled={busy}><Plus size={16} /> Add table</button>
        </form>

        <form onSubmit={onBulkAdd} className="panel p-4 flex flex-wrap items-end gap-4">
          <div className="w-full"><h2 className="font-display text-heading-sm">Add a range of tables</h2></div>
          <Field label="Starting number" id="tableStart">
            <input id="tableStart" type="number" min="1" max="999" className="input !w-32 !py-2 font-mono" value={startNumber} onChange={(event) => setStartNumber(event.target.value)} />
          </Field>
          <Field label="Ending number" id="tableEnd">
            <input id="tableEnd" type="number" min="1" max="999" className="input !w-32 !py-2 font-mono" value={endNumber} onChange={(event) => setEndNumber(event.target.value)} />
          </Field>
          <button className="btn-secondary btn-sm" disabled={busy}><Plus size={16} /> Create range</button>
          <p className="w-full text-xs text-restro-text-muted">Existing numbers are skipped and reported. Up to 60 tables per restaurant.</p>
        </form>
      </div>

      <div className="my-5 flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Search tables" id="tableSearch">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-restro-text-muted" />
            <input id="tableSearch" className="input pl-9" placeholder="Number or table name" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </Field>
        <Field label="Show" id="tableFilter">
          <select id="tableFilter" className="input" value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">All tables</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </Field>
        <p className="pb-2 text-sm text-restro-text-secondary">{visibleTables.length} of {managerTables.length} tables</p>
      </div>

      <ul className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3">
        {visibleTables.map((table) => {
          const url = menuUrl(table)
          return (
            <li key={table.id} className={`rounded-2xl bg-white text-[#1C1712] p-4 text-center break-inside-avoid flex flex-col ${table.isActive === false ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-center gap-2 min-h-8">
                {logo && <img src={logo} alt="" className="h-8 w-8 rounded-full object-cover" />}
                <p className="font-display font-bold">{name}</p>
              </div>
              <QRCodeSVG id={`qr-${table.id}`} value={url} size={220} marginSize={3} className="w-full max-w-56 h-auto mx-auto my-2" />
              <p className="font-display text-xl">{table.tableName || `Table ${table.number}`}</p>
              <p className="text-xs text-black/60">{table.seats} seats · {table.isActive === false ? 'Inactive' : 'Active'}</p>
              <p className="mt-1 text-[10px] text-black/60">Scan to view menu · Powered by Restro</p>
              {editing?.id === table.id && (
                <div className="mt-3 grid gap-2 text-left print:hidden">
                  <input aria-label={`Table ${table.number} name`} className="input !py-2" value={editing.tableName} onChange={(event) => setEditing((current) => ({ ...current, tableName: event.target.value }))} />
                  <div className="flex gap-2">
                    <input aria-label={`Table ${table.number} seats`} type="number" min="1" max="30" className="input !py-2" value={editing.seats} onChange={(event) => setEditing((current) => ({ ...current, seats: event.target.value }))} />
                    <button className="btn-primary btn-sm" onClick={() => saveEdit(table)}><Check size={15} /> Save</button>
                    <button className="btn-secondary btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              )}
              <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-2 text-sm print:hidden">
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => downloadPng(table)}><Download size={13} /> PNG</button>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => downloadPdf(table)}><FileText size={13} /> PDF</button>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => copyUrl(table)}><Copy size={13} /> Copy URL</button>
                <a className="underline" href={url} target="_blank" rel="noreferrer">Test</a>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => setEditing({ id: table.id, tableName: table.tableName || `Table ${table.number}`, seats: String(table.seats) })}><Pencil size={13} /> Edit</button>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => updateTable(table.id, { isActive: table.isActive === false }).then((updated) => updated && toast.success(`Table ${table.number} ${table.isActive === false ? 'enabled' : 'disabled'}.`))}>{table.isActive === false ? 'Enable' : 'Disable'}</button>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => rotateToken(table)}><RotateCw size={13} /> New token</button>
                <button type="button" className="text-[#B91C1C] inline-flex items-center gap-1 hover:underline" onClick={() => onRemove(table)} aria-label={`Remove Table ${table.number}`}><Trash2 size={13} /> Remove</button>
              </div>
            </li>
          )
        })}
        {!visibleTables.length && <li className="panel p-6 text-restro-text-secondary sm:col-span-2 xl:col-span-3">No tables match your search.</li>}
      </ul>

      {pdfJob && (
        <div aria-hidden="true" className="fixed -left-[10000px] top-0 print:hidden">
          {pdfJob.tables.map((table) => <QRCodeSVG key={table.id} id={`qr-export-${table.id}`} value={menuUrl(table)} size={1200} marginSize={6} />)}
        </div>
      )}
    </>
  )
}
