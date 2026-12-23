'use strict';
const path = require('path');
const express = require('express');
const { buildSnapshot } = require('./indexer');
const { demoSnapshot } = require('./demo');

const PORT = process.env.PORT || 3000;
const RPC_URL = process.env.SOLANA_RPC_URL || '';
const DEMO = process.env.DEMO === '1' || !RPC_URL;
const REFRESH_MS = Math.max(60, Number(process.env.REFRESH_SECONDS) || 600) * 1000;

let snapshot = null;
let lastError = null;
let running = false;

async function refresh() {
  if (running) return;
  running = true;
  try {
    snapshot = DEMO ? demoSnapshot() : await buildSnapshot({
      rpcUrl: RPC_URL, githubToken: process.env.GITHUB_TOKEN, scanMode: process.env.SHARING_SCAN || 'auto',
    });
    lastError = null;
    console.log(`[indexer] ${snapshot.totals.devs} GitHub vaults, ${snapshot.totals.coins} coins (${snapshot.scanMode})`);
  } catch (err) {
    lastError = err.message; // keep serving the previous snapshot
    console.error('[indexer] refresh failed:', err.message);
  } finally { running = false; }
}

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/api/snapshot', (req, res) => {
  if (!snapshot) return res.status(503).json({ error: lastError || 'First index is still running. Try again in a minute.' });
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ ...snapshot, stale: lastError ? lastError : null });
});

app.get('/api/dev/:login', (req, res) => {
  if (!snapshot) return res.status(503).json({ error: 'Index not ready' });
  const q = String(req.params.login).toLowerCase();
  const dev = snapshot.devs.find((d) => (d.login || '').toLowerCase() === q || d.id === q);
  if (!dev) return res.status(404).json({ error: 'No fee vault found for that GitHub account' });
  res.json({ dev, coins: snapshot.coins.filter((c) => c.devId === dev.id), solUsd: snapshot.solUsd, updatedAt: snapshot.updatedAt, demo: snapshot.demo });
});

app.get('/healthz', (req, res) => res.json({ ok: true, ready: !!snapshot, demo: DEMO, error: lastError }));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '5m' }));

app.listen(PORT, () => {
  console.log(`Gitpay on :${PORT} ${DEMO ? '(demo data: set SOLANA_RPC_URL for live)' : '(live)'}`);
  refresh();
  if (!DEMO) setInterval(refresh, REFRESH_MS).unref();
});
