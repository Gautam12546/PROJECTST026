import { useState } from 'react'
import Plate from '@components/ui/Plate'
import { useRestaurant } from '@features/store'
import { recommend } from '@features/recommend'
import { DEMO_MODE } from '@services/config'
import { inr } from '@utils/format'

const EXAMPLES = ['I have ₹300. Something spicy and vegetarian.', 'What Jain food do you have?', 'A dessert under ₹150']

export default function AskMenu() {
  const menu = useRestaurant((s) => s.menu)
  const addToCart = useRestaurant((s) => s.addToCart)
  const [text, setText] = useState(EXAMPLES[0])
  const [asked, setAsked] = useState(EXAMPLES[0])
  const { understood, picks } = recommend(asked, menu)

  const ask = (q) => { setText(q); setAsked(q) }

  if (!DEMO_MODE) return <section className="panel p-5">
    <p className="font-display text-heading-md">Ask Restro</p>
    <p className="text-sm text-restro-text-secondary my-3">Start with a suggestion or ask your own question in chat.</p>
    {EXAMPLES.map(q=><button className="starter" key={q} onClick={()=>window.dispatchEvent(new CustomEvent('restro:ask',{detail:q}))}>{q}</button>)}
    <button className="btn-primary mt-4 w-full" onClick={()=>window.dispatchEvent(new CustomEvent('restro:ask'))}>Open assistant</button>
  </section>
  return (
    <div className="panel p-4 sm:p-6 min-w-0">
      <form onSubmit={(e) => { e.preventDefault(); setAsked(text) }} className="flex gap-2">
        <label htmlFor="ask" className="sr-only">Ask the menu</label>
        <input id="ask" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Something mild under ₹300" />
        <button className="btn-primary">Ask</button>
      </form>
      <div className="flex flex-wrap gap-2 mt-3">
        {EXAMPLES.map((q) => <button key={q} type="button" className="chip text-left" onClick={() => ask(q)}>{q}</button>)}
      </div>

      <div className="mt-5" aria-live="polite">
        <p className="text-sm text-restro-text-secondary mb-3">
          {!understood.length
            ? 'Try naming a budget, a diet such as vegan or Jain, a spice level, or a course.'
            : picks.length ? `Matched on: ${understood.join(', ')}` : `No available dish matches ${understood.join(', ')}. Try a higher budget or fewer filters.`}
        </p>
        <ul className="space-y-2">
          {picks.map((m) => (
            <li key={m.id} className="flex items-center gap-4 rounded-xl bg-restro-bg-elevated p-3">
              <Plate item={m} className="w-14 h-14 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-display font-semibold">{m.name}</p>
                <p className="text-sm text-restro-text-secondary">{inr(m.price)}, about {m.prep} min</p>
              </div>
              <button className="btn-secondary btn-sm" onClick={() => addToCart(m.id)} aria-label={`Add ${m.name} to cart`}>Add</button>
            </li>
          ))}
        </ul>
      </div>
      {DEMO_MODE && <p className="text-xs text-restro-text-muted mt-4">Demo assistant: it uses simple matching rules, not a language model.</p>}
    </div>
  )
}
