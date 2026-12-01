'use strict';
/**
 * The owner's practice account at Alpaca as one of their portfolios: "Alpaca (practice)".
 *
 * Alpaca keeps that account's record. The server copies it into the saved portfolios (`copyOf`), and puts the copy
 * back over whatever the page sends for it (`guardBook`): the page saves the whole book on every click and keeps its
 * own copy in the browser, which has undone a write of the server's before.
 *
 * On that portfolio the broker owns the cash, the holdings and the week's buys; the owner keeps the settings they
 * can change on any portfolio (the limit for a loss on one stock, the share kept outside stocks, the level for taking
 * a profit, the loss budget of a purchase). It counts no other portfolio and no other portfolio counts it: it is
 * money that is not real.
 *
 * Pure: no storage, no network.
 */
const {localDay} = require('../store/day');
const {orderIsOpen} = require('./rails');

const ACCOUNT_ID = 'alpaca-paper';
const ACCOUNT_NAME = 'Alpaca (practice)';
/** The store key of the last copy: what the guard puts back. */
const COPY_KEY = 'broker-portfolio';
/** The settings of a portfolio that are the owner's to change, on this one too. */
const OWNERS = ['lossBudgetPercent', 'reservePercent', 'takeProfitPercent', 'planBudgetPercent'];

const DAY_MS = 86_400_000;
const cents = n => Math.round(n * 100) / 100;
/**
 * What is left of an order still waiting: its shares not yet filled. None for an order without a share count (one
 * placed at Alpaca itself by its dollars): it must not turn the cash into no number.
 */
const left = order => Number.isFinite(order.qty) ? Math.max(0, order.qty - (order.filledQty ?? 0)) : 0;
const isOpen = orderIsOpen;
/** The dollars a waiting buy still has a claim on; nothing for an order without a price limit (placed elsewhere). */
const promisedBy = order => order.limitPrice > 0 ? left(order) * order.limitPrice : 0;
const dayOf = time => localDay(new Date(time));
/**
 * The US trading day a fill belongs to: its calendar day in New York. A holding's day is set beside the market's
 * daily closes, which are stamped with that day; the server's own day would be the next one for a late fill on a
 * server east of New York.
 */
const tradingDayOf = time => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(time));

/**
 * The day a holding's money went in, from Alpaca's fills: the lots still held (a sale takes from the oldest), their
 * days averaged by what each cost, as the page does for a purchase added to a holding. Undefined when the fills do not
 * account for every share held (Alpaca gives the last 100 orders): a holding without a day, like one from a statement.
 */
function dayHeld(symbol, shares, orders) {
  const fills = orders
    .filter(o => o.symbol === symbol && o.filledQty > 0 && o.filledPrice > 0 && (o.filledAt || o.createdAt))
    .sort((a, b) => Date.parse(a.filledAt || a.createdAt) - Date.parse(b.filledAt || b.createdAt));
  const lots = [];
  for (const fill of fills) {
    if (fill.side === 'buy') {
      lots.push({shares: fill.filledQty, price: fill.filledPrice, day: tradingDayOf(fill.filledAt || fill.createdAt)});
      continue;
    }
    let sold = fill.filledQty;
    while (sold > 1e-9 && lots.length) {
      const taken = Math.min(sold, lots[0].shares);
      lots[0].shares -= taken;
      sold -= taken;
      if (lots[0].shares <= 1e-9) lots.shift();
    }
  }
  const held = lots.reduce((sum, lot) => sum + lot.shares, 0);
  const cost = lots.reduce((sum, lot) => sum + lot.shares * lot.price, 0);
  if (!lots.length || Math.abs(held - shares) > 1e-6 || !(cost > 0)) return undefined;
  const average = lots.reduce((sum, lot) => sum + Date.parse(lot.day) / DAY_MS * lot.shares * lot.price, 0) / cost;
  return new Date(Math.round(average) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * This week's buys, as "Bought more" records them on the owner's other portfolios, so that "This week's buy" does not
 * propose the same purchase again: a buy still waiting at its whole size, a filled one (or the filled part of one that
 * was canceled) at what it cost. A buy canceled, expired or refused with nothing filled is no purchase.
 *
 * What was sold again in the same week is taken off the week's buys of that stock, the oldest first: a stock bought
 * and sold within the week went on counting as this week's buy, with its bad case taken from the loss budget, while
 * nothing of it was held.
 */
function weekBuysOf(orders, now) {
  const from = localDay(new Date(now.getTime() - 6 * DAY_MS));
  const inWeek = o => !!o.createdAt && dayOf(o.createdAt) >= from;
  const sold = {};
  for (const o of orders) {
    if (o.side === 'sell' && inWeek(o) && o.filledQty > 0) {
      sold[o.symbol] = (sold[o.symbol] ?? 0) + o.filledQty;
    }
  }
  const buys = orders.filter(o => o.side === 'buy' && inWeek(o));
  // What was sold is taken from the oldest buy first; the buys are then said in the order they were given.
  const goneOf = new Map();
  [...buys].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).forEach(o => {
    const gone = Math.min(o.filledQty ?? 0, sold[o.symbol] ?? 0);
    sold[o.symbol] = (sold[o.symbol] ?? 0) - gone;
    goneOf.set(o, gone);
  });
  return buys
    .map(o => {
      const filled = o.filledQty ?? 0;
      const gone = goneOf.get(o) ?? 0;
      const waits = isOpen(o) && Number.isFinite(o.qty) && o.limitPrice > 0;
      // An open order: what waits at its price limit, and what of it has filled and is still held at what it cost.
      const dollars = waits ? left(o) * o.limitPrice + (filled - gone) * (o.filledPrice ?? o.limitPrice) : (filled - gone) * (o.filledPrice ?? 0);
      return {symbol: o.symbol, dollars: cents(dollars), day: dayOf(o.createdAt)};
    })
    .filter(buy => buy.dollars > 0);
}

/**
 * Alpaca's account as a portfolio. Its cash is the account's less the buys still waiting, so the plan sizes from money
 * not already promised; never below zero (the page reads no portfolio with less). What those buys set aside is said
 * beside it (`broker.setAside`): without it the page would call the account worth that much less while they wait.
 * @param account    {cash}
 * @param positions  [{symbol, qty, avgPrice}]
 * @param orders     the adapter's orders, any order
 * @param now        a Date: when the copy is made
 */
function copyOf({account, positions, orders, now}) {
  const promised = orders.filter(o => isOpen(o) && o.side === 'buy').reduce((sum, o) => sum + promisedBy(o), 0);
  const held = {};
  for (const p of positions) {
    if (!(p.qty > 0) || !(p.avgPrice > 0)) continue;
    const day = dayHeld(p.symbol, p.qty, orders);
    held[p.symbol] = {symbol: p.symbol, shares: p.qty, price: p.avgPrice, ...(day ? {day} : {})};
  }
  const weekBuys = weekBuysOf(orders, now);
  return {
    v: 1, id: ACCOUNT_ID, name: ACCOUNT_NAME,
    // Never more than the cash there is: buys placed elsewhere on borrowed money would otherwise be counted into what
    // the account is worth on top of all of its cash.
    broker: {name: ACCOUNT_ID, syncedAt: now.toISOString(), ...(promised > 0 ? {setAside: cents(Math.min(promised, Math.max(0, account.cash)))} : {})},
    cash: Math.max(0, cents(account.cash - promised)), positions: held, ...(weekBuys.length ? {weekBuys} : {}),
  };
}

/** The orders still waiting at Alpaca, the newest first: what a row shows in place of its button. */
function waitingOf(orders) {
  return orders.filter(isOpen)
    .sort((a, b) => Date.parse(b.createdAt ?? 0) - Date.parse(a.createdAt ?? 0))
    .map(o => ({id: o.id, symbol: o.symbol, side: o.side, qty: o.qty, limitPrice: o.limitPrice, filledQty: o.filledQty ?? 0}));
}

/**
 * The book as it may be saved: Alpaca's portfolio in it is the copy (with the owner's own settings kept), whatever was
 * sent for it; it is added when the book lacks it; and no other portfolio counts it. The book given is not changed.
 * Left alone without a copy (no sync yet), or when what was sent is not a book: the store says what is wrong with it.
 * @param before  the portfolio as it is stored now: when the book sent lacks it (an older tab, an imported file), the
 *                owner's own settings on it are taken from there, so that they are not lost with it
 */
function guardBook(book, copy, before) {
  if (!copy || !book || typeof book !== 'object' || book.v !== 2 || !Array.isArray(book.portfolios)) return book;
  const kept = sent => {
    const guarded = {...copy};
    for (const key of OWNERS) {
      if (sent[key] !== undefined) guarded[key] = sent[key];
    }
    return guarded;
  };
  const others = p => {
    if (!Array.isArray(p?.countWith) || !p.countWith.includes(ACCOUNT_ID)) return p;
    const {countWith, ...rest} = p;
    const still = countWith.filter(id => id !== ACCOUNT_ID);
    return still.length ? {...rest, countWith: still} : rest;
  };
  const has = book.portfolios.some(p => p?.id === ACCOUNT_ID);
  const portfolios = book.portfolios.map(p => p?.id === ACCOUNT_ID ? kept(p) : others(p));
  return {...book, portfolios: has ? portfolios : [...portfolios, before ? kept(before) : {...copy}]};
}

module.exports = {ACCOUNT_ID, ACCOUNT_NAME, COPY_KEY, copyOf, waitingOf, guardBook};
