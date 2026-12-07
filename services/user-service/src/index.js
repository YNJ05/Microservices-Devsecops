const { trace } = require('@opentelemetry/api');
const express = require('express');
const cors = require('cors');
const { register, metricsMiddleware } = require('./metrics');

const app = express();
const PORT = process.env.PORT || 3003;

app.use(cors());
app.use(express.json());

// Prometheus Metrics Middleware
app.use(metricsMiddleware('user-service'));

// Seed users matching Report Figure 2.4: Alice and Bob
const users = [
  { id: 1, name: 'Alice', email: 'alice@example.com', role: 'ADMIN' },
  { id: 2, name: 'Bob', email: 'bob@example.com', role: 'USER' }
];

// Structured Logging for Loki
app.use((req, res, next) => {
  const start = Date.now();
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  const traceSuffix = traceId ? ` trace_id=${traceId}` : '';
  res.on('finish', () => {
    console.log(`[User Service] ${req.method} ${req.originalUrl} - Status: ${res.statusCode} (${Date.now() - start}ms)${traceSuffix}`);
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
    service: 'user-service',
    port: PORT,
    totalUsers: users.length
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

// GET /api/users - Returns users matching Report Figure 2.4
app.get('/api/users', (req, res) => {
  console.log(`[User Service] GET /users - Returning all users`);
  res.status(200).json(users);
});

// GET /api/users/:id
app.get('/api/users/:id', (req, res) => {
  const user = users.find(u => String(u.id) === String(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.status(200).json(user);
});

// POST /api/users
app.post('/api/users', (req, res) => {
  const { name, email, role } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  const nextId = users.length > 0 ? Math.max(...users.map(u => Number(u.id) || 0)) + 1 : 1;
  const newUser = {
    id: nextId,
    name,
    email: email || `${name.toLowerCase().replace(/\s+/g, '')}@example.com`,
    role: role || 'USER',
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  console.log(`[User Service] Created user #${newUser.id} (${newUser.name})`);
  res.status(201).json({ message: 'User created successfully', user: newUser });
});

// DELETE /api/users/:id
app.delete('/api/users/:id', (req, res) => {
  const idx = users.findIndex(u => String(u.id) === String(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'User not found' });
  const deleted = users.splice(idx, 1)[0];
  res.status(200).json({ message: 'User deleted', user: deleted });
});

app.listen(PORT, () => {
  console.log(`[User Service] Listening on port ${PORT}`);
  console.log(`[User Service] Loaded users:`, users.map(u => `${u.id}: ${u.name}`));
});
