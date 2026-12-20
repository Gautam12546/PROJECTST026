import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, ExternalLink, Loader2, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useAuth } from '@contexts/AuthContext'
import { useRestaurant } from '@features/store'
import { payForPlan, usePlan } from '@features/shops'
import api from '@services/api'
import { DEMO_MODE, PUBLIC_URL } from '@services/config'
import { daysLeft, STATUS_LABEL } from '@utils/plan'
import { inr } from '@utils/format'

const FEATURES = [
  'Restaurant page, menu and categories',
  'Table QR codes and takeaway ordering',
  'Kitchen board, alerts and analytics',
  'Staff management and restaurant settings',
  'AI tools and customer reviews',
]

export default function Billing() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const r = useRestaurant((s) => s.restaurant)
  const plan = usePlan()
  const [subscription, setSubscription] = useState(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const statusRequest = useCallback(async () => {
    if (DEMO_MODE || !r.slug) return null
    try {
      const { data } = await api.get(`/restaurants/${r.slug}/subscription`)
      setSubscription(data)
      return data
    } catch (e) {
      toast.error(e.message)
      return null
    } finally {
      setStatusLoading(false)
    }
  }, [r.slug])

  useEffect(() => {
    if (DEMO_MODE) {
      setStatusLoading(false)
      return
    }
    setStatusLoading(true)
    statusRequest()
  }, [statusRequest])

  const status = r.plan?.status || subscription?.status || 'unpaid'
  const paidUntil = r.plan?.paidUntil || subscription?.paidUntil
  const address = `${PUBLIC_URL || window.location.origin}/r/${r.slug}`
  const pay = async () => {
    setBusy(true)
    try {
      const paid = await payForPlan(r.slug, { name: user?.name, email: user?.email })
      if (!paid) return
      const current = await statusRequest()
      const active = current?.status === 'active' || DEMO_MODE
      if (active) navigate('/owner/dashboard', { replace: true })
      else toast('Payment is being confirmed. This page will update when verification completes.')
    } finally {
      setBusy(false)
    }
  }
  const price = plan.priceInr == null ? null : inr(plan.priceInr)
  const term = plan.periodDays ? `${plan.periodDays} days` : ''
  const label = price
    ? `${status === 'unpaid' ? 'Activate Now' : 'Renew Subscription'} — ${price}`
    : 'Activate demo subscription'

  return (
    <>
      <PageHeader title="Plan and billing" text="Activate or renew access for this restaurant." />
      {plan.loading || statusLoading ? (
        <div className="panel flex items-center justify-center gap-3 p-10 text-restro-text-secondary" role="status">
          <Loader2 className="h-5 w-5 animate-spin" /> Checking your subscription…
        </div>
      ) : (
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.1fr_.9fr]">
          <section className="panel relative overflow-hidden p-6 sm:p-9">
            <div aria-hidden="true" className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-restro-gold/10 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-4">
                {r.logo
                  ? <img src={r.logo} alt="" className="h-14 w-14 rounded-2xl border border-restro-border object-cover" />
                  : <div className="grid h-14 w-14 place-items-center rounded-2xl border border-restro-gold/40 bg-restro-gold/10 font-display text-2xl text-restro-gold">{r.name?.[0] || 'R'}</div>}
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-[0.2em] text-restro-text-muted">Restaurant subscription</p>
                  <h1 className="truncate font-display text-heading-lg">{r.name}</h1>
                </div>
              </div>

              <p className="eyebrow mt-8">{STATUS_LABEL[status] || 'Subscription'}</p>
              <h2 className="mt-3 font-display text-heading-xl sm:text-display-sm">
                {status === 'expired' ? 'Renew to restore access' : status === 'active' ? 'Your subscription is active' : 'Your restaurant is ready!'}
              </h2>
              <p className="mt-3 max-w-xl text-restro-text-secondary">
                {status === 'active'
                  ? 'Your restaurant management features are available while this subscription remains active.'
                  : status === 'suspended'
                    ? 'This restaurant was suspended by the platform. Contact support to have it restored.'
                    : 'Activate your subscription to start managing your restaurant and accepting orders.'}
              </p>

              {status === 'active' && paidUntil && !r.plan?.sample && (
                <p className="mt-4 text-sm text-restro-text-secondary">
                  {daysLeft(paidUntil)} {daysLeft(paidUntil) === 1 ? 'day' : 'days'} remaining · Expires {new Date(paidUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              )}
              {status === 'expired' && paidUntil && (
                <p className="mt-4 text-sm text-restro-text-secondary">
                  Previous subscription expired {new Date(paidUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
                </p>
              )}

              {price && (
                <div className="mt-8 flex items-end gap-2">
                  <span className="font-display text-display-sm text-restro-gold">{price}</span>
                  <span className="pb-2 text-sm text-restro-text-secondary">/ {term}</span>
                </div>
              )}

              {status !== 'active' && status !== 'suspended' && plan.error && (
                <p role="alert" className="mt-5 text-sm text-restro-error">{plan.error}</p>
              )}
              {plan.mode === 'off' ? (
                <p role="alert" className="mt-6 text-sm text-restro-error">Payments are not set up on this server yet. The platform owner needs to configure Razorpay.</p>
              ) : status !== 'suspended' && (
                <button className="btn-primary mt-7 w-full sm:w-auto" onClick={pay} disabled={busy || plan.loading || plan.error}>
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
                  {busy ? 'Processing securely…' : label}
                </button>
              )}
              {plan.mode === 'razorpay' && (
                <p className="mt-4 flex items-center gap-2 text-xs text-restro-text-muted">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-restro-success" />
                  Secure payment by Razorpay. Your card and UPI details never reach Restro.
                </p>
              )}
              {plan.mode === 'mock' && !DEMO_MODE && (
                <p className="mt-3 text-xs text-restro-text-muted">Test mode: no money is charged. Configure Razorpay for live payments.</p>
              )}
              {DEMO_MODE && <p className="mt-3 text-xs text-restro-text-muted">Browser demo only: no payment is processed.</p>}
            </div>
          </section>

          <section className="panel p-6 sm:p-8">
            <h2 className="font-display text-heading-md">Included with your plan</h2>
            <ul className="mt-5 space-y-3 text-sm text-restro-text-secondary">
              {FEATURES.map((feature) => (
                <li key={feature} className="flex gap-3">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-restro-gold" aria-hidden="true" />{feature}
                </li>
              ))}
            </ul>

            {status === 'active' && (
              <div className="mt-7 border-t border-restro-border pt-5">
                <p className="text-sm text-restro-text-secondary">Your restaurant address</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="break-all rounded-lg bg-restro-bg-elevated px-3 py-1.5 text-sm">{address}</code>
                  <button className="btn-secondary btn-sm" onClick={() => navigator.clipboard?.writeText(address).then(() => toast.success('Link copied'))}>Copy</button>
                  <Link to={`/r/${r.slug}`} className="btn-outline-gold btn-sm">Open <ExternalLink size={13} aria-hidden="true" /></Link>
                </div>
                <p className="mt-4 text-sm text-restro-text-secondary">You can manage this restaurant from the dashboard.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}
