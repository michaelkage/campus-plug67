import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const fail = (message) => { throw new Error(message) }

const css = read('src/styles/accessibility.css')
const index = read('src/index.css')
const layout = read('src/components/layout/Layout.jsx')
const tokens = JSON.parse(read('src/theme/theme.tokens.json'))
const app = read('src/App.tsx')
const notifications = read('src/pages/Notifications.jsx')
const notificationToast = read('src/components/ui/NotificationBanner.jsx')
const settings = read('src/pages/Settings.jsx')
const serviceBookingActions = read('src/components/services/ServiceBookingActions.jsx')
const authPage = read('src/pages/Auth.jsx')
const listingDetail = read('src/pages/ListingDetail.jsx')
const offlineBanner = read('src/components/ui/OfflineSyncBanner.tsx')
const gearRentalPanel = read('src/components/gear/GearRentalPanel.tsx')
const myRentalsPage = read('src/pages/MyRentals.jsx')
const gigs = read('src/pages/Gigs.jsx')
const studyPools = read('src/pages/StudyPools.jsx')
const lostFound = read('src/pages/LostFound.jsx')
const bulletin = read('src/pages/NewsBulletin.tsx')
const accessibleDialog = read('src/hooks/useAccessibleDialog.js')

for (const required of [
  '--cp-control-min-height',
  '--cp-focus-width',
  ':focus-visible',
  '[aria-invalid="true"]',
  '.cp-skip-link',
  '.cp-field-error',
  '@media (prefers-reduced-motion: reduce)',
  '@media (forced-colors: active)',
]) {
  if (!css.includes(required)) fail(`Accessibility foundation missing: ${required}`)
}

if (!index.includes("@import './styles/accessibility.css';")) {
  fail('Accessibility stylesheet must be loaded by the global design system')
}
if (!layout.includes('href="#main-content"') || !layout.includes('id="main-content"')) {
  fail('Authenticated layout must expose a working skip-to-content link')
}
if (!layout.includes('useCampusReducedMotion()') || !layout.includes('reduceMotion ? false')) {
  fail('Route transitions must respect the user reduced-motion preference')
}
if (!app.includes('<Layout/>')) fail('Accessibility layout regression must run against the app shell')
if (/<main\b/.test(settings)) fail('Settings page must not create a nested main landmark inside the authenticated layout')
if (!settings.includes("aria-pressed={theme==='dark'}") || !settings.includes("aria-pressed={theme==='amoled'}")) fail('Theme controls must expose their selected state with aria-pressed')
if (!settings.includes('aria-live="polite"') || !settings.includes('role="status"') || !settings.includes('{saveAnnouncement}')) fail('Preference save state must be announced only when an actual save state changes')
if (!settings.includes("setSaveAnnouncement('Saving preferences')") || !settings.includes("setSaveAnnouncement('Preferences saved')") || !settings.includes("setSaveAnnouncement('Unable to save preferences')")) fail('Preference save announcements must cover pending, success and failure states')
if (!settings.includes('saveQueueRef') || !settings.includes('prefsRef.current')) fail('Preference writes must serialize and use the latest optimistic preference snapshot')
if (!serviceBookingActions.includes('aria-describedby={`service-quote-scope-help-${booking.id}`}') || !serviceBookingActions.includes('id={`service-quote-scope-help-${booking.id}`}')) fail('Service quote scope guidance must be programmatically associated with its field')
if (!serviceBookingActions.includes('aria-describedby={`service-dispute-help-${booking.id}`}') || !serviceBookingActions.includes('id={`service-dispute-help-${booking.id}`}')) fail('Service dispute guidance must be programmatically associated with its field')
if (!serviceBookingActions.includes('<form onSubmit={sendQuote} aria-busy={busy}') || !serviceBookingActions.includes('<form onSubmit={openDispute} aria-busy={busy}')) fail('Service quote and dispute submissions must expose pending state')
if (!serviceBookingActions.includes('quoteTriggerRef.current?.focus()') || !serviceBookingActions.includes('disputeTriggerRef.current?.focus()') || !serviceBookingActions.includes('quoteFieldRef.current?.focus()') || !serviceBookingActions.includes('disputeFieldRef.current?.focus()')) fail('Opening service inline forms must move focus into the form and restore it to the trigger when closed')
if (!serviceBookingActions.includes('aria-expanded={showQuoteForm}') || !serviceBookingActions.includes('aria-expanded={showDisputeForm}')) fail('Service inline form triggers must expose their expanded state')
if (!authPage.includes('role={formError ? \'alert\' : \'status\'}') || !authPage.includes('aria-live={formError ? \'assertive\' : \'polite\'}')) fail('Authentication outcomes must be announced accessibly')
if (!authPage.includes('aria-busy={submitting}') || !authPage.includes('aria-pressed={showPass}')) fail('Authentication form and password visibility state must be exposed to assistive technology')
if (!authPage.includes('useCampusReducedMotion()') || !authPage.includes('prefersReducedMotion ? 0 : 0.3') || !authPage.includes('prefersReducedMotion ? 0 : 0.2')) fail('Authentication transitions must respect reduced-motion preferences')
if (!listingDetail.includes('transaction-dispute-help-') || !listingDetail.includes('aria-describedby={`transaction-dispute-help-${tx.id}`}')) fail('Escrow dispute reason fields must expose their minimum-length guidance')
if (!listingDetail.includes('disputeFieldRef.current?.focus()') || !listingDetail.includes('disputeTriggerRef.current?.focus()') || !listingDetail.includes('aria-expanded={showDispute}')) fail('Escrow dispute forms must manage focus and expose expanded state')
if (!listingDetail.includes('useCampusReducedMotion()') || !listingDetail.includes('prefersReducedMotion ? 0 : 0.2')) fail('Escrow dispute transitions must respect reduced-motion preferences')
if ((listingDetail.match(/ref=\{disputeTriggerRef\}/g) || []).length < 3 || (listingDetail.match(/ref=\{disputeFieldRef\}/g) || []).length < 3) fail('Every escrow dispute entry point must label its field and manage keyboard focus')

if (!gearRentalPanel.includes('aria-labelledby={`${sectionId}-title`}') || !gearRentalPanel.includes('id={`${sectionId}-title`}')) fail('Each gear rental panel must have a unique accessible section name')
if (!gearRentalPanel.includes('aria-label={`Pickup code for rental ${rental.id.slice(0, 8)}`}') || !gearRentalPanel.includes('aria-label={`Return code for rental ${rental.id.slice(0, 8)}`}') || !gearRentalPanel.includes('aria-label={`Disputed return code for rental ${rental.id.slice(0, 8)}`}')) fail('Gear rental verification code fields must have contextual accessible names')
if (!gearRentalPanel.includes('htmlFor={`${sectionId}-dispute-${rental.id}`}') || !gearRentalPanel.includes('aria-describedby={`${sectionId}-dispute-help-${rental.id}`}') || !gearRentalPanel.includes('minLength={20}')) fail('Gear rental dispute fields must expose a label and minimum-length guidance')
if (!gearRentalPanel.includes('disputeFieldRef.current?.focus()') || !gearRentalPanel.includes('disputeTriggerRef.current?.focus()') || !gearRentalPanel.includes('aria-expanded={disputeFor === rental.id}')) fail('Gear rental dispute forms must manage focus and expose expanded state')
if (!gearRentalPanel.includes('aria-busy={busy || isLoading}') || !gearRentalPanel.includes('role="status" aria-live="polite"')) fail('Gear rental pending states and generated handoff codes must be announced')
if (!myRentalsPage.includes('role="alert"') || !myRentalsPage.includes('role="status"')) fail('My Rentals loading and error states must be announced accessibly')

for (const [name, source, required] of [
  ['shared dialog hook', accessibleDialog, ['event.key === ' + "'Escape'", "event.key !== 'Tab'", 'previousFocus.focus()', 'dialog.addEventListener(\'keydown\'', 'focusInitial()']],
  ['service listing and booking dialogs', gigs, ['role="dialog"', 'aria-modal="true"', 'useAccessibleDialog(showCreate', 'useAccessibleDialog(Boolean(bookingGig)', 'htmlFor={`gig-title-${formId}`}', 'htmlFor={`gig-booking-date-${formId}`}', 'aria-busy={submitting}']],
  ['study pool composer', studyPools, ['role="dialog"', 'aria-modal="true"', 'useAccessibleDialog(true, onClose)', 'htmlFor={`pool-title-${formId}`}', 'htmlFor={`pool-unit-price-${formId}`}', 'aria-busy={submitting}']],
  ['lost and found report', lostFound, ['role="dialog"', 'aria-modal="true"', 'useAccessibleDialog(true, onClose)', 'aria-pressed={type === val}', 'htmlFor={`lost-title-${formId}`}', 'aria-label={`Remove tag ${t}`}', 'aria-busy={submitting}']],
  ['campus bulletin composer', bulletin, ['role="dialog"', 'aria-modal="true"', 'useAccessibleDialog(showComposer', 'htmlFor={`bulletin-headline-${formId}`}', 'htmlFor={`bulletin-category-${formId}`}', 'htmlFor={`bulletin-body-${formId}`}', 'aria-busy={submitting}']],
]) {
  for (const value of required) {
    if (!source.includes(value)) fail(`${name} accessibility contract missing: ${value}`)
  }
}

if (tokens.spacing.minTouchTarget !== '48px') {
  fail('Design token contract must retain a 48px minimum touch target')
}
if (!tokens.color || !tokens.typography || !tokens.radius || !tokens.motion) {
  fail('Theme tokens must retain color, typography, radius and motion foundations')
}
for (const [name, source, required] of [
  ['notification inbox', notifications, ['const { data, error }', 'aria-live="polite"', 'role="status"', 'sr-only']],
  ['notification toast', notificationToast, ['role="status"', 'aria-live="polite"', 'aria-label={`Dismiss notification:', 'min-h-12 min-w-12']],
  ['offline banner', offlineBanner, ['role="status"', 'aria-live="polite"', 'aria-atomic="true"']],
]) {
  for (const value of required) {
    if (!source.includes(value)) fail(`${name} accessibility contract missing: ${value}`)
  }
}

if (css.includes('#[0-9a-fA-F]{3,8}') || /#[0-9a-fA-F]{3,8}\b/.test(css)) {
  fail('Accessibility layer must consume semantic theme roles, not hard-coded colors')
}

const motionPreference = read('src/hooks/useCampusReducedMotion.ts')
if (!motionPreference.includes('useSyncExternalStore') || !motionPreference.includes('prefers-reduced-motion: reduce') || !motionPreference.includes("dataset.reducedMotion === 'true'")) {
  fail('Framer Motion must respect both operating-system and in-app reduced-motion preferences')
}
for (const file of ['src/components/layout/Layout.jsx','src/components/layout/TopNav.jsx','src/components/layout/BottomNav.jsx','src/pages/Home.jsx','src/pages/Auth.jsx','src/pages/Marketplace.jsx','src/pages/ListingDetail.jsx']) {
  if (!read(file).includes('useCampusReducedMotion')) fail(`${file} must use the shared reduced-motion preference`)
}

const bottomNav = read('src/components/layout/BottomNav.jsx')
for (const required of ['event.key === \'Escape\'', 'event.key !== \'Tab\'', 'moreTriggerRef.current?.focus()', 'role="dialog"', 'aria-modal="true"', 'env(safe-area-inset-bottom)']) {
  if (!bottomNav.includes(required)) fail(`Mobile navigation accessibility missing: ${required}`)
}
if (!index.includes('Phase 4 — Campus Plug motion') || !index.includes('cp-grid-drift') || !index.includes('cp-rise-in')) {
  fail('Phase 4 visual layer must include the theme-aware ambient canvas and page entrance motion')
}
if (!index.includes('@media (prefers-reduced-motion: reduce)') || !index.includes('html[data-reduced-motion="true"]')) {
  fail('Visual motion must be disabled for both system and in-app reduced-motion preferences')
}
const settingsPage = read('src/pages/Settings.jsx')
for (const required of ["theme==='light'", "theme==='dark'", "theme==='amoled'", "setTheme('light')", "data-selected={theme==='light'}"]) {
  if (!settingsPage.includes(required)) fail(`Appearance settings missing supported theme state: ${required}`)
}
console.log('Design system and Phase 4 interaction regression checks passed.')
