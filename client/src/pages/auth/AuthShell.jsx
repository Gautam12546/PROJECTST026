import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import ThemeToggle from '@components/ui/ThemeToggle'
import { Logo } from '@components/ui/kit'

export default function AuthShell({ title, text, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col items-center justify-center p-4 py-12 grain">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_55%_50%_at_50%_0%,rgb(var(--hero-glow)/0.22),transparent_70%),radial-gradient(ellipse_50%_50%_at_100%_100%,rgb(var(--wine)/var(--wine-a)),transparent_70%)]" />
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
        <Link to="/" className="btn-ghost btn-sm"><ArrowLeft size={16} aria-hidden="true" /> Back to site</Link>
        <ThemeToggle />
      </div>
      <div className="relative w-full max-w-md">
        <div className="flex justify-center"><Logo /></div>
        <h1 className="font-display text-display-sm text-center mt-8">{title}</h1>
        {text && <p className="text-restro-text-secondary text-center mt-2">{text}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  )
}
