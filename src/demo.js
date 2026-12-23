'use strict';
// Made-up rows for running the UI without an RPC. Nothing here is a real account or coin.
const { assemble } = require('./indexer');
const L = require('./layout');
const { Keypair } = require('@solana/web3.js');

const DEVS = [
  ['900001', 'sample-dev', 41.8, 0], ['900002', 'demo-maintainer', 0.004, 212.6], ['900003', 'example-labs', 18.2, 96.4],
  ['900004', 'placeholder-oss', 7.31, 0], ['900005', 'test-author', 0, 55.02], ['900006', 'fixture-dev', 133.7, 0],
  ['900007', 'mock-builder', 2.05, 14.9], ['900008', 'sandbox-coder', 0.62, 0], ['900009', 'demo-org', 64.0, 0],
  ['900010', 'lorem-tools', 0, 9.75], ['900011', 'stub-engineer', 11.4, 3.2], ['900012', 'noop-dev', 0.0004, 0],
];
const COINS = [
  ['QUEUE', 'Tiny Queue', 0, 7000, 1.9], ['TINYQ', 'TinyQ', 0, 5000, 0.4], ['SDEV', 'Sample Dev', 0, 10000, 0.02],
  ['MAINT', 'Maintainer', 1, 8000, 0], ['LABS', 'Example Labs', 2, 5000, 3.1], ['LAB2', 'Labs Two', 2, 3000, 0.7],
  ['OSS', 'Placeholder OSS', 3, 10000, 0.3], ['AUTH', 'Test Author', 4, 6000, 0], ['FIX', 'Fixture', 5, 7000, 12.6],
  ['FIXX', 'Fixture X', 5, 7000, 2.2], ['MOCK', 'Mock Builder', 6, 5000, 0.1], ['SAND', 'Sandbox', 7, 10000, 0.05],
  ['DORG', 'Demo Org', 8, 4000, 5.5], ['LOREM', 'Lorem Tools', 9, 9000, 0], ['STUB', 'Stub', 10, 7000, 0.9], ['NOOP', 'Noop', 11, 10000, 0],
];

function demoSnapshot() {
  const vaults = DEVS.map(([id, , unclaimed, claimed], i) => ({
    id, vault: L.socialVaultAddress(id, L.PLATFORM_GITHUB).toBase58(),
    unclaimedLamports: Math.round(unclaimed * 1e9), claimedLamports: Math.round(claimed * 1e9),
    stableClaimed: i === 2 ? 420 : 0, lastClaimed: claimed ? 1796000000 + i * 86400 : null,
  }));
  const logins = Object.fromEntries(DEVS.map(([id, login], i) => [id, { login, type: i === 8 ? 'Organization' : 'User', bio: i % 4 === 3 ? null : 'Makes small open source tools. This profile is made up for the demo.', followers: 1200 - i * 90, repoCount: 24 + i, since: 2012 + i, repos: i % 4 === 3 ? [] : [{ name: 'demo-project', about: 'A made-up project used to show the layout.', stars: 3400 - i * 250, lang: 'Rust' }, { name: 'sample-cli', about: 'Another made-up project.', stars: 410, lang: 'Go' }] }]));
  const meta = new Map();
  const coins = COINS.map(([symbol, name, devIdx, shareBps, pendingSol]) => {
    const mint = Keypair.generate().publicKey.toBase58();
    meta.set(mint, { symbol, name, image: null });
    return { mint, devId: vaults[devIdx].id, shareBps, locked: true, sc: L.sharingConfigAddress(mint).toBase58(), pendingSol };
  });
  const snap = assemble({ vaults, stable: new Map([[vaults[2].vault, 150]]), coins, logins, meta, solUsd: null, demo: true });
  snap.devs.forEach((d) => { d.avatar = null; }); // made-up ids must not pull real people's avatars
  return snap;
}

module.exports = { demoSnapshot };
