import { useEffect } from 'react'
import { useRemote } from '@/hooks/useRemote'
import { saasAccessPath, type SaasAccess } from '@/lib/saas'

export function useSaasAccess(enabled = true) {
  const access = useRemote<SaasAccess>(enabled ? saasAccessPath : null)
  const reload = access.reload
  useEffect(() => {
    if (!enabled) return
    const refresh = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) reload()
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [enabled, reload])
  return access
}
