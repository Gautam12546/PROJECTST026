import { useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'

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

export default function OwnerRestaurant() {
  const { restaurant, categories, updateRestaurant } = useRestaurant()
  const [form, setForm] = useState({ tagline: '', phone: '', email: '', about: '', wifiName: '', timezone: 'Asia/Kolkata', lowStockThreshold: 5, ...restaurant, wifiPassword: '', clearWifiPassword: false })
  const [cats, setCats] = useState(categories.join(', '))
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const tzOptions = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES].filter(Boolean)
  return (
    <>
      <PageHeader title="Restaurant" text="These details appear on your restaurant page, menu and footer. Your web address stays the same so printed QR codes keep working." />
      <form
        className="panel p-6 space-y-5 max-w-2xl"
        onSubmit={async (e) => {
          e.preventDefault()
          const { slug: _slug, id: _id, plan: _plan, acceptingOrders: _a, suspended: _s, createdAt: _c, onlinePayments: _op, payments: _p, hasWifi: _hw, hasWifiPassword: _hwp, ...info } = form
          const list = [...new Set(cats.split(',').map((c) => c.trim()).filter(Boolean))]
          if (!list.length) return toast.error('Add at least one menu category')
          const threshold = Math.max(0, Math.min(1000, Math.round(Number(info.lowStockThreshold ?? 5))))
          if ((await updateRestaurant({ ...info, lowStockThreshold: threshold, categories: list })) === false) return
          setForm((f) => ({ ...f, wifiPassword: '', clearWifiPassword: false }))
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
        <Field label="About" id="about"><textarea id="about" rows="4" className="input" value={form.about ?? ''} onChange={set('about')} /></Field>
        <button className="btn-primary">Save details</button>
      </form>
    </>
  )
}
