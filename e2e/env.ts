import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const API_PORT = 3210;
export const WEB_PORT = 4230;
/** Explicit IPv4: the dev server otherwise binds to ::1 only, and readiness checks use IPv4. */
export const HOST = '127.0.0.1';

/**
 * Environment for the API under test: always the dedicated test database
 * (refusing anything whose name does not end in _test), tracing only if configured.
 */
export function testEnv(): Record<string, string> {
  const rootEnv = resolve(__dirname, '../.env');
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const url = process.env['TEST_DATABASE_URL'];
  if (!url) throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
  if (!new URL(url).pathname.slice(1).endsWith('_test')) {
    throw new Error('Refusing to run end-to-end tests: the database name must end in _test');
  }
  return {
    DATABASE_URL: url,
    NODE_ENV: 'test',
    PORT: String(API_PORT),
    JWT_SECRET: process.env['JWT_SECRET'] ?? 'e2e-secret-that-is-long-enough-for-hs256',
    WEB_ORIGIN: `http://${HOST}:${WEB_PORT}`,
    // The suite signs in many times from one address; the default (5) is tested in the API's integration tests.
    LOGIN_ATTEMPTS_PER_MINUTE: '200',
  };
}
