import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const fail = (message) => { throw new Error(message); };
const exists = (file) => fs.existsSync(path.join(root, file));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const getTomlSection = (source, sectionName) => {
  const lines = source.split(/\r?\n/);
  const body = [];
  let found = false;
  for (const line of lines) {
    const header = line.match(/^\s*\[([^\[\]]+)\]\s*(?:#.*)?$/);
    if (header) {
      if (found) break;
      found = header[1].trim() === sectionName;
      continue;
    }
    if (found) body.push(line);
  }
  return found ? body.join('\n') : null;
};

// 1. Canonical repository inputs must exist.
for (const file of [
  'package.json',
  'package-lock.json',
  'supabase/config.toml',
  '.github/workflows/production-validation.yml',
  '.github/workflows/maintenance.yml',
  '.github/workflows/deploy-supabase.yml',
  'docs/phase/RECOVERY_PLAN.md',
  'docs/phase/BACKUP_RESTORE_DRILL.md',
  'supabase/tests/two_user_financial_ledger_rls.test.sql',
]) {
  if (!exists(file)) fail(`Production readiness: required file missing: ${file}`);
}

// 2. Migration filenames must have unique numeric versions.
const migrationDir = path.join(root, 'supabase', 'migrations');
const versions = new Map();
for (const name of fs.readdirSync(migrationDir)) {
  if (!name.endsWith('.sql')) continue;
  const match = name.match(/^(\d+)_/);
  if (!match) fail(`Production readiness: migration has no numeric version prefix: ${name}`);
  const version = match[1];
  const previous = versions.get(version);
  if (previous) fail(`Production readiness: duplicate migration version ${version}: ${previous} and ${name}`);
  versions.set(version, name);
}

// 3. The validation workflow must remain a real clean-room gate.
const validation = read('.github/workflows/production-validation.yml');
if (!validation.includes('branches: [main]')) fail('Production readiness: pull requests must validate against main');
const requiredGates = [
  [validation.includes('supabase@3.8.0 start') || validation.includes('supabase start'), 'supabase start'],
  [validation.includes('supabase@3.8.0 db reset --local') || validation.includes('supabase db reset --local'), 'supabase db reset --local'],
  [validation.includes('deno@2.1.4 check'), 'deno@2.1.4 check'],
  [validation.includes('gitleaks/gitleaks-action@v2'), 'gitleaks/gitleaks-action@v2'],
  [validation.includes('npm run typecheck'), 'npm run typecheck'],
  [validation.includes('npm run build'), 'npm run build'],
];
for (const [present, required] of requiredGates) {
  if (!present) fail(`Production readiness: validation workflow lost required gate: ${required}`);
}

// 4. Production deployment must not silently run without credential checks.
const deploy = read('.github/workflows/deploy-supabase.yml');
for (const secret of ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD', 'SUPABASE_URL', 'SUPABASE_ANON_KEY']) {
  if (!deploy.includes(`secrets.${secret}`)) fail(`Production readiness: deploy workflow is missing secret reference: ${secret}`);
}
for (const required of [
  'branches: [main]',
  "github.event_name == 'push' && github.ref == 'refs/heads/main'",
  "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
  "github.event.pull_request.merged == true",
  "github.event.pull_request.base.ref == 'main'",
  'ref: ${{ github.event.pull_request.merge_commit_sha || github.sha }}',
]) if (!deploy.includes(required)) fail(`Production readiness: production deployment is not main-only: ${required}`);

// 5. Maintenance must use the service-role key only through GitHub Actions secrets.
const maintenance = read('.github/workflows/maintenance.yml');
if (!maintenance.includes('secrets.SUPABASE_SERVICE_ROLE_KEY')) fail('Production readiness: maintenance service-role secret is not configured');
if (!maintenance.includes('secrets.SUPABASE_URL')) fail('Production readiness: maintenance Supabase URL secret is not configured');
if (!maintenance.includes('cancel-in-progress: false')) fail('Production readiness: maintenance concurrency must not cancel cleanup runs');
if (!maintenance.includes("if: github.ref == 'refs/heads/main'")) fail('Production readiness: maintenance must run only from main');
if (!maintenance.includes('Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}')) fail('Production readiness: maintenance must send the service-role bearer header');
const locationCleanup = read('.github/workflows/cleanup-location.yml');
if (!locationCleanup.includes("if: github.ref == 'refs/heads/main'")) fail('Production readiness: location retention must run only from main');
const operations = read('.github/workflows/keep-warm.yml');
for (const required of [
  "github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch'",
  "github.ref == 'refs/heads/main' && github.event_name == 'schedule'",
]) if (!operations.includes(required)) fail(`Production readiness: mutating operations workflow is not main-only: ${required}`);

// 6. The service-role key must never be represented as a VITE/browser variable.
const envExample = read('.env.example');
if (/VITE_[A-Z0-9_]*(SERVICE_ROLE|SECRET|PRIVATE|PASSWORD)/i.test(envExample)) {
  fail('Production readiness: service-role/private credential exposed as VITE environment variable');
}

// 7. Edge Function inventory must contain real entrypoints; shared code is excluded.
const functionsDir = path.join(root, 'supabase', 'functions');
const functions = fs.readdirSync(functionsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
  .map((entry) => entry.name)
  .sort();
if (functions.length === 0) fail('Production readiness: no Edge Functions found');
for (const fn of functions) {
  if (!exists(`supabase/functions/${fn}/index.ts`)) fail(`Production readiness: Edge Function ${fn} has no index.ts`);
}

// 8. Config must explicitly identify service-to-service functions whose platform JWT verifier is disabled.
const config = read('supabase/config.toml');
for (const fn of ['passkey-auth', 'paystack-webhook', 'release-escrow', 'calculate-trending', 'process-dispute', 'maintenance-cleanup']) {
  const section = getTomlSection(config, `functions.${fn}`);
  if (!section) fail(`Production readiness: function config section missing for ${fn}`);
  const settings = [...section.matchAll(/^\s*verify_jwt\s*=\s*(true|false)\s*(?:#.*)?$/gm)];
  if (settings.length !== 1 || settings[0][1] !== 'false') fail(`Production readiness: ${fn} must define verify_jwt = false exactly once in its own section`);
}

// 9. The recovery plan must not be mistaken for the current source of truth.
// It is historical documentation, so Phase 18 records the current production state separately.
const recovery = read('docs/phase/RECOVERY_PLAN.md');
if (!recovery.includes('Recovery Status') || !recovery.includes('Historical recovery snapshot') || !recovery.includes('not the current operational status')) fail('Production readiness: recovery document must identify its historical status');
const backupDrill = read('docs/phase/BACKUP_RESTORE_DRILL.md');
if (!backupDrill.includes('isolated') || !backupDrill.includes('production')) fail('Production readiness: backup drill must require isolated restoration away from production');

// 10. Keep a two-principal RLS regression in the clean local database test suite.
const twoUserRls = read('supabase/tests/two_user_financial_ledger_rls.test.sql');
for (const invariant of [
  'Student A sees exactly their own financial ledger row',
  'Student A cannot read Student B financial ledger rows',
  'Student A cannot insert or forge financial ledger entries',
  'Authenticated students cannot read private provider payment events',
  'Student B sees exactly their own financial ledger row',
  'Student B cannot read Student A financial ledger rows',
]) if (!twoUserRls.includes(invariant)) fail(`Production readiness: two-user RLS regression is missing: ${invariant}`);

// 11. Required production secrets cannot be inspected through the repository API.
// The workflow itself is the authoritative runtime check; never invent secret values in source.
if (!read('supabase/migrations/062_platform_integrity_ledger_observability.sql').includes('payment_events')) fail('Production readiness: platform integrity migration is incomplete');
console.log(`Production readiness checks passed: ${versions.size} unique migrations, ${functions.length} Edge Functions, CI/deploy/maintenance gates present, platform integrity foundation present.`);
console.log('Runtime-only checks remain: GitHub secret presence, real staging authorization tests, and backup restoration.');
