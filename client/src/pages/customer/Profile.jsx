import { useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@contexts/AuthContext'
import { authService } from '@services/auth'
import { PageHeader, Field } from '@components/ui/kit'

export default function Profile() {
  const { user, updateUser } = useAuth()
  const [form, setForm] = useState({ name: user.name || '', phone: user.phone || '', diet: user.diet || '' })
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    try {
      await authService.updateProfile(form)
      updateUser(form)
      toast.success('Profile saved')
    } catch {
      toast.error('Profile was not saved. Try again.')
    }
  }

  return (
    <>
      <PageHeader title="Profile" />
      <form onSubmit={save} className="panel p-6 space-y-5 max-w-lg">
        <Field label="Name" id="name"><input id="name" className="input" required minLength={2} value={form.name} onChange={set('name')} /></Field>
        <Field label="Phone" id="phone"><input id="phone" type="tel" className="input" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Dietary preference" id="diet">
          <select id="diet" className="input" value={form.diet} onChange={set('diet')}>
            <option value="">None</option><option value="vegetarian">Vegetarian</option><option value="vegan">Vegan</option><option value="jain">Jain</option><option value="gluten-free">Gluten-free</option>
          </select>
        </Field>
        <button className="btn-primary">Save profile</button>
      </form>
    </>
  )
}
