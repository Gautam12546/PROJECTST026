import { Link } from 'react-router-dom'
import { ArrowRight, QrCode, Store, Smartphone, ChefHat, Check, BadgeIndianRupee, ScanLine, BarChart3, UsersRound, Wallet, ClipboardList } from 'lucide-react'
import { SectionHeading } from '@components/ui/kit'
import { usePlan } from '@features/shops'
import { useAuth } from '@contexts/AuthContext'
import { useSEO } from '@utils/seo'
import { inr } from '@utils/format'

function Hero({ plan }) {
  const { user } = useAuth()
  return (
    <section className="relative overflow-hidden grain">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_74%_42%,rgb(var(--hero-glow)/0.2),transparent_70%),radial-gradient(ellipse_32%_40%_at_0%_55%,rgb(var(--wine)/var(--wine-a)),transparent_70%)]" />
      <div className="relative max-w-7xl mx-auto px-4 md:px-8 pt-10 pb-20 lg:pt-20 lg:pb-28 grid gap-14 lg:grid-cols-[1.05fr_1fr] lg:items-center">
        <div className="animate-slide-up">
          <p className="eyebrow">For restaurants and cafés</p>
          <h1 className="font-display text-display-xl mt-5">
            Your restaurant,
            <br />
            <span className="text-restro-gold italic swash">open for orders</span>
            <br />
            from every table
          </h1>
          <p className="text-body-lg text-restro-text-secondary mt-7 max-w-xl">
            Create your restaurant page, menu and table QR codes in minutes. Guests scan, order from their phone and follow the order to the table. Your kitchen sees every ticket live.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-10">
            <Link to={user?.role === 'owner' ? '/owner/new' : '/register?as=owner'} className="btn-primary !px-8 !py-3.5">
              Open Your Restaurant for {inr(plan.priceInr)} <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/login?as=owner" className="btn-secondary !px-8 !py-3.5">Owner Login</Link>
            <Link to="/register?as=owner" className="btn-outline-gold !px-8 !py-3.5">Owner Signup</Link>
          </div>
          <p className="mt-5 text-sm text-restro-text-muted">
            {inr(plan.priceInr)} every {plan.periodDays} days per restaurant. No setup fee, no commission on your orders.
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-md animate-fade-in">
          <div aria-hidden="true" className="absolute -inset-8 rounded-full border border-restro-gold/20" />
          <div aria-hidden="true" className="absolute -inset-16 rounded-full border border-restro-gold/10" />
          <div className="relative mx-auto w-[16rem] rounded-[2.4rem] border-[7px] border-[#2A2118] bg-[#120D09] p-3 shadow-glow-lg animate-floaty">
            <div className="mx-auto h-5 w-20 rounded-full bg-[#2A2118] mb-3" aria-hidden="true" />
            <div className="rounded-[1.5rem] bg-gradient-to-b from-[#241A12] to-[#15100B] p-4 text-center">
              <p className="font-display text-xl font-bold text-[#F6EFE0]">Your restaurant</p>
              <p className="text-[0.62rem] uppercase tracking-[0.22em] text-[#D4AF6A] mt-1">Table 7</p>
              <div className="mt-4 rounded-2xl bg-white p-3 mx-auto w-fit">
                <QrCode size={128} strokeWidth={1.4} color="#1A120A" aria-hidden="true" />
              </div>
              <p className="text-[0.7rem] text-[#C4B8A4] mt-4 flex items-center justify-center gap-1.5"><ScanLine size={12} aria-hidden="true" /> Scan to order</p>
              <div className="mt-4 h-9 rounded-xl bg-gradient-to-b from-[#E8CB8E] to-[#D4AF6A] text-[#1A120A] text-xs font-semibold grid place-items-center">View menu</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const FEATURES = [
  [Store, 'Your restaurant, your brand', 'Manage your restaurant details, logo, hours and guest-facing page.'],
  [ChefHat, 'A menu your team controls', 'Set categories, prices, photos, dietary tags, stock and availability.'],
  [QrCode, 'A QR code for every table', 'Print unique table codes that open the right restaurant menu with the table selected.'],
  [ClipboardList, 'A live kitchen board', 'Accept tickets, update order status and hear alerts when new orders arrive.'],
  [UsersRound, 'Tools for the whole team', 'Invite staff with restaurant-scoped Manager, Kitchen or Floor permissions.'],
  [BarChart3, 'Service and sales insights', 'Track waiter requests, guest feedback, sales and top-selling dishes.'],
  [Wallet, 'Payments kept separate', 'Configure your restaurant’s Razorpay account and see its guest-payment ledger.'],
  [BadgeIndianRupee, 'Simple publishing plan', 'Publish or renew each restaurant separately. Customer food payments never fund the platform plan.'],
]

function Features() {
  return (
    <section className="border-y border-restro-border bg-restro-bg-elevated">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-24">
        <SectionHeading center eyebrow="Owner tools" title="Everything your restaurant needs to take orders" text="One workspace for your menu, tables, team, kitchen and payments." />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-12">
          {FEATURES.map(([Icon, title, text]) => (
            <li key={title} className="panel p-6">
              <span className="grid place-items-center w-11 h-11 rounded-full border border-restro-gold/50 bg-restro-gold/10 text-restro-gold">
                <Icon size={19} aria-hidden="true" />
              </span>
              <h3 className="font-display text-heading-sm mt-4">{title}</h3>
              <p className="text-restro-text-secondary text-sm mt-2 leading-relaxed">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const STEPS = [
  [Store, 'Create your restaurant', 'Add your name, address and hours. You get your own page address, like restro.in/r/your-name.'],
  [ChefHat, 'Build your menu', 'Add dishes, prices and photos, set the number of tables and print one QR code per table.'],
  [BadgeIndianRupee, 'Publish for one small fee', 'Pay once for the plan and your restaurant goes live. Renew when the period ends.'],
  [Smartphone, 'Guests scan and order', 'They order from your table QR, or for takeaway. Tickets appear on your kitchen board at once.'],
]

function HowItWorks() {
  return (
    <section id="how" className="relative border-y border-restro-border bg-restro-bg-elevated">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-24">
        <SectionHeading center eyebrow="How it works" title="From sign-up to first order in an afternoon" />
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mt-14">
          {STEPS.map(([Icon, title, text], i) => (
            <li key={title} className="panel p-7 relative">
              <span className="absolute top-5 right-6 font-display text-4xl text-restro-gold/20 font-bold" aria-hidden="true">{i + 1}</span>
              <span className="grid place-items-center w-12 h-12 rounded-full border border-restro-gold/50 bg-restro-gold/10 text-restro-gold"><Icon size={20} aria-hidden="true" /></span>
              <h3 className="font-display text-heading-sm mt-5">{title}</h3>
              <p className="text-restro-text-secondary text-sm mt-2 leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const INCLUDED = [
  'Your own restaurant page and web address',
  'Unlimited dishes, with photos',
  'A QR code for every table, ready to print',
  'Dine-in and takeaway orders',
  'Live kitchen board and order history',
  'Guest reviews on your page',
  'AI assistant that answers from your menu and your documents',
  'Sales analytics',
]

function Pricing({ plan }) {
  const { user } = useAuth()
  return (
    <section id="pricing" className="relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_50%_60%_at_50%_100%,rgb(var(--wine)/var(--wine-a)),transparent_70%)]" />
      <div className="relative max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-28">
        <SectionHeading center eyebrow="Pricing" title="One plan. One small price." text="Everything is included for every restaurant. There are no tiers to compare." />
        <div className="panel max-w-xl mx-auto mt-12 p-8 sm:p-10 text-center border-restro-gold/40 shadow-glow">
          <p className="text-[0.7rem] uppercase tracking-[0.24em] text-restro-gold font-semibold">Restaurant plan</p>
          <p className="font-display mt-3">
            <span className="text-display-lg font-bold">{inr(plan.priceInr)}</span>
            <span className="text-restro-text-secondary"> / {plan.periodDays} days</span>
          </p>
          <p className="text-restro-text-secondary text-sm mt-1">per restaurant</p>
          <ul className="text-left mt-8 space-y-3">
            {INCLUDED.map((t) => (
              <li key={t} className="flex gap-3 text-sm"><Check size={18} className="text-restro-gold shrink-0 mt-0.5" aria-hidden="true" />{t}</li>
            ))}
          </ul>
          <Link to={user?.role === 'owner' ? '/owner/new' : '/register?as=owner'} className="btn-primary w-full mt-9 !py-3.5">Open your restaurant <ArrowRight size={18} aria-hidden="true" /></Link>
          <p className="text-xs text-restro-text-muted mt-4">Guests never pay Restro. They pay you at the table or the counter.</p>
        </div>
      </div>
    </section>
  )
}

export default function Landing() {
  const plan = usePlan()
  useSEO({ title: 'Restro | Restaurant ordering with table QR codes', description: 'Open your restaurant online, print table QR codes and take orders from every table. One small plan, no commission.' })
  return (
    <>
      <Hero plan={plan} />
      <Features />
      <HowItWorks />
      <Pricing plan={plan} />
    </>
  )
}
