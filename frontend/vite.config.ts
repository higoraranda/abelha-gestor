import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function publicShell() {
  return {
    name: 'abelha-public-shell',
    closeBundle() {
      const version = createHash('sha256').update(readFileSync('dist/index.html')).update(readFileSync('pwa/sw.js')).digest('hex').slice(0,16)
      const source = readFileSync('pwa/sw.js','utf8').replaceAll('__VERSION__',version)
      writeFileSync('dist/sw.js', source)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicShell()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
