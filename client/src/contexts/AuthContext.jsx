import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authService, createGuestSession } from '@services/auth'
import { DEMO_MODE } from '@services/config'
import { useLive } from '@features/live'
import toast from 'react-hot-toast'

const AuthContext = createContext(null)
const demoGuestSession = () => {
  let id = localStorage.getItem('restro_guest_session')
  if (!id) {
    id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem('restro_guest_session', id)
  }
  return { id }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [guestSession, setGuestSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const clear = useCallback(() => {
    setUser(null)
    setGuestSession(null)
    if (DEMO_MODE) localStorage.removeItem('restro_token')
    else useLive.getState().clear()
  }, [])
  useEffect(() => {
    let mounted = true
    async function start() {
      if (DEMO_MODE && !localStorage.getItem('restro_token')?.startsWith('demo:')) {
        if (mounted) setGuestSession(demoGuestSession())
        setLoading(false)
        return
      }
      try {
        const me = await authService.getMe()
        if (mounted) setUser(me)
      } catch (e) {
        if (mounted && !DEMO_MODE && e.response?.status === 401) {
          try {
            const result = await createGuestSession()
            if (mounted) setGuestSession(result.guest)
          } catch {
            if (mounted) setOffline(true)
          }
        } else if (mounted && !DEMO_MODE) setOffline(true)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    start()
    const changed = (e) => {
      if (e.key === 'restro:identity' && !DEMO_MODE) window.location.reload()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('restro:expired', clear)
    return () => {
      mounted = false
      window.removeEventListener('storage', changed)
      window.removeEventListener('restro:expired', clear)
    }
  }, [clear])
  const accept = ({ user, token }) => {
    if (DEMO_MODE) localStorage.setItem('restro_token', token)
    else localStorage.setItem('restro:identity', String(Date.now()))
    setGuestSession(null)
    setUser(user)
    return user
  }
  const value = {
    user,
    guestSession,
    loading,
    offline,
    isAuthenticated: !!user,
    isGuest: !user && !!guestSession,
    hasRole: (roles) => !!user && [roles].flat().includes(user.role),
    login: async (...args) => accept(await authService.login(...args)),
    register: async (data) => accept(await authService.register(data)),
    acceptStaffInvite: async (token, password) => accept(await authService.acceptStaffInvite(token, password)),
    updateUser: (data) => setUser((prev) => ({ ...prev, ...data })),
    logout: async () => {
      try {
        await authService.logout()
        clear()
        if (DEMO_MODE) setGuestSession(demoGuestSession())
        else {
          const result = await createGuestSession()
          setGuestSession(result.guest)
          localStorage.setItem('restro:identity', String(Date.now()))
        }
      } catch {
        toast.error('Sign-out failed. Check your connection and try again.')
      }
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw Error('Missing AuthProvider')
  return value
}
