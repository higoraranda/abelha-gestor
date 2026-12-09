import path from 'path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function publicShell(enabled: boolean) {
  return {
    name: 'abelha-public-shell',
    transformIndexHtml() {
      if (!enabled) return []
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest', crossorigin: 'use-credentials' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Abelha' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' } },
      ]
    },
    closeBundle() {
      if (!enabled) {
        writeFileSync('dist/sw.js', readFileSync('pwa/retire.js'))
        return
      }
      const version = createHash('sha256').update(readFileSync('dist/index.html')).update(readFileSync('pwa/sw.js')).digest('hex').slice(0,16)
      const source = readFileSync('pwa/sw.js','utf8').replaceAll('__VERSION__',version)
      writeFileSync('dist/sw.js', source)
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), publicShell(loadEnv(mode, process.cwd(), 'VITE_').VITE_ABELHA_PWA_ENABLED === 'true')],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
}))
