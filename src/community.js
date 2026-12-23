'use strict';
// What a coin's own creator says about it: description and links, from the metadata file the coin points to.
const https = require('https');
const net = require('net');
const dns = require('dns');
const { PublicKey } = require('@solana/web3.js');
const L = require('./layout');

const GATEWAYS = ['https://ipfs.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://dweb.link/ipfs/'];
const MAX_BYTES = 64 * 1024;

// Addresses that are not on the public internet. A coin must not be able to point this server at them.
const PRIVATE = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) PRIVATE.addSubnet(ip, bits, 'ipv4');
const isPublic = (ip) => net.isIPv4(ip) && !PRIVATE.check(ip, 'ipv4');

/** Resolves a name for the connection itself, so the address checked is the address used. */
function publicLookup(host, opts, done) {
  dns.lookup(host, { family: 4, all: true }, (err, list) => {
    if (err) return done(err);
    if (!list.length || !list.every((a) => isPublic(a.address))) return done(new Error('not a public address'));
    return opts.all ? done(null, list) : done(null, list[0].address, 4);
  });
}

/** Where to read a metadata file. Files on IPFS go through known gateways; anything else must be plain https on a named host. */
function sources(uri) {
  const cid = /(?:^ipfs:\/\/(?:ipfs\/)?|\/ipfs\/)([A-Za-z0-9]{46,64})(\/[\w.-]+)?(?:[?#]|$)/.exec(uri || '') || /^https:\/\/([a-z0-9]{50,64})\.ipfs\./.exec(uri || '');
  if (cid) return GATEWAYS.map((g) => g + cid[1] + (cid[2] || ''));
  try {
    const u = new URL(uri);
    if (u.protocol === 'https:' && !u.port && !u.username && !net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && /\.[a-z][a-z0-9-]*$/i.test(u.hostname)) return [u.href];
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

/** Small, quick, no redirects, public addresses only. */
function getSmallJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: publicLookup, signal: AbortSignal.timeout(7000), headers: { accept: 'application/json', 'user-agent': 'gitpay' } }, (res) => {
      if (res.statusCode !== 200) { res.destroy(); return reject(new Error(String(res.statusCode))); }
      let size = 0; const parts = [];
      res.on('data', (d) => { size += d.length; if (size > MAX_BYTES) req.destroy(new Error('too big')); else parts.push(d); });
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (err) { reject(err); } });
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

class Community {
  constructor(getAccounts, getJson = getSmallJson) { this.getAccounts = getAccounts; this.getJson = getJson; this.cache = new Map(); this.busy = new Map(); }

  /** Whatever is known within `waitMs`. Missing means still loading; `failed` means the file could not be read. */
  async get(mints, waitMs = 6000) {
    const need = mints.filter((m) => { const c = this.cache.get(m); return !this.busy.has(m) && (!c || (!c.value && Date.now() - c.at > 600000)); });
    if (need.length) {
      const run = this.load(need).catch(() => {}).finally(() => need.forEach((m) => this.busy.delete(m)));
      need.forEach((m) => this.busy.set(m, run));
    }
    let timer;
    await Promise.race([Promise.all(mints.map((m) => this.busy.get(m))), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
    return Object.fromEntries(mints.filter((m) => this.cache.has(m) && !this.busy.has(m)).map((m) => [m, this.cache.get(m).value || { failed: true }]));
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

module.exports = { isPublic, getSmallJson, Community, sources, readAbout };
