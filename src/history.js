'use strict';
// Works out how much each coin has paid into a dev's vault, from the vault's own transaction history.
const bs58 = require('bs58');
const L = require('./layout');

const LAMPORTS = 1e9;
const MAX_TX = 20000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What one transaction did to a vault: lamports credited per coin, plus any other deposit. */
function readPayouts(tx, vault) {
  const out = { byMint: new Map(), other: 0 };
  if (!tx || !tx.meta || tx.meta.err) return out;
  const loaded = tx.meta.loadedAddresses || { writable: [], readonly: [] };
  const keys = [...tx.transaction.message.accountKeys, ...loaded.writable, ...loaded.readonly];
  let credited = 0;
  for (const inner of tx.meta.innerInstructions || []) {
    for (const ix of inner.instructions) {
      if (keys[ix.programIdIndex] !== L.PUMP_PROGRAM_ID) continue;
      const ev = L.decodeDistributeEvent(Buffer.from(bs58.decode(ix.data)));
      if (!ev || !ev.isSol) continue;
      for (const s of ev.shareholders) {
        if (s.address !== vault) continue;
        const amount = Math.floor((ev.distributed * s.shareBps) / 10000);
        out.byMint.set(ev.mint, (out.byMint.get(ev.mint) || 0) + amount);
        credited += amount;
      }
    }
  }
  const i = keys.indexOf(vault);
  const delta = i < 0 ? 0 : tx.meta.postBalances[i] - tx.meta.preBalances[i];
  // Rounding leaves a few lamports; opening the vault adds its rent. Neither is a deposit.
  if (delta - credited > 3000000) out.other = delta - credited;
  return out;
}

class PayoutHistory {
  constructor(rpcUrl) {
    this.rpcUrl = rpcUrl;
    this.slow = /api\.mainnet-beta\.solana\.com/.test(rpcUrl);
    this.jobs = new Map(); // dev id -> job
    this.queue = [];
    this.busy = false;
  }

  async call(method, params) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(this.rpcUrl, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error(`RPC ${res.status}`);
        const j = await res.json();
        if (j.error) throw new Error(`RPC ${j.error.code}`);
        return j.result;
      } catch (err) {
        if (attempt >= 6) throw err;
        await sleep(Math.min(15000, 700 * 2 ** attempt));
      }
    }
  }

  /** The public RPC sometimes answers "no such transaction" for one it has just listed, so ask again. */
  async getTx(sig) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const tx = await this.call('getTransaction', [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
      if (tx) return tx;
      await sleep(500 * (attempt + 1));
    }
    return null;
  }

  /** Queues a vault. `front` puts one somebody is looking at ahead of the background ones. */
  request(devId, vault, front) {
    let job = this.jobs.get(devId);
    const stale = job && (job.state === 'done' || job.state === 'failed') && Date.now() - job.at > (job.state === 'done' ? 600000 : 60000);
    if (!job) {
      job = { devId, vault, state: 'queued', read: 0, found: 0, at: 0, newest: null, pending: null, paid: new Map(), other: 0, capped: false, missed: [], retries: 0 };
      this.jobs.set(devId, job);
      this.queue[front ? 'unshift' : 'push'](job);
    } else if (stale) {
      job.state = job.state === 'done' ? 'updating' : 'queued';
      this.queue[front ? 'unshift' : 'push'](job);
    } else if (front && this.queue.includes(job)) {
      this.queue.splice(this.queue.indexOf(job), 1);
      this.queue.unshift(job);
    }
    if (front && this.queue[0] === job) job.front = true;
    this.pump();
    return job;
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const job = this.queue.shift();
      try {
        if (await this.run(job)) { job.state = 'done'; job.at = Date.now(); console.log(`[history] ${job.devId}: ${job.found} transactions, ${job.paid.size} coins, ${job.missed.length} unreadable`); }
      } catch (err) {
        job.state = 'failed'; job.at = Date.now();
        console.warn(`[history] ${job.devId} stopped at ${job.read}/${job.found}: ${err.message}`);
      }
    }
    this.busy = false;
  }

  /** Returns false when it stepped aside for a vault somebody opened; it resumes where it left off. */
  async run(job) {
    if (!job.pending) {
      const sigs = [];
      let before;
      for (;;) {
        const page = await this.call('getSignaturesForAddress', [job.vault, { limit: 1000, before, until: job.newest || undefined }]);
        for (const s of page) if (!s.err) sigs.push(s.signature);
        if (page.length < 1000) break;
        if (sigs.length >= MAX_TX) { job.capped = true; break; }
        before = page[page.length - 1].signature;
        if (this.slow) await sleep(300);
      }
      job.pending = sigs; job.top = sigs[0] || job.newest;
      job.found += sigs.length;
      if (job.state === 'queued') job.state = 'running';
    }
    const width = this.slow ? 1 : 8;
    while (job.pending.length) {
      const next = this.queue[0];
      if (next && next.front && next !== job) { next.front = false; this.queue.splice(1, 0, job); return false; }
      const batch = job.pending.slice(-width);
      const txs = await Promise.all(batch.map((s) => this.getTx(s)));
      job.pending.length -= batch.length;
      for (const [i, tx] of txs.entries()) {
        if (!tx) { job.missed.push(batch[i]); job.read++; continue; }
        const p = readPayouts(tx, job.vault);
        for (const [mint, v] of p.byMint) job.paid.set(mint, (job.paid.get(mint) || 0) + v);
        job.other += p.other;
        job.read++;
      }
      if (this.slow) await sleep(260);
    }
    if (job.missed.length && job.retries < 3) {
      // One more pass over the ones that never came back.
      job.retries++;
      job.pending = job.missed; job.missed = [];
      job.read -= job.pending.length;
      await sleep(3000);
      return this.run(job);
    }
    job.pending = null; job.newest = job.top; job.retries = 0;
    return true;
  }

  view(job) {
    let sum = 0;
    for (const v of job.paid.values()) sum += v;
    return { state: job.state, read: job.read, found: job.found, capped: job.capped, missed: job.missed.length, paidSol: sum / LAMPORTS, otherSol: job.other / LAMPORTS };
  }
}

module.exports = { PayoutHistory, readPayouts };
