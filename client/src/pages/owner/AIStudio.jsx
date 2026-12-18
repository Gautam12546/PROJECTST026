import { useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { DEMO_MODE } from '@services/config'
import KnowledgeUpload from '@features/ai/KnowledgeUpload'

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1).replace(/\.$/, '')

const TONES = {
  Warm: (m) => `Made to share: ${lower(m.desc || m.name)}. Ready in about ${m.prep} minutes.`,
  Short: (m) => `${(m.desc || m.name).split(',')[0].replace(/\.$/, '')}. Cooked to order.`,
  Festive: (m) => `Tonight’s table favourite, ${m.name}: ${lower(m.desc || m.name)}.`,
}

export default function AIStudio() {
  const { menu, updateItem, restaurant } = useRestaurant()
  const [id, setId] = useState(menu[0]?.id)
  const [tone, setTone] = useState('Warm')
  const [draft, setDraft] = useState('')
  const [discount, setDiscount] = useState(10)
  const item = menu.find((m) => m.id === id) || menu[0]
  if (!item) return <p>Add a dish to the menu first.</p>
  const offer = `${discount}% off ${item.name} today. Pay ₹${Math.round(item.price * (1 - discount / 100))} instead of ₹${item.price}.`

  return (
    <>
      <PageHeader title="AI studio" text="Adapt a description template, edit the draft, then publish it to the menu." />
      {DEMO_MODE && <p className="mb-5 text-sm text-restro-gold bg-restro-warning-bg rounded-xl px-4 py-3">Demo drafts come from fixed templates. Connect the backend’s generate endpoints for model-written copy.</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-6 space-y-4">
          <h2 className="font-display text-heading-md">Dish description</h2>
          <Field label="Dish" id="dish"><select id="dish" className="input" value={item.id} onChange={(e) => { setId(e.target.value); setDraft('') }}>{menu.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
          <div className="flex gap-2">{Object.keys(TONES).map((t) => <button key={t} className={`chip ${tone === t ? 'chip-on' : ''}`} aria-pressed={tone === t} onClick={() => setTone(t)}>{t}</button>)}</div>
          <button className="btn-secondary" onClick={() => setDraft(TONES[tone](item))}>Write draft</button>
          {draft && (
            <>
              <Field label="Draft" id="draft"><textarea id="draft" rows="4" maxLength={200} className="input" value={draft} onChange={(e) => setDraft(e.target.value)} /></Field>
              <button className="btn-primary" onClick={async () => { if (await updateItem(item.id, { desc: draft.trim() }) === false) return; toast.success('Published to the menu') }}>Publish to menu</button>
            </>
          )}
        </section>
        <section className="panel p-6 space-y-4 self-start">
          <h2 className="font-display text-heading-md">Offer line</h2>
          <Field label={`Discount: ${discount}%`} id="disc"><input id="disc" type="range" min="5" max="40" step="5" className="w-full accent-restro-gold" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></Field>
          <p className="rounded-xl bg-restro-bg-elevated p-4">{offer}</p>
          <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(offer).then(() => toast.success('Offer copied'), () => toast.error('Copy failed. Select the text instead.'))}>Copy offer</button>
        </section>
      </div>
      {!DEMO_MODE && <KnowledgeUpload slug={restaurant.slug} />}
    </>
  )
}
