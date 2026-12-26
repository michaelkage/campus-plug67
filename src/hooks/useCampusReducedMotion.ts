import { useSyncExternalStore } from 'react'

const mediaQuery = '(prefers-reduced-motion: reduce)'

function getSnapshot() {
  if (typeof window === 'undefined') return false
  return Boolean(window.matchMedia?.(mediaQuery).matches)
    || document.documentElement.dataset.reducedMotion === 'true'
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const media = window.matchMedia?.(mediaQuery)
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(onChange)
  media?.addEventListener?.('change', onChange)
  observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduced-motion'] })
  return () => {
    media?.removeEventListener?.('change', onChange)
    observer?.disconnect()
  }
}

/** Combines the operating-system preference with the user's synced app setting. */
export function useCampusReducedMotion() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
