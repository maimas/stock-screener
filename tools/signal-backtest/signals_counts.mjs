/**
 * The count behind pre-registered #14 (README.md, "the Signals score"): how many stocks the score of the page /signals
 * could have been given in each past month, and from which of its figures.
 *
 * COUNTS ONLY. #14 is written and not run, so this script must never compute or print
 *   - a price or a return after an entry month, of a stock or of the S&P 500;
 *   - a score, a rank, or the average of any input;
 *   - any link between an input and what came after.
 * Counts, coverage and dates are all it may show. The test itself is a script of its own, on another day.
 *
 * `stocksOf`, `stockAt` and `scoreMonth` are the stocks and stock-months as #14 registered them; the test should
 * import them, not copy them.
 *
 *   node tools/signal-backtest/signals_counts.mjs     downloads on first run (signals_cache.json), then counts
 */
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {filedBy, flat, get, HERE, idOf, median, monthIndex, Q, ROOT} from './investors_common.mjs';

export const SIGNALS = path.join(ROOT, 'src/app/signals/research-signals.ts');
/** The score as registered for #14, with LF line ends as git stores it. A changed score needs a new test. */
export const SIGNALS_SHA256 = 'd351401e86e097588cf7cb942e07db62e6f1568bc769992d84061a1c1c11427f';
/** The symbols of tenth-list.txt in file order, one a line, each ended by LF. */
export const TENTH_SHA256 = '3fb00a929eb233ec164f27ac638426d0cf1282227d1a16233289ed28a387e4f1';
/** The symbols of the ninth list (backtest_investors_fresh.mjs), hashed the same way. */
export const NINTH_SHA256 = '81b8b4f0292dbac9142719434b6babc38664e7b816ab66b8c13ebf4ef00ceea4';
const CACHE = path.join(HERE, 'signals_cache.json');

const FOREIGN = /^(20-?F|40-?F|6-?K|Yuho)/i;   // the source calls their figures dollars when they are not
const US_YEARLY = /^(10-?K|ARS)/i;
const MIN_CAP = 300e6, MIN_TRADED = 2e6, MAX_JUMP = 4, DISTRESS_SHARE = 0.05;
const INPUTS = ['mom', 'high52', 'cfoa', 'lowLeverage', 'steadyEarnings', 'ebitdaEv', 'ep', 'bm', 'negNsi', 'negAssetGrowth'];
const PARTS = ['momentum', 'quality', 'value', 'capital'];

// --- The score's rules and the lists, exactly ------------------------------------------------------------------

/** SHA-256 of a text with LF line ends: a Windows checkout has carriage returns that git does not store. */
export const hashOfText = text => createHash('sha256').update(text.replace(/\r/g, '')).digest('hex');
export const hashOfList = symbols => hashOfText(symbols.map(s => `${s}\n`).join(''));

/** The page's own functions, imported and not copied; throws when the score is not the registered one. */
export async function loadSignals(file = SIGNALS) {
  const hash = hashOfText(fs.readFileSync(file, 'utf8'));
  if (hash !== SIGNALS_SHA256) {
    throw new Error(`research-signals.ts changed since #14 was pre-registered (${hash}).\nA changed score needs a new pre-registered test.`);
  }
  return bundleSignals(file);
}

/** The same functions as they are today, unchecked: for the tests of this script only. A run uses `loadSignals`. */
export async function bundleSignals(file = SIGNALS) {
  const require = createRequire(path.join(ROOT, 'node_modules/@angular-devkit/build-angular/package.json'));
  const {outputFiles} = require('esbuild').buildSync({entryPoints: [file], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error'});
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

export function tenthList() {
  const symbols = fs.readFileSync(path.join(HERE, 'tenth-list.txt'), 'utf8').split(/\s+/).filter(Boolean);
  const hash = hashOfList(symbols);
  if (hash !== TENTH_SHA256) throw new Error(`tenth-list.txt is not the list #14 was written for (${hash}).`);
  return symbols;
}

/** Read as text: importing the script that holds the ninth list would run its test. */
export function ninthList() {
  const script = fs.readFileSync(path.join(HERE, 'backtest_investors_fresh.mjs'), 'utf8');
  const lists = script.match(/const NINTH = \{([\s\S]*?)\n\};/)[1];
  const symbols = [...lists.matchAll(/`([^`]*)`/g)].flatMap(m => m[1].split(/\s+/).filter(Boolean));
  const hash = hashOfList(symbols);
  if (hash !== NINTH_SHA256) throw new Error(`The ninth list is not the one #14 was written for (${hash}).`);
  return symbols;
}

/**
 * Each stock once, with the list it belongs to. The source gives some symbols of the tenth list the id of a stock of
 * the ninth; that stock was used before, so it is the ninth's.
 */
export function stocksOf(ids, tenth, ninth) {
  const used = new Set(ninth.map(s => ids[s]).filter(Boolean)), seen = new Set(), stocks = [];
  const add = (symbol, list) => {
    const id = ids[symbol];
    if (!id || seen.has(id) || (list === 'tenth' && used.has(id))) return;
    seen.add(id);
    stocks.push({symbol, id, list});
  };
  tenth.forEach(s => add(s, 'tenth'));
  ninth.forEach(s => add(s, 'ninth'));
  return stocks;
}

// --- A stock, and a month, as they looked then -----------------------------------------------------------------

const num = v => typeof v === 'number' && Number.isFinite(v) ? v : undefined;

function monthBefore(month) {
  const i = monthIndex(month) - 1;
  return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`;
}

/**
 * What the score would have known of a stock at the close of `bars[t]`: {facts}, or {out: why it is left out}.
 * `bars` are [month, close, volume] of month-ends, oldest first; `rules` is what `loadSignals` gives. Reads no bar
 * after t. A report counts from the month after its filing date.
 */
export function stockAt({symbol, sector, annual, bars}, t, rules) {
  if (t < 12) return {out: 'gap in prices'};
  const year = bars.slice(t - 12, t + 1);
  const closes = year.map(b => b[1]);
  if (year.some((b, i) => i && monthIndex(b[0]) - monthIndex(year[i - 1][0]) !== 1)) return {out: 'gap in prices'};
  if (closes.some((c, i) => i && (c > closes[i - 1] * MAX_JUMP || c < closes[i - 1] / MAX_JUMP))) return {out: 'jump'};

  const read = monthBefore(year[12][0]);
  const rows = filedBy(Object.fromEntries(Object.entries(annual ?? {}).filter(([, r]) => !FOREIGN.test(r?.source ?? ''))), read);
  if (!rows) return {out: 'no fresh report'};
  if (!US_YEARLY.test(filedBy(annual, read)?.at(-1)[1].source ?? '')) return {out: 'not a US yearly report'};
  const last = rows.at(-1)[1], before = rows.at(-2)?.[1];

  const price = closes[12], shares = num(last.sharesOutstanding);
  if (shares === undefined || shares <= 0) return {out: 'no shares'};
  const marketCap = price * shares;
  if (marketCap <= MIN_CAP) return {out: 'small'};
  const traded = median(year.slice(-3).map(([, close, volume]) => close * (volume > 0 ? volume : 0)));
  if (traded <= MIN_TRADED) return {out: 'thin'};

  // Operating cash is not in the yearly reports: net profit (dollars) + depreciation (millions) stands in for it.
  const profit = num(last.netIncome), depreciation = num(last.depreciation);
  const cash = profit !== undefined && depreciation !== undefined ? profit + depreciation * 1e6 : undefined;
  const facts = rules.factsOf({
    quote: {
      symbol, price, marketCap,
      return1Year: (price / closes[0] - 1) * 100,
      return1Month: (price / closes[11] - 1) * 100,
      price52wHigh: Math.max(...closes.slice(1)),
    },
    equity: {
      company: {sector},
      analysis: {
        keyMetrics: {eps: num(last.eps)},
        companyMetrics: {priceCashFlowRatio: cash > 0 ? marketCap / cash : undefined},
        annualStatements: Object.fromEntries(rows),
      },
    },
  });

  // "Over a year" has to be about a year: a changed year end or a missing report gives no change.
  const apart = before ? monthIndex(last.endDate) - monthIndex(before.endDate) : 0;
  if (apart < 10 || apart > 14) {
    delete facts.inputs.negNsi;
    delete facts.inputs.negAssetGrowth;
  }
  const returns = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = returns.reduce((a, b) => a + b, 0) / 12;
  facts.ewma = {now: 0, year: Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / 11 * 12) * 100};
  facts.dollarVolume = traded;
  facts.price = undefined;   // adjusted for later splits, so a low one partly means "split often since": the future
  return {facts};
}

/**
 * One month's stocks: how many passed the filters, those kept once the worst 5% by distress are out, those of them
 * that get a score, and how many have each part. No score leaves this function.
 */
export function scoreMonth(factsList, rules) {
  const distress = rules.distressRanks(factsList);
  const worst = new Set(factsList.map((_, i) => i).filter(i => distress[i] !== undefined)
    .sort((a, b) => distress[b] - distress[a]).slice(0, Math.floor(factsList.length * DISTRESS_SHARE)));
  const kept = factsList.filter((_, i) => !worst.has(i));
  const results = rules.scoreAll(kept, 'calm');
  return {
    passed: factsList.length,
    kept,
    scored: kept.filter((_, i) => results[i].composite !== undefined),
    sleeves: Object.fromEntries(PARTS.map(p => [p, results.filter(r => r.sleeves[p] !== undefined).length])),
  };
}

// --- Data ------------------------------------------------------------------------------------------------------

async function inParallel(items, width, work) {
  let next = 0;
  await Promise.all(Array.from({length: width}, async () => { while (next < items.length) await work(items[next++]); }));
}

/** Like loadUniverse of investors_common.mjs, but many at once, and it keeps the volume and today's sector. */
async function load(symbols) {
  if (fs.existsSync(CACHE)) return JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  const ids = {}, annual = {}, sector = {}, series = {}, failed = [];
  await inParallel(symbols, 16, async s => {
    try { ids[s] = await idOf(s.replace('.', '-')); } catch { failed.push(s); }
  });
  // A look-up that failed is not a stock the source does not know: with holes the counts would be wrong, so stop.
  if (failed.length) throw new Error(`${failed.length} symbols could not be looked up (${failed.slice(0, 5).join(' ')}). Nothing was saved; run it again.`);
  const all = [...new Set(Object.values(ids).filter(Boolean))], batches = [];
  for (let i = 0; i < all.length; i += 15) batches.push(all.slice(i, i + 15).join(','));
  await inParallel(batches, 6, async batch => {
    for (const q of flat(await get(`https://assets.msn.com/service/Finance/QuoteSummary?${Q}&ids=${batch}&intents=Quotes,Exchanges,QuoteDetails`))) {
      if (q.equity?.analysis?.annualStatements) annual[q.instrumentId] = q.equity.analysis.annualStatements;
      if (q.equity?.company?.sector) sector[q.instrumentId] = q.equity.company.sector;
    }
    for (const c of flat(await get(`https://assets.msn.com/service/Finance/Charts?${Q}&ids=${batch}&type=All`))) {
      const s = c.series;
      if (s) series[c.instrumentId] = s.timeStamps.map((day, k) => [day.slice(0, 7), s.prices[k], s.volumes?.[k]]).filter(b => b[1] > 0);
    }
  });
  const data = {downloaded: new Date().toISOString(), ids, annual, sector, series};
  fs.writeFileSync(CACHE, JSON.stringify(data));
  return data;
}

// --- The count -------------------------------------------------------------------------------------------------

const FIRST = '1990-01', LAST = '2025-12', ENOUGH = 100;

function countList(name, stocks, data, rules) {
  const months = new Map(), rejects = {};
  let withData = 0;
  for (const {symbol, id} of stocks) {
    const bars = data.series[id], annual = data.annual[id];
    if (!bars || !annual) continue;
    withData++;
    for (let t = 12; t < bars.length; t++) {
      const month = bars[t][0];
      if (month < FIRST || month > LAST) continue;
      const {facts, out} = stockAt({symbol, sector: data.sector[id], annual, bars}, t, rules);
      if (out) rejects[out] = (rejects[out] ?? 0) + 1;
      else (months.get(month) ?? months.set(month, []).get(month)).push(facts);
    }
  }

  const years = new Map(), scoredIn = new Map(), ever = new Set();
  for (const [month, facts] of [...months].sort(([a], [b]) => a.localeCompare(b))) {
    const m = scoreMonth(facts, rules);
    scoredIn.set(month, m.scored.length);
    m.scored.forEach(f => ever.add(f.symbol));
    const y = month.slice(0, 4);
    (years.get(y) ?? years.set(y, []).get(y)).push(m);
  }

  const average = (ms, count) => Math.round(ms.reduce((a, m) => a + count(m), 0) / ms.length).toLocaleString('en-US');
  console.log(`\n${name}: ${stocks.length} stocks, ${withData} with prices and yearly reports, ${ever.size} scored in at least one month`);
  console.log(`| Year | Pass the filters | Scored, fewest / average | ${INPUTS.join(' | ')} | Parts: ${PARTS.join(' / ')} |`);
  for (const [year, ms] of years) {
    const fewest = Math.min(...ms.map(m => m.scored.length)).toLocaleString('en-US');
    const inputs = INPUTS.map(k => average(ms, m => m.kept.filter(f => f.inputs[k] !== undefined).length));
    console.log(`| ${year} | ${average(ms, m => m.passed)} | ${fewest} / ${average(ms, m => m.scored.length)} | ${inputs.join(' | ')} | ${PARTS.map(p => average(ms, m => m.sleeves[p])).join(' / ')} |`);
  }
  console.log('Stock-months left out:', Object.entries(rejects).sort(([, a], [, b]) => b - a).map(([why, n]) => `${why} ${n.toLocaleString('en-US')}`).join(', '));

  const all = [...scoredIn.keys()];
  const tooFew = all.findLastIndex(m => scoredIn.get(m) < ENOUGH);
  const used = all.slice(tooFew + 1);
  const sum = ms => ms.reduce((a, m) => a + scoredIn.get(m), 0).toLocaleString('en-US');
  if (!used.length) return console.log(`No month from which all later ones have ${ENOUGH} or more.`);
  console.log(`Every month from ${used[0]} has ${ENOUGH} or more scored: ${used.length} months, fewest ${Math.min(...used.map(m => scoredIn.get(m)))}, `
    + `${sum(used)} stock-months, ${sum(used.filter(m => m < '2014-01'))} of them before 2014`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rules = await loadSignals();
  const tenth = tenthList(), ninth = ninthList(), both = [...tenth, ...ninth];
  const data = await load(both);
  const stocks = stocksOf(data.ids, tenth, ninth);
  console.log(`Counts only, no return and no score. Data downloaded ${data.downloaded.slice(0, 10)}; ${Object.values(data.ids).filter(Boolean).length} of ${both.length} symbols found.`);
  console.log(`SHA-256 of signals_cache.json: ${createHash('sha256').update(fs.readFileSync(CACHE)).digest('hex')}`);
  console.log(`The source knows no stock for: ${both.filter(s => !data.ids[s]).join(' ') || 'none'}`);
  countList('Tenth and ninth list', stocks, data, rules);
  countList('Tenth list alone', stocks.filter(s => s.list === 'tenth'), data, rules);
}
