'use strict';
// Filtering, sorting and paging over a snapshot, so the browser only gets the rows it shows.

function statusMatches(status, want) {
  if (want === 'unclaimed') return status === 'unclaimed' || status === 'partial';
  if (want === 'never') return status === 'unclaimed';
  if (want === 'claimed') return status === 'claimed' || status === 'partial';
  return true;
}

const DEV_SORT = {
  waiting: (d) => d.totalSol, claimed: (d) => d.claimedSol,
  coins: (d) => d.coinCount, last: (d) => d.lastClaimed || 0,
};
const COIN_SORT = {
  waiting: (c, d) => d.totalSol, claimed: (c, d) => d.claimedSol,
  pending: (c) => (c.pendingSol === null ? -1 : c.pendingSol), share: (c) => c.shareBps,
};

// Sorted orders are kept per snapshot: sorting 100,000+ coins on every request is too slow.
const orders = new WeakMap();
function ordered(snapshot, tab, sort) {
  let cache = orders.get(snapshot);
  if (!cache) orders.set(snapshot, cache = { byId: new Map(snapshot.devs.map((d) => [d.id, d])) });
  const table = tab === 'devs' ? DEV_SORT : COIN_SORT;
  const key = Object.hasOwn(table, sort || '') ? sort : (tab === 'devs' ? 'waiting' : 'pending');
  const slot = `${tab}:${key}`;
  if (!cache[slot]) {
    const f = table[key];
    cache[slot] = tab === 'devs'
      ? [...snapshot.devs].sort((a, b) => f(b) - f(a))
      : snapshot.coins.filter((c) => cache.byId.has(c.devId)).sort((a, b) =>
        f(b, cache.byId.get(b.devId)) - f(a, cache.byId.get(a.devId)) || (b.pendingSol || 0) - (a.pendingSol || 0));
  }
  return { rows: cache[slot], byId: cache.byId, cache };
}

/** Coins grouped by dev, biggest known contribution first. Built once per snapshot. */
function byDev(snapshot) {
  const cache = ordered(snapshot, 'devs', 'waiting').cache;
  if (!cache.byDev) {
    cache.byDev = new Map();
    for (const c of snapshot.coins) { const l = cache.byDev.get(c.devId); if (l) l.push(c); else cache.byDev.set(c.devId, [c]); }
    for (const l of cache.byDev.values()) l.sort((a, b) => (b.pendingSol || 0) - (a.pendingSol || 0));
  }
  return cache.byDev;
}

function coinRow(snapshot, c) {
  const m = snapshot.meta.get(c.mint) || {};
  return { mint: c.mint, symbol: m.symbol || null, name: m.name || null, image: m.image || null,
    devId: c.devId, shareBps: c.shareBps, locked: c.locked, pendingSol: c.pendingSol };
}

function listRows(snapshot, { tab, status, sort, q, min, offset, limit } = {}) {
  const needle = String(q || '').trim().replace(/^[@$]/, '').toLowerCase().slice(0, 64);
  const from = Math.max(0, Number.parseInt(offset, 10) || 0);
  const size = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 100));
  const least = Math.max(0, Number(min) || 0);
  const isDevs = tab === 'devs';
  const { rows, byId } = ordered(snapshot, isDevs ? 'devs' : 'coins', sort);
  const page = [];
  let total = 0;
  for (const r of rows) {
    const d = isDevs ? r : byId.get(r.devId);
    if (d.totalSol < least || !(status === 'sponsors' ? d.sponsors === true : statusMatches(d.status, status))) continue;
    if (needle) {
      let hay = `${d.login || ''} ${d.id}`;
      if (isDevs) hay += ` ${d.vault}`;
      else { const m = snapshot.meta.get(r.mint); hay += ` ${r.mint} ${m ? `${m.symbol} ${m.name}` : ''}`; }
      if (!hay.toLowerCase().includes(needle)) continue;
    }
    if (total >= from && page.length < size) page.push(r);
    total++;
  }
  return { total, rows: isDevs ? page : page.map((c) => ({ ...coinRow(snapshot, c), dev: byId.get(c.devId) })) };
}

/** One dev's coins, by what each has earned them: paid into the vault so far plus still on the way. */
function coinsOf(snapshot, devId, max, paid = new Map()) {
  const mine = [...(byDev(snapshot).get(devId) || [])];
  const listed = new Set(mine.map((c) => c.mint));
  // Coins that paid this vault before but no longer route here still count towards its total.
  for (const mint of paid.keys()) if (!listed.has(mint)) mine.push({ mint, devId, shareBps: null, locked: null, pendingSol: 0, past: true });
  const earned = (c) => (paid.get(c.mint) || 0) / 1e9 + (c.pendingSol || 0);
  return mine.sort((a, b) => earned(b) - earned(a)).slice(0, max)
    .map((c) => ({ ...coinRow(snapshot, c), past: !!c.past && snapshot.coinsState !== 'loading', earnedSol: earned(c) }));
}

module.exports = { listRows, coinsOf, byDev };
