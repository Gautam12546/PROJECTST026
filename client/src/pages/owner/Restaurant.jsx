import { useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { useAuth } from '@contexts/AuthContext'
import { normalizeCustomerPhone, UPI_ID_RE } from '@utils/customer'

const FIELDS = [
  ['name', 'Restaurant name', 'text', true],
  ['logo', 'Logo image URL', 'text', false],
  ['tagline', 'Tagline', 'text', false],
  ['cuisine', 'Cuisine line', 'text', true],
  ['hours', 'Opening hours', 'text', true],
  ['address', 'Address', 'text', true],
  ['phone', 'Phone', 'tel', false],
  ['email', 'Email', 'email', false],
]

const TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'Etc/UTC',
]

const DEFAULT_ALERTS = {
  phone: '',
  dailySummaryTime: '21:00',
  events: { newOrder: true, callWaiter: true, requestBill: true, lowStock: true, dailySummary: false },
}

const ALERT_OPTIONS = [
  ['newOrder', 'New order'],
  ['callWaiter', 'Call waiter'],
  ['requestBill', 'Request bill'],
  ['lowStock', 'Low stock'],
  ['dailySummary', 'Daily sales summary'],
]

export default function OwnerRestaurant() {
  const { user } = useAuth()
  const isOwnerOrAdmin = user?.role !== 'staff'
  const { restaurant, categories, updateRestaurant } = useRestaurant()
  const [form, setForm] = useState({
    tagline: '',
    phone: '',
    email: '',
    about: '',
    wifiName: '',
    whatsappPhone: '',
    upiId: '',
    timezone: 'Asia/Kolkata',
    lowStockThreshold: 5,
    ...restaurant,
    paymentMethods: {
      online: true,
      upiWhatsapp: false,
      counter: true,
      ...(restaurant.paymentMethods || {}),
    },
    alerts: {
      ...DEFAULT_ALERTS,
      ...(restaurant.alerts || {}),
      events: { ...DEFAULT_ALERTS.events, ...(restaurant.alerts?.events || {}) },
    },
    wifiPassword: '',
    clearWifiPassword: false,
  })
  const [cats, setCats] = useState(categories.join(', '))
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const togglePaymentMethod = (k) => (e) =>
    setForm((f) => ({
      ...f,
      paymentMethods: { ...f.paymentMethods, [k]: e.target.checked },
    }))
  const setAlert = (k) => (e) => setForm((f) => ({ ...f, alerts: { ...f.alerts, [k]: e.target.value } }))
  const toggleAlertEvent = (k) => (e) =>
    setForm((f) => ({
      ...f,
      alerts: { ...f.alerts, events: { ...f.alerts.events, [k]: e.target.checked } },
    }))
  const tzOptions = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES].filter(Boolean)
  return (
    <>
      <PageHeader title="Restaurant" text="These details appear on your restaurant page, menu and footer. Your web address stays the same so printed QR codes keep working." />
      <form
        className="panel p-6 space-y-5 max-w-2xl"
        onSubmit={async (e) => {
          e.preventDefault()
          const { slug: _slug, id: _id, plan: _plan, acceptingOrders: _a, suspended: _s, createdAt: _c, onlinePayments: _op, payments: _p, hasWifi: _hw, hasWifiPassword: _hwp, alerts, ...info } = form
          const list = [...new Set(cats.split(',').map((c) => c.trim()).filter(Boolean))]
          if (!list.length) return toast.error('Add at least one menu category')
          const rawWa = (info.whatsappPhone || '').trim()
          const normalizedWa = rawWa ? normalizeCustomerPhone(rawWa) : ''
          if (rawWa && !normalizedWa) return toast.error('Enter WhatsApp phone in 10-digit Indian or +country format.')
          const trimmedUpi = (info.upiId || '').trim()
          if (trimmedUpi && !UPI_ID_RE.test(trimmedUpi)) return toast.error('Enter a valid UPI ID (e.g. name@okicici).')
          const methods = info.paymentMethods || { online: true, upiWhatsapp: false, counter: true }
          if (!methods.online && !methods.upiWhatsapp && !methods.counter) return toast.error('Keep at least one payment method enabled.')
          if (methods.upiWhatsapp && (!normalizedWa || !trimmedUpi)) {
            return toast.error('Save both WhatsApp number and UPI ID before enabling UPI + WhatsApp.')
          }
          const threshold = Math.max(0, Math.min(1000, Math.round(Number(info.lowStockThreshold ?? 5))))
          const payload = {
            ...info,
            whatsappPhone: normalizedWa,
            upiId: trimmedUpi,
            paymentMethods: methods,
            lowStockThreshold: threshold,
            categories: list,
            ...(isOwnerOrAdmin ? { alerts } : {}),
          }
          if ((await updateRestaurant(payload)) === false) return
          setForm((f) => ({ ...f, whatsappPhone: normalizedWa, upiId: trimmedUpi, wifiPassword: '', clearWifiPassword: false }))
          toast.success('Details saved')
        }}
      >
        {FIELDS.map(([k, label, type, required]) => (
          <Field key={k} label={label} id={k}><input id={k} type={type} className="input" required={required} value={form[k] ?? ''} onChange={set(k)} /></Field>
        ))}
        {form.logo && (
          <div className="flex items-center gap-3 rounded-xl border border-restro-border bg-restro-bg-elevated p-3">
            <img src={form.logo} alt="" className="h-14 w-14 rounded-full object-cover" />
            <p className="text-sm text-restro-text-secondary">Logo preview</p>
          </div>
        )}
        <p className="text-xs text-restro-text-muted -mt-3">Use a public HTTPS image URL or a path served by your site.</p>
        <Field label="Menu categories" id="cats"><input id="cats" className="input" required value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Starters, Mains, Desserts, Drinks" /></Field>
        <p className="text-xs text-restro-text-muted -mt-3">Separate with commas. Up to 12. Dishes keep their category even if you remove it here.</p>
        <div className="grid gap-5 sm:grid-cols-2 pt-2 border-t border-restro-border">
          <Field label="Restaurant timezone" id="timezone">
            <select id="timezone" className="input" value={form.timezone || 'Asia/Kolkata'} onChange={set('timezone')}>
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </Field>
          <Field label="Low-stock alert threshold" id="lowStockThreshold">
            <input
              id="lowStockThreshold"
              type="number"
              min="0"
              max="1000"
              className="input"
              value={form.lowStockThreshold ?? 5}
              onChange={set('lowStockThreshold')}
            />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 pt-2 border-t border-restro-border">
          <Field label="Guest WiFi name" id="wifiName">
            <input id="wifiName" className="input" maxLength={64} placeholder="Restaurant WiFi" value={form.wifiName ?? ''} onChange={set('wifiName')} />
          </Field>
          <Field label="Guest WiFi password" id="wifiPassword">
            <input
              id="wifiPassword"
              type="password"
              autoComplete="new-password"
              className="input"
              maxLength={64}
              placeholder={restaurant.hasWifiPassword ? 'Saved (enter new to replace)' : 'Leave blank for open network'}
              value={form.wifiPassword ?? ''}
              onChange={(e) => setForm({ ...form, wifiPassword: e.target.value, clearWifiPassword: false })}
            />
          </Field>
        </div>
        <p className="text-xs text-restro-text-muted -mt-3">Shown only to guests scanning a table QR code. Leave WiFi name blank to hide.</p>
        {restaurant.hasWifiPassword && (
          <label className="flex items-center gap-2 text-sm text-restro-text-secondary">
            <input
              type="checkbox"
              className="accent-restro-gold"
              checked={Boolean(form.clearWifiPassword)}
              onChange={(e) => setForm({ ...form, clearWifiPassword: e.target.checked, wifiPassword: e.target.checked ? '' : form.wifiPassword })}
            />
            Remove saved WiFi password
          </label>
        )}
        <div className="pt-4 border-t border-restro-border space-y-4">
          <div>
            <h2 className="font-display text-heading-sm">Customer payments & WhatsApp</h2>
            <p className="text-xs text-restro-text-muted mt-0.5">
              Choose how guests can pay at checkout and set your UPI ID + WhatsApp number for click-to-chat confirmation.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Restaurant WhatsApp number" id="whatsappPhone">
              <input
                id="whatsappPhone"
                type="tel"
                className="input font-mono"
                maxLength={30}
                placeholder="+919876543210"
                value={form.whatsappPhone ?? ''}
                onChange={set('whatsappPhone')}
              />
            </Field>
            <Field label="UPI ID" id="upiId">
              <input
                id="upiId"
                type="text"
                className="input font-mono"
                maxLength={120}
                placeholder="restaurant@okicici"
                value={form.upiId ?? ''}
                onChange={set('upiId')}
              />
            </Field>
          </div>
          <fieldset>
            <legend className="label">Enabled checkout payment methods</legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                ['online', 'Online (Razorpay)'],
                ['upiWhatsapp', 'UPI + WhatsApp'],
                ['counter', 'Pay at counter'],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm text-restro-text-secondary">
                  <input
                    type="checkbox"
                    className="accent-restro-gold"
                    checked={Boolean(form.paymentMethods?.[key])}
                    onChange={togglePaymentMethod(key)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {isOwnerOrAdmin && (
        <div className="pt-4 border-t border-restro-border space-y-4">
          <div>
            <h2 className="font-display text-heading-sm">Owner alerts (WhatsApp)</h2>
            <p className="text-xs text-restro-text-muted mt-0.5">
              Simulated: not sent to WhatsApp in mock mode. Clear the phone number to stop alerts and mask saved numbers.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Alert phone (international format)" id="alertPhone">
              <input
                id="alertPhone"
                type="tel"
                className="input font-mono"
                maxLength={16}
                placeholder="+919876543210"
                value={form.alerts?.phone ?? ''}
                onChange={setAlert('phone')}
              />
            </Field>
            <Field label={`Daily summary time (${form.timezone || 'Asia/Kolkata'})`} id="dailySummaryTime">
              <input
                id="dailySummaryTime"
                type="time"
                className="input font-mono"
                value={form.alerts?.dailySummaryTime || '21:00'}
                onChange={setAlert('dailySummaryTime')}
              />
            </Field>
          </div>
          <fieldset>
            <legend className="label">Alerts to receive</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ALERT_OPTIONS.map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm text-restro-text-secondary">
                  <input
                    type="checkbox"
                    className="accent-restro-gold"
                    checked={Boolean(form.alerts?.events?.[key])}
                    onChange={toggleAlertEvent(key)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        )}
        <Field label="About" id="about"><textarea id="about" rows="4" className="input" value={form.about ?? ''} onChange={set('about')} /></Field>
        <button className="btn-primary">Save details</button>
      </form>
    </>
  )
}
