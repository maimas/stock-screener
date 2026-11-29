'use strict';
// Run with: npm run test:tools
const {test, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {buyPlanRoutes, planFingerprint, MOST_REVIEWS} = require('./buy-plan-routes');
const review = require('./buy-plan-review');

const NOW = new Date('2026-11-28T15:10:00.000Z');
const FIGURES = {seventh: {stocks: 202, profit: {mean: 9.3, median: 3.6}, market: {sp500: 10.2}}};
// Made-up stocks and figures only: this repository is public.
const facts = {mark: 'DIP BUY', belowHigh: 38, swings: 61, salesGrowth: 24};
const pick = (symbol, amount) => ({
  symbol, name: `${symbol} Corp`, amount, riskShare: 0.5, score: {total: 71, fit: 80, tested: 63, context: 55},
  cases: {bad: 41, typical: 9, good: 60}, swings: 61, facts,
});
const planBody = (portfolio = 'p1', picks = [pick('CCC', 1200), pick('DDD', 800)]) => ({
  portfolio, portfolioValue: 50000, cashToUse: 2500, lossBudget: 2500, invested: picks.reduce((sum, it) => sum + it.amount, 0),
  holdings: [{symbol: 'AAA', name: 'AAA Holdings Inc', share: 50}], picks,
  leftOut: [{symbol: 'EEE', name: 'EEE Inc', score: 40, reason: 'score'}],
  mix: {bad: -700, typical: 180, good: 1100, plainBad: -820},
});
const PLAN = 'CCC:1200|DDD:800';
const page = {title: 'Example Power raises its outlook', url: 'https://news.example.com/outlook'};
const reviewAnswer = {
  ok: true, links: [page], model: 'claude-example-1', version: '9.9.9', costUsd: 0.6, seconds: 120,
  output: {
    verdict: 'ADJUST', summary: 'A sound plan, but one pick reports results soon.',
    picks: [
      {symbol: 'CCC', action: 'KEEP', changePercent: 0, why: 'Its tested cases back the amount.'},
      {symbol: 'DDD', action: 'LESS', changePercent: -25, why: 'Results are due in two days.'},
    ],
    add: [{symbol: 'EEE', why: 'It moves apart from both picks.'}],
    watch: ['Both picks are in one industry.'],
    sources: [page],
  },
};

let storage, server, base, runs, installed;

/** Stands in for Claude Code: notes each question and answers when the test says so. Nothing here starts Claude Code. */
function start(options = {}) {
  const quiet = {log() {}, warn() {}};
  const routes = buyPlanRoutes({
    storage, available: () => installed, now: () => NOW, log: quiet, figures: FIGURES, retryMs: 1,
    review: question => new Promise(resolve => runs.push({question, resolve})), ...options,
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

const answerOf = async response => ({status: response.status, body: await response.json()});
/** The state of one portfolio's plan; a plan of null asks without naming one. */
const get = (portfolio = 'p1', plan = PLAN) =>
  fetch(`${base}/claude/buy-plan-review/${encodeURIComponent(portfolio)}${plan === null ? '' : `?plan=${encodeURIComponent(plan)}`}`).then(answerOf);
const post = body => fetch(`${base}/claude/buy-plan-review`, {
  method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body),
}).then(answerOf);

async function asked(count) {
  for (let i = 0; i < 400 && runs.length < count; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(runs.length, count);
}

async function settled(portfolio = 'p1', plan = PLAN) {
  for (let i = 0; i < 400; i++) {
    const {body} = await get(portfolio, plan);
    if (!body.asking) {
      return body;
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('still asking');
}

test('nothing asked yet: a plan has no review, and nothing is being asked', async () => {
  const {status, body} = await get();
  assert.equal(status, 200);
  assert.equal(body.state, 'none');
  assert.equal('review' in body, false);
  assert.equal('asking' in body, false);
});

test('a plan is reviewed, and the review is kept under the portfolio\'s id with the plan\'s fingerprint', async () => {
  const started = await post(planBody());
  assert.equal(started.status, 202);
  assert.deepEqual({state: started.body.state, asking: started.body.asking}, {state: 'asking', asking: {portfolio: 'p1', plan: PLAN}});
  await asked(1);
  assert.match(runs[0].question, /CCC Corp \(CCC\): buy \$1,200/);
  assert.match(runs[0].question, /\+9\.3%/, 'what the tests say of every DIP BUY');
  assert.doesNotMatch(runs[0].question, /p1/);
  const during = await get();
  assert.equal(during.body.state, 'asking');
  assert.deepEqual(during.body.asking, {portfolio: 'p1', plan: PLAN});
  runs[0].resolve(reviewAnswer);
  const body = await settled();
  assert.equal(body.state, 'done');
  const kept = body.review;
  assert.equal(kept.asked, NOW.toISOString(), 'the time it was made');
  assert.equal(kept.plan, PLAN);
  assert.equal(kept.verdict, 'ADJUST');
  assert.deepEqual(kept.picks.map(it => [it.symbol, it.action, it.changePercent]), [['CCC', 'KEEP', 0], ['DDD', 'LESS', -25]]);
  assert.deepEqual(kept.add, [{symbol: 'EEE', why: 'It moves apart from both picks.'}]);
  assert.deepEqual(kept.sources, [{title: page.title, url: page.url}]);
  assert.equal(kept.model, 'claude-example-1');
  assert.equal(kept.version, '9.9.9');
  const stored = (await storage.read('buy-plan-reviews')).value;
  assert.equal(stored.v, 1);
  assert.deepEqual(stored.reviews.p1, [kept]);
});

test('a review is found only for the portfolio and the plan it was made for', async () => {
  await post(planBody());
  await asked(1);
  runs[0].resolve(reviewAnswer);
  await settled();
  assert.equal((await get('p1', 'CCC:1300|DDD:800')).body.state, 'none', 'an amount changed: another plan');
  assert.equal((await get('p2', PLAN)).body.state, 'none');
  assert.equal((await get('p1', PLAN)).body.state, 'done');
});

test('the plan\'s fingerprint is the same here as in the recipe, and the page can make it from its picks', () => {
  assert.equal(planFingerprint, review.planFingerprint);
  assert.equal(planFingerprint([{symbol: 'DDD', amount: 800}, {symbol: 'CCC', amount: 1200}]), PLAN);
});

test('one thing is asked at a time: a second request while one runs is answered busy', async () => {
  await post(planBody());
  await asked(1);
  const second = await post(planBody('p2'));
  assert.equal(second.status, 429);
  assert.equal(second.body.state, 'busy');
  const elsewhere = await get('p2', PLAN);
  assert.equal(elsewhere.body.state, 'none');
  assert.deepEqual(elsewhere.body.asking, {portfolio: 'p1', plan: PLAN}, 'the page can tell what is being asked');
  runs[0].resolve(reviewAnswer);
  await settled();
  assert.equal((await post(planBody('p2'))).status, 202);
  await asked(2);
  runs[1].resolve(reviewAnswer);
  await settled('p2');
});

test('a run that fails is said for that portfolio and plan, and a new ask clears it', async () => {
  await post(planBody());
  await asked(1);
  runs[0].resolve({ok: false, reason: 'timeout'});
  const body = await settled();
  assert.deepEqual({state: body.state, reason: body.reason}, {state: 'failed', reason: 'timeout'});
  assert.equal((await get('p1', 'CCC:1300|DDD:800')).body.state, 'none', 'another plan did not fail');
  assert.equal((await storage.read('buy-plan-reviews')).value, null, 'nothing kept');
  await post(planBody());
  await asked(2);
  assert.equal((await get()).body.state, 'asking');
  runs[1].resolve(reviewAnswer);
  assert.equal((await settled()).state, 'done');
});

test('a failed ask of a plan that was reviewed before still hands out the earlier review', async () => {
  await post(planBody());
  await asked(1);
  runs[0].resolve(reviewAnswer);
  await settled();
  await post(planBody());
  await asked(2);
  runs[1].resolve({ok: false, reason: 'signed-out'});
  const body = await settled();
  assert.equal(body.state, 'failed');
  assert.equal(body.reason, 'signed-out');
  assert.equal(body.review.plan, PLAN);
});

test('an answer that is not usable is a failure, not a review', async () => {
  await post(planBody());
  await asked(1);
  runs[0].resolve({...reviewAnswer, output: {...reviewAnswer.output, picks: [{symbol: 'ZZZ', action: 'DROP', changePercent: 0, why: 'Not picked.'}]}});
  const body = await settled();
  assert.deepEqual({state: body.state, reason: body.reason}, {state: 'failed', reason: 'no-answer'});
});

test('while Claude is busy with something else the question waits and is asked again', async () => {
  await post(planBody());
  await asked(1);
  runs[0].resolve({ok: false, reason: 'busy'});
  await asked(2);
  assert.equal(runs[1].question, runs[0].question);
  runs[1].resolve(reviewAnswer);
  assert.equal((await settled()).state, 'done');
});

test('a new review of a plan replaces the one before; reviews of other plans and portfolios stay, the newest ones', async () => {
  const older = Array.from({length: MOST_REVIEWS}, (_, i) => ({plan: `OLD${i}:100`, summary: `Older ${i}.`}));
  await storage.merge('buy-plan-reviews', {v: 1, reviews: {p1: [{plan: PLAN, summary: 'The one before.'}, ...older], p2: [{plan: PLAN, summary: 'Of p2.'}]}});
  await post(planBody());
  await asked(1);
  runs[0].resolve(reviewAnswer);
  await settled();
  const stored = (await storage.read('buy-plan-reviews')).value.reviews;
  assert.equal(stored.p1.length, MOST_REVIEWS);
  assert.deepEqual(stored.p1.filter(it => it.plan === PLAN).map(it => it.summary), ['A sound plan, but one pick reports results soon.']);
  assert.equal(stored.p1.at(-1).plan, PLAN, 'the newest last');
  assert.equal(stored.p1.some(it => it.plan === 'OLD0:100'), false, 'the oldest is let go');
  assert.deepEqual(stored.p2, [{plan: PLAN, summary: 'Of p2.'}]);
  assert.equal(MOST_REVIEWS, 10);
});

test('requests that are not right are refused before anything is asked', async () => {
  assert.equal((await post({...planBody(), portfolio: 'Joe\'s IRA'})).status, 400);
  assert.equal((await post({...planBody(), picks: []})).status, 400);
  const refused = await post({...planBody(), cashToUse: 100});
  assert.equal(refused.status, 400);
  assert.equal(typeof refused.body.error, 'string');
  const notJson = await fetch(`${base}/claude/buy-plan-review`, {method: 'POST', headers: {'content-type': 'application/json'}, body: '{'});
  assert.equal(notJson.status, 400);
  installed = false;
  const missing = await post(planBody());
  assert.equal(missing.status, 503);
  assert.deepEqual({state: missing.body.state, reason: missing.body.reason}, {state: 'failed', reason: 'not-installed'});
  assert.equal(runs.length, 0);
});

test('a review is asked for by the portfolio\'s id and the plan\'s fingerprint, both checked', async () => {
  assert.equal((await get('Joe\'s IRA', PLAN)).status, 400);
  assert.equal((await get('p1', null)).status, 400);
  assert.equal((await get('p1', 'CCC:1200|ccc; rm')).status, 400);
  assert.equal((await get('p1', '')).status, 400);
  assert.equal((await fetch(`${base}/claude/buy-plan-review/%E0%A4%A?plan=${encodeURIComponent(PLAN)}`)).status, 400);
});

test('when the database does not answer, the page is told so', async () => {
  server.close();
  storage = {...createMemoryStorage(), read: async () => { throw new Error('down'); }};
  server = await start();
  base = `http://127.0.0.1:${server.address().port}`;
  const {status, body} = await get();
  assert.equal(status, 503);
  assert.equal(body.error, 'The database is not answering.');
});

test('other addresses under /claude are left to the other routes, and a wrong method is refused', async () => {
  assert.equal((await fetch(`${base}/claude/views`)).status, 404);
  assert.equal((await fetch(`${base}/claude/buy-plan-review/p1/more?plan=${encodeURIComponent(PLAN)}`)).status, 404);
  assert.equal((await fetch(`${base}/claude/buy-plan-reviews`)).status, 404);
  assert.equal((await fetch(`${base}/claude/buy-plan-review`)).status, 405);
  assert.equal((await fetch(`${base}/claude/buy-plan-review/p1?plan=${encodeURIComponent(PLAN)}`, {method: 'DELETE'})).status, 405);
  assert.equal(runs.length, 0);
});

// The owner, 2026-11-29: "show the watchlist best picks and then reason on the selections". The question carries what
// the Watchlist's AI said of each stock, its few words read from what this server keeps of that AI's views; the page
// sent only the words. The Watchlist's records are read, never changed.
test('the question carries the Watchlist AI\'s few words from what is kept, and those records are left as they were', async () => {
  const views = {v: 1, views: {
    CCC: {'2026-11-27': {view: 'BUY SOME', short: 'Strong orders', why: 'Orders grew.', sources: [], asked: '2026-11-27T10:00:00.000Z'}},
    EEE: {'2026-11-27': {view: 'WAIT', short: 'Results next week', why: 'Results soon.', sources: [], asked: '2026-11-27T10:00:00.000Z'}},
  }};
  await storage.merge('claude-views', views);
  const before = JSON.stringify((await storage.read('claude-views')).value);
  const body = planBody();
  body.picks[0].watch = {word: 'BUY SOME', place: 1};
  body.leftOut = [{symbol: 'EEE', name: 'EEE Inc', score: 40, reason: 'ai', watch: {word: 'WAIT'}}];
  assert.equal((await post(body)).status, 202);
  await asked(1);
  assert.match(runs[0].question, /CCC Corp \(CCC\)[^\n]*the Watchlist's AI says buy some, its 1st of its group \("Strong orders"\)/);
  assert.match(runs[0].question, /EEE Inc \(EEE\)[^\n]*the Watchlist's AI says wait \("Results next week"\)/);
  runs[0].resolve(reviewAnswer);
  assert.equal(JSON.stringify((await storage.read('claude-views')).value), before);
});
