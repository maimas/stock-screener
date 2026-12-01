'use strict';
// Run with: npm run test:tools
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {ACCOUNT_ID, ACCOUNT_NAME, COPY_KEY, copyOf, waitingOf, guardBook} = require('./broker-portfolio');

// Made-up symbols and round amounts only: this repository is public.
const at = (day, hour = 15) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString();
const now = new Date('2026-11-20T12:00:00');
let n = 0;
const order = (side, symbol, qty, price, day, more = {}) => ({
  id: `o${++n}`, symbol, side, qty, limitPrice: price, status: 'filled', filledQty: qty, filledPrice: price,
  createdAt: at(day, 10), filledAt: at(day, 11), ...more,
});
const open = (side, symbol, qty, price, day, more = {}) => order(side, symbol, qty, price, day, {status: 'open', filledQty: 0, filledPrice: undefined, filledAt: undefined, ...more});
const account = (cash = 10000) => ({cash, buyingPower: cash, equity: cash});

test('the account has one id, one name and one key for its last copy', () => {
  assert.deepEqual([ACCOUNT_ID, ACCOUNT_NAME, COPY_KEY], ['alpaca-paper', 'Alpaca (practice)', 'broker-portfolio']);
});

test('copyOf takes Alpaca\'s shares and average price, and cash less the waiting buys', () => {
  const copy = copyOf({
    account: account(10000), positions: [{symbol: 'AAA', qty: 4, avgPrice: 50.25}],
    orders: [open('buy', 'BBB', 5, 100, '2026-11-20')], now,
  });
  assert.equal(copy.cash, 9500);
  assert.deepEqual([copy.v, copy.id, copy.name], [1, 'alpaca-paper', 'Alpaca (practice)']);
  assert.deepEqual(copy.broker, {name: 'alpaca-paper', syncedAt: now.toISOString(), setAside: 500});
  assert.deepEqual(copy.positions, {AAA: {symbol: 'AAA', shares: 4, price: 50.25}});
  assert.equal('countWith' in copy, false);
});

test('copyOf counts only what is left of a waiting buy, and never says less cash than none', () => {
  const part = open('buy', 'BBB', 5, 100, '2026-11-20', {filledQty: 2, filledPrice: 100});
  assert.equal(copyOf({account: account(1000), positions: [], orders: [part], now}).cash, 700);
  assert.equal(copyOf({account: account(100), positions: [], orders: [open('buy', 'BBB', 5, 100, '2026-11-20')], now}).cash, 0);
  assert.equal(copyOf({account: account(1000.129), positions: [], orders: [], now}).cash, 1000.13);
});

// An audit, 2026-12-01.
test('an open order without a share count does not turn the cash into no number', () => {
  const byDollars = open('buy', 'BBB', undefined, 20, '2026-11-20');
  const copy = copyOf({account: account(10000), positions: [], orders: [byDollars, open('buy', 'CCC', 2, 50, '2026-11-20')], now});
  assert.equal(copy.cash, 9900);
  assert.equal(copy.broker.setAside, 100);
  assert.deepEqual(copy.weekBuys, [{symbol: 'CCC', dollars: 100, day: '2026-11-20'}]);
});

test('a stock bought and sold again within the week is not one of the week\'s buys', () => {
  const orders = [
    order('buy', 'CCC', 10, 100, '2026-11-17'), order('sell', 'CCC', 10, 105, '2026-11-19'),   // all of it sold again
    order('buy', 'DDD', 10, 50, '2026-11-17'), order('sell', 'DDD', 4, 55, '2026-11-18'),      // 6 of 10 still held
    order('buy', 'EEE', 3, 200, '2026-11-18'),
  ];
  const copy = copyOf({account: account(), positions: [{symbol: 'DDD', qty: 6, avgPrice: 50}, {symbol: 'EEE', qty: 3, avgPrice: 200}], orders, now});
  assert.deepEqual(copy.weekBuys, [{symbol: 'DDD', dollars: 300, day: '2026-11-17'}, {symbol: 'EEE', dollars: 600, day: '2026-11-18'}]);
});

test('a buy partly filled counts what has filled at what it cost and what still waits at its limit', () => {
  const part = open('buy', 'BBB', 10, 50, '2026-11-20', {filledQty: 4, filledPrice: 49.5});
  const copy = copyOf({account: account(10000 - 198), positions: [{symbol: 'BBB', qty: 4, avgPrice: 49.5}], orders: [part], now});
  assert.deepEqual(copy.weekBuys, [{symbol: 'BBB', dollars: 498, day: '2026-11-20'}]);
  assert.equal(copy.broker.setAside, 300);
  assert.equal(copy.cash, 9502);
});

test('copyOf says what the waiting buys set aside, so that the page can say what the account is worth', () => {
  const part = open('buy', 'BBB', 5, 100, '2026-11-20', {filledQty: 2, filledPrice: 100});
  const copy = copyOf({account: account(1000), positions: [], orders: [part, open('buy', 'CCC', 1, 50.5, '2026-11-20'), open('sell', 'AAA', 3, 10, '2026-11-20')], now});
  assert.deepEqual(copy.broker, {name: 'alpaca-paper', syncedAt: now.toISOString(), setAside: 350.5});
  assert.equal(copy.cash, 649.5);
  // More waiting than cash (Alpaca lends on a practice account): the cash is never below none, and what is set aside
  // is never more than the cash there is, or the account would be called worth more than it holds.
  const lent = copyOf({account: account(100), positions: [], orders: [open('buy', 'BBB', 5, 100, '2026-11-20')], now});
  assert.deepEqual([lent.cash, lent.broker.setAside], [0, 100]);
  // Nothing waiting, or only a sale: no such figure.
  assert.equal('setAside' in copyOf({account: account(), positions: [], orders: [open('sell', 'AAA', 3, 10, '2026-11-20')], now}).broker, false);
});

test('copyOf dates a holding from its fills, cost-weighted', () => {
  const copy = copyOf({
    account: account(), positions: [{symbol: 'AAA', qty: 20, avgPrice: 200}],
    orders: [order('buy', 'AAA', 10, 300, '2026-11-10'), order('buy', 'AAA', 10, 100, '2026-11-02')], now,
  });
  assert.equal(copy.positions.AAA.day, '2026-11-08');                // weights 1000 and 3000
});

test('a holding is dated by the trading day of its fill in New York, whatever the server\'s own day is', () => {
  // Filled at 19:30 in New York on Nov 18: after midnight in UTC and further east, still Nov 18's trading day.
  const late = order('buy', 'AAA', 10, 100, '2026-11-18', {createdAt: '2026-11-19T00:25:00.000Z', filledAt: '2026-11-19T00:30:00.000Z'});
  const copy = copyOf({account: account(), positions: [{symbol: 'AAA', qty: 10, avgPrice: 100}], orders: [late], now});
  assert.equal(copy.positions.AAA.day, '2026-11-18');
});

test('copyOf leaves the day out when the fills do not account for every share', () => {
  const copy = copyOf({account: account(), positions: [{symbol: 'AAA', qty: 15, avgPrice: 100}], orders: [order('buy', 'AAA', 10, 100, '2026-11-02')], now});
  assert.equal('day' in copy.positions.AAA, false);
});

test('copyOf takes a sale from the oldest lot first', () => {
  const copy = copyOf({
    account: account(), positions: [{symbol: 'AAA', qty: 10, avgPrice: 100}],
    orders: [order('sell', 'AAA', 10, 120, '2026-11-12'), order('buy', 'AAA', 10, 100, '2026-11-10'), order('buy', 'AAA', 10, 100, '2026-11-03')], now,
  });
  assert.equal(copy.positions.AAA.day, '2026-11-10');
});

test('copyOf lists this week\'s buys, a canceled unfilled buy left out, an older one left out', () => {
  const copy = copyOf({
    account: account(), positions: [],
    orders: [
      open('buy', 'AAA', 2, 300, '2026-11-20'),                                              // waiting: its whole size
      order('buy', 'BBB', 3, 100, '2026-11-18'),                                             // filled
      order('buy', 'CCC', 4, 50, '2026-11-17', {status: 'canceled', filledQty: 1}),          // one share filled before it was canceled
      order('buy', 'DDD', 4, 50, '2026-11-17', {status: 'canceled', filledQty: 0, filledPrice: undefined}),
      order('buy', 'EEE', 4, 50, '2026-11-17', {status: 'rejected', filledQty: 0, filledPrice: undefined}),
      order('buy', 'FFF', 1, 100, '2026-11-13'),                                             // a week and a day ago
      order('sell', 'GGG', 1, 100, '2026-11-19'),                                            // a sale is no buy
    ], now,
  });
  assert.deepEqual(copy.weekBuys, [
    {symbol: 'AAA', dollars: 600, day: '2026-11-20'}, {symbol: 'BBB', dollars: 300, day: '2026-11-18'}, {symbol: 'CCC', dollars: 50, day: '2026-11-17'},
  ]);
  assert.equal('weekBuys' in copyOf({account: account(), positions: [], orders: [], now}), false);
});

// The review of 2026-11-30: Alpaca also reports pending_new, accepted_for_bidding, held, pending_cancel... An order
// in such a state was invisible, so the stock was offered again right after "Confirm order".
test('an order Alpaca has not finished with counts as waiting, whatever Alpaca calls its state', () => {
  const pending = open('buy', 'BBB', 5, 100, '2026-11-20', {status: 'pending_new'});
  const copy = copyOf({account: account(10000), positions: [], orders: [pending], now});
  assert.equal(copy.cash, 9500);
  assert.deepEqual(copy.weekBuys, [{symbol: 'BBB', dollars: 500, day: '2026-11-20'}]);
  assert.equal(waitingOf([pending]).length, 1);
  for (const done of ['filled', 'canceled', 'expired', 'rejected', 'replaced', 'done_for_day']) {
    assert.equal(waitingOf([{...pending, status: done}]).length, 0, done);
  }
});

test('an open order without a price limit takes nothing from the cash and does not break it', () => {
  const market = open('buy', 'BBB', 5, undefined, '2026-11-20');
  const copy = copyOf({account: account(1000), positions: [], orders: [market], now});
  assert.equal(copy.cash, 1000);
  assert.equal('weekBuys' in copy, false);
});

test('waitingOf gives the open orders, the newest first', () => {
  const orders = [open('buy', 'AAA', 2, 300, '2026-11-19'), order('buy', 'BBB', 3, 100, '2026-11-18'), open('sell', 'CCC', 1, 40, '2026-11-20')];
  assert.deepEqual(waitingOf(orders).map(o => [o.symbol, o.side, o.qty, o.limitPrice, o.filledQty]), [['CCC', 'sell', 1, 40, 0], ['AAA', 'buy', 2, 300, 0]]);
  assert.deepEqual(Object.keys(waitingOf(orders)[0]).sort(), ['filledQty', 'id', 'limitPrice', 'qty', 'side', 'symbol']);
});

const copy = () => copyOf({account: account(5000), positions: [{symbol: 'AAA', qty: 4, avgPrice: 50}], orders: [order('buy', 'AAA', 4, 50, '2026-11-18')], now});
const book = portfolios => ({v: 2, active: 'p1', savedAt: '2026-11-19T00:00:00.000Z', portfolios});

test('guardBook puts Alpaca\'s cash, holdings and week\'s buys back over the page\'s, and keeps the owner\'s settings', () => {
  const sent = book([
    {v: 1, id: 'p1', name: 'Brokerage', cash: 100, positions: {}},
    {v: 1, id: 'alpaca-paper', name: 'Renamed', cash: 1, positions: {ZZZ: {symbol: 'ZZZ', shares: 1, price: 1}}, weekBuys: [], countWith: ['p1'],
      lossBudgetPercent: 6, reservePercent: 10, takeProfitPercent: 50, planBudgetPercent: 4},
    {v: 1, id: 'p3', name: 'Savings', positions: {}},
  ]);
  const guarded = guardBook(sent, copy());
  assert.deepEqual(guarded.portfolios.map(p => p.id), ['p1', 'alpaca-paper', 'p3']);
  assert.deepEqual(guarded.portfolios[1], {...copy(), lossBudgetPercent: 6, reservePercent: 10, takeProfitPercent: 50, planBudgetPercent: 4});
  assert.deepEqual([guarded.active, guarded.savedAt], ['p1', '2026-11-19T00:00:00.000Z']);
  assert.deepEqual(guarded.portfolios[0], sent.portfolios[0]);
});

test('guardBook adds the copy to a book that lacks it, and takes it out of other portfolios\' countWith', () => {
  const sent = book([
    {v: 1, id: 'p1', name: 'Brokerage', positions: {}, countWith: ['alpaca-paper', 'p3']},
    {v: 1, id: 'p3', name: 'Savings', positions: {}, countWith: ['alpaca-paper']},
  ]);
  const guarded = guardBook(sent, copy());
  assert.deepEqual(guarded.portfolios.map(p => p.id), ['p1', 'p3', 'alpaca-paper']);
  assert.deepEqual(guarded.portfolios[0].countWith, ['p3']);
  assert.equal('countWith' in guarded.portfolios[1], false);
  assert.deepEqual(guarded.portfolios[2], copy());
  assert.deepEqual(sent.portfolios[0].countWith, ['alpaca-paper', 'p3'], 'the book given is not changed');
});

test('guardBook keeps the settings the stored book has for the portfolio when the page\'s book lacks it', () => {
  const sent = book([{v: 1, id: 'p1', name: 'Brokerage', positions: {}}]);
  const before = {...copy(), cash: 1, lossBudgetPercent: 6, reservePercent: 10};
  assert.deepEqual(guardBook(sent, copy(), before).portfolios[1], {...copy(), lossBudgetPercent: 6, reservePercent: 10});
});

test('guardBook leaves a book alone without a copy, or when it is not a book', () => {
  const sent = book([{v: 1, id: 'p1', name: 'Brokerage', positions: {}}]);
  assert.equal(guardBook(sent, undefined), sent);
  for (const odd of [undefined, null, 'text', [], {v: 1, positions: {}}, {v: 2, portfolios: 'none'}]) {
    assert.equal(guardBook(odd, copy()), odd);
  }
});
