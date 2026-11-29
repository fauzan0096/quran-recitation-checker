// © 2026 F A FS — Bayyin (بيّن). All rights reserved. Copying, redistribution
// or modification without written permission is not permitted (see LICENSE).

// Gift codes: Premium for the people the owner chooses, without Play Billing.
//
// A code is  BAYYIN-ddd-NNNN-CCCCCCCC:
//   ddd       days of Premium (000 = for good)
//   NNNN      a random part
//   CCCCCCCC  a signature made with a secret that is NOT in this app
//
// The secret lives only in our Worker (`GIFT_KEY`, an environment variable or a KV
// entry — see worker/README.md). That is the whole point: this file is public, so a
// key written here would let anybody mint a code. A code is therefore checked at
// the Worker, which needs the internet that one time; after that the grant is kept
// on the phone and works offline.
//
// The owner makes codes by typing the owner passphrase (`GIFT_OWNER`, also never in
// this app): it goes to the Worker, which answers with a code. Nothing the owner
// types is kept on the phone.

import { config } from './push.js';

const KEY = 'tc.gift';

const PREFIX = 'BAYYIN';
// Crockford-style base 32: no I, L, O, U, so a code cannot be misread.
const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DAYS_LEN = 3;
const NONCE_LEN = 4;
const CHECK_LEN = 8;

function normalize(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function isBase32(text) {
  for (const char of text) if (ALPH.indexOf(char) < 0) return false;
  return true;
}

function save(entry) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...entry, at: Date.now() }));
  } catch (error) {
    /* private mode: the code still works for this session */
  }
}

/** The gift on this phone: { active, lifetime, days, until, code }. */
export function giftState() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (error) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') {
    return { active: false, lifetime: false, days: 0, until: 0, code: '' };
  }
  const lifetime = raw.lifetime === true;
  const until = Number(raw.until) || 0;
  return {
    active: lifetime || until > Date.now(),
    lifetime,
    days: Number(raw.days) || 0,
    until,
    code: String(raw.code || ''),
  };
}

/** One request to the Worker. `reason` is the Worker's own error word. */
async function post(path, payload) {
  const { endpoint } = config();
  if (!endpoint) return { ok: false, reason: 'offline' };

  let response = null;
  try {
    response = await fetch(`${endpoint}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    return { ok: false, reason: 'offline' };
  }

  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    data = {};
  }
  if (!response.ok || !data || !data.ok) {
    return { ok: false, reason: (data && data.error) || 'bad' };
  }
  return { ok: true, ...data };
}

/**
 * Type a code. Returns
 * { ok: true, lifetime, days } or { ok: false, reason } where reason is one of
 * 'empty' | 'format' | 'bad' | 'offline' | 'gift not configured'.
 */
export async function redeemGift(text) {
  const plain = normalize(text);
  if (!plain) return { ok: false, reason: 'empty' };

  const expected = PREFIX.length + DAYS_LEN + NONCE_LEN + CHECK_LEN;
  if (!plain.startsWith(PREFIX) || plain.length !== expected) {
    return { ok: false, reason: 'format' };
  }

  const body = plain.slice(PREFIX.length);
  const dayCode = body.slice(0, DAYS_LEN);
  const nonce = body.slice(DAYS_LEN, DAYS_LEN + NONCE_LEN);
  const written = body.slice(DAYS_LEN + NONCE_LEN);
  if (!/^\d{3}$/.test(dayCode) || !isBase32(nonce) || !isBase32(written)) {
    return { ok: false, reason: 'format' };
  }

  const answer = await post('/gift', { code: plain });
  if (!answer.ok) return { ok: false, reason: answer.reason };

  const days = Math.max(0, Math.min(999, Number(answer.days) || 0));
  save({
    code: plain,
    days,
    until: days ? Date.now() + days * 86400000 : 0,
    lifetime: days === 0,
  });
  return { ok: true, lifetime: days === 0, days };
}

/**
 * Make one code with the owner passphrase. Returns
 * { ok: true, code, days } or { ok: false, reason } where reason is one of
 * 'offline' | 'owner' (passphrase wrong) | 'gift not configured'.
 */
export async function makeGiftCode(days, owner) {
  const answer = await post('/gift/make', { days, owner: String(owner || '') });
  if (!answer.ok) return { ok: false, reason: answer.reason };
  return { ok: true, code: String(answer.code || ''), days: Number(answer.days) || 0 };
}

/** Drop the gift from this phone (Settings/testing). */
export function clearGift() {
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    /* ignore */
  }
}
