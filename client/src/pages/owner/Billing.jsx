import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant } from '@features/store'
import { payForPlan, usePlan } from '@features/shops'
import { daysLeft, STATUS_LABEL } from '@utils/plan'
import { inr } from '@utils/format'
import { PUBLIC_URL } from '@services/config'

export default function Billing() {
  const { user } = useAuth()
  const r = useRestaurant((s) => s.restaurant)
  const plan = usePlan()
  const [busy, setBusy] = useState(false)
  const status = r.plan?.status || 'unpaid'
  const paidUntil = r.plan?.paidUntil
  const address = `${PUBLIC_URL || window.location.origin}/r/${r.slug}`
  const pay = async () => {
    setBusy(true)
    await payForPlan(r.slug, { name: user?.name, email: user?.email })
    setBusy(false)
  }
  const label = status === 'unpaid' ? `Pay ${inr(plan.priceInr)} and publish` : `Renew for ${inr(plan.priceInr)}`
  return (
    <>
      <PageHeader title="Plan and billing" text={`${r.name}. One payment keeps this restaurant live for ${plan.periodDays} days.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-6">
          <p className="text-[0.7rem] uppercase tracking-[0.24em] text-restro-text-muted">Status</p>
          <p className={`font-display text-display-sm mt-1 ${status === 'active' ? 'text-restro-success' : 'text-restro-gold'}`}>{STATUS_LABEL[status]}</p>
          {status === 'active' && paidUntil && !r.plan?.sample && (
            <p className="text-restro-text-secondary mt-2">
              {daysLeft(paidUntil)} {daysLeft(paidUntil) === 1 ? 'day' : 'days'} left. Renews on request, until {new Date(paidUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
            </p>
          )}
          {r.plan?.sample && <p className="text-restro-text-secondary mt-2">This is a free sample restaurant. It never expires.</p>}
          {status === 'expired' && <p className="text-restro-text-secondary mt-2">Your menu and orders are safe. Guests can see the page but cannot order until you renew.</p>}
          {status === 'suspended' && <p className="text-restro-text-secondary mt-2">This restaurant was suspended by the platform. Please contact support.</p>}
          {status === 'unpaid' && <p className="text-restro-text-secondary mt-2">Guests cannot see this restaurant yet. Pay the plan to publish it.</p>}

          {status !== 'suspended' && !r.plan?.sample && (
            plan.mode === 'off' ? (
              <p role="alert" className="mt-6 text-restro-error text-sm">Payments are not set up on this server yet. The platform owner needs to add Razorpay keys.</p>
            ) : (
              <>
                <button className="btn-primary mt-6 w-full sm:w-auto" onClick={pay} disabled={busy}>{busy && <Loader2 className="w-5 h-5 animate-spin" />}{label}</button>
                {plan.mode === 'mock' && <p className="text-xs text-restro-text-muted mt-3">Test mode: no money is charged. Add Razorpay keys on the server to take real payments.</p>}
                {plan.mode === 'razorpay' && <p className="text-xs text-restro-text-muted mt-3">Secure payment by Razorpay: UPI, cards and netbanking.</p>}
              </>
            )
          )}
        </section>

        <section className="panel p-6">
          <h2 className="font-display text-heading-md">What you get</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {['Your restaurant page and menu', 'QR codes for every table', 'Dine-in and takeaway orders', 'Kitchen board, analytics and guest reviews', 'AI assistant trained on your menu and documents'].map((t) => (
              <li key={t} className="flex gap-3"><Check size={17} className="text-restro-gold shrink-0 mt-0.5" aria-hidden="true" />{t}</li>
            ))}
          </ul>
          {status === 'active' && (
            <div className="mt-6 pt-5 border-t border-restro-border">
              <p className="text-sm text-restro-text-secondary">Your restaurant address</p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <code className="text-sm bg-restro-bg-card rounded-lg px-3 py-1.5 break-all">{address}</code>
                <button className="btn-secondary btn-sm" onClick={() => navigator.clipboard?.writeText(address).then(() => toast.success('Link copied'))}>Copy</button>
                <Link to={`/r/${r.slug}`} className="btn-outline-gold btn-sm">Open <ExternalLink size={13} aria-hidden="true" /></Link>
              </div>
              <p className="text-sm text-restro-text-secondary mt-4">Next: <Link className="text-restro-gold underline" to="/owner/menu">add your dishes</Link> and <Link className="text-restro-gold underline" to="/owner/qr">print your table QR codes</Link>.</p>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
