import { useId } from 'react'

/** A gleaming serving cloche inside a gold ring. Used in the chef's selection section. */
export default function Cloche({ className = '' }) {
  const uid = useId().replace(/:/g, '')
  const i = (n) => `${uid}-${n}`
  return (
    <svg viewBox="0 0 420 420" className={className} role="img" aria-label="A silver serving cloche with steam rising">
      <defs>
        <linearGradient id={i('ring')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F1D58E" /><stop offset=".5" stopColor="#B88A3A" /><stop offset="1" stopColor="#E8C778" /></linearGradient>
        <radialGradient id={i('bg')} cx="50%" cy="40%" r="65%"><stop offset="0" stopColor="#3A2A1B" /><stop offset="1" stopColor="#15100C" /></radialGradient>
        <linearGradient id={i('dome')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8E8578" /><stop offset=".22" stopColor="#F3EFE6" /><stop offset=".45" stopColor="#C9C1B3" /><stop offset=".75" stopColor="#7A7266" /><stop offset="1" stopColor="#B9B1A3" /></linearGradient>
        <linearGradient id={i('plate')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#9C9486" /><stop offset=".5" stopColor="#F4F0E6" /><stop offset="1" stopColor="#8C8478" /></linearGradient>
        <radialGradient id={i('knob')} cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#FFF3C9" /><stop offset="1" stopColor="#A87A2E" /></radialGradient>
        <clipPath id={i('clip')}><circle cx="210" cy="210" r="186" /></clipPath>
      </defs>
      <circle cx="210" cy="210" r="204" fill="none" stroke={`url(#${i('ring')})`} strokeWidth="9" />
      <circle cx="210" cy="210" r="192" fill={`url(#${i('bg')})`} />
      <g clipPath={`url(#${i('clip')})`}>
        <circle cx="210" cy="190" r="150" fill="#D4AF6A" opacity=".12" />
        {[160, 200, 240].map((x, k) => (
          <path key={x} className="animate-steam" style={{ animationDelay: `${k * 0.9}s`, transformOrigin: `${x}px 120px` }} d={`M${x} 140c-14-16 14-28 0-46s14-26 0-44`} stroke="#F6EFE0" strokeOpacity=".55" strokeWidth="7" strokeLinecap="round" fill="none" />
        ))}
        <ellipse cx="210" cy="332" rx="150" ry="22" fill="#000" opacity=".45" />
        <path d="M60 300a150 150 0 0 1 300 0Z" transform="translate(0 4)" fill={`url(#${i('dome')})`} />
        <path d="M86 290a124 124 0 0 1 70-104" stroke="#fff" strokeOpacity=".75" strokeWidth="10" strokeLinecap="round" fill="none" />
        <rect x="40" y="298" width="340" height="14" rx="7" fill={`url(#${i('plate')})`} />
        <path d="M70 322h280" stroke="#fff" strokeOpacity=".25" strokeWidth="4" strokeLinecap="round" />
        <rect x="196" y="140" width="28" height="12" rx="6" fill="#8F6A28" />
        <circle cx="210" cy="132" r="17" fill={`url(#${i('knob')})`} />
      </g>
    </svg>
  )
}
