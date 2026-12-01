'use strict';
/**
 * The checks every order passes before any broker is asked, whichever broker it is: the simulator, Alpaca's paper
 * account or, later, Schwab. They are the owner's own limits, kept under the store key "broker-settings".
 *
 *  - trading is off until the owner turns it on, and the switch turns it off again at once;
 *  - limit orders only, whole shares, good for the day;
 *  - no single buy above `maxOrderDollars`, no more than `maxDayDollars` of buys in one day (the owner, 2026-11-30:
 *    the limits are on what is spent; a sale spends nothing and does not count toward the day);
 *  - no buy above the account's cash that is not already set aside for buys still waiting;
 *  - when `allowedSymbols` is not empty, only those symbols;
 *  - never sell more shares than are held, less the sales still waiting (no short selling).
 *
 * An order is only ever placed by the owner pressing Confirm in the page: nothing here places one on its own.
 */
const SYMBOL = /^[A-Z][A-Z0-9.]{0,9}$/;
const SIDES = new Set(['buy', 'sell']);
const MODES = new Set(['sim', 'alpaca-paper']);

const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  mode: 'sim',
  maxOrderDollars: 1000,
  maxDayDollars: 2000,
  allowedSymbols: [],
});

const isMoney = n => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * The states in which a broker is done with an order. In every other one the order can still fill, so it is waiting:
 * Alpaca also reports pending_new, accepted_for_bidding, held, pending_cancel, pending_replace and more, and an order
 * read as "not waiting" in one of them would be offered again and its cash counted as free.
 */
const DONE = new Set(['filled', 'canceled', 'expired', 'rejected', 'replaced', 'done_for_day']);
const orderIsOpen = order => !!order && !DONE.has(order.status);

/** The settings kept, with what is missing or not acceptable replaced by the defaults. */
function settingsFrom(kept) {
  const s = kept && typeof kept === 'object' ? kept : {};
  return {
    enabled: s.enabled === true,
    mode: MODES.has(s.mode) ? s.mode : DEFAULT_SETTINGS.mode,
    maxOrderDollars: isMoney(s.maxOrderDollars) ? s.maxOrderDollars : DEFAULT_SETTINGS.maxOrderDollars,
    maxDayDollars: isMoney(s.maxDayDollars) ? s.maxDayDollars : DEFAULT_SETTINGS.maxDayDollars,
    allowedSymbols: Array.isArray(s.allowedSymbols)
      ? [...new Set(s.allowedSymbols.map(it => String(it).trim().toUpperCase()).filter(it => SYMBOL.test(it)))]
      : [],
  };
}

/** A change to the settings the page sent, checked: {ok, change} or {ok: false, error}. */
function settingsChangeFrom(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {ok: false, error: 'Send the settings as an object.'};
  }
  const change = {};
  if ('enabled' in body) {
    if (typeof body.enabled !== 'boolean') return {ok: false, error: 'enabled is true or false.'};
    change.enabled = body.enabled;
  }
  if ('mode' in body) {
    if (!MODES.has(body.mode)) return {ok: false, error: `mode is one of: ${[...MODES].join(', ')}.`};
    change.mode = body.mode;
  }
  for (const key of ['maxOrderDollars', 'maxDayDollars']) {
    if (key in body) {
      if (!isMoney(body[key])) return {ok: false, error: `${key} is an amount above zero.`};
      change[key] = body[key];
    }
  }
  if ('allowedSymbols' in body) {
    if (!Array.isArray(body.allowedSymbols)) return {ok: false, error: 'allowedSymbols is a list.'};
    change.allowedSymbols = settingsFrom({allowedSymbols: body.allowedSymbols}).allowedSymbols;
  }
  return {ok: true, change};
}

/** The order the page sent, checked for its shape only: {ok, order} or {ok: false, error}. */
function orderFrom(body) {
  const b = body && typeof body === 'object' ? body : {};
  const symbol = String(b.symbol ?? '').trim().toUpperCase();
  if (!SYMBOL.test(symbol)) return {ok: false, error: 'Not a symbol.'};
  if (!SIDES.has(b.side)) return {ok: false, error: 'side is buy or sell.'};
  if (!Number.isInteger(b.qty) || b.qty <= 0 || b.qty > 100_000) return {ok: false, error: 'qty is a whole number of shares above zero.'};
  if (!isMoney(b.limitPrice) || b.limitPrice > 1_000_000) return {ok: false, error: 'limitPrice is a price above zero.'};
  const limitPrice = Math.round(b.limitPrice * 100) / 100;
  return {ok: true, order: {symbol, side: b.side, qty: b.qty, type: 'limit', timeInForce: 'day', limitPrice}};
}

/**
 * Whether the owner's limits allow the order: {ok: true} or {ok: false, reasons: [...]}.
 * @param spentToday  dollars of buys already placed today
 * @param heldQty     shares of the symbol held now, less the sales of it still waiting
 * @param cashFree    the account's cash less the buys still waiting; not checked when not given
 */
function checkOrder(order, settings, {spentToday = 0, heldQty = 0, cashFree} = {}) {
  const reasons = [];
  const dollars = order.qty * order.limitPrice;
  if (!settings.enabled) reasons.push('Trading is turned off.');
  if (settings.allowedSymbols.length && !settings.allowedSymbols.includes(order.symbol)) {
    reasons.push(`${order.symbol} is not on your list of allowed symbols.`);
  }
  if (order.side === 'buy') {
    if (dollars > settings.maxOrderDollars) {
      reasons.push(`The order is $${dollars.toFixed(2)}, above your limit of $${settings.maxOrderDollars} for one order.`);
    }
    if (spentToday + dollars > settings.maxDayDollars) {
      reasons.push(`With $${spentToday.toFixed(2)} already today it would pass your limit of $${settings.maxDayDollars} a day.`);
    }
    if (typeof cashFree === 'number' && dollars > cashFree + 1e-9) {
      reasons.push(`The order is $${dollars.toFixed(2)}, more than the $${Math.max(0, cashFree).toFixed(2)} of cash not already set aside for waiting orders.`);
    }
  }
  if (order.side === 'sell' && order.qty > heldQty) {
    reasons.push(`You hold ${heldQty} shares of ${order.symbol}: you can't sell ${order.qty}.`);
  }
  return reasons.length ? {ok: false, reasons, dollars} : {ok: true, dollars};
}

module.exports = {DEFAULT_SETTINGS, settingsFrom, settingsChangeFrom, orderFrom, checkOrder, orderIsOpen};
