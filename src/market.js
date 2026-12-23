'use strict';
// Market caps read from Pump's own accounts: the bonding curve, or the PumpSwap pool once a coin has graduated.
const { PublicKey } = require('@solana/web3.js');
const L = require('./layout');

const AMM_PROGRAM = new PublicKey('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA');
const CURVE = Buffer.from([23, 183, 248, 55, 96, 216, 172, 96]);
const POOL = Buffer.from([241, 154, 109, 4, 17, 177, 109, 188]);
const WSOL = new PublicKey(L.WSOL);
const NONE = '11111111111111111111111111111111';
const TTL = 5 * 60 * 1000;

const pda = (seeds, program) => PublicKey.findProgramAddressSync(seeds, program)[0];
const curveAddress = (mint) => pda([Buffer.from('bonding-curve'), mint.toBuffer()], L.PUMP_PROGRAM);
function poolAddress(mint, quote) {
  const authority = pda([Buffer.from('pool-authority'), mint.toBuffer()], L.PUMP_PROGRAM);
  return pda([Buffer.from('pool'), Buffer.from([0, 0]), authority.toBuffer(), mint.toBuffer(), quote.toBuffer()], AMM_PROGRAM);
}

function decodeCurve(data) {
  if (data.length < 49 || !data.subarray(0, 8).equals(CURVE)) return null;
  const quote = data.length >= 115 ? L.address(new PublicKey(data.subarray(83, 115))) : NONE;
  return {
    tokens: Number(data.readBigUInt64LE(8)), quote: Number(data.readBigUInt64LE(16)), supply: Number(data.readBigUInt64LE(40)),
    complete: data[48] === 1, quoteMint: quote === NONE ? L.WSOL : quote,
  };
}

function decodePool(data) {
  if (data.length < 211 || !data.subarray(0, 8).equals(POOL)) return null;
  // virtual_quote_reserves is a signed 128-bit number and is often negative.
  const virtual = data.length >= 261 ? Number(data.readBigUInt64LE(245)) + Number(data.readBigInt64LE(253)) * 2 ** 64 : 0;
  return { base: new PublicKey(data.subarray(139, 171)), quote: new PublicKey(data.subarray(171, 203)), virtual };
}

/** Whole-coin value in dollars. Both sides are raw units, so token decimals cancel out. */
function capUsd(tokens, quote, supply, quoteMint, solUsd) {
  if (!(tokens > 0) || !(quote > 0)) return null;
  const units = (quote / tokens) * supply;
  if (quoteMint === L.WSOL) return solUsd ? (units / 1e9) * solUsd : null;
  return quoteMint === L.USDC_MINT.toBase58() ? units / 1e6 : null;
}

class Market {
  /** `getAccounts(keys)` resolves to account buffers (or null), up to 100 at a time. */
  constructor(getAccounts) { this.getAccounts = getAccounts; this.cache = new Map(); this.inflight = null; }

  get(mint) { const c = this.cache.get(mint); return c ? c.cap : null; }

  /** Refreshes what is missing or old. Never blocks a page for more than `waitMs`. */
  async ensure(mints, solUsd, waitMs = 3500) {
    const now = Date.now();
    const need = [...new Set(mints)].filter((m) => !(this.cache.has(m) && now - this.cache.get(m).at < TTL)).slice(0, 100);
    if (!need.length) return;
    if (!this.inflight) this.inflight = this.load(need, solUsd).catch(() => {}).finally(() => { this.inflight = null; });
    let timer;
    await Promise.race([this.inflight, new Promise((r) => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
  }

  async load(mints, solUsd) {
    const keys = mints.map((m) => new PublicKey(m));
    const curves = (await this.getAccounts(keys.map(curveAddress))).map((d) => d && decodeCurve(d));
    const save = (i, cap) => this.cache.set(mints[i], { cap, at: Date.now() });
    const grads = [];
    curves.forEach((c, i) => {
      if (!c) save(i, null);
      else if (c.complete) grads.push(i);
      else save(i, capUsd(c.tokens, c.quote, c.supply, c.quoteMint, solUsd));
    });
    if (grads.length) {
      const pools = (await this.getAccounts(grads.map((i) => poolAddress(keys[i], curves[i].quoteMint === L.WSOL ? WSOL : new PublicKey(curves[i].quoteMint))))).map((d) => d && decodePool(d));
      const live = grads.map((i, n) => ({ i, p: pools[n] })).filter((x) => x.p || save(x.i, null));
      for (let n = 0; n < live.length; n += 50) {
        const part = live.slice(n, n + 50);
        const vaults = await this.getAccounts(part.flatMap((x) => [x.p.base, x.p.quote]));
        const amount = (d) => (d && d.length >= 72 ? Number(d.readBigUInt64LE(64)) : 0);
        part.forEach((x, k) => save(x.i, capUsd(amount(vaults[k * 2]), amount(vaults[k * 2 + 1]) + x.p.virtual, curves[x.i].supply || 1e15, curves[x.i].quoteMint, solUsd)));
      }
    }
    while (this.cache.size > 20000) this.cache.delete(this.cache.keys().next().value);
  }
}

module.exports = { Market, decodeCurve, decodePool, capUsd, curveAddress, poolAddress };
