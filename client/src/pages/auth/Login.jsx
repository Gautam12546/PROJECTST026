import { useState } from 'react'
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useAuth } from '@contexts/AuthContext'
import { Field } from '@components/ui/kit'
import { DEMO_MODE } from '@services/config'
import { homeFor } from '@utils/roles'
import AuthShell from './AuthShell'

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean().optional(),
})

const DEMOS = [['guest@demo.restro', 'Guest'], ['owner@demo.restro', 'Owner'], ['admin@demo.restro', 'Admin']]

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, logout } = useAuth()
  const [params] = useSearchParams()
  const ownerLogin = params.get('as') === 'owner'
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const from = location.state?.from?.pathname

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', remember: false },
  })

  const signIn = async ({ email, password, remember }) => {
    setIsLoading(true)
    try {
      const user = await login(email, password, remember)
      if (ownerLogin && !['owner', 'admin'].includes(user.role)) {
        await logout()
        toast.error('Use a restaurant owner account to sign in here.')
        return
      }
      toast.success('Signed in')
      navigate(from || homeFor(user.role), { replace: true })
    } catch (error) {
      toast.error(error.response?.data?.message || 'Sign in failed. Check your email and password.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthShell title={ownerLogin ? 'Owner login' : 'Sign in'} text={from ? 'Sign in to continue.' : ownerLogin ? 'Sign in to manage your restaurant.' : undefined}>
      {DEMO_MODE && (
        <div className="panel p-4 mb-4">
          <p className="text-sm text-restro-text-secondary mb-3">Demo mode. Enter with a sample account:</p>
          <div className="grid grid-cols-3 gap-2">
            {DEMOS.map(([email, label]) => <button key={email} type="button" className="btn-secondary btn-sm" disabled={isLoading} onClick={() => signIn({ email, password: 'demo' })}>{label}</button>)}
          </div>
        </div>
      )}
      <form className="panel p-6 space-y-5" onSubmit={handleSubmit(signIn)} noValidate>
        <Field label="Email" id="email" error={errors.email?.message}>
          <input {...register('email')} id="email" type="email" autoComplete="email" className="input" placeholder="you@restaurant.com" />
        </Field>
        <Field label="Password" id="password" error={errors.password?.message}>
          <div className="relative">
            <input {...register('password')} id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" className="input pr-12" />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-restro-text-muted" aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </Field>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <label className="flex items-center gap-2 text-restro-text-secondary"><input type="checkbox" className="accent-restro-gold" {...register('remember')} />Remember me</label>
          <Link to="/forgot-password" className="text-restro-gold">Forgot password?</Link>
        </div>
        <button type="submit" disabled={isLoading} className="btn-primary w-full">
          {isLoading && <Loader2 className="w-5 h-5 animate-spin" />}Sign in
        </button>
      </form>
      <p className="mt-5 text-center text-restro-text-secondary">No account? <Link to={ownerLogin ? '/register?as=owner' : '/register'} className="text-restro-gold font-medium">Create one</Link></p>
    </AuthShell>
  )
}
