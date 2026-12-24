'use strict';
const path = require('path');
const express = require('express');
const { enrichDev, runIndex, lookupLogin, nameCoins } = require('./indexer');
const { listRows, coinsOf } = require('./query');
const { Market } = require('./market');
const { Community } = require('./community');
const { Sponsors } = require('./sponsors');
const { demoSnapshot } = require('./demo');
const { PayoutHistory, monthly } = require('./history');
const { createAuth } = require('./auth');

const PORT = process.env.PORT || 3000;
const RPC_URL = process.env.SOLANA_RPC_URL || '';
const DEMO = process.env.DEMO === '1' || !RPC_URL;
const REFRESH_MS = Math.max(60, Number(process.env.REFRESH_SECONDS) || 600) * 1000;

const history = DEMO ? null : new PayoutHistory(RPC_URL);
const getAccounts = async (keys) => {
  const r = await history.call('getMultipleAccounts', [keys.map((k) => k.toBase58()), { encoding: 'base64', commitment: 'confirmed' }]);
  return r.value.map((a) => (a ? Buffer.from(a.data[0], 'base64') : null));
};
const market = new Market(getAccounts);
const community = new Community(getAccounts);
const FEATURED = 6;
const PRELOAD = 25; // biggest vaults read in the background, so their pages open complete

const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = process.env;
const GITHUB_AUTH = process.env.GITHUB_TOKEN || (GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET ? `${GITHUB_CLIENT_ID}:${GITHUB_CLIENT_SECRET}` : '');
const sponsors = new Sponsors({ token: GITHUB_AUTH });
const auth = createAuth({
  clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET, sessionSecret: process.env.SESSION_SECRET,
  publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL,
});

let snapshot = null;
let lastError = null;
let running = false;

const topDevs = (n) => [...snapshot.devs].sort((a, b) => b.totalSol - a.totalSol).slice(0, n);
const paidTo = (dev) => { const job = history ? history.jobs.get(dev.id) : null; return job ? job.paid : history ? new Map() : demoPaid(dev); };

/** Adds dollar market caps to coin rows. */
async function withCaps(rows) {
  if (DEMO) return rows.map((c, i) => ({ ...c, capUsd: 1e6 / (i + 1.5) }));
  await market.ensure(rows.map((c) => c.mint), snapshot.solUsd);
  return rows.map((c) => ({ ...c, capUsd: market.get(c.mint) }));
}

function publish(next) {
  if (DEMO) next.devs.forEach((d, i) => { d.sponsors = i % 3 === 0; });
  else sponsors.apply(next.devs);
  snapshot = next;
  if (!DEMO) sponsors.request([...next.devs].filter((d) => d.totalSol >= 1 && d.login).sort((a, b) => b.totalSol - a.totalSol).slice(0, 600));
  if (history) topDevs(FEATURED).forEach((d) => history.request(d.id, d.vault, false)); // the cards need these first
  console.log(`[indexer] published ${next.totals.devs} GitHub vaults, ${next.totals.coins} coins (${next.coinsState})`);
}

/** Demo only: splits a made-up vault across its made-up coins. */
function demoPaid(dev) {
  const mine = snapshot.coins.filter((c) => c.devId === dev.id);
  const parts = mine.map((c, i) => 1 / (i + 1)), all = parts.reduce((a, x) => a + x, 0);
  return new Map(mine.map((c, i) => [c.mint, ((dev.unclaimedSol + dev.claimedSol) * parts[i] / all) * 1e9]));
}

/** Demo only: made-up payout dates, so the support section has something to draw. */
function demoPayouts(dev, paid) {
  const now = new Date(), total = [...paid.values()].reduce((a, v) => a + v, 0), shape = [2, 9, 6, 3, 4, 1, 2, 1], sum = 28;
  const months = new Map(total ? shape.map((v, i) => [new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 7 + i, 1)).toISOString().slice(0, 7), total * v / sum]) : []);
  return { state: 'done', read: 1, found: 1, capped: false, otherSol: 0, paidSol: total / 1e9, coinsPaid: paid.size, payments: paid.size * 14, lastPaid: Math.floor(Date.now() / 1000) - 86400 * 3, months: monthly(months) };
}
const paidStats = (job, mint) => (job ? job.stats.get(mint) || null : { n: 14, first: 1780000000, last: Math.floor(Date.now() / 1000) - 86400 * 3 });

async function refresh() {
  if (running) return;
  running = true;
  try {
    if (DEMO) publish({ ...demoSnapshot(), coinsState: 'ready' });
    else await runIndex({ rpcUrl: RPC_URL, githubToken: GITHUB_AUTH, publish });
    lastError = null;
    if (history) topDevs(PRELOAD).forEach((d) => history.request(d.id, d.vault, false));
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
  const named = snapshot.devs.filter((d) => typeof d.sponsors === 'boolean' && d.totalSol >= 1);
  res.json({ updatedAt, demo, solUsd, totals: { ...totals, sponsorsChecked: named.length, sponsorsYes: named.filter((d) => d.sponsors).length }, coinsState, stale: !!lastError });
});

app.get('/api/list', async (req, res) => {
  const { tab, status, sort, q, min, offset, limit } = req.query;
  const ask = { tab, status, sort, q, min, offset, limit };
  let out = listRows(snapshot, ask);
  if (tab !== 'devs' && !DEMO && out.rows.some((r) => !r.symbol)) {
    await nameCoins(RPC_URL, out.rows.map((r) => r.mint));
    out = listRows(snapshot, ask);
  }
  if (tab === 'devs') out.rows = out.rows.map((d) => ({ ...d, topCoins: coinsOf(snapshot, d.id, 3, paidTo(d)).map((c) => c.mint) }));
  else out.rows = await withCaps(out.rows);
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
  if (!dev) return res.status(404).json({ error: 'No fees found for @' + key });
  if (!DEMO) { await enrichDev(dev, GITHUB_AUTH); dev.sponsors = sponsors.of(dev.id); sponsors.request([dev], true); }
  const job = history && history.request(dev.id, dev.vault, true);
  const paid = job ? job.paid : demoPaid(dev);
  let coins = coinsOf(snapshot, dev.id, 100, paid);
  if (!DEMO && coins.some((c) => !c.symbol)) {
    await nameCoins(RPC_URL, coins.map((c) => c.mint));
    coins = coinsOf(snapshot, dev.id, 100, paid);
  }
  const payouts = job ? history.view(job) : demoPayouts(dev, paid);
  // What reached the vault, less what was traced: shown, never hidden.
  payouts.untracedSol = job ? Math.max(0, dev.unclaimedSol + dev.claimedSol - payouts.paidSol - payouts.otherSol) : 0;
  const top = Math.min(100, Math.max(1, Number.parseInt(req.query.top, 10) || 100));
  const shown = coins.slice(0, top).map((c) => ({ ...c, paidStats: paidStats(job, c.mint) }));
  res.json({ dev, coins: [...await withCaps(shown.slice(0, 10)), ...shown.slice(10).map((c) => ({ ...c, capUsd: DEMO ? 1000 : market.get(c.mint) }))], payouts });
});

// Market caps for coins revealed by "View more".
app.get('/api/caps', async (req, res) => {
  const mints = String(req.query.mints || '').split(',').filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)).slice(0, 25);
  const rows = await withCaps(mints.map((mint) => ({ mint }))).catch(() => []);
  res.json(Object.fromEntries(rows.map((r) => [r.mint, r.capUsd])));
});

// What each coin's creator says about it. Loaded after the page, because these files can be slow.
app.get('/api/community', async (req, res) => {
  const mints = String(req.query.mints || '').split(',').filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)).slice(0, 6);
  if (DEMO) return res.json(Object.fromEntries(mints.map((m) => [m, { about: 'A made-up community that likes this made-up dev. This text shows where a coin\u2019s own description goes.', x: 'https://x.com/example', telegram: null, website: 'https://example.com/' }])));
  const known = mints.filter((m) => snapshot.meta.has(m)); // only coins this site lists
  res.set('Cache-Control', 'no-store');
  res.json(await community.get(known).catch(() => ({})));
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

// The cards at the top of the site: who the money is for, and which coin most of it came from.
app.get('/api/featured', async (req, res) => {
  const devs = topDevs(FEATURED);
  const pick = (d) => coinsOf(snapshot, d.id, 3, paidTo(d));
  let picks = devs.map(pick);
  if (!DEMO) { await nameCoins(RPC_URL, picks.flat().map((c) => c.mint)); picks = devs.map(pick); }
  const caps = new Map((await withCaps(picks.flat())).map((c) => [c.mint, c.capUsd]));
  res.json(devs.map((dev, i) => {
    const job = history && history.jobs.get(dev.id);
    const counted = !history || (job && (job.state === 'done' || job.state === 'updating'));
    const all = dev.totalSol + dev.claimedSol;
    return { dev, counted, coins: picks[i].map((c) => ({ ...c, capUsd: caps.get(c.mint) ?? null, part: counted && all > 0 ? Math.min(1, c.earnedSol / all) : null })) };
  }));
});

app.get('/healthz', (req, res) => res.json({ ok: true, ready: !!snapshot, demo: DEMO, coins: snapshot ? snapshot.coinsState : null, error: lastError }));
app.use(express.static(path.join(__dirname, '..', 'public'), { setHeaders: (res, file) => res.set('Cache-Control', /\.(mp4|jpg)$/.test(file) ? 'public, max-age=86400' : 'no-cache') }));

app.listen(PORT, () => {
  console.log(`Gitpay on :${PORT} ${DEMO ? '(demo data: set SOLANA_RPC_URL for live)' : '(live)'}`);
  refresh();
  if (!DEMO) setInterval(refresh, REFRESH_MS).unref();
});
