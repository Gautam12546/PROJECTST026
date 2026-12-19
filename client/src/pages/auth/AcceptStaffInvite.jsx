import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '@contexts/AuthContext'
import { Field } from '@components/ui/kit'
import { homeFor } from '@utils/roles'
import AuthShell from './AuthShell'

export default function AcceptStaffInvite() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { acceptStaffInvite } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirmPassword) return setError('The passwords do not match.')
    setBusy(true)
    setError('')
    try {
      const user = await acceptStaffInvite(token, password)
      toast.success('Staff access activated')
      navigate(homeFor(user.role, user.staffRole), { replace: true })
    } catch (e) {
      setError(e.message || 'This invite could not be accepted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Set up staff access" text="Choose a password to join this restaurant’s team.">
      <form className="panel p-6 space-y-4" onSubmit={submit}>
        <Field label="Password" id="staff-password">
          <input id="staff-password" type="password" autoComplete="new-password" className="input" minLength={8} maxLength={256} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" id="staff-confirm-password">
          <input id="staff-confirm-password" type="password" autoComplete="new-password" className="input" minLength={8} maxLength={256} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm text-restro-error">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="w-5 h-5 animate-spin" />}Activate staff account
        </button>
      </form>
      <p className="mt-5 text-center text-restro-text-secondary">Already set up? <Link to="/login" className="text-restro-gold">Sign in</Link></p>
    </AuthShell>
  )
}
