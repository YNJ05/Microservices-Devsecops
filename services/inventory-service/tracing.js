const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;

if (endpoint && process.env.OTEL_SDK_DISABLED?.toLowerCase() !== 'true') {
  const { NodeSDK } = require('@opentelemetry/sdk-node');
  const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
  const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
  const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
  const { UndiciInstrumentation } = require('@opentelemetry/instrumentation-undici');

  process.env.OTEL_METRICS_EXPORTER ??= 'none';
  process.env.OTEL_LOGS_EXPORTER ??= 'none';

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME || require('./package.json').name,
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (request) =>
          ['/healthz', '/metrics'].includes(request.url?.split('?')[0]),
      }),
      new ExpressInstrumentation(),
      new UndiciInstrumentation(),
    ],
  });

  sdk.start();
  process.once('SIGTERM', async () => {
    try {
      await sdk.shutdown();
      process.exit(0);
    } catch (error) {
      console.error('[OpenTelemetry] Failed to flush traces:', error.message);
      process.exit(1);
    }
  });
}
