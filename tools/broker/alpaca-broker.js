'use strict';
/**
 * Alpaca's paper account: real market prices and real order handling, with money that is not real.
 *
 * The keys are the owner's own, from a free paper account at alpaca.markets, and are read from the environment
 * (ALPACA_KEY_ID, ALPACA_SECRET_KEY). Put them in the .env file next to compose.yaml, which git never takes. They
 * are sent to Alpaca only and never to the page.
 *
 * The address is Alpaca's paper server and nothing else, on purpose: this file cannot reach a live Alpaca account.
 */
const PAPER = 'https://paper-api.alpaca.markets/v2';
const num = s => (s === null || s === undefined ? undefined : Number(s));

function alpacaBroker({keyId = process.env.ALPACA_KEY_ID, secret = process.env.ALPACA_SECRET_KEY, fetch = globalThis.fetch, timeoutMs = 15_000} = {}) {
  const ask = async (method, path, body) => {
    if (!keyId || !secret) return {ok: false, reason: 'not-configured'};
    let res;
    try {
      res = await fetch(PAPER + path, {
        method,
        headers: {'APCA-API-KEY-ID': keyId, 'APCA-API-SECRET-KEY': secret, ...(body ? {'content-type': 'application/json'} : {})},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return {ok: false, reason: 'not-answering'};
    }
    const text = await res.text();
    let value;
    try {
      value = text ? JSON.parse(text) : undefined;
    } catch {
      value = undefined;
    }
    if (!res.ok) {
      return {ok: false, reason: res.status === 401 || res.status === 403 ? 'keys-refused' : 'refused', message: value?.message};
    }
    return {ok: true, value};
  };

  const orderOf = o => ({
    id: o.id, symbol: o.symbol, side: o.side, qty: num(o.qty), type: o.type, timeInForce: o.time_in_force,
    limitPrice: num(o.limit_price), status: o.status === 'new' || o.status === 'accepted' || o.status === 'partially_filled' ? 'open' : o.status,
    filledQty: num(o.filled_qty) ?? 0, filledPrice: num(o.filled_avg_price), createdAt: o.created_at, filledAt: o.filled_at ?? undefined,
  });

  const fail = answer => {
    const error = new Error(answer.message || answer.reason);
    error.reason = answer.reason;
    throw error;
  };

  return {
    name: 'alpaca-paper',
    paper: true,
    available: async () => Boolean(keyId && secret),

    async account() {
      const a = await ask('GET', '/account');
      if (!a.ok) fail(a);
      return {cash: num(a.value.cash), buyingPower: num(a.value.buying_power), equity: num(a.value.equity)};
    },

    async positions() {
      const a = await ask('GET', '/positions');
      if (!a.ok) fail(a);
      return a.value.map(p => ({
        symbol: p.symbol, qty: num(p.qty), avgPrice: num(p.avg_entry_price), lastPrice: num(p.current_price), marketValue: num(p.market_value),
      }));
    },

    async orders() {
      const a = await ask('GET', '/orders?status=all&limit=100&direction=desc');
      if (!a.ok) fail(a);
      return a.value.map(orderOf);
    },

    async place(order) {
      const a = await ask('POST', '/orders', {
        symbol: order.symbol, qty: String(order.qty), side: order.side, type: 'limit', time_in_force: 'day', limit_price: order.limitPrice.toFixed(2),
      });
      return a.ok ? {ok: true, order: orderOf(a.value)} : {ok: false, reason: a.message || a.reason};
    },

    async cancel(orderId) {
      if (!/^[0-9a-f-]{36}$/i.test(String(orderId))) return {ok: false, reason: 'No such order.'};
      const a = await ask('DELETE', `/orders/${orderId}`);
      return a.ok ? {ok: true} : {ok: false, reason: a.message || a.reason};
    },
  };
}

module.exports = {alpacaBroker, PAPER};
