'use strict';
// Run with: npm run test:tools
//
// The Watchlist and the Portfolio view each have an AI of their own, and the two are kept apart (the owner, 2026-11-26:
// "watchlist and portfolio are completely separate and should not be mixed"). The Watchlist's AI is told about a stock
// alone, never what is owned of it; the Portfolio view's AI is told the portfolio it judges against. What each said is
// kept under a key of its own, and neither address hands out the other's records.
const {test, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {listFrom, promptFor} = require('./claude-view');
const {viewRoutes} = require('./view-routes');
const {portfolioRoutes} = require('./portfolio-routes');

const NOW = new Date('2026-11-26T15:10:00.000Z');
const FIGURES = {seventh: {stocks: 202, profit: {mean: 9.3, median: 3.6}, market: {sp500: 10.2}}};
// Made-up stocks and figures only: this repository is public.
const facts = {mark: 'DIP BUY', belowHigh: 38, swings: 61, salesGrowth: 24};

test('the Watchlist AI is told a stock and its figures, never what is owned of it, however much the page sends', () => {
  const owned = {
    symbol: 'CCC', name: 'CCC Corp', facts,
    share: 37.5, gain: 12.25, shares: 4321, value: 98765, held: true, portfolio: 'p1', cashShare: 19, holdings: [{symbol: 'AAA', share: 50}],
  };
  const checked = listFrom({list: [owned], portfolio: 'p1', holdings: [{symbol: 'AAA', share: 50}]});
  assert.equal(checked.ok, true);
  assert.deepEqual(Object.keys(checked.list[0]).sort(), ['facts', 'name', 'symbol']);
  const question = promptFor(checked.list[0], '');
  // ("Held by institutions" and "owners who paid less" are figures of the stock itself, and are in it.)
  for (const said of ['37.5', '12.25', '4321', '98765', 'p1', 'AAA', 'portfolio', 'you hold', 'you own', 'your account', 'share of', 'cash']) {
    assert.ok(!question.toLowerCase().includes(said.toLowerCase()), `the question says "${said}"`);
  }
});

test('the figures the Watchlist AI may be told are the stock\'s own: an owned figure among them is refused', () => {
  const checked = listFrom({list: [{symbol: 'CCC', name: 'CCC Corp', facts: {...facts, share: 37.5}}]});
  assert.equal(checked.ok, false);
});

let storage, server, base, runs;

function start() {
  const quiet = {log() {}, warn() {}};
  const ask = kind => question => new Promise(resolve => runs.push({kind, question, resolve}));
  const common = {storage, available: () => true, now: () => NOW, log: quiet, figures: FIGURES, retryMs: 1};
  const store = createStoreServer({
    storage,
    routes: [viewRoutes({...common, run: ask('view')}), portfolioRoutes({...common, stands: ask('stands'), mix: ask('mix')})],
  });
  return new Promise(resolve => store.listen(0, '127.0.0.1', () => resolve(store)));
}

beforeEach(async () => {
  storage = createMemoryStorage();
  runs = [];
  server = await start();
  base = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => server.close());

const get = path => fetch(`${base}${path}`).then(response => response.json());
const post = (path, body) => fetch(`${base}${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})
  .then(async response => ({status: response.status, body: await response.json()}));

async function until(check) {
  for (let i = 0; i < 400; i++) {
    if (await check()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('waited too long');
}

test('each AI keeps what it said under its own key, and neither address hands out the other\'s records', async () => {
  // The Watchlist AI on a stock, then the Portfolio view's AI on a portfolio that holds it.
  assert.equal((await post('/claude/views', {list: [{symbol: 'CCC', name: 'CCC Corp', facts}]})).status, 202);
  await until(() => runs.length === 1);
  runs[0].resolve({ok: true, output: {view: 'WAIT', short: 'Results next week', why: 'It reports next week.', sources: []}, links: [], model: 'm', version: 'v'});
  await until(async () => !(await get('/claude/views')).asking);

  const stands = {
    portfolio: 'p1', holdings: [{symbol: 'AAA', name: 'AAA Inc', share: 60, gain: 4, facts}], cashShare: 40,
    candidates: [{symbol: 'CCC', name: 'CCC Corp', facts}],
  };
  assert.equal((await post('/claude/portfolio/stands', stands)).status, 202);
  await until(() => runs.length === 2);
  assert.equal(runs[1].kind, 'stands');
  runs[1].resolve({
    ok: true, links: [], model: 'm', version: 'v',
    output: {stands: {leans: 'One industry', lacks: 'Anything calm', why: 'Most of it rides on one industry.'},
      rows: [{symbol: 'CCC', word: 'SKIP', short: 'Same bet', why: 'It moves with AAA.'}], sources: []},
  });
  await until(async () => !(await get('/claude/portfolio')).asking);

  const views = await get('/claude/views'), portfolio = await get('/claude/portfolio');
  assert.ok(views.views?.CCC, 'the Watchlist AI\'s view is kept');
  assert.ok(portfolio.readings?.p1, 'the Portfolio AI\'s reading is kept');
  const viewsSaid = JSON.stringify(views), portfolioSaid = JSON.stringify(portfolio);
  assert.ok(!viewsSaid.includes('One industry') && !viewsSaid.includes('Same bet') && !viewsSaid.includes('p1'),
    'the Watchlist\'s address hands out nothing of the Portfolio AI');
  assert.ok(!portfolioSaid.includes('Results next week') && !portfolioSaid.includes('WAIT'),
    'the Portfolio view\'s address hands out nothing of the Watchlist AI');
  // And they are two records of the store, not one.
  assert.ok((await storage.read('claude-views')).value);
  assert.ok((await storage.read('portfolio-ai')).value);
  assert.ok(!JSON.stringify((await storage.read('claude-views')).value).includes('One industry'));
});
