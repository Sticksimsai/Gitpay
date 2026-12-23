'use strict';
const path = require('path');
const express = require('express');
const { runIndex, lookupLogin, nameCoins } = require('./indexer');
const { listRows, coinsOf } = require('./query');
const { demoSnapshot } = require('./demo');
const { PayoutHistory } = require('./history');
const { createAuth } = require('./auth');

const PORT = process.env.PORT || 3000;
const RPC_URL = process.env.SOLANA_RPC_URL || '';
const DEMO = process.env.DEMO === '1' || !RPC_URL;
const REFRESH_MS = Math.max(60, Number(process.env.REFRESH_SECONDS) || 600) * 1000;

const history = DEMO ? null : new PayoutHistory(RPC_URL);
const PRELOAD = 25; // biggest vaults read in the background, so their pages open complete

const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = process.env;
const GITHUB_AUTH = process.env.GITHUB_TOKEN || (GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET ? `${GITHUB_CLIENT_ID}:${GITHUB_CLIENT_SECRET}` : '');
const auth = createAuth({
  clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET, sessionSecret: process.env.SESSION_SECRET,
  publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL,
});

let snapshot = null;
let lastError = null;
let running = false;

function publish(next) {
  snapshot = next;
  console.log(`[indexer] published ${next.totals.devs} GitHub vaults, ${next.totals.coins} coins (${next.coinsState})`);
}

/** Demo only: splits a made-up vault across its made-up coins. */
function demoPaid(dev) {
  const mine = snapshot.coins.filter((c) => c.devId === dev.id);
  const parts = mine.map((c, i) => 1 / (i + 1)), all = parts.reduce((a, x) => a + x, 0);
  return new Map(mine.map((c, i) => [c.mint, ((dev.unclaimedSol + dev.claimedSol) * parts[i] / all) * 1e9]));
}

async function refresh() {
  if (running) return;
  running = true;
  try {
    if (DEMO) publish({ ...demoSnapshot(), coinsState: 'ready' });
    else await runIndex({ rpcUrl: RPC_URL, githubToken: GITHUB_AUTH, publish });
    lastError = null;
    if (history) [...snapshot.devs].sort((a, b) => b.totalSol - a.totalSol).slice(0, PRELOAD).forEach((d) => history.request(d.id, d.vault, false));
  } catch (err) {
    lastError = 'The last refresh failed'; // keep serving the previous snapshot
    console.error('[indexer] refresh failed:', String(err.message).split(RPC_URL || '\0').join('[rpc]'));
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

auth.mount(app);

app.use('/api', (req, res, next) => {
  if (!snapshot) return res.status(503).json({ error: lastError ? 'The first index failed. It will retry shortly.' : 'First index is still running. Try again in a minute.' });
  next();
});

app.get('/api/summary', (req, res) => {
  const { updatedAt, demo, solUsd, totals, coinsState } = snapshot;
  res.json({ updatedAt, demo, solUsd, totals, coinsState, stale: !!lastError });
});

app.get('/api/list', async (req, res) => {
  const { tab, status, sort, q, min, offset, limit } = req.query;
  const ask = { tab, status, sort, q, min, offset, limit };
  let out = listRows(snapshot, ask);
  if (tab !== 'devs' && !DEMO && out.rows.some((r) => !r.symbol)) {
    await nameCoins(RPC_URL, out.rows.map((r) => r.mint));
    out = listRows(snapshot, ask);
  }
  res.json(out);
});

const lookups = new Map(); // login -> id or null, so repeat searches do not spend GitHub's rate limit
app.get('/api/dev/:key', async (req, res) => {
  const key = String(req.params.key).toLowerCase();
  if (!/^[a-z0-9-]{1,39}$/.test(key)) return res.status(400).json({ error: 'That is not a GitHub username' });
  let dev = snapshot.devs.find((d) => (d.login || '').toLowerCase() === key || d.id === key);
  if (!dev && !snapshot.demo) {
    if (!lookups.has(key)) {
      try {
        const u = await lookupLogin(key, GITHUB_AUTH);
        lookups.set(key, u);
      } catch (err) {
        if (!/ 404/.test(err.message)) return res.status(503).json({ error: 'GitHub is limiting lookups right now. Try again later.' });
        lookups.set(key, null);
      }
      if (lookups.size > 5000) lookups.delete(lookups.keys().next().value);
    }
    const u = lookups.get(key);
    const hit = u && snapshot.devs.find((d) => d.id === u.id);
    if (hit) dev = { ...hit, login: u.login };
  }
  if (!dev) return res.status(404).json({ error: 'No Pump.fun fee vault found for that GitHub account' });
  const job = history && history.request(dev.id, dev.vault, true);
  const paid = job ? job.paid : demoPaid(dev);
  let coins = coinsOf(snapshot, dev.id, 100, paid);
  if (!DEMO && coins.some((c) => !c.symbol)) {
    await nameCoins(RPC_URL, coins.map((c) => c.mint));
    coins = coinsOf(snapshot, dev.id, 100, paid);
  }
  const payouts = job ? history.view(job) : { state: 'done', read: 1, found: 1, capped: false, otherSol: 0 };
  // What reached the vault, less what was traced: shown, never hidden.
  payouts.untracedSol = job ? Math.max(0, dev.unclaimedSol + dev.claimedSol - payouts.paidSol - payouts.otherSol) : 0;
  const top = Math.min(100, Math.max(1, Number.parseInt(req.query.top, 10) || 100));
  res.json({ dev, coins: coins.slice(0, top), payouts });
});

// ---- Signed-in devs ----
const myVaults = (user) => snapshot.devs.filter((d) => d.id === user.id || user.orgs.includes(d.id)).sort((a, b) => (b.id === user.id) - (a.id === user.id) || b.totalSol - a.totalSol);

app.get('/api/me', (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const user = auth.user(req);
  res.json({ enabled: auth.enabled, user: user && { id: user.id, login: user.login }, vaults: user ? myVaults(user) : [] });
});

function ownVault(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const user = auth.user(req);
  if (!user) { res.status(401).json({ error: 'Sign in with GitHub first' }); return null; }
  const dev = myVaults(user).find((d) => d.id === req.params.id);
  if (!dev) { res.status(403).json({ error: 'That vault is not yours' }); return null; }
  return dev;
}

// Polled while a dev claims on Pump. `since` is the claimed total the page started from.
app.get('/api/me/vault/:id', async (req, res) => {
  const dev = ownVault(req, res);
  if (!dev) return;
  try {
    const live = history ? await history.live(dev.vault) : { readySol: dev.unclaimedSol, claimedSol: dev.claimedSol, lastClaimed: dev.lastClaimed };
    if (!live) return res.status(502).json({ error: 'Could not read the vault' });
    const since = Number(req.query.since);
    const claim = history && Number.isFinite(since) && live.claimedSol > since + 1e-9 ? await history.latestClaim(dev.vault) : null;
    if (claim) {
      const job = history.jobs.get(dev.id);
      if (job) job.at = 0; // re-read now, so the receipts file includes this claim
      history.request(dev.id, dev.vault, true);
    }
    res.json({ ...live, claim });
  } catch { res.status(502).json({ error: 'Could not read the vault' }); }
});

app.get('/api/me/receipts/:id.csv', (req, res) => {
  const dev = ownVault(req, res);
  if (!dev) return;
  const job = history && history.request(dev.id, dev.vault, true);
  if (job && job.state !== 'done' && job.state !== 'updating') return res.status(503).json({ error: 'Still reading your claims. Try again in a few minutes.' });
  const rows = (job ? job.claims : []).slice().sort((a, b) => a.at - b.at)
    .map((c) => [new Date(c.at * 1000).toISOString(), c.sol.toFixed(9), c.recipient, c.tx].join(','));
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="gitpay-claims-${dev.id}.csv"`);
  res.send(['date_utc,sol,received_by_wallet,transaction', ...rows].join('\n') + '\n');
});

app.get('/healthz', (req, res) => res.json({ ok: true, ready: !!snapshot, demo: DEMO, coins: snapshot ? snapshot.coinsState : null, error: lastError }));
app.use(express.static(path.join(__dirname, '..', 'public'), { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

app.listen(PORT, () => {
  console.log(`Gitpay on :${PORT} ${DEMO ? '(demo data: set SOLANA_RPC_URL for live)' : '(live)'}`);
  refresh();
  if (!DEMO) setInterval(refresh, REFRESH_MS).unref();
});
