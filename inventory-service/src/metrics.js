const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

// --- Prometheus Counter for HTTP Requests (Figure 2.7 from SRE Lab report) ---
const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['service', 'method', 'route', 'status_code'],
  registers: [register]
});

// Business Metric: Inventory Stock Level (Explicitly mentioned in Report Section 2.3.2)
const inventoryStockLevelTotal = new client.Gauge({
  name: 'inventory_stock_level_total',
  help: 'Current inventory stock levels by item',
  labelNames: ['service', 'item_id'],
  registers: [register]
});

// Histogram for Latency p95 / p99
const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['service', 'method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register]
});

function metricsMiddleware(serviceName) {
  return (req, res, next) => {
    const start = process.hrtime();
    res.on('finish', () => {
      const diff = process.hrtime(start);
      const durationSeconds = diff[0] + diff[1] / 1e9;
      const route = req.route ? req.route.path : req.path;

      httpRequestsTotal.inc({
        service: serviceName,
        method: req.method,
        route,
        status_code: res.statusCode
      });

      httpRequestDurationSeconds.observe({
        service: serviceName,
        method: req.method,
        route,
        status_code: res.statusCode
      }, durationSeconds);
    });
    next();
  };
}

module.exports = {
  register,
  httpRequestsTotal,
  inventoryStockLevelTotal,
  httpRequestDurationSeconds,
  metricsMiddleware
};
