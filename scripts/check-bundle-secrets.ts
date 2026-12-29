/**
 * Scans `.next/static/**` after `pnpm build` to verify zero server secrets or secret env names
 * leaked into the client bundle (Security Bible SB-9, PRD §10).
 */
import fs from 'node:fs';
import path from 'node:path';

const STATIC_DIR = path.resolve(process.cwd(), '.next', 'static');

const FORBIDDEN_ENV_NAMES = [
  'SPOTIFY_CLIENT_SECRET',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_ROLE',
  'TOKEN_ENC_KEY',
  'TOKEN_ENC_KEY_PREVIOUS',
  'UPSTASH_REDIS_REST_TOKEN',
  'IP_HASH_SALT',
  'CRON_SECRET',
];

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (/\.(js|mjs|cjs|css|json|txt|map)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function main(): void {
  if (!fs.existsSync(STATIC_DIR)) {
    console.error('Missing .next/static — run `pnpm build` first.');
    process.exit(1);
  }

  const secretValues: Array<{ label: string; value: string }> = [];
  for (const name of FORBIDDEN_ENV_NAMES) {
    const val = process.env[name];
    if (val && val.length >= 8) {
      secretValues.push({ label: `value of ${name}`, value: val });
    }
  }

  const files = walkFiles(STATIC_DIR);
  const violations: string[] = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(process.cwd(), file);

    for (const name of FORBIDDEN_ENV_NAMES) {
      if (content.includes(name)) {
        violations.push(`${rel}: contains forbidden env identifier "${name}"`);
      }
    }
    for (const secret of secretValues) {
      if (content.includes(secret.value)) {
        violations.push(`${rel}: contains secret ${secret.label}`);
      }
    }
  }

  if (violations.length > 0) {
    console.error('Bundle secret check FAILED:');
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.info(`Bundle secret check passed (${files.length} static asset files scanned).`);
}

main();
