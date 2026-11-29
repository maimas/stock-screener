import {Stock} from '../api/microsoft-money.service';
import {computeSignal, debtToEquity, DIP_PERCENT, growthChipText, growthOutlook, VOL_HIGH, VOL_LOW} from '../watchlist/signal';
import {DipCandidate} from '../watchlist/dip-candidates/dip-candidates.component';

export type VolatilityFilter = 'all' | 'high' | 'low';

export type ScreenCriteria = {
  /** Minimum % below 52-week high. Default: 15 (the tested threshold). */
  dipPercent: number
  /** Upper bound on how far below the 52-week high. null = no limit. */
  maxDipPercent: number | null
  /** Only include stocks with EPS or revenue growth above the tested thresholds. Default: true. */
  requireGrowth: boolean
  /** Drop stocks that report earnings within two weeks. Default: false. */
  excludeEarningsSoon: boolean
  /** Restrict by annualised volatility group. Default: 'all'. */
  volatility: VolatilityFilter
  /** Drop stocks where EPS is zero or negative (not profitable). Default: false. */
  excludeUnprofitable: boolean
  /** Drop stocks where debt/equity exceeds 2. Default: false. */
  excludeHighDebt: boolean
  /**
   * Require analysts' median price target to be at least this % above the current price.
   * null = no filter. Needs at least 3 analysts covering the stock.
   */
  minAnalystUpside: number | null
};

export const DEFAULT_CRITERIA: ScreenCriteria = {
  dipPercent: DIP_PERCENT,
  maxDipPercent: null,
  requireGrowth: true,
  excludeEarningsSoon: false,
  volatility: 'all',
  excludeUnprofitable: false,
  excludeHighDebt: false,
  minAnalystUpside: null,
};

/** How many stocks from a screened universe carry each signal verdict, and how many have no verdict. */
export type ScreenCounts = { dipBuy: number; watch: number; pass: number; none: number };

export type ScreenResult = {
  candidates: DipCandidate[];
  counts: ScreenCounts;
  total: number;
};

const MIN_ANALYSTS_FOR_TARGET = 3;
const HIGH_DEBT_THRESHOLD = 2;

/**
 * Apply user-defined criteria to a set of fetched stocks. Stocks are scored with the same `computeSignal` logic
 * as the watchlist; the criteria then filter the results rather than changing the underlying signal rule.
 */
export function applyScreenCriteria(stocks: Stock[], criteria: ScreenCriteria): ScreenResult {
  const now = new Date();
  const counts: ScreenCounts = {dipBuy: 0, watch: 0, pass: 0, none: 0};
  const candidates: DipCandidate[] = [];

  for (const stock of stocks) {
    const symbol = stock.quote?.symbol;
    if (!symbol) continue;

    const signal = computeSignal(stock, now);
    if (!signal) {
      counts.none++;
      continue;
    }

    // Track mark counts for all loaded stocks (shown as summary in the results header).
    counts[signal.verdict === 'DIP BUY' ? 'dipBuy' : signal.verdict === 'WATCH' ? 'watch' : 'pass']++;

    // ---- Apply criteria filters ----

    // Dip depth: minimum and optional maximum.
    if (signal.belowHigh === undefined || signal.belowHigh < criteria.dipPercent) continue;
    if (criteria.maxDipPercent !== null && signal.belowHigh > criteria.maxDipPercent) continue;

    if (criteria.requireGrowth && !signal.growing) continue;
    if (criteria.excludeEarningsSoon && signal.earningsSoon) continue;
    if (!passesVolatilityFilter(signal.volatility, criteria.volatility)) continue;

    // Profitability: exclude if EPS is zero or negative.
    if (criteria.excludeUnprofitable) {
      const eps = stock.equity?.analysis?.keyMetrics?.eps;
      if (typeof eps === 'number' && eps <= 0) continue;
    }

    // Debt: exclude if debt/equity exceeds the threshold.
    if (criteria.excludeHighDebt) {
      const debt = debtToEquity(stock);
      if (debt !== undefined && debt > HIGH_DEBT_THRESHOLD) continue;
    }

    // Analyst upside: require median price target to be at least minAnalystUpside% above price.
    if (criteria.minAnalystUpside !== null) {
      const estimate = stock.equity?.analysis?.estimate;
      const target = estimate?.medianPriceTarget;
      const price = stock.quote?.price;
      const analystCount = estimate?.numberOfPriceTargets ?? 0;
      if (
        typeof target !== 'number' || target <= 0 ||
        typeof price !== 'number' || price <= 0 ||
        analystCount < MIN_ANALYSTS_FOR_TARGET
      ) {
        continue; // No reliable target data — skip when this filter is active.
      }
      const upside = ((target - price) / price) * 100;
      if (upside < criteria.minAnalystUpside) continue;
    }

    candidates.push({
      symbol,
      name: stock.quote?.displayName || stock.quote?.shortName || '',
      belowHigh: signal.belowHigh,
      growthText: growthChipText(growthOutlook(stock, now)),
      isNew: false,
      earningsSoon: signal.earningsSoon,
      held: false,
      headline: signal.headline,
    });
  }

  candidates.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return {candidates, counts, total: stocks.length};
}

function passesVolatilityFilter(volatility: number | undefined, filter: VolatilityFilter): boolean {
  if (filter === 'all') return true;
  if (volatility === undefined) return false;
  if (filter === 'high') return volatility >= VOL_HIGH;
  if (filter === 'low') return volatility < VOL_LOW;
  return true;
}
