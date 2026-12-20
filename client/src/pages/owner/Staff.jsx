import { useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { DEMO_MODE } from '@services/config'

const PERMISSIONS = {
  Manager: 'Menu, table QR codes, kitchen tickets, table requests, sales analytics and restaurant details.',
  Kitchen: 'View new tickets and advance orders through the kitchen workflow.',
  Floor: 'View and resolve waiter calls and bill requests for this restaurant.',
}

export default function OwnerStaff() {
  const { staff, addStaff, removeStaff } = useRestaurant()
  const [form, setForm] = useState({ name: '', email: '', role: 'Floor' })
  const [invite, setInvite] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const issueInvite = async (member) => {
    const result = await addStaff({ name: member.name, email: member.email, role: member.role })
    if (result === false) return
    if (!result?.inviteUrl) {
      toast.error('Staff invitations are available when the API is running, not in browser-only demo mode.')
      return
    }
    setInvite(result)
    if (member === form) setForm({ name: '', email: '', role: 'Floor' })
    toast.success('Invite link created')
  }
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(invite.inviteUrl)
      toast.success('Invite link copied')
    } catch {
      toast.error('Copy failed. Select and copy the invite link instead.')
    }
  }
  return (
    <>
      <PageHeader title="Staff access" text="Invite staff with permissions limited to this restaurant and their assigned role." />
      {DEMO_MODE && (
        <p role="status" className="panel p-4 mb-6 text-sm text-restro-text-secondary">
          Browser-only demo mode cannot create secure staff accounts. Run the client with the API to issue real invite links.
        </p>
      )}
      <section className="panel p-5 mb-6">
        <h2 className="font-display text-heading-sm mb-3">Role permissions</h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          {Object.entries(PERMISSIONS).map(([role, description]) => (
            <div key={role} className="rounded-xl border border-restro-border p-3">
              <dt className="font-semibold">{role}</dt>
              <dd className="text-sm text-restro-text-secondary mt-1">{description}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-restro-text-muted mt-3">Owners retain control of payments, publishing, staff accounts and restaurant-wide settings.</p>
      </section>
      <form className="panel p-4 grid gap-3 md:grid-cols-[1fr_1fr_160px_auto] mb-6"
        onSubmit={(e) => { e.preventDefault(); issueInvite(form) }}>
        <input className="input" required aria-label="Name" placeholder="Name" value={form.name} onChange={set('name')} disabled={DEMO_MODE} />
        <input className="input" required type="email" aria-label="Email" placeholder="Email" value={form.email} onChange={set('email')} disabled={DEMO_MODE} />
        <select className="input" aria-label="Role" value={form.role} onChange={set('role')} disabled={DEMO_MODE}><option>Floor</option><option>Kitchen</option><option>Manager</option></select>
        <button className="btn-primary" disabled={DEMO_MODE}>Create invite</button>
      </form>
      {invite && (
        <section className="panel p-5 mb-6" aria-label="Staff invite link">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-heading-sm">Share this invite link</h2>
              <p className="text-sm text-restro-text-secondary mt-1">It works once and expires {new Date(invite.expiresAt).toLocaleString()}.</p>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={copyInvite}>Copy link</button>
          </div>
          <input className="input mt-3 font-mono text-xs" aria-label="Staff invite URL" readOnly value={invite.inviteUrl} onFocus={(e) => e.target.select()} />
        </section>
      )}
      <ul className="panel divide-y divide-restro-border">
        {staff.map((p) => (
          <li key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-[180px]">
              <p className="font-display font-semibold">{p.name}</p>
              <p className="text-sm text-restro-text-muted">{p.email}</p>
              <p className="text-xs text-restro-text-secondary mt-1">{p.status === 'active' ? 'Account active' : p.status === 'invited' ? 'Invite pending' : p.status === 'revoked' ? 'Access removed' : 'No account linked'}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="tag">{p.role}</span>
              {p.status !== 'active' && !DEMO_MODE && (
                <button className="btn-outline-gold btn-sm" onClick={() => issueInvite(p)}>{p.status === 'revoked' ? 'Invite again' : 'Create invite'}</button>
              )}
              {p.status !== 'revoked' && (
                <button className="btn-ghost btn-sm" onClick={() => window.confirm(`Remove ${p.name}'s access?`) && removeStaff(p.id)}>
                  {p.status === 'active' ? 'Remove access' : 'Revoke invite'}
                </button>
              )}
            </div>
          </li>
        ))}
        {!staff.length && <li className="p-6 text-restro-text-secondary">No staff yet. Invite the first person above.</li>}
      </ul>
    </>
  )
}
