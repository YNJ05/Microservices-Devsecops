const { trace } = require('@opentelemetry/api');
const express = require('express');
const cors = require('cors');
const { register, inventoryStockLevelTotal, metricsMiddleware } = require('./metrics');

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(express.json());

// Prometheus Metrics Middleware
app.use(metricsMiddleware('inventory-service'));

// Initial stock matching Figure 2.4 & Figure 2.18 of the report
const stock = {
  item1: 100,
  item2: 50,
  item3: 200
};

// Item metadata for frontend descriptions
const itemsMetadata = {
  item1: { name: 'Security YubiKey 5C', price: 49.99 },
  item2: { name: 'Hardware Token RSA', price: 89.00 },
  item3: { name: 'Nitrokey Encrypted USB', price: 65.00 }
};

// Initialize Prometheus Gauges for inventory
Object.entries(stock).forEach(([itemId, qty]) => {
  inventoryStockLevelTotal.set({ service: 'inventory-service', item_id: itemId }, qty);
});

// Structured Logging for Loki
app.use((req, res, next) => {
  const start = Date.now();
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  const traceSuffix = traceId ? ` trace_id=${traceId}` : '';
  res.on('finish', () => {
    console.log(`[Inventory Service] ${req.method} ${req.originalUrl} - Status: ${res.statusCode} (${Date.now() - start}ms)${traceSuffix}`);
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
    service: 'inventory-service',
    port: PORT,
    stock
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

// GET /api/inventory - Returns stock matching Report Figure 2.4 format
app.get('/api/inventory', (req, res) => {
  // If ?format=rich is specified, return rich array with metadata, otherwise return exact Figure 2.4 object
  if (req.query.format === 'rich') {
    const list = Object.entries(stock).map(([id, currentStock]) => ({
      id,
      name: itemsMetadata[id]?.name || id,
      price: itemsMetadata[id]?.price || 0,
      stock: currentStock
    }));
    return res.status(200).json({ total: list.length, items: list });
  }

  // Exact format from Report Figure 2.4: { "item1": 100, "item2": 50, "item3": 198 }
  res.status(200).json(stock);
});

// Helper to normalize item ID: item_1 -> item1
function normalizeItemId(id) {
  if (!id) return '';
  const clean = String(id).trim();
  if (clean in stock) return clean;
  const noUnderscore = clean.replace('_', '');
  if (noUnderscore in stock) return noUnderscore;
  return clean;
}

// GET /api/inventory/:id - Single item stock
app.get('/api/inventory/:id', (req, res) => {
  const itemId = normalizeItemId(req.params.id);
  if (!(itemId in stock)) {
    return res.status(404).json({ error: `Item ${req.params.id} not found in inventory` });
  }
  res.status(200).json({
    id: itemId,
    name: itemsMetadata[itemId]?.name || itemId,
    price: itemsMetadata[itemId]?.price || 0,
    stock: stock[itemId]
  });
});

// POST /api/inventory/reserve - Reserve stock (called by Order Service)
app.post('/api/inventory/reserve', (req, res) => {
  const { items } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Items array is required' });
  }

  // 1. Check stock
  for (const it of items) {
    const rawId = it.itemId || it.id || it.item;
    const id = normalizeItemId(rawId);
    const requested = it.quantity || 1;

    if (!(id in stock)) {
      console.warn(`[Inventory Service] Item not found: ${rawId} (normalized: ${id})`);
      return res.status(404).json({ error: `Item "${rawId}" does not exist in inventory` });
    }

    if (stock[id] < requested) {
      console.warn(`[Inventory Service] Insufficient stock for ${id}. Have: ${stock[id]}, Need: ${requested}`);
      return res.status(400).json({
        error: `Insufficient stock for ${id}`,
        available: stock[id],
        requested
      });
    }
  }

  // 2. Deduct stock & update Prometheus Gauge
  const reservedItems = [];
  for (const it of items) {
    const rawId = it.itemId || it.id || it.item;
    const id = normalizeItemId(rawId);
    const requested = it.quantity || 1;

    stock[id] -= requested;
    inventoryStockLevelTotal.set({ service: 'inventory-service', item_id: id }, stock[id]);

    reservedItems.push({
      id,
      name: itemsMetadata[id]?.name || id,
      price: itemsMetadata[id]?.price || 0,
      quantity: requested,
      remainingStock: stock[id]
    });

    console.log(`[Inventory Service] POST /inventory/reserve - Reserved ${requested} of ${id}. Remaining: ${stock[id]}`);
  }

  res.status(200).json({
    success: true,
    message: 'Stock successfully reserved',
    reservedItems
  });
});

// POST /api/inventory/restock - Restock item
app.post('/api/inventory/restock', (req, res) => {
  const { itemId, quantity } = req.body;
  if (!itemId || !quantity || quantity <= 0) {
    return res.status(400).json({ error: 'itemId and positive quantity are required' });
  }

  if (!(itemId in stock)) {
    stock[itemId] = 0;
  }

  stock[itemId] += parseInt(quantity, 10);
  inventoryStockLevelTotal.set({ service: 'inventory-service', item_id: itemId }, stock[itemId]);

  res.status(200).json({
    message: `Restocked ${itemId}`,
    item: itemId,
    newStock: stock[itemId]
  });
});

app.listen(PORT, () => {
  console.log(`[Inventory Service] Listening on port ${PORT}`);
  console.log(`[Inventory Service] Initial stock:`, stock);
});
