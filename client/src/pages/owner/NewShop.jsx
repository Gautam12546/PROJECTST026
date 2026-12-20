import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { PageHeader, Field } from '@components/ui/kit'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant } from '@features/store'
import { usePlan } from '@features/shops'
import { inr } from '@utils/format'

// Creating the restaurant immediately leads to its subscription activation screen.
export default function NewShop() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const createShop = useRestaurant((s) => s.createShop)
  const select = useRestaurant((s) => s.select)
  const plan = usePlan()
  const [form, setForm] = useState({ name: '', cuisine: '', address: '', phone: '', tables: 8 })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { ...form, tables: Math.max(1, Math.min(60, Number(form.tables) || 8)) }
      const made = await createShop(body, user.email)
      if (!made) return
      select(made.slug)
      navigate('/owner/billing', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Open your restaurant"
        text={`Tell us about it now. You can change everything later. Access starts after subscription payment is verified${plan.priceInr == null ? '.' : ` (${inr(plan.priceInr)} for ${plan.periodDays} days).`}`}
      />
      {plan.error && <p role="alert" className="mb-5 text-sm text-restro-error">{plan.error}</p>}
      <form className="panel p-6 space-y-5 max-w-2xl" onSubmit={submit}>
        <Field label="Restaurant name" id="name"><input id="name" className="input" required minLength={2} maxLength={80} value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Cuisine or style" id="cuisine"><input id="cuisine" className="input" maxLength={120} placeholder="South Indian tiffin, wood-fired pizza…" value={form.cuisine} onChange={set('cuisine')} /></Field>
        <Field label="Address" id="address"><input id="address" className="input" maxLength={200} value={form.address} onChange={set('address')} /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Phone" id="phone"><input id="phone" type="tel" className="input" maxLength={30} value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Number of tables" id="tables"><input id="tables" type="number" min="1" max="60" className="input" value={form.tables} onChange={set('tables')} /></Field>
        </div>
        <button className="btn-primary" disabled={busy}>{busy && <Loader2 className="w-5 h-5 animate-spin" />}Create restaurant</button>
      </form>
    </>
  )
}
