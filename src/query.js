'use strict';
// Filtering, sorting and paging over a snapshot, so the browser only gets the rows it shows.

function statusMatches(status, want) {
  if (want === 'unclaimed') return status === 'unclaimed' || status === 'partial';
  if (want === 'never') return status === 'unclaimed';
  if (want === 'claimed') return status === 'claimed' || status === 'partial';
  return true;
}

function devRow(d) {
  const { coins, ...rest } = d;
  return { ...rest, coinCount: coins.length };
}

const DEV_SORT = {
  waiting: (d) => d.unclaimedSol, claimed: (d) => d.claimedSol,
  coins: (d) => d.coins.length, last: (d) => d.lastClaimed || 0,
};
const COIN_SORT = {
  waiting: (c, d) => d.unclaimedSol, claimed: (c, d) => d.claimedSol,
  pending: (c) => c.pendingSol, share: (c) => c.shareBps,
};

function listRows(snapshot, { tab, status, sort, q, offset, limit } = {}) {
  const needle = String(q || '').trim().replace(/^[@$]/, '').toLowerCase().slice(0, 64);
  const from = Math.max(0, Number.parseInt(offset, 10) || 0);
  const size = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 100));
  let rows;
  if (tab === 'devs') {
    const f = Object.hasOwn(DEV_SORT, sort || '') ? DEV_SORT[sort] : DEV_SORT.waiting;
    rows = snapshot.devs.filter((d) => statusMatches(d.status, status)
      && (!needle || `${d.login || ''} ${d.id} ${d.vault}`.toLowerCase().includes(needle)));
    rows.sort((a, b) => f(b) - f(a));
    return { total: rows.length, rows: rows.slice(from, from + size).map(devRow) };
  }
  const f = Object.hasOwn(COIN_SORT, sort || '') ? COIN_SORT[sort] : COIN_SORT.waiting;
  const byId = new Map(snapshot.devs.map((d) => [d.id, d]));
  rows = snapshot.coins.filter((c) => {
    const d = byId.get(c.devId);
    return statusMatches(d.status, status)
      && (!needle || `${c.symbol || ''} ${c.name || ''} ${c.mint} ${d.login || ''} ${d.id}`.toLowerCase().includes(needle));
  });
  rows.sort((a, b) => f(b, byId.get(b.devId)) - f(a, byId.get(a.devId)));
  return { total: rows.length, rows: rows.slice(from, from + size).map((c) => ({ ...c, dev: devRow(byId.get(c.devId)) })) };
}

module.exports = { listRows, devRow };
