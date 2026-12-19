import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertTriangle, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import Plate from '@components/ui/Plate'
import { useRestaurant } from '@features/store'
import { inr } from '@utils/format'

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a dish name'),
  category: z.string().min(1),
  price: z.coerce.number({ invalid_type_error: 'Enter a price' }).int('Use whole rupees').min(1, 'Enter a price').max(100000),
  desc: z.string().max(160, 'Keep it under 160 characters'),
  image: z
    .string()
    .trim()
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Use a link that starts with http:// or https://'),
  stock: z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 100000), 'Enter a whole number 0 or higher'),
  vegetarian: z.boolean(),
})

// Used by demo mode (the live server picks the same defaults itself).
const LOOK = {
  Starters: ['skewer', ['#E9B458', '#B8461B', '#4D7C3A']],
  Mains: ['bowl', ['#D9541E', '#F1D9A5', '#3F7A35']],
  'Breads and rice': ['rice', ['#F3EBD3', '#8B6B34', '#4F8A3D']],
  Desserts: ['rounds', ['#7A2E12', '#C9782A', '#9CBF5A']],
  Drinks: ['glass', ['#CFE08A', '#EEF6C4', '#4E8A2E']],
}

export default function OwnerMenu() {
  const { menu, categories, restaurant, updateItem, addItem, removeItem } = useRestaurant()
  const [adding, setAdding] = useState(false)
  const threshold = restaurant.lowStockThreshold ?? 5
  const lowStockItems = menu.filter((m) => typeof m.stock === 'number' && m.stock <= threshold)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', category: categories[1] || categories[0] || 'Mains', price: '', desc: '', image: '', stock: '', vegetarian: true },
  })

  const onAdd = async ({ vegetarian, stock, ...d }) => {
    const [art, colors] = LOOK[d.category] || LOOK.Mains
    const body = { ...d, art, colors, prep: 15, tags: vegetarian ? ['vegetarian'] : [] }
    if (stock !== '') body.stock = Number(stock)
    if (!body.image) delete body.image
    if ((await addItem(body)) === false) return
    toast.success('Dish added')
    reset()
    setAdding(false)
  }

  return (
    <>
      <PageHeader title="Menu" text="Changes show on the guest menu straight away.">
        <button className="btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close form' : 'Add dish'}</button>
      </PageHeader>
      {lowStockItems.length > 0 && (
        <div role="status" className="mb-6 rounded-2xl border border-restro-gold/40 bg-restro-gold/10 px-5 py-3.5 text-sm flex flex-wrap items-center gap-2">
          <AlertTriangle size={17} className="text-restro-gold shrink-0" aria-hidden="true" />
          <span>
            <strong>Low stock ({lowStockItems.length}):</strong>{' '}
            {lowStockItems.map((m) => `${m.name} (${m.stock})`).join(', ')}
          </span>
        </div>
      )}
      {adding && (
        <form onSubmit={handleSubmit(onAdd)} className="panel p-6 mb-6 grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Dish name" id="name" error={errors.name?.message}><input id="name" className="input" {...register('name')} /></Field>
          <Field label="Price in rupees" id="price" error={errors.price?.message}><input id="price" type="number" className="input" {...register('price')} /></Field>
          <Field label="Course" id="category"><select id="category" className="input" {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Stock quantity (optional)" id="stock" error={errors.stock?.message}><input id="stock" type="number" min="0" placeholder="Unlimited" className="input" {...register('stock')} /></Field>
          <Field label="Description" id="desc" error={errors.desc?.message}><input id="desc" className="input" {...register('desc')} /></Field>
          <div>
            <Field label="Photo link (optional)" id="image" error={errors.image?.message}>
              <input id="image" className="input" placeholder="https://…/dish.jpg" {...register('image')} />
            </Field>
            <p className="text-xs text-restro-text-muted mt-1">Without a photo, a drawn plate is shown.</p>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-restro-gold" {...register('vegetarian')} />Vegetarian</label>
          <button disabled={isSubmitting} className="btn-primary sm:justify-self-end">Save dish</button>
        </form>
      )}
      <ul className="panel divide-y divide-restro-border">
        {menu.map((m) => {
          const isLow = typeof m.stock === 'number' && m.stock <= threshold
          return (
            <li key={m.id} className="p-4 flex flex-wrap items-center gap-4">
              <Plate item={m} className="w-14 h-14" />
              <div className="flex-1 min-w-[160px]">
                <p className="font-display text-lg font-semibold flex flex-wrap items-center gap-2">
                  {m.name}
                  {isLow && (
                    <span className={`text-xs font-mono px-2 py-0.5 rounded-full ${m.stock === 0 ? 'bg-restro-error-bg text-restro-error' : 'bg-restro-warning-bg text-restro-gold'}`}>
                      {m.stock === 0 ? 'Out of stock' : `Low stock: ${m.stock}`}
                    </span>
                  )}
                </p>
                <p className="text-sm text-restro-text-muted">{m.category} · {inr(m.price)}</p>
              </div>
              <label className="flex items-center gap-2 text-sm">₹
                <input type="number" min="1" aria-label={`Price of ${m.name}`} className="input !w-24 !py-2 font-mono" defaultValue={m.price} key={m.price}
                  onBlur={async (e) => {
                    const v = Math.round(Number(e.target.value))
                    if (v > 0 && v !== m.price) { if ((await updateItem(m.id, { price: v })) === false) { e.target.value = m.price; return } toast.success('Price updated') } else e.target.value = m.price
                  }} />
              </label>
              <label className="flex items-center gap-2 text-sm text-restro-text-secondary">Stock
                <input
                  type="number"
                  min="0"
                  placeholder="∞"
                  aria-label={`Stock of ${m.name}`}
                  className="input !w-24 !py-2 font-mono"
                  defaultValue={typeof m.stock === 'number' ? m.stock : ''}
                  key={`${m.id}-${m.stock ?? 'none'}`}
                  onBlur={async (e) => {
                    const raw = e.target.value.trim()
                    const current = typeof m.stock === 'number' ? m.stock : null
                    if (raw === '') {
                      if (current === null) return
                      if ((await updateItem(m.id, { stock: null })) === false) { e.target.value = current; return }
                      toast.success('Stock set to unlimited')
                      return
                    }
                    const next = Math.round(Number(raw))
                    if (!Number.isInteger(next) || next < 0) { e.target.value = current ?? ''; return }
                    if (next === current) return
                    if ((await updateItem(m.id, { stock: next })) === false) { e.target.value = current ?? ''; return }
                    toast.success('Stock updated')
                  }}
                />
              </label>
              <button role="switch" aria-checked={m.available} aria-label={`${m.name} available`} onClick={() => updateItem(m.id, { available: !m.available })}
                className={`chip w-28 justify-center ${m.available ? '!border-restro-success !text-restro-success' : ''}`}>{m.available ? 'Available' : 'Sold out'}</button>
              <button className="icon-action hover:!text-restro-error" aria-label={`Delete ${m.name}`}
                onClick={() => window.confirm(`Delete ${m.name} from the menu?`) && removeItem(m.id)}><Trash2 className="w-4 h-4" /></button>
            </li>
          )
        })}
        {!menu.length && <li className="p-8 text-center text-restro-text-secondary">No dishes yet. Add the first one above.</li>}
      </ul>
    </>
  )
}
