const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// Default microservice URLs (overridable via environment)
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:4002';
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4003';

// Security Middlewares with adjusted CSP for Google Fonts and API calls
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'", "http://localhost:*", "http://127.0.0.1:*", "*"]
    }
  }
}));

app.use(cors());
app.use(express.json({ limit: '10kb' }));

// Request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`[Frontend] ${req.method} ${req.originalUrl} ${res.statusCode} - ${Date.now() - start}ms`);
  });
  next();
});

// Health check endpoint for Docker / K8s monitoring
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'frontend',
    appName: 'Simple Frontend API Tester',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Environment config endpoint for the frontend client
app.get('/api/config', (req, res) => {
  res.status(200).json({
    services: {
      auth: AUTH_SERVICE_URL,
      order: ORDER_SERVICE_URL,
      notification: NOTIFICATION_SERVICE_URL
    }
  });
});

// Optional proxy endpoint in case direct browser-to-container calls encounter network boundary issues
app.post('/api/proxy', async (req, res) => {
  const { targetUrl, method = 'GET', headers = {}, body } = req.body;

  if (!targetUrl) {
    return res.status(400).json({ error: 'targetUrl is required' });
  }

  try {
    const fetchOptions = {
      method,
      headers: { ...headers }
    };

    if (body && ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) {
      fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
      if (!fetchOptions.headers['Content-Type']) {
        fetchOptions.headers['Content-Type'] = 'application/json';
      }
    }

    const startTime = Date.now();
    const response = await fetch(targetUrl, fetchOptions);
    const latency = Date.now() - startTime;

    const responseHeaders = {};
    response.headers.forEach((val, key) => {
      responseHeaders[key] = val;
    });

    let data;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await response.json().catch(() => ({}));
    } else {
      data = await response.text();
    }

    res.status(response.status).json({
      status: response.status,
      statusText: response.statusText,
      latency,
      headers: responseHeaders,
      data
    });
  } catch (error) {
    res.status(502).json({
      error: 'Proxy request failed',
      message: error.message
    });
  }
});

// Serve static frontend files
const publicPath = path.join(__dirname, '../public');
app.use(express.static(publicPath));

// Fallback to index.html for SPA routing
app.get('*', (req, res) => {
  res.sendFile(path.join(publicPath, 'index.html'));
});

// Start Server with Graceful Shutdown
const server = app.listen(PORT, () => {
  console.log(`[Frontend] Simple Frontend API Tester running at http://localhost:${PORT}`);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  server.close(() => console.log('HTTP server closed'));
});
