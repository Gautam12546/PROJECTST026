import { authService as apiAuth } from './api'
import { DEMO_MODE } from './config'
// Only demo mode reads browser profiles. Live identity comes from the server cookie.

// Browser-only stand-in for the auth API. It checks no passwords and stores none,
// so it must never be used to protect real data.
const PROFILES = 'restro_demo_profiles'

const BUILT_IN = {
  'guest@demo.restro': { name: 'Demo Guest', role: 'customer' },
  'owner@demo.restro': { name: 'Demo Owner', role: 'owner' },
  'owner2@demo.restro': { name: 'Green Leaf Owner', role: 'owner' },
  'owner3@demo.restro': { name: 'Napoli Owner', role: 'owner' },
  'admin@demo.restro': { name: 'Demo Admin', role: 'admin' },
}

export const readProfiles = () => {
  try {
    return { ...BUILT_IN, ...JSON.parse(localStorage.getItem(PROFILES) || '{}') }
  } catch {
    return { ...BUILT_IN }
  }
}

const save = (email, profile) => {
  const stored = JSON.parse(localStorage.getItem(PROFILES) || '{}')
  stored[email] = profile
  localStorage.setItem(PROFILES, JSON.stringify(stored))
}

const session = (email, profile) => ({ user: { email, ...profile }, token: `demo:${email}` })

const demoAuth = {
  async login(email) {
    const key = email.trim().toLowerCase()
    const profile = readProfiles()[key] || { name: key.split('@')[0], role: 'customer' }
    return session(key, profile)
  },
  async register({ name, email, role }) {
    const key = email.trim().toLowerCase()
    if (BUILT_IN[key]) return session(key, BUILT_IN[key])
    const profile = { name, role: role === 'owner' ? 'owner' : 'customer' }
    save(key, profile)
    return session(key, profile)
  },
  async acceptStaffInvite() {
    throw new Error('Staff invites require a live API and are not available in browser-only demo mode.')
  },
  async getMe() {
    const email = (localStorage.getItem('restro_token') || '').replace('demo:', '')
    const profile = readProfiles()[email]
    if (!email) throw new Error('Signed out')
    return { email, ...(profile || { name: email.split('@')[0], role: 'customer' }) }
  },
  async updateProfile(data) {
    const me = await demoAuth.getMe()
    const { email, ...profile } = { ...me, ...data }
    save(me.email, profile)
    return { email: me.email, ...profile }
  },
  async logout() {},
  async forgotPassword() {},
  async resetPassword() {},
  async verifyEmail() {},
  async resendVerification() {},
}

export const authService = DEMO_MODE ? demoAuth : apiAuth

let guestSessionRequest
export function createGuestSession() {
  if (DEMO_MODE) return Promise.resolve(null)
  if (!guestSessionRequest)
    guestSessionRequest = apiAuth.createGuestSession().finally(() => {
      guestSessionRequest = null
    })
  return guestSessionRequest
}
