import { useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'

export default function OwnerStaff() {
  const { staff, addStaff, removeStaff } = useRestaurant()
  const [form, setForm] = useState({ name: '', email: '', role: 'Floor' })
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  return (
    <>
      <PageHeader title="Staff" text="Manage staff records. Adding someone here does not grant account access." />
      <form className="panel p-4 grid gap-3 md:grid-cols-[1fr_1fr_160px_auto] mb-6"
        onSubmit={async (e) => { e.preventDefault(); if (await addStaff(form) === false) return; setForm({ name: '', email: '', role: 'Floor' }); toast.success('Staff member added') }}>
        <input className="input" required aria-label="Name" placeholder="Name" value={form.name} onChange={set('name')} />
        <input className="input" required type="email" aria-label="Email" placeholder="Email" value={form.email} onChange={set('email')} />
        <select className="input" aria-label="Role" value={form.role} onChange={set('role')}><option>Floor</option><option>Kitchen</option><option>Manager</option></select>
        <button className="btn-primary">Add</button>
      </form>
      <ul className="panel divide-y divide-restro-border">
        {staff.map((p) => (
          <li key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-display font-semibold">{p.name}</p><p className="text-sm text-restro-text-muted">{p.email}</p></div>
            <div className="flex items-center gap-3"><span className="tag">{p.role}</span><button className="btn-ghost btn-sm" onClick={() => window.confirm(`Remove ${p.name}?`) && removeStaff(p.id)}>Remove</button></div>
          </li>
        ))}
        {!staff.length && <li className="p-6 text-restro-text-secondary">No staff yet. Add the first person above.</li>}
      </ul>
    </>
  )
}
