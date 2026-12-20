import { useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, Field } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { API_BASE_URL, DEMO_MODE } from '@services/config'
import api from '@services/api'
import { inr, shortId } from '@utils/format'

const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,40}$/

export default function Payments() {
  const r = useRestaurant((s) => s.restaurant)
  const savePayments = useRestaurant((s) => s.savePayments)
  const removePayments = useRestaurant((s) => s.removePayments)
  const savePaymentOptions = useRestaurant((s) => s.savePaymentOptions)
  const [form, setForm] = useState({ keyId: '', keySecret: '', webhookSecret: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [counterBusy, setCounterBusy] = useState(false)
  const [ledger, setLedger] = useState({ entries: [], loading: true, error: '' })
  const connected = r.payments
  const webhookUrl = `${new URL(API_BASE_URL, window.location.origin).href}/billing/webhook/${r.slug}`
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const toggleCounter = async () => {
    if (counterBusy) return
    setCounterBusy(true)
    const enabled = r.counterPayments === false
    const ok = await savePaymentOptions({ counterEnabled: enabled })
    setCounterBusy(false)
    if (ok) toast.success(enabled ? 'Pay at counter enabled' : 'Pay at counter disabled')
  }

  useEffect(() => {
    if (DEMO_MODE || !r.slug) {
      setLedger({ entries: [], loading: false, error: '' })
      return
    }
    let active = true
    setLedger({ entries: [], loading: true, error: '' })
    api
      .get(`/restaurants/${r.slug}/payments/ledger`)
      .then(({ data }) => active && setLedger({ entries: data.entries, loading: false, error: '' }))
      .catch((e) => active && setLedger({ entries: [], loading: false, error: e.message }))
    return () => {
      active = false
    }
  }, [r.slug])

  const submit = async (e) => {
    e.preventDefault()
    const next = {}
    if (!KEY_ID.test(form.keyId.trim())) next.keyId = 'This looks like rzp_test_… or rzp_live_… followed by letters and numbers.'
    if (form.keySecret.trim().length < 8) next.keySecret = 'Paste the Key Secret from Razorpay.'
    setErrors(next)
    if (Object.keys(next).length) return
    setBusy(true)
    const body = { keyId: form.keyId.trim(), keySecret: form.keySecret.trim(), ...(form.webhookSecret.trim() ? { webhookSecret: form.webhookSecret.trim() } : {}) }
    const ok = await savePayments(body)
    setBusy(false)
    if (!ok) return
    setForm({ keyId: '', keySecret: '', webhookSecret: '' })
    toast.success(`Connected. Guest payments now go to your Razorpay account.`)
  }

  const disconnect = async () => {
    if (!window.confirm('Disconnect Razorpay? Guests will only be able to pay in the restaurant.')) return
    setBusy(true)
    const ok = await removePayments()
    setBusy(false)
    if (ok) toast.success('Online payments turned off')
  }

  return (
    <>
      <PageHeader title="Online payments" text={`Let guests of ${r.name} pay from their phone. Money goes straight to your own Razorpay account and bank, never through us.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-6">
          <div className="flex items-start justify-between gap-4 border-b border-restro-border pb-5 mb-5">
            <div>
              <h2 className="font-display text-heading-md">Pay at counter</h2>
              <p className="text-sm text-restro-text-secondary mt-1">Allow guests to place orders and pay your staff in person.</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-restro-gold"
                checked={r.counterPayments !== false}
                disabled={counterBusy}
                onChange={toggleCounter}
                aria-label="Enable pay at counter"
              />
              {counterBusy ? 'Saving…' : r.counterPayments !== false ? 'Enabled' : 'Disabled'}
            </label>
          </div>
          {connected ? (
            <>
              <p className="flex items-center gap-2 text-restro-success font-medium"><CheckCircle2 className="w-5 h-5" aria-hidden="true" /> Connected</p>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-restro-text-muted">Key ID</dt><dd className="font-mono break-all text-right">{connected.keyId}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-restro-text-muted">Mode</dt><dd>{connected.mode === 'live' ? 'Live: real money' : 'Test: no real money'}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-restro-text-muted">Webhook backup</dt><dd>{connected.hasWebhook ? 'Set' : 'Not set'}</dd></div>
              </dl>
              <p className="text-sm text-restro-text-secondary mt-4">Guests now see &ldquo;Pay online&rdquo; at checkout. Paid orders appear on your kitchen board marked PAID ONLINE.</p>
              <p className="text-xs text-restro-text-muted mt-3">To change keys, connect again below. Refunds are made from your Razorpay dashboard.</p>
              <button className="btn-secondary mt-5" onClick={disconnect} disabled={busy}>Disconnect</button>
            </>
          ) : (
            <>
              <p className="font-medium">Not connected</p>
              <p className="text-sm text-restro-text-secondary mt-1">Guests can order and pay in the restaurant. Connect Razorpay to also take UPI, card and netbanking payments.</p>
            </>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4 border-t border-restro-border pt-6" noValidate>
            <h2 className="font-display text-heading-md">{connected ? 'Replace your keys' : 'Connect your Razorpay account'}</h2>
            <Field label="Key ID" id="keyId" error={errors.keyId}>
              <input id="keyId" className="input font-mono" autoComplete="off" spellCheck="false" placeholder="rzp_test_xxxxxxxxxxxxxx" value={form.keyId} onChange={set('keyId')} />
            </Field>
            <Field label="Key Secret" id="keySecret" error={errors.keySecret}>
              <input id="keySecret" type="password" className="input font-mono" autoComplete="new-password" value={form.keySecret} onChange={set('keySecret')} />
            </Field>
            <Field label="Webhook secret (recommended)" id="webhookSecret">
              <input id="webhookSecret" type="password" className="input font-mono" autoComplete="new-password" value={form.webhookSecret} onChange={set('webhookSecret')} />
            </Field>
            <button className="btn-primary" disabled={busy}>{busy && <Loader2 className="w-5 h-5 animate-spin" />}{connected ? 'Save new keys' : 'Connect Razorpay'}</button>
            <p className="text-xs text-restro-text-muted flex items-start gap-1.5"><ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />We check the keys with Razorpay, then store them encrypted. They are never shown again.</p>
            {DEMO_MODE && <p className="text-xs text-restro-text-muted">Demo mode: nothing is sent to Razorpay. Any rzp_test_ key works.</p>}
          </form>
        </section>

        <section className="panel p-6">
          <h2 className="font-display text-heading-md">How to set it up</h2>
          <ol className="mt-4 space-y-3 text-sm list-decimal pl-5 text-restro-text-secondary">
            <li>Sign in to your Razorpay Dashboard. Start with <strong>Test mode</strong> to try it without real money.</li>
            <li>Go to <strong>Account &amp; Settings, API Keys</strong>, generate a key and paste the Key ID and Key Secret here.</li>
            <li>
              Optional but recommended: under <strong>Webhooks</strong>, add this URL for the event <strong>payment.captured</strong>, and paste the secret you choose here. It confirms payments even if a guest closes the page.
              <code className="block mt-2 p-2 rounded bg-restro-bg-elevated font-mono text-xs break-all select-all">{webhookUrl}</code>
            </li>
            <li>Switch to <strong>Live</strong> keys when you are ready. Settlements arrive in your bank account on Razorpay&rsquo;s normal schedule.</li>
          </ol>
          <a className="inline-flex items-center gap-1.5 text-restro-gold mt-5 text-sm" href="https://dashboard.razorpay.com/app/keys" target="_blank" rel="noreferrer">
            Open Razorpay keys <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        </section>
      </div>
      {!DEMO_MODE && (
        <section className="panel p-6 mt-6" aria-labelledby="wallet-ledger-heading">
          <h2 id="wallet-ledger-heading" className="font-display text-heading-md">Restaurant wallet ledger</h2>
          <p className="text-sm text-restro-text-secondary mt-1">
            Confirmed guest payments for {r.name}. This is a transaction record only; Razorpay settles funds directly to your account.
          </p>
          {ledger.loading && <p className="text-sm text-restro-text-muted mt-4">Loading payment history…</p>}
          {ledger.error && <p className="text-sm text-restro-error mt-4" role="alert">{ledger.error}</p>}
          {!ledger.loading && !ledger.error && ledger.entries.length === 0 && (
            <p className="text-sm text-restro-text-muted mt-4">No confirmed guest payments yet.</p>
          )}
          {ledger.entries.length > 0 && (
            <ul className="mt-4 divide-y divide-restro-border">
              {ledger.entries.map((entry) => (
                <li key={entry.orderId} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <span>
                    <span className="font-medium">Order {shortId(entry.orderId)}</span>
                    <span className="block text-xs text-restro-text-muted">{new Date(entry.paidAt).toLocaleString('en-IN')}</span>
                  </span>
                  <span className="font-mono font-semibold text-restro-success">+{inr(entry.amountPaise / 100)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}
