import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { NodeSDK } from '@opentelemetry/sdk-node';

/**
 * Distributed tracing, off unless OTEL_EXPORTER_OTLP_ENDPOINT is set (for
 * example to the Jaeger service in docker-compose). Must start before the app's
 * modules load so the HTTP and Express instrumentations can patch them; main.ts
 * imports this file first. The service name comes from OTEL_SERVICE_NAME.
 */
export function startTelemetry(): NodeSDK | null {
  const endpoint = process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];
  if (!endpoint) return null;
  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/+$/, '')}/v1/traces` }),
    instrumentations: [
      new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => req.url === '/api/health' }),
      new ExpressInstrumentation(),
      new NestInstrumentation(),
    ],
  });
  sdk.start();
  process.once('SIGTERM', () => void sdk.shutdown());
  return sdk;
}
