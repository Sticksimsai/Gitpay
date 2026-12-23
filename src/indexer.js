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
      vault: L.address(pubkey),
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
        if (devId) found.push({ mint: cfg.mint, devId, shareBps: sh.shareBps, locked: cfg.adminRevoked, sc: L.address(pubkey), pendingSol: null });
      }
    }
    if (byte % 32 === 31) console.log(`[indexer] coin scan ${byte + 1}/256, ${found.length} coin links`);
  }
  return { coins: found, failed };
}

/** Fees collected for a coin but not yet distributed, times the dev's share. Fills pendingSol in place. */
async function loadPending(conn, coins, gap) {
  const fresh = []; // applied together at the end, so coins and dev totals always agree
  const rent0 = await rpc(() => conn.getMinimumBalanceForRentExemption(0), gap);
  for (const group of chunk(coins, 100)) {
    const infos = await rpc(() => conn.getMultipleAccountsInfo(group.map((c) => L.creatorVaultAddress(c.sc))), gap);
    infos.forEach((info, i) => {
      fresh.push([group[i], info ? (Math.max(0, info.lamports - rent0) / LAMPORTS) * (group[i].shareBps / 10000) : 0]);
    });
    await sleep(5); // let requests through between address derivations
  }
  for (const [coin, sol] of fresh) coin.pendingSol = sol;
}

// A personal token, or "id:secret" of the sign-in app, which lifts the lookup limit the same way.
function authHeader(token) {
  return token.includes(':') ? `Basic ${Buffer.from(token).toString('base64')}` : `Bearer ${token}`;
}

const KNOWN = require('./known-profiles.json');
let githubQuietUntil = 0; // set when GitHub says no, so page views do not keep asking

/** One account's public profile, and its three most-starred projects when `withRepos` is set. */
async function fetchProfile(id, token, withRepos) {
  const headers = { 'User-Agent': 'gitpay-indexer', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = authHeader(token);
  try {
    const u = await fetchJson(`https://api.github.com/user/${id}`, { headers }, 8000);
    const p = {
      login: u.login, name: u.name || null, type: u.type || 'User', bio: L.cleanText(u.bio, 220),
      x: /^\w{1,15}$/.test(u.twitter_username || '') ? u.twitter_username : null, followers: u.followers || 0,
      repoCount: u.public_repos || 0, since: Number(String(u.created_at).slice(0, 4)) || null,
    };
    if (withRepos) {
      const repos = await fetchJson(`https://api.github.com/users/${encodeURIComponent(u.login)}/repos?per_page=100&sort=pushed&type=owner`, { headers }, 8000);
      p.repos = repos.filter((r) => !r.fork).sort((x, y) => y.stargazers_count - x.stargazers_count).slice(0, 3)
        .map((r) => ({ name: r.name, about: L.cleanText(r.description, 140), stars: r.stargazers_count, lang: L.cleanText(r.language, 24) }));
    }
    return p;
  } catch (err) {
    if (/ 403| 429/.test(err.message)) githubQuietUntil = Date.now() + 15 * 60000;
    throw err;
  }
}

let firstNaming = true;
/** GitHub numeric id -> profile. Cached on disk; without a token it leaves part of GitHub's 60 an hour for page views. */
async function resolveLogins(ids, token) {
  const cache = loadCache();
  let budget = token ? 2000 : firstNaming ? 34 : 4;
  firstNaming = false;
  for (const [rank, id] of ids.entries()) {
    if (cache[id] || budget <= 0 || !/^\d+$/.test(id)) continue;
    const withRepos = rank < 8;
    budget -= withRepos ? 2 : 1;
    try { cache[id] = await fetchProfile(id, token, withRepos); }
    catch (err) {
      if (/ 403| 429/.test(err.message)) break;
      if (/ 404/.test(err.message)) cache[id] = { login: null, gone: true };
    }
  }
  saveCache({ ...loadCache(), ...cache });
  // Until GitHub answers, the biggest accounts keep the profile we last saw.
  return { ...KNOWN, ...cache };
}

function profileFields(who) {
  const repos = who.repos || (who.repo ? [who.repo] : []);
  return {
    login: who.login || null, name: who.name || null, bio: who.bio || null, x: who.x || null, followers: who.followers || 0,
    repoCount: who.repoCount || 0, since: who.since || null, repos, org: who.type === 'Organization',
  };
}

const enriching = new Map();
/** Fills in a profile when somebody opens the page. Waits briefly; the page works without it. */
async function enrichDev(dev, token) {
  if (!/^\d+$/.test(dev.id) || (dev.since && dev.repos.length)) return;
  if (!enriching.has(dev.id)) {
    const have = loadCache()[dev.id];
    if (have && have.repos) { Object.assign(dev, profileFields(have)); return; }
    if (Date.now() < githubQuietUntil) return;
    enriching.set(dev.id, fetchProfile(dev.id, token, true).then((p) => { saveCache({ ...loadCache(), [dev.id]: p }); return p; }).catch(() => null).finally(() => enriching.delete(dev.id)));
  }
  const p = await Promise.race([enriching.get(dev.id), sleep(2500)]);
  if (p) Object.assign(dev, profileFields(p));
}

const metaCache = new Map(); // mint -> { symbol, name, image }; names do not change

/** Name, ticker and image through the DAS API, or name and ticker from the chain without it. */
async function loadTokenMeta(conn, rpcUrl, mints, gap) {
  const missing = mints.filter((m) => !metaCache.has(m));
  let das = true;
  for (let group of chunk(missing, 100)) {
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
        // Some endpoints answer with nothing for every coin: read the rest from the chain.
        const left = group.filter((m) => !metaCache.has(m));
        if (left.length === group.length) das = false;
        if (!left.length) continue;
        group = left;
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
  if (missing.length > 100) console.log(`[indexer] ${missing.filter((m) => metaCache.has(m)).length}/${missing.length} coin names read (${das ? 'DAS' : 'on-chain'})`);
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
  const waiting = d.totalSol >= 0.001 || d.stableUnclaimed >= 0.01;
  const claimed = d.claimedSol > 0 || d.stableClaimed > 0;
  if (waiting && !claimed) return 'unclaimed';
  if (waiting && claimed) return 'partial';
  if (claimed) return 'claimed';
  return 'empty';
}

/** Shapes raw rows into the snapshot the API serves. Shared with demo mode. */
function assemble({ vaults, stable, coins, logins, meta, solUsd, demo }) {
  const counts = new Map();
  const onTheWay = new Map();
  for (const c of coins) {
    counts.set(c.devId, (counts.get(c.devId) || 0) + 1);
    if (c.pendingSol) onTheWay.set(c.devId, (onTheWay.get(c.devId) || 0) + c.pendingSol);
  }
  const devs = vaults.map((v) => {
    const who = logins[v.id] || {};
    const d = {
      id: v.id, ...profileFields(who),
      avatar: /^\d+$/.test(v.id) ? `https://avatars.githubusercontent.com/u/${v.id}?s=96` : null,
      vault: v.vault,
      unclaimedSol: v.unclaimedLamports / LAMPORTS, claimedSol: v.claimedLamports / LAMPORTS,
      stableUnclaimed: stable.get(v.vault) || 0, stableClaimed: v.stableClaimed,
      lastClaimed: v.lastClaimed, coinCount: counts.get(v.id) || 0,
    };
    // unclaimedSol is in the vault now; pendingSol is still inside the coins. Both are the dev's.
    d.pendingSol = onTheWay.get(v.id) || 0;
    d.totalSol = d.unclaimedSol + d.pendingSol;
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
      devsHolding: devs.filter((d) => d.totalSol >= 1).length,
      devsUnclaimed: devs.filter((d) => d.status === 'unclaimed').length,
      devsClaimed: devs.filter((d) => d.status === 'claimed' || d.status === 'partial').length,
    },
    devs, coins, meta,
  };
}

/** Coins paying the vaults with the most waiting, up to n. */
function topCoins(coins, vaults, n) {
  const w = new Map(vaults.map((v) => [v.id, v.unclaimedLamports]));
  return [...coins].sort((x, y) => w.get(y.devId) - w.get(x.devId)).slice(0, n);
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
  const [logins, solUsd] = await Promise.all([resolveLogins(vaults.map((v) => v.id), githubToken), loadSolUsd()]);
  const base = { vaults, stable: new Map(), coins: coinState.coins, logins, meta: metaCache, solUsd };
  const first = coinState.at === 0;
  if (first) publish({ ...assemble(base), coinsState: 'loading' });

  base.stable = await loadStableBalances(conn, vaults, gap);
  let coinsState = 'ready', rescanned = false;
  if (Date.now() - coinState.at > COIN_SCAN_MS) {
    try {
      const r = await loadSharingConfigs(conn, vaults, gap);
      // Keep the last known amounts until this run re-checks them.
      const known = new Map(coinState.coins.map((c) => [c.sc + c.devId, c.pendingSol]));
      for (const c of r.coins) c.pendingSol = known.get(c.sc + c.devId) ?? null;
      coinState = { coins: r.coins, at: Date.now(), failed: r.failed };
      rescanned = true;
    } catch (err) {
      console.error('[indexer] coin scan failed:', err.message);
      if (first) coinsState = 'failed';
    }
  }
  if (coinsState === 'ready' && coinState.failed) coinsState = 'partial';
  base.coins = coinState.coins;
  if (first && base.coins.length) publish({ ...assemble(base), coinsState });
  await loadTokenMeta(conn, rpcUrl, topCoins(base.coins, vaults, MAX_NAMED).map((c) => c.mint), gap);
  const ranked = topCoins(base.coins, vaults, base.coins.length);
  await loadPending(conn, ranked.slice(0, MAX_PENDING), gap);
  publish({ ...assemble(base), coinsState });
  if (rescanned) {
    // Once an hour, check every coin that pays a vault holding 1+ SOL, so those totals are complete.
    const big = new Set(vaults.filter((v) => v.unclaimedLamports >= LAMPORTS).map((v) => v.id));
    const rest = ranked.slice(MAX_PENDING).filter((c) => big.has(c.devId));
    await loadPending(conn, rest, gap);
    console.log(`[indexer] ${rest.length} more coins checked for fees on the way`);
    publish({ ...assemble(base), coinsState });
  }
}

let naming = null;
/** Names for coins about to be shown that the index has not reached. One request at a time, never blocks for long. */
async function nameCoins(rpcUrl, mints) {
  const missing = [...new Set(mints)].filter((m) => !metaCache.has(m)).slice(0, 100);
  if (!rpcUrl || !missing.length) return;
  if (!naming) naming = loadTokenMeta(new Connection(rpcUrl, 'confirmed'), rpcUrl, missing, 0).catch(() => {}).finally(() => { naming = null; });
  await Promise.race([naming, sleep(2500)]);
}

/** GitHub login -> numeric id, for accounts the index has not named yet. */
async function lookupLogin(login, token) {
  const headers = { 'User-Agent': 'gitpay-indexer', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = authHeader(token);
  const u = await fetchJson(`https://api.github.com/users/${encodeURIComponent(login)}`, { headers }, 8000);
  return { id: String(u.id), login: u.login };
}

module.exports = { enrichDev, runIndex, assemble, lookupLogin, nameCoins };
