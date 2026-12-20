import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Info, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'

const TYPE_LABEL = {
  newOrder: 'New order',
  callWaiter: 'Call waiter',
  requestBill: 'Request bill',
  lowStock: 'Low stock',
  dailySummary: 'Daily summary',
  test: 'Test alert',
}

const formatStamp = (ts) =>
  new Date(ts).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

export default function OwnerAlerts() {
  const { slug, restaurant, notifications = [], notifyProvider = 'mock', fetchNotifications, sendTestAlert } = useRestaurant()
  const [sending, setSending] = useState(false)
  const phone = restaurant.alerts?.phone || ''

  useEffect(() => {
    if (slug) fetchNotifications()
  }, [slug, fetchNotifications])

  const sendTest = async () => {
    if (sending) return
    setSending(true)
    const ok = await sendTestAlert()
    setSending(false)
    if (ok) toast.success('Test alert recorded (Simulated: not sent to WhatsApp)')
  }

  return (
    <>
      <PageHeader
        title="Alerts"
        text="Latest 50 restaurant notifications. Simulated: not sent to WhatsApp."
      >
        <div className="flex flex-wrap gap-2">
          <Link to="/owner/restaurant" className="btn-secondary btn-sm">
            Alert settings
          </Link>
          <button type="button" className="btn-primary btn-sm" disabled={sending || !phone} onClick={sendTest}>
            <Send size={15} aria-hidden="true" />
            {sending ? 'Sending…' : 'Send test alert'}
          </button>
        </div>
      </PageHeader>

      <div role="status" className="mb-6 rounded-2xl border border-restro-gold/40 bg-restro-gold/10 px-5 py-3.5 text-sm flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2.5">
          <Info size={18} className="text-restro-gold shrink-0" aria-hidden="true" />
          <span>
            <strong>Simulated: not sent to WhatsApp.</strong>{' '}
            {notifyProvider === 'mock'
              ? 'Alerts are saved in this log only for testing and review.'
              : 'Alert delivery is currently disabled on this server.'}
          </span>
        </p>
        <span className="text-xs text-restro-text-secondary">
          {phone ? `Target: ${phone}` : 'No phone number saved'}
        </span>
      </div>

      {!phone && (
        <div className="panel p-6 mb-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-restro-text-secondary">
            Save a phone number in international format in Restaurant settings to start recording alerts.
          </p>
          <Link to="/owner/restaurant" className="btn-outline-gold btn-sm">
            Configure alerts
          </Link>
        </div>
      )}

      <section className="panel divide-y divide-restro-border" aria-label="Latest notifications">
        {notifications.map((n) => (
          <article key={n.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tag">{TYPE_LABEL[n.type] || n.type}</span>
                <span className="text-xs text-restro-gold bg-restro-warning-bg px-2 py-0.5 rounded-full">
                  Simulated: not sent to WhatsApp
                </span>
                {n.to && <span className="text-xs font-mono text-restro-text-muted">{n.to}</span>}
              </div>
              <p className="text-sm text-restro-text-primary break-words">{n.message}</p>
            </div>
            <time className="text-xs text-restro-text-muted shrink-0" dateTime={new Date(n.createdAt).toISOString()}>
              {formatStamp(n.createdAt)}
            </time>
          </article>
        ))}
        {!notifications.length && (
          <div className="p-8 text-center text-restro-text-secondary space-y-2">
            <Bell className="w-7 h-7 mx-auto text-restro-text-muted" aria-hidden="true" />
            <p>No alerts recorded yet.</p>
          </div>
        )}
      </section>
    </>
  )
}
