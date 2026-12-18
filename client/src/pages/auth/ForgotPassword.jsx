import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import AuthShell from './AuthShell'
import { Field } from '@components/ui/kit'
import { authService } from '@services/auth'
import { DEMO_MODE } from '@services/config'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    try { await authService.forgotPassword(email); setSent(true) } catch { toast.error('The request failed. Try again in a moment.') }
  }
  return (
    <AuthShell title="Reset your password">
      <div className="panel p-6">
        {sent ? <p role="status">{DEMO_MODE ? 'Demo mode sends no email. Any password signs you in.' : 'If an account exists for that address, a reset link is on its way.'}</p> : (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Email" id="email"><input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <button className="btn-primary w-full">Send reset link</button>
          </form>
        )}
      </div>
      <p className="text-center mt-5"><Link to="/login" className="text-restro-gold">Back to sign in</Link></p>
    </AuthShell>
  )
}
