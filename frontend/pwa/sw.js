const RELEASE = '__VERSION__'
const DEFAULT_URL = '/?space=personal&view=personal-overview'
const OFFLINE_PAGE = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Abelha offline</title><main><h1>Você está offline</h1><p>Reconecte para consultar ou salvar dados.</p><a href="/">Tentar novamente</a></main></html>'

function destination(value) {
  try {
    const url = new URL(value, self.location.origin)
    return url.origin === self.location.origin && url.pathname === '/' && url.searchParams.get('space') === 'personal'
      ? url.pathname + url.search : DEFAULT_URL
  } catch { return DEFAULT_URL }
}
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(key => key.startsWith('abelha-shell-')).map(key => caches.delete(key)))
  await self.clients.claim()
})()))
self.addEventListener('message', event => { if (event.data?.type === 'ACTIVATE_UPDATE') void self.skipWaiting() })
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|webhooks|health)(\/|$)/.test(url.pathname)) return
  if (request.mode !== 'navigate') return
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(OFFLINE_PAGE, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Abelha-Worker-Version': RELEASE },
  })))
})
self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data?.json() || {} } catch { /* Display a private generic notification even for malformed payloads. */ }
  event.waitUntil(self.registration.showNotification('Abelha', {
    body: 'Você tem uma atualização no seu espaço pessoal. Abra o Abelha para conferir.',
    icon: '/pwa/icon-192.png', badge: '/pwa/icon-192.png',
    tag: typeof payload.key === 'string' ? payload.key.slice(0,160) : 'abelha-update',
    data: { url: destination(payload.url) },
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL(destination(event.notification.data?.url), self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(client => client.url === target)
    if (existing) return existing.focus()
    return self.clients.openWindow(target)
  })())
})
