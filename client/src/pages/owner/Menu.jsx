import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Trash2 } from 'lucide-react'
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
  const { menu, categories, updateItem, addItem, removeItem } = useRestaurant()
  const [adding, setAdding] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', category: categories[1] || categories[0] || 'Mains', price: '', desc: '', image: '', vegetarian: true },
  })

  const onAdd = async ({ vegetarian, ...d }) => {
    const [art, colors] = LOOK[d.category] || LOOK.Mains
    const body = { ...d, art, colors, prep: 15, tags: vegetarian ? ['vegetarian'] : [] }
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
      {adding && (
        <form onSubmit={handleSubmit(onAdd)} className="panel p-6 mb-6 grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Dish name" id="name" error={errors.name?.message}><input id="name" className="input" {...register('name')} /></Field>
          <Field label="Price in rupees" id="price" error={errors.price?.message}><input id="price" type="number" className="input" {...register('price')} /></Field>
          <Field label="Course" id="category"><select id="category" className="input" {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Description" id="desc" error={errors.desc?.message}><input id="desc" className="input" {...register('desc')} /></Field>
          <div className="sm:col-span-2">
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
        {menu.map((m) => (
          <li key={m.id} className="p-4 flex flex-wrap items-center gap-4">
            <Plate item={m} className="w-14 h-14" />
            <div className="flex-1 min-w-[160px]">
              <p className="font-display text-lg font-semibold">{m.name}</p>
              <p className="text-sm text-restro-text-muted">{m.category} · {inr(m.price)}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">₹
              <input type="number" min="1" aria-label={`Price of ${m.name}`} className="input !w-28 !py-2 font-mono" defaultValue={m.price} key={m.price}
                onBlur={async (e) => {
                  const v = Math.round(Number(e.target.value))
                  if (v > 0 && v !== m.price) { if ((await updateItem(m.id, { price: v })) === false) { e.target.value = m.price; return } toast.success('Price updated') } else e.target.value = m.price
                }} />
            </label>
            <button role="switch" aria-checked={m.available} aria-label={`${m.name} available`} onClick={() => updateItem(m.id, { available: !m.available })}
              className={`chip w-28 justify-center ${m.available ? '!border-restro-success !text-restro-success' : ''}`}>{m.available ? 'Available' : 'Sold out'}</button>
            <button className="icon-action hover:!text-restro-error" aria-label={`Delete ${m.name}`}
              onClick={() => window.confirm(`Delete ${m.name} from the menu?`) && removeItem(m.id)}><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
        {!menu.length && <li className="p-8 text-center text-restro-text-secondary">No dishes yet. Add the first one above.</li>}
      </ul>
    </>
  )
}
