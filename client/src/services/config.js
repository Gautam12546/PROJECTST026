// Live mode is the default. Demo mode is a browser-only preview with sample data.
export const DEMO_MODE = !import.meta.env.PROD && import.meta.env.VITE_DEMO_MODE === 'true'
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api')
).replace(/\/$/, '')
export const PUBLIC_URL = (import.meta.env.VITE_PUBLIC_URL || '').replace(/\/$/, '')
