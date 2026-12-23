'use strict';
// Account layouts for Pump.fun's fee program, taken from the public IDL
// (pump-fun/pump-public-docs, idl/pump_fees.json). Pure functions, no network.
const { PublicKey } = require('@solana/web3.js');

const PFEE_PROGRAM = new PublicKey('pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ');
const PUMP_PROGRAM = new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

const DISC = {
  socialFeePda: Buffer.from([139, 96, 53, 17, 42, 169, 206, 150]),
  sharingConfig: Buffer.from([216, 74, 9, 0, 56, 140, 93, 75]),
};

// The fee program's platform byte. GitHub = 2 is not in the public IDL (it
// only says "0=pump, 1=twitter, etc."), so every decoded vault is re-derived
// from its seeds and dropped if the address does not match.
const PLATFORM_GITHUB = 2;

function socialVaultAddress(userId, platform) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('social-fee-pda'), Buffer.from(String(userId)), Buffer.from([platform])],
    PFEE_PROGRAM
  )[0];
}

function sharingConfigAddress(mint) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('sharing-config'), new PublicKey(mint).toBuffer()], PFEE_PROGRAM)[0];
}

// Undistributed creator fees for a coin sit here until someone cranks the distribution.
function creatorVaultAddress(sharingConfig) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('creator-vault'), new PublicKey(sharingConfig).toBuffer()], PUMP_PROGRAM)[0];
}

function ataAddress(owner, mint) {
  return PublicKey.findProgramAddressSync(
    [new PublicKey(owner).toBuffer(), TOKEN_PROGRAM.toBuffer(), new PublicKey(mint).toBuffer()],
    ATA_PROGRAM)[0];
}

// toBase58() builds its result one character at a time, and V8 keeps every step
// alive: about 1 KB per address. Copying gives a plain 44-byte string.
function address(key) {
  return Buffer.from(key.toBase58(), 'latin1').toString('latin1');
}

function readTail(data, off) {
  if (data.length < off + 25) return null;
  return {
    platform: data[off],
    totalClaimed: data.readBigUInt64LE(off + 1),
    lastClaimed: data.readBigUInt64LE(off + 9),
    totalStableClaimed: data.readBigUInt64LE(off + 17),
  };
}

/**
 * SocialFeePda: bump u8, version u8, user_id string, platform u8,
 * total_claimed u64, last_claimed u64, total_stable_claimed u64.
 * The string is tried as plain Borsh (length + content) and as a fixed
 * 20-byte slot; the reading whose seeds re-derive `address` wins.
 * Returns null for anything that is not a verifiable vault.
 */
function decodeSocialFeePda(address, data) {
  if (data.length < 14 || !data.subarray(0, 8).equals(DISC.socialFeePda)) return null;
  const len = data.readUInt32LE(10);
  if (len === 0 || len > 20 || data.length < 14 + len) return null;
  const userId = data.subarray(14, 14 + len).toString('utf8');
  if (!/^[0-9A-Za-z_.-]{1,20}$/.test(userId)) return null;
  const want = new PublicKey(address);
  for (const off of [14 + len, 34]) {
    const tail = readTail(data, off);
    if (!tail) continue;
    if (socialVaultAddress(userId, tail.platform).equals(want)) {
      return { bump: data[8], version: data[9], userId, ...tail };
    }
  }
  return null;
}

/**
 * SharingConfig: bump u8, version u8, status u8 (0 paused, 1 active),
 * mint pubkey, admin pubkey, admin_revoked bool, shareholders vec<(pubkey, u16)>.
 * Works on a data slice as long as it covers the shareholders it lists.
 */
function decodeSharingConfig(data) {
  if (data.length < 80 || !data.subarray(0, 8).equals(DISC.sharingConfig)) return null;
  const count = data.readUInt32LE(76);
  if (count > 10) return null;
  const shareholders = [];
  for (let i = 0; i < count; i++) {
    const off = 80 + i * 34;
    if (data.length < off + 34) return null;
    shareholders.push({
      address: address(new PublicKey(data.subarray(off, off + 32))),
      shareBps: data.readUInt16LE(off + 32),
    });
  }
  return {
    version: data[9],
    active: data[10] === 1,
    mint: address(new PublicKey(data.subarray(11, 43))),
    admin: address(new PublicKey(data.subarray(43, 75))),
    adminRevoked: data[75] === 1,
    shareholders,
  };
}

const METAPLEX_PROGRAM = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

function metaplexAddress(mint) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('metadata'), METAPLEX_PROGRAM.toBuffer(), new PublicKey(mint).toBuffer()], METAPLEX_PROGRAM)[0];
}

function cleanText(v, max) {
  const t = String(v || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  return t ? [...t].slice(0, max).join('') : null;
}

/** Reads two consecutive Borsh strings (name, symbol) at `off`. */
function readNameSymbol(data, off) {
  const out = [];
  for (let i = 0; i < 2; i++) {
    if (data.length < off + 4) return null;
    const len = data.readUInt32LE(off);
    if (len > 256 || data.length < off + 4 + len) return null;
    out.push(data.subarray(off + 4, off + 4 + len).toString('utf8'));
    off += 4 + len;
  }
  return { name: cleanText(out[0], 48), symbol: cleanText(out[1], 16) };
}

/** The third string, after name and symbol: where the coin's metadata file lives. */
function readUri(data, off) {
  for (let i = 0; i < 3; i++) {
    if (data.length < off + 4) return null;
    const len = data.readUInt32LE(off);
    if (len > 512 || data.length < off + 4 + len) return null;
    if (i === 2) return cleanText(data.subarray(off + 4, off + 4 + len).toString('utf8'), 400);
    off += 4 + len;
  }
  return null;
}
function metaplexUri(data) { return data.length > 65 && data[0] === 4 ? readUri(data, 65) : null; }

/** Metaplex metadata account: key u8, update authority, mint, then name and symbol. */
function decodeMetaplexMetadata(data) {
  return data.length > 65 && data[0] === 4 ? readNameSymbol(data, 65) : null;
}

/** Token-2022 mint with the TokenMetadata extension (type 19) stored on the mint itself. */
function decodeToken2022Metadata(data) { const m = tokenMetadata(data); return m && readNameSymbol(m, 64); }
function token2022Uri(data) { const m = tokenMetadata(data); return m && readUri(m, 64); }
function tokenMetadata(data) {
  let off = 166; // 165-byte padded base + 1 byte account type
  while (data.length >= off + 4) {
    const type = data.readUInt16LE(off), len = data.readUInt16LE(off + 2);
    if (type === 0) return null;
    if (type === 19) return data.subarray(off + 4, off + 4 + len);
    off += 4 + len;
  }
  return null;
}

const PUMP_PROGRAM_ID = PUMP_PROGRAM.toBase58();
const WSOL = 'So11111111111111111111111111111111111111112';
const EVENT_TAG = Buffer.from([228, 69, 165, 46, 81, 203, 154, 29]); // Anchor's self-CPI event marker
const DISTRIBUTE_EVENT = Buffer.from([165, 55, 129, 112, 4, 179, 202, 40]);

/**
 * DistributeCreatorFeesEvent: timestamp i64, mint, bonding_curve, sharing_config, admin,
 * shareholders vec<(pubkey, u16)>, distributed u64, quote_mint (absent in older events, which were SOL only).
 */
function decodeDistributeEvent(data) {
  if (data.length < 160 || !data.subarray(0, 8).equals(EVENT_TAG) || !data.subarray(8, 16).equals(DISTRIBUTE_EVENT)) return null;
  const key = (off) => address(new PublicKey(data.subarray(off, off + 32)));
  const count = data.readUInt32LE(152);
  let off = 156;
  if (count > 10 || data.length < off + count * 34 + 8) return null;
  const shareholders = [];
  for (let i = 0; i < count; i++, off += 34) shareholders.push({ address: key(off), shareBps: data.readUInt16LE(off + 32) });
  const distributed = Number(data.readBigUInt64LE(off));
  const quote = data.length >= off + 40 ? key(off + 8) : WSOL;
  return { mint: key(24), shareholders, distributed, isSol: quote === WSOL || quote === '11111111111111111111111111111111' };
}

const PFEE_PROGRAM_ID = PFEE_PROGRAM.toBase58();
const CLAIMED_EVENT = Buffer.from([50, 18, 193, 65, 237, 210, 234, 236]);

/** SocialFeePdaClaimed: timestamp i64, user_id string, platform u8, vault, recipient, authority, amount u64, 5 x u64, quote_mint. */
function decodeClaimedEvent(data) {
  if (data.length < 28 || !data.subarray(0, 8).equals(EVENT_TAG) || !data.subarray(8, 16).equals(CLAIMED_EVENT)) return null;
  const len = data.readUInt32LE(24);
  const off = 28 + len + 1;
  if (len > 20 || data.length < off + 104) return null;
  const key = (o) => address(new PublicKey(data.subarray(o, o + 32)));
  const quoteAt = off + 104 + 32; // after claimable_before, lifetime_claimed, recipient balance before and after
  const quote = data.length >= quoteAt + 32 ? key(quoteAt) : WSOL;
  return {
    at: Number(data.readBigInt64LE(16)), vault: key(off), recipient: key(off + 32),
    amount: Number(data.readBigUInt64LE(off + 96)), isSol: quote === WSOL || quote === '11111111111111111111111111111111',
  };
}

const SHARING_CONFIG_SLICE = 80 + 34 * 10;

module.exports = {
  PFEE_PROGRAM, PUMP_PROGRAM, USDC_MINT, DISC, PLATFORM_GITHUB, SHARING_CONFIG_SLICE,
  address, PUMP_PROGRAM_ID, PFEE_PROGRAM_ID, WSOL, decodeClaimedEvent, decodeDistributeEvent, socialVaultAddress, sharingConfigAddress, creatorVaultAddress, ataAddress,
  decodeSocialFeePda, decodeSharingConfig, metaplexAddress, cleanText, decodeMetaplexMetadata, decodeToken2022Metadata, metaplexUri, token2022Uri,
};
