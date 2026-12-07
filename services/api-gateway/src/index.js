const { trace } = require('@opentelemetry/api');
const express = require('express');
const cors = require('cors');
const { register, metricsMiddleware } = require('./metrics');

const app = express();
const PORT = process.env.PORT || 8000;

// Internal Microservices URLs (Matching Report Section 2.1.3)
const USER_SERVICE_URL = process.env.USER_SERVICE_URL || 'http://user-service:3003';
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://order-service:3001';
const INVENTORY_SERVICE_URL = process.env.INVENTORY_SERVICE_URL || 'http://inventory-service:3002';

app.use(cors());
app.use(express.json({ limit: '50kb' }));

// Prometheus Metrics Middleware
app.use(metricsMiddleware('api-gateway'));

// Gateway Traffic Stats
const stats = {
  totalRequests: 0,
  routedUsers: 0,
  routedOrders: 0,
  routedInventory: 0,
  errors: 0,
  startedAt: new Date().toISOString()
};

// Structured Logging for Loki / Promtail
app.use((req, res, next) => {
  stats.totalRequests++;
  const start = Date.now();
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  const traceSuffix = traceId ? ` trace_id=${traceId}` : '';
  res.on('finish', () => {
    if (res.statusCode >= 400) stats.errors++;
    console.log(`[Gateway] ${req.method} ${req.originalUrl} - Status: ${res.statusCode} (${Date.now() - start}ms)${traceSuffix}`);
  });
  next();
});

// --- Report Section 2.1.4: Liveness & Readiness Probe ---
app.get('/healthz', (req, res) => {
  res.status(200).send('OK');
});

// Rich Health Endpoint for Frontend Cluster Monitor
app.get('/health', async (req, res) => {
  const checkService = async (name, url) => {
    try {
      const resp = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(2000) });
      const text = await resp.text();
      return { service: name, status: resp.ok && text.includes('OK') ? 'UP' : 'DEGRADED', code: resp.status };
    } catch (e) {
      return { service: name, status: 'DOWN', error: e.message };
    }
  };

  const [userService, orderService, inventoryService] = await Promise.all([
    checkService('user-service', USER_SERVICE_URL),
    checkService('order-service', ORDER_SERVICE_URL),
    checkService('inventory-service', INVENTORY_SERVICE_URL)
  ]);

  res.status(200).json({
    status: 'UP',
    gateway: 'api-gateway',
    timestamp: new Date().toISOString(),
    services: {
      users: userService,
      orders: orderService,
      inventory: inventoryService
    }
  });
});

// --- Report Section 2.1.4 & Figure 2.7: Prometheus Metrics Endpoint ---
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (ex) {
    res.status(500).end(ex.message || ex);
  }
});

// Live Stats endpoint for frontend UI
app.get('/api/stats', (req, res) => {
  res.status(200).json({
    ...stats,
    uptimeSeconds: Math.round(process.uptime())
  });
});

// Generic forwarder helper
async function forwardRequest(targetBaseUrl, req, res) {
  const targetUrl = `${targetBaseUrl}${req.originalUrl}`;
  try {
    const fetchOptions = {
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        ...(req.headers['authorization'] ? { 'Authorization': req.headers['authorization'] } : {})
      }
    };

    if (['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase()) && req.body && Object.keys(req.body).length) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    const upstreamResponse = await fetch(targetUrl, fetchOptions);
    const contentType = upstreamResponse.headers.get('content-type') || '';

    let data;
    if (contentType.includes('application/json')) {
      data = await upstreamResponse.json().catch(() => ({}));
    } else {
      data = await upstreamResponse.text();
    }

    res.status(upstreamResponse.status).send(data);
  } catch (err) {
    console.error(`[Gateway Error] Failed forwarding to ${targetUrl}:`, err.message);
    res.status(502).json({
      error: 'Gateway Bad Gateway',
      target: targetUrl,
      message: err.message
    });
  }
}

// 1. User Service Routes (Section 2.1.1)
app.all('/api/users*', (req, res) => {
  stats.routedUsers++;
  forwardRequest(USER_SERVICE_URL, req, res);
});

// 2. Order Service Routes (Section 2.1.1)
app.all('/api/orders*', (req, res) => {
  stats.routedOrders++;
  forwardRequest(ORDER_SERVICE_URL, req, res);
});

// 3. Inventory Service Routes (Section 2.1.1)
app.all('/api/inventory*', (req, res) => {
  stats.routedInventory++;
  forwardRequest(INVENTORY_SERVICE_URL, req, res);
});

app.listen(PORT, () => {
  console.log(`[API-Gateway] Listening on port ${PORT}`);
  console.log(`[API-Gateway] Route Table:`);
  console.log(`   /api/users*     -> ${USER_SERVICE_URL}`);
  console.log(`   /api/orders*    -> ${ORDER_SERVICE_URL}`);
  console.log(`   /api/inventory* -> ${INVENTORY_SERVICE_URL}`);
  console.log(`   /healthz        -> Health Check (Liveness/Readiness)`);
  console.log(`   /metrics        -> Prometheus Scrape Endpoint`);
});
