'use strict';
// Run with: npm run test:tools
const {test, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {buyMoveRoutes, MOST_ANSWERS} = require('./buy-move-routes');

const NOW = new Date('2026-11-29T15:10:00.000Z');
const FIGURES = {seventh: {stocks: 202, profit: {mean: 9.3, median: 3.6}, market: {sp500: 10.2}}};
// Made-up portfolios, stocks and figures only: this repository is public.
const stock = (symbol, more = {}) => ({
  symbol, name: `${symbol} Corp`, price: 120, cases: {bad: 41, good: 85}, swings: 61,
  watch: {word: 'BUY SOME'}, facts: {mark: 'DIP BUY', belowHigh: 38, salesGrowth: 24}, ...more,
});
const moveBody = (portfolio = 'p1', cash = 6000) => ({
  portfolio,
  accounts: [
    {id: portfolio, value: 60000, cashToUse: cash, lossBudget: 3000, limitPercent: 10, holdings: [{symbol: 'FND', name: 'FND Fund', share: 70}]},
    {id: 'p2', value: 30000, cashToUse: 1500, lossBudget: 1500, wholeShares: true, holdings: []},
  ],
  stocks: [stock('CCC'), stock('DDD'), stock('EEE', {reason: 'owner'})],
  lines: [{account: portfolio, symbol: 'CCC', amount: 2400}, {account: 'p2', symbol: 'DDD', amount: 960}],
  mix: {bad: -1100, good: 2900, plainBad: -1400},
});
const MOVE = 'p1=60,p2=15|p1:CCC|p2:DDD';
const page = {title: 'Example Power raises its outlook', url: 'https://news.example.com/outlook'};
const moveAnswer = {
  ok: true, links: [page], model: 'claude-example-1', version: '9.9.9', costUsd: 0.9, seconds: 200,
  output: {
    idea: 'Buy the two picks, a little less of the one that reports soon.', decision: 'BUY',
    buys: [
      {portfolio: 'p1', symbol: 'CCC', amount: 2000, why: 'Results are due in twelve days.'},
      {portfolio: 'p2', symbol: 'DDD', amount: 840, why: 'Seven whole shares fit the budget.'},
    ],
    watch: ['Both picks are in one industry.'],
    sources: [page],
  },
};

let storage, server, base, runs, installed;

/** Stands in for Claude Code: notes each question and answers when the test says so. Nothing here starts Claude Code. */
function start(options = {}) {
  const quiet = {log() {}, warn() {}};
  const routes = buyMoveRoutes({
    storage, available: () => installed, now: () => NOW, log: quiet, figures: FIGURES, retryMs: 1,
    ask: question => new Promise(resolve => runs.push({question, resolve})), ...options,
  });
  const store = createStoreServer({storage, routes: [routes]});
  return new Promise(resolve => store.listen(0, '127.0.0.1', () => resolve(store)));
}

beforeEach(async () => {
  storage = createMemoryStorage();
  runs = [];
  installed = true;
  server = await start();
  base = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  server.close();
});

/** The status and the body, without the stamp the store's server puts on every answer ("store": which store it is). */
const answerOf = async response => {
  const {store, ...body} = await response.json();
  return {status: response.status, body};
};
const get = (portfolio = 'p1', move = MOVE) =>
  fetch(`${base}/claude/buy-move/${encodeURIComponent(portfolio)}${move === null ? '' : `?move=${encodeURIComponent(move)}`}`).then(answerOf);
const post = body => fetch(`${base}/claude/buy-move`, {
  method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body),
}).then(answerOf);

async function asked(count) {
  for (let i = 0; i < 400 && runs.length < count; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(runs.length, count);
}

async function settled(portfolio = 'p1', move = MOVE) {
  for (let i = 0; i < 400; i++) {
    const {body} = await get(portfolio, move);
    if (!body.asking) {
      return body;
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('still asking');
}

test('nothing asked yet: a move has no answer, and nothing is being asked', async () => {
  const {status, body} = await get();
  assert.equal(status, 200);
  assert.deepEqual(body, {state: 'none'});
});

test('the AI\'s move is asked for and kept under the shown portfolio\'s id with the move\'s fingerprint', async () => {
  const started = await post(moveBody());
  assert.equal(started.status, 202);
  assert.deepEqual(started.body, {state: 'asking', asking: {portfolio: 'p1', move: MOVE}});
  await asked(1);
  assert.match(runs[0].question, /- p1: worth \$60,000; cash to use \$6,000/);
  assert.match(runs[0].question, /- p2: .*whole shares only/);
  assert.match(runs[0].question, /\+9\.3%/, 'what the tests say of every DIP BUY');
  assert.equal((await get()).body.state, 'asking');
  runs[0].resolve(moveAnswer);
  const body = await settled();
  assert.equal(body.state, 'done');
  const kept = body.answer;
  assert.equal(kept.asked, NOW.toISOString());
  assert.equal(kept.move, MOVE);
  assert.equal(kept.decision, 'BUY');
  assert.deepEqual(kept.buys.map(b => [b.portfolio, b.symbol, b.amount]), [['p1', 'CCC', 2000], ['p2', 'DDD', 840]]);
  assert.deepEqual(kept.sources, [page]);
  assert.equal(kept.model, 'claude-example-1');
  const stored = (await storage.read('buy-move-answers')).value;
  assert.equal(stored.v, 1);
  assert.deepEqual(stored.answers.p1, [kept]);
});

test('an answer is found only for the portfolio and the move it was made for', async () => {
  await post(moveBody());
  await asked(1);
  runs[0].resolve(moveAnswer);
  await settled();
  assert.equal((await get('p1', 'p1=59,p2=15|p1:CCC|p2:DDD')).body.state, 'none', 'cash spent: another move');
  assert.equal((await get('p3')).body.state, 'none');
});

// An answer made before the AI was told the bad and good case only (no "recipe" on it, 2026-11-29) could name a typical
// case, which the owner had removed from the page: it is not shown, and the move can be asked for again. It stays kept.
test('an answer made under an earlier recipe is not shown, and the move can be asked again; it stays kept', async () => {
  const old = {asked: '2026-11-29T10:00:00.000Z', move: MOVE, decision: 'BUY', idea: 'Best tested figures: typical +4.3%.',
    buys: [{portfolio: 'p1', symbol: 'CCC', amount: 2000, why: 'Bad case -23%, typical +4.3%.'}], watch: [], sources: []};
  await storage.merge('buy-move-answers', {v: 1, answers: {p1: [old]}});
  assert.deepEqual((await get()).body, {state: 'none'});
  assert.equal((await post(moveBody())).status, 202);
  await asked(1);
  runs[0].resolve(moveAnswer);
  const body = await settled();
  assert.equal(body.state, 'done');
  assert.equal(body.answer.recipe, 2);
  assert.doesNotMatch(body.answer.idea, /typical/);
  assert.equal((await storage.read('buy-move-answers')).value.answers.p1.length, 1, 'one answer a move: the new one');
});

test('the Watchlist AI\'s own few words go into the question, read from what is kept of its views', async () => {
  await storage.merge('claude-views', {views: {CCC: {'2026-11-28': {view: 'BUY SOME', short: 'Orders keep growing', why: '.', sources: []}}}});
  await post(moveBody());
  await asked(1);
  assert.match(runs[0].question, /the Watchlist's AI says buy some \("Orders keep growing"\)/);
});

test('one ask at a time; a request that is not the page\'s own is refused; without Claude Code nothing is asked', async () => {
  await post(moveBody());
  assert.deepEqual((await post(moveBody('p1', 5000))).body, {state: 'busy'});
  runs[0].resolve(moveAnswer);
  await settled();
  assert.equal((await post({...moveBody(), accounts: []})).status, 400);
  assert.equal((await get('not an id!')).status, 400);
  assert.equal((await get('p1', null)).status, 400);
  assert.equal((await get('p1', 'DROP TABLE')).status, 400);
  installed = false;
  const refused = await post(moveBody());
  assert.equal(refused.status, 503);
  assert.deepEqual(refused.body, {state: 'failed', reason: 'not-installed'});
  assert.equal(runs.length, 1);
});

test('an answer that is not usable is said as a failure, and nothing is kept', async () => {
  await post(moveBody());
  await asked(1);
  runs[0].resolve({...moveAnswer, output: {...moveAnswer.output, idea: ''}});
  const body = await settled();
  assert.deepEqual(body, {state: 'failed', reason: 'no-answer'});
  assert.equal((await storage.read('buy-move-answers')).value, null);
});

test('a busy Claude is asked again; the newest answers are kept, one per move', async () => {
  await post(moveBody());
  await asked(1);
  runs[0].resolve({ok: false, reason: 'busy'});
  await asked(2);
  runs[1].resolve(moveAnswer);
  assert.equal((await settled()).state, 'done');
  for (let cash = 1; cash <= MOST_ANSWERS; cash++) {
    await post(moveBody('p1', 6000 - cash * 100));
    await asked(2 + cash);
    runs[1 + cash].resolve(moveAnswer);
    await settled('p1', `p1=${60 - cash},p2=15|p1:CCC|p2:DDD`);
  }
  const kept = (await storage.read('buy-move-answers')).value.answers.p1;
  assert.equal(kept.length, MOST_ANSWERS);
  assert.equal(kept.some(it => it.move === MOVE), false, 'the oldest went first');
});
