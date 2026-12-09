export async function retirePwa() {
  if ('serviceWorker' in navigator) {
    const root = new URL('/', location.href)
    const script = new URL('/sw.js', root).href
    void navigator.serviceWorker.getRegistration(root.href).then(async registration => {
      if (registration?.scope !== root.href) return
      const workers = [registration.active, registration.waiting, registration.installing].filter(worker => worker !== null)
      if (!workers.length || workers.some(worker => worker.scriptURL !== script)) return
      try { await registration.update() }
      catch { await registration.unregister() }
    }).catch(() => {})
  }

  if ('caches' in window) {
    try {
      const keys = await caches.keys()
      await Promise.all(keys.filter(key => key.startsWith('abelha-shell-')).map(key => caches.delete(key)))
    } catch { /* Storage access varies by browser; the retirement worker also clears legacy caches. */ }
  }
}
