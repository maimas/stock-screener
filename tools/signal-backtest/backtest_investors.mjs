/**
 * Pre-registered #10: when four or five of the investor checklists agree, does it pay?
 *
 * WHY: the page /investors (src/app/investors/) runs five checklists, in the style of Graham, Buffett, Munger, Lynch
 * and Ackman, and says "They agree: worth buying" / "They agree: stay away" when 4 or 5 of them are on one side.
 * The owner wants to buy and sell only where they agree. This tests whether that agreement picked better stocks.
 *
 * HOW THE APP'S OWN RULES ARE TESTED: this script imports src/app/investors/evaluators.ts itself (bundled with
 * esbuild), so the rules tested are the rules on the page, not a copy. For every stock and every month it builds the
 * stock as it looked then, from what was known then, and asks `panelOf`:
 *   - prices: month-end closes and highs (MSN Charts type=All, split-adjusted, back to 1986)
 *   - yearly statements: only those FILED by that month (`sourceDate`), and none if the latest fiscal year ended
 *     more than 18 months earlier (the stock-month is then left out)
 *   - P/E = price ÷ the latest filed yearly profit per share (none when that is ≤ 0); market value = price × the
 *     latest filed share count (both split-adjusted: checked against today's market value on KO, AAPL, NVDA)
 *   - book value per share = (assets − liabilities) ÷ shares; debt/equity = the latest filed `debtToEquityRatio`
 *   - operating margin = operating income ÷ sales; 5-year sales growth and 3-year profit-per-share growth are
 *     yearly compound rates from the filed statements
 *   - stand-ins, marked as such: return on capital = operating income × (1 − tax rate) ÷ (book value + long-term
 *     debt), 5-year average; price ÷ cash flow = market value ÷ (net profit + depreciation)
 *   - NOT rebuilt, so those checks say "can't check" as on the page when data is missing: current ratio, 5-year
 *     gross margin, insider and fund ownership, inventory turnover. Dividend yield is missing too, and the app's
 *     Lynch checks count a missing dividend as 0 (they understate dividend payers here).
 *
 * ---------------------------------------------------------------------------------------------------------------
 * PRE-REGISTERED #10 (written 2026-11-28, BEFORE any price history or old statement was downloaded for it).
 * The checklists were written from the investors' published rules and looked at only on today's figures of KO,
 * AAPL, NVDA and the Dow 30; never on past prices. The script refuses to run if evaluators.ts is not the file
 * whose SHA-256 is RULES_SHA256 below, so the rules cannot be adjusted after seeing these results.
 *
 *   Stocks: the tuning, holdout, validation and mid-cap lists (backtest.py, backtest_holdout.py,
 *           backtest_validation.py, backtest_validation2.py), all of them, today's survivors.
 *   Entry months: 1995-01 .. 2025-10. Outcome: the price 12 months later (price only, no dividends).
 *   Eligible stock-month: at least 3 of the 5 have a view (agreement is not "no-view").
 *   Monthly gap for a group = mean 12-month return of the group's eligible stock-months that month − mean of ALL
 *   eligible stock-months that month; months where the group has at least 5 stocks.
 *
 *   H1 "agreement to buy beats the rest" PASSES only if ALL hold, for the group agree-buy:
 *     1. the mean monthly gap is > 0 with P(gap ≤ 0) < 10% under a calendar-YEAR cluster bootstrap
 *        (10,000 resamples, seed 10; overlapping 12-month windows make neighbouring months dependent);
 *     2. the pooled median 12-month return of agree-buy is above that of the eligible stock-months that are not;
 *     3. the mean monthly gap is > 0 in both halves, entry 1995-2009 and 2010-2025.
 *   H2 "agreement to stay away does worse" PASSES only if ALL hold, for the group agree-avoid:
 *     1. the mean monthly gap is < 0 with P(gap ≥ 0) < 10% under the same bootstrap;
 *     2. the pooled median 12-month return of agree-avoid is below that of the eligible stock-months that are not;
 *     3. the mean monthly gap is < 0 in both halves.
 *
 *   Consequences, fixed in advance:
 *     H1 PASS → the page may say that in this test stocks 4 or 5 of them agreed to buy beat the other stocks of the
 *               same lists by the mean gap a year, with the caveats below. H1 FAIL → the page must say that it was
 *               tested and agreement to buy did not beat the other stocks, quoting the gap.
 *     H2 likewise for "stay away" and the sell side.
 *     In no case does this run change DIP BUY, the plan, or the checklists. A changed checklist needs a new
 *     pre-registered test.
 *   Context only (cannot ship anything): each investor's "likes" and "avoids" alone, lean-buy and lean-avoid, the
 *   groups against the market (SPY), agree-buy among stocks ≥15% below their 12-month high, 6-month returns,
 *   the era table, and how often each check could be made.
 *   Known limits: survivors only (this flatters every group, and perhaps "no loss for 10 years" checks most);
 *   prices only; fewer checks than on the page; the dollar size lines ($2B, $20B) are not adjusted for inflation.
 * ---------------------------------------------------------------------------------------------------------------
 *
 *   node tools/signal-backtest/backtest_investors.mjs            downloads on first run (investors_cache.json), then runs
 */
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const RULES = path.join(ROOT, 'src/app/investors/evaluators.ts');
const RULES_SHA256 = '6841e1c71b1f6f9901a336d64c5e830f4c69a4f208b3f9b0a9d6e4ed3ea02dad';
const CACHE = path.join(HERE, 'investors_cache.json');
const RESULT = path.join(HERE, 'investors_result.json');
const KEY = '0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM';
const Q = `apikey=${KEY}&ocid=finance-utils-peregrine&cm=en-us&it=web&wrapodata=false`;
const SPY_ID = 'a23hqh';
const US = new Set(['XNAS', 'XNYS', 'ARCX', 'BATS', 'XASE']);
const LISTS = [['backtest.py', 'SYMBOLS'], ['backtest_holdout.py', 'HOLDOUT'], ['backtest_validation.py', 'VALIDATION'],
  ['backtest_validation2.py', 'MIDCAPS']];
const FIRST = '1995-01', LAST = '2025-10', HORIZON = 12, STALE_MONTHS = 18, MIN_GROUP = 5, SPLIT = '2010-01';
const RESAMPLES = 10_000, SEED = 10;

// --- The app's rules, exactly ----------------------------------------------------------------------------------

const rulesHash = createHash('sha256').update(fs.readFileSync(RULES)).digest('hex');
if (rulesHash !== RULES_SHA256) {
  console.error(`evaluators.ts changed since #10 was pre-registered (${rulesHash}).\nA changed checklist needs a new pre-registered test.`);
  process.exit(1);
}
const require = createRequire(path.join(ROOT, 'node_modules/@angular-devkit/build-angular/package.json'));
const esbuild = require('esbuild');
const bundle = path.join(os.tmpdir(), `evaluators-${rulesHash.slice(0, 12)}.mjs`);
esbuild.buildSync({entryPoints: [RULES], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error'});
const {panelOf, EVALUATORS} = await import(pathToFileURL(bundle).href);

// --- Data --------------------------------------------------------------------------------------------------------

async function get(url, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, {headers: {'User-Agent': 'Mozilla/5.0'}});
      if (!r.ok) throw new Error(`${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise(ok => setTimeout(ok, 2000 * (i + 1)));
    }
  }
}

const flat = x => (Array.isArray(x) ? x.flat(3) : [x]).filter(it => it && typeof it === 'object');

function symbolsOf(file, name) {
  const text = fs.readFileSync(path.join(HERE, file), 'utf8');
  const m = text.match(new RegExp(`^${name} = """([\\s\\S]*?)"""`, 'm'));
  if (!m) throw new Error(`no ${name} in ${file}`);
  return m[1].split(/\s+/).filter(Boolean);
}

async function idOf(symbol) {
  const answer = await get(`https://services.bingapis.com/contentservices-finance.csautosuggest/api/v1/Query?query=${symbol.toLowerCase()}&market=en-us&count=10`);
  const results = (answer?.data?.stocks ?? []).map(raw => JSON.parse(raw));
  const exact = results.filter(r => (r.RT00S ?? r.OS001 ?? '').toUpperCase() === symbol);
  return (exact.find(r => US.has(r.LS01Z)) ?? exact[0])?.SecId;
}

async function download() {
  const lists = Object.fromEntries(LISTS.map(([file, name]) => [name, symbolsOf(file, name)]));
  const symbols = [...new Set(Object.values(lists).flat())];
  const ids = {};
  for (const s of symbols) {
    try { ids[s] = await idOf(s); } catch { /* left out, counted below */ }
  }
  const known = Object.entries(ids).filter(([, id]) => id);
  const annual = {}, series = {};
  const all = [...new Set([...known.map(([, id]) => id), SPY_ID])];
  for (let i = 0; i < all.length; i += 15) {
    const batch = all.slice(i, i + 15).join(',');
    for (const qs of flat(await get(`https://assets.msn.com/service/Finance/QuoteSummary?${Q}&ids=${batch}&intents=Quotes,Exchanges,QuoteDetails`))) {
      const a = qs?.equity?.analysis?.annualStatements;
      if (a) annual[qs.instrumentId] = a;
    }
    for (const c of flat(await get(`https://assets.msn.com/service/Finance/Charts?${Q}&ids=${batch}&type=All`))) {
      const s = c.series;
      if (s) series[c.instrumentId] = s.timeStamps.map((t, k) => [t.slice(0, 7), s.pricesHigh[k], s.prices[k]])
        .filter(([, h, p]) => h != null && p != null && p > 0);
    }
    process.stderr.write(`\r${Math.min(i + 15, all.length)}/${all.length} downloaded`);
  }
  process.stderr.write('\n');
  const data = {downloaded: new Date().toISOString(), lists, ids, annual, series};
  fs.writeFileSync(CACHE, JSON.stringify(data));
  return data;
}

const data = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : await download();

// --- A stock as it looked in a given month ----------------------------------------------------------------------

const monthIndex = m => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1;
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const cagr = (a, b, years) => a > 0 && b > 0 ? ((b / a) ** (1 / years) - 1) * 100 : undefined;

/** The yearly statements filed by `month`, oldest first, or undefined when there are none or they are stale. */
function filedBy(annual, month) {
  const rows = Object.entries(annual ?? {})
    .filter(([, r]) => r?.sourceDate && r?.endDate && r.sourceDate.slice(0, 7) <= month)
    .sort(([, a], [, b]) => a.endDate.localeCompare(b.endDate));
  if (!rows.length) return undefined;
  const lastEnd = rows[rows.length - 1][1].endDate.slice(0, 7);
  return monthIndex(month) - monthIndex(lastEnd) > STALE_MONTHS ? undefined : rows;
}

function stockThen(symbol, rows, bars, t) {
  const [month, , price] = bars[t];
  const high = Math.max(...bars.slice(Math.max(0, t - 11), t + 1).map(b => b[1]));
  const years = rows.map(([, r]) => r);
  const last = years[years.length - 1];
  const shares = num(last.sharesOutstanding);
  const eps = num(last.eps);
  const equity = num(last.assets) !== undefined && num(last.liabilities) !== undefined ? (last.assets - last.liabilities) * 1e6 : undefined;
  const cap = shares ? price * shares : undefined;
  const opMargin = num(last.operatingIncome) !== undefined && last.revenue > 0 ? last.operatingIncome * 1e6 / last.revenue * 100 : undefined;
  const roc = years.slice(-5).map(r => {
    const capital = (r.assets - r.liabilities) * 1e6 + (num(r.longTermDebt) ?? 0);
    return num(r.operatingIncome) !== undefined && num(r.taxRate) !== undefined && capital > 0
      ? r.operatingIncome * 1e6 * (1 - Math.min(Math.max(r.taxRate, 0), 100) / 100) / capital * 100 : undefined;
  }).filter(v => v !== undefined);
  const cash = num(last.netIncome) !== undefined && num(last.depreciation) !== undefined ? last.netIncome + last.depreciation * 1e6 : undefined;
  const back = (n, field) => years.length > n ? num(years[years.length - 1 - n][field]) : undefined;
  return {
    quote: {symbol, price, price52wHigh: high, peRatio: eps && eps > 0 ? price / eps : undefined, marketCap: cap},
    equity: {
      analysis: {
        keyMetrics: {eps, bookValuePerShare: equity !== undefined && shares ? equity / shares : undefined},
        companyMetrics: {
          debtEquityRatio: num(last.debtToEquityRatio),
          operatingMargin: opMargin,
          returnOnCapital5YearAverage: roc.length >= 3 ? roc.reduce((a, b) => a + b, 0) / roc.length : undefined,
          revenue5YearAverageGrowthRate: cagr(back(5, 'revenue'), num(last.revenue), 5),
          dilutedEPS3YearGrowth: cagr(back(3, 'eps'), eps, 3),
          priceCashFlowRatio: cap && cash && cash > 0 ? cap / cash : undefined,
        },
        annualStatements: Object.fromEntries(rows),
      },
    },
  };
}

// --- Rows: one per stock and month -------------------------------------------------------------------------------

const spy = new Map((data.series[SPY_ID] ?? []).map((b, i, all) => [b[0], i + HORIZON < all.length ? all[i + HORIZON][2] / b[2] - 1 : undefined]));
const rows = [];
const checkCounts = {};
for (const [symbol, id] of Object.entries(data.ids)) {
  const bars = data.series[id];
  if (!id || !bars || !data.annual[id]) continue;
  for (let t = 12; t + HORIZON < bars.length; t++) {
    const month = bars[t][0];
    if (month < FIRST || month > LAST) continue;
    if (monthIndex(bars[t + HORIZON][0]) - monthIndex(month) !== HORIZON) continue;   // a gap in the prices
    const filed = filedBy(data.annual[id], month);
    if (!filed) continue;
    const panel = panelOf(stockThen(symbol, filed, bars, t));
    if (panel.agreement === 'no-view') continue;
    for (const e of panel.evaluations) for (const o of e.outcomes) {
      const c = checkCounts[o.check.id] ??= {known: 0, all: 0};
      c.all++; if (o.outcome.result !== 'unknown') c.known++;
    }
    const six = t + 6 < bars.length && monthIndex(bars[t + 6][0]) - monthIndex(month) === 6 ? bars[t + 6][2] / bars[t][2] - 1 : undefined;
    // For the free look in explore_investors.mjs only (not part of #10): 3-year return, the worst month-end
    // price within the 12 months, as a fall from the entry price.
    const ret36 = t + 36 < bars.length && monthIndex(bars[t + 36][0]) - monthIndex(month) === 36 ? bars[t + 36][2] / bars[t][2] - 1 : undefined;
    const worst = Math.min(...bars.slice(t + 1, t + HORIZON + 1).map(b => b[2])) / bars[t][2] - 1;
    rows.push({
      symbol, month, ret: bars[t + HORIZON][2] / bars[t][2] - 1, ret6: six, ret36, worst, spy: spy.get(month),
      dip: bars[t][2] <= 0.85 * Math.max(...bars.slice(Math.max(0, t - 11), t + 1).map(b => b[1])),
      agreement: panel.agreement,
      verdicts: Object.fromEntries(panel.evaluations.map(e => [e.investor, e.verdict])),
    });
  }
}

// --- Statistics ---------------------------------------------------------------------------------------------------

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const byMonth = new Map();
for (const r of rows) (byMonth.get(r.month) ?? byMonth.set(r.month, []).get(r.month)).push(r);

/** Month -> gap of the group's mean return over the month's mean, for months where the group has ≥ MIN_GROUP. */
function monthlyGaps(inGroup, value = r => r.ret) {
  const gaps = [];
  for (const [month, rs] of byMonth) {
    const g = rs.filter(inGroup).map(value).filter(v => v !== undefined);
    const all = rs.map(value).filter(v => v !== undefined);
    if (g.length >= MIN_GROUP) gaps.push({month, gap: mean(g) - mean(all), n: g.length});
  }
  return gaps.sort((a, b) => a.month.localeCompare(b.month));
}

function rng(seed) {  // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** Share of year-cluster resamples whose mean gap is on the wrong side of zero (≤ 0 for 'above', ≥ 0 for 'below'). */
function bootstrap(gaps, side) {
  const years = new Map();
  for (const g of gaps) (years.get(g.month.slice(0, 4)) ?? years.set(g.month.slice(0, 4), []).get(g.month.slice(0, 4))).push(g.gap);
  const groups = [...years.values()];
  const random = rng(SEED);
  let wrong = 0;
  for (let i = 0; i < RESAMPLES; i++) {
    let sum = 0, n = 0;
    for (let k = 0; k < groups.length; k++) { const y = groups[Math.floor(random() * groups.length)]; for (const v of y) { sum += v; n++; } }
    const m = sum / n;
    if (side === 'above' ? m <= 0 : m >= 0) wrong++;
  }
  return wrong / RESAMPLES;
}

function hypothesis(name, inGroup, side) {
  const gaps = monthlyGaps(inGroup);
  const gap = mean(gaps.map(g => g.gap));
  const p = bootstrap(gaps, side);
  const first = mean(gaps.filter(g => g.month < SPLIT).map(g => g.gap));
  const second = mean(gaps.filter(g => g.month >= SPLIT).map(g => g.gap));
  const groupMedian = median(rows.filter(inGroup).map(r => r.ret));
  const restMedian = median(rows.filter(r => !inGroup(r)).map(r => r.ret));
  const right = v => side === 'above' ? v > 0 : v < 0;
  const tests = [right(gap) && p < 0.10, side === 'above' ? groupMedian > restMedian : groupMedian < restMedian, right(first) && right(second)];
  return {name, months: gaps.length, stockMonths: rows.filter(inGroup).length, meanGap: gap, p, firstHalf: first, secondHalf: second,
    groupMedian, restMedian, tests, pass: tests.every(Boolean)};
}

const pctf = v => v === undefined || Number.isNaN(v) ? '   n/a' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`.padStart(7);
const pts = v => v === undefined || Number.isNaN(v) ? '  n/a' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`.padStart(6);

const H1 = hypothesis('H1 agreement to buy beats the rest', r => r.agreement === 'agree-buy', 'above');
const H2 = hypothesis('H2 agreement to stay away does worse', r => r.agreement === 'agree-avoid', 'below');

const stocks = new Set(rows.map(r => r.symbol));
console.log(`Pre-registered #10 on ${stocks.size} stocks (of ${Object.keys(data.ids).length} listed), ${rows.length.toLocaleString()} stock-months with a view, entry ${FIRST}..${LAST}, 12-month price return. Data downloaded ${data.downloaded.slice(0, 10)}.\n`);
for (const h of [H1, H2]) {
  console.log(`${h.name}: ${h.pass ? 'PASS' : 'FAIL'}`);
  console.log(`  ${h.stockMonths.toLocaleString()} stock-months in the group, ${h.months} months with at least ${MIN_GROUP}`);
  console.log(`  1. mean monthly gap ${pts(h.meanGap)} pts a year, P(wrong side) = ${(h.p * 100).toFixed(1)}%  ${h.tests[0] ? 'ok' : 'NOT MET'}`);
  console.log(`  2. median 12-month return ${pctf(h.groupMedian)} vs the rest ${pctf(h.restMedian)}  ${h.tests[1] ? 'ok' : 'NOT MET'}`);
  console.log(`  3. halves: 1995-2009 ${pts(h.firstHalf)}, 2010-2025 ${pts(h.secondHalf)}  ${h.tests[2] ? 'ok' : 'NOT MET'}\n`);
}

console.log('CONTEXT ONLY (cannot ship anything)\n');
const group = (label, f) => {
  const g = rows.filter(f);
  const gaps = monthlyGaps(f);
  const spyGap = g.filter(r => r.spy !== undefined);
  const six = monthlyGaps(f, r => r.ret6);
  console.log(`  ${label.padEnd(26)} ${String(g.length).padStart(7)}  mean ${pctf(g.length ? mean(g.map(r => r.ret)) : NaN)}  median ${pctf(g.length ? median(g.map(r => r.ret)) : NaN)}`
    + `  gap vs all ${pts(gaps.length ? mean(gaps.map(x => x.gap)) : NaN)}  vs market ${pts(spyGap.length ? mean(spyGap.map(r => r.ret - r.spy)) : NaN)}`
    + `  6-month gap ${pts(six.length ? mean(six.map(x => x.gap)) : NaN)}`);
};
console.log(`  ${'group'.padEnd(26)} ${'months'.padStart(7)}  12-month return, gap = group minus all stocks that month (pts), market = SPY`);
group('all with a view', () => true);
for (const a of ['agree-buy', 'lean-buy', 'split', 'lean-avoid', 'agree-avoid']) group(a, r => r.agreement === a);
for (const e of EVALUATORS) {
  group(`${e.name.split(' ').pop()} likes`, r => r.verdicts[e.id] === 'likes');
  group(`${e.name.split(' ').pop()} avoids`, r => r.verdicts[e.id] === 'avoids');
}
group('agree-buy and ≥15% below high', r => r.agreement === 'agree-buy' && r.dip);
group('any stock ≥15% below high', r => r.dip);

console.log('\n  Era table, mean monthly gap of agree-buy / agree-avoid (pts):');
for (const [a, b] of [['1995', '1999'], ['2000', '2002'], ['2003', '2007'], ['2008', '2009'], ['2010', '2019'], ['2020', '2022'], ['2023', '2025']]) {
  const inEra = g => g.month.slice(0, 4) >= a && g.month.slice(0, 4) <= b;
  const buy = monthlyGaps(r => r.agreement === 'agree-buy').filter(inEra), avoid = monthlyGaps(r => r.agreement === 'agree-avoid').filter(inEra);
  console.log(`    ${a}-${b}  ${pts(buy.length ? mean(buy.map(g => g.gap)) : NaN)} (${buy.length} months)  ${pts(avoid.length ? mean(avoid.map(g => g.gap)) : NaN)} (${avoid.length} months)`);
}

console.log('\n  How often each check could be made:');
console.log('   ' + Object.entries(checkCounts).map(([id, c]) => `${id} ${Math.round(c.known / c.all * 100)}%`).join('  '));

fs.writeFileSync(path.join(HERE, 'investors_rows_cache.json'), JSON.stringify(rows));
fs.writeFileSync(RESULT, JSON.stringify({
  test: 'pre-registered #10', rules_sha256: rulesHash, data_downloaded: data.downloaded, stocks: stocks.size,
  stock_months: rows.length, window: [FIRST, LAST], horizon_months: HORIZON, H1, H2,
}, null, 2) + '\n');
console.log(`\nRecorded in ${path.relative(ROOT, RESULT)}.`);
