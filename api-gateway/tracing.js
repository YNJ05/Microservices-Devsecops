// ==============================================================================
// OpenTelemetry / Jaeger Tracing Instrumentation
// ==============================================================================
const serviceName = process.env.OTEL_SERVICE_NAME || 'api-gateway';
const jaegerEndpoint = process.env.OTEL_EXPORTER_JAEGER_ENDPOINT || 'http://localhost:14268/api/traces';

console.log(`[OpenTelemetry] Initializing distributed tracing for service: "${serviceName}"`);
console.log(`[OpenTelemetry] Target Jaeger Endpoint: ${jaegerEndpoint}`);

try {
  const { NodeSDK } = require('@opentelemetry/sdk-node');
  const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
  const { JaegerExporter } = require('@opentelemetry/exporter-jaeger');

  const traceExporter = new JaegerExporter({
    endpoint: jaegerEndpoint
  });

  const sdk = new NodeSDK({
    serviceName,
    traceExporter,
    instrumentations: [getNodeAutoInstrumentations()]
  });

  sdk.start();
  console.log(`[OpenTelemetry] ✓ Tracing SDK started for ${serviceName}`);

  process.on('SIGTERM', () => {
    sdk.shutdown()
      .then(() => console.log('[OpenTelemetry] Tracing terminated cleanly'))
      .catch((error) => console.error('[OpenTelemetry] Error terminating tracing', error))
      .finally(() => process.exit(0));
  });
} catch (err) {
  // Graceful fallback when OpenTelemetry SDK dependencies are loaded or omitted in local testing
  console.log(`[OpenTelemetry] Optional OTel SDK note: ${err.message} (Will stream traces once Jaeger exporter is enabled)`);
}
