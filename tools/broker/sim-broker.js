'use strict';
/**
 * A paper account inside the app, kept under the store key "broker-sim". Nothing leaves this computer.
 *
 * It fills a limit order at the latest price it was told of, and only once that price reaches the limit (a buy at
 * or below it, a sell at or above it). Until then the order stays open. The page tells it the prices it shows with
 * `prices({SYMBOL: price})`. That is simpler than a real market: no partial fills, no gaps, no fees. Alpaca's paper
 * account is the realistic one.
 *
 * Money is reserved when a buy is placed, so open buys can never spend more cash than the account has.
 */
const {randomUUID} = require('node:crypto');

const KEY = 'broker-sim';
const START_CASH = 100_000;
const MOST_ORDERS = 500;
const cents = n => Math.round(n * 100) / 100;

function simBroker({storage, now = () => new Date(), id = randomUUID}) {
  const load = async () => {
    const kept = (await storage.read(KEY)).value;
    return kept?.v === 1 ? kept : {v: 1, cash: START_CASH, positions: {}, orders: [], lastPrices: {}};
  };
  const save = state => storage.write(KEY, {...state, orders: state.orders.slice(-MOST_ORDERS)});

  const reserved = state => cents(state.orders
    .filter(o => o.status === 'open' && o.side === 'buy')
    .reduce((sum, o) => sum + o.qty * o.limitPrice, 0));

  /** Fills each open order the price allows, in the order they were placed. */
  const fillWhatTouches = state => {
    for (const order of state.orders) {
      const price = state.lastPrices[order.symbol];
      if (order.status !== 'open' || !(price > 0)) continue;
      const touches = order.side === 'buy' ? price <= order.limitPrice : price >= order.limitPrice;
      if (!touches) continue;
      const held = state.positions[order.symbol] ?? {qty: 0, cost: 0};
      if (order.side === 'buy') {
        state.cash = cents(state.cash - order.qty * price);
        state.positions[order.symbol] = {qty: held.qty + order.qty, cost: cents(held.cost + order.qty * price)};
      } else {
        if (held.qty < order.qty) {
          Object.assign(order, {status: 'rejected', reason: 'Not enough shares held.'});
          continue;
        }
        const left = held.qty - order.qty;
        state.cash = cents(state.cash + order.qty * price);
        if (left === 0) delete state.positions[order.symbol];
        else state.positions[order.symbol] = {qty: left, cost: cents(held.cost * left / held.qty)};
      }
      Object.assign(order, {status: 'filled', filledQty: order.qty, filledPrice: price, filledAt: now().toISOString()});
    }
    return state;
  };

  return {
    name: 'sim',
    paper: true,
    available: async () => true,

    async account() {
      const state = await load();
      const value = Object.entries(state.positions)
        .reduce((sum, [symbol, p]) => sum + p.qty * (state.lastPrices[symbol] ?? p.cost / p.qty), 0);
      return {cash: state.cash, buyingPower: cents(state.cash - reserved(state)), equity: cents(state.cash + value)};
    },

    async positions() {
      const state = await load();
      return Object.entries(state.positions).map(([symbol, p]) => {
        const last = state.lastPrices[symbol];
        return {symbol, qty: p.qty, avgPrice: cents(p.cost / p.qty), ...(last ? {lastPrice: last, marketValue: cents(p.qty * last)} : {})};
      });
    },

    async orders() {
      return [...(await load()).orders].reverse();
    },

    async place(order) {
      const state = await load();
      if (order.side === 'buy' && order.qty * order.limitPrice > state.cash - reserved(state)) {
        return {ok: false, reason: 'Not enough cash in the paper account.'};
      }
      const placed = {...order, id: id(), status: 'open', filledQty: 0, createdAt: now().toISOString()};
      state.orders.push(placed);
      await save(fillWhatTouches(state));
      return {ok: true, order: state.orders.find(o => o.id === placed.id)};
    },

    async cancel(orderId) {
      const state = await load();
      const order = state.orders.find(o => o.id === orderId);
      if (!order) return {ok: false, reason: 'No such order.'};
      if (order.status !== 'open') return {ok: false, reason: `The order is already ${order.status}.`};
      order.status = 'canceled';
      await save(state);
      return {ok: true};
    },

    /** The latest prices the page shows, {SYMBOL: price}; open orders those prices reach are filled. */
    async prices(latest) {
      const state = await load();
      for (const [symbol, price] of Object.entries(latest ?? {})) {
        if (typeof price === 'number' && Number.isFinite(price) && price > 0) state.lastPrices[symbol.toUpperCase()] = price;
      }
      await save(fillWhatTouches(state));
      return {ok: true};
    },

    /** Starts the paper account again with this much cash. */
    async reset(cash = START_CASH) {
      await storage.write(KEY, {v: 1, cash, positions: {}, orders: [], lastPrices: {}});
      return {ok: true};
    },
  };
}

module.exports = {simBroker, START_CASH};
