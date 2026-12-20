import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useAuth } from '@contexts/AuthContext'
import { Field } from '@components/ui/kit'
import { homeFor } from '@utils/roles'
import { DEMO_MODE } from '@services/config'
import AuthShell from './AuthShell'

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters'),
  confirmPassword: z.string(),
  role: z.enum(['customer', 'owner']),
  terms: z.boolean().refine(Boolean, 'Accept the terms to continue'),
}).superRefine((d, ctx) => {
  if (d.password !== d.confirmPassword) ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'The two passwords do not match' })
})

export default function Register() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const ownerSignup = params.get('as') === 'owner'
  const { register: registerUser } = useAuth()
  const [isLoading, setIsLoading] = useState(false)
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '', role: ownerSignup ? 'owner' : 'customer', terms: false },
  })
  const role = watch('role')

  const onSubmit = async ({ confirmPassword, terms, ...data }) => {
    setIsLoading(true)
    try {
      const user = await registerUser(data)
      toast.success('Account created')
      // A new owner continues straight to opening their first restaurant.
      navigate(user.role === 'owner' ? '/owner/new' : homeFor(user.role), { replace: true })
    } catch (error) {
      toast.error(error.response?.data?.message || 'Account was not created. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const input = (name, label, type = 'text', autoComplete) => (
    <Field label={label} id={name} error={errors[name]?.message}>
      <input {...register(name)} id={name} type={type} autoComplete={autoComplete} className="input" />
    </Field>
  )

  return (
    <AuthShell title={role === 'owner' ? 'Open your restaurant' : 'Create account'} text={DEMO_MODE ? 'Demo mode: your password is not saved or sent anywhere.' : role === 'owner' ? 'Create your owner account first. You add the restaurant next.' : undefined}>
      <form className="panel p-6 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        {ownerSignup ? (
          <p className="rounded-xl border border-restro-gold/40 bg-restro-gold/10 px-4 py-3 text-sm text-restro-gold">Creating a restaurant owner account</p>
        ) : (
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="label">I am a</legend>
            {[['customer', 'Diner'], ['owner', 'Restaurant owner']].map(([v, l]) => (
              <label key={v} className={`cursor-pointer text-center rounded-xl border px-3 py-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-restro-gold ${role === v ? 'border-restro-gold bg-restro-gold/10 text-restro-gold' : 'border-restro-border text-restro-text-secondary'}`}>
                <input type="radio" value={v} {...register('role')} className="sr-only" />{l}
              </label>
            ))}
          </fieldset>
        )}
        {input('name', 'Your name', 'text', 'name')}
        {input('email', 'Email', 'email', 'email')}
        {input('password', 'Password', 'password', 'new-password')}
        {input('confirmPassword', 'Repeat password', 'password', 'new-password')}
        <div>
          <label className="flex items-start gap-2 text-sm text-restro-text-secondary"><input type="checkbox" className="mt-1 accent-restro-gold" {...register('terms')} />I agree to the terms of service and privacy policy</label>
          {errors.terms && <p className="text-restro-error text-sm mt-1" role="alert">{errors.terms.message}</p>}
        </div>
        <button type="submit" disabled={isLoading} className="btn-primary w-full">{isLoading && <Loader2 className="w-5 h-5 animate-spin" />}Create account</button>
      </form>
      <p className="mt-5 text-center text-restro-text-secondary">Have an account? <Link to="/login" className="text-restro-gold font-medium">Sign in</Link></p>
    </AuthShell>
  )
}
