import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowRight, ChevronLeft, ChevronRight, Clock, MapPin, Phone, Mail, ScanLine, Quote, Navigation } from 'lucide-react'
import HeroDish from '@components/ui/HeroDish'
import Cloche from '@components/ui/Cloche'
import { Stars, SectionHeading } from '@components/ui/kit'
import { MenuBrowser } from '@features/menu/MenuView'
import { useRestaurant } from '@features/store'
import { useReviews } from '@features/reviews'
import { useSEO } from '@utils/seo'
import { inr, mapsLink } from '@utils/format'
import { PUBLIC_URL } from '@services/config'

function Hero({ r, reviews }) {
  const home = `/r/${r.slug}`
  const info = [
    [Clock, 'Opening hours', r.hours],
    [MapPin, 'Find us', (r.address || '').split(',').slice(0, 2).join(',')],
    [Phone, 'Call to reserve', r.phone],
  ].filter(([, , v]) => v)
  return (
    <section className="relative overflow-hidden grain">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_74%_42%,rgb(var(--hero-glow)/0.2),transparent_70%),radial-gradient(ellipse_32%_40%_at_0%_55%,rgb(var(--wine)/var(--wine-a)),transparent_70%)]" />
      <div className="relative max-w-7xl mx-auto px-4 md:px-8 pt-8 pb-20 lg:pt-14 lg:pb-28 grid gap-12 lg:grid-cols-[1.02fr_1fr] lg:items-center">
        <div className="animate-slide-up">
          <p className="eyebrow">{r.cuisine}</p>
          {r.logo && <img src={r.logo} alt="" className="w-16 h-16 rounded-full object-cover border border-restro-gold/60 mb-4" />}
          <h1 className="font-display text-display-xl mt-5 break-words">{r.name}</h1>
          {r.tagline && <p className="font-display italic text-heading-lg text-restro-gold mt-4">{r.tagline}</p>}
          <p className="text-body-lg text-restro-text-secondary mt-6 max-w-lg">{r.about}</p>

          <dl className="mt-9 grid gap-5 sm:grid-cols-3 max-w-2xl">
            {info.map(([Icon, label, value]) => (
              <div key={label} className="flex sm:flex-col gap-3 sm:gap-2">
                <Icon size={20} className="text-restro-gold shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <dt className="text-[0.68rem] uppercase tracking-[0.2em] text-restro-text-muted">{label}</dt>
                  <dd className="text-sm font-medium mt-1 leading-snug">{value}</dd>
                </div>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap gap-3 mt-10">
            <Link to={`${home}/menu`} className="btn-primary !px-8 !py-3.5">Order now <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link to={`${home}#menu`} className="btn-secondary !px-8 !py-3.5">See menu</Link>
          </div>

          <div className="flex items-center gap-4 mt-10 pt-8 border-t border-restro-border/70 max-w-md">
            <span className="grid place-items-center w-12 h-12 rounded-full border border-restro-gold/60 bg-restro-gold/10 text-restro-gold font-display font-bold text-xl">
              {reviews.average ? reviews.average.toFixed(1) : '★'}
            </span>
            <div>
              {reviews.count ? (
                <>
                  <Stars value={reviews.average} />
                  <p className="text-sm text-restro-text-secondary mt-1">{reviews.count} guest {reviews.count === 1 ? 'rating' : 'ratings'}</p>
                </>
              ) : (
                <>
                  <p className="font-display text-lg font-semibold">Dine in or takeaway</p>
                  <p className="text-sm text-restro-text-secondary">Order straight from your phone.</p>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[560px] animate-fade-in">
          <div aria-hidden="true" className="absolute -inset-6 rounded-full border border-restro-gold/20" />
          <div aria-hidden="true" className="absolute -inset-14 rounded-full border border-restro-gold/10" />
          <HeroDish className="relative w-full h-auto animate-floaty drop-shadow-[0_30px_50px_rgba(0,0,0,0.5)]" />
        </div>
      </div>
    </section>
  )
}

function Specials({ r, menu, categories }) {
  const rows = categories.slice(0, 4).map((cat) => [cat, menu.filter((m) => m.category === cat && m.available).slice(0, 2)]).filter(([, l]) => l.length)
  return (
    <section id="specials" className="relative border-y border-restro-border bg-restro-bg-elevated overflow-hidden">
      <div aria-hidden="true" className="absolute -left-48 top-1/2 -translate-y-1/2 w-[30rem] h-[30rem] rounded-full bg-restro-wine/10 blur-3xl" />
      <div className="relative max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-28 grid gap-14 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <SectionHeading eyebrow="Chef’s selection" title="A table worth sitting down for" text="Our kitchen’s favourites, course by course. Order them one by one, or share them all." />
          <div className="mt-10 space-y-7">
            {rows.map(([label, list]) => (
              <div key={label} className="border-b border-restro-border/80 pb-5">
                <p className="text-[0.7rem] uppercase tracking-[0.24em] text-restro-gold font-semibold">{label}</p>
                <ul className="mt-2.5 space-y-1.5">
                  {list.map((m) => (
                    <li key={m.id} className="flex items-baseline gap-3">
                      <span className="font-display text-[1.3rem] font-semibold">{m.name}</span>
                      <span aria-hidden="true" className="flex-1 border-b border-dotted border-restro-text-muted/40 translate-y-[-4px]" />
                      <span className="font-mono text-sm text-restro-gold">{inr(m.price)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <Link to={`/r/${r.slug}/menu`} className="btn-outline-gold mt-9">Order now <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="relative mx-auto w-full max-w-md">
          <div aria-hidden="true" className="absolute inset-6 rounded-full bg-restro-gold/15 blur-3xl" />
          <Cloche className="relative w-full h-auto drop-shadow-[0_30px_40px_rgba(0,0,0,0.5)]" />
        </div>
      </div>
    </section>
  )
}

const STEPS = [
  ['Scan the code on your table', 'Your table is already chosen. There is nothing to install.'],
  ['Pick your dishes', 'Prices and availability are always live, down to the last portion.'],
  ['Relax, we bring it over', 'Follow the order from the kitchen to your table, step by step.'],
]

function OrderFromTable({ r, tables }) {
  const base = PUBLIC_URL || window.location.origin
  const first = tables[0]?.id ?? 1
  return (
    <section id="how" className="relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-28 grid gap-14 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div className="relative mx-auto w-full max-w-sm order-2 lg:order-1">
          <div aria-hidden="true" className="absolute -inset-10 rounded-full border border-restro-gold/15" />
          <div aria-hidden="true" className="absolute -inset-20 rounded-full border border-restro-gold/10" />
          <div className="relative mx-auto w-[15.5rem] rounded-[2.4rem] border-[7px] border-[#2A2118] bg-[#120D09] p-3 shadow-glow-lg">
            <div className="mx-auto h-5 w-20 rounded-full bg-[#2A2118] mb-3" aria-hidden="true" />
            <div className="rounded-[1.5rem] bg-gradient-to-b from-[#241A12] to-[#15100B] p-4 text-center">
              <p className="font-display text-xl font-bold text-[#F6EFE0]">{r.name}</p>
              <p className="text-[0.62rem] uppercase tracking-[0.22em] text-[#D4AF6A] mt-1">Table {first}</p>
              <div className="mt-4 rounded-2xl bg-white p-3 mx-auto w-fit">
                <QRCodeSVG value={`${base}/r/${r.slug}/table/${first}`} size={132} marginSize={0} fgColor="#1A120A" />
              </div>
              <p className="text-[0.7rem] text-[#C4B8A4] mt-4 flex items-center justify-center gap-1.5">
                <ScanLine size={12} aria-hidden="true" /> Scan to order
              </p>
              <div className="mt-4 h-9 rounded-xl bg-gradient-to-b from-[#E8CB8E] to-[#D4AF6A] text-[#1A120A] text-xs font-semibold grid place-items-center">View menu</div>
            </div>
          </div>
          <span aria-hidden="true" className="absolute -left-4 top-24 w-9 h-9 rounded-full bg-restro-gold/80 shadow-gold animate-floaty" />
          <span aria-hidden="true" className="absolute -right-6 bottom-28 w-6 h-6 rounded-full bg-restro-wine shadow-lg animate-floaty" style={{ animationDelay: '1.2s' }} />
        </div>
        <div className="order-1 lg:order-2">
          <SectionHeading eyebrow="Order from your table" title="Scan, choose, relax" text="No waiting for the menu or the bill. Order from your phone at the table, or ahead for takeaway." />
          <ol className="mt-10">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="relative flex gap-5 pb-8 last:pb-0">
                {i < STEPS.length - 1 && <span aria-hidden="true" className="absolute left-[19px] top-11 bottom-1 w-px bg-restro-border" />}
                <span className="shrink-0 w-10 h-10 rounded-full border border-restro-gold text-restro-gold font-display font-bold text-lg grid place-items-center bg-restro-gold/10">{i + 1}</span>
                <div>
                  <h3 className="font-display text-heading-md">{title}</h3>
                  <p className="text-restro-text-secondary mt-1 max-w-md">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link to={`/r/${r.slug}/table/${first}`} className="btn-primary mt-9">Try it with table {first} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  )
}

function Reviews({ r, reviews }) {
  const track = useRef(null)
  const scroll = (dir) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: 'smooth' })
  return (
    <section id="reviews" className="border-t border-restro-border bg-restro-bg-elevated">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading eyebrow="Guest reviews" title="Kind words from our table">
            {reviews.count > 0 && (
              <p className="mt-4 flex items-center gap-3 text-restro-text-secondary">
                <Stars value={reviews.average} size={18} />
                <span><strong className="text-restro-text-primary">{reviews.average?.toFixed(1)}</strong> from {reviews.count} {reviews.count === 1 ? 'rating' : 'ratings'}</span>
              </p>
            )}
          </SectionHeading>
          {reviews.reviews.length > 1 && (
            <div className="flex gap-2">
              <button className="btn-secondary !p-2.5 !rounded-full" onClick={() => scroll(-1)} aria-label="Previous reviews"><ChevronLeft size={18} /></button>
              <button className="btn-secondary !p-2.5 !rounded-full" onClick={() => scroll(1)} aria-label="Next reviews"><ChevronRight size={18} /></button>
            </div>
          )}
        </div>
        {reviews.reviews.length ? (
          <ul ref={track} className="mt-10 flex gap-5 overflow-x-auto snap-x snap-mandatory pb-4 -mx-4 px-4 md:mx-0 md:px-0">
            {reviews.reviews.map((rv, i) => (
              <li key={i} className="snap-start shrink-0 w-[86%] sm:w-[calc(50%-0.65rem)] lg:w-[calc(33.333%-0.9rem)] panel p-7 flex flex-col">
                <Quote size={26} className="text-restro-gold/60" aria-hidden="true" />
                <p className="mt-3 text-restro-text-primary/90 leading-relaxed flex-1">{rv.review}</p>
                <div className="flex items-center justify-between mt-6 pt-5 border-t border-restro-border">
                  <div className="flex items-center gap-3">
                    <span className="grid place-items-center w-10 h-10 rounded-full bg-restro-gold/15 text-restro-gold font-display font-bold">{rv.name[0]}</span>
                    <div>
                      <p className="font-semibold text-sm">{rv.name}</p>
                      <p className="text-xs text-restro-text-muted">{new Date(rv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                  </div>
                  <Stars value={rv.rating} size={14} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="panel p-10 mt-10 text-center max-w-2xl mx-auto">
            <p className="font-display text-heading-md">Be the first to leave a review</p>
            <p className="text-restro-text-secondary mt-2 mb-6">Order a meal, then rate it from your order page. Real reviews from our guests appear here.</p>
            <Link to={`/r/${r.slug}/menu`} className="btn-primary">Order now</Link>
          </div>
        )}
      </div>
    </section>
  )
}

function Contact({ r }) {
  const cards = [
    [MapPin, 'Address', r.address, r.address && { href: mapsLink(r.address), label: 'Get directions', icon: Navigation }],
    [Clock, 'Opening hours', r.hours, null],
    [Phone, 'Call us', r.phone, r.phone && { href: `tel:${r.phone.replace(/\s/g, '')}`, label: 'Call now', icon: Phone }],
    [Mail, 'Write to us', r.email, r.email && { href: `mailto:${r.email}`, label: 'Send an email', icon: Mail }],
  ].filter(([, , v]) => v)
  return (
    <section id="contact" className="relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_50%_70%_at_50%_100%,rgb(var(--wine)/var(--wine-a)),transparent_70%)]" />
      <div className="relative max-w-7xl mx-auto px-4 md:px-8 py-20 lg:py-28">
        <SectionHeading center eyebrow="Visit us" title="Contact us" text="Come hungry. We would love to host you." />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mt-12">
          {cards.map(([Icon, title, value, action]) => (
            <li key={title} className="panel p-7 flex flex-col text-center items-center">
              <span className="grid place-items-center w-14 h-14 rounded-full border border-restro-gold/50 bg-restro-gold/10 text-restro-gold"><Icon size={22} aria-hidden="true" /></span>
              <h3 className="font-display text-heading-sm mt-5">{title}</h3>
              <p className="text-restro-text-secondary text-sm mt-2 flex-1 leading-relaxed">{value}</p>
              {action && (
                <a href={action.href} target={action.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="btn-outline-gold btn-sm mt-5">
                  <action.icon size={14} aria-hidden="true" /> {action.label}
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function Storefront() {
  const { restaurant: r, menu, tables, categories } = useRestaurant()
  const reviews = useReviews()
  useSEO({ title: `${r.name} | ${r.cuisine}`, description: r.about })
  if (r.acceptingOrders === false)
    return (
      <main className="mx-auto max-w-xl px-4 py-20">
        <section className="panel p-8 text-center sm:p-12">
          {r.logo && <img src={r.logo} alt="" className="mx-auto mb-5 h-16 w-16 rounded-full object-cover" />}
          <p className="eyebrow justify-center">Restro</p>
          <h1 className="mt-4 font-display text-heading-xl">Restaurant currently unavailable</h1>
          <p className="mt-3 text-restro-text-secondary">{r.name} is not accepting orders right now. Please check back later.</p>
          <Link to="/restaurants" className="btn-secondary mt-7">Browse restaurants</Link>
        </section>
      </main>
    )
  return (
    <>
      <Hero r={r} reviews={reviews} />
      <div className="max-w-7xl mx-auto px-4 md:px-8 pb-24">
        <MenuBrowser limit={10} />
      </div>
      <Specials r={r} menu={menu} categories={categories} />
      <OrderFromTable r={r} tables={tables} />
      <Reviews r={r} reviews={reviews} />
      <Contact r={r} />
    </>
  )
}
