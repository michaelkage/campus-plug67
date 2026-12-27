import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [client, helper, authContext, authPage, settings, config, deploy] = await Promise.all([
  readFile(new URL('../src/lib/supabase/client.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/passkeys.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/contexts/AuthContext.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Settings.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/deploy-supabase.yml', import.meta.url), 'utf8'),
])

assert.ok(client.includes('experimental:{passkey:true}'), 'Supabase Auth client must opt into native passkeys')
assert.ok(helper.includes('supabase.auth.registerPasskey()'), 'Passkey enrollment must use Supabase Auth')
assert.ok(helper.includes('supabase.auth.signInWithPasskey()'), 'Passkey sign-in must use discoverable credentials without requiring email')
assert.ok(helper.includes('window.isSecureContext') && helper.includes('PublicKeyCredential'), 'Passkey flow must require a secure WebAuthn-capable origin')
assert.ok(!helper.includes("host === '127.0.0.1'"), 'Passkeys must not be advertised on an IP loopback origin that is absent from the configured RP origins')
assert.ok(!helper.includes('passkey_credentials'), 'Frontend passkey management must not use the legacy custom credential table')
assert.ok(authContext.includes('authenticateWithPasskey()'), 'Auth context must invoke email-free passkey authentication')
assert.ok(authPage.includes("signInWithPasskey(rememberMe)"), 'Login must not require the email field for passkey discovery')
assert.ok(authPage.includes('passkeyLoading ||') === false, 'Passkey button must not be disabled by a blank email field')
assert.ok(settings.includes('user?.email_confirmed_at'), 'Passkey enrollment must require a verified linked email')
assert.ok(settings.includes('supabase.auth.registerPasskey()') && settings.includes('supabase.auth.passkey.list()') && settings.includes('supabase.auth.passkey.delete'), 'Settings must allow enrollment, listing and revocation')
assert.ok(config.includes('[auth.passkey]') && config.includes('rp_id = "localhost"'), 'Local Supabase WebAuthn configuration must be present')
assert.ok(deploy.includes('passkey_enabled') && deploy.includes('webauthn_rp_id') && deploy.includes('webauthn_rp_origins'), 'Production deployment must configure native passkeys through the Management API')
assert.ok(deploy.includes('jq -e') && deploy.includes('webauthn_rp_display_name'), 'Production deployment must verify the applied passkey RP configuration')

console.log('Native Supabase passkey enrollment, email-free discovery, verified-email gate and credential management regression checks passed.')
