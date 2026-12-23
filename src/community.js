'use strict';
// What a coin's own creator says about it: description and links, from the metadata file the coin points to.
const { PublicKey } = require('@solana/web3.js');
const L = require('./layout');

const GATEWAYS = ['https://ipfs.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://dweb.link/ipfs/'];
const MAX_BYTES = 64 * 1024;

/** Anyone can write this address, so the server only ever talks to a short list of hosts. */
function sources(uri) {
  const cid = /(?:^ipfs:\/\/(?:ipfs\/)?|\/ipfs\/)([A-Za-z0-9]{46,64})(\/[\w.-]+)?(?:[?#]|$)/.exec(uri || '') || /^https:\/\/([a-z0-9]{50,64})\.ipfs\./.exec(uri || '');
  if (cid) return GATEWAYS.map((g) => g + cid[1] + (cid[2] || ''));
  try {
    const u = new URL(uri);
    if (u.protocol === 'https:' && !u.port && !u.username && /^(arweave\.net|([a-z0-9-]+\.)*pump\.fun)$/.test(u.hostname)) return [u.href];
  } catch { /* not a link */ }
  return [];
}

function link(value, hosts) {
  try {
    const u = new URL(String(value).trim());
    if (u.protocol !== 'https:' || u.username || u.href.length > 500) return null;
    if (hosts && !hosts.includes(u.hostname.replace(/^(www|mobile)\./, ''))) return null;
    return u.href;
  } catch { return null; }
}

function readAbout(j) {
  if (!j || typeof j !== 'object') return null;
  return {
    about: L.cleanText(typeof j.description === 'string' ? j.description.replace(/\s+/g, ' ') : '', 280),
    x: link(j.twitter, ['x.com', 'twitter.com']), telegram: link(j.telegram, ['t.me', 'telegram.me']), website: link(j.website),
  };
}

async function getSmallJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(7000), redirect: url.startsWith(GATEWAYS[2]) ? 'follow' : 'error', headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(String(res.status));
  let size = 0; const parts = [];
  for await (const part of res.body) { size += part.length; if (size > MAX_BYTES) throw new Error('too big'); parts.push(part); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

class Community {
  constructor(getAccounts, getJson = getSmallJson) { this.getAccounts = getAccounts; this.getJson = getJson; this.cache = new Map(); this.busy = new Map(); }

  /** Whatever is known within `waitMs`; the rest keeps loading for the next request. */
  async get(mints, waitMs = 6000) {
    const need = mints.filter((m) => { const c = this.cache.get(m); return !this.busy.has(m) && (!c || (!c.value && Date.now() - c.at > 600000)); });
    if (need.length) {
      const run = this.load(need).catch(() => {}).finally(() => need.forEach((m) => this.busy.delete(m)));
      need.forEach((m) => this.busy.set(m, run));
    }
    let timer;
    await Promise.race([Promise.all(mints.map((m) => this.busy.get(m))), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
    return Object.fromEntries(mints.map((m) => [m, this.cache.has(m) ? this.cache.get(m).value : null]));
  }

  async load(mints) {
    const uris = (await this.getAccounts(mints.map((m) => new PublicKey(m)))).map((d) => d && L.token2022Uri(d));
    const old = mints.map((_, i) => i).filter((i) => !uris[i]);
    if (old.length) (await this.getAccounts(old.map((i) => L.metaplexAddress(mints[i])))).forEach((d, n) => { uris[old[n]] = d && L.metaplexUri(d); });
    await Promise.all(mints.map(async (m, i) => {
      let value = null;
      for (const url of sources(uris[i])) { try { value = readAbout(await this.getJson(url)); break; } catch { /* next gateway */ } }
      this.cache.set(m, { value, at: Date.now() });
    }));
    while (this.cache.size > 5000) this.cache.delete(this.cache.keys().next().value);
  }
}

module.exports = { Community, sources, readAbout };
