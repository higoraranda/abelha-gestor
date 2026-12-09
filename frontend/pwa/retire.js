self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))

self.addEventListener('activate', event => event.waitUntil((async () => {
  try {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith('abelha-shell-')).map(key => caches.delete(key)))
  } finally {
    try { await self.clients.claim() }
    finally { await self.registration.unregister() }
  }
})()))
