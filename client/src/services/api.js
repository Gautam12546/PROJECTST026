import axios from 'axios'
import { API_BASE_URL } from './config'

const api = axios.create({ baseURL: API_BASE_URL, timeout: 15000, withCredentials: true })
export function expired() {
  window.dispatchEvent(new Event('restro:expired'))
}
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.startsWith('/auth/')) expired()
    if (error.response?.data?.code === 'SUBSCRIPTION_REQUIRED') {
      const slug = error.config?.url?.match(/^\/restaurants\/([^/]+)/)?.[1]
      window.dispatchEvent(new CustomEvent('restro:subscription-required', { detail: { slug } }))
    }
    error.message = error.response?.data?.message || 'Could not reach the restaurant. Please try again.'
    return Promise.reject(error)
  },
)
const data = (promise) => promise.then((r) => r.data)
export const authService = {
  login: (email, password, remember = false) =>
    data(api.post('/auth/login', { email, password, remember })),
  register: (body) => data(api.post('/auth/register', body)),
  acceptStaffInvite: (token, password) => data(api.post(`/auth/staff-invites/${token}/accept`, { password })),
  createGuestSession: () => data(api.post('/auth/guest-session', {})),
  logout: () => data(api.post('/auth/logout')),
  getMe: () => data(api.get('/auth/me')),
  forgotPassword: (email) => data(api.post('/auth/forgot-password', { email })),
  resetPassword: (token, password) => data(api.post('/auth/reset-password', { token, password })),
  verifyEmail: (token) => data(api.post('/auth/verify-email', { token })),
  resendVerification: (email) => data(api.post('/auth/resend-verification', { email })),
  updateProfile: (body) => data(api.put('/auth/profile', body)),
}
export default api
