'use strict';
// The weekly shadow purchase: what each rule would buy at the day's prices, for the made-up $10,000 reference and
// for each portfolio, worked out by the page's own Buy plan engine. Made-up symbols, prices and amounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const {emptyBooks} = require('./books');
const {loadEngine, recordWeek, REFERENCE, REFERENCE_CASH} = require('./record-week');

const engine = loadEngine();
const days = Array.from({length: 120}, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
const stock = (symbol, price, k) => ({
  instrumentId: symbol, quote: {symbol, price}, equity: {}, forecast: {}, keyRatios: {},
  chart: {timeStamps: days, prices: days.map((_, i) => price + 5 * Math.sin(i / k) + Math.cos(i * k))},
});
const stocks = [stock('AAA', 50, 3), stock('BBB', 20, 5), stock('CCC', 80, 7), stock('HLD', 10, 11)];
const calm = {group: 'calm', lossPercent: 23, typicalPercent: 4.3, gainPercent: 41};
const volatile = {group: 'volatile', lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
const marked = {AAA: calm, BBB: volatile, CCC: volatile};
const dipBuys = list => list.flatMap(s => marked[s.quote.symbol] ? [{symbol: s.quote.symbol, cases: marked[s.quote.symbol]}] : []);
const portfolios = {v: 2, active: 'p1', portfolios: [
  {id: 'p1', name: 'One', cash: 6_000, positions: {HLD: {symbol: 'HLD', shares: 400, price: 9, day: '2026-01-02'}}},
  {id: 'p2', name: 'Two', cash: 0, positions: {HLD: {symbol: 'HLD', shares: 10, price: 9, day: '2026-01-02'}}},
]};
const week = (over = {}) => recordWeek({books: emptyBooks(), day: '2026-05-04', stocks, spy: 500, portfolios, engine, dipBuys, ...over});

test('records every rule for the made-up $10,000, all on the same money', () => {
  const books = week();
  const reference = books.batches.filter(b => b.book === REFERENCE);
  assert.deepEqual(reference.map(b => b.rule).sort(), ['app-split', 'buy-plan', 'by-swings', 'equal', 'market', 'one-bet']);
  for (const b of reference) {
    const total = b.cash + b.positions.reduce((sum, p) => sum + p.dollars, 0);
    assert.ok(Math.abs(total - REFERENCE_CASH) < 1, `${b.rule} holds ${total}`);
  }
  assert.deepEqual(reference.find(b => b.rule === 'market').positions, [{symbol: 'SPY', dollars: REFERENCE_CASH, price: 500}]);
  assert.deepEqual(reference.find(b => b.rule === 'app-split').positions.map(p => p.symbol), ['AAA', 'BBB', 'CCC']);
  const plan = reference.find(b => b.rule === 'buy-plan');
  assert.ok(plan.positions.length >= 3);
  assert.deepEqual(plan.positions.find(p => p.symbol === 'AAA').price, 50);
});

test('records each portfolio that has cash to use, on its own cash, and none that has none', () => {
  const books = week();
  const one = books.batches.filter(b => b.book === 'p1');
  assert.ok(one.some(b => b.rule === 'buy-plan'));
  for (const b of one) {
    assert.ok(Math.abs(b.cash + b.positions.reduce((sum, p) => sum + p.dollars, 0) - 6_000) < 1, b.rule);
  }
  assert.equal(books.batches.filter(b => b.book === 'p2').length, 0);
});

test('records a week once, and nothing on a day without a stock marked DIP BUY', () => {
  const once = week();
  const again = recordWeek({books: once, day: '2026-05-06', stocks, spy: 500, portfolios, engine, dipBuys});
  assert.equal(again.batches.length, once.batches.length);
  assert.equal(week({dipBuys: () => []}).batches.length, 0);
});

test('records the AI\'s changes, from a review of the portfolio asked in the past week, applied to the week\'s plan', () => {
  const plain = week().batches.find(b => b.book === 'p1' && b.rule === 'buy-plan');
  const first = plain.positions[0];
  const review = asked => ({
    asked, plan: 'x', verdict: 'ADJUST', summary: 'Less of one.',
    picks: [{symbol: first.symbol, action: 'LESS', changePercent: -50, why: 'Results soon.'}], add: [], watch: [], sources: [],
  });
  const reviews = when => ({v: 1, reviews: {p1: [review('2026-04-01T12:00:00.000Z'), review(when)]}});
  const books = week({reviews: reviews('2026-04-30T12:00:00.000Z')});
  const ai = books.batches.find(b => b.book === 'p1' && b.rule === 'ai');
  assert.ok(ai, 'an AI batch for the portfolio reviewed');
  assert.equal(ai.positions.find(p => p.symbol === first.symbol).dollars, Math.round(first.dollars * 0.5));
  for (const p of plain.positions.slice(1)) {
    assert.equal(ai.positions.find(q => q.symbol === p.symbol).dollars, p.dollars, p.symbol);
  }
  assert.ok(Math.abs(ai.cash + ai.positions.reduce((sum, p) => sum + p.dollars, 0) - 6_000) < 1, 'on the same money');
  assert.equal(books.batches.filter(b => b.book === REFERENCE && b.rule === 'ai').length, 0, 'the made-up book has no review');
  assert.equal(week({reviews: reviews('2026-04-20T12:00:00.000Z')}).batches.filter(b => b.rule === 'ai').length, 0, 'a review over a week old');
  assert.equal(week({reviews: {v: 1, reviews: {p1: 'damaged'}}}).batches.filter(b => b.rule === 'ai').length, 0);
});

// The owner, 2026-11-29: the Buy plan picks from the Watchlist AI's "buy some". Recorded beside the plan as its own rule,
// "watch-ai", for the made-up book and each portfolio. The "buy-plan" rule that pre-registered #13 judges stays the
// plan without the Watchlist's AI, whatever that AI said.
const views = (words, day = '2026-05-01') => ({v: 1, views: Object.fromEntries(Object.entries(words).map(([symbol, view]) =>
  [symbol, {[day]: {view, short: `${view} reason`, why: `${view} reason.`, sources: [], asked: `${day}T10:00:00.000Z`}}]))});

test('records the plan from the Watchlist AI\'s "buy some" as its own rule, and leaves the "buy-plan" rule as it was', () => {
  const plain = week();
  const watched = week({views: views({AAA: 'BUY SOME', BBB: 'WAIT', CCC: 'BUY SOME'})});
  const rule = (books, book, name) => books.batches.find(b => b.book === book && b.rule === name);
  for (const book of [REFERENCE, 'p1']) {
    assert.deepEqual(rule(watched, book, 'buy-plan'), rule(plain, book, 'buy-plan'), `${book}: #13's rule is unchanged`);
    const fromWatch = rule(watched, book, 'watch-ai');
    assert.ok(fromWatch, `${book}: a watch-ai batch`);
    assert.deepEqual(fromWatch.positions.map(p => p.symbol).sort(), ['AAA', 'CCC']);
  }
  const total = b => b.cash + b.positions.reduce((sum, p) => sum + p.dollars, 0);
  assert.ok(Math.abs(total(rule(watched, REFERENCE, 'watch-ai')) - REFERENCE_CASH) < 1, 'on the same money');
  assert.equal(plain.batches.filter(b => b.rule === 'watch-ai').length, 0, 'no views, no such rule');
  // Views over a week old do not count; neither does a record that cannot be read.
  assert.equal(week({views: views({AAA: 'BUY SOME'}, '2026-04-20')}).batches.filter(b => b.rule === 'watch-ai').length, 0);
  assert.equal(week({views: 'damaged'}).batches.filter(b => b.rule === 'watch-ai').length, 0);
});

test('records the Watchlist AI\'s "buy none" as all cash kept', () => {
  const books = week({views: views({AAA: 'WAIT', BBB: 'AVOID', CCC: 'WAIT'})});
  const none = books.batches.find(b => b.book === REFERENCE && b.rule === 'watch-ai');
  assert.ok(none);
  assert.deepEqual(none.positions, []);
  assert.equal(none.cash, REFERENCE_CASH);
});

// The owner, 2026-11-29: "the AI concludes and sizes across portfolios". Each portfolio's book records the newest move
// of the AI that counted it, asked in the past week, as a rule of its own ("ai-move"): that move's amounts for that
// portfolio, the rest of its cash kept. The "buy-plan" rule that pre-registered #13 judges is the same with or without it.
const aiMove = (asked, cash, buys, decision = 'BUY') => ({
  asked, move: `${cash}|p1:AAA`, decision, idea: 'A made-up idea.', buys, watch: [], sources: [],
});
const moves = (...kept) => ({v: 1, answers: {p1: kept}});

test('records the AI\'s move for each portfolio it counted, asked in the past week, as its own rule; #13\'s rule as it was', () => {
  const plain = week();
  const books = week({moves: moves(
    aiMove('2026-04-01T12:00:00.000Z', 'p1=60', [{portfolio: 'p1', symbol: 'BBB', amount: 900, why: 'Old.'}]),
    aiMove('2026-04-30T12:00:00.000Z', 'p1=60,p2=0', [
      {portfolio: 'p1', symbol: 'AAA', amount: 1_500, why: 'Calm.'}, {portfolio: 'p1', symbol: 'CCC', amount: 500, why: 'Smaller.'},
      {portfolio: 'p2', symbol: 'BBB', amount: 300, why: 'Another portfolio.'},
    ]),
  )});
  const rule = (b, book, name) => b.batches.find(x => x.book === book && x.rule === name);
  for (const book of [REFERENCE, 'p1']) {
    assert.deepEqual(rule(books, book, 'buy-plan'), rule(plain, book, 'buy-plan'), `${book}: #13's rule is unchanged`);
  }
  const move = rule(books, 'p1', 'ai-move');
  assert.ok(move, 'an ai-move batch for the portfolio the AI counted');
  assert.deepEqual(move.positions.map(p => [p.symbol, p.dollars]), [['AAA', 1_500], ['CCC', 500]], 'the newest move, its amounts for p1 alone');
  assert.equal(move.cash, 6_000 - 2_000, 'the rest of the week\'s cash kept');
  assert.equal(rule(books, REFERENCE, 'ai-move'), undefined, 'the made-up book is never asked about');
  assert.equal(rule(week({moves: moves(aiMove('2026-04-20T12:00:00.000Z', 'p1=60', [{portfolio: 'p1', symbol: 'AAA', amount: 100, why: '.'}]))}), 'p1', 'ai-move'),
    undefined, 'a move over a week old');
  assert.equal(rule(week({moves: moves(aiMove('2026-04-30T12:00:00.000Z', 'p9=60', [{portfolio: 'p9', symbol: 'AAA', amount: 100, why: '.'}]))}), 'p1', 'ai-move'),
    undefined, 'a move that did not count p1');
  assert.equal(rule(week({moves: 'damaged'}), 'p1', 'ai-move'), undefined);
});

test('records the AI\'s "buy nothing" as all the week\'s cash kept, and a move kept under another portfolio shown', () => {
  const nothing = week({moves: {v: 1, answers: {p2: [aiMove('2026-04-30T12:00:00.000Z', 'p1=60,p2=0', [], 'NOTHING')]}}});
  const move = nothing.batches.find(b => b.book === 'p1' && b.rule === 'ai-move');
  assert.ok(move, 'kept under p2, it counted p1 too');
  assert.deepEqual(move.positions, []);
  assert.equal(move.cash, 6_000);
});

test('records an AI move that spends more than the week\'s cash scaled down to that cash, never below no cash', () => {
  const over = week({moves: moves(aiMove('2026-04-30T12:00:00.000Z', 'p1=90', [
    {portfolio: 'p1', symbol: 'AAA', amount: 6_000, why: 'Asked when there was more cash.'}, {portfolio: 'p1', symbol: 'BBB', amount: 3_000, why: '.'},
  ]))});
  const move = over.batches.find(b => b.book === 'p1' && b.rule === 'ai-move');
  assert.deepEqual(move.positions.map(p => [p.symbol, p.dollars]), [['AAA', 4_000], ['BBB', 2_000]]);
  assert.equal(move.cash, 0);
});
