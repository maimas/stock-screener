import {ChartSeries, Stock} from '../api/microsoft-money.service';
import {FredKey, FredSeries, fredOnOrBefore, monthsBefore} from '../api/fred';

/**
 * The research signals of the /signals page: a composite score built from stock-level signals that held up out of
 * sample in published studies, a market backdrop (regime) built from economic series, and each stock's sensitivity to
 * rates, credit, oil and the dollar. The design and its sources are in docs/research-signals.md. The Python reference
 * this was ported from, with its tests, lives in the project's research notes (screener_score.py).
 *
 * UNTESTED IN THIS APP: none of this has been through the app's own pre-registered tests (tools/signal-backtest).
 * The page says so. Weights and thresholds are fixed, round design choices; do not fit them to a backtest.
 *
 * What the data source (MSN, see microsoft-money.service.ts) can and cannot give:
 *   - can: a year of daily prices, five years of weekly prices, yearly statements (revenue, profit, assets,
 *     liabilities, long-term debt, shares, EBIT, depreciation), gross margin, price-to-cash-flow, enterprise value.
 *   - cannot: cost of goods line items and working-capital changes (so gross profit comes from the gross margin and
 *     cash profitability from price-to-cash-flow), free cash flow, analysts' forecast history, insider trades, short
 *     interest. Those metrics are kept in the sleeves as "no data", so a sleeve still needs half of ALL its metrics,
 *     as designed; the Expectations sleeve has none and drops out, and the weights of the others are rescaled.
 *
 * Units (see evaluators.ts, checked on live data 2026-11-28): annualStatements assets and liabilities are in millions
 * of dollars; revenue, netIncome and longTermDebt in dollars. The units of ebit, depreciation and enterpriseValue are
 * not documented, so `toDollars` reads each against a dollar figure of the same kind (revenue, market value).
 */

// ---------------------------------------------------------------------------------------------------------------
// The design: sleeves, metrics, weights
// ---------------------------------------------------------------------------------------------------------------

export type Regime = 'calm' | 'caution' | 'stress';
export type SleeveId = 'momentum' | 'quality' | 'value' | 'expectations' | 'capital';
export type MetricId =
  'mom' | 'high52' | 'gpa' | 'cfoa' | 'safety' | 'ebitdaEv' | 'fcfEv' | 'ep' | 'bm' | 'rev3m' | 'insider' |
  'negNsi' | 'negAssetGrowth' | 'negDtc';
/** The two parts of `safety`, ranked apart and then averaged into one rank. */
export type SafetyPart = 'lowLeverage' | 'steadyEarnings';
type RankedInput = Exclude<MetricId, 'safety'> | SafetyPart;

export const SLEEVES: { id: SleeveId, label: string, short: string, metrics: MetricId[] }[] = [
  {id: 'momentum', label: 'Price rising (momentum)', short: 'Momentum', metrics: ['mom', 'high52']},
  {id: 'quality', label: 'Profitable and safe (quality)', short: 'Quality', metrics: ['gpa', 'cfoa', 'safety']},
  {id: 'value', label: 'Cheap for what it earns (value)', short: 'Value', metrics: ['ebitdaEv', 'fcfEv', 'ep', 'bm']},
  {id: 'expectations', label: 'Forecasts going up (expectations)', short: 'Forecasts', metrics: ['rev3m', 'insider']},
  {id: 'capital', label: 'Not adding shares or assets fast (capital)', short: 'Capital', metrics: ['negNsi', 'negAssetGrowth', 'negDtc']},
];

/** Fixed and round by design: quality weighs more and momentum less as the backdrop worsens. */
export const WEIGHTS: Record<Regime, Record<SleeveId, number>> = {
  calm: {momentum: 25, quality: 25, value: 20, expectations: 15, capital: 15},
  caution: {momentum: 25, quality: 30, value: 15, expectations: 15, capital: 15},
  stress: {momentum: 12.5, quality: 35, value: 20, expectations: 15, capital: 17.5},
};

export type MetricInfo = { label: string, unit: 'pct' | 'ratio', missing?: string };

export const METRICS: Record<MetricId, MetricInfo> = {
  mom: {label: 'Price change over 12 months, leaving out the last month', unit: 'pct'},
  high52: {label: 'Price as a share of its 52-week high', unit: 'pct'},
  gpa: {label: 'Gross profit per dollar of assets', unit: 'pct'},
  cfoa: {label: 'Operating cash per dollar of assets', unit: 'pct'},
  safety: {label: 'Little debt and steady profit', unit: 'pct'},
  ebitdaEv: {label: 'Operating profit before depreciation, per dollar of company value (EBITDA/EV)', unit: 'pct'},
  fcfEv: {label: 'Free cash per dollar of company value', unit: 'pct', missing: 'the data source has no free cash flow'},
  ep: {label: 'Profit per dollar of share price (E/P)', unit: 'pct'},
  bm: {label: 'Book value per dollar of market value (B/M)', unit: 'pct'},
  rev3m: {label: "Change in analysts' profit forecast over 3 months", unit: 'pct', missing: 'needs a history of forecasts (a paid data source)'},
  insider: {label: 'Managers buying shares outside their usual pattern', unit: 'ratio', missing: 'needs insider trade filings (SEC Form 4)'},
  negNsi: {label: 'Change in the number of shares over a year (lower is better)', unit: 'pct'},
  negAssetGrowth: {label: 'Growth of assets over a year (lower is better)', unit: 'pct'},
  negDtc: {label: 'Days of trading the short sellers would need to buy back (lower is better)', unit: 'ratio', missing: 'needs short interest (FINRA)'},
};

export const MIN_SECTOR_SIZE = 10;
export const MIN_PRICE = 5;
export const MIN_DOLLAR_VOLUME = 2_000_000;
export const MIN_MARKET_CAP = 300_000_000;
/** The share of the screened stocks with the worst distress inputs that is left out, by backdrop. */
export const DISTRESS_SHARE: Record<Regime, number> = {calm: 0.05, caution: 0.05, stress: 0.10};
export const EWMA_LAMBDA = 0.94;
export const BETA_WEEKS = 156;
export const MIN_BETA_WEEKS = 104;
const MIN_DAILY_BARS = 240;

// ---------------------------------------------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------------------------------------------

const num = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function stdev(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Linear-interpolation quantile (pandas' default) of the defined values. */
export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Percentile ranks 0-100 of the defined values (ties share their average rank), as pandas' rank(pct=True). */
export function pctRanks(values: (number | undefined)[]): (number | undefined)[] {
  const idx = values.map((v, i) => ({v, i})).filter((it): it is { v: number, i: number } => it.v !== undefined);
  idx.sort((a, b) => a.v - b.v);
  const out: (number | undefined)[] = values.map(() => undefined);
  for (let start = 0; start < idx.length;) {
    let end = start;
    while (end + 1 < idx.length && idx[end + 1].v === idx[start].v) end++;
    const rank = (start + end) / 2 + 1;
    for (let k = start; k <= end; k++) out[idx[k].i] = rank / idx.length * 100;
    start = end + 1;
  }
  return out;
}

/** Clips the defined values to their 1st and 99th percentiles. */
export function winsorize(values: (number | undefined)[]): (number | undefined)[] {
  const known = values.filter((v): v is number => v !== undefined);
  if (known.length < 2) return values;
  const lo = quantile(known, 0.01), hi = quantile(known, 0.99);
  return values.map(v => v === undefined ? v : Math.min(hi, Math.max(lo, v)));
}

/**
 * A figure of unknown unit (dollars or millions of dollars) in dollars, read against a dollar figure of the same
 * kind: the scale that puts it nearer, in orders of magnitude, to the reference wins. EBIT is a fraction of sales,
 * company value a multiple of market value, so the two candidates are six orders apart and cannot be confused.
 */
export function toDollars(value: number | undefined, reference: number | undefined): number | undefined {
  if (value === undefined || reference === undefined || reference === 0) return undefined;
  if (value === 0) return 0;
  const ref = Math.log10(Math.abs(reference));
  const asIs = Math.abs(Math.log10(Math.abs(value)) - ref);
  const asMillions = Math.abs(Math.log10(Math.abs(value) * 1e6) - ref);
  return asMillions < asIs ? value * 1e6 : value;
}

type Bar = { day: string, close: number, volume?: number };

/** The bars of a price history that have a day and a positive close, oldest first. */
export function barsOf(series: ChartSeries | undefined): Bar[] {
  const out: Bar[] = [];
  if (!series?.prices || !series.timeStamps) return out;
  const n = Math.min(series.prices.length, series.timeStamps.length);
  for (let i = 0; i < n; i++) {
    const close = num(series.prices[i]);
    if (close !== undefined && close > 0 && series.timeStamps[i]) {
      out.push({day: series.timeStamps[i].slice(0, 10), close, volume: num(series.volumes?.[i])});
    }
  }
  return out;
}

function closeOnOrBefore(bars: Bar[], day: string): number | undefined {
  let close: number | undefined;
  for (const bar of bars) {
    if (bar.day > day) break;
    close = bar.close;
  }
  return close;
}

// ---------------------------------------------------------------------------------------------------------------
// Volatility
// ---------------------------------------------------------------------------------------------------------------

/**
 * How much the price swings now: an exponentially weighted volatility of daily log returns (RiskMetrics, lambda
 * 0.94, so the last month or so counts most), annualised, in %. Seeded with the first 20 days' average square.
 * Also the plain volatility of the whole year, to say whether the swings are bigger than usual.
 */
export function ewmaVolatility(closes: number[], lambda = EWMA_LAMBDA): { now: number, year: number } | undefined {
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i] / closes[i - 1]));
  if (r.length < 60) return undefined;
  let variance = mean(r.slice(0, 20).map(x => x * x));
  for (let i = 20; i < r.length; i++) variance = lambda * variance + (1 - lambda) * r[i] * r[i];
  return {now: Math.sqrt(variance * 252) * 100, year: stdev(r) * Math.sqrt(252) * 100};
}

// ---------------------------------------------------------------------------------------------------------------
// One stock's figures
// ---------------------------------------------------------------------------------------------------------------

type Year = {
  endDate?: string, revenue?: number, netIncome?: number, assets?: number, liabilities?: number,
  longTermDebt?: number, shares?: number, ebit?: number, depreciation?: number,
};

function yearsOf(stock: Stock): Year[] {
  const statements = stock.equity?.analysis?.annualStatements ?? {};
  return Object.keys(statements).sort().map(key => {
    const r = statements[key] as unknown as Record<string, unknown>;
    const revenue = num(r['revenue']);
    const assets = num(r['assets']), liabilities = num(r['liabilities']);
    return {
      endDate: typeof r['endDate'] === 'string' ? (r['endDate'] as string).slice(0, 10) : undefined,
      revenue,
      netIncome: num(r['netIncome']),
      assets: assets !== undefined && assets > 0 ? assets * 1e6 : undefined,
      liabilities: liabilities !== undefined ? liabilities * 1e6 : undefined,
      longTermDebt: num(r['longTermDebt']),
      shares: num(r['sharesOutstanding']),
      ebit: toDollars(num(r['ebit']), revenue),
      depreciation: toDollars(num(r['depreciation']), revenue),
    };
  });
}

/** "4:1", "4-for-1" or "2/1" as a number (4, 4, 2); undefined when unreadable. */
export function splitFactor(text: unknown): number | undefined {
  const m = typeof text === 'string' ? text.match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/) : null;
  if (!m) return undefined;
  const f = Number(m[1]) / Number(m[2]);
  return Number.isFinite(f) && f > 0 ? f : undefined;
}

/**
 * Change in the number of shares between the two latest yearly reports, as a log. The source's share counts may not
 * be adjusted for a split: a split between the two report dates is taken out, and a change still beyond half again
 * or a third less is not trusted (it is far likelier to be an unadjusted split or a merger than ordinary issuance).
 */
export function shareIssuance(before: Year | undefined, last: Year | undefined, split?: { day?: string, factor?: number }): number | undefined {
  if (!before?.shares || !last?.shares || before.shares <= 0 || last.shares <= 0) return undefined;
  let ratio = last.shares / before.shares;
  const f = split?.factor;
  if (f && f !== 1 && split?.day && before.endDate && last.endDate && split.day > before.endDate && split.day <= last.endDate) {
    ratio /= f;
  }
  return Math.abs(Math.log(ratio)) > Math.log(1.5) ? undefined : Math.log(ratio);
}

export type Piotroski = { passed: number, known: number };

export type StockFacts = {
  symbol: string,
  name: string,
  sector: string,
  price?: number,
  marketCap?: number,
  /** Median of close x volume over the last 60 trading days. */
  dollarVolume?: number,
  /** The 12-month price change including the last month, for the distress inputs. */
  return12m?: number,
  /** The ranked inputs, signs set so that higher is better. Undefined: no data. */
  inputs: Partial<Record<RankedInput, number>>,
  ewma?: { now: number, year: number },
  piotroski: Piotroski,
  /** For the distress rank: leverage, profit, size, market-to-book. */
  leverage?: number,
  profitability?: number,
  marketToBook?: number,
};

/** Everything the page computes for one stock from its own data. `marketReturn12m` is the market's, for distress. */
export function factsOf(stock: Stock): StockFacts {
  const quote = stock.quote;
  const analysis = stock.equity?.analysis;
  const metrics = analysis?.companyMetrics;
  const price = num(quote?.price);
  const marketCap = num(quote?.marketCap);
  const bars = barsOf(stock.chart);
  const closes = bars.map(b => b.close);
  const years = yearsOf(stock);
  const last = years[years.length - 1];
  const before = years[years.length - 2];
  const inputs: Partial<Record<RankedInput, number>> = {};

  // Momentum: the first bar of a year of daily prices is twelve months ago; skip the latest month (21 trading days).
  if (closes.length >= MIN_DAILY_BARS) {
    inputs.mom = closes[closes.length - 1 - 21] / closes[0] - 1;
    inputs.high52 = closes[closes.length - 1] / Math.max(...closes);
  } else {
    const r12 = num(quote?.return1Year), r1 = num(quote?.return1Month);
    if (r12 !== undefined && r1 !== undefined && r1 > -100) inputs.mom = (1 + r12 / 100) / (1 + r1 / 100) - 1;
    const high = num(quote?.price52wHigh);
    if (price !== undefined && high !== undefined && high > 0) inputs.high52 = Math.min(1, price / high);
  }
  const return12m = closes.length >= MIN_DAILY_BARS ? closes[closes.length - 1] / closes[0] - 1
    : num(quote?.return1Year) !== undefined ? num(quote?.return1Year)! / 100 : undefined;

  // Quality.
  const grossMargin = num(metrics?.grossMargin);
  if (grossMargin !== undefined && grossMargin > -100 && grossMargin <= 100 && last?.revenue !== undefined && last.assets) {
    inputs.gpa = grossMargin / 100 * last.revenue / last.assets;
  }
  const pcf = num(metrics?.priceCashFlowRatio);
  const operatingCash = marketCap !== undefined && pcf !== undefined && pcf > 0 && pcf < 100 ? marketCap / pcf : undefined;
  if (operatingCash !== undefined && last?.assets) inputs.cfoa = operatingCash / last.assets;
  if (last?.assets && last.liabilities !== undefined) inputs.lowLeverage = -last.liabilities / last.assets;
  const roas = years.slice(-5).filter(y => y.assets && y.netIncome !== undefined).map(y => y.netIncome! / y.assets!);
  if (roas.length >= 3) inputs.steadyEarnings = -stdev(roas);

  // Value: yields, not multiples, so a loss sorts to the bottom.
  const bookValue = last?.assets && last.liabilities !== undefined ? last.assets - last.liabilities : undefined;
  if (marketCap !== undefined && marketCap > 0) {
    const ev = toDollars(num(analysis?.shareStatistics?.enterpriseValue), marketCap)
      ?? (last?.longTermDebt !== undefined ? marketCap + last.longTermDebt : undefined);
    if (ev !== undefined && ev > 0 && last?.ebit !== undefined && last.depreciation !== undefined) {
      inputs.ebitdaEv = (last.ebit + last.depreciation) / ev;
    }
    const eps = num(analysis?.keyMetrics?.eps);
    if (eps !== undefined && price !== undefined && price > 0) inputs.ep = eps / price;
    else if (last?.netIncome !== undefined) inputs.ep = last.netIncome / marketCap;
    if (bookValue !== undefined) inputs.bm = bookValue / marketCap;
  }

  // Capital.
  const stats = analysis?.shareStatistics;
  const nsi = shareIssuance(before, last, {day: stats?.lastSplitDate?.slice(0, 10), factor: splitFactor(stats?.lastSplitFactor)});
  if (nsi !== undefined) inputs.negNsi = -nsi;
  if (last?.assets && before?.assets) inputs.negAssetGrowth = -Math.log(last.assets / before.assets);

  // Piotroski's tests that this data allows (7 of 9: the change in the current ratio and in gross margin are missing).
  const tests: (boolean | undefined)[] = [];
  const roa = (y?: Year) => y?.assets && y.netIncome !== undefined ? y.netIncome / y.assets : undefined;
  const lev = (y?: Year) => y?.assets && y.longTermDebt !== undefined ? y.longTermDebt / y.assets : undefined;
  const turn = (y?: Year) => y?.assets && y.revenue !== undefined ? y.revenue / y.assets : undefined;
  const roaNow = roa(last), roaThen = roa(before);
  const cfoa = inputs.cfoa;
  tests.push(roaNow === undefined ? undefined : roaNow > 0);
  tests.push(cfoa === undefined ? undefined : cfoa > 0);
  tests.push(roaNow === undefined || roaThen === undefined ? undefined : roaNow > roaThen);
  tests.push(cfoa === undefined || roaNow === undefined ? undefined : cfoa > roaNow);
  const levNow = lev(last), levThen = lev(before);
  tests.push(levNow === undefined || levThen === undefined ? undefined : levNow <= levThen);
  tests.push(nsi === undefined ? undefined : nsi <= 0.001);
  const tNow = turn(last), tThen = turn(before);
  tests.push(tNow === undefined || tThen === undefined ? undefined : tNow > tThen);
  const known = tests.filter(t => t !== undefined);

  const liabilities = last?.liabilities;
  return {
    symbol: quote?.symbol ?? '',
    name: quote?.shortName || quote?.displayName || '',
    sector: stock.equity?.company?.sector || analysis?.company?.sector || 'Unknown',
    price,
    marketCap,
    dollarVolume: bars.length >= 20 ? median(bars.slice(-60).filter(b => b.volume !== undefined).map(b => b.close * b.volume!)) : undefined,
    return12m,
    inputs,
    ewma: ewmaVolatility(closes),
    piotroski: {passed: known.filter(t => t).length, known: known.length},
    leverage: liabilities !== undefined && marketCap ? liabilities / (liabilities + marketCap) : undefined,
    profitability: last?.netIncome !== undefined && marketCap ? last.netIncome / (marketCap + (liabilities ?? 0)) : undefined,
    marketToBook: bookValue !== undefined && bookValue > 0 && marketCap ? marketCap / bookValue : undefined,
  };
}

/** Why a stock is left out by the size and trading filter; undefined when it passes or cannot be judged. */
export function liquidityProblem(f: StockFacts): string | undefined {
  if (f.price !== undefined && f.price <= MIN_PRICE) return `price is $${MIN_PRICE} or less`;
  if (f.marketCap !== undefined && f.marketCap <= MIN_MARKET_CAP) return 'market value is $300M or less';
  if (f.dollarVolume !== undefined && f.dollarVolume <= MIN_DOLLAR_VOLUME) return 'trades $2M a day or less';
  return undefined;
}

/**
 * A distress rank, 0-100 (higher is worse), among the stocks given: the average rank of the inputs of Campbell,
 * Hilscher and Szilagyi's failure model that the data allows (high leverage, low profit, a weak year against the
 * market, big swings, small size, a high price-to-book, a low share price). Their cash input is missing. Needs four.
 */
export function distressRanks(facts: StockFacts[], marketReturn12m?: number): (number | undefined)[] {
  const bad: (number | undefined)[][] = [
    facts.map(f => f.leverage),
    facts.map(f => f.profitability === undefined ? undefined : -f.profitability),
    facts.map(f => f.return12m === undefined ? undefined : -(f.return12m - (marketReturn12m ?? 0))),
    facts.map(f => f.ewma?.year),
    facts.map(f => f.marketCap ? -Math.log(f.marketCap) : undefined),
    facts.map(f => f.marketToBook),
    facts.map(f => f.price ? -Math.log(Math.min(f.price, 15)) : undefined),
  ].map(pctRanks);
  return facts.map((_, i) => {
    const ranks = bad.map(col => col[i]).filter((r): r is number => r !== undefined);
    return ranks.length >= 4 ? mean(ranks) : undefined;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The composite score
// ---------------------------------------------------------------------------------------------------------------

export type Scored = {
  /** Sector-neutral percentile ranks 0-100 of each metric (safety: the average of its two parts' ranks). */
  ranks: Partial<Record<MetricId, number>>,
  sleeves: Partial<Record<SleeveId, number>>,
  composite?: number,
  /** 0-100: where the composite stands among the stocks scored. */
  score?: number,
};

const RANKED: RankedInput[] = ['mom', 'high52', 'gpa', 'cfoa', 'lowLeverage', 'steadyEarnings', 'ebitdaEv', 'fcfEv', 'ep', 'bm',
  'rev3m', 'insider', 'negNsi', 'negAssetGrowth', 'negDtc'];

/** Percentile ranks within each sector; a sector with fewer than ten stocks that have the figure ranks against all. */
export function sectorRanks(values: (number | undefined)[], sectors: string[]): (number | undefined)[] {
  const universe = pctRanks(values);
  const out = [...universe];
  for (const sector of new Set(sectors)) {
    const members = sectors.map((s, i) => s === sector ? i : -1).filter(i => i >= 0);
    const known = members.filter(i => values[i] !== undefined);
    if (known.length < MIN_SECTOR_SIZE) continue;
    const ranks = pctRanks(members.map(i => values[i]));
    members.forEach((i, k) => out[i] = ranks[k]);
  }
  return out;
}

/** Scores the stocks that passed the filters, with the weights of the backdrop given. */
export function scoreAll(facts: StockFacts[], regime: Regime): Scored[] {
  const sectors = facts.map(f => f.sector);
  const ranks: Partial<Record<RankedInput, (number | undefined)[]>> = {};
  for (const input of RANKED) {
    ranks[input] = sectorRanks(winsorize(facts.map(f => f.inputs[input])), sectors);
  }
  const scored: Scored[] = facts.map((_, i) => {
    const r: Partial<Record<MetricId, number>> = {};
    for (const input of RANKED) {
      const v = ranks[input]![i];
      if (v !== undefined && input !== 'lowLeverage' && input !== 'steadyEarnings') r[input] = v;
    }
    const safety = [ranks.lowLeverage![i], ranks.steadyEarnings![i]].filter((v): v is number => v !== undefined);
    if (safety.length) r.safety = mean(safety);

    const sleeves: Partial<Record<SleeveId, number>> = {};
    for (const sleeve of SLEEVES) {
      const have = sleeve.metrics.map(m => r[m]).filter((v): v is number => v !== undefined);
      if (have.length > 0 && have.length >= sleeve.metrics.length / 2) sleeves[sleeve.id] = mean(have);
    }
    const present = SLEEVES.filter(s => sleeves[s.id] !== undefined);
    let composite: number | undefined;
    if (present.length >= 3) {
      const total = present.reduce((a, s) => a + WEIGHTS[regime][s.id], 0);
      composite = present.reduce((a, s) => a + sleeves[s.id]! * WEIGHTS[regime][s.id], 0) / total;
    }
    return {ranks: r, sleeves, composite};
  });
  const final = pctRanks(scored.map(s => s.composite));
  scored.forEach((s, i) => s.score = final[i]);
  return scored;
}

// ---------------------------------------------------------------------------------------------------------------
// The market backdrop (regime)
// ---------------------------------------------------------------------------------------------------------------

export type TriggerId = 'credit' | 'curve' | 'labor' | 'panic';

export type Trigger = {
  id: TriggerId,
  label: string,
  /** undefined: the series did not come. */
  on?: boolean,
  /** The reading and the line it is held against, in plain words. */
  reading: string,
};

export type RegimeReading = { regime?: Regime, triggers: Trigger[], asOf?: string, known: number };

const last = (s?: FredSeries): number | undefined => s && s.values.length ? s.values[s.values.length - 1] : undefined;
const lastDay = (s?: FredSeries): string | undefined => s && s.dates.length ? s.dates[s.dates.length - 1] : undefined;
const since = (s: FredSeries, day: string): number[] => s.values.filter((_, i) => s.dates[i] >= day);
const fmt = (v: number, d = 2) => v.toFixed(d);

/**
 * Four triggers, read as of each series' latest day: (1) credit: Baa bonds' extra yield over Treasuries up more than
 * 1 point in 3 months, or above its 80th percentile of 10 years; (2) curve: the 10-year minus 3-month yield averaged
 * below 0 over 3 months; (3) labor: the Sahm rule at 0.5 or more; (4) panic: the market down over 12 months and the
 * VIX above its 80th percentile of 10 years. None on: calm; one: caution; two or more, or panic alone: stress.
 * A trigger whose series did not come counts as unknown, not off; with none known there is no backdrop.
 */
export function readRegime(fred: Partial<Record<FredKey, FredSeries>>, marketReturn12m?: number): RegimeReading {
  const triggers: Trigger[] = [];
  const credit = fred.credit, curve = fred.curve, sahm = fred.sahm, vix = fred.vix;

  if (credit && credit.values.length > 60) {
    const day = lastDay(credit)!, now = last(credit)!;
    const ago = fredOnOrBefore(credit, monthsBefore(day, 3));
    const p80 = quantile(since(credit, monthsBefore(day, 120)), 0.8);
    const rise = ago === undefined ? 0 : now - ago;
    triggers.push({id: 'credit', label: 'Credit stress', on: rise > 1 || now > p80,
      reading: `Baa bonds pay ${fmt(now)} pts over Treasuries (${rise >= 0 ? '+' : ''}${fmt(rise)} in 3 months). On above ${fmt(p80)} or a 1-pt rise.`});
  } else {
    triggers.push({id: 'credit', label: 'Credit stress', reading: 'No data from FRED.'});
  }

  if (curve && curve.values.length > 20) {
    const avg = mean(since(curve, monthsBefore(lastDay(curve)!, 3)));
    triggers.push({id: 'curve', label: 'Yield curve', on: avg < 0,
      reading: `10-year minus 3-month yield averaged ${fmt(avg)} pts over 3 months. On below 0 (inverted).`});
  } else {
    triggers.push({id: 'curve', label: 'Yield curve', reading: 'No data from FRED.'});
  }

  if (sahm && sahm.values.length) {
    const now = last(sahm)!;
    triggers.push({id: 'labor', label: 'Jobs (Sahm rule)', on: now >= 0.5,
      reading: `Sahm rule at ${fmt(now)} (${lastDay(sahm)!.slice(0, 7)}). On at 0.50 or more.`});
  } else {
    triggers.push({id: 'labor', label: 'Jobs (Sahm rule)', reading: 'No data from FRED.'});
  }

  if (vix && vix.values.length > 250 && marketReturn12m !== undefined) {
    const now = last(vix)!;
    const p80 = quantile(since(vix, monthsBefore(lastDay(vix)!, 120)), 0.8);
    triggers.push({id: 'panic', label: 'Market panic', on: marketReturn12m < 0 && now > p80,
      reading: `Market ${marketReturn12m >= 0 ? 'up' : 'down'} ${fmt(Math.abs(marketReturn12m * 100), 1)}% over 12 months; VIX ${fmt(now, 1)}. On when the market is down and the VIX is above ${fmt(p80, 1)}.`});
  } else {
    triggers.push({id: 'panic', label: 'Market panic', reading: 'No data (needs the VIX history and the market\'s year).'});
  }

  const known = triggers.filter(t => t.on !== undefined);
  const on = known.filter(t => t.on).length;
  const panic = triggers.find(t => t.id === 'panic')?.on === true;
  const regime: Regime | undefined = known.length === 0 ? undefined : panic || on >= 2 ? 'stress' : on === 1 ? 'caution' : 'calm';
  const days = [credit, curve, vix].map(lastDay).filter((d): d is string => !!d).sort();
  return {regime, triggers, asOf: days[0], known: known.length};
}

// ---------------------------------------------------------------------------------------------------------------
// Per-stock macro sensitivity
// ---------------------------------------------------------------------------------------------------------------

export type FactorId = 'market' | 'y10' | 'credit' | 'oil' | 'usd';

export type Beta = { factor: FactorId, beta: number, t: number, /** Set only where |t| > 2. */ label?: string };

export type MacroBetas = { weeks: number, factors: Beta[] };

const FACTOR_WORDS: Record<FactorId, (b: number) => string> = {
  market: b => `Moves ${b.toFixed(1)}× the market`,
  y10: b => b > 0 ? 'Rises when rates rise' : 'Falls when rates rise',
  credit: b => b > 0 ? 'Rises when credit stress rises' : 'Falls when credit stress rises',
  oil: b => b > 0 ? 'Rises with oil' : 'Falls when oil rises',
  usd: b => b > 0 ? 'Rises with the dollar' : 'Falls when the dollar rises',
};

/** Solves a small symmetric system by Gauss-Jordan; returns the inverse, or undefined when singular. */
export function invert(m: number[][]): number[][] | undefined {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...row.map((_, j) => i === j ? 1 : 0)]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return undefined;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let j = 0; j < 2 * n; j++) a[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = a[r][c];
      for (let j = 0; j < 2 * n; j++) a[r][j] -= k * a[c][j];
    }
  }
  return a.map(row => row.slice(n));
}

/** Ordinary least squares with an intercept; classic standard errors. */
export function ols(y: number[], xs: number[][]): { beta: number[], t: number[] } | undefined {
  const rows = y.length, k = xs[0]?.length + 1;
  if (!k || rows <= k + 2) return undefined;
  const X = xs.map(row => [1, ...row]);
  const xtx = Array.from({length: k}, (_, i) => Array.from({length: k}, (_, j) => X.reduce((a, row) => a + row[i] * row[j], 0)));
  const inv = invert(xtx);
  if (!inv) return undefined;
  const xty = Array.from({length: k}, (_, i) => X.reduce((a, row, r) => a + row[i] * y[r], 0));
  const beta = inv.map(row => row.reduce((a, v, j) => a + v * xty[j], 0));
  const resid = y.map((v, r) => v - X[r].reduce((a, x, j) => a + x * beta[j], 0));
  const sigma2 = resid.reduce((a, e) => a + e * e, 0) / (rows - k);
  const t = beta.map((b, i) => b / Math.sqrt(sigma2 * inv[i][i]));
  return {beta, t};
}

/**
 * Weekly excess return of the stock on the market's excess return and on the weekly changes in the 10-year yield,
 * credit stress (Baa spread), oil (log) and the dollar (log), over the last 156 weeks (at least 104). A factor whose
 * series did not come is left out of the regression; cash (the 3-month bill) counts as 0 when it did not come.
 * Exposure seen in the past, not a forecast.
 */
export function macroBetas(stock: ChartSeries | undefined, market: ChartSeries | undefined,
                           fred: Partial<Record<FredKey, FredSeries>>): MacroBetas | undefined {
  const bars = barsOf(stock), mkt = barsOf(market);
  if (bars.length < MIN_BETA_WEEKS + 1 || mkt.length < MIN_BETA_WEEKS + 1) return undefined;
  const window = bars.slice(-(BETA_WEEKS + 1));
  const start = window[0].day;
  const covers = (s?: FredSeries) => !!s && s.dates.length > 0 && s.dates[0] <= start;
  const extra: { id: FactorId, key: FredKey, log: boolean }[] = (
    [{id: 'y10', key: 'y10', log: false}, {id: 'credit', key: 'credit', log: false}, {id: 'oil', key: 'oil', log: true}, {id: 'usd', key: 'usd', log: true}] as
      { id: FactorId, key: FredKey, log: boolean }[]
  ).filter(f => covers(fred[f.key]));

  const y: number[] = [], xs: number[][] = [];
  for (let i = 1; i < window.length; i++) {
    const d0 = window[i - 1].day, d1 = window[i].day;
    const m0 = closeOnOrBefore(mkt, d0), m1 = closeOnOrBefore(mkt, d1);
    if (m0 === undefined || m1 === undefined) continue;
    const bill = fredOnOrBefore(fred.bill, d0);
    const rf = bill === undefined ? 0 : bill / 100 / 52;
    const row = [m1 / m0 - 1 - rf];
    let ok = true;
    for (const f of extra) {
      const a = fredOnOrBefore(fred[f.key], d0), b = fredOnOrBefore(fred[f.key], d1);
      if (a === undefined || b === undefined || (f.log && (a <= 0 || b <= 0))) { ok = false; break; }
      row.push(f.log ? Math.log(b / a) : b - a);
    }
    if (!ok) continue;
    y.push(window[i].close / window[i - 1].close - 1 - rf);
    xs.push(row);
  }
  if (y.length < MIN_BETA_WEEKS) return undefined;
  const fit = ols(y, xs);
  if (!fit) return undefined;
  const ids: FactorId[] = ['market', ...extra.map(f => f.id)];
  return {
    weeks: y.length,
    factors: ids.map((factor, j) => {
      const beta = fit.beta[j + 1], t = fit.t[j + 1];
      return {factor, beta, t, label: Math.abs(t) > 2 ? FACTOR_WORDS[factor](beta) : undefined};
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The whole list
// ---------------------------------------------------------------------------------------------------------------

export type SignalRow = {
  stock: Stock,
  facts: StockFacts,
  /** Why the stock has no score, when it has none for a filter. */
  leftOut?: string,
  /** 0-100, higher is worse; among the stocks that passed the size and trading filter. */
  distress?: number,
  scored?: Scored,
  betas?: MacroBetas,
};

/**
 * Filters, then scores: the size and trading filter, then the distress filter (the worst 5% of what is left, 10% in
 * stress), then the score among the rest. Stocks left out stay in the list with the reason.
 */
export function buildRows(stocks: Stock[], regime: Regime, marketReturn12m?: number): SignalRow[] {
  const rows: SignalRow[] = stocks.filter(s => !!s?.quote?.symbol).map(stock => ({stock, facts: factsOf(stock)}));
  rows.forEach(r => r.leftOut = liquidityProblem(r.facts) && `Left out: ${liquidityProblem(r.facts)}`);
  const liquid = rows.filter(r => !r.leftOut);
  const distress = distressRanks(liquid.map(r => r.facts), marketReturn12m);
  liquid.forEach((r, i) => r.distress = distress[i]);
  const cut = Math.floor(liquid.length * DISTRESS_SHARE[regime]);
  if (cut > 0) {
    [...liquid].filter(r => r.distress !== undefined).sort((a, b) => b.distress! - a.distress!).slice(0, cut)
      .forEach(r => r.leftOut = `Left out: among the ${DISTRESS_SHARE[regime] * 100}% of this list with the most signs of distress`);
  }
  const kept = rows.filter(r => !r.leftOut);
  const scored = scoreAll(kept.map(r => r.facts), regime);
  kept.forEach((r, i) => r.scored = scored[i]);
  return rows;
}
