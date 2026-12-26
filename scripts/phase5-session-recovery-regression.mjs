import fs from 'node:fs'

const read = path => fs.readFileSync(path, 'utf8')
const authClient = read('src/lib/supabase/client.ts')
const authContext = read('src/contexts/AuthContext.tsx')
const authPage = read('src/pages/Auth.jsx')
const entry = read('src/main.tsx')
const vite = read('vite.config.ts')

const requireText = (source, text, label) => {
  if (!source.includes(text)) throw new Error(`Phase 5 regression: ${label} missing (${text})`)
}

requireText(authClient, "const AUTH_STORAGE_KEY = 'cp_auth'", 'stable Supabase storage key')
requireText(authClient, "const AUTH_PERSISTENCE_KEY = 'cp_auth_remember'", 'remember-me preference key')
requireText(authClient, 'window.sessionStorage', 'tab-scoped session storage')
requireText(authClient, 'window.localStorage', 'persistent device storage')
requireText(authClient, 'export function setAuthPersistence(rememberMe: boolean)', 'session persistence selector')
requireText(authContext, 'setAuthPersistence(rememberMe)', 'password/passkey persistence application')
requireText(authContext, 'authEventVersion', 'race-safe session bootstrap')
requireText(authContext, "supabase.auth.getSession().then", 'initial session restoration')
requireText(authPage, 'id="remember-me"', 'remember-me control')
requireText(authPage, 'Turn this off on shared devices.', 'shared-device security guidance')
requireText(authPage, 'rememberMe })', 'remember-me password sign-in wiring')
requireText(entry, "window.addEventListener('vite:preloadError'", 'Vite lazy-chunk recovery listener')
requireText(entry, 'CHUNK_RECOVERY_KEY', 'one-reload loop guard')
requireText(entry, 'window.location.reload()', 'stale-chunk recovery reload')
requireText(vite, "cacheName: 'static-network-first-v3'", 'versioned static asset cache')

if (/event\.preventDefault\(\)[\s\S]{0,180}sessionStorage\.removeItem\(CHUNK_RECOVERY_KEY\)/.test(entry)) {
  throw new Error('Phase 5 regression: repeated chunk failures must remain visible to the React error boundary')
}

console.log('Phase 5 session persistence and stale-chunk recovery regression passed.')
