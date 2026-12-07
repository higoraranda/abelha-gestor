import { create } from 'zustand'
import type { LoginResult } from '@/lib/auth'
type User=LoginResult['user']

interface AuthState {
  user: User | null
  setAuth: (user: User) => void
  clearAuth: () => void
}

// Remove the identity persisted by earlier versions. Auth.js owns the session.
try { localStorage.removeItem('abelha-auth') } catch { /* Storage may be disabled. */ }

export const useAuthStore = create<AuthState>()(set => ({
  user: null,
  setAuth: user => set({ user }),
  clearAuth: () => set({ user: null }),
}))
