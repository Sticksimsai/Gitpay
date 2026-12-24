'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Keypair } = require('@solana/web3.js');
const L = require('../src/layout');
const { demoSnapshot } = require('../src/demo');

function socialAccount(userId, platform, { fixed = false, claimed = 5n, last = 7n, stable = 9n } = {}) {
  const idBuf = Buffer.from(userId);
  const body = Buffer.alloc(fixed ? 20 : idBuf.length);
  idBuf.copy(body);
  const head = Buffer.alloc(14);
  L.DISC.socialFeePda.copy(head);
  head[8] = 254; head[9] = 1; head.writeUInt32LE(idBuf.length, 10);
  const tail = Buffer.alloc(25 + 120);
  tail[0] = platform; tail.writeBigUInt64LE(claimed, 1); tail.writeBigUInt64LE(last, 9); tail.writeBigUInt64LE(stable, 17);
  return Buffer.concat([head, body, tail]);
}

test('decodes a GitHub vault in plain Borsh layout', () => {
  const addr = L.socialVaultAddress('583231', L.PLATFORM_GITHUB);
  const d = L.decodeSocialFeePda(addr, socialAccount('583231', 2, { claimed: 1234567890n }));
  assert.equal(d.userId, '583231');
  assert.equal(d.platform, 2);
  assert.equal(d.totalClaimed, 1234567890n);
  assert.equal(d.totalStableClaimed, 9n);
});

test('decodes the fixed 20-byte id layout too', () => {
  const addr = L.socialVaultAddress('42', 2);
  const d = L.decodeSocialFeePda(addr, socialAccount('42', 2, { fixed: true, claimed: 77n }));
  assert.equal(d.userId, '42');
  assert.equal(d.totalClaimed, 77n);
});

test('rejects a vault whose address does not match its seeds', () => {
  const other = Keypair.generate().publicKey;
  assert.equal(L.decodeSocialFeePda(other, socialAccount('583231', 2)), null);
});

test('rejects other account types and keeps other platforms apart', () => {
  const addr = L.socialVaultAddress('1', 1);
  assert.equal(L.decodeSocialFeePda(addr, Buffer.alloc(200)), null);
  assert.equal(L.decodeSocialFeePda(addr, socialAccount('1', 1)).platform, 1);
});

test('decodes a sharing config and its shareholders', () => {
  const mint = Keypair.generate().publicKey, admin = Keypair.generate().publicKey;
  const a = L.socialVaultAddress('583231', 2), b = Keypair.generate().publicKey;
  const buf = Buffer.alloc(1024);
  L.DISC.sharingConfig.copy(buf);
  buf[8] = 255; buf[9] = 2; buf[10] = 1;
  mint.toBuffer().copy(buf, 11); admin.toBuffer().copy(buf, 43); buf[75] = 1;
  buf.writeUInt32LE(2, 76);
  a.toBuffer().copy(buf, 80); buf.writeUInt16LE(7000, 112);
  b.toBuffer().copy(buf, 114); buf.writeUInt16LE(3000, 146);
  const c = L.decodeSharingConfig(buf.subarray(0, L.SHARING_CONFIG_SLICE));
  assert.equal(c.mint, mint.toBase58());
  assert.equal(c.adminRevoked, true);
  assert.equal(c.active, true);
  assert.deepEqual(c.shareholders, [{ address: a.toBase58(), shareBps: 7000 }, { address: b.toBase58(), shareBps: 3000 }]);
});

test('demo snapshot is consistent', () => {
  const s = demoSnapshot();
  assert.equal(s.demo, true);
  assert.equal(s.totals.devs, 12);
  assert.equal(s.totals.coins, 16);
  const dev = s.devs.find((d) => d.login === 'sample-dev');
  assert.equal(dev.status, 'unclaimed');
  assert.equal(dev.coinCount, 3);
  assert.ok(Math.abs(dev.totalSol - (41.8 + 2.32)) < 1e-6);
  assert.ok(Math.abs(s.totals.unclaimedSol - s.devs.reduce((a, d) => a + d.unclaimedSol, 0)) < 1e-9);
  const queue = s.coins.find((c) => s.meta.get(c.mint).symbol === 'QUEUE');
  assert.ok(Math.abs(queue.pendingSol - 1.9) < 1e-6);
});

const str = (t) => { const b = Buffer.from(t), l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]); };

test('reads names from Metaplex and Token-2022 metadata', () => {
  const mp = Buffer.concat([Buffer.from([4]), Buffer.alloc(64), str('Tiny Queue\0\0\0'), str('QUEUE\0')]);
  assert.deepEqual(L.decodeMetaplexMetadata(mp), { name: 'Tiny Queue', symbol: 'QUEUE' });
  const body = Buffer.concat([Buffer.alloc(64), str('Tiny Queue'), str('QUEUE'), str('https://x')]);
  const tlv = (type, b) => { const h = Buffer.alloc(4); h.writeUInt16LE(type, 0); h.writeUInt16LE(b.length, 2); return Buffer.concat([h, b]); };
  const mint = Buffer.concat([Buffer.alloc(166), tlv(18, Buffer.alloc(64)), tlv(19, body)]);
  assert.deepEqual(L.decodeToken2022Metadata(mint), { name: 'Tiny Queue', symbol: 'QUEUE' });
  assert.equal(L.decodeToken2022Metadata(Buffer.alloc(82)), null);
});

test('list query filters, sorts and pages', () => {
  const { listRows } = require('../src/query');
  const s = demoSnapshot();
  const devs = listRows(s, { tab: 'devs', sort: 'claimed', limit: 2 });
  assert.equal(devs.total, 12);
  assert.deepEqual(devs.rows.map((d) => d.login), ['demo-maintainer', 'example-labs']);
  const coins = listRows(s, { tab: 'coins', status: 'claimed', q: 'labs' });
  assert.equal(coins.total, 2);
  assert.equal(coins.rows[0].dev.login, 'example-labs');
  assert.equal(listRows(s, { tab: 'devs', min: '1' }).total, 7);
  assert.equal(listRows(s, { tab: 'devs', offset: 10 }).rows.length, 2);
});

test('stays quick with 170,000 coins', () => {
  const { listRows } = require('../src/query');
  const s = demoSnapshot();
  const base = s.coins;
  const big = { ...s, coins: Array.from({ length: 170000 }, (_, i) => ({ ...base[i % base.length], mint: 'm' + i, pendingSol: i % 3 ? null : i })) };
  listRows(big, { tab: 'coins' });
  const t = performance.now();
  const r = listRows(big, { tab: 'coins', q: 'sample-dev', offset: 100 });
  assert.equal(r.rows.length, 100);
  assert.ok(performance.now() - t < 1000);
});

test('both lists rank highest first by default', () => {
  const { listRows } = require('../src/query');
  const s = demoSnapshot();
  const down = (xs) => xs.every((x, i) => i === 0 || xs[i - 1] >= x);
  assert.ok(down(listRows(s, { tab: 'devs' }).rows.map((d) => d.totalSol)));
  assert.ok(down(listRows(s, { tab: 'coins' }).rows.map((c) => c.pendingSol)));
});

test('credits a payout to its coin and spots direct deposits', () => {
  const bs58 = require('bs58');
  const { readPayouts } = require('../src/history');
  const mint = Keypair.generate().publicKey, other = Keypair.generate().publicKey;
  const vault = L.socialVaultAddress('583231', 2);
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const count = Buffer.alloc(4); count.writeUInt32LE(2);
  const head = Buffer.concat([Buffer.from([228, 69, 165, 46, 81, 203, 154, 29, 165, 55, 129, 112, 4, 179, 202, 40]), u64(1),
    mint.toBuffer(), other.toBuffer(), other.toBuffer(), other.toBuffer(), count,
    vault.toBuffer(), u16(7000), other.toBuffer(), u16(3000), u64(1e9)]);
  const make = (data, delta) => ({
    transaction: { message: { accountKeys: [vault.toBase58(), L.PUMP_PROGRAM_ID] } },
    meta: { err: null, preBalances: [5, 0], postBalances: [5 + delta, 0],
      innerInstructions: data ? [{ instructions: [{ programIdIndex: 1, data: bs58.encode(data) }] }] : [] },
  });
  const v = vault.toBase58();
  for (const data of [head, Buffer.concat([head, new (require('@solana/web3.js').PublicKey)(L.WSOL).toBuffer()])]) {
    const p = readPayouts(make(data, 7e8), v);
    assert.equal(p.byMint.get(mint.toBase58()), 7e8);
    assert.equal(p.other, 0);
  }
  const usdc = readPayouts(make(Buffer.concat([head, L.USDC_MINT.toBuffer()]), 0), v);
  assert.equal(usdc.byMint.size, 0);
  assert.equal(readPayouts(make(null, 2e9), v).other, 2e9);
  assert.equal(readPayouts(make(null, -2e9), v).other, 0);
});

test('a coin list ranks by earnings and keeps coins that stopped paying', () => {
  const { coinsOf } = require('../src/query');
  const s = demoSnapshot();
  const mine = s.coins.filter((c) => c.devId === '900001');
  const rows = coinsOf(s, '900001', 10, new Map([[mine[2].mint, 30e9], ['gone', 5e9]]));
  assert.equal(rows[0].mint, mine[2].mint);
  assert.equal(rows[1].mint, 'gone');
  assert.equal(rows[1].past, true);
});

test('retries transactions the RPC returns empty, and reports what stays missing', async () => {
  const { PayoutHistory } = require('../src/history');
  const h = new PayoutHistory('http://127.0.0.1:1');
  const seen = {};
  h.call = async (method, params) => {
    if (method === 'getSignaturesForAddress') return [{ signature: 'a', err: null }, { signature: 'b', err: null }, { signature: 'x', err: {} }];
    seen[params[0]] = (seen[params[0]] || 0) + 1;
    if (params[0] === 'a' && seen.a < 3) return null;
    return { transaction: { message: { accountKeys: ['V'] } }, meta: { err: null, preBalances: [0], postBalances: [1e9], innerInstructions: [] } };
  };
  const job = h.request('1', 'V', true);
  while (job.state !== 'done') await new Promise((r) => setTimeout(r, 50));
  assert.equal(job.found, 2);
  assert.equal(job.read, 2);
  assert.equal(job.missed.length, 0);
  assert.equal(h.view(job).otherSol, 2);
});

test('sign-in checks state, stores only identity, and rejects tampering', async () => {
  const express = require('express');
  const { createAuth } = require('../src/auth');
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = url.includes('access_token') ? { access_token: 'gho_secret' } : url.endsWith('/user') ? { id: 900001, login: 'sample-dev' } : [{ id: 77 }];
    return { ok: true, json: async () => body };
  };
  const auth = createAuth({ clientId: 'id', clientSecret: 'sec', sessionSecret: 'k', publicUrl: 'https://x.test', fetchImpl });
  const app = express();
  auth.mount(app);
  app.get('/who', (req, res) => res.json(auth.user(req)));
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const go = (path, cookie, method = 'GET') => fetch(base + path, { method, redirect: 'manual', headers: cookie ? { cookie } : {} });
  try {
    const start = await go('/auth/github');
    const to = new URL(start.headers.get('location'));
    assert.equal(to.host, 'github.com');
    assert.equal(to.searchParams.get('redirect_uri'), 'https://x.test/auth/callback');
    assert.equal(to.searchParams.get('scope'), null);
    const stateCookie = start.headers.getSetCookie()[0].split(';')[0];
    const state = to.searchParams.get('state');

    assert.match((await go('/auth/callback?code=c&state=wrong', stateCookie)).headers.get('location'), /signin-failed/);
    assert.match((await go(`/auth/callback?code=c&state=${state}`)).headers.get('location'), /signin-failed/);
    assert.equal(calls.length, 0);

    const done = await go(`/auth/callback?code=c&state=${state}`, stateCookie);
    assert.equal(done.headers.get('location'), '/#/me');
    const raw = done.headers.getSetCookie().find((c) => c.startsWith('gp_session='));
    assert.match(raw, /HttpOnly; SameSite=Lax/);
    assert.match(raw, /Secure/);
    const session = raw.split(';')[0];
    assert.ok(!Buffer.from(session.split('=')[1].split('.')[0], 'base64url').toString().includes('gho_secret'));
    assert.deepEqual(await (await go('/who', session)).json(), { id: '900001', login: 'sample-dev', orgs: ['77'] });
    assert.equal(await (await go('/who', session.slice(0, -2) + 'xx')).json(), null);
    // A state cookie must not pass as a session.
    assert.equal(await (await go('/who', stateCookie.replace('gp_state', 'gp_session'))).json(), null);
  } finally { srv.close(); }
});

test('reads a claim receipt', () => {
  const bs58 = require('bs58');
  const { readPayouts } = require('../src/history');
  const vault = L.socialVaultAddress('583231', 2), wallet = Keypair.generate().publicKey, authority = Keypair.generate().publicKey;
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const id = Buffer.from('583231'), len = Buffer.alloc(4); len.writeUInt32LE(id.length);
  const DISC = require('fs').readFileSync(require.resolve('../src/layout'), 'utf8').match(/CLAIMED_EVENT = Buffer\.from\((\[[^\]]+\])\)/)[1];
  const data = Buffer.concat([Buffer.from([228, 69, 165, 46, 81, 203, 154, 29]), Buffer.from(JSON.parse(DISC)), u64(1798000000), len, id, Buffer.from([2]),
    vault.toBuffer(), wallet.toBuffer(), authority.toBuffer(), u64(25e8), u64(25e8), u64(25e8), u64(0), u64(25e8),
    new (require('@solana/web3.js').PublicKey)(L.WSOL).toBuffer(), u64(0)]);
  const p = readPayouts({
    transaction: { signatures: ['sig'], message: { accountKeys: [vault.toBase58(), L.PFEE_PROGRAM_ID] } },
    meta: { err: null, preBalances: [3e9, 0], postBalances: [5e8, 0], innerInstructions: [{ instructions: [{ programIdIndex: 1, data: bs58.encode(data) }] }] },
  }, vault.toBase58());
  assert.deepEqual(p.claims, [{ at: 1798000000, sol: 2.5, recipient: wallet.toBase58(), tx: 'sig' }]);
});

test('works out market caps on the curve and after graduation', async () => {
  const { Market, curveAddress, poolAddress } = require('../src/market');
  const { PublicKey } = require('@solana/web3.js');
  const a = Keypair.generate().publicKey, b = Keypair.generate().publicKey, base = Keypair.generate().publicKey, quote = Keypair.generate().publicKey;
  const u64 = (n) => { const x = Buffer.alloc(8); x.writeBigUInt64LE(BigInt(n)); return x; };
  const curve = (tok, q, done) => Buffer.concat([Buffer.from([23, 183, 248, 55, 96, 216, 172, 96]), u64(tok), u64(q), u64(0), u64(0), u64(1e15), Buffer.from([done]), Buffer.alloc(34), Buffer.alloc(32)]);
  const signed = Buffer.alloc(16, 0xff); signed.writeBigInt64LE(-20000000000n, 0); // -20 SOL as i128
  const pool = Buffer.concat([Buffer.from([241, 154, 109, 4, 17, 177, 109, 188]), Buffer.alloc(3), Buffer.alloc(128), base.toBuffer(), quote.toBuffer(), Buffer.alloc(8), Buffer.alloc(34), signed]);
  const token = (n) => Buffer.concat([Buffer.alloc(64), u64(n), Buffer.alloc(93)]);
  const wsol = new PublicKey(L.WSOL);
  const chain = new Map([[curveAddress(a).toBase58(), curve(1e15, 30e9, 0)], [curveAddress(b).toBase58(), curve(0, 0, 1)], [poolAddress(b, wsol).toBase58(), pool], [base.toBase58(), token(5e14)], [quote.toBase58(), token(120e9)]]);
  const m = new Market(async (keys) => keys.map((k) => chain.get(k.toBase58()) || null));
  const c = Keypair.generate().publicKey.toBase58();
  await m.ensure([a.toBase58(), b.toBase58(), c], 100);
  assert.ok(Math.abs(m.get(a.toBase58()) - 3000) < 1e-6);
  assert.ok(Math.abs(m.get(b.toBase58()) - 20000) < 1e-6);
  assert.equal(m.get(c), null);
});

test('saved profiles are well formed', () => {
  for (const [id, p] of Object.entries(require('../src/known-profiles.json'))) {
    assert.match(id, /^\d+$/); assert.match(p.login, /^[A-Za-z0-9-]{1,39}$/); assert.ok(['User', 'Organization'].includes(p.type));
  }
});

test('community links only accept safe addresses', async () => {
  const { Community, sources, readAbout } = require('../src/community');
  const cid = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
  assert.equal(sources(`https://ipfs.io/ipfs/${cid}`)[0], `https://ipfs.io/ipfs/${cid}`);
  assert.equal(sources(`https://evil.example/ipfs/${cid}`)[0], `https://ipfs.io/ipfs/${cid}`);
  for (const bad of ['http://169.254.169.254/x', 'https://localhost/x', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://2130706433/a', 'https://a.example:8443/a', 'https://u:p@a.example/', 'file:///etc/passwd', '', null]) assert.deepEqual(sources(bad), []);
  assert.deepEqual(sources('https://meta.example.io/data/1'), ['https://meta.example.io/data/1']);
  const { isPublic, getSmallJson } = require('../src/community');
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::ffff:10.0.0.1']) assert.equal(isPublic(ip), false, ip);
  assert.equal(isPublic('8.8.8.8'), true);
  await assert.rejects(getSmallJson('https://localhost/x'), /not a public address/);
  const a = readAbout({ description: ' hi\n there ', twitter: 'https://x.com/a', telegram: 'https://evil.example/t', website: 'javascript:alert(1)' });
  assert.deepEqual(a, { about: 'hi there', x: 'https://x.com/a', telegram: null, website: null });
  const mint = Keypair.generate().publicKey.toBase58();
  const meta = Buffer.concat([Buffer.from([4]), Buffer.alloc(64), str('N'), str('S'), str(`https://ipfs.io/ipfs/${cid}`)]);
  let call = 0;
  const c = new Community(async () => [call++ ? meta : null], async () => ({ description: 'd' }));
  assert.equal((await c.get([mint]))[mint].about, 'd');
});

test('monthly support keeps empty months', () => {
  const { monthly } = require('../src/history');
  const m = monthly(new Map([['2026-09', 2e9], ['2026-11', 1e9]]), new Date('2026-12-05T00:00:00Z'));
  assert.deepEqual(m.map((x) => [x.month, x.sol]), [['2026-09', 2], ['2026-10', 0], ['2026-11', 1], ['2026-12', 0]]);
});

test('sponsors are read from the public page, and a refusal stops the queue', async () => {
  const { Sponsors } = require('../src/sponsors');
  const seen = [], codes = { yes: 200, no: 302, busy: 429 };
  const s = new Sponsors({ gapMs: 0, file: '/tmp/gitpay-none/none.json', fetchImpl: async (u) => { const n = u.split('/').pop(); seen.push(n); return { status: codes[n] }; } });
  s.save = () => {};
  const devs = ['yes', 'no', 'busy', 'later'].map((login, i) => ({ id: 'x' + i, login }));
  s.request([...devs, { id: 'x9', login: '../etc' }]);
  while (s.running) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(devs.map((d) => s.of(d.id)), [true, false, null, null]);
  assert.deepEqual(seen, ['yes', 'no', 'busy']);
});
