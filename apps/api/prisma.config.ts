import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// One .env at the repository root; variables already set take precedence.
const rootEnv = resolve(__dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // `prisma generate` needs no database; a placeholder keeps fresh clones installable.
  datasource: {
    url: process.env['DATABASE_URL'] ?? 'postgresql://placeholder@localhost/placeholder',
  },
});
