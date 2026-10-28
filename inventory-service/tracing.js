// ==============================================================================
// OpenTelemetry / Jaeger Tracing Instrumentation (Report Section 2.1.2 & 2.3.1)
// ==============================================================================
const serviceName = process.env.OTEL_SERVICE_NAME || 'inventory-service';
const jaegerEndpoint = process.env.OTEL_EXPORTER_JAEGER_ENDPOINT || 'http://localhost:14268/api/traces';

console.log(`[OpenTelemetry] Initializing distributed tracing for service: "${serviceName}"`);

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
} catch (err) {
  console.log(`[OpenTelemetry] Optional OTel SDK note: ${err.message}`);
}
