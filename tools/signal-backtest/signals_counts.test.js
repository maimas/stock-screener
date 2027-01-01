'use strict';
// Tests for the count behind pre-registered #14 (the Signals score). No network: the stocks here are made up, and the
// worked examples with their figures were written down before the script was.
const {test, before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const README = fs.readFileSync(path.join(__dirname, 'README.md'), 'utf8');
let counts, rules;

before(async () => {
  counts = await import('./signals_counts.mjs');
  rules = await counts.bundleSignals();   // not pinned to the registered hash: an unrelated edit of the page's file is no failure here
});

const CLOSES = [80, 82, 84, 86, 88, 90, 92, 94, 95, 95, 96, 100, 110];
const month = i => { const k = 2015 * 12 + 5 + i; return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`; };

/** 2015-06 to 2016-06, so the entry month is bar 12. */
const bars = () => CLOSES.map((close, i) => [month(i), close, 50_000]);
const reports = () => ({
  2013: {endDate: '2013-12-31', sourceDate: '2014-02-20', source: '10-K', revenue: 900e6, netIncome: 42e6, ebit: 70e6, depreciation: 28,
    assets: 700, liabilities: 300, longTermDebt: 140e6, sharesOutstanding: 11e6, eps: 3.82},
  2014: {endDate: '2014-12-31', sourceDate: '2015-02-20', source: '10-K', revenue: 950e6, netIncome: 45e6, ebit: 80e6,
    assets: 750, liabilities: 300, longTermDebt: 120e6, sharesOutstanding: 10.5e6, eps: 4.2},
  2015: {endDate: '2015-12-31', sourceDate: '2016-02-20', source: '10-K', revenue: 1000e6, netIncome: 66e6, ebit: 100e6, depreciation: 34,
    assets: 800, liabilities: 300, longTermDebt: 100e6, sharesOutstanding: 10e6, eps: 6.6},
});
const stock = (change = () => {}) => {
  const s = {symbol: 'X', sector: 'T', annual: reports(), bars: bars()};
  change(s);
  return s;
};
const at = (s, t = 12) => counts.stockAt(s, t, rules);

/** Exactly these inputs, each to the ten decimals it was written down with. */
function sameInputs(inputs, expected) {
  const known = Object.keys(inputs).filter(k => inputs[k] !== undefined);
  assert.deepEqual(known.sort(), Object.keys(expected).sort());
  for (const [k, v] of Object.entries(expected)) assert.ok(Math.abs(inputs[k] - v) < 1e-10, `${k}: ${inputs[k]}, not ${v}`);
}

test('worked example 1: an ordinary stock has all ten inputs and four parts, and is scored', () => {
  const {facts} = at(stock());
  assert.equal(facts.marketCap, 1_100_000_000);
  assert.equal(facts.dollarVolume, 5_000_000);
  assert.equal(facts.sector, 'T');
  sameInputs(facts.inputs, {
    mom: 0.25, high52: 1, cfoa: 0.125, lowLeverage: -0.375, steadyEarnings: -0.0129903811, ebitdaEv: 0.1116666667,
    ep: 0.06, bm: 0.4545454545, negNsi: 0.0487901642, negAssetGrowth: -0.0645385211,
  });
  const m = counts.scoreMonth([facts], rules);
  assert.deepEqual(m.sleeves, {momentum: 1, quality: 1, value: 1, capital: 1});
  assert.equal(m.scored.length, 1);
});

test('worked example 2: a report filed in the entry month does not count yet', () => {
  const {facts} = at(stock(s => { s.annual[2015].sourceDate = '2016-06-10'; }));
  assert.equal(facts.marketCap, 1_155_000_000);
  sameInputs(facts.inputs, {
    mom: 0.25, high52: 1, lowLeverage: -0.4, ep: 0.0381818182, bm: 0.3896103896, negNsi: 0.0465200156, negAssetGrowth: -0.0689928715,
  });
  const m = counts.scoreMonth([facts], rules);
  assert.deepEqual(m.sleeves, {momentum: 1, quality: 0, value: 1, capital: 1});
  assert.equal(m.scored.length, 1);
});

test('a report counts until its year ended 18 months before the month last read', () => {
  const old = stock(s => {
    delete s.annual[2015];
    s.bars.push([month(13), 110, 50_000], [month(14), 110, 50_000]);
  });
  assert.ok(at(old, 13).facts, 'entry 2016-07 reads 2016-06: 18 months');
  assert.deepEqual(at(old, 14), {out: 'no fresh report'});
});

test('nothing after the entry month is read', () => {
  const plain = at(stock());
  const wild = stock(s => s.bars.push([month(13), 1e9, 1e12], [month(14), 0.001, 0]));
  assert.deepEqual(at(wild), plain);
  const guarded = stock();
  Object.defineProperty(guarded.bars, 13, {get() { throw new Error('read a bar after the entry month'); }, enumerable: true});
  assert.deepEqual(at(guarded), plain);
});

test('why a stock is left out', () => {
  const out = (change, t) => at(stock(change), t).out;
  assert.equal(out(() => {}, 11), 'gap in prices');
  assert.equal(out(s => s.bars.splice(5, 1, ['2015-10', 90, 50_000])), 'gap in prices', 'a month twice and one missing');
  assert.equal(out(s => { s.bars[0][1] = 20; }), 'jump', '20 to 82');
  assert.equal(out(s => { s.bars[0][1] = 329; }), 'jump', '329 to 82');
  assert.equal(out(s => { s.bars[0][1] = 20.5; }), undefined, 'exactly four times is no jump');
  assert.equal(out(s => { s.annual = {}; }), 'no fresh report');
  assert.equal(out(s => { for (const r of Object.values(s.annual)) r.source = '20-F'; }), 'no fresh report');
  assert.equal(out(s => { s.annual[2015].source = '20-F'; }), 'not a US yearly report');
  assert.equal(out(s => { s.annual[2015].source = '10-Q'; }), 'not a US yearly report');
  assert.equal(out(s => { delete s.annual[2015].source; }), 'not a US yearly report');
  for (const source of ['10-K405', '10-K/A', '10K', 'ARS']) assert.equal(out(s => { s.annual[2015].source = source; }), undefined, source);
  assert.equal(out(s => { delete s.annual[2015].sharesOutstanding; }), 'no shares');
  assert.equal(out(s => { s.annual[2015].sharesOutstanding = 0; }), 'no shares');
  assert.equal(out(s => { s.annual[2015].sharesOutstanding = 300e6 / 110; }), 'small', 'exactly $300M');
  assert.equal(out(s => { for (const b of s.bars) b[2] = 20_000; }), 'thin', 'exactly $2M');
  assert.equal(out(s => { s.bars[10][2] = null; s.bars[11][2] = -99_999_901; }), 'thin', 'no volume counts as none');
});

test('the change in shares and assets needs reports that end 10 to 14 months apart', () => {
  for (const [before, known] of [['2015-03-31', false], ['2015-02-28', true], ['2014-10-31', true], ['2014-09-30', false]]) {
    const {facts} = at(stock(s => { s.annual[2014].endDate = before; }));
    assert.equal(facts.inputs.negNsi !== undefined, known, before);
    assert.equal(facts.inputs.negAssetGrowth !== undefined, known, before);
    assert.equal(facts.inputs.bm.toFixed(10), '0.4545454545');
  }
});

test('the high is that of the last 12 month-ends, without the one the year starts from', () => {
  const {facts} = at(stock(s => { s.bars[0][1] = 200; }));
  assert.equal(facts.inputs.high52, 1);
  assert.ok(Math.abs(facts.inputs.mom + 0.5) < 1e-10);
});

test('the weights are those of a calm backdrop, whatever the month', () => {
  const asked = [];
  const facts = [at(stock()).facts];
  counts.scoreMonth(facts, {...rules, scoreAll: (kept, regime) => { asked.push(regime); return rules.scoreAll(kept, regime); }});
  assert.deepEqual(asked, ['calm']);
});

test('a month leaves out its worst twentieth by distress, and gives counts but no score', () => {
  const facts = Array.from({length: 40}, (_, i) => {
    const f = at(stock()).facts;
    // The last two owe the most, earn the least, and so on: the worst of every distress input.
    return {...f, symbol: `S${i}`, leverage: i, profitability: -i, return12m: -i, marketToBook: i, marketCap: 1e12 / (i + 1), ewma: {now: 0, year: i}};
  });
  const m = counts.scoreMonth(facts, rules);
  assert.equal(m.passed, 40);
  assert.deepEqual(m.kept.map(f => f.symbol), facts.slice(0, 38).map(f => f.symbol));
  assert.equal(m.scored.length, 38);
  assert.deepEqual(Object.keys(m).sort(), ['kept', 'passed', 'scored', 'sleeves']);
  assert.ok(!/"(composite|score|ranks)"/.test(JSON.stringify(m)));
});

test('the share price is no distress input, and the swings are those of the 12 monthly returns', () => {
  const {facts} = at(stock());
  assert.equal(facts.price, undefined);
  const r = CLOSES.slice(1).map((c, i) => Math.log(c / CLOSES[i]));
  const mean = r.reduce((a, b) => a + b) / 12;
  const swing = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / 11) * Math.sqrt(12) * 100;
  assert.ok(Math.abs(facts.ewma.year - swing) < 1e-9);
});

test('both lists are the ones written down, and the tenth shares nothing with the ninth', () => {
  const tenth = counts.tenthList(), ninth = counts.ninthList();
  assert.equal(tenth.length, 3183);
  assert.equal(new Set(tenth).size, 3183);
  assert.equal(counts.hashOfList(tenth), counts.TENTH_SHA256);
  assert.ok(README.includes(counts.TENTH_SHA256), 'the README names the same list');
  assert.equal(ninth.length, 495);
  assert.equal(counts.hashOfList(ninth), counts.NINTH_SHA256);
  assert.ok(README.includes(counts.NINTH_SHA256), 'the README names the same ninth list');
  const dashed = new Set(ninth.map(s => s.replace('.', '-')));
  assert.deepEqual(tenth.filter(s => dashed.has(s.replace('.', '-'))), []);
});

test('a stock the ninth list also has is the ninth\'s, and each stock is there once', () => {
  const ids = {NEW: 'id1', TWIN: 'id2', AGAIN: 'id1', GONE: undefined, OLD: 'id2', OLD2: 'id2', OTHER: 'id3'};
  assert.deepEqual(counts.stocksOf(ids, ['NEW', 'TWIN', 'AGAIN', 'GONE'], ['OLD', 'OLD2', 'OTHER']), [
    {symbol: 'NEW', id: 'id1', list: 'tenth'},
    {symbol: 'OLD', id: 'id2', list: 'ninth'},
    {symbol: 'OTHER', id: 'id3', list: 'ninth'},
  ]);
});

test('the README and the script name the same score, and the hash ignores line ends', () => {
  const section = README.split(/^## /m).find(s => s.startsWith('Pre-registered #14'));
  assert.ok(section?.includes(counts.SIGNALS_SHA256));
  assert.equal(counts.hashOfText('a\r\nb\r\n'), counts.hashOfText('a\nb\n'));
  assert.notEqual(counts.hashOfText('a\nb\n'), counts.hashOfText('a\nb \n'));
});

test('a run stops when the score is not the registered one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signals-counts-'));
  try {
    const changed = path.join(dir, 'research-signals.ts');
    fs.writeFileSync(changed, `${fs.readFileSync(counts.SIGNALS, 'utf8')}// changed\n`);
    await assert.rejects(counts.loadSignals(changed), /needs a new pre-registered test/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
