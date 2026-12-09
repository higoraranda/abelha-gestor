import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './workspace.css'
import './personal.css'
import './design-rollout.css'
import './navigation-states.css'
import App from './App.tsx'
import { retirePwa } from './lib/retirePwa'

if (import.meta.env.PROD && import.meta.env.VITE_ABELHA_PWA_ENABLED !== 'true') void retirePwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
