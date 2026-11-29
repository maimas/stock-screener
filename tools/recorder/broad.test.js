'use strict';
// Tests for the weekly reading of the broad list. The reading itself is the recorder's (record-day.test.js covers
// it against a stand-in data source); here it is replaced by a function that answers like it, and the storage is
// the one in memory.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {recordBroad, weekOf, logKey, STATUS_KEY} = require('./broad');
const {BROAD_LIST} = require('./broad-list');
const {createMemoryStorage} = require('../store/storage-memory');

const change = (day, entry) => ({v: 1, days: {[day]: entry}});
/** Answers like the recorder's reading: a price for every symbol but those named missing. */
const reader = ({missing = [], fail} = {}) => {
  const asked = [];
  const read = async symbols => {
    asked.push(symbols);
    if (fail) {
      throw new Error(fail);
    }
    const s = Object.fromEntries(symbols.filter(symbol => !missing.includes(symbol)).map(symbol => [symbol, {p: 10, m: 'P'}]));
    return {entry: {spy: 660.1, vix: 18.2, s}, missing};
  };
  return {read, asked};
};
const at = day => new Date(`${day}T22:00:00Z`);
const run = (storage, day, options = {}) => recordBroad({storage, day, now: at(day), change, symbols: ['AAA', 'BBB', 'CCC'], ...options});

test('the list is 202 stocks, each once, in order, and cannot be changed', () => {
  assert.equal(BROAD_LIST.length, 202);
  assert.equal(new Set(BROAD_LIST).size, 202);
  assert.deepEqual([...BROAD_LIST], [...BROAD_LIST].sort());
  assert.ok(BROAD_LIST.every(symbol => /^[A-Z][A-Z.]{0,5}$/.test(symbol)));
  assert.ok(Object.isFrozen(BROAD_LIST));
});

// The test's saved prices are not in the repository (tools/signal-backtest/.gitignore: *_cache.json), so this one
// runs only where they were downloaded.
const CACHE = require('node:path').join(__dirname, '../signal-backtest/seventh_prices_cache.json');
test('the list is the newest test\'s stocks, the ones it saved its prices under', {skip: !require('node:fs').existsSync(CACHE) && 'no saved prices here'}, () => {
  assert.deepEqual([...BROAD_LIST], Object.keys(require(CACHE).ids).sort());
});

test('a day\'s week is the Monday it starts on, Sunday counted with the days before it', () => {
  assert.equal(weekOf('2026-11-30'), '2026-11-30');
  assert.equal(weekOf('2026-12-04'), '2026-11-30');
  assert.equal(weekOf('2026-12-06'), '2026-11-30');
  assert.equal(weekOf('2026-12-07'), '2026-12-07');
  assert.equal(weekOf('2027-01-01'), '2026-12-28');
});

test('keeps a year of readings under a key of its own, apart from the daily log', () => {
  assert.equal(logKey('2026-12-04'), 'broad-log-2026');
  assert.equal(logKey('2027-01-04'), 'broad-log-2027');
  assert.equal(STATUS_KEY, 'broad-status');
});

test('records the list on the first recorded day of a week, and says how it went', async () => {
  const storage = createMemoryStorage({log: {v: 1, days: {}}});
  const {read, asked} = reader({missing: ['CCC']});
  const status = await run(storage, '2026-12-01', {read});
  assert.deepEqual(asked, [['AAA', 'BBB', 'CCC']]);
  assert.deepEqual((await storage.read('broad-log-2026')).value,
    {v: 1, days: {'2026-12-01': {spy: 660.1, vix: 18.2, s: {AAA: {p: 10, m: 'P'}, BBB: {p: 10, m: 'P'}}}}});
  assert.deepEqual(status, {ranAt: at('2026-12-01').toISOString(), ok: true, day: '2026-12-01', recorded: 2, missing: ['CCC']});
  assert.deepEqual((await storage.read(STATUS_KEY)).value, status);
  assert.deepEqual((await storage.read('log')).value, {v: 1, days: {}}, 'the daily log is not touched');
});

test('reads once a week: not again the same week, again the next', async () => {
  const storage = createMemoryStorage();
  const {read, asked} = reader();
  await run(storage, '2026-12-01', {read});
  const later = await run(storage, '2026-12-04', {read});
  assert.equal(asked.length, 1, 'nothing asked of the data source on the Friday');
  assert.equal(later.skipped, true);
  assert.equal((await storage.read(STATUS_KEY)).value.day, '2026-12-01', 'the status still names the week\'s reading');
  await run(storage, '2026-12-07', {read});
  assert.equal(asked.length, 2);
  assert.deepEqual(Object.keys((await storage.read('broad-log-2026')).value.days), ['2026-12-01', '2026-12-07']);
});

test('a reading that fails is left in the status, never thrown, and tried again the next day', async () => {
  const storage = createMemoryStorage();
  const failed = await run(storage, '2026-12-01', {read: reader({fail: 'the data source did not answer'}).read});
  assert.deepEqual(failed, {ranAt: at('2026-12-01').toISOString(), ok: false, day: '2026-12-01', message: 'the data source did not answer'});
  assert.equal((await storage.read('broad-log-2026')).value, null, 'nothing recorded');
  const {read, asked} = reader();
  const next = await run(storage, '2026-12-02', {read});
  assert.equal(asked.length, 1);
  assert.equal(next.ok, true);
});

test('never fails the day: a storage that cannot be read or written is only reported', async () => {
  const broken = {
    read: async () => { throw new Error('the database is down'); },
    merge: async () => { throw new Error('the database is down'); },
    write: async () => { throw new Error('the database is down'); },
  };
  const status = await run(broken, '2026-12-01', {read: reader().read});
  assert.equal(status.ok, false);
  assert.match(status.message, /the database is down/);
});

test('a log that cannot be merged into records nothing and says so', async () => {
  const storage = createMemoryStorage();
  const refusing = {...storage, read: storage.read, write: storage.write, merge: async () => ({saved: false})};
  const status = await run(refusing, '2026-12-01', {read: reader().read});
  assert.equal(status.ok, false);
  assert.match(status.message, /could not be read, so nothing was added/);
});
