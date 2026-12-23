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

/** Every SocialFeePda on the fee program, verified and narrowed to GitHub. */
async function loadGithubVaults(conn) {
  const accounts = await conn.getProgramAccounts(L.PFEE_PROGRAM, {
    filters: [{ memcmp: { offset: 0, bytes: bs58.encode(L.DISC.socialFeePda) } }],
  });
  const rentByLen = new Map();
  const vaults = [];
  for (const { pubkey, account } of accounts) {
    const d = L.decodeSocialFeePda(pubkey, account.data);
    if (!d || d.platform !== L.PLATFORM_GITHUB) continue;
    const len = account.data.length;
    if (!rentByLen.has(len)) rentByLen.set(len, await conn.getMinimumBalanceForRentExemption(len));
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
async function loadStableBalances(conn, vaults) {
  const out = new Map();
  for (const group of chunk(vaults, 100)) {
    const atas = group.map((v) => L.ataAddress(v.vault, L.USDC_MINT));
    const infos = await conn.getMultipleAccountsInfo(atas);
    infos.forEach((info, i) => {
      if (info && info.data.length >= 72) out.set(group[i].vault, Number(info.data.readBigUInt64LE(64)) / 1e6);
    });
  }
  return out;
}

/**
 * Coins whose fee-sharing config lists one of the vaults as a shareholder.
 * "full" reads every config once (needs a paid RPC); "perVault" asks only for
 * configs naming each vault, which is slower per dev but works on small plans.
 */
async function loadSharingConfigs(conn, vaultSet, mode) {
  const disc = { memcmp: { offset: 0, bytes: bs58.encode(L.DISC.sharingConfig) } };
  const dataSlice = { offset: 0, length: L.SHARING_CONFIG_SLICE };
  const found = new Map();
  const take = (accounts) => {
    for (const { pubkey, account } of accounts) {
      const cfg = L.decodeSharingConfig(account.data);
      if (!cfg) continue;
      const routed = cfg.shareholders.filter((s) => vaultSet.has(s.address));
      if (routed.length) found.set(pubkey.toBase58(), { ...cfg, sharingConfig: pubkey.toBase58(), routed });
    }
  };
  if (mode !== 'perVault') {
    try {
      take(await conn.getProgramAccounts(L.PFEE_PROGRAM, { filters: [disc], dataSlice }));
      return { configs: [...found.values()], mode: 'full' };
    } catch (err) {
      if (mode === 'full') throw err;
      console.warn('[indexer] full config scan refused, falling back to per-vault queries:', err.message);
    }
  }
  for (const vault of vaultSet) {
    for (let slot = 0; slot < 10; slot++) {
      take(await conn.getProgramAccounts(L.PFEE_PROGRAM, {
        filters: [disc, { memcmp: { offset: 80 + slot * 34, bytes: vault } }], dataSlice,
      }));
    }
  }
  return { configs: [...found.values()], mode: 'perVault' };
}

/** Fees collected for a coin but not yet distributed to its shareholders. */
async function loadPending(conn, configs) {
  const rent0 = await conn.getMinimumBalanceForRentExemption(0);
  const out = new Map();
  for (const group of chunk(configs, 100)) {
    const infos = await conn.getMultipleAccountsInfo(group.map((c) => L.creatorVaultAddress(c.sharingConfig)));
    infos.forEach((info, i) => out.set(group[i].sharingConfig, info ? Math.max(0, info.lamports - rent0) : 0));
  }
  return out;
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

/** Token name, ticker and image through the DAS API, where the RPC offers it. */
async function loadTokenMeta(rpcUrl, mints) {
  const out = new Map();
  for (const group of chunk(mints, 500)) {
    try {
      const body = { jsonrpc: '2.0', id: 1, method: 'getAssetBatch', params: { ids: group } };
      const res = await fetchJson(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 30000);
      for (const a of res.result || []) {
        if (!a || !a.id) continue;
        const m = (a.content && a.content.metadata) || {};
        const image = a.content && a.content.links && a.content.links.image;
        out.set(a.id, {
          symbol: String(m.symbol || '').slice(0, 16) || null,
          name: String(m.name || '').slice(0, 48) || null,
          image: typeof image === 'string' && /^https:\/\//.test(image) ? image : null,
        });
      }
    } catch { return out; } // RPC without DAS: coins show by address only
  }
  return out;
}

async function loadSolUsd() {
  try {
    const j = await fetchJson('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {}, 8000);
    return j.solana.usd || null;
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
function assemble({ vaults, stable, configs, pending, logins, meta, solUsd, scanMode, demo }) {
  const devs = vaults.map((v) => {
    const who = logins[v.id] || {};
    const d = {
      id: v.id, login: who.login || null, name: who.name || null, org: who.type === 'Organization',
      avatar: /^\d+$/.test(v.id) ? `https://avatars.githubusercontent.com/u/${v.id}?s=96` : null,
      vault: v.vault,
      unclaimedSol: v.unclaimedLamports / LAMPORTS, claimedSol: v.claimedLamports / LAMPORTS,
      stableUnclaimed: stable.get(v.vault) || 0, stableClaimed: v.stableClaimed,
      lastClaimed: v.lastClaimed, coins: [],
    };
    d.status = devStatus(d);
    return d;
  });
  const byVault = new Map(devs.map((d) => [d.vault, d]));
  const coins = [];
  for (const c of configs) {
    for (const r of c.routed) {
      const dev = byVault.get(r.address);
      if (!dev) continue;
      const m = meta.get(c.mint) || {};
      dev.coins.push(c.mint);
      coins.push({
        mint: c.mint, symbol: m.symbol || null, name: m.name || null, image: m.image || null,
        devId: dev.id, shareBps: r.shareBps, locked: c.adminRevoked, active: c.active,
        pendingSol: ((pending.get(c.sharingConfig) || 0) / LAMPORTS) * (r.shareBps / 10000),
      });
    }
  }
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  return {
    updatedAt: new Date().toISOString(), demo: !!demo, scanMode, solUsd,
    totals: {
      devs: devs.length, coins: coins.length,
      unclaimedSol: sum(devs, (d) => d.unclaimedSol), claimedSol: sum(devs, (d) => d.claimedSol),
      pendingSol: sum(coins, (c) => c.pendingSol),
      stableUnclaimed: sum(devs, (d) => d.stableUnclaimed), stableClaimed: sum(devs, (d) => d.stableClaimed),
      devsUnclaimed: devs.filter((d) => d.status === 'unclaimed').length,
      devsClaimed: devs.filter((d) => d.status === 'claimed' || d.status === 'partial').length,
    },
    devs, coins,
  };
}

async function buildSnapshot({ rpcUrl, githubToken, scanMode }) {
  const conn = new Connection(rpcUrl, 'confirmed');
  const vaults = await loadGithubVaults(conn);
  const stable = await loadStableBalances(conn, vaults);
  console.log(`[indexer] ${vaults.length} GitHub vaults read`);
  // Biggest vaults first, so capped lookups cover the rows people see.
  vaults.sort((a, b) => (b.unclaimedLamports + b.claimedLamports) - (a.unclaimedLamports + a.claimedLamports));
  let configs = [], mode = 'failed', pending = new Map(), coinsError = null;
  try {
    ({ configs, mode } = await loadSharingConfigs(conn, new Set(vaults.map((v) => v.vault)), scanMode));
    pending = await loadPending(conn, configs);
  } catch (err) {
    // Dev totals are still correct without the coin links, so serve them and say so.
    configs = []; coinsError = 'The coin scan failed on this RPC';
    console.error('[indexer] coin scan failed:', err.message);
  }
  const [logins, meta, solUsd] = await Promise.all([
    resolveLogins(vaults.map((v) => v.id), githubToken),
    loadTokenMeta(rpcUrl, [...new Set(configs.map((c) => c.mint))]),
    loadSolUsd(),
  ]);
  return { ...assemble({ vaults, stable, configs, pending, logins, meta, solUsd, scanMode: mode }), coinsError };
}

module.exports = { buildSnapshot, assemble };
