import { useId, useState } from 'react'
import { shade } from '@utils/format'

// Top-down illustrations of each dish, generated from the dish's art type and three colours.
// A dish with a photo URL shows the photo instead (and falls back to the drawing if it fails).
const ring = (n, r, offset = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + offset
    return [60 + Math.cos(a) * r, 60 + Math.sin(a) * r, a]
  })

function Food({ art, colors: [main, accent, garnish], uid }) {
  const g = (n) => `url(#${uid}-${n})`
  const defs = (
    <defs>
      <radialGradient id={`${uid}-main`} cx="38%" cy="32%" r="80%">
        <stop offset="0" stopColor={shade(main, 0.3)} />
        <stop offset="0.55" stopColor={main} />
        <stop offset="1" stopColor={shade(main, -0.38)} />
      </radialGradient>
      <radialGradient id={`${uid}-acc`} cx="35%" cy="30%" r="85%">
        <stop offset="0" stopColor={shade(accent, 0.28)} />
        <stop offset="1" stopColor={shade(accent, -0.3)} />
      </radialGradient>
      <radialGradient id={`${uid}-gar`} cx="35%" cy="30%" r="85%">
        <stop offset="0" stopColor={shade(garnish, 0.3)} />
        <stop offset="1" stopColor={shade(garnish, -0.35)} />
      </radialGradient>
      <radialGradient id={`${uid}-gloss`} cx="30%" cy="25%" r="60%">
        <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
    </defs>
  )
  if (art === 'bowl')
    return (
      <>
        {defs}
        <circle cx="60" cy="60" r="38" fill={g('main')} />
        <circle cx="60" cy="60" r="38" fill="none" stroke={shade(main, -0.5)} strokeOpacity=".35" strokeWidth="2" />
        <path d="M34 62c6-18 32-24 44-8s-4 26-20 22-16-18-2-20c8-1 12 6 6 10" fill="none" stroke={accent} strokeWidth="3.6" strokeLinecap="round" opacity=".9" />
        {[[46, 52, 9, 6], [72, 50, 8, 5.5], [66, 74, 9, 6], [48, 72, 7, 5]].map(([x, y, rx, ry], i) => (
          <g key={i} transform={`rotate(${i * 47} ${x} ${y})`}>
            <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={shade(main, -0.32)} />
            <ellipse cx={x - 2} cy={y - 1.5} rx={rx * 0.55} ry={ry * 0.45} fill={shade(main, 0.05)} opacity=".8" />
          </g>
        ))}
        {[[40, 44], [80, 64], [58, 82], [74, 40], [44, 66]].map(([x, y], i) => (
          <g key={i} transform={`rotate(${i * 62} ${x} ${y})`}>
            <path d={`M${x - 5} ${y} Q${x} ${y - 4.5} ${x + 5} ${y} Q${x} ${y + 4.5} ${x - 5} ${y}Z`} fill={g('gar')} />
            <path d={`M${x - 4} ${y} H${x + 4}`} stroke={shade(garnish, -0.4)} strokeWidth=".6" />
          </g>
        ))}
        <ellipse cx="48" cy="40" rx="16" ry="8" fill={g('gloss')} transform="rotate(-25 48 40)" />
      </>
    )
  if (art === 'skewer')
    return (
      <>
        {defs}
        <g transform="rotate(-24 60 60)">
          {[44, 70].map((y) => (
            <g key={y}>
              <rect x="14" y={y - 1.2} width="94" height="2.4" rx="1.2" fill="#C9A66B" />
              {[28, 44, 60, 76].map((x, i) => (
                <g key={x}>
                  <rect x={x - 3} y={y - 9} width="15" height="18" rx="6" fill={i % 2 ? g('acc') : g('main')} />
                  <rect x={x - 1} y={y - 7} width="5" height="7" rx="2.5" fill="#fff" opacity=".22" />
                  <path d={`M${x + 4} ${y - 8}v16`} stroke="#000" strokeOpacity=".22" strokeWidth="1.4" />
                </g>
              ))}
            </g>
          ))}
          <circle cx="98" cy="57" r="7" fill={g('gar')} />
          <circle cx="96" cy="55" r="2.4" fill="#fff" opacity=".3" />
        </g>
      </>
    )
  if (art === 'rounds')
    return (
      <>
        {defs}
        <circle cx="60" cy="60" r="32" fill={accent} opacity="0.22" />
        {ring(3, 15, -0.5).map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y + 2.5} r="13.5" fill="#000" opacity=".25" />
            <circle cx={x} cy={y} r="13.5" fill={g('main')} />
            <circle cx={x - 4.5} cy={y - 5} r="5" fill={g('gloss')} />
            <circle cx={x + 3} cy={y + 3} r="2.6" fill={g('gar')} />
            <circle cx={x - 2} cy={y + 5} r="1.4" fill={g('gar')} />
          </g>
        ))}
      </>
    )
  if (art === 'rice')
    return (
      <>
        {defs}
        <ellipse cx="60" cy="64" rx="36" ry="33" fill="#000" opacity=".18" />
        <circle cx="60" cy="60" r="35" fill={g('main')} />
        {[...ring(16, 27), ...ring(10, 17, 0.3), ...ring(5, 7, 1)].map(([x, y, a], i) => (
          <ellipse key={i} cx={x} cy={y} rx="4.2" ry="1.4" fill={i % 5 === 0 ? accent : i % 4 === 0 ? garnish : '#FFF6DD'} opacity={i % 3 ? 0.85 : 0.6} transform={`rotate(${a * 90 + i * 23} ${x} ${y})`} />
        ))}
        <path d="M54 52q6-6 12 0M60 46v10" stroke={garnish} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <circle cx="46" cy="46" r="12" fill={g('gloss')} />
      </>
    )
  if (art === 'bread')
    return (
      <>
        {defs}
        <path d="M31 66c-4-26 22-40 42-30s30 36 10 48-49 8-52-18z" fill="#000" opacity=".22" transform="translate(0 3)" />
        <path d="M31 62c-3-24 22-36 40-28s28 34 10 45-47 8-50-17z" fill={g('main')} />
        {[[49, 48, 7], [70, 63, 9], [52, 72, 5], [76, 45, 4], [40, 62, 3]].map(([x, y, r]) => (
          <ellipse key={x + y} cx={x} cy={y} rx={r} ry={r * 0.65} fill={g('acc')} opacity="0.6" />
        ))}
        <path d="M44 62c10-8 20 8 34-3" stroke={garnish} strokeWidth="2.6" fill="none" strokeLinecap="round" opacity=".9" />
        <ellipse cx="50" cy="44" rx="14" ry="6" fill={g('gloss')} transform="rotate(-20 50 44)" />
      </>
    )
  return (
    <>
      {defs}
      <circle cx="60" cy="60" r="33" fill="#DCE7EA" opacity="0.2" />
      <circle cx="60" cy="60" r="28" fill={g('main')} />
      <circle cx="60" cy="60" r="28" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="1.5" />
      <circle cx="53" cy="53" r="9" fill={g('acc')} />
      <circle cx="53" cy="53" r="9" fill="none" stroke={shade(accent, -0.3)} strokeWidth="1" />
      <ellipse cx="70" cy="68" rx="9" ry="4" fill={g('gar')} transform="rotate(35 70 68)" />
      <path d="M62 60L100 20" stroke="#D4AF6A" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="50" cy="46" rx="10" ry="5" fill={g('gloss')} transform="rotate(-30 50 46)" />
    </>
  )
}

export function PlateSvg({ item, className = 'w-24 h-24' }) {
  const uid = useId().replace(/:/g, '')
  const drink = item.art === 'glass'
  const bowl = item.art === 'bowl'
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-plate`} cx="40%" cy="32%" r="85%">
          <stop offset="0" stopColor={bowl ? '#B07A4A' : '#FFFBF1'} />
          <stop offset="1" stopColor={bowl ? '#5A3220' : '#D9CDB4'} />
        </radialGradient>
        <radialGradient id={`${uid}-well`} cx="45%" cy="40%" r="75%">
          <stop offset="0" stopColor={bowl ? '#4A2A1A' : '#F6EFE0'} />
          <stop offset="1" stopColor={bowl ? '#2A170E' : '#E3D8C1'} />
        </radialGradient>
        <radialGradient id={`${uid}-coaster`} cx="40%" cy="35%" r="80%">
          <stop offset="0" stopColor="#4A3D31" />
          <stop offset="1" stopColor="#1E1814" />
        </radialGradient>
      </defs>
      {!drink ? (
        <>
          <circle cx="60" cy="60" r="57" fill={`url(#${uid}-plate)`} />
          <circle cx="60" cy="60" r="57" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1" />
          <circle cx="60" cy="60" r="46" fill={`url(#${uid}-well)`} />
          <circle cx="60" cy="60" r="46" fill="none" stroke="#000" strokeOpacity=".08" strokeWidth="1.5" />
        </>
      ) : (
        <>
          <circle cx="60" cy="60" r="54" fill={`url(#${uid}-coaster)`} />
          <circle cx="60" cy="60" r="54" fill="none" stroke="#D4AF6A" strokeOpacity=".35" strokeWidth="1" />
        </>
      )}
      <Food art={item.art} colors={item.colors || ['#D9541E', '#F1D9A5', '#3F7A35']} uid={uid} />
    </svg>
  )
}

/** A dish picture: the photo when the owner supplied one, otherwise the drawn plate. */
export default function Plate({ item, className = 'w-24 h-24' }) {
  const [broken, setBroken] = useState(false)
  if (item.image && !broken)
    return (
      <img
        src={item.image}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className={`${className} rounded-full object-cover shrink-0`}
      />
    )
  return <PlateSvg item={item} className={className} />
}
