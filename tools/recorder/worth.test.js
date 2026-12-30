'use strict';
// The portfolios' worth, recorded with the day: made-up portfolios, a storage in memory.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {recordWorth} = require('./worth');
const {loadApp} = require('./app-code');
const {createMemoryStorage} = require('../store/storage-memory');

const app = loadApp();
const DAY = '2026-11-20';
const readings = {ACME: {p: 120}, CORE: {p: 50}};
const held = (symbol, shares) => ({[symbol]: {symbol, shares, price: 100}});
const bookOf = (...portfolios) => ({v: 2, active: 'p1', portfolios: portfolios.map((it, i) => ({v: 1, id: `p${i + 1}`, name: 'Savings', positions: {}, ...it}))});
const write = (storage, book, o = {}) => recordWorth({storage, app, book, day: DAY, readings, ...o});
const days = async storage => (await storage.read('worth')).value?.days;

test('keeps a line a day for each portfolio, by its id and without its name', async () => {
  const storage = createMemoryStorage();
  const said = await write(storage, bookOf({cash: 1000, putIn: 500, positions: held('ACME', 10)}, {positions: held('CORE', 2)}));
  assert.deepEqual(said, {recorded: 2, withoutPrice: 0});
  assert.deepEqual(await days(storage), {[DAY]: {p1: {w: 2200, c: 1000, in: 500}, p2: {w: 100, in: 0}}});
  assert.ok(!JSON.stringify((await storage.read('worth')).value).includes('Savings'));
});

test('adds a day to the days before, and a second reading of a day replaces the first', async () => {
  const storage = createMemoryStorage();
  await write(storage, bookOf({cash: 1000}));
  await write(storage, bookOf({cash: 900}), {day: '2026-11-23'});
  await write(storage, bookOf({positions: held('ACME', 1)}), {day: '2026-11-23'});
  assert.deepEqual(await days(storage), {[DAY]: {p1: {w: 1000, c: 1000, in: 0}}, '2026-11-23': {p1: {w: 120, in: 0}}});
});

test('leaves a portfolio with a stock without a price out, keeps the others, and says how many', async () => {
  const storage = createMemoryStorage();
  assert.deepEqual(await write(storage, bookOf({positions: held('NONE', 1)}, {cash: 5})), {recorded: 1, withoutPrice: 1});
  assert.deepEqual(Object.keys((await days(storage))[DAY]), ['p2']);
});

test('writes nothing without a portfolio in use', async () => {
  const storage = createMemoryStorage();
  await write(storage, undefined);
  await write(storage, bookOf({}));
  assert.deepEqual(await storage.keys(), []);
});

test('fails out loud when the days kept cannot be added to', async () => {
  await assert.rejects(() => write({merge: async () => ({saved: false})}, bookOf({cash: 1})), /worth could not be read/);
});
