'use strict';
// Builds one snapshot of every GitHub-routed fee vault and the coins that pay into it.
// Read-only: no keys, no signing.
const fs = require('fs');
const path = require('path');
const bs58 = require('bs58');
const { Connection, PublicKey } = require('@solana/web3.js');
const L = require('./layout');

const LAMPORTS = 1e9;
const CACHE_FILE = path.join(__dirname, '..', 'data', 'github-cache.json');

function chunk(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
function loadCache() { try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { return {}; } }
function saveCache(c) { try { fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true }); fs.writeFileSync(CACHE_FILE, JSON.stringify(c)); } catch { /* cache is optional */ } }

async function fetchJson(url, opts = {}, timeoutMs = 15000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One RPC call at a time, spaced out, backing off when the endpoint throttles. */
async function rpc(fn, gapMs) {
  for (let attempt = 0; ; attempt++) {
    try {
      const out = await fn();
      if (gapMs) await sleep(gapMs);
      return out;
    } catch (err) {
      if (attempt >= 5) throw err;
      await sleep(Math.min(20000, 1000 * 2 ** attempt));
    }
  }
}

/** Every SocialFeePda on the fee program, verified and narrowed to GitHub. */
async function loadGithubVaults(conn, gap) {
  const accounts = await rpc(() => conn.getProgramAccounts(L.PFEE_PROGRAM, {
    filters: [{ memcmp: { offset: 0, bytes: bs58.encode(L.DISC.socialFeePda) } }],
  }), gap);
  const rentByLen = new Map();
  const vaults = [];
  for (const { pubkey, account } of accounts) {
    const d = L.decodeSocialFeePda(pubkey, account.data);
    if (!d || d.platform !== L.PLATFORM_GITHUB) continue;
    const len = account.data.length;
    if (!rentByLen.has(len)) rentByLen.set(len, await rpc(() => conn.getMinimumBalanceForRentExemption(len), gap));
    vaults.push({
      id: d.userId,
      vault: pubkey.toBase58(),
      unclaimedLamports: Math.max(0, account.lamports - rentByLen.get(len)),
      claimedLamports: Number(d.totalClaimed),
      stableClaimed: Number(d.totalStableClaimed) / 1e6,
      lastClaimed: Number(d.lastClaimed) || null,
    });
  }
  return vaults;
}

/** USDC waiting in each vault's token account (coins paired with USDC pay out in it). */
async function loadStableBalances(conn, vaults, gap) {
  const out = new Map();
  for (const group of chunk(vaults, 100)) {
    const atas = group.map((v) => L.ataAddress(v.vault, L.USDC_MINT));
    const infos = await rpc(() => conn.getMultipleAccountsInfo(atas), gap);
    infos.forEach((info, i) => {
      if (info && info.data.length >= 72) out.set(group[i].vault, Number(info.data.readBigUInt64LE(64)) / 1e6);
    });
  }
  return out;
}

/**
 * Coins whose fee-sharing config lists one of the vaults as a shareholder.
 * Read in 256 slices by the first byte of the mint, so no single response has
 * to hold every config on the program. Keeps one small row per coin and GitHub vault:
 * there are well over 100,000 of them.
 */
async function loadSharingConfigs(conn, vaults, gap) {
  const idByVault = new Map(vaults.map((v) => [v.vault, v.id]));
  const found = [];
  let failed = 0;
  for (let byte = 0; byte < 256; byte++) {
    let accounts;
    try {
      accounts = await rpc(() => conn.getProgramAccounts(L.PFEE_PROGRAM, {
        filters: [
          { memcmp: { offset: 0, bytes: bs58.encode(L.DISC.sharingConfig) } },
          { memcmp: { offset: 11, bytes: bs58.encode(Buffer.from([byte])) } },
        ],
        dataSlice: { offset: 0, length: L.SHARING_CONFIG_SLICE },
      }), gap);
    } catch (err) {
      failed++;
      if (failed >= 4 && found.length === 0) throw err;
      continue;
    }
    for (const { pubkey, account } of accounts) {
      const cfg = L.decodeSharingConfig(account.data);
      if (!cfg) continue;
      for (const sh of cfg.shareholders) {
        const devId = idByVault.get(sh.address);
        if (devId) found.push({ mint: cfg.mint, devId, shareBps: sh.shareBps, locked: cfg.adminRevoked, sc: pubkey.toBase58(), pendingSol: null });
      }
    }
    if (byte % 32 === 31) console.log(`[indexer] coin scan ${byte + 1}/256, ${found.length} coin links`);
  }
  return { coins: found, failed };
}

/** Fees collected for a coin but not yet distributed, times the dev's share. Fills pendingSol in place. */
async function loadPending(conn, coins, gap) {
  const rent0 = await rpc(() => conn.getMinimumBalanceForRentExemption(0), gap);
  for (const group of chunk(coins, 100)) {
    const infos = await rpc(() => conn.getMultipleAccountsInfo(group.map((c) => L.creatorVaultAddress(c.sc))), gap);
    infos.forEach((info, i) => {
      group[i].pendingSol = info ? (Math.max(0, info.lamports - rent0) / LAMPORTS) * (group[i].shareBps / 10000) : 0;
    });
    await sleep(5); // let requests through between address derivations
  }
}

/** GitHub numeric id -> login. Cached on disk; capped per run to stay inside GitHub's rate limit. */
async function resolveLogins(ids, token) {
  const cache = loadCache();
  const headers = { 'User-Agent': 'gitpay-indexer', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let budget = token ? 2000 : 40;
  for (const id of ids) {
    if (cache[id] || budget <= 0 || !/^\d+$/.test(id)) continue;
    budget--;
    try {
      const u = await fetchJson(`https://api.github.com/user/${id}`, { headers });
      cache[id] = { login: u.login, name: u.name || null, type: u.type || 'User' };
    } catch (err) {
      if (/ 403| 429/.test(err.message)) break;
      if (/ 404/.test(err.message)) cache[id] = { login: null, gone: true };
    }
  }
  saveCache(cache);
  return cache;
}

const metaCache = new Map(); // mint -> { symbol, name, image }; names do not change

/** Name, ticker and image through the DAS API, or name and ticker from the chain without it. */
async function loadTokenMeta(conn, rpcUrl, mints, gap) {
  const missing = mints.filter((m) => !metaCache.has(m));
  let das = true;
  for (const group of chunk(missing, 100)) {
    if (das) {
      try {
        const body = { jsonrpc: '2.0', id: 1, method: 'getAssetBatch', params: { ids: group } };
        const res = await fetchJson(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 30000);
        if (!Array.isArray(res.result)) throw new Error('no DAS');
        for (const a of res.result) {
          if (!a || !a.id) continue;
          const m = (a.content && a.content.metadata) || {};
          const image = a.content && a.content.links && a.content.links.image;
          metaCache.set(a.id, {
            symbol: L.cleanText(m.symbol, 16), name: L.cleanText(m.name, 48),
            image: typeof image === 'string' && /^https:\/\//.test(image) ? image : null,
          });
        }
        continue;
      } catch { das = false; }
    }
    try {
      const infos = await rpc(() => conn.getMultipleAccountsInfo(group.map((m) => new PublicKey(m))), gap);
      const legacy = [];
      infos.forEach((info, i) => {
        const m = info && L.decodeToken2022Metadata(info.data);
        if (m) metaCache.set(group[i], { ...m, image: null }); else legacy.push(group[i]);
      });
      if (!legacy.length) continue;
      const metas = await rpc(() => conn.getMultipleAccountsInfo(legacy.map((m) => L.metaplexAddress(m))), gap);
      metas.forEach((info, i) => {
        const m = info && L.decodeMetaplexMetadata(info.data);
        if (m) metaCache.set(legacy[i], { ...m, image: null });
      });
    } catch (err) { console.warn('[indexer] coin names stopped early:', err.message); break; }
  }
  return metaCache;
}

async function loadSolUsd() {
  try {
    const j = await fetchJson('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {}, 8000);
    return j.solana.usd || null;
  } catch { /* try the next source */ }
  try {
    const j = await fetchJson('https://api.coinbase.com/v2/prices/SOL-USD/spot', {}, 8000);
    return Number(j.data.amount) || null;
  } catch { return null; }
}

function devStatus(d) {
  const waiting = d.unclaimedSol >= 0.001 || d.stableUnclaimed >= 0.01;
  const claimed = d.claimedSol > 0 || d.stableClaimed > 0;
  if (waiting && !claimed) return 'unclaimed';
  if (waiting && claimed) return 'partial';
  if (claimed) return 'claimed';
  return 'empty';
}

/** Shapes raw rows into the snapshot the API serves. Shared with demo mode. */
function assemble({ vaults, stable, coins, logins, meta, solUsd, demo }) {
  const counts = new Map();
  for (const c of coins) counts.set(c.devId, (counts.get(c.devId) || 0) + 1);
  const devs = vaults.map((v) => {
    const who = logins[v.id] || {};
    const d = {
      id: v.id, login: who.login || null, name: who.name || null, org: who.type === 'Organization',
      avatar: /^\d+$/.test(v.id) ? `https://avatars.githubusercontent.com/u/${v.id}?s=96` : null,
      vault: v.vault,
      unclaimedSol: v.unclaimedLamports / LAMPORTS, claimedSol: v.claimedLamports / LAMPORTS,
      stableUnclaimed: stable.get(v.vault) || 0, stableClaimed: v.stableClaimed,
      lastClaimed: v.lastClaimed, coinCount: counts.get(v.id) || 0,
    };
    d.status = devStatus(d);
    return d;
  });
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  return {
    updatedAt: new Date().toISOString(), demo: !!demo, solUsd,
    totals: {
      devs: devs.length, coins: new Set(coins.map((c) => c.mint)).size,
      unclaimedSol: sum(devs, (d) => d.unclaimedSol), claimedSol: sum(devs, (d) => d.claimedSol),
      pendingSol: sum(coins, (c) => c.pendingSol || 0),
      pendingChecked: coins.filter((c) => c.pendingSol !== null).length,
      devsUnclaimed: devs.filter((d) => d.status === 'unclaimed').length,
      devsClaimed: devs.filter((d) => d.status === 'claimed' || d.status === 'partial').length,
    },
    devs, coins, meta,
  };
}

/** Coins of the biggest vaults, alternating by waiting and by claimed, up to n. */
function topCoins(coins, vaults, n) {
  const w = new Map(vaults.map((v) => [v.id, v.unclaimedLamports])), c = new Map(vaults.map((v) => [v.id, v.claimedLamports]));
  const byW = [...coins].sort((a, b) => w.get(b.devId) - w.get(a.devId)), byC = [...coins].sort((a, b) => c.get(b.devId) - c.get(a.devId));
  const out = new Set();
  for (let i = 0; i < coins.length && out.size < n; i++) { out.add(byW[i]); if (out.size < n) out.add(byC[i]); }
  return [...out];
}

const COIN_SCAN_MS = 60 * 60 * 1000; // coin links rarely change; balances refresh every run
const MAX_NAMED = 5000;
const MAX_PENDING = 10000;
let coinState = { coins: [], at: 0, failed: 0 };

/** Runs one refresh, calling publish() as soon as each stage has something to show. */
async function runIndex({ rpcUrl, githubToken, publish }) {
  const conn = new Connection(rpcUrl, { commitment: 'confirmed', disableRetryOnRateLimit: true });
  const gap = /api\.mainnet-beta\.solana\.com/.test(rpcUrl) ? 300 : 20;
  const vaults = await loadGithubVaults(conn, gap);
  console.log(`[indexer] ${vaults.length} GitHub vaults read`);
  // Most waiting first, so capped username lookups cover the rows people see.
  vaults.sort((a, b) => (b.unclaimedLamports - a.unclaimedLamports) || (b.claimedLamports - a.claimedLamports));
  const [logins, solUsd] = await Promise.all([resolveLogins(lookupOrder(vaults), githubToken), loadSolUsd()]);
  const base = { vaults, stable: new Map(), coins: coinState.coins, logins, meta: metaCache, solUsd };
  const first = coinState.at === 0;
  if (first) publish({ ...assemble(base), coinsState: 'loading' });

  base.stable = await loadStableBalances(conn, vaults, gap);
  let coinsState = 'ready';
  if (Date.now() - coinState.at > COIN_SCAN_MS) {
    try {
      const r = await loadSharingConfigs(conn, vaults, gap);
      coinState = { coins: r.coins, at: Date.now(), failed: r.failed };
    } catch (err) {
      console.error('[indexer] coin scan failed:', err.message);
      if (first) coinsState = 'failed';
    }
  }
  if (coinsState === 'ready' && coinState.failed) coinsState = 'partial';
  base.coins = coinState.coins;
  if (first && base.coins.length) publish({ ...assemble(base), coinsState });
  await loadTokenMeta(conn, rpcUrl, topCoins(base.coins, vaults, MAX_NAMED).map((c) => c.mint), gap);
  await loadPending(conn, topCoins(base.coins, vaults, MAX_PENDING), gap);
  publish({ ...assemble(base), coinsState });
}

let naming = null;
/** Names for coins about to be shown that the index has not reached. One request at a time, never blocks for long. */
async function nameCoins(rpcUrl, mints) {
  const missing = [...new Set(mints)].filter((m) => !metaCache.has(m)).slice(0, 100);
  if (!rpcUrl || !missing.length) return;
  if (!naming) naming = loadTokenMeta(new Connection(rpcUrl, 'confirmed'), rpcUrl, missing, 0).catch(() => {}).finally(() => { naming = null; });
  await Promise.race([naming, sleep(2500)]);
}

/** Alternates the biggest waiting and biggest claimed accounts, so both sorts get names early. */
function lookupOrder(vaults) {
  const byClaimed = [...vaults].sort((a, b) => b.claimedLamports - a.claimedLamports);
  const ids = new Set();
  vaults.forEach((v, i) => { ids.add(v.id); ids.add(byClaimed[i].id); });
  return [...ids];
}

/** GitHub login -> numeric id, for accounts the index has not named yet. */
async function lookupLogin(login, token) {
  const headers = { 'User-Agent': 'gitpay-indexer', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const u = await fetchJson(`https://api.github.com/users/${encodeURIComponent(login)}`, { headers }, 8000);
  return { id: String(u.id), login: u.login };
}

module.exports = { runIndex, assemble, lookupLogin, nameCoins };
