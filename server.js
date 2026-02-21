/**
 * Polymarket Auto Redeemer - Express server with WebSocket
 */

import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { readFileSync, existsSync, writeFileSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load config (in Docker: must mount config.json at /app/config.json)
let appConfig = null;
const configPath = join(__dirname, 'config.json');
if (existsSync(configPath)) {
  try {
    appConfig = JSON.parse(readFileSync(configPath, 'utf8'));
    console.log('Config loaded from', configPath);
    if (!appConfig?.proxyWallet) console.warn('Config missing proxyWallet');
  } catch (e) {
    console.error('Failed to load config.json:', e.message);
  }
} else {
  console.warn('config.json not found at', configPath, '- mount config file in Docker: -v /path/to/config.json:/app/config.json:ro');
}

const CONFIG = {
  port: process.env.PORT || 3000,
  checkIntervalMinutes: appConfig?.checkIntervalMinutes ?? 5,
  get configPath() {
    return configPath;
  },
  get appConfig() {
    return appConfig;
  },
  setAppConfig(newConfig) {
    appConfig = { ...appConfig, ...newConfig };
  }
};

const app = express();
const server = createServer(app);

// WebSocket
const wss = new WebSocketServer({ server });
const clients = new Set();

function broadcast(data) {
  const msg = JSON.stringify(data);
  clients.forEach((ws) => {
    if (ws.readyState === 1) ws.send(msg);
  });
}

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.on('close', () => clients.delete(ws));
});

// Middleware
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// State
let state = {
  running: false,
  lastCheckAt: null,
  nextCheckAt: null,
  intervalId: null,
  activityLog: []
};

function addLog(action, result, detail = null) {
  const entry = {
    time: new Date().toISOString(),
    action,
    result,
    detail: detail || undefined
  };
  state.activityLog.unshift(entry);
  if (state.activityLog.length > 100) state.activityLog.pop();
  broadcast({ type: 'log', data: entry });
}

// Dynamic import of redeemer (compiled)
let redeemer = null;
async function getRedeemer() {
  if (redeemer) return redeemer;
  try {
    redeemer = await import('./dist/redeemer.js');
    return redeemer;
  } catch (e) {
    console.error('Redeemer module not loaded. Run: npm run build', e.message);
    return null;
  }
}

// API: status
app.get('/api/status', (req, res) => {
  res.json({
    running: state.running,
    lastCheckAt: state.lastCheckAt,
    nextCheckAt: state.nextCheckAt,
    hasConfig: !!appConfig
  });
});

// API: positions (only show positions with value > 0)
app.get('/api/positions', async (req, res) => {
  const mod = await getRedeemer();
  if (!mod || !appConfig?.proxyWallet) {
    return res.status(503).json({ error: 'Redeemer not ready or config missing' });
  }
  try {
    const positions = await mod.getRedeemablePositions(appConfig.proxyWallet);
    const filtered = positions.filter(p => p.totalValue > 0);
    res.json(filtered);
  } catch (e) {
    addLog('fetch_positions', 'error', e.message);
    res.status(500).json({ error: e.message });
  }
});

// API: redeem (manual)
app.post('/api/redeem', async (req, res) => {
  const mod = await getRedeemer();
  if (!mod || !appConfig) {
    return res.status(503).json({ error: 'Redeemer not ready or config missing' });
  }
  try {
    const result = await mod.runRedeem(appConfig);
    addLog('redeem', result.redeemed > 0 ? 'success' : 'no_positions', result);
    res.json(result);
  } catch (e) {
    addLog('redeem', 'error', e.message);
    res.status(500).json({ error: e.message });
  }
});

// API: settings (update interval)
app.post('/api/settings', (req, res) => {
  const { checkIntervalMinutes } = req.body || {};
  if (typeof checkIntervalMinutes !== 'number' || checkIntervalMinutes < 1 || checkIntervalMinutes > 60) {
    return res.status(400).json({ error: 'checkIntervalMinutes must be between 1 and 60' });
  }
  CONFIG.checkIntervalMinutes = checkIntervalMinutes;
  CONFIG.setAppConfig({ checkIntervalMinutes });
  if (appConfig && existsSync(configPath)) {
    try {
      const updated = { ...appConfig, checkIntervalMinutes };
      writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf8');
    } catch (e) {
      console.error('Failed to write config:', e.message);
    }
  }
  addLog('settings', 'updated', { checkIntervalMinutes });
  res.json({ checkIntervalMinutes });
});

// API: config (no secrets)
app.get('/api/config', (req, res) => {
  if (!appConfig) return res.json({});
  res.json({
    proxyWallet: appConfig.proxyWallet ? `${appConfig.proxyWallet.slice(0, 6)}...${appConfig.proxyWallet.slice(-4)}` : null,
    checkIntervalMinutes: CONFIG.checkIntervalMinutes
  });
});

// API: activity log
app.get('/api/activity', (req, res) => {
  res.json(state.activityLog);
});

// Auto-check loop
async function runAutoCheck() {
  console.log('[AUTO] runAutoCheck started');
  if (!appConfig?.proxyWallet) {
    console.log('[AUTO] Skipped: no proxyWallet in config');
    return;
  }
  const mod = await getRedeemer();
  if (!mod) {
    console.log('[AUTO] Skipped: redeemer module not loaded');
    return;
  }
  state.lastCheckAt = new Date().toISOString();
  console.log('[AUTO] Checking positions for', appConfig.proxyWallet);
  broadcast({ type: 'status', data: { lastCheckAt: state.lastCheckAt } });
  try {
    const allPositions = await mod.getRedeemablePositions(appConfig.proxyWallet);
    const positions = allPositions.filter(p => p.totalValue > 0);
    console.log('[AUTO] Found', allPositions.length, 'total positions,', positions.length, 'with value > 0');
    if (positions.length > 0) {
      addLog('auto_check', 'redeeming', { count: positions.length });
      console.log('[AUTO] Running redeem for', positions.length, 'positions');
      const result = await mod.runRedeem(appConfig);
      console.log('[AUTO] Redeem result:', JSON.stringify(result));
      addLog('auto_redeem', result.redeemed > 0 ? 'success' : 'done', result);
      broadcast({ type: 'redeem_result', data: result });
    } else {
      console.log('[AUTO] No redeemable positions with value > 0');
      addLog('auto_check', 'no_positions', null);
    }
  } catch (e) {
    console.error('[AUTO] Error:', e.message);
    addLog('auto_check', 'error', e.message);
  }
  scheduleNext();
}

function scheduleNext() {
  if (!state.running) {
    console.log('[AUTO] scheduleNext skipped: not running');
    return;
  }
  const ms = CONFIG.checkIntervalMinutes * 60 * 1000;
  state.nextCheckAt = new Date(Date.now() + ms).toISOString();
  console.log('[AUTO] Next check scheduled at', state.nextCheckAt, '(in', CONFIG.checkIntervalMinutes, 'min)');
  broadcast({ type: 'status', data: { nextCheckAt: state.nextCheckAt } });
  if (state.intervalId) clearTimeout(state.intervalId);
  state.intervalId = setTimeout(runAutoCheck, ms);
}

// API: start/stop auto-redeem
app.post('/api/auto/start', (req, res) => {
  if (state.running) {
    return res.json({ running: true, message: 'Already running' });
  }
  state.running = true;
  runAutoCheck();
  res.json({ running: true });
});

app.post('/api/auto/stop', (req, res) => {
  state.running = false;
  if (state.intervalId) {
    clearTimeout(state.intervalId);
    state.intervalId = null;
  }
  state.nextCheckAt = null;
  broadcast({ type: 'status', data: { running: false, nextCheckAt: null } });
  res.json({ running: false });
});

server.listen(CONFIG.port, '0.0.0.0', async () => {
  console.log(`Polymarket Auto Redeemer UI: http://0.0.0.0:${CONFIG.port}`);
  console.log('Config:', appConfig?.proxyWallet ? 'OK (proxyWallet set)' : 'MISSING - Durum/Cüzdan görünmez, config.json mount edin');
  
  if (process.env.AUTO_START === 'true' && appConfig?.proxyWallet) {
    console.log('AUTO_START enabled, starting auto-redeem...');
    state.running = true;
    runAutoCheck();
  } else if (process.env.AUTO_START === 'true' && !appConfig?.proxyWallet) {
    console.warn('AUTO_START=true but config.json not loaded. Mount: -v /path/to/config.json:/app/config.json:ro');
  }
});
