'use strict';
// Run with: npm run test:tools
const {test, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {settingsFrom, orderFrom, checkOrder, orderIsOpen} = require('./rails');
const {simBroker} = require('./sim-broker');
const {alpacaBroker, PAPER} = require('./alpaca-broker');
const {brokerRoutes} = require('./broker-routes');

// Made-up symbols and prices only: this repository is public.
const on = settingsFrom({enabled: true, maxOrderDollars: 1000, maxDayDollars: 1500});
const buy = (qty = 5, limitPrice = 100, symbol = 'AAA') => orderFrom({symbol, side: 'buy', qty, limitPrice}).order;

test('an order is checked for its shape', () => {
  assert.equal(orderFrom({symbol: 'aaa', side: 'buy', qty: 2, limitPrice: 10.005}).order.symbol, 'AAA');
  assert.equal(orderFrom({symbol: 'AAA', side: 'short', qty: 2, limitPrice: 10}).ok, false);
  assert.equal(orderFrom({symbol: 'AAA', side: 'buy', qty: 1.5, limitPrice: 10}).ok, false);
  assert.equal(orderFrom({symbol: 'AAA', side: 'buy', qty: 2, limitPrice: -1}).ok, false);
  assert.equal(orderFrom({symbol: '../x', side: 'buy', qty: 2, limitPrice: 1}).ok, false);
});

test('trading is off until it is turned on', () => {
  assert.equal(settingsFrom(undefined).enabled, false);
  assert.match(checkOrder(buy(), settingsFrom({})).reasons[0], /turned off/);
});

test('the limits for one order, for a day, the allowed symbols and selling what is not held', () => {
  assert.equal(checkOrder(buy(5, 100), on).ok, true);
  assert.match(checkOrder(buy(11, 100), on).reasons.join(), /one order/);
  assert.match(checkOrder(buy(6, 100), on, {spentToday: 1000}).reasons.join(), /a day/);
  assert.match(checkOrder(buy(1, 10, 'BBB'), {...on, allowedSymbols: ['AAA']}).reasons.join(), /allowed/);
  const sell = {...buy(3), side: 'sell'};
  assert.match(checkOrder(sell, on, {heldQty: 2}).reasons.join(), /can't sell/);
  assert.equal(checkOrder(sell, on, {heldQty: 3}).ok, true);
});

// The owner, 2026-11-30: the two limits are on what is spent, so on buys only.
test('a sale is not held to the per-order or per-day limits and does not count toward the day', () => {
  const s = settingsFrom({enabled: true, maxOrderDollars: 1000, maxDayDollars: 1500});
  assert.equal(checkOrder({symbol: 'ABC', side: 'sell', qty: 30, limitPrice: 100}, s, {spentToday: 1500, heldQty: 30}).ok, true);
});

test('a buy above the cash not promised to waiting orders is refused', () => {
  const s = settingsFrom({enabled: true, maxOrderDollars: 5000, maxDayDollars: 5000});
  const r = checkOrder({symbol: 'ABC', side: 'buy', qty: 3, limitPrice: 100}, s, {cashFree: 250});
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /cash/);
  assert.equal(checkOrder({symbol: 'ABC', side: 'buy', qty: 2, limitPrice: 100}, s, {cashFree: 250}).ok, true);
  assert.equal(checkOrder({symbol: 'ABC', side: 'buy', qty: 3, limitPrice: 100}, s).ok, true, 'not checked when the cash is not given');
});

test('the simulator fills a limit order only when the price reaches it', async () => {
  const sim = simBroker({storage: createMemoryStorage(), id: () => 'o1'});
  await sim.prices({AAA: 105});
  const {order} = await sim.place(buy(10, 100));
  assert.equal(order.status, 'open');
  assert.equal((await sim.account()).buyingPower, 99_000);          // the open buy keeps its cash aside
  await sim.prices({AAA: 99.5});
  const [filled] = await sim.orders();
  assert.deepEqual([filled.status, filled.filledPrice], ['filled', 99.5]);
  assert.equal((await sim.account()).cash, 100_000 - 995);
  assert.deepEqual(await sim.positions(), [{symbol: 'AAA', qty: 10, avgPrice: 99.5, lastPrice: 99.5, marketValue: 995}]);
});

test('the simulator does not spend cash it does not have, and cancels only open orders', async () => {
  let n = 0;
  const sim = simBroker({storage: createMemoryStorage(), id: () => `o${++n}`});
  await sim.reset(500);
  assert.equal((await sim.place(buy(6, 100))).ok, false);
  await sim.place(buy(4, 100));
  assert.equal((await sim.place(buy(2, 100))).ok, false);           // 400 of the 500 is kept for the open order
  assert.equal((await sim.cancel('o1')).ok, true);
  assert.equal((await sim.cancel('o1')).ok, false);
});

test('Alpaca is asked at its paper address only, with the keys, and its answers are read', async () => {
  const asked = [];
  const fetch = async (url, init) => {
    asked.push({url, method: init.method, headers: init.headers, body: init.body && JSON.parse(init.body)});
    const reply = url.endsWith('/account') ? {cash: '1000.5', buying_power: '2000', equity: '1500'}
      : {id: '00000000-0000-0000-0000-000000000001', symbol: 'AAA', side: 'buy', qty: '2', type: 'limit', time_in_force: 'day', limit_price: '10', status: 'new', filled_qty: '0'};
    return {ok: true, status: 200, text: async () => JSON.stringify(reply)};
  };
  const alpaca = alpacaBroker({keyId: 'id-example', secret: 'secret-example', fetch});
  assert.deepEqual(await alpaca.account(), {cash: 1000.5, buyingPower: 2000, equity: 1500});
  const placed = await alpaca.place(buy(2, 10));
  assert.equal(placed.order.status, 'open');
  assert.ok(asked.every(a => a.url.startsWith(PAPER)));
  assert.equal(PAPER, 'https://paper-api.alpaca.markets/v2');
  assert.equal(asked[0].headers['APCA-API-KEY-ID'], 'id-example');
  assert.deepEqual(asked[1].body, {symbol: 'AAA', qty: '2', side: 'buy', type: 'limit', time_in_force: 'day', limit_price: '10.00'});
});

test('Alpaca without keys says so and asks nothing', async () => {
  const alpaca = alpacaBroker({keyId: '', secret: '', fetch: () => assert.fail('asked')});
  assert.equal(await alpaca.available(), false);
  await assert.rejects(alpaca.account(), {reason: 'not-configured'});
});

let storage, server, base;
const call = async (method, path, body) => {
  const res = await fetch(base + path, {method, headers: {'content-type': 'application/json'}, body: body && JSON.stringify(body)});
  return {status: res.status, body: await res.json()};
};

beforeEach(async () => {
  storage = createMemoryStorage();
  let n = 0;
  const brokers = {sim: simBroker({storage, id: () => `o${++n}`}), 'alpaca-paper': alpacaBroker({keyId: '', secret: ''})};
  const quiet = {log() {}, warn() {}};
  server = createStoreServer({storage, routes: [brokerRoutes({storage, brokers, log: quiet})]});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => new Promise(resolve => server.close(resolve)));

test('an order is placed only after a preview and a confirmation, and only once', async () => {
  const order = {symbol: 'AAA', side: 'buy', qty: 2, limitPrice: 50};
  const off = await call('POST', '/broker/preview', order);
  assert.equal(off.body.allowed, false);                            // trading starts turned off
  assert.equal((await call('PATCH', '/broker/settings', {enabled: true})).status, 200);
  const preview = await call('POST', '/broker/preview', order);
  assert.equal(preview.body.allowed, true);
  assert.equal((await call('POST', '/broker/orders', {token: preview.body.token})).status, 400);
  const placed = await call('POST', '/broker/orders', {token: preview.body.token, confirm: true});
  assert.equal(placed.status, 201);
  assert.equal((await call('POST', '/broker/orders', {token: preview.body.token, confirm: true})).status, 409);
  const state = await call('GET', '/broker');
  assert.equal(state.body.orders.length, 1);
  assert.equal(state.body.spentToday, 100);
  const kept = (await storage.read('broker-log')).value.days;
  assert.equal(Object.values(kept)[0][0].placed, true);
});

const placeIt = async order => {
  const preview = await call('POST', '/broker/preview', order);
  return preview.body.allowed ? call('POST', '/broker/orders', {token: preview.body.token, confirm: true}) : preview;
};

test('the day total counts placed buys only', async () => {
  await call('PATCH', '/broker/settings', {enabled: true, maxOrderDollars: 1000, maxDayDollars: 1000});
  assert.equal((await placeIt({symbol: 'AAA', side: 'buy', qty: 1, limitPrice: 100})).status, 201);
  await call('POST', '/broker/prices', {prices: {AAA: 100}});       // the buy fills: one share is held
  assert.equal((await placeIt({symbol: 'AAA', side: 'sell', qty: 1, limitPrice: 100})).status, 201);
  assert.equal((await call('GET', '/broker')).body.spentToday, 100);
  const next = await call('POST', '/broker/preview', {symbol: 'BBB', side: 'buy', qty: 9, limitPrice: 100});
  assert.equal(next.body.allowed, true, 'the sale of $100 is not part of the day: $100 + $900 is within $1,000');
});

test('an order is cancelled where it is, whatever the switch says now', async () => {
  await call('PATCH', '/broker/settings', {enabled: true, maxOrderDollars: 1000, maxDayDollars: 1000});
  const placed = await placeIt({symbol: 'AAA', side: 'buy', qty: 1, limitPrice: 100});
  assert.equal(placed.status, 201);
  // The mode now names the other broker, which has no such order.
  await call('PATCH', '/broker/settings', {mode: 'alpaca-paper'});
  const cancelled = await call('POST', '/broker/orders/cancel', {id: placed.body.order.id});
  assert.deepEqual([cancelled.status, cancelled.body.canceled], [200, true]);
  assert.equal((await call('POST', '/broker/orders/cancel', {id: 'no-such-order'})).status, 409);
});

// An audit, 2026-12-01: an order placed and taken back still used up "Most per day".
test('a buy that was cancelled spends nothing of the day', async () => {
  await call('PATCH', '/broker/settings', {enabled: true, maxOrderDollars: 1000, maxDayDollars: 1000});
  const placed = await placeIt({symbol: 'AAA', side: 'buy', qty: 9, limitPrice: 100});
  assert.equal(placed.status, 201);
  assert.equal((await call('GET', '/broker')).body.spentToday, 900);
  assert.equal((await call('POST', '/broker/orders/cancel', {id: placed.body.order.id})).status, 200);
  assert.equal((await call('GET', '/broker')).body.spentToday, 0);
  const next = await call('POST', '/broker/preview', {symbol: 'BBB', side: 'buy', qty: 9, limitPrice: 100});
  assert.equal(next.body.allowed, true, 'the day has its whole $1,000 again');
});

test('a sale counts the sells still waiting', async () => {
  await call('PATCH', '/broker/settings', {enabled: true});
  await placeIt({symbol: 'AAA', side: 'buy', qty: 10, limitPrice: 10});
  await call('POST', '/broker/prices', {prices: {AAA: 10}});        // ten shares held
  assert.equal((await placeIt({symbol: 'AAA', side: 'sell', qty: 8, limitPrice: 20})).status, 201);   // waits: the price is under 20
  const more = await call('POST', '/broker/preview', {symbol: 'AAA', side: 'sell', qty: 5, limitPrice: 20});
  assert.equal(more.body.allowed, false);
  assert.match(more.body.reasons.join(), /can't sell/);
  assert.equal((await call('POST', '/broker/preview', {symbol: 'AAA', side: 'sell', qty: 2, limitPrice: 20})).body.allowed, true);
});

test('a buy is refused above the cash less the buys still waiting, at the preview', async () => {
  await call('PATCH', '/broker/settings', {enabled: true, maxOrderDollars: 100000, maxDayDollars: 1000000});
  await call('POST', '/broker/sim/reset', {cash: 1000});
  await call('POST', '/broker/prices', {prices: {AAA: 120}});
  assert.equal((await placeIt({symbol: 'AAA', side: 'buy', qty: 8, limitPrice: 100})).status, 201);    // waits: $800 set aside
  const more = await call('POST', '/broker/preview', {symbol: 'BBB', side: 'buy', qty: 3, limitPrice: 100});
  assert.equal(more.body.allowed, false);
  assert.match(more.body.reasons.join(), /\$200\.00 of cash not already set aside/);
});

test('an order that was placed is answered as placed even when the log cannot be written', async () => {
  await call('PATCH', '/broker/settings', {enabled: true});
  const preview = await call('POST', '/broker/preview', {symbol: 'AAA', side: 'buy', qty: 1, limitPrice: 10});
  const merge = storage.merge;
  storage.merge = async (key, ...rest) => { if (key === 'broker-log') throw new Error('down'); return merge.call(storage, key, ...rest); };
  try {
    const placed = await call('POST', '/broker/orders', {token: preview.body.token, confirm: true});
    assert.deepEqual([placed.status, placed.body.placed], [201, true], 'saying "refused" here would invite a second order');
  } finally {
    storage.merge = merge;
  }
});

test('the limits know which orders are still waiting', () => {
  assert.equal(orderIsOpen({status: 'open'}), true);
  assert.equal(orderIsOpen({status: 'pending_new'}), true);
  assert.equal(orderIsOpen({status: 'held'}), true);
  for (const done of ['filled', 'canceled', 'expired', 'rejected', 'replaced', 'done_for_day']) assert.equal(orderIsOpen({status: done}), false, done);
});

test('turning trading off makes a preview already given no good', async () => {
  await call('PATCH', '/broker/settings', {enabled: true});
  const preview = await call('POST', '/broker/preview', {symbol: 'AAA', side: 'buy', qty: 1, limitPrice: 10});
  await call('PATCH', '/broker/settings', {enabled: false});
  assert.equal((await call('POST', '/broker/orders', {token: preview.body.token, confirm: true})).status, 409);
});

test('settings are checked, and Alpaca without keys is reported, not asked', async () => {
  assert.equal((await call('PATCH', '/broker/settings', {mode: 'schwab-live'})).status, 400);
  assert.equal((await call('PATCH', '/broker/settings', {maxOrderDollars: 0})).status, 400);
  await call('PATCH', '/broker/settings', {mode: 'alpaca-paper'});
  const state = await call('GET', '/broker');
  assert.deepEqual([state.body.reason, state.body.available['alpaca-paper']], ['not-configured', false]);
});
