'use strict';
// The shadow books: what each rule would have bought each week, scored forward from the daily log's prices.
// Made-up symbols, prices and amounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const {RULES, emptyBooks, addBatch, scoreBatch, scoreboard, weekIsDue} = require('./books');

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`);

/** A log with one price a day for each symbol, from a function of the day's index. */
function logOf(start, days, prices) {
  const log = {v: 1, days: {}};
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10);
    const s = {};
    for (const [symbol, priceOf] of Object.entries(prices)) {
      if (symbol !== 'SPY') {
        const p = priceOf(i);
        if (p !== undefined) s[symbol] = {p, v: 'D'};
      }
    }
    log.days[day] = {s, ...(prices.SPY ? {spy: prices.SPY(i)} : {})};
  }
  return log;
}

test('names the rules it keeps books for', () => {
  assert.deepEqual(RULES, ['buy-plan', 'watch-ai', 'ai', 'ai-move', 'app-split', 'equal', 'by-swings', 'one-bet', 'market']);
});

test('a batch keeps what each rule bought, at the day\'s prices, once per day, book and rule', () => {
  let books = emptyBooks();
  books = addBatch(books, {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 5_000, BBB: 4_000}, prices: {AAA: 50, BBB: 20}});
  books = addBatch(books, {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 1}, prices: {AAA: 50}});
  assert.equal(books.batches.length, 1);
  assert.deepEqual(books.batches[0], {
    day: '2026-01-05', book: 'reference', rule: 'equal', cash: 1_000,
    positions: [{symbol: 'AAA', dollars: 5_000, price: 50}, {symbol: 'BBB', dollars: 4_000, price: 20}],
  });
});

test('a stock without a price that day is left out of the batch and kept as cash', () => {
  const books = addBatch(emptyBooks(), {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 5_000, ZZZ: 5_000}, prices: {AAA: 50}});
  assert.deepEqual(books.batches[0].positions.map(p => p.symbol), ['AAA']);
  assert.equal(books.batches[0].cash, 5_000);
});

test('a batch is scored at 4 and 13 weeks as too early, and at 26 weeks for good', () => {
  // AAA falls 20% by day 10, then climbs to +30% of its start by day 182; the batch keeps 5,000 as cash.
  const aaa = i => i <= 10 ? 100 - 2 * i : 80 + 50 * (i - 10) / 172;
  const log = logOf('2026-01-05', 200, {AAA: aaa, SPY: i => 400 + i});
  const books = addBatch(emptyBooks(), {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 5_000}, prices: {AAA: 100}});
  const score = scoreBatch(books.batches[0], log, '2026-07-20');
  assert.equal(score.at4.tooEarly, true);
  assert.equal(score.at13.tooEarly, true);
  assert.equal(score.at26.tooEarly, false);
  close(score.at26.returnPercent, (5_000 + 5_000 * 1.3) / 10_000 * 100 - 100);
  close(score.at26.worstPercent, -10);
  assert.equal(score.at26.lostMoney, false);
  close(score.at4.worstPercent, -10);
});

test('no reading before its time, and none when the log has no price on or after the start', () => {
  const log = logOf('2026-01-05', 20, {AAA: () => 100});
  const books = addBatch(emptyBooks(), {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 5_000}, prices: {AAA: 100}});
  const score = scoreBatch(books.batches[0], log, '2026-01-25');
  assert.equal(score.at4, undefined);
  assert.equal(score.at26, undefined);
});

test('the scoreboard says "too early" until 8 batches are scored, then gives each rule its figures', () => {
  const log = logOf('2026-01-05', 300, {AAA: i => 100 + i * 0.1, BBB: i => 100 - i * 0.05, SPY: i => 400 + i * 0.2});
  let books = emptyBooks();
  for (let week = 0; week < 9; week++) {
    const day = new Date(Date.parse('2026-01-05') + week * 7 * 86_400_000).toISOString().slice(0, 10);
    const priceA = 100 + week * 7 * 0.1, priceB = 100 - week * 7 * 0.05, spy = 400 + week * 7 * 0.2;
    books = addBatch(books, {day, book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 5_000, BBB: 5_000}, prices: {AAA: priceA, BBB: priceB}});
    books = addBatch(books, {day, book: 'reference', rule: 'market', cash: 10_000, amounts: {SPY: 10_000}, prices: {SPY: spy}});
  }
  const early = scoreboard(books, log, '2026-07-10');
  const equalEarly = early.find(r => r.rule === 'equal');
  assert.equal(equalEarly.tooEarly, true);
  assert.equal(equalEarly.scored, 1);

  const later = scoreboard(books, log, '2026-10-31');
  const equal = later.find(r => r.rule === 'equal');
  assert.equal(equal.scored, 9);
  assert.equal(equal.tooEarly, false);
  assert.equal(typeof equal.averagePercent, 'number');
  assert.equal(typeof equal.typicalPercent, 'number');
  assert.equal(typeof equal.oneInTenPercent, 'number');
  assert.ok(equal.oneInTenPercent <= equal.typicalPercent);
  assert.equal(equal.lostShare, 0);
  assert.equal(typeof equal.gapToMarketPercent, 'number');
  assert.equal(later.find(r => r.rule === 'market').gapToMarketPercent, 0);
  assert.equal(later.find(r => r.rule === 'ai').scored, 0);
});

test('a week is due when no batch of that book is a week old or newer', () => {
  let books = emptyBooks();
  assert.equal(weekIsDue(books, 'reference', '2026-01-05'), true);
  books = addBatch(books, {day: '2026-01-05', book: 'reference', rule: 'equal', cash: 10_000, amounts: {AAA: 1}, prices: {AAA: 1}});
  assert.equal(weekIsDue(books, 'reference', '2026-01-09'), false);
  assert.equal(weekIsDue(books, 'reference', '2026-01-12'), true);
  assert.equal(weekIsDue(books, 'p1', '2026-01-09'), true);
});
