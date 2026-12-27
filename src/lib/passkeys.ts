/**
 * Campus Plug passkeys.
 *
 * Supabase Auth owns the WebAuthn challenge, credential store and verification.
 * Private key material stays with the student's authenticator/password manager.
 * The browser's native passkey picker handles local biometrics and cross-device
 * (hybrid QR) authentication when the platform supports it.
 */
import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

const PRODUCTION_RP_HOST = 'michaelkage.github.io'

export function passkeysAvailableOnThisOrigin(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false
  if (!('PublicKeyCredential' in window) || !navigator.credentials) return false
  const origin = window.location.origin.toLowerCase()
  return origin === `https://${PRODUCTION_RP_HOST}` || origin === 'http://localhost:5173'
}

function explainPasskeyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('passkey_disabled')) {
    return 'Passkey sign-in is not enabled for Campus Plug yet. Use your password for now.'
  }
  if (message.includes('email_not_confirmed')) {
    return 'Verify the email linked to your Campus Plug account before adding a passkey.'
  }
  if (message.includes('NotAllowedError') || message.includes('AbortError')) {
    return 'Passkey request was cancelled or timed out. You can try again.'
  }
  return message
}

export async function registerPasskey(user: User): Promise<{ id: string; friendly_name?: string }> {
  if (!passkeysAvailableOnThisOrigin()) {
    throw new Error('Passkeys require a supported browser and the secure Campus Plug website.')
  }
  if (!user.email || !user.email_confirmed_at) {
    throw new Error('Link and verify an email address on your Campus Plug account before adding a passkey.')
  }
  const { data, error } = await supabase.auth.registerPasskey()
  if (error) throw new Error(explainPasskeyError(error))
  if (!data?.id) throw new Error('Campus Plug could not confirm the new passkey. Please try again.')
  return data
}

export async function authenticateWithPasskey() {
  if (!passkeysAvailableOnThisOrigin()) {
    throw new Error('Passkeys require a supported browser and the secure Campus Plug website.')
  }
  const { data, error } = await supabase.auth.signInWithPasskey()
  if (error) throw new Error(explainPasskeyError(error))
  if (!data?.session || !data.user) throw new Error('Passkey sign-in did not return a Campus Plug session.')
  return data
}

export async function listPasskeys(_userId?: string) {
  const { data, error } = await supabase.auth.passkey.list()
  if (error) throw new Error(explainPasskeyError(error))
  return data || []
}

export async function removePasskey(passkeyId: string, _userId?: string): Promise<void> {
  const { error } = await supabase.auth.passkey.delete({ passkeyId })
  if (error) throw new Error(explainPasskeyError(error))
}
