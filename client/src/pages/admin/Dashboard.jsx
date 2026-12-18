import KnowledgeUpload from '@features/ai/KnowledgeUpload'
import { DEMO_MODE } from '@services/config'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { readProfiles } from '@services/auth'
import { STATUS_LABEL, planStatus } from '@utils/plan'
import { Stat } from '../owner/Dashboard'

export default function AdminDashboard() {
  const { restaurants = [], accounts: liveAccounts = [], tickets = [], suspendShop } = useRestaurant()
  const accounts = DEMO_MODE ? Object.entries(readProfiles()) : liveAccounts.map((p) => [p.email, p])
  const status = (s) => s.plan?.status || planStatus(s)
  const live = restaurants.filter((s) => status(s) === 'active').length
  const toggle = async (s) => {
    const next = !s.suspended
    if (next && !window.confirm(`Suspend ${s.name}? It disappears from the site and stops taking orders.`)) return
    if ((await suspendShop(s.slug, next)) !== false) toast.success(next ? 'Suspended' : 'Restored')
  }
  return (
    <>
      <PageHeader title="Platform overview" text={DEMO_MODE ? 'Browser demo' : 'Live service'} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Restaurants" value={restaurants.length} />
        <Stat label="Live now" value={live} />
        <Stat label="Accounts" value={accounts.length} />
        <Stat label="Restaurant owners" value={accounts.filter(([, p]) => p.role === 'owner').length} />
      </div>

      <h2 className="font-display text-heading-md mt-8 mb-3">Restaurants</h2>
      <ul className="panel divide-y divide-restro-border">
        {restaurants.map((s) => (
          <li key={s.slug} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">{s.name} <span className="text-restro-text-muted text-sm">/r/{s.slug}</span></p>
              <p className="text-sm text-restro-text-secondary">
                {STATUS_LABEL[status(s)]}
                {s.plan?.paidUntil && !s.plan?.sample ? `, paid until ${new Date(s.plan.paidUntil).toLocaleDateString('en-GB')}` : ''}
                {s.plan?.sample ? ', free sample' : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <Link to={`/r/${s.slug}`} className="btn-secondary btn-sm">View</Link>
              <button className="btn-outline-gold btn-sm" onClick={() => toggle(s)}>{s.suspended ? 'Restore' : 'Suspend'}</button>
            </div>
          </li>
        ))}
        {!restaurants.length && <li className="p-6 text-restro-text-secondary">No restaurants yet.</li>}
      </ul>

      {!DEMO_MODE && <KnowledgeUpload />}
      {!DEMO_MODE && (
        <section className="panel mt-6 p-5">
          <h2 className="font-display text-heading-md mb-3">Support tickets</h2>
          {tickets.map((t) => (
            <article className="border-t py-3 break-words" key={t._id}>
              <p className="text-sm text-restro-text-muted">
                {t.email} · {new Date(t.createdAt).toLocaleString()} · {t._id.slice(-8)}
              </p>
              <p>{t.summary}</p>
            </article>
          ))}
          {!tickets.length && <p className="text-restro-text-secondary">No tickets yet.</p>}
        </section>
      )}
      <h2 className="font-display text-heading-md mt-8 mb-3">Accounts</h2>
      <ul className="panel divide-y divide-restro-border">
        {accounts.map(([email, p]) => (
          <li key={email} className="p-4 flex justify-between gap-3">
            <span>
              {p.name} <span className="text-restro-text-muted text-sm">{email}</span>
            </span>
            <span className="tag">{p.role}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
