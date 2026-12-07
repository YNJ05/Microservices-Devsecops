const otelDisabled = process.env.OTEL_SDK_DISABLED?.toLowerCase() === 'true';
const appInsightsConnectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING;
const otlpEndpoint =
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;

if (!otelDisabled && appInsightsConnectionString) {
  const { useAzureMonitor, shutdownAzureMonitor } = require('@azure/monitor-opentelemetry');
  const { WorkloadIdentityCredential } = require('@azure/identity');
  const { registerInstrumentations } = require('@opentelemetry/instrumentation');
  const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
  const { UndiciInstrumentation } = require('@opentelemetry/instrumentation-undici');

  process.env.OTEL_SERVICE_NAME ??= require('./package.json').name;

  const exporterOptions = {
    connectionString: appInsightsConnectionString,
    disableOfflineStorage: true,
  };
  if (process.env.AZURE_CLIENT_ID) {
    exporterOptions.credential = new WorkloadIdentityCredential({
      clientId: process.env.AZURE_CLIENT_ID,
    });
  }

  useAzureMonitor({
    samplingRatio: Number(process.env.OTEL_TRACES_SAMPLER_ARG || '1.0'),
    tracesPerSecond: 0,
    enableLiveMetrics: false,
    azureMonitorExporterOptions: exporterOptions,
    instrumentationOptions: {
      http: {
        enabled: true,
        ignoreIncomingRequestHook: (request) =>
          ['/healthz', '/metrics'].includes(request.url?.split('?')[0]),
      },
    },
  });

  registerInstrumentations({
    instrumentations: [new ExpressInstrumentation(), new UndiciInstrumentation()],
  });

  process.once('SIGTERM', async () => {
    try {
      await shutdownAzureMonitor();
      process.exit(0);
    } catch (error) {
      console.error('[AzureMonitor] Failed to flush telemetry:', error.message);
      process.exit(1);
    }
  });
} else if (!otelDisabled && otlpEndpoint) {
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
