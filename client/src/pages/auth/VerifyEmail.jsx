import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AuthShell from './AuthShell'
import { authService } from '@services/auth'

export default function VerifyEmail() {
  const { token } = useParams()
  const [state, setState] = useState('Checking your link…')
  useEffect(() => {
    authService.verifyEmail(token).then(
      () => setState('Your email is verified.'),
      () => setState('This link has expired or is not valid. Sign in to request a new one.'),
    )
  }, [token])
  return (
    <AuthShell title="Email verification">
      <div className="panel p-6 text-center"><p role="status" className="mb-5">{state}</p><Link to="/login" className="btn-primary">Go to sign in</Link></div>
    </AuthShell>
  )
}
