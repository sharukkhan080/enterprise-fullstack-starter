import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { startTelemetry } from './telemetry';

/**
 * Imported first by main.ts: loads the local .env (production sets real
 * variables), then starts tracing before Nest and Express are loaded, so the
 * instrumentations can patch them.
 */
const rootEnv = resolve(__dirname, '../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
startTelemetry();
