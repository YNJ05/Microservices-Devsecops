const { trace } = require('@opentelemetry/api');
const express = require('express');
const cors = require('cors');
const { register, httpRequestsTotal, ordersTotal, metricsMiddleware } = require('./metrics');

const app = express();
const PORT = process.env.PORT || 3001;
const INVENTORY_SERVICE_URL = process.env.INVENTORY_SERVICE_URL || 'http://inventory-service:3002';

app.use(cors());
app.use(express.json());

// Prometheus Metrics Middleware
app.use(metricsMiddleware('order-service'));

// In-memory orders store
const orders = [];

// Structured Logging for Loki
app.use((req, res, next) => {
  const start = Date.now();
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  const traceSuffix = traceId ? ` trace_id=${traceId}` : '';
  res.on('finish', () => {
    console.log(`[Order Service] ${req.method} ${req.originalUrl} - Status: ${res.statusCode} (${Date.now() - start}ms)${traceSuffix}`);
  });
  next();
});

// --- Report Section 2.1.4: Liveness & Readiness Probe ---
app.get('/healthz', (req, res) => {
  res.status(200).send('OK');
});

// Rich Health Check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'order-service',
    port: PORT,
    totalOrders: orders.length,
    inventoryServiceUrl: INVENTORY_SERVICE_URL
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

// Create Order (Calls InventoryService to check and reserve stock)
// Supports both Figure 2.4 payload {"item":"item3", "quantity":2} and rich {"items":[...]}
app.post('/api/orders', async (req, res) => {
  try {
    let itemsToProcess = [];
    const { item, quantity, items, userId, userEmail } = req.body;

    if (item) {
      itemsToProcess.push({ id: item, quantity: Number(quantity) || 1 });
    } else if (items && Array.isArray(items) && items.length > 0) {
      itemsToProcess = items;
    } else {
      return res.status(400).json({
        success: false,
        error: 'Invalid request: specify either "item" and "quantity" or "items" array'
      });
    }

    console.log(`[Order Service] Received order for ${JSON.stringify(itemsToProcess)}`);

    // Inter-service HTTP call to InventoryService (as in Report Figure 2.1 & 2.14)
    let invResponse;
    try {
      invResponse = await fetch(`${INVENTORY_SERVICE_URL}/api/inventory/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsToProcess })
      });
    } catch (netErr) {
      console.error(`[Order Service] Error communicating with Inventory Service: ${netErr.message}`);
      ordersTotal.inc({ service: 'order-service', status: 'error' });
      return res.status(503).json({
        success: false,
        error: 'Inventory service is unreachable',
        details: netErr.message
      });
    }

    const invData = await invResponse.json().catch(() => ({}));
    if (!invResponse.ok) {
      console.error(`[Order Service] Inventory reservation rejected: ${JSON.stringify(invData)}`);
      ordersTotal.inc({ service: 'order-service', status: 'rejected' });
      return res.status(invResponse.status).json({
        success: false,
        error: 'Inventory reservation failed',
        details: invData.error || 'Insufficient stock'
      });
    }

    const reservedItems = invData.reservedItems || itemsToProcess;
    let total = 0;
    reservedItems.forEach(it => {
      const price = Number(it.price) || 50;
      const qty = Number(it.quantity) || 1;
      total += price * qty;
    });

    const orderId = `ORDER-${Date.now()}`;
    const newOrder = {
      orderId,
      id: orderId,
      userId: userId || 'user_guest',
      userEmail: userEmail || 'customer@example.com',
      items: reservedItems,
      total: parseFloat(total.toFixed(2)),
      status: 'CONFIRMED',
      createdAt: new Date().toISOString()
    };

    orders.push(newOrder);
    ordersTotal.inc({ service: 'order-service', status: 'confirmed' });

    console.log(`[Order Service] ✓ Order ${orderId} created successfully`);

    // Format response matching Report Figure 2.4:
    // { "success": true, "orderId": "ORDER-...", "message": "Order placed!", ... }
    res.status(201).json({
      success: true,
      orderId,
      message: 'Order placed!',
      order: newOrder
    });
  } catch (error) {
    console.error('[Order Service] Unhandled error creating order:', error);
    ordersTotal.inc({ service: 'order-service', status: 'failed' });
    res.status(500).json({ success: false, error: 'Internal server error', message: error.message });
  }
});

// List all orders
app.get('/api/orders', (req, res) => {
  const { userId } = req.query;
  let result = [...orders];
  if (userId) {
    result = result.filter(o => o.userId === userId);
  }
  res.status(200).json({
    total: result.length,
    orders: result.reverse()
  });
});

// Get order by ID
app.get('/api/orders/:id', (req, res) => {
  const order = orders.find(o => o.id === req.params.id || o.orderId === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.status(200).json(order);
});

app.listen(PORT, () => {
  console.log(`[Order Service] Listening on port ${PORT}`);
  console.log(`[Order Service] Inventory URL: ${INVENTORY_SERVICE_URL}`);
});
