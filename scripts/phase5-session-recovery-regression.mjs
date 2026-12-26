import fs from 'node:fs'

const read = path => fs.readFileSync(path, 'utf8')
const authClient = read('src/lib/supabase/client.ts')
const authContext = read('src/contexts/AuthContext.tsx')
const authPage = read('src/pages/Auth.jsx')
const entry = read('src/main.tsx')
const vite = read('vite.config.ts')
const home = read('src/pages/Home.jsx')
const topNav = read('src/components/layout/TopNav.jsx')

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
requireText(home, "['student-today-classes', currentUniversity, todayRange.key]", 'university-scoped daily class query')
requireText(home, 'Attendance required', 'attendance requirement visibility')
requireText(home, 'safeExternalUrl(item.class_url)', 'safe external class resource links')
requireText(home, "['student-upcoming-classes', currentUniversity, upcomingRange.key]", 'university-scoped seven-day timetable query')
requireText(home, 'requiredAttendanceCount', 'upcoming attendance requirement count')
requireText(home, 'Open attendance link for', 'direct attendance link access')
requireText(home, 'Coming up this week', 'weekly academic command centre')
requireText(topNav, 'bg-[var(--md-surface-container-high)]', 'opaque account dropdown surface')
requireText(topNav, 'max-h-[min(78vh,38rem)]', 'scrollable account menu on short screens')
requireText(topNav, 'Your account', 'visible account menu grouping')
requireText(topNav, 'Campus activity', 'visible campus activity menu grouping')
requireText(topNav, 'My Profile', 'profile navigation item')
requireText(topNav, 'My Listings', 'listing navigation item')
requireText(topNav, 'My Rentals', 'rental navigation item')
requireText(topNav, 'Class timetable', 'class timetable account shortcut')
requireText(topNav, 'Campus News', 'campus news account shortcut')
requireText(topNav, 'Safe Swap', 'safe swap account shortcut')
requireText(topNav, 'Sign Out', 'sign-out navigation item')

requireText(home, 'to=\"/timetable\"', 'student timetable navigation')

const recoveryGuard = entry.indexOf('if (!attemptedAt || Date.now() - attemptedAt > 30_000)')
const recoveryPrevent = entry.indexOf('event.preventDefault()')
const recoveryReload = entry.indexOf('window.location.reload()')
if (recoveryGuard < 0 || recoveryPrevent < recoveryGuard || recoveryReload < recoveryPrevent) {
  throw new Error('Phase 5 regression: chunk reload must be guarded and only suppress the first failed import')
}

console.log('Phase 5 session persistence and stale-chunk recovery regression passed.')
