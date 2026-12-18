/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Premium restaurant palette: espresso surfaces, champagne gold, claret wine.
        // Values live in src/index.css so light and dark share one set of class names.
        restro: {
          bg: v('surface'),
          'bg-elevated': v('raised'),
          'bg-card': v('card'),
          'bg-glass': 'rgb(var(--card) / 0.72)',
          border: v('line'),
          gold: v('brand'),
          'gold-light': v('brand-hi'),
          'gold-dark': v('brand-lo'),
          'on-brand': v('on-brand'),
          orange: v('ember'),
          wine: v('wine'),
          'wine-soft': v('wine-soft'),
          'text-primary': v('ink'),
          'text-secondary': v('secondary'),
          'text-muted': v('muted'),
          success: v('success'),
          'success-bg': 'rgb(var(--success) / 0.12)',
          warning: v('brand'),
          'warning-bg': 'rgb(var(--brand) / 0.12)',
          error: v('danger'),
          'error-bg': 'rgb(var(--danger) / 0.12)',
        },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        body: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'display-xl': ['clamp(2.9rem, 5.6vw, 4.9rem)', { lineHeight: '1.02', letterSpacing: '-0.015em', fontWeight: '600' }],
        'display-lg': ['clamp(2.5rem, 5vw, 4rem)', { lineHeight: '1.05', letterSpacing: '-0.01em', fontWeight: '600' }],
        'display-md': ['clamp(2.1rem, 4vw, 3rem)', { lineHeight: '1.1', letterSpacing: '-0.01em', fontWeight: '600' }],
        'display-sm': ['clamp(1.7rem, 3vw, 2.25rem)', { lineHeight: '1.15', fontWeight: '600' }],
        'heading-xl': ['2rem', { lineHeight: '1.2', fontWeight: '600' }],
        'heading-lg': ['1.65rem', { lineHeight: '1.25', fontWeight: '600' }],
        'heading-md': ['1.4rem', { lineHeight: '1.3', fontWeight: '600' }],
        'heading-sm': ['1.2rem', { lineHeight: '1.3', fontWeight: '600' }],
        'body-lg': ['1.125rem', { lineHeight: '1.65' }],
        'body-sm': ['0.875rem', { lineHeight: '1.5' }],
      },
      boxShadow: {
        gold: '0 12px 36px -12px rgb(var(--brand) / 0.55)',
        glow: '0 0 60px -12px rgb(var(--brand) / 0.35)',
        'glow-lg': '0 20px 80px -20px rgb(0 0 0 / 0.6)',
        card: '0 1px 0 rgb(255 255 255 / 0.04) inset, 0 18px 40px -22px rgb(0 0 0 / 0.7)',
      },
      keyframes: {
        slideUp: { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'none' } },
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        scaleIn: { from: { opacity: '0', transform: 'scale(.96)' }, to: { opacity: '1', transform: 'none' } },
        floaty: { '0%,100%': { transform: 'translateY(0) rotate(0)' }, '50%': { transform: 'translateY(-10px) rotate(1.5deg)' } },
        steam: { '0%': { opacity: '0', transform: 'translateY(8px) scaleX(1)' }, '40%': { opacity: '.7' }, '100%': { opacity: '0', transform: 'translateY(-26px) scaleX(1.25)' } },
      },
      animation: {
        'slide-up': 'slideUp .8s cubic-bezier(.2,.7,.2,1) both',
        'fade-in': 'fadeIn .6s ease both',
        'scale-in': 'scaleIn .35s ease both',
        floaty: 'floaty 7s ease-in-out infinite',
        steam: 'steam 3.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
