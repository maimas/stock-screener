'use strict';
// Run with: npm run test:tools
const {test, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {localDay} = require('../store/day');
const {portfolioRoutes} = require('./portfolio-routes');

const NOW = new Date('2026-11-26T15:10:00.000Z');
const DAY = localDay(NOW);
const FIGURES = {seventh: {stocks: 202, profit: {mean: 9.3, median: 3.6}, market: {sp500: 10.2}}};
// Made-up stocks and figures only: this repository is public.
const facts = {mark: 'DIP BUY', belowHigh: 38, swings: 61, salesGrowth: 24};
const holding = (symbol, share) => ({symbol, name: `${symbol} Holdings Inc`, share, gain: 5, facts});
const candidate = symbol => ({symbol, name: `${symbol} Corp`, facts, movesWith: ['AAA']});
const standsBody = (portfolio = 'p1') => ({
  portfolio, holdings: [holding('AAA', 50), holding('BBB', 30)], cashShare: 20, limitPercent: 10, candidates: [candidate('CCC'), candidate('DDD')],
});
const mixBody = (portfolio = 'p1') => ({
  portfolio, holdings: [holding('AAA', 50), holding('BBB', 30)], cashShare: 20, ticked: [candidate('CCC'), candidate('DDD')],
});
const page = {title: 'Example Power raises its outlook', url: 'https://news.example.com/outlook'};
const standsAnswer = {
  ok: true, links: [page], model: 'claude-example-1', version: '9.9.9', costUsd: 0.3, seconds: 80,
  output: {
    stands: {leans: 'One industry', lacks: 'Anything calm', why: 'Most of it rides on one industry.'},
    rows: [{symbol: 'CCC', word: 'ADD', short: 'Fills a gap', why: 'It moves apart.'}, {symbol: 'DDD', word: 'SKIP', short: 'Same bet', why: 'It overlaps AAA.'}],
    sources: [page],
  },
};
const mixAnswer = {
  ok: true, links: [], model: 'claude-example-1', version: '9.9.9', costUsd: 0.1, seconds: 40,
  output: {first: 'CCC', short: 'Adds what is missing', why: 'CCC moves apart from what is held.', sources: []},
};

let storage, server, base, runs, installed;

/** Stands in for Claude Code: notes each question and answers when the test says so. */
function start(options = {}) {
  const asker = kind => question => new Promise(resolve => runs.push({kind, question, resolve}));
  const quiet = {log() {}, warn() {}};
  const routes = portfolioRoutes({
    storage, available: () => installed, now: () => NOW, log: quiet, figures: FIGURES, retryMs: 1,
    stands: asker('stands'), mix: asker('mix'), ...options,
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

const get = () => fetch(`${base}/claude/portfolio`).then(async response => ({status: response.status, body: await response.json()}));
const post = (kind, body) => fetch(`${base}/claude/portfolio/${kind}`, {
  method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body),
}).then(async response => ({status: response.status, body: await response.json()}));

async function asked(count) {
  for (let i = 0; i < 400 && runs.length < count; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(runs.length, count);
}

async function settled() {
  for (let i = 0; i < 400; i++) {
    const {body} = await get();
    if (!body.asking) {
      return body;
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('still asking');
}

test('nothing asked yet: no readings, no mixes, nothing being asked', async () => {
  const {status, body} = await get();
  assert.equal(status, 200);
  assert.deepEqual(body.readings, {});
  assert.deepEqual(body.mixes, {});
  assert.deepEqual(body.failed, {});
  assert.equal('asking' in body, false);
});

test('a portfolio is asked about, and its reading is kept under its id and the day', async () => {
  const started = await post('stands', standsBody());
  assert.equal(started.status, 202);
  assert.equal(started.body.state, 'asking');
  await asked(1);
  assert.equal(runs[0].kind, 'stands');
  assert.match(runs[0].question, /AAA Holdings Inc \(AAA\): 50% of the portfolio/);
  assert.match(runs[0].question, /\+9\.3%/);
  const during = await get();
  assert.deepEqual(during.body.asking, {portfolio: 'p1', kind: 'stands', symbols: ['CCC', 'DDD']});
  runs[0].resolve(standsAnswer);
  const body = await settled();
  const reading = body.readings.p1[DAY];
  assert.equal(reading.stands.leans, 'One industry');
  assert.deepEqual(Object.keys(reading.rows), ['CCC', 'DDD']);
  assert.deepEqual(reading.holdings, ['AAA', 'BBB']);
  assert.equal(reading.model, 'claude-example-1');
  assert.equal(reading.version, '9.9.9');
  assert.deepEqual(body.failed, {});
});

test('one thing is asked at a time: a second request while one runs is answered busy', async () => {
  await post('stands', standsBody());
  await asked(1);
  const second = await post('mix', mixBody('p2'));
  assert.equal(second.status, 429);
  assert.equal(second.body.state, 'busy');
  runs[0].resolve(standsAnswer);
  await settled();
  assert.equal((await post('mix', mixBody('p2'))).status, 202);
});

test('mixes of one day are kept side by side, and older days stay', async () => {
  await storage.merge('portfolio-ai', {v: 1, readings: {p1: {'2026-11-20': {stands: {leans: 'old'}}}}, mixes: {p1: {'2026-11-20': [{first: 'OLD'}]}}});
  await post('mix', mixBody());
  await asked(1);
  assert.equal(runs[0].kind, 'mix');
  assert.match(runs[0].question, /ticked/i);
  runs[0].resolve(mixAnswer);
  await settled();
  await post('mix', {...mixBody(), ticked: [candidate('DDD'), candidate('CCC'), candidate('EEE')]});
  await asked(2);
  runs[1].resolve({...mixAnswer, output: {...mixAnswer.output, first: 'EEE'}});
  const body = await settled();
  assert.deepEqual(body.mixes.p1['2026-11-20'], [{first: 'OLD'}]);
  assert.deepEqual(body.mixes.p1[DAY].map(it => it.first), ['CCC', 'EEE']);
  assert.deepEqual(body.mixes.p1[DAY][1].symbols, ['DDD', 'CCC', 'EEE']);
  assert.deepEqual(body.readings.p1['2026-11-20'], {stands: {leans: 'old'}});
});

test('a run that fails is said for that portfolio, and a new ask clears it', async () => {
  await post('stands', standsBody());
  await asked(1);
  runs[0].resolve({ok: false, reason: 'timeout'});
  const body = await settled();
  assert.deepEqual(body.failed, {p1: {kind: 'stands', reason: 'timeout'}});
  assert.equal(body.readings.p1, undefined);
  await post('stands', standsBody());
  await asked(2);
  assert.deepEqual((await get()).body.failed, {});
  runs[1].resolve(standsAnswer);
  await settled();
});

test('an answer that is not usable is a failure, not a reading', async () => {
  await post('mix', mixBody());
  await asked(1);
  runs[0].resolve({...mixAnswer, output: {...mixAnswer.output, first: 'ZZZ'}});
  const body = await settled();
  assert.deepEqual(body.failed, {p1: {kind: 'mix', reason: 'no-answer'}});
});

test('while Claude is busy with something else the question waits and is asked again', async () => {
  await post('stands', standsBody());
  await asked(1);
  runs[0].resolve({ok: false, reason: 'busy'});
  await asked(2);
  runs[1].resolve(standsAnswer);
  const body = await settled();
  assert.equal(body.readings.p1[DAY].stands.why, 'Most of it rides on one industry.');
});

test('requests that are not right are refused before anything is asked', async () => {
  assert.equal((await post('stands', {...standsBody(), portfolio: 'Joe\'s IRA'})).status, 400);
  assert.equal((await post('mix', {...mixBody(), ticked: [candidate('CCC')]})).status, 400);
  assert.equal((await post('stands', {...standsBody(), holdings: [], candidates: []})).status, 400);
  installed = false;
  const missing = await post('stands', standsBody());
  assert.equal(missing.status, 503);
  assert.equal(missing.body.reason, 'not-installed');
  assert.equal(runs.length, 0);
});

test('other addresses under /claude are left to the other routes', async () => {
  const other = await fetch(`${base}/claude/views`);
  assert.equal(other.status, 404);
  const wrong = await fetch(`${base}/claude/portfolio`, {method: 'DELETE'});
  assert.equal(wrong.status, 405);
});
