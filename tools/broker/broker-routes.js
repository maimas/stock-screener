'use strict';
/**
 * Trading from the page, served by the store's own server, so the same checks on who is asking apply (this computer
 * only, no other site).
 *
 *   GET   /broker                  the settings, which brokers can be used, and the chosen one's account, positions
 *                                  and orders
 *   PATCH /broker/settings         changes the owner's limits or the switch ({enabled, mode, maxOrderDollars, ...})
 *   POST  /broker/preview          {symbol, side, qty, limitPrice}: what the order would cost and whether the limits
 *                                  allow it; when they do, a token for placing it, good for two minutes and once
 *   POST  /broker/orders           {token, confirm: true}: places the previewed order. Only the Confirm button sends it
 *   POST  /broker/orders/cancel    {id}: cancels an open order
 *   POST  /broker/prices           {prices: {SYMBOL: price}}: the prices the page shows, for the simulator's fills
 *   POST  /broker/sim/reset        {cash?}: starts the simulator's paper account again
 *
 * Each order placed and each answer of the broker is written to the store key "broker-log", by day.
 * Nothing here places an order on its own: an order needs a preview, then the owner's confirmation.
 */
const {randomUUID} = require('node:crypto');
const {send, receive} = require('../store/store-server');
const {localDay} = require('../store/day');
const {settingsFrom, settingsChangeFrom, orderFrom, checkOrder, orderIsOpen} = require('./rails');

const SETTINGS = 'broker-settings';
const LOG = 'broker-log';
const ROUTE = '/broker';
const PREVIEW_MS = 120_000;

/**
 * @param storage  the store's storage
 * @param brokers  {sim, 'alpaca-paper'}: the adapters, by the name the settings use
 */
function brokerRoutes({storage, brokers, now = () => new Date(), log = console, token = randomUUID}) {
  const previews = new Map();                       // token -> {order, mode, until}

  const settings = async () => settingsFrom((await storage.read(SETTINGS)).value);
  const today = async () => {
    const day = (await storage.read(LOG)).value?.days?.[localDay(now())];
    return Array.isArray(day) ? day : [];
  };
  // The day's total is what was spent: placed buys. A sale spends nothing (the owner, 2026-11-30). A buy that was
  // cancelled spent nothing either: it counted on, so an order placed and taken back still used up "Most per day".
  // (What had filled of an order before it was cancelled is not known here and is not counted.)
  const spentToday = async () => {
    const day = await today();
    const cancelled = new Set(day.filter(e => e.canceled && e.ok).map(e => e.canceled));
    return day.filter(e => e.placed && e.order?.side === 'buy' && !cancelled.has(e.id)).reduce((sum, e) => sum + e.dollars, 0);
  };
  const note = async entry => {
    const day = localDay(now());
    await storage.merge(LOG, {days: {[day]: [...(await today()), {at: now().toISOString(), ...entry}]}});
  };
  /** What is left of an order still waiting: its shares not yet filled; none for an order without a share count. */
  const left = order => Number.isFinite(order.qty) ? Math.max(0, order.qty - (order.filledQty ?? 0)) : 0;
  const waiting = async (broker, side) => (await broker.orders()).filter(o => orderIsOpen(o) && o.side === side);
  /** The shares of a symbol that can still be sold: those held, less the sales of it still waiting. */
  const heldQty = async (broker, symbol) => {
    const held = (await broker.positions()).find(p => p.symbol === symbol)?.qty ?? 0;
    return held - (await waiting(broker, 'sell')).filter(o => o.symbol === symbol).reduce((sum, o) => sum + left(o), 0);
  };
  /** The account's cash that no waiting buy has a claim on: a buy above it is refused. */
  const cashFree = async broker => {
    // An order without a price limit (placed elsewhere) has no known claim: it must not turn the sum into no number.
    const promised = (await waiting(broker, 'buy')).reduce((sum, o) => sum + (o.limitPrice > 0 ? left(o) * o.limitPrice : 0), 0);
    return (await broker.account()).cash - promised;
  };
  /** What the limits are held against for one order: the day's buys and free cash for a buy, the shares free for a sale. */
  const against = async (broker, order) => order.side === 'buy'
    ? {spentToday: await spentToday(), cashFree: await cashFree(broker)}
    : {spentToday: await spentToday(), heldQty: await heldQty(broker, order.symbol)};

  const status = async () => {
    const s = await settings();
    const available = {};
    for (const [name, broker] of Object.entries(brokers)) available[name] = await broker.available();
    const broker = brokers[s.mode];
    const body = {settings: s, available, paper: broker.paper, spentToday: await spentToday()};
    if (!available[s.mode]) return {...body, reason: 'not-configured'};
    try {
      const [account, positions, orders] = await Promise.all([broker.account(), broker.positions(), broker.orders()]);
      return {...body, account, positions, orders};
    } catch (error) {
      return {...body, reason: error.reason || 'not-answering'};
    }
  };

  const preview = async body => {
    const shaped = orderFrom(body);
    if (!shaped.ok) return [400, {error: shaped.error}];
    const s = await settings();
    const broker = brokers[s.mode];
    if (!(await broker.available())) return [503, {reason: 'not-configured'}];
    const {order} = shaped;
    const check = checkOrder(order, s, await against(broker, order));
    if (!check.ok) return [200, {order, dollars: check.dollars, allowed: false, reasons: check.reasons, mode: s.mode}];
    const t = token();
    for (const [key, p] of previews) if (p.until < now().getTime()) previews.delete(key);
    previews.set(t, {order, mode: s.mode, until: now().getTime() + PREVIEW_MS});
    return [200, {order, dollars: check.dollars, allowed: true, token: t, mode: s.mode, paper: broker.paper}];
  };

  const place = async body => {
    if (body?.confirm !== true) return [400, {error: 'An order is placed only when it is confirmed.'}];
    const found = previews.get(body.token);
    previews.delete(body.token);
    if (!found || found.until < now().getTime()) return [409, {error: 'The preview is no longer good: preview the order again.'}];
    const s = await settings();
    if (s.mode !== found.mode) return [409, {error: 'The broker changed since the preview: preview the order again.'}];
    const broker = brokers[s.mode];
    const {order} = found;
    // Checked again: the switch, the day's total, the free cash or the shares free may have changed since the preview.
    const check = checkOrder(order, s, await against(broker, order));
    if (!check.ok) return [409, {error: check.reasons.join(' '), reasons: check.reasons}];
    const result = await broker.place(order);
    // The order is at the broker (or refused) by now. A log that cannot be written must not turn that into "the
    // broker is not answering": the page would offer the same order again.
    try {
      await note({mode: s.mode, order, dollars: check.dollars, placed: result.ok, ...(result.ok ? {id: result.order.id, status: result.order.status} : {reason: result.reason})});
    } catch (error) {
      log.warn(`[broker] the order was ${result.ok ? 'placed' : 'refused'} and could not be written to the log: ${error?.message}`);
    }
    log.log(`[broker] ${s.mode}: ${order.side} ${order.qty} ${order.symbol} at ${order.limitPrice} ${result.ok ? 'placed' : 'refused'}`);
    return result.ok ? [201, {placed: true, order: result.order}] : [422, {placed: false, reason: result.reason}];
  };

  const cancel = async body => {
    const s = await settings();
    const id = String(body?.id ?? '');
    // An order is cancelled where it is. One placed at Alpaca stays Alpaca's when "Trading" is switched off again or
    // was never on in this store (the mode then names the simulator, which has no such order): the cancel went to the
    // simulator and failed without a word.
    let mode = s.mode, result = await brokers[mode].cancel(id);
    for (const other of Object.keys(brokers)) {
      if (!result.ok && other !== s.mode) {
        const tried = await brokers[other].cancel(id);
        if (tried.ok) {
          mode = other;
          result = tried;
        }
      }
    }
    await note({mode, canceled: id, ok: result.ok, ...(result.ok ? {} : {reason: result.reason})});
    return result.ok ? [200, {canceled: true}] : [409, {canceled: false, reason: result.reason}];
  };

  const changeSettings = async body => {
    const checked = settingsChangeFrom(body);
    if (!checked.ok) return [400, {error: checked.error}];
    const next = settingsFrom({...(await settings()), ...checked.change});
    await storage.write(SETTINGS, next);
    if ('enabled' in checked.change || 'mode' in checked.change) previews.clear();
    return [200, {settings: next}];
  };

  const answer = (res, work) => work.then(([status, body]) => send(res, status, body), error => {
    log.warn(`[broker] ${error?.message}`);
    send(res, 503, {error: 'The broker or the database is not answering.'});
  });

  return (req, res) => {
    const route = String(req.url).split('?')[0];
    if (route !== ROUTE && !route.startsWith(ROUTE + '/')) return false;
    const posts = {
      [`${ROUTE}/preview`]: preview,
      [`${ROUTE}/orders`]: place,
      [`${ROUTE}/orders/cancel`]: cancel,
      [`${ROUTE}/prices`]: async body => (brokers.sim.prices ? (await brokers.sim.prices(body?.prices), [200, {ok: true}]) : [404, {}]),
      [`${ROUTE}/sim/reset`]: async body => {
        const cash = body?.cash ?? undefined;
        if (cash !== undefined && !(typeof cash === 'number' && cash > 0 && cash <= 10_000_000)) return [400, {error: 'cash is an amount above zero.'}];
        await brokers.sim.reset(cash);
        await note({mode: 'sim', reset: true, cash: cash ?? null});
        return [200, {ok: true}];
      },
    };
    if (route === ROUTE && req.method === 'GET') {
      answer(res, status().then(body => [200, body]));
    } else if (route === `${ROUTE}/settings` && req.method === 'PATCH') {
      receive(req, res, changeSettings);
    } else if (posts[route] && req.method === 'POST') {
      receive(req, res, posts[route]);
    } else {
      send(res, posts[route] || route === `${ROUTE}/settings` || route === ROUTE ? 405 : 404, {error: 'Not here.'});
    }
    return true;
  };
}

module.exports = {brokerRoutes};
