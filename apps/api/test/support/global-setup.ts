import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Runs once before the integration tests: points DATABASE_URL at the dedicated
 * test database (refusing anything that could be a real one) and applies the
 * migrations there.
 */
export default function setup(): void {
  const rootEnv = resolve(__dirname, '../../../../.env');
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const testUrl = process.env['TEST_DATABASE_URL'];
  if (!testUrl) throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
  const name = new URL(testUrl).pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run: test database "${name}" must end in _test`);
  }
  if (process.env['DATABASE_URL'] && process.env['DATABASE_URL'] === testUrl) {
    throw new Error('Refusing to run: TEST_DATABASE_URL equals DATABASE_URL');
  }

  process.env['DATABASE_URL'] = testUrl;
  process.env['NODE_ENV'] = 'test';
  process.env['JWT_SECRET'] ??= 'integration-test-secret-that-is-long-enough';
  process.env['WEB_ORIGIN'] = 'http://localhost:4200';
  delete process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];

  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: resolve(__dirname, '../..'),
    env: process.env,
    stdio: 'pipe',
  });
}
