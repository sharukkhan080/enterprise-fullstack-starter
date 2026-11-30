import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { testEnv } from './env';

/**
 * A fresh test database for every run: migrate, empty it, then load the same
 * demo data a developer gets from `pnpm db:seed`.
 */
export default function globalSetup(): void {
  const api = resolve(__dirname, '../apps/api');
  const env = { ...process.env, ...testEnv() };
  const prisma = require.resolve('prisma/build/index.js', { paths: [api] });
  const tsx = require.resolve('tsx/cli', { paths: [api] });
  const run = (args: string[], input?: string) =>
    execFileSync(process.execPath, args, { cwd: api, env, input, stdio: ['pipe', 'pipe', 'pipe'] });

  run([prisma, 'migrate', 'deploy']);
  run([prisma, 'db', 'execute', '--stdin'], 'TRUNCATE users, claims, claim_events CASCADE;');
  run([tsx, 'prisma/seed.ts']);
}
