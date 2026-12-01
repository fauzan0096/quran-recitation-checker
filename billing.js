// © 2026 F A FS — Bayyin (بيّن). All rights reserved. Copying, redistribution
// or modification without written permission is not permitted (see LICENSE).

// Play Billing adapter.
//
// A Play-installed build can charge in two ways:
//  1. A native shell (Capacitor) that exposes `window.BayyinBilling`.
//  2. A Trusted Web Activity — the PWABuilder package. A TWA may not ship a native
//     bridge, so Chrome gives the page the Digital Goods API + Payment Request;
//     that is the only billing Play allows inside a TWA.
// A plain browser has neither, so `available()` is false there and the paywall says
// subscriptions are sold in the Play app.
//
// Nothing unlocks Premium on the strength of the payment sheet's word alone: what
// the page acts on is the list Play itself answers with for the account that paid
// (`listPurchases()`). That is also what catches a subscription that lapsed, was
// cancelled or refunded — the app follows the store down as well as up.

import {
  activate,
  cancel as deactivate,
  isPlayBuild,
  PLANS,
  premiumState,
  priceFor,
  saveStorePrices,
} from './premium.js';

// The product ids live in one place only (`premium.js` → PLANS), so the paywall
// and the store adapter can never end up naming different products.
const SKU = {
  monthly: PLANS.monthly.sku,
  yearly: PLANS.yearly.sku,
};

// The developer-determined offer created in Play Console. Its *token* (not this
// id) is what a purchase sheet needs, and only a native Billing library can get
// one; see offerTokenOf() and the note in PLAY-CONSOLE-STEPS.md.
const OFFER_ID = 'bayyin-launch';

const DIGITAL_GOODS = 'https://play.google.com/billing';
const MANAGE_URL = 'https://play.google.com/store/account/subscriptions';

// Optional second check, a small Cloudflare Worker that asks Google's Play
// Developer API about the token:
//   POST { token, sku } -> { ok: true }
// It stays empty for now: Play's own list is the check. A tampered page is the
// only thing a server would add, and it can be switched on later without the app
// changing anywhere else.
const VERIFY_URL = '';

function bridge() {
  const api = window.BayyinBilling;
  return api && typeof api.purchase === 'function' ? api : null;
}

/**
 * The Play offer token for `bayyin-launch`, asked from a native bridge.
 *
 * The bridge may expose `offers(sku)` returning a JSON list (or a promise of
 * one): [{ offerId | id, offerToken | token }]. An empty string means "no offer
 * known", and the purchase then goes through as the base plan.
 */
async function offerTokenFromBridge(api, sku) {
  if (typeof api.offers !== 'function') return '';
  let list = null;
  try {
    list = await api.offers(sku);
  } catch (error) {
    return '';
  }
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch (error) {
      return '';
    }
  }
  if (!Array.isArray(list)) return '';
  const wanted = list.find(
    (entry) => entry && (entry.offerId === OFFER_ID || entry.id === OFFER_ID)
  );
  const chosen = wanted || (list.length === 1 ? list[0] : null);
  if (!chosen) return '';
  return String(chosen.offerToken || chosen.token || '');
}

let goodsService = null;

async function goods() {
  if (goodsService) return goodsService;
  if (typeof window.getDigitalGoodsService !== 'function') return null;
  try {
    goodsService = await window.getDigitalGoodsService(DIGITAL_GOODS);
  } catch (error) {
    goodsService = null;
  }
  return goodsService;
}

/**
 * Ask a server about a purchase token, when one is configured. Without a server
 * Play's own list is the check, so a token Play handed out counts.
 */
async function verified(token, sku) {
  if (!VERIFY_URL) return Boolean(token);
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, sku }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok);
  } catch (error) {
    return false;
  }
}

// `isPlayBuild()` remembers the TWA once it has been seen. The referrer can be
// lost on a later navigation inside the app, and without this the paywall then
// told a Play-installed app that subscriptions were not available at all.
export function available() {
  return Boolean(bridge()) || isPlayBuild();
}

export function manageAvailable() {
  return available();
}

/** { currency, value, amount } from a Digital Goods item, or null. */
function priceRecord(item) {
  const price = item && item.price;
  if (!price) return null;
  const currency = String(price.currency || '').toUpperCase();
  const value = String(price.value === undefined || price.value === null ? '' : price.value);
  const amount = Number(value);
  if (!currency || !isFinite(amount) || amount <= 0) return null;
  return { currency, value, amount };
}

/**
 * The total the payment sheet is handed when Play returned no item details: the
 * app's own table for this region (premium.js). Play's sheet looks the product
 * up itself and shows its own price, so this only has to be a valid amount.
 */
function ownPrice(planId) {
  try {
    const price = priceFor(planId);
    const amount = Number(price && price.amount);
    if (!price || !price.currency || !isFinite(amount) || amount <= 0) return null;
    return { currency: String(price.currency), value: String(price.amount), amount };
  } catch (error) {
    return null;
  }
}

/** Keep the prices Play quoted, so the paywall shows what it will charge. */
function rememberPrices(items) {
  const map = {};
  for (const item of items || []) {
    const sku = foundSku(item && item.itemId);
    const record = priceRecord(item);
    if (!record) continue;
    if (sku === SKU.monthly) map.monthly = record;
    else if (sku === SKU.yearly) map.yearly = record;
  }
  saveStorePrices(map);
}

// The service and the item details are read once, when the app opens, so a tap on
// a plan goes straight to `PaymentRequest.show()`. Chrome opens the Play sheet
// only while the tap still counts as a user gesture, so a fresh getDetails()
// round trip on the click is exactly what loses it.
const DETAIL_TTL = 5 * 60 * 1000;
let detailCache = { at: 0, items: [] };

async function details(service, force = false) {
  if (!force && detailCache.items.length && Date.now() - detailCache.at < DETAIL_TTL) {
    return detailCache.items;
  }
  // One product at a time: `getDetails([a, b])` gives up on the whole list when
  // Play does not know one of the ids, and that made both plans unusable. Asked
  // separately, a single wrong id only takes its own plan down.
  const items = [];
  for (const sku of [SKU.monthly, SKU.yearly]) {
    if (!sku) continue;
    try {
      const list = await service.getDetails([sku]);
      if (Array.isArray(list)) items.push(...list);
    } catch (error) {
      /* ask for the other plan */
    }
  }
  if (items.length) detailCache = { at: Date.now(), items };
  rememberPrices(items);
  return items.length ? items : detailCache.items;
}

/** Read Play's own prices for both plans (warmed at launch, cached for the paywall). */
export async function refreshPrices() {
  const service = await goods();
  if (!service) return false;
  return (await details(service, true)).length > 0;
}

/** A failure as the browser described it: `name` and `message` reach the screen. */
function failure(reason, error) {
  const out = { ok: false, reason };
  if (error) {
    out.name = (error && error.name) || '';
    out.message = (error && error.message) || String(error);
  }
  return out;
}

async function purchases(service) {
  try {
    const list = await service.listPurchases();
    return { ok: true, items: Array.isArray(list) ? list : [] };
  } catch (error) {
    return { ok: false, items: [] };
  }
}

/** The purchase to act on: the plan asked for first, then any of the two. */
function pick(items, sku) {
  const wanted = [sku, SKU.monthly, SKU.yearly];
  for (const id of wanted) {
    if (!id) continue;
    const found = (items || []).find((item) => foundSku(item && item.itemId) === id);
    if (found) return found;
  }
  return null;
}

function planOf(item) {
  return foundSku(item && item.itemId) === SKU.yearly ? 'yearly' : 'monthly';
}

/**
 * Acknowledge the purchase so Play does not refund it. Chrome takes 'repeatable'
 * for a subscription; 'onetime' is tried too, since that is what some versions
 * of the API expect. An already-acknowledged token fails both, and that is fine.
 */
async function acknowledge(service, token) {
  if (!token || typeof service.acknowledge !== 'function') return;
  for (const type of ['repeatable', 'onetime']) {
    try {
      await service.acknowledge(token, type);
      return;
    } catch (error) {
      /* try the other type */
    }
  }
}

/**
 * Turn what Play reports into the app's state. The store's list is the check: a
 * purchase unlocks Premium only when Play names it for this account; a token
 * Play's payment sheet handed back is accepted when the list has not caught up
 * yet, since it is Play's own receipt for the same purchase.
 */
async function settle(service, sku, token) {
  const list = await purchases(service);
  const found = list.ok ? pick(list.items, sku) : null;
  const receipt = found ? found.purchaseToken : token;

  if (!receipt) {
    return failure(
      list.ok ? 'noreceipt' : 'listfailed',
      new Error(list.ok ? `Play lists no purchase for ${sku}` : 'listPurchases() failed')
    );
  }
  if (!(await verified(receipt, found ? found.itemId : sku))) {
    return failure('unverified', new Error('Play did not confirm this purchase token'));
  }

  await acknowledge(service, receipt);
  const plan = found ? planOf(found) : sku === SKU.yearly ? 'yearly' : 'monthly';
  activate(plan);
  return { ok: true, plan };
}

export async function buy(planId) {
  const sku = SKU[planId];
  if (!sku) return { ok: false, reason: 'unavailable' };

  const api = bridge();
  if (api) {
    try {
      // The native bridge can list the offers of a subscription (the Digital
      // Goods API cannot). The token of `bayyin-launch` is what makes Play show
      // the offer in its sheet; without it Play sells the base plan.
      const token = await offerTokenFromBridge(api, sku);
      const result = await api.purchase(sku, token);
      if (result && result.ok) {
        activate(planId);
        return { ok: true, plan: planId };
      }
      return { ok: false, reason: (result && result.error) || 'cancelled' };    } catch (error) {
      return { ok: false, reason: error && error.message ? error.message : 'error' };
    }
  }

  const service = await goods();
  if (!service) return failure('noservice', new Error('Digital Goods service is not available'));
  if (typeof PaymentRequest !== 'function') {
    return failure('nopaymentrequest', new Error('PaymentRequest is not available'));
  }

  const items = await details(service);
  const item = items.find((entry) => foundSku(entry && entry.itemId) === sku);

  // Missing item details must not end the purchase: Play's sheet looks the
  // product up itself, and the total below is only what the sheet is handed. The
  // price printed on the plan card stays Play's own, and the sheet names the
  // money it charges.
  const total = (item && priceRecord(item)) || ownPrice(planId);
  if (!total) return failure('noproduct', new Error(`getDetails() returned no item for ${sku}`));

  // A subscription offer (the launch offer, `bayyin-launch`) is only shown by
  // Play when its offer token is handed to the payment sheet. The Digital Goods
  // API does not expose offers today, so the token is empty and Play shows the
  // base plan; the offer id goes along too, for a bridge or a newer API that
  // reads it.
  const offer = offerTokenOf(item);
  const data = offer ? { sku, offerToken: offer, offerId: OFFER_ID } : { sku, offerId: OFFER_ID };

  let request;
  try {
    request = new PaymentRequest(
      [{ supportedMethods: DIGITAL_GOODS, data }],
      {
        total: {
          label: (item && item.title) || 'Bayyin Premium',
          amount: { currency: total.currency, value: total.value },
        },
      }
    );
  } catch (error) {
    return failure('request', error);
  }

  let token = '';
  try {
    const response = await request.show();
    token =
      response && response.details && response.details.purchaseToken
        ? String(response.details.purchaseToken)
        : '';
    try {
      await response.complete('success');
    } catch (error) {
      /* already completed */
    }
  } catch (error) {
    if (error && error.name === 'AbortError') return failure('cancelled', error);
    // Chrome opens the Play sheet only while the tap that asked for it still
    // counts. When a slow store round trip used that tap up, the sheet never
    // opens and the error says nothing useful; say "tap again" instead, because
    // the store is warm now and the next tap goes straight to the sheet.
    if (error && error.name === 'NotAllowedError') return failure('gesture', error);
    return failure('show', error);
  }

  return settle(service, sku, token);
}

export async function restore() {
  const api = bridge();
  if (api && typeof api.restore === 'function') {
    try {
      const result = await api.restore();
      if (result && result.ok && result.sku) {
        const plan = String(result.sku).includes('yearly') ? 'yearly' : 'monthly';
        activate(plan);
        return { ok: true, plan };
      }
      return { ok: false, reason: 'none' };
    } catch (error) {
      return { ok: false, reason: error && error.message ? error.message : 'error' };
    }
  }

  const service = await goods();
  if (!service) return failure('noservice', new Error('Digital Goods service is not available'));

  // Prices as Play has them now, even for someone who never bought anything.
  await details(service, true);

  const list = await purchases(service);
  if (!list.ok) return failure('listfailed', new Error('listPurchases() failed'));

  const found = pick(list.items, '');
  if (found) {
    if (!(await verified(found.purchaseToken, found.itemId))) {
      return failure('unverified', new Error('Play did not confirm this purchase token'));
    }
    await acknowledge(service, found.purchaseToken);
    const plan = planOf(found);
    activate(plan);
    return { ok: true, plan };
  }

  // Play answers for the account that paid: nothing listed means the
  // subscription lapsed, was cancelled or refunded, so Premium follows it down.
  // A gift runs on its own clock and `cancel()` leaves it alone.
  const state = premiumState();
  if (state.planId && state.planId !== 'gift') deactivate();

  return { ok: false, reason: 'none' };
}

/**
 * The offer token for a subscription-offer id, when the store hands one out.
 * `bayyin-launch` (the developer-determined offer) is an *id*, not a token: the
 * token is the long value Play generates, and only that opens the offer in the
 * purchase sheet.
 */
function offerTokenOf(item) {
  if (!item) return '';
  const direct = item.offerToken || item.selectedOfferToken || '';
  if (direct) return String(direct);

  const offers = Array.isArray(item.offers) ? item.offers : [];
  if (!offers.length) return '';
  const wanted = offers.find(
    (entry) => entry && (entry.offerId === OFFER_ID || entry.id === OFFER_ID)
  );
  const chosen = wanted || offers[0];
  return String(chosen.offerToken || chosen.token || '');
}

/** A base plan id comes back as "bayyin_premium" or "bayyin_premium:monthly". */
function foundSku(itemId) {
  return String(itemId || '').split(':')[0];
}

/**
 * Warm the store before anything is tapped: the service and both products are
 * asked for once at launch, so a tap on a plan goes straight to Play's sheet
 * inside the same gesture (a round trip on the tap is what loses it).
 */
export async function warmUp() {
  const service = await goods();
  if (!service) return false;
  const items = await details(service, true);
  return items.length > 0;
}

/**
 * What the store looks like from here, in one line, for a purchase that failed.
 * It is printed under the error on the paywall, so a tester's screenshot names
 * the cause: no Play build, no Digital Goods service, no products, no purchases.
 */
export async function diagnostics() {
  const out = [];
  out.push(isPlayBuild() ? 'play=1' : 'play=0');
  let referrer = '';
  try {
    referrer = String(document.referrer || '');
  } catch (error) {
    referrer = '';
  }
  out.push(`ref=${referrer ? referrer.slice(0, 32) : '-'}`);
  out.push(typeof window.getDigitalGoodsService === 'function' ? 'dg=1' : 'dg=0');
  out.push(bridge() ? 'bridge=1' : 'bridge=0');
  const service = await goods();
  out.push(service ? 'svc=1' : 'svc=0');
  if (service) {
    const list = await purchases(service);
    out.push(list.ok ? `own=${list.items.length}` : 'own=fail');
    const items = await details(service, true);
    out.push(
      items.length
        ? `items=${items.map((entry) => foundSku(entry && entry.itemId)).join(',')}`
        : 'items=0'
    );
  }
  return out.join(' ');
}

export function manage() {
  const api = bridge();
  if (api && typeof api.manage === 'function') {
    try {
      api.manage();
      return true;
    } catch (error) {
      return false;
    }
  }
  try {
    window.open(MANAGE_URL, '_blank');
    return true;
  } catch (error) {
    return false;
  }
}
