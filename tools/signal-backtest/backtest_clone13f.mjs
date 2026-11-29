/**
 * Pre-registered #13 (idea A): does copying the new buys of Berkshire Hathaway and Pershing Square beat the market?
 *
 * WHY: the checklists of #10 try to borrow these investors' rules; this borrows their actual decisions. Every quarter
 * both file a 13F with the SEC that lists their US stock holdings, up to 45 days after the quarter ends. Earlier
 * studies found copying Berkshire's filings beat the market in 1980-2006 and found nothing in 2014-2017.
 *
 * ---------------------------------------------------------------------------------------------------------------
 * PRE-REGISTERED #13 (written 2026-11-29, BEFORE any holdings were downloaded; only the list of Berkshire's filings
 * was looked at, to see that machine-readable holdings tables exist from the 2013-06-30 report on).
 *   Filers: Berkshire Hathaway Inc (CIK 1067983), Pershing Square Capital Management, L.P. (CIK 1336528).
 *   Filings: forms 13F-HR and 13F-HR/A filed 2013-07-01 .. 2025-10-31, holdings from their XML information table;
 *            options (putCall) are left out.
 *   A company is identified by the first 6 characters of the CUSIP (the issuer), so a new share class or CUSIP of a
 *   company already held is not a new buy.
 *   New buy = a company in a filing for report period P that was in none of that filer's filings for period P-1
 *             filed by then. Dated by the filing date of the first filing that shows it (an amendment that reveals
 *             a position kept confidential is dated when it was filed). The first period (2013-06-30) only seeds.
 *   Price: CUSIP -> ticker via OpenFIGI (US listing), ticker -> MSN month-end closes (type=All). A buy counts only if
 *          OpenFIGI's name and MSN's name share their first word and MSN has the entry and exit months; the rest are
 *          reported as unpriced.
 *   Entry: the month-end close of the filing month (the filing is public by then). Exit: 12 months later.
 *   Excess = the stock's 12-month price return − SPY's over the same months. Each buy weighs the same.
 *   Window: filing months 2013-07 .. 2025-10.
 *
 *   PASSES only if ALL hold:
 *     1. mean excess > 0 with P(≤ 0) < 10% under a bootstrap that resamples filing QUARTERS
 *        (buys revealed in the same quarter share their 12 months; 10,000 resamples, seed 13);
 *     2. the median excess is > 0 (most copies beat the market, not one big winner);
 *     3. mean excess > 0 in both halves, filings 2013-07..2019-12 and 2020-01..2025-10.
 *
 *   Consequences, fixed in advance:
 *     PASS → the /investors page may show the latest new buys in these two filings, as a tested idea, quoting the
 *            mean and median excess, the delay of up to 45 days, and the limits below.
 *     FAIL → the page may show the filings only as information and must say that copying them did not beat the
 *            market in this test.
 *     Either way DIP BUY, the plan and the checklists do not change.
 *   Context only: each filer alone, 6- and 24-month excess, how many buys could not be priced.
 *   Known limits: few buys (tens, not thousands); companies that no longer trade cannot be priced (some were
 *   taken over, often at a gain; some failed); prices only, no dividends; 13F shows US stocks only.
 * ---------------------------------------------------------------------------------------------------------------
 *
 *   node tools/signal-backtest/backtest_clone13f.mjs      downloads on first run (clone13f_cache.json), then runs
 *   SEC requests carry the User-Agent "Nicu Stratan", the contact the owner chose (2026-11-29).
 */
import fs from 'node:fs';
import path from 'node:path';
import {clusterBootstrap, downloadSeries, get, HERE, idOf, mean, median, monthIndex, pct, pts, ROOT, SPY_ID} from './investors_common.mjs';

const FILERS = {berkshire: '1067983', pershing: '1336528'};
const FIRST_FILING = '2013-07-01', LAST_FILING = '2025-10-31', HORIZON = 12, SPLIT = '2020-01';
const SEC = {'User-Agent': 'Nicu Stratan', 'Accept-Encoding': 'identity'};
const CACHE = path.join(HERE, 'clone13f_cache.json'), RESULT = path.join(HERE, 'clone13f_result.json');
const pause = ms => new Promise(ok => setTimeout(ok, ms));

async function secGet(url) {
  await pause(150);   // the SEC allows 10 requests a second
  return get(url, {headers: SEC});
}

async function filingsOf(cik) {
  const padded = cik.padStart(10, '0');
  const main = await secGet(`https://data.sec.gov/submissions/CIK${padded}.json`);
  const pages = [main.filings.recent, ...await Promise.all((main.filings.files ?? []).map(f => secGet(`https://data.sec.gov/submissions/${f.name}`)))];
  const out = [];
  for (const p of pages) {
    for (let i = 0; i < p.form.length; i++) {
      if ((p.form[i] === '13F-HR' || p.form[i] === '13F-HR/A') && p.filingDate[i] >= FIRST_FILING && p.filingDate[i] <= LAST_FILING) {
        out.push({form: p.form[i], filed: p.filingDate[i], period: p.reportDate[i], accession: p.accessionNumber[i]});
      }
    }
  }
  return out.sort((a, b) => a.filed.localeCompare(b.filed) || a.accession.localeCompare(b.accession));
}

const tag = (xml, name) => (xml.match(new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`)) ?? [])[1]?.trim();

async function holdingsOf(cik, accession) {
  const folder = `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, '')}`;
  const index = await secGet(`${folder}/index.json`);
  const xmls = index.directory.item.map(i => i.name).filter(n => n.toLowerCase().endsWith('.xml') && n !== 'primary_doc.xml');
  const out = [];
  for (const name of xmls) {
    const xml = await secGet(`${folder}/${name}`);
    if (typeof xml !== 'string' || !/infoTable>/.test(xml)) continue;
    for (const block of xml.split(/<(?:\w+:)?infoTable>/).slice(1)) {
      const cusip = tag(block, 'cusip');
      if (!cusip || tag(block, 'putCall')) continue;
      out.push({cusip: cusip.toUpperCase(), name: tag(block, 'nameOfIssuer') ?? ''});
    }
  }
  return out;
}

async function figi(cusips) {
  const out = {};
  for (let i = 0; i < cusips.length; i += 10) {
    const jobs = cusips.slice(i, i + 10).map(c => ({idType: 'ID_CUSIP', idValue: c, exchCode: 'US'}));
    const answer = await get('https://api.openfigi.com/v3/mapping', {method: 'POST', body: JSON.stringify(jobs),
      headers: {'Content-Type': 'application/json'}});
    answer.forEach((a, k) => {
      const hit = (a.data ?? []).find(d => d.marketSector === 'Equity') ?? a.data?.[0];
      if (hit) out[jobs[k].idValue] = {ticker: hit.ticker, name: hit.name};
    });
    await pause(2600);   // 25 requests a minute without a key
  }
  return out;
}

async function download() {
  const filings = {}, holdings = {};
  for (const [who, cik] of Object.entries(FILERS)) {
    filings[who] = await filingsOf(cik);
    for (const f of filings[who]) holdings[f.accession] = await holdingsOf(cik, f.accession);
    process.stderr.write(`${who}: ${filings[who].length} filings\n`);
  }
  const cusips = [...new Set(Object.values(holdings).flat().map(h => h.cusip))];
  const tickers = await figi(cusips);
  const ids = {};
  for (const {ticker} of Object.values(tickers)) {
    if (ticker && !(ticker in ids)) {
      try { ids[ticker] = await idOf(ticker.replace('/', '-').toUpperCase()); } catch { /* unpriced */ }
    }
  }
  const names = {};
  for (const [t, id] of Object.entries(ids)) if (id) names[id] = t;
  const {series} = await downloadSeries(Object.values(ids).filter(Boolean), {statements: false});
  const data = {downloaded: new Date().toISOString(), filings, holdings, tickers, ids, series};
  fs.writeFileSync(CACHE, JSON.stringify(data));
  return data;
}

const data = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : await download();

// --- New buys ----------------------------------------------------------------------------------------------------

const issuer = cusip => cusip.slice(0, 6);
const quarterBefore = period => {
  const [y, m] = period.split('-').map(Number);
  return m <= 3 ? `${y - 1}-12-31` : `${y}-${String(m - 3).padStart(2, '0')}-${m - 3 === 6 ? '30' : m - 3 === 9 ? '30' : '31'}`;
};
const buys = [];
for (const who of Object.keys(FILERS)) {
  const held = new Map();   // period -> Set of issuers shown so far
  const firstPeriod = data.filings[who].map(f => f.period).sort()[0];
  for (const f of data.filings[who]) {
    const now = held.get(f.period) ?? held.set(f.period, new Set()).get(f.period);
    const before = held.get(quarterBefore(f.period));
    for (const h of data.holdings[f.accession] ?? []) {
      const key = issuer(h.cusip);
      if (!now.has(key) && f.period !== firstPeriod && before && !before.has(key)) {
        buys.push({who, filed: f.filed, period: f.period, cusip: h.cusip, name: h.name});
      }
      now.add(key);
    }
  }
}
// One event per filer and company per filing date.
const seen = new Set();
const events = buys.filter(b => { const k = `${b.who}|${b.filed}|${issuer(b.cusip)}`; if (seen.has(k)) return false; seen.add(k); return true; });

// --- Prices ------------------------------------------------------------------------------------------------------

const firstWord = s => (s ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').trim().split(/\s+/)[0];
const closeAt = (bars, month) => bars?.find(b => b[0] === month)?.[2];
const shift = (month, n) => { const i = monthIndex(month) + n; return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`; };
const spy = data.series[SPY_ID];
const priced = [], unpriced = [];
for (const e of events) {
  const t = data.tickers[e.cusip];
  const id = t && data.ids[t.ticker];
  const bars = id && data.series[id];
  const entry = e.filed.slice(0, 7);
  const ret = n => { const a = closeAt(bars, entry), b = closeAt(bars, shift(entry, n)), sa = closeAt(spy, entry), sb = closeAt(spy, shift(entry, n));
    return a && b && sa && sb ? (b / a - 1) - (sb / sa - 1) : undefined; };
  const sameName = t && firstWord(t.name) === firstWord(e.name);
  const excess = sameName ? ret(HORIZON) : undefined;
  if (excess === undefined) unpriced.push({...e, ticker: t?.ticker, why: !t ? 'no ticker' : !sameName ? `name differs (${t.name})` : 'no prices'});
  else priced.push({...e, ticker: t.ticker, entry, excess, ex6: ret(6), ex24: ret(24),
    cluster: `${e.filed.slice(0, 4)}Q${Math.floor((+e.filed.slice(5, 7) - 1) / 3) + 1}`});
}

// --- The test ----------------------------------------------------------------------------------------------------

const xs = priced.map(p => p.excess);
const m = mean(xs), med = median(xs);
const p = clusterBootstrap(priced.map(e => ({cluster: e.cluster, value: e.excess})), 'above', {seed: 13});
const h1 = priced.filter(e => e.entry < SPLIT).map(e => e.excess), h2 = priced.filter(e => e.entry >= SPLIT).map(e => e.excess);
const tests = [m > 0 && p < 0.10, med > 0, h1.length > 0 && h2.length > 0 && mean(h1) > 0 && mean(h2) > 0];
const pass = tests.every(Boolean);
const ok = t => t ? 'ok' : 'NOT MET';

console.log(`Pre-registered #13: copying the new buys of Berkshire Hathaway and Pershing Square (13F), filings ${FIRST_FILING}..${LAST_FILING}.`);
console.log(`Data downloaded ${data.downloaded.slice(0, 10)}. ${events.length} new buys found, ${priced.length} priced, ${unpriced.length} could not be priced.\n`);
console.log(`#13 (A) copying their new buys beats the market over 12 months: ${pass ? 'PASS' : 'FAIL'}`);
console.log(`  1. mean excess over SPY ${pts(m)} pts, P(≤ 0) = ${(p * 100).toFixed(1)}%  ${ok(tests[0])}`);
console.log(`  2. median excess ${pts(med)} pts (${xs.filter(x => x > 0).length} of ${xs.length} beat the market)  ${ok(tests[1])}`);
console.log(`  3. halves: 2013-2019 ${pts(mean(h1))} (${h1.length} buys), 2020-2025 ${pts(mean(h2))} (${h2.length} buys)  ${ok(tests[2])}\n`);

console.log('CONTEXT ONLY (cannot ship anything)');
for (const who of Object.keys(FILERS)) {
  const g = priced.filter(e => e.who === who);
  if (!g.length) continue;
  const six = g.map(e => e.ex6).filter(v => v !== undefined), two = g.map(e => e.ex24).filter(v => v !== undefined);
  console.log(`  ${who.padEnd(10)} ${String(g.length).padStart(3)} buys  12 months: mean ${pts(mean(g.map(e => e.excess)))}, median ${pts(median(g.map(e => e.excess)))}`
    + `  6 months: ${pts(six.length ? mean(six) : NaN)}  24 months: ${pts(two.length ? mean(two) : NaN)} (${two.length})`);
}
console.log('\n  Every priced buy (12-month excess over SPY):');
for (const e of priced.sort((a, b) => a.filed.localeCompare(b.filed))) {
  console.log(`    ${e.filed}  ${e.who.padEnd(9)} ${e.ticker.padEnd(6)} ${pts(e.excess)}  ${e.name}`);
}
console.log('\n  Unpriced:');
for (const e of unpriced) console.log(`    ${e.filed}  ${e.who.padEnd(9)} ${(e.ticker ?? '-').padEnd(6)} ${e.name}  (${e.why})`);

fs.writeFileSync(RESULT, JSON.stringify({test: 'pre-registered #13', data_downloaded: data.downloaded, events: events.length,
  priced: priced.length, unpriced: unpriced.length, meanExcess: m, medianExcess: med, p, firstHalf: mean(h1), secondHalf: mean(h2),
  tests, pass}, null, 2) + '\n');
console.log(`\nRecorded in ${path.relative(ROOT, RESULT)}.`);
