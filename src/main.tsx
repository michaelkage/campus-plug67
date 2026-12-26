import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { initTheme } from './theme/themeEngine'

// Generate and publish the Material 3 palette before the first paint so the
// app never renders unthemed. Cheap: one HCT solve per role.
initTheme()

// Vite emits this event when a lazy route points at a chunk removed by a newer
// deployment. Reload once to fetch the current HTML/asset manifest instead of
// leaving the student on a broken route. A session guard prevents reload loops.
const CHUNK_RECOVERY_KEY = 'cp_chunk_recovery_attempt'
window.addEventListener('vite:preloadError', (event) => {
  const preloadEvent = event as Event & { payload?: unknown }
  const reason = preloadEvent.payload
  const message = reason instanceof Error ? reason.message : String(reason ?? '')
  if (!/Failed to fetch dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message)) return
  try {
    const attemptedAt = Number(sessionStorage.getItem(CHUNK_RECOVERY_KEY) || 0)
    if (!attemptedAt || Date.now() - attemptedAt > 30_000) {
      event.preventDefault()
      sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()))
      window.location.reload()
      return
    }
    // A second failure is handed to the React error boundary; never loop.
    sessionStorage.removeItem(CHUNK_RECOVERY_KEY)
  } catch {
    // Storage can be unavailable in hardened/private browser contexts.
  }
})
window.setTimeout(() => {
  try { sessionStorage.removeItem(CHUNK_RECOVERY_KEY) } catch { /* storage unavailable */ }
}, 15_000)

// Preserve actionable diagnostics for runtime failures. Avoid logging page contents,
// credentials, or arbitrary request bodies.
window.addEventListener('error', (event) => {
  console.error('[CampusPlug runtime error]', {
    message: event.message || 'Unknown runtime error',
    filename: event.filename || (event.target instanceof HTMLScriptElement ? event.target.src : ''),
    line: event.lineno || 0,
    column: event.colno || 0,
    stack: event.error instanceof Error ? event.error.stack : undefined,
  })
})

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  console.error('[CampusPlug unhandled rejection]', {
    message: reason instanceof Error ? reason.message : String(reason ?? 'Unknown rejection'),
    stack: reason instanceof Error ? reason.stack : undefined,
  })
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)