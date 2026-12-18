import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import AuthShell from './AuthShell'
import { Field } from '@components/ui/kit'
import { authService } from '@services/auth'

export default function ResetPassword() {
  const { token } = useParams()
  const navigate = useNavigate()
  const [pw, setPw] = useState({ a: '', b: '' })
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    if (pw.a !== pw.b) return setError('The two passwords do not match.')
    try {
      await authService.resetPassword(token, pw.a)
      toast.success('Password updated')
      navigate('/login')
    } catch { setError('This link has expired or is not valid. Request a new one.') }
  }
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit} className="panel p-6 space-y-4">
        <Field label="New password" id="a"><input id="a" type="password" required minLength={8} autoComplete="new-password" className="input" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
        <Field label="Repeat password" id="b" error={error}><input id="b" type="password" required autoComplete="new-password" className="input" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
        <button className="btn-primary w-full">Update password</button>
      </form>
    </AuthShell>
  )
}
