'use strict';
// Run with: npm run test:tools
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createStoreServer} = require('../store/store-server');
const {createMemoryStorage} = require('../store/storage-memory');
const {brokerSyncRoutes, syncBroker} = require('./broker-sync-routes');

// Made-up symbols and round amounts only: this repository is public. Nothing here asks Alpaca: the broker is a fake.
const now = () => new Date('2026-11-20T12:00:00');
const fake = (over = {}) => ({
  available: async () => true,
  account: async () => ({cash: 5000, buyingPower: 5000, equity: 5400}),
  positions: async () => [{symbol: 'AAA', qty: 4, avgPrice: 100}],
  orders: async () => [{id: 'o1', symbol: 'BBB', side: 'buy', qty: 2, limitPrice: 300, status: 'open', filledQty: 0, createdAt: now().toISOString()}],
  ...over,
});
const others = () => [
  {v: 1, id: 'p1', name: 'Brokerage', cash: 100, positions: {ZZZ: {symbol: 'ZZZ', shares: 1, price: 10}}, countWith: ['alpaca-paper']},
  {v: 1, id: 'p3', name: 'Savings', positions: {}},
];
const bookOf = portfolios => ({v: 2, active: 'p1', savedAt: '2026-11-19T00:00:00.000Z', portfolios});
const stored = async storage => (await storage.read('portfolios')).value;
const alpacaIn = book => book.portfolios.find(p => p.id === 'alpaca-paper');

test('sync writes the copy into the stored book and keeps the other portfolios as they were', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  const answer = await syncBroker({storage, broker: fake(), now});
  assert.equal(answer.synced, true);
  assert.deepEqual([answer.portfolio.id, answer.portfolio.cash, answer.portfolio.positions.AAA.shares], ['alpaca-paper', 4400, 4]);
  assert.deepEqual(answer.waiting, [{id: 'o1', symbol: 'BBB', side: 'buy', qty: 2, limitPrice: 300, filledQty: 0}]);
  assert.equal(answer.settings.enabled, false);
  const book = await stored(storage);
  assert.deepEqual(book.portfolios.map(p => p.id), ['p1', 'p3', 'alpaca-paper']);
  assert.deepEqual(book.portfolios[1], others()[1]);
  assert.equal('countWith' in book.portfolios[0], false, 'no other portfolio counts the practice account');
  // The save time stays the page's: a copy from Alpaca must not make the stored book "newer" than a change the
  // owner made while the store was not answering, which is kept in the browser only (the review of 2026-11-30).
  assert.deepEqual([book.active, book.savedAt], ['p1', '2026-11-19T00:00:00.000Z']);
  assert.deepEqual((await storage.read('broker-portfolio')).value, answer.portfolio);
});

test('sync keeps the settings the owner made on the Alpaca portfolio', async () => {
  const storage = createMemoryStorage();
  await syncBroker({storage, broker: fake(), now});                  // a copy, and no book yet
  await storage.write('portfolios', bookOf([...others(), {v: 1, id: 'alpaca-paper', name: 'Alpaca (practice)', positions: {}, lossBudgetPercent: 6}]));
  await syncBroker({storage, broker: fake(), now});
  assert.deepEqual([alpacaIn(await stored(storage)).lossBudgetPercent, alpacaIn(await stored(storage)).cash], [6, 4400]);
});

test('sync without keys writes nothing and answers not-configured with the last copy', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  const none = await syncBroker({storage, broker: fake({available: async () => false}), now});
  assert.deepEqual([none.synced, none.reason, none.portfolio, none.waiting], [false, 'not-configured', undefined, []]);
  assert.deepEqual(await stored(storage), bookOf(others()));
  await syncBroker({storage, broker: fake(), now});
  const before = await stored(storage);
  const later = await syncBroker({storage, broker: fake({available: async () => false, account: () => assert.fail('asked without keys')}), now});
  assert.deepEqual([later.synced, later.reason, later.portfolio.cash], [false, 'not-configured', 4400]);
  assert.deepEqual(await stored(storage), before);
});

test('sync with Alpaca not answering keeps the last copy and says so', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  await syncBroker({storage, broker: fake(), now});
  const before = await stored(storage);
  const down = await syncBroker({storage, broker: fake({account: async () => { throw new Error('no answer'); }}), now: () => new Date('2026-11-21T12:00:00')});
  assert.deepEqual([down.synced, down.reason, down.portfolio.broker.syncedAt], [false, 'not-answering', now().toISOString()]);
  assert.deepEqual(await stored(storage), before);
});

test('sync does not create a book when none is stored', async () => {
  const storage = createMemoryStorage();
  const answer = await syncBroker({storage, broker: fake(), now});
  assert.equal(answer.synced, true);
  assert.equal((await storage.read('portfolios')).value ?? null, null);
  assert.equal((await storage.read('broker-portfolio')).value.id, 'alpaca-paper');
});

async function served(storage, broker = fake()) {
  const server = createStoreServer({storage, routes: [brokerSyncRoutes({storage, broker, now})]});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {method, headers: {'content-type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
    return {status: res.status, body: await res.json()};
  };
  return {call, close: () => new Promise(resolve => server.close(resolve))};
}

test('a PUT of the book that changes Alpaca\'s cash, drops its holdings or removes it stores Alpaca\'s copy anyway', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  const {call, close} = await served(storage);
  try {
    assert.equal((await call('POST', '/broker/sync')).body.synced, true);
    const changed = bookOf([...others(), {v: 1, id: 'alpaca-paper', name: 'Alpaca (practice)', cash: 999999, positions: {}, reservePercent: 10}]);
    const saved = await call('PUT', '/store/portfolios', changed);
    assert.deepEqual([saved.status, saved.body.saved, saved.body.lasting], [200, true, false]);
    let alpaca = alpacaIn(await stored(storage));
    assert.deepEqual([alpaca.cash, alpaca.positions.AAA.shares, alpaca.reservePercent], [4400, 4, 10]);
    await call('PUT', '/store/portfolios', bookOf(others()));          // an older tab's book, without the portfolio
    alpaca = alpacaIn(await stored(storage));
    assert.deepEqual([alpaca.cash, alpaca.positions.AAA.shares], [4400, 4]);
    assert.equal('countWith' in (await stored(storage)).portfolios[0], false);
    assert.equal((await stored(storage)).portfolios[0].cash, 100, 'the other portfolios are stored as sent');
  } finally {
    await close();
  }
});

test('a PUT without the portfolio keeps the settings the owner made on it', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  const {call, close} = await served(storage);
  try {
    await call('POST', '/broker/sync');
    const withLimit = (await stored(storage)).portfolios.map(p => p.id === 'alpaca-paper' ? {...p, lossBudgetPercent: 6} : p);
    await call('PUT', '/store/portfolios', bookOf(withLimit));
    await call('PUT', '/store/portfolios', bookOf(others()));          // an older tab, or an imported file
    assert.deepEqual([alpacaIn(await stored(storage)).lossBudgetPercent, alpacaIn(await stored(storage)).cash], [6, 4400]);
  } finally {
    await close();
  }
});

// The spec: it cannot be removed from the page "while the keys are set". Without keys the owner can let it go.
test('without keys, a PUT without the portfolio removes it and forgets the copy', async () => {
  const storage = createMemoryStorage();
  await storage.write('portfolios', bookOf(others()));
  let keys = true;
  const {call, close} = await served(storage, fake({available: async () => keys}));
  try {
    await call('POST', '/broker/sync');
    keys = false;
    const kept = bookOf((await stored(storage)).portfolios);
    await call('PUT', '/store/portfolios', kept);                      // a save that still has it: it stays, as copied
    assert.equal(alpacaIn(await stored(storage)).cash, 4400);
    await call('PUT', '/store/portfolios', bookOf(others().map(({countWith, ...p}) => p)));
    assert.equal(alpacaIn(await stored(storage)), undefined);
    assert.equal((await storage.read('broker-portfolio')).value ?? null, null);
  } finally {
    await close();
  }
});

test('a PUT of the book before any sync is stored as sent, and the store answers every other request itself', async () => {
  const storage = createMemoryStorage();
  const {call, close} = await served(storage, fake({available: async () => false}));
  try {
    const sent = bookOf(others());
    assert.equal((await call('PUT', '/store/portfolios', sent)).body.saved, true);
    assert.deepEqual(await stored(storage), sent);
    assert.deepEqual((await call('GET', '/store/portfolios')).body.value, sent);
    assert.equal((await call('PUT', '/store/watchlists', {v: 1})).body.saved, true);
    assert.deepEqual((await storage.read('watchlists')).value, {v: 1});
    const none = await call('POST', '/broker/sync');
    assert.deepEqual([none.status, none.body.synced, none.body.reason], [200, false, 'not-configured']);
  } finally {
    await close();
  }
});

test('a PUT that cannot be stored says the database is not answering, as the store does', async () => {
  const storage = createMemoryStorage();
  const failing = {...storage, kind: storage.kind, read: key => storage.read(key), write: async () => { throw new Error('down'); }};
  const server = createStoreServer({storage: failing, routes: [brokerSyncRoutes({storage: failing, broker: fake({available: async () => false}), now, log: {error() {}}})]});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/store/portfolios`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify(bookOf(others()))});
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'The database is not answering.');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
