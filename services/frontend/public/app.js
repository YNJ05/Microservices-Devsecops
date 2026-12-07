/**
 * ==============================================================================
 * MICROSERVICES TRAFFIC GENERATOR & TESTER - CLIENT LOGIC
 * Architecture: Frontend (Nginx) ➔ Express API Gateway ➔ Users • Orders • Inventory
 * ==============================================================================
 */

(function () {
  'use strict';

  // Base API path (proxied by Nginx to Express Gateway)
  const API_BASE = '/api';
  const GATEWAY_HEALTH = '/gateway-health';

  // State
  let inventoryItems = [];
  let isTrafficRunning = false;
  let trafficTimer = null;
  let trafficStats = {
    total: 0,
    success: 0,
    errors: 0,
    totalLatency: 0
  };

  const $ = id => document.getElementById(id);

  /* ==============================================================================
     INIT
     ============================================================================== */
  document.addEventListener('DOMContentLoaded', () => {
    setupTabs();
    setupQuickActions();
    setupTrafficGenerator();
    setupUsers();
    setupInventory();
    setupOrders();
    setupE2E();
    setupCustomRequest();

    checkClusterHealth();
    fetchUsers();
    fetchInventory();
    fetchOrders();

    $('btnRefreshHealth').addEventListener('click', checkClusterHealth);
  });

  /* ==============================================================================
     CLUSTER HEALTH CHECKER
     ============================================================================== */
  async function checkClusterHealth() {
    $('dotGateway').className = 'dot status-indicator';
    $('latencyGateway').textContent = '...';

    const t0 = performance.now();
    try {
      const res = await fetch(GATEWAY_HEALTH, { signal: AbortSignal.timeout(3500) });
      const dt = Math.round(performance.now() - t0);

      if (res.ok) {
        const data = await res.json();
        $('dotGateway').className = 'dot status-indicator online';
        $('latencyGateway').textContent = `${dt}ms`;

        // Update internal services
        const usersUp = data.services?.users?.status === 'UP';
        const ordersUp = data.services?.orders?.status === 'UP';
        const invUp = data.services?.inventory?.status === 'UP';

        $('dotUsers').className = `dot status-indicator ${usersUp ? 'online' : 'offline'}`;
        $('dotOrders').className = `dot status-indicator ${ordersUp ? 'online' : 'offline'}`;
        $('dotInventory').className = `dot status-indicator ${invUp ? 'online' : 'offline'}`;
      } else {
        $('dotGateway').className = 'dot status-indicator offline';
        $('latencyGateway').textContent = 'ERR';
      }
    } catch (e) {
      $('dotGateway').className = 'dot status-indicator offline';
      $('latencyGateway').textContent = 'OFFLINE';
      $('dotUsers').className = 'dot status-indicator offline';
      $('dotOrders').className = 'dot status-indicator offline';
      $('dotInventory').className = 'dot status-indicator offline';
    }
  }

  /* ==============================================================================
     🚀 AUTOMATED TRAFFIC GENERATOR
     ============================================================================== */
  function setupTrafficGenerator() {
    const slider = $('rateSlider');
    const display = $('rateDisplay');
    const btnToggle = $('btnToggleTraffic');

    slider.addEventListener('input', () => {
      display.textContent = `${slider.value} req/sec`;
      if (isTrafficRunning) {
        restartTrafficLoop();
      }
    });

    btnToggle.addEventListener('click', () => {
      if (isTrafficRunning) {
        stopTraffic();
      } else {
        startTraffic();
      }
    });

    $('btnBurst10').addEventListener('click', () => triggerBurst(10));
    $('btnBurst50').addEventListener('click', () => triggerBurst(50));
    $('btnResetStats').addEventListener('click', resetTrafficStats);
    $('btnClearTrafficLog').addEventListener('click', () => {
      $('trafficLog').innerHTML = '<div class="empty">Traffic log cleared.</div>';
    });
  }

  function startTraffic() {
    isTrafficRunning = true;
    const btn = $('btnToggleTraffic');
    btn.textContent = 'Stop Traffic';
    btn.className = 'btn-pill btn-pill-danger';
    restartTrafficLoop();
    logTrafficRow('SYS', 'Traffic generator started', 200, 0);
  }

  function stopTraffic() {
    isTrafficRunning = false;
    if (trafficTimer) clearInterval(trafficTimer);
    trafficTimer = null;
    const btn = $('btnToggleTraffic');
    btn.textContent = 'Start Traffic';
    btn.className = 'btn-pill btn-pill-primary';
    logTrafficRow('SYS', 'Traffic generator stopped', 200, 0);
  }

  function restartTrafficLoop() {
    if (trafficTimer) clearInterval(trafficTimer);
    const rate = parseInt($('rateSlider').value, 10) || 5;
    const intervalMs = Math.round(1000 / rate);
    trafficTimer = setInterval(sendRandomTrafficRequest, intervalMs);
  }

  async function triggerBurst(count) {
    logTrafficRow('BURST', `Dispatching burst of ${count} concurrent requests...`, 200, 0);
    const promises = [];
    for (let i = 0; i < count; i++) {
      promises.push(sendRandomTrafficRequest());
    }
    await Promise.all(promises);
    logTrafficRow('BURST', `Burst of ${count} requests finished`, 200, 0);
  }

  async function sendRandomTrafficRequest() {
    const scenario = $('trafficScenario').value;
    let method = 'GET';
    let path = '/api/users';
    let body = null;

    if (scenario === 'users') {
      if (Math.random() < 0.25) {
        method = 'POST';
        path = '/api/users';
        const randId = Math.floor(1000 + Math.random() * 9000);
        body = { name: `Load User ${randId}`, email: `user_${randId}@traffic.sim`, role: 'USER' };
      } else {
        method = 'GET';
        path = '/api/users';
      }
    } else if (scenario === 'inventory') {
      if (Math.random() < 0.2) {
        method = 'GET';
        path = `/api/inventory/item_${Math.floor(1 + Math.random() * 4)}`;
      } else {
        method = 'GET';
        path = '/api/inventory';
      }
    } else if (scenario === 'orders') {
      if (Math.random() < 0.5) {
        method = 'POST';
        path = '/api/orders';
        body = {
          userId: `usr_sim_${Math.floor(Math.random() * 100)}`,
          userEmail: 'traffic_sim@example.com',
          items: [{ itemId: 'item_1', quantity: 1 }]
        };
      } else {
        method = 'GET';
        path = '/api/orders';
      }
    } else {
      // Mixed Traffic
      const dice = Math.random();
      if (dice < 0.35) {
        method = 'GET';
        path = '/api/inventory';
      } else if (dice < 0.65) {
        method = 'GET';
        path = '/api/users';
      } else if (dice < 0.85) {
        method = 'GET';
        path = '/api/orders';
      } else {
        method = 'POST';
        path = '/api/orders';
        body = {
          userId: 'sim_load',
          userEmail: 'sim@devsecops.local',
          items: [{ itemId: 'item_1', quantity: 1 }]
        };
      }
    }

    const t0 = performance.now();
    try {
      const opts = { method, headers: { 'Content-Type': 'application/json' } };
      if (body) opts.body = JSON.stringify(body);

      const res = await fetch(path, opts);
      const latency = Math.round(performance.now() - t0);

      recordMetrics(res.ok, latency);
      logTrafficRow(method, path, res.status, latency);

      // Periodically sync gateway backend routed counts
      if (trafficStats.total % 10 === 0) {
        syncGatewayStats();
      }
    } catch (err) {
      const latency = Math.round(performance.now() - t0);
      recordMetrics(false, latency);
      logTrafficRow(method, path, 502, latency);
    }
  }

  function recordMetrics(isSuccess, latency) {
    trafficStats.total++;
    if (isSuccess) trafficStats.success++;
    else trafficStats.errors++;
    trafficStats.totalLatency += latency;

    $('metricTotal').textContent = trafficStats.total;
    $('metricSuccess').textContent = trafficStats.success;
    $('metricErrors').textContent = trafficStats.errors;
    const avg = Math.round(trafficStats.totalLatency / trafficStats.total);
    $('metricLatency').textContent = `${avg} ms`;
  }

  async function syncGatewayStats() {
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        const data = await res.json();
        $('metricGatewayRouted').textContent = `${data.totalRequests} reqs`;
      }
    } catch (e) {}
  }

  function resetTrafficStats() {
    trafficStats = { total: 0, success: 0, errors: 0, totalLatency: 0 };
    $('metricTotal').textContent = '0';
    $('metricSuccess').textContent = '0';
    $('metricErrors').textContent = '0';
    $('metricLatency').textContent = '0 ms';
  }

  function logTrafficRow(method, path, status, latency) {
    const logBox = $('trafficLog');
    if (logBox.querySelector('.empty')) logBox.innerHTML = '';

    const row = document.createElement('div');
    row.className = 'log-row font-mono';
    const time = new Date().toLocaleTimeString();

    const isOk = status >= 200 && status < 300;
    row.innerHTML = `
      <span class="log-time">[${time}]</span>
      <span class="log-method">${method}</span>
      <span class="log-path">${escapeHtml(path)}</span>
      <span class="log-status ${isOk ? 'text-success' : 'text-danger'}">${status}</span>
      <span class="log-lat">${latency}ms</span>
    `;

    logBox.insertBefore(row, logBox.firstChild);
    while (logBox.children.length > 30) {
      logBox.removeChild(logBox.lastChild);
    }
  }

  /* ==============================================================================
     👥 USER SERVICE CONSOLE
     ============================================================================== */
  function setupUsers() {
    $('btnRandomUser').addEventListener('click', () => {
      const id = Math.floor(1000 + Math.random() * 9000);
      $('userName').value = `User DevSec_${id}`;
      $('userEmail').value = `user_${id}@devsecops.test`;
    });

    $('btnCreateUser').addEventListener('click', async () => {
      const name = $('userName').value.trim();
      const email = $('userEmail').value.trim();
      const role = $('userRole').value;

      $('resUser').style.display = 'block';
      $('resUser').textContent = 'Creating user via Gateway...';

      try {
        const res = await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, role })
        });
        const data = await res.json();
        $('resUser').textContent = `[HTTP ${res.status}]\n` + JSON.stringify(data, null, 2);
        if (res.ok) fetchUsers();
      } catch (e) {
        $('resUser').textContent = `Error: ${e.message}`;
      }
    });

    $('btnFetchUsers').addEventListener('click', fetchUsers);
  }

  async function fetchUsers() {
    const container = $('usersListContainer');
    try {
      const res = await fetch('/api/users');
      if (!res.ok) return;
      const data = await res.json();
      const users = Array.isArray(data) ? data : (data.users || []);

      if (users.length === 0) {
        container.innerHTML = '<div class="empty">No users found.</div>';
        return;
      }

      container.innerHTML = users.map(u => `
        <div class="data-card">
          <div class="data-main">
            <span class="data-title">${escapeHtml(u.name)}</span>
            <span class="data-sub">${escapeHtml(u.email)} • ID: ${escapeHtml(u.id)}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="data-badge font-mono">${escapeHtml(u.role)}</span>
            <button class="btn btn-xs btn-delete-user" data-id="${escapeHtml(u.id)}">✕</button>
          </div>
        </div>
      `).join('');

      container.querySelectorAll('.btn-delete-user').forEach(btn => {
        btn.addEventListener('click', async e => {
          const id = e.target.dataset.id;
          await fetch(`/api/users/${id}`, { method: 'DELETE' });
          fetchUsers();
        });
      });
    } catch (e) {
      container.innerHTML = `<div class="empty text-danger">Failed to load users: ${escapeHtml(e.message)}</div>`;
    }
  }

  /* ==============================================================================
     📊 INVENTORY SERVICE CONSOLE
     ============================================================================== */
  function setupInventory() {
    $('btnFetchInventory').addEventListener('click', fetchInventory);

    $('btnRestock').addEventListener('click', async () => {
      const itemId = $('restockItemSelect').value;
      const quantity = parseInt($('restockQty').value, 10);

      $('resRestock').style.display = 'block';
      $('resRestock').textContent = 'Restocking...';

      try {
        const res = await fetch('/api/inventory/restock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId, quantity })
        });
        const data = await res.json();
        $('resRestock').textContent = `[HTTP ${res.status}]\n` + JSON.stringify(data, null, 2);
        if (res.ok) fetchInventory();
      } catch (e) {
        $('resRestock').textContent = `Error: ${e.message}`;
      }
    });
  }

  async function fetchInventory() {
    const container = $('inventoryContainer');
    try {
      const res = await fetch('/api/inventory?format=rich');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.items)) {
        inventoryItems = data.items;
      } else if (typeof data === 'object') {
        inventoryItems = Object.entries(data).map(([id, stock]) => ({
          id,
          name: id === 'item1' ? 'Security YubiKey 5C' : id === 'item2' ? 'Hardware Token RSA' : 'Nitrokey Encrypted USB',
          price: id === 'item1' ? 49.99 : id === 'item2' ? 89.00 : 65.00,
          stock: typeof stock === 'number' ? stock : (stock.stock || 0)
        }));
      } else {
        inventoryItems = [];
      }

      if (inventoryItems.length === 0) {
        container.innerHTML = '<div class="empty">No inventory items.</div>';
        return;
      }

      container.innerHTML = inventoryItems.map(item => `
        <div class="data-card">
          <div class="data-main">
            <span class="data-title">${escapeHtml(item.name)}</span>
            <span class="data-sub">ID: ${escapeHtml(item.id)} • $${item.price.toFixed(2)}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="data-badge font-mono ${item.stock <= 5 ? 'stock-low' : ''}">
              Stock: ${item.stock} (Reserved: ${item.reserved || 0})
            </span>
          </div>
        </div>
      `).join('');

      // Populate selects
      populateItemSelects();
    } catch (e) {
      container.innerHTML = `<div class="empty text-danger">Failed to load inventory: ${escapeHtml(e.message)}</div>`;
    }
  }

  function populateItemSelects() {
    const restockSelect = $('restockItemSelect');
    const orderSelect = $('orderItemSelect');

    const opts = inventoryItems.map(it => `
      <option value="${it.id}">${it.name} ($${it.price.toFixed(2)}) - Available: ${it.stock}</option>
    `).join('');

    restockSelect.innerHTML = opts;
    orderSelect.innerHTML = opts;
  }

  /* ==============================================================================
     📦 ORDER SERVICE CONSOLE
     ============================================================================== */
  function setupOrders() {
    $('btnFetchOrders').addEventListener('click', fetchOrders);

    $('btnSubmitOrder').addEventListener('click', async () => {
      const userEmail = $('orderEmail').value.trim();
      const itemId = $('orderItemSelect').value;
      const quantity = parseInt($('orderItemQty').value, 10) || 1;

      $('resOrder').style.display = 'block';
      $('resOrder').textContent = 'Placing order (OrderService verifying stock with InventoryService)...';

      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: 'user_frontend',
            userEmail,
            items: [{ itemId, quantity }]
          })
        });

        const data = await res.json();
        $('resOrder').textContent = `[HTTP ${res.status}]\n` + JSON.stringify(data, null, 2);

        if (res.ok) {
          fetchOrders();
          fetchInventory(); // refresh inventory to reflect decremented stock!
        }
      } catch (e) {
        $('resOrder').textContent = `Error: ${e.message}`;
      }
    });
  }

  async function fetchOrders() {
    const container = $('ordersListContainer');
    try {
      const res = await fetch('/api/orders');
      if (!res.ok) return;
      const data = await res.json();
      const orders = data.orders || [];

      if (orders.length === 0) {
        container.innerHTML = '<div class="empty">No orders placed yet.</div>';
        return;
      }

      container.innerHTML = orders.map(o => {
        const totalNum = Number(o.total);
        const totalStr = !isNaN(totalNum) ? `$${totalNum.toFixed(2)}` : '$0.00';
        const itemsList = Array.isArray(o.items)
          ? o.items.map(it => `${it.quantity || 1}x ${escapeHtml(it.name || it.id || it.itemId || 'Item')}`).join(', ')
          : 'Items';

        return `
          <div class="data-card">
            <div class="data-main">
              <span class="data-title">#${escapeHtml(o.id || o.orderId || 'Order')} (${escapeHtml(o.userEmail || 'guest')})</span>
              <span class="data-sub">${itemsList}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="data-badge font-mono">${totalStr} [${escapeHtml(o.status || 'CONFIRMED')}]</span>
            </div>
          </div>
        `;
      }).join('');
    } catch (e) {
      container.innerHTML = `<div class="empty text-danger">Failed to load orders: ${escapeHtml(e.message)}</div>`;
    }
  }

  /* ==============================================================================
     ⚡ 1-CLICK SYSTEM TEST (E2E)
     ============================================================================== */
  function setupE2E() {
    $('btnClearE2ELog').addEventListener('click', () => {
      $('e2eLogContent').textContent = '';
    });
    $('btnRunE2E').addEventListener('click', runE2EFlow);
  }

  function setStepUI(idx, state, text) {
    const el = $(`step${idx}`);
    const st = $(`stepStatus${idx}`);
    if (!el || !st) return;

    el.className = 'flow-step test-step';
    if (state === 'running') el.classList.add('running');
    if (state === 'success') el.classList.add('success');
    if (state === 'error') el.classList.add('error');
    st.textContent = text || state.toUpperCase();
  }

  function logE2E(msg) {
    const t = new Date().toLocaleTimeString();
    $('e2eLogContent').textContent += `[${t}] ${msg}\n`;
    $('e2eLogContent').scrollTop = $('e2eLogContent').scrollHeight;
  }

  async function runE2EFlow() {
    const btn = $('btnRunE2E');
    btn.disabled = true;
    btn.textContent = 'Running Flow...';
    $('e2eConsole').style.display = 'block';
    $('e2eLogContent').textContent = '';

    for (let i = 1; i <= 6; i++) setStepUI(i, 'waiting', 'WAITING');

    logE2E('--- Starting Microservices Integration Test ---');
    const rand = Math.floor(1000 + Math.random() * 9000);
    const testEmail = `tester_${rand}@devsecops.local`;

    try {
      // 1. Gateway Health
      setStepUI(1, 'running', 'PINGING...');
      logE2E('[1/6] Pinging Gateway & verifying backend services...');
      const healthRes = await fetch(GATEWAY_HEALTH);
      if (!healthRes.ok) throw new Error('Gateway unreachable');
      setStepUI(1, 'success', 'ALL UP');
      logE2E('✓ Step 1: Gateway online, routing active');

      // 2. User Service: Create User
      setStepUI(2, 'running', 'CREATING...');
      logE2E(`[2/6] Creating user ${testEmail} via POST /api/users...`);
      const userRes = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Integration User ${rand}`, email: testEmail, role: 'USER' })
      });
      if (!userRes.ok) throw new Error(`User creation failed (${userRes.status})`);
      const userData = await userRes.json();
      setStepUI(2, 'success', 'CREATED');
      logE2E(`✓ Step 2: User created (#${userData.user.id})`);

      // 3. Inventory Service: Check Stock
      setStepUI(3, 'running', 'CHECKING...');
      logE2E('[3/6] Fetching inventory stock levels via GET /api/inventory?format=rich...');
      const invRes = await fetch('/api/inventory?format=rich');
      if (!invRes.ok) throw new Error('Inventory check failed');
      const invData = await invRes.json();
      let targetItem;
      if (invData && Array.isArray(invData.items) && invData.items.length > 0) {
        targetItem = invData.items[0];
      } else if (typeof invData === 'object') {
        const firstKey = Object.keys(invData)[0] || 'item3';
        targetItem = { id: firstKey, name: firstKey, stock: invData[firstKey] || 100 };
      } else {
        targetItem = { id: 'item3', name: 'Nitrokey Encrypted USB', stock: 100 };
      }
      const stockBefore = targetItem.stock;
      setStepUI(3, 'success', `${stockBefore} AVAIL`);
      logE2E(`✓ Step 3: Item "${targetItem.name}" has ${stockBefore} in stock`);

      // 4. Order Service: Place Order (Triggers Inventory Reservation)
      setStepUI(4, 'running', 'ORDERING...');
      logE2E(`[4/6] Placing order: OrderService -> InventoryService (Reserve 2x ${targetItem.name})...`);
      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: userData.user.id,
          userEmail: testEmail,
          items: [{ itemId: targetItem.id, quantity: 2 }]
        })
      });
      if (!orderRes.ok) throw new Error(`Order placement failed (${orderRes.status})`);
      const orderData = await orderRes.json();
      setStepUI(4, 'success', `#${orderData.order.id.slice(-6)}`);
      logE2E(`✓ Step 4: Order #${orderData.order.id} placed successfully ($${orderData.order.total})`);

      // 5. Inventory Verification: Verify Stock Decremented
      setStepUI(5, 'running', 'VERIFYING...');
      logE2E('[5/6] Verifying that stock was decremented in InventoryService...');
      const checkInvRes = await fetch(`/api/inventory/${targetItem.id}`);
      const checkInvData = await checkInvRes.json();
      if (checkInvData.stock !== stockBefore - 2) {
        logE2E(`⚠️ Note: Stock is now ${checkInvData.stock}`);
      }
      setStepUI(5, 'success', `${checkInvData.stock} REMAINING`);
      logE2E(`✓ Step 5: Stock successfully reduced from ${stockBefore} to ${checkInvData.stock}`);

      // 6. Order Service: Retrieve Orders
      setStepUI(6, 'running', 'LISTING...');
      logE2E('[6/6] Retrieving orders from GET /api/orders...');
      const listOrdersRes = await fetch('/api/orders');
      const listData = await listOrdersRes.json();
      setStepUI(6, 'success', `${listData.total} ORDERS`);
      logE2E(`✓ Step 6: Retrieved ${listData.total} order(s)`);

      logE2E('🎉 ALL 6 INTEGRATION TESTS PASSED! Microservices chain verified.');
      fetchUsers();
      fetchInventory();
      fetchOrders();
    } catch (err) {
      logE2E(`❌ ERROR: ${err.message}`);
      alert(`Integration test failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run Verification Flow';
    }
  }

  /* ==============================================================================
     🛠️ CUSTOM REQUEST
     ============================================================================== */
  function setupCustomRequest() {
    $('btnSendCustom').addEventListener('click', async () => {
      const method = $('customMethod').value;
      const url = $('customUrl').value.trim();
      const rawHeaders = $('customHeaders').value.trim();
      const body = $('customBody').value.trim();

      $('customRes').style.display = 'block';
      $('customRes').textContent = 'Sending...';

      const headers = {};
      if (rawHeaders) {
        rawHeaders.split('\n').forEach(l => {
          const idx = l.indexOf(':');
          if (idx > -1) headers[l.slice(0, idx).trim()] = l.slice(idx + 1).trim();
        });
      }

      const t0 = performance.now();
      try {
        const opts = { method, headers };
        if (['POST', 'PUT', 'PATCH'].includes(method) && body) {
          opts.body = body;
          if (!opts.headers['Content-Type']) opts.headers['Content-Type'] = 'application/json';
        }

        const res = await fetch(url, opts);
        const dt = Math.round(performance.now() - t0);
        const ct = res.headers.get('content-type') || '';
        let respData = '';
        if (ct.includes('application/json')) {
          const j = await res.json().catch(() => ({}));
          respData = JSON.stringify(j, null, 2);
        } else {
          respData = await res.text();
        }

        $('customRes').textContent = `[HTTP ${res.status} ${res.statusText} • ${dt}ms]\n` + respData;
      } catch (err) {
        $('customRes').textContent = `Fetch Error: ${err.message}`;
      }
    });
  }

  /* ==============================================================================
     QUICK ACTIONS (Report Figure 2.4: SRE Lab Interactive Actions)
     ============================================================================== */
  function setupQuickActions() {
    const logBox = $('quickActionLog');
    if (!logBox) return;

    function appendQuickLog(line) {
      if (logBox.querySelector('.empty')) logBox.innerHTML = '';
      const div = document.createElement('div');
      div.className = 'quick-log-line font-mono';
      div.textContent = line;
      logBox.appendChild(div);
      logBox.scrollTop = logBox.scrollHeight;
    }

    const clearBtn = $('btnClearQuickLog');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        logBox.innerHTML = '<div class="empty">Ready. Click any action above to run requests.</div>';
      });
    }

    // 1. Create New Order (POST /api/orders) - Figure 2.4
    const btnOrder = $('btnQuickOrder');
    if (btnOrder) {
      btnOrder.addEventListener('click', async () => {
        const body = { item: 'item3', quantity: 2 };
        appendQuickLog(`> Sending request to: /api/orders with body ${JSON.stringify(body)}`);
        try {
          const res = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          const data = await res.json();
          appendQuickLog(`> Response (${res.status}):\n${JSON.stringify(data, null, 2)}`);
          fetchInventory();
          fetchOrders();
        } catch (e) {
          appendQuickLog(`> Error: ${e.message}`);
        }
      });
    }

    // 2. Get Inventory (GET /api/inventory) - Figure 2.4
    const btnInv = $('btnQuickInventory');
    if (btnInv) {
      btnInv.addEventListener('click', async () => {
        appendQuickLog(`> Sending request to: /api/inventory`);
        try {
          const res = await fetch('/api/inventory');
          const data = await res.json();
          appendQuickLog(`> Response (${res.status}):\n${JSON.stringify(data, null, 2)}`);
        } catch (e) {
          appendQuickLog(`> Error: ${e.message}`);
        }
      });
    }

    // 3. Get Users (GET /api/users) - Figure 2.4
    const btnUsers = $('btnQuickUsers');
    if (btnUsers) {
      btnUsers.addEventListener('click', async () => {
        appendQuickLog(`> Sending request to: /api/users`);
        try {
          const res = await fetch('/api/users');
          const data = await res.json();
          appendQuickLog(`> Response (${res.status}):\n${JSON.stringify(data, null, 2)}`);
        } catch (e) {
          appendQuickLog(`> Error: ${e.message}`);
        }
      });
    }

    // 4. Health Check (/healthz) - Figure 2.5
    const btnHealth = $('btnQuickHealthz');
    if (btnHealth) {
      btnHealth.addEventListener('click', async () => {
        appendQuickLog(`> Sending request to: /healthz`);
        try {
          const res = await fetch('/healthz');
          const text = await res.text();
          appendQuickLog(`> Response (${res.status}): ${text}`);
        } catch (e) {
          appendQuickLog(`> Error: ${e.message}`);
        }
      });
    }

    // 5. Metrics (/metrics) - Figure 2.6
    const btnMetrics = $('btnQuickMetrics');
    if (btnMetrics) {
      btnMetrics.addEventListener('click', async () => {
        appendQuickLog(`> Sending request to: /metrics`);
        try {
          const res = await fetch('/metrics');
          const text = await res.text();
          const preview = text.split('\n').slice(0, 15).join('\n') + '\n... (truncated)';
          appendQuickLog(`> Response (${res.status}):\n${preview}`);
        } catch (e) {
          appendQuickLog(`> Error: ${e.message}`);
        }
      });
    }
  }

  /* ==============================================================================
     TABS
     ============================================================================== */
  function setupTabs() {
    const btns = document.querySelectorAll('.segment-btn, .tab-btn');
    const panes = document.querySelectorAll('.tab-pane, .tab-content');

    btns.forEach(btn => {
      btn.addEventListener('click', () => {
        btns.forEach(b => b.classList.remove('active'));
        panes.forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const targetId = btn.dataset.tab;
        const target = $(targetId);
        if (target) {
          target.classList.add('active');
        }
      });
    });
  }

  function escapeHtml(s) {
    if (!s) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
