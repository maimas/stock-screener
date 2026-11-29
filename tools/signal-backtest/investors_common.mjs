/**
 * What the investor-checklist tests after #10 share: the app's rules (imported, not copied), the downloads, a stock
 * as it looked in a given month, and the statistics. The code is the code of backtest_investors.mjs (#10), which is
 * left exactly as it ran; `node investors_common.mjs --check` rebuilds #10's stock-months from its cache and must
 * find the same 140,764.
 */
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
const RULES = path.join(ROOT, 'src/app/investors/evaluators.ts');
/** The checklists as registered for #10 and every test after it. A changed file needs a new test. */
export const RULES_SHA256 = '6841e1c71b1f6f9901a336d64c5e830f4c69a4f208b3f9b0a9d6e4ed3ea02dad';
const KEY = '0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM';
export const Q = `apikey=${KEY}&ocid=finance-utils-peregrine&cm=en-us&it=web&wrapodata=false`;
export const SPY_ID = 'a23hqh';
const US = new Set(['XNAS', 'XNYS', 'ARCX', 'BATS', 'XASE']);
export const STALE_MONTHS = 18;

// --- The app's rules, exactly ----------------------------------------------------------------------------------

export async function loadRules() {
  const hash = createHash('sha256').update(fs.readFileSync(RULES)).digest('hex');
  if (hash !== RULES_SHA256) {
    console.error(`evaluators.ts changed since the tests were pre-registered (${hash}).\nA changed checklist needs a new pre-registered test.`);
    process.exit(1);
  }
  const require = createRequire(path.join(ROOT, 'node_modules/@angular-devkit/build-angular/package.json'));
  const esbuild = require('esbuild');
  const bundle = path.join(os.tmpdir(), `evaluators-${hash.slice(0, 12)}.mjs`);
  esbuild.buildSync({entryPoints: [RULES], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error'});
  return {...await import(pathToFileURL(bundle).href), hash};
}

// --- Data --------------------------------------------------------------------------------------------------------

export async function get(url, {tries = 4, headers = {'User-Agent': 'Mozilla/5.0'}, method = 'GET', body} = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, {headers, method, body});
      if (r.status === 429) throw new Error('429');
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const text = await r.text();
      return text.trimStart().startsWith('{') || text.trimStart().startsWith('[') ? JSON.parse(text) : text;
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise(ok => setTimeout(ok, (String(e.message).startsWith('429') ? 15000 : 2000) * (i + 1)));
    }
  }
}

export const flat = x => (Array.isArray(x) ? x.flat(3) : [x]).filter(it => it && typeof it === 'object');

export async function idOf(symbol) {
  const answer = await get(`https://services.bingapis.com/contentservices-finance.csautosuggest/api/v1/Query?query=${symbol.toLowerCase()}&market=en-us&count=10`);
  const results = (answer?.data?.stocks ?? []).map(raw => JSON.parse(raw));
  const exact = results.filter(r => (r.RT00S ?? r.OS001 ?? '').toUpperCase() === symbol);
  return (exact.find(r => US.has(r.LS01Z)) ?? exact[0])?.SecId;
}

/** Yearly statements and month-end prices (type=All) for MSN ids, plus SPY. */
export async function downloadSeries(ids, {statements = true} = {}) {
  const annual = {}, series = {};
  const all = [...new Set([...ids, SPY_ID])];
  for (let i = 0; i < all.length; i += 15) {
    const batch = all.slice(i, i + 15).join(',');
    if (statements) {
      for (const qs of flat(await get(`https://assets.msn.com/service/Finance/QuoteSummary?${Q}&ids=${batch}&intents=Quotes,Exchanges,QuoteDetails`))) {
        const a = qs?.equity?.analysis?.annualStatements;
        if (a) annual[qs.instrumentId] = a;
      }
    }
    for (const c of flat(await get(`https://assets.msn.com/service/Finance/Charts?${Q}&ids=${batch}&type=All`))) {
      const s = c.series;
      if (s) series[c.instrumentId] = s.timeStamps.map((t, k) => [t.slice(0, 7), s.pricesHigh[k], s.prices[k]])
        .filter(([, h, p]) => h != null && p != null && p > 0);
    }
    process.stderr.write(`\r${Math.min(i + 15, all.length)}/${all.length} downloaded`);
  }
  process.stderr.write('\n');
  return {annual, series};
}

/** Symbols -> MSN ids, then their statements and prices; cached in `cache`. */
export async function loadUniverse(cache, lists) {
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const symbols = [...new Set(Object.values(lists).flat())];
  const ids = {};
  for (const s of symbols) {
    try { ids[s] = await idOf(s); } catch { /* left out, counted in the report */ }
  }
  const {annual, series} = await downloadSeries(Object.values(ids).filter(Boolean));
  const data = {downloaded: new Date().toISOString(), lists, ids, annual, series};
  fs.writeFileSync(cache, JSON.stringify(data));
  return data;
}

// --- A stock as it looked in a given month (as in #10) ---------------------------------------------------------

export const monthIndex = m => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1;
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const cagr = (a, b, years) => a > 0 && b > 0 ? ((b / a) ** (1 / years) - 1) * 100 : undefined;

export function filedBy(annual, month) {
  const rows = Object.entries(annual ?? {})
    .filter(([, r]) => r?.sourceDate && r?.endDate && r.sourceDate.slice(0, 7) <= month)
    .sort(([, a], [, b]) => a.endDate.localeCompare(b.endDate));
  if (!rows.length) return undefined;
  const lastEnd = rows[rows.length - 1][1].endDate.slice(0, 7);
  return monthIndex(month) - monthIndex(lastEnd) > STALE_MONTHS ? undefined : rows;
}

export function stockThen(symbol, rows, bars, t) {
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

/** One row per stock and month with a view, as #10 builds them. */
export function buildRows(data, panelOf, {first = '1995-01', last = '2025-10', horizon = 12} = {}) {
  const spySeries = data.series[SPY_ID] ?? [];
  const spy = new Map(spySeries.map((b, i, all) => [b[0], i + horizon < all.length ? all[i + horizon][2] / b[2] - 1 : undefined]));
  const rows = [];
  for (const [symbol, id] of Object.entries(data.ids)) {
    const bars = data.series[id];
    if (!id || !bars || !data.annual[id]) continue;
    for (let t = 12; t + horizon < bars.length; t++) {
      const month = bars[t][0];
      if (month < first || month > last) continue;
      if (monthIndex(bars[t + horizon][0]) - monthIndex(month) !== horizon) continue;
      const filed = filedBy(data.annual[id], month);
      if (!filed) continue;
      const panel = panelOf(stockThen(symbol, filed, bars, t));
      if (panel.agreement === 'no-view') continue;
      const worst = Math.min(...bars.slice(t + 1, t + horizon + 1).map(b => b[2])) / bars[t][2] - 1;
      rows.push({
        symbol, month, ret: bars[t + horizon][2] / bars[t][2] - 1, worst, spy: spy.get(month),
        dip: bars[t][2] <= 0.85 * Math.max(...bars.slice(Math.max(0, t - 11), t + 1).map(b => b[1])),
        agreement: panel.agreement,
        verdicts: Object.fromEntries(panel.evaluations.map(e => [e.investor, e.verdict])),
      });
    }
  }
  return rows;
}

// --- Statistics ---------------------------------------------------------------------------------------------------

export const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
export const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const quantile = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

export function rng(seed) {  // mulberry32, as in #10
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * Cluster bootstrap: `items` are {cluster, value}; resample clusters with replacement and take the mean of all
 * values in them. Returns the share of resamples on the wrong side of zero ('above': mean ≤ 0; 'below': mean ≥ 0).
 */
export function clusterBootstrap(items, side, {resamples = 10_000, seed = 10} = {}) {
  const clusters = new Map();
  for (const it of items) (clusters.get(it.cluster) ?? clusters.set(it.cluster, []).get(it.cluster)).push(it.value);
  const groups = [...clusters.values()];
  const random = rng(seed);
  let wrong = 0;
  for (let i = 0; i < resamples; i++) {
    let sum = 0, n = 0;
    for (let k = 0; k < groups.length; k++) { const g = groups[Math.floor(random() * groups.length)]; for (const v of g) { sum += v; n++; } }
    const m = sum / n;
    if (side === 'above' ? m <= 0 : m >= 0) wrong++;
  }
  return wrong / resamples;
}

export const pct = v => v === undefined || Number.isNaN(v) ? '   n/a' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`.padStart(7);
export const pts = v => v === undefined || Number.isNaN(v) ? '  n/a' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`.padStart(6);

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--check')) {
  const {panelOf} = await loadRules();
  const data = JSON.parse(fs.readFileSync(path.join(HERE, 'investors_cache.json'), 'utf8'));
  const rows = buildRows(data, panelOf);
  const same = rows.length === 140_764;
  console.log(`${rows.length} stock-months: ${same ? 'the same as #10' : 'NOT the same as #10 (140,764)'}`);
  process.exit(same ? 0 : 1);
}
