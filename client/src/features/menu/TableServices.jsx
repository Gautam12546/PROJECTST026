import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, Copy, Receipt, ScanLine, Wifi } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@services/api'
import { DEMO_MODE } from '@services/config'
import { useRestaurant } from '@features/store'

const keyFor = (slug, tableId, type) => `restro:service:${slug}:${tableId}:${type}`

const readCooldown = (slug, tableId, type) => {
  try {
    const until = Number(localStorage.getItem(keyFor(slug, tableId, type)) || 0)
    return until > Date.now() ? until : 0
  } catch {
    return 0
  }
}

const saveCooldown = (slug, tableId, type, until) => {
  try {
    localStorage.setItem(keyFor(slug, tableId, type), String(until))
  } catch {
    // Ignore storage errors in private browsing.
  }
}

export default function TableServices({ tableId, tableToken }) {
  const restaurant = useRestaurant((s) => s.restaurant)
  const requestService = useRestaurant((s) => s.requestService)
  const slug = restaurant.slug
  const [wifi, setWifi] = useState({ wifiName: '', wifiPassword: '' })
  const [busy, setBusy] = useState({ waiter: false, bill: false })
  const [cooldowns, setCooldowns] = useState(() => ({
    waiter: readCooldown(slug, tableId, 'waiter'),
    bill: readCooldown(slug, tableId, 'bill'),
  }))
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setCooldowns({
      waiter: readCooldown(slug, tableId, 'waiter'),
      bill: readCooldown(slug, tableId, 'bill'),
    })
  }, [slug, tableId])

  useEffect(() => {
    const active = cooldowns.waiter > Date.now() || cooldowns.bill > Date.now()
    if (!active) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [cooldowns.waiter, cooldowns.bill])

  useEffect(() => {
    if (!slug || !tableId || !tableToken || restaurant.acceptingOrders === false) {
      setWifi({ wifiName: '', wifiPassword: '' })
      return undefined
    }
    if (DEMO_MODE) {
      setWifi({ wifiName: restaurant.wifiName || '', wifiPassword: restaurant.wifiPassword || '' })
      return undefined
    }
    if (!restaurant.hasWifi) {
      setWifi({ wifiName: '', wifiPassword: '' })
      return undefined
    }
    let alive = true
    api
      .get(`/restaurants/${slug}/wifi`, { headers: { 'X-Table-Token': tableToken } })
      .then((r) => alive && setWifi({ wifiName: r.data?.wifiName || '', wifiPassword: r.data?.wifiPassword || '' }))
      .catch(() => alive && setWifi({ wifiName: '', wifiPassword: '' }))
    return () => {
      alive = false
    }
  }, [slug, tableId, tableToken, restaurant.acceptingOrders, restaurant.hasWifi, restaurant.wifiName, restaurant.wifiPassword])

  // Legacy /r/:slug/table/:n URLs without a table QR token cannot access WiFi or table service requests.
  if (!tableToken) {
    return (
      <section aria-label={`Table ${tableId} services`} className="panel p-4 sm:p-5 mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-restro-text-secondary">
          <span className="text-xs uppercase tracking-[0.2em] text-restro-gold font-semibold mr-2">Table {tableId}</span>
          To view WiFi details, call a waiter, or request the bill, scan the QR code on your table.
        </p>
        <Link to="/scan" className="btn-outline-gold btn-sm">
          <ScanLine size={15} aria-hidden="true" /> Scan QR
        </Link>
      </section>
    )
  }

  const send = async (type) => {
    if (busy[type] || cooldowns[type] > Date.now()) return
    setBusy((b) => ({ ...b, [type]: true }))
    const res = await requestService(tableToken, type)
    setBusy((b) => ({ ...b, [type]: false }))
    if (res.ok) {
      const until = res.data?.cooldownUntil || Date.now() + 60000
      saveCooldown(slug, tableId, type, until)
      setCooldowns((c) => ({ ...c, [type]: until }))
      setNow(Date.now())
      if (res.data?.repeated) {
        toast(type === 'waiter' ? `Waiter already notified for Table ${tableId}` : `Bill already requested for Table ${tableId}`)
      } else {
        toast.success(type === 'waiter' ? `Waiter called for Table ${tableId}` : `Bill requested for Table ${tableId}`)
      }
      return
    }
    if (res.status === 429) {
      const until = res.cooldownUntil || Date.now() + (res.retryAfterSeconds || 60) * 1000
      saveCooldown(slug, tableId, type, until)
      setCooldowns((c) => ({ ...c, [type]: until }))
      setNow(Date.now())
      toast(res.message)
      return
    }
    toast.error(res.message || 'Could not send request.')
  }

  const copyText = (value, label) => {
    if (!navigator.clipboard?.writeText) {
      toast.error('Copy is not supported in this browser.')
      return
    }
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error('Copy failed.'),
    )
  }

  const waiterLeft = Math.max(0, Math.ceil((cooldowns.waiter - now) / 1000))
  const billLeft = Math.max(0, Math.ceil((cooldowns.bill - now) / 1000))
  const showService = restaurant.acceptingOrders !== false
  const showWifi = Boolean(wifi.wifiName)

  if (!showService && !showWifi) return null

  return (
    <section aria-label={`Table ${tableId} services`} className="panel p-4 sm:p-5 mb-8 flex flex-wrap items-center justify-between gap-4">
      {showService && (
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs uppercase tracking-[0.2em] text-restro-gold font-semibold mr-1">Table {tableId}</span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={busy.waiter || waiterLeft > 0}
            onClick={() => send('waiter')}
          >
            <BellRing size={15} aria-hidden="true" />
            {waiterLeft > 0 ? `Waiter called · ${waiterLeft}s` : 'Call waiter'}
          </button>
          <button
            type="button"
            className="btn-outline-gold btn-sm"
            disabled={busy.bill || billLeft > 0}
            onClick={() => send('bill')}
          >
            <Receipt size={15} aria-hidden="true" />
            {billLeft > 0 ? `Bill requested · ${billLeft}s` : 'Request bill'}
          </button>
        </div>
      )}
      {showWifi && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-restro-border bg-restro-bg-elevated px-3.5 py-2 text-sm">
          <Wifi size={16} className="text-restro-gold shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-medium">{wifi.wifiName}</span>
            {wifi.wifiPassword ? (
              <span className="text-restro-text-secondary ml-2 font-mono text-xs">{wifi.wifiPassword}</span>
            ) : (
              <span className="text-restro-text-muted ml-2 text-xs">Open network</span>
            )}
          </div>
          <button
            type="button"
            className="chip !py-1 !px-2.5 text-xs"
            onClick={() => copyText(wifi.wifiPassword || wifi.wifiName, wifi.wifiPassword ? 'WiFi password' : 'WiFi name')}
            aria-label={wifi.wifiPassword ? 'Copy WiFi password' : 'Copy WiFi name'}
          >
            <Copy size={12} aria-hidden="true" /> Copy
          </button>
        </div>
      )}
    </section>
  )
}
