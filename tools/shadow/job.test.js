'use strict';
// The recorder's weekly shadow step: it keeps the books under their own key, says how it went under its own status
// key, and never makes the daily recording fail. Made-up data; the memory storage.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createMemoryStorage} = require('../store/storage-memory');
const {recordShadow, BOOKS_KEY, STATUS_KEY} = require('./job');

const now = new Date('2026-05-04T21:00:00Z');
const batch = {day: '2026-05-04', book: 'reference', rule: 'market', cash: 0, positions: [{symbol: 'SPY', dollars: 10_000, price: 500}]};

test('keeps the books under their own key and its outcome under its own status', async () => {
  const storage = createMemoryStorage({log: {v: 1, days: {}}});
  const result = await recordShadow({
    storage, day: '2026-05-04', stocks: [], spy: 500, now,
    record: ({books}) => ({...books, batches: [...books.batches, batch]}),
  });
  assert.equal(result.ok, true);
  assert.deepEqual((await storage.read(BOOKS_KEY)).value, {v: 1, batches: [batch]});
  const status = (await storage.read(STATUS_KEY)).value;
  assert.deepEqual({...status, scoreboard: undefined}, {ranAt: now.toISOString(), ok: true, day: '2026-05-04', added: 1, batches: 1, scoreboard: undefined});
  assert.deepEqual((await storage.read('log')).value, {v: 1, days: {}});
});

test('keeps the reference book\'s scoreboard with its status, for the page to show', async () => {
  const storage = createMemoryStorage({log: {v: 1, days: {}}});
  await recordShadow({
    storage, day: '2026-05-04', stocks: [], spy: 500, now,
    record: ({books}) => ({...books, batches: [...books.batches, batch]}),
  });
  const {scoreboard} = (await storage.read(STATUS_KEY)).value;
  assert.equal(scoreboard.length, 9, 'every rule, the move of the AI among them');
  assert.deepEqual(scoreboard.find(r => r.rule === 'market'), {rule: 'market', batches: 1, scored: 0, tooEarly: true, interim: 0});
});

test('writes nothing to the books when the week adds nothing', async () => {
  const storage = createMemoryStorage();
  await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: ({books}) => books});
  assert.equal((await storage.read(BOOKS_KEY)).value, null);
  assert.equal((await storage.read(STATUS_KEY)).value.added, 0);
});

test('a failure is kept in its status and never thrown', async () => {
  const storage = createMemoryStorage();
  const result = await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: () => { throw new Error('boom'); }});
  assert.equal(result.ok, false);
  const status = (await storage.read(STATUS_KEY)).value;
  assert.equal(status.ok, false);
  assert.equal(status.message, 'The weekly shadow purchase could not be worked out.');
});

test('passes the portfolios book from the store to the week', async () => {
  const portfolios = {v: 2, active: 'p1', portfolios: []};
  const storage = createMemoryStorage({portfolios});
  let seen;
  await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: o => { seen = o.portfolios; return o.books; }});
  assert.deepEqual(seen, portfolios);
});

test('hands the kept AI reviews of the Buy plan to the weekly purchase', async () => {
  const reviews = {v: 1, reviews: {p1: []}};
  const storage = createMemoryStorage({log: {v: 1, days: {}}, 'buy-plan-reviews': reviews});
  let given;
  await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: o => (given = o.reviews, o.books)});
  assert.deepEqual(given, reviews);
});

test('hands what the Watchlist\'s AI said to the weekly purchase, for the plan from its picks', async () => {
  const views = {v: 1, views: {AAA: {'2026-05-01': {view: 'BUY SOME', short: 'Strong orders'}}}};
  const storage = createMemoryStorage({log: {v: 1, days: {}}, 'claude-views': views});
  let given;
  await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: o => (given = o.views, o.books)});
  assert.deepEqual(given, views);
});

test('hands the kept AI moves to the weekly purchase, for the rule "ai-move"', async () => {
  const moves = {v: 1, answers: {p1: []}};
  const storage = createMemoryStorage({log: {v: 1, days: {}}, 'buy-move-answers': moves});
  let given;
  await recordShadow({storage, day: '2026-05-04', stocks: [], spy: 500, now, record: o => (given = o.moves, o.books)});
  assert.deepEqual(given, moves);
});
