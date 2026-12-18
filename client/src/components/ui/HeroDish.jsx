import { useId, useMemo } from 'react'

// Deterministic pseudo-random so the artwork is identical on every render.
function rng(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const polar = (r, a) => [300 + Math.cos(a) * r, 300 + Math.sin(a) * r]

function Leaf({ x, y, rot, s = 1, fill }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M0 0C6-18 24-24 34-14 30 2 12 10 0 0Z" fill={fill} />
      <path d="M2 0C12-5 22-8 31-13" stroke="#1F4A1B" strokeOpacity=".45" strokeWidth="1.3" fill="none" />
    </g>
  )
}

function Chili({ x, y, rot, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} filter="url(#hd-soft)">
      <path d="M0 0C26-10 58-4 86 22 70 20 40 18 0 14 -6 10 -6 4 0 0Z" fill="url(#hd-chili)" />
      <path d="M0 0C-8-6-8-14-2-20" stroke="#3E6B2A" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M8 4C30-2 52 2 70 14" stroke="#fff" strokeOpacity=".35" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </g>
  )
}

function Star({ x, y, rot, s = 1 }) {
  const pts = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2
    return [Math.cos(a) * 24, Math.sin(a) * 24]
  })
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} filter="url(#hd-soft)">
      {pts.map(([px, py], i) => (
        <path key={i} d={`M0 0 L${px * 0.55 - py * 0.22} ${py * 0.55 + px * 0.22} L${px} ${py} L${px * 0.55 + py * 0.22} ${py * 0.55 - px * 0.22}Z`} fill="url(#hd-anise)" stroke="#2B160A" strokeOpacity=".5" strokeWidth=".8" />
      ))}
      <circle r="5" fill="#2B160A" opacity=".7" />
    </g>
  )
}

export default function HeroDish({ className = '' }) {
  const uid = useId().replace(/:/g, '')
  const art = useMemo(() => {
    const r = rng(7)
    const chunks = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + r() * 0.5
      const rad = 62 + r() * 62
      const [x, y] = polar(rad, a)
      return { x, y, rot: r() * 180, rx: 24 + r() * 10, ry: 17 + r() * 7 }
    })
    const leaves = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2 + r() * 0.4
      const rad = 38 + r() * 98
      const [x, y] = polar(rad, a)
      return { x, y, rot: r() * 360, s: 0.55 + r() * 0.55, tone: i % 3 }
    })
    const rings = Array.from({ length: 7 }, () => {
      const a = r() * Math.PI * 2
      const [x, y] = polar(40 + r() * 100, a)
      return { x, y, rot: r() * 90 }
    })
    return { chunks, leaves, rings }
  }, [])
  const greens = ['#4C8A3C', '#6BAE4D', '#3A7233']
  const i = (n) => `${uid}-${n}`
  return (
    <svg viewBox="0 0 600 600" className={className} role="img" aria-label="A bowl of butter chicken with coriander, surrounded by whole spices">
      <defs>
        <radialGradient id="hd-chili" cx="30%" cy="30%" r="90%"><stop offset="0" stopColor="#F2553A" /><stop offset="1" stopColor="#8E1E14" /></radialGradient>
        <radialGradient id="hd-anise" cx="40%" cy="35%" r="80%"><stop offset="0" stopColor="#9A5A2C" /><stop offset="1" stopColor="#4C2711" /></radialGradient>
        <filter id="hd-soft" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="8" stdDeviation="7" floodColor="#000" floodOpacity=".55" /></filter>
        <filter id="hd-blur"><feGaussianBlur stdDeviation="4" /></filter>
        <filter id={i('shadow')} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="26" stdDeviation="22" floodColor="#000" floodOpacity=".7" /></filter>
        <radialGradient id={i('plate')} cx="38%" cy="30%" r="85%"><stop offset="0" stopColor="#FFFBF0" /><stop offset=".6" stopColor="#EFE4CC" /><stop offset="1" stopColor="#C9B994" /></radialGradient>
        <radialGradient id={i('well')} cx="45%" cy="40%" r="75%"><stop offset="0" stopColor="#F7F0DF" /><stop offset="1" stopColor="#DCCDAE" /></radialGradient>
        <radialGradient id={i('sauce')} cx="42%" cy="36%" r="75%"><stop offset="0" stopColor="#F29A3C" /><stop offset=".45" stopColor="#E0702A" /><stop offset="1" stopColor="#A9421A" /></radialGradient>
        <radialGradient id={i('meat')} cx="35%" cy="30%" r="85%"><stop offset="0" stopColor="#E8873A" /><stop offset=".6" stopColor="#B9521C" /><stop offset="1" stopColor="#7C2E0F" /></radialGradient>
        <radialGradient id={i('cream')} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#FFF6E2" /><stop offset="1" stopColor="#F0D9AA" /></radialGradient>
        <radialGradient id={i('glow')} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#E3A94B" stopOpacity=".42" /><stop offset="1" stopColor="#E3A94B" stopOpacity="0" /></radialGradient>
        <linearGradient id={i('sheen')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <clipPath id={i('sauceclip')}><circle cx="300" cy="300" r="176" /></clipPath>
      </defs>

      <circle cx="300" cy="300" r="300" fill={`url(#${i('glow')})`} />
      <circle cx="300" cy="300" r="272" fill="none" stroke="#D4AF6A" strokeOpacity=".28" strokeWidth="1.5" strokeDasharray="2 9" />

      {/* Whole spices behind the plate */}
      <g opacity=".9">
        <Star x={84} y={150} rot={12} s={1.15} />
        <Star x={538} y={462} rot={40} s={0.9} />
        <Chili x={20} y={400} rot={-28} s={1} />
        <Chili x={470} y={50} rot={150} s={0.9} />
        {[[110, 500, 20], [560, 150, -30], [48, 300, 64], [520, 330, 8]].map(([x, y, rot], k) => (
          <g key={k} transform={`translate(${x} ${y}) rotate(${rot})`} filter="url(#hd-soft)">
            <ellipse rx="17" ry="9" fill="#9BB46A" />
            <path d="M-17 0Q0-6 17 0" stroke="#5E7B35" strokeWidth="1.4" fill="none" />
            <path d="M-12 0Q0 6 12 0" stroke="#5E7B35" strokeWidth="1" fill="none" opacity=".6" />
          </g>
        ))}
        <g transform="translate(66 546)" filter="url(#hd-soft)">
          <path d="M0 0a34 34 0 0 1 68 0Z" fill="#F2D24B" />
          <path d="M6 0a28 28 0 0 1 56 0Z" fill="#F9E88A" />
          {[10, 22, 34, 46, 58].map((x) => <path key={x} d={`M34 0L${x} -26`} stroke="#E0B92E" strokeWidth="1.2" />)}
        </g>
      </g>

      {/* Plate */}
      <g filter={`url(#${i('shadow')})`}>
        <circle cx="300" cy="300" r="252" fill={`url(#${i('plate')})`} />
      </g>
      <circle cx="300" cy="300" r="252" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" />
      <circle cx="300" cy="300" r="214" fill={`url(#${i('well')})`} />
      <circle cx="300" cy="300" r="214" fill="none" stroke="#8D7A50" strokeOpacity=".22" strokeWidth="2" />
      <path d="M96 190a230 230 0 0 1 120-110" stroke={`url(#${i('sheen')})`} strokeWidth="14" strokeLinecap="round" fill="none" opacity=".8" />

      {/* Curry */}
      <circle cx="300" cy="300" r="180" fill="#6B2A0E" opacity=".35" />
      <circle cx="300" cy="300" r="176" fill={`url(#${i('sauce')})`} />
      <g clipPath={`url(#${i('sauceclip')})`}>
        <path d="M150 290C170 190 300 170 360 220s20 130-50 130-90-80-30-100 70 40 20 60" fill="none" stroke={`url(#${i('cream')})`} strokeWidth="14" strokeLinecap="round" opacity=".9" />
        <path d="M200 400C260 460 380 440 420 350" fill="none" stroke="#F8DDA6" strokeWidth="5" strokeLinecap="round" opacity=".55" />
        {art.chunks.map((c, k) => (
          <g key={k} transform={`rotate(${c.rot} ${c.x} ${c.y})`} filter="url(#hd-soft)">
            <ellipse cx={c.x} cy={c.y} rx={c.rx} ry={c.ry} fill={`url(#${i('meat')})`} />
            <ellipse cx={c.x - 6} cy={c.y - 5} rx={c.rx * 0.5} ry={c.ry * 0.38} fill="#F6B66A" opacity=".55" />
            <path d={`M${c.x - c.rx * 0.5} ${c.y + 3}h${c.rx}`} stroke="#3A1405" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
          </g>
        ))}
        {art.leaves.map((l, k) => <Leaf key={k} x={l.x} y={l.y} rot={l.rot} s={l.s} fill={greens[l.tone]} />)}
        {art.rings.map((c, k) => (
          <g key={k} transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`}>
            <ellipse rx="13" ry="9" fill="none" stroke="#D8301F" strokeWidth="4" />
            <ellipse rx="13" ry="9" fill="none" stroke="#FF8A6E" strokeWidth="1" opacity=".7" />
          </g>
        ))}
        <ellipse cx="262" cy="218" rx="86" ry="28" fill="#fff" opacity=".13" transform="rotate(-18 262 218)" />
      </g>
      <circle cx="300" cy="300" r="176" fill="none" stroke="#5A2209" strokeOpacity=".4" strokeWidth="3" />

      {/* Foreground spices */}
      <Chili x={402} y={452} rot={-20} s={0.95} />
      <Star x={118} y={438} rot={-8} s={0.9} />
      <g filter="url(#hd-blur)" opacity=".55"><Star x={560} y={240} rot={20} s={0.8} /></g>
      <Leaf x={512} y={420} rot={-30} s={1.5} fill="#4C8A3C" />
      <Leaf x={80} y={92} rot={40} s={1.3} fill="#6BAE4D" />
    </svg>
  )
}
