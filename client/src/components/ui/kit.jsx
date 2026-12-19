import { cloneElement, isValidElement } from 'react'
import { Link } from 'react-router-dom'
import { Star, UtensilsCrossed } from 'lucide-react'

export function PageHeader({ title, text, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
      <div>
        <h1 className="font-display text-display-sm">{title}</h1>
        {text && <p className="text-restro-text-secondary mt-1 max-w-xl">{text}</p>}
      </div>
      {children}
    </div>
  )
}

export function EmptyState({ title, text, to, action }) {
  return (
    <div className="panel p-10 text-center">
      <h2 className="font-display text-heading-md">{title}</h2>
      <p className="text-restro-text-secondary mt-2 mb-6 max-w-md mx-auto">{text}</p>
      {to && (
        <Link to={to} className="btn-primary">
          {action}
        </Link>
      )}
    </div>
  )
}

const STATUS = {
  pending_payment: ['Awaiting payment', 'text-restro-gold bg-restro-warning-bg'],
  placed: ['Order sent', 'text-restro-gold bg-restro-warning-bg'],
  preparing: ['Cooking', 'text-restro-orange bg-restro-orange/10'],
  ready: ['Ready', 'text-restro-success bg-restro-success-bg'],
  served: ['Served', 'text-restro-text-secondary bg-restro-bg-elevated'],
  cancelled: ['Cancelled', 'text-restro-error bg-restro-error-bg'],
}

export function StatusBadge({ status }) {
  const [label, cls] = STATUS[status] || [status, '']
  return (
    <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${cls}`}>{label}</span>
  )
}

export function Field({ label, error, id, children }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {isValidElement(children) && error
        ? cloneElement(children, { 'aria-invalid': true, 'aria-describedby': id + '-error' })
        : children}
      {error && (
        <p id={id + '-error'} className="text-restro-error text-sm mt-1" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function Stars({ value = 0, size = 16, className = '' }) {
  return (
    <span className={`inline-flex gap-0.5 ${className}`} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} aria-hidden="true" className={n <= Math.round(value) ? 'text-restro-gold fill-restro-gold' : 'text-restro-border'} />
      ))}
    </span>
  )
}

export function SectionHeading({ eyebrow, title, text, center = false, children }) {
  return (
    <div className={center ? 'text-center flex flex-col items-center' : ''}>
      {eyebrow && <p className={`eyebrow ${center ? 'both' : ''}`}>{eyebrow}</p>}
      <h2 className="font-display text-display-md mt-3">{title}</h2>
      {text && <p className="text-restro-text-secondary mt-3 max-w-xl">{text}</p>}
      {children}
    </div>
  )
}

export const BRAND = 'Restro'
/** The platform logo by default; pass a restaurant's name and link to brand a restaurant page. */
export function Logo({ to = '/', name = BRAND, imageUrl = '' }) {
  return (
    <Link to={to} className="inline-flex items-center gap-3 group" aria-label={`${name} home`}>
      {imageUrl ? (
        <img src={imageUrl} alt="" className="w-10 h-10 rounded-full border border-restro-gold/70 object-cover" />
      ) : (
        <span className="grid place-items-center w-10 h-10 rounded-full border border-restro-gold/70 text-restro-gold bg-restro-gold/10 transition-colors group-hover:bg-restro-gold/20">
          <UtensilsCrossed size={18} aria-hidden="true" />
        </span>
      )}
      <span className="leading-none">
        <span className="block font-display font-bold text-[1.45rem] tracking-wide text-restro-text-primary">{name}</span>
      </span>
    </Link>
  )
}
