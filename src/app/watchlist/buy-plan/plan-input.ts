/**
 * From what the Portfolio view already has (the sizing's figures, the cash, "Keep outside stocks", the stocks
 * marked DIP BUY with their tested cases, the case against each, the tied groups and the page's stocks) to what
 * the Buy Plan engine works from. No Angular.
 */
import type {Stock} from '../../api/microsoft-money.service';
import type {Recommendation, SizingInput} from '../recommendations';
import type {StockCase} from '../case-against';
import type {TestedCases} from '../sizing';
import {groupBySymbol, TiedGroups} from '../tied-groups';
import {pairCorrelation} from '../concentration';
import {daysUntilEarnings, debtToEquity} from '../signal';
import {volatilityFor} from '../market-math';
import type {BuyPlanInput, PlanCandidate, WatchWord} from './buy-plan';
import type {CandidateContext} from './scorecard';
import {FundData, fundHoldingsOf, FundHolding, LookThrough, lookThrough} from './look-through';

/** The loss budget the plan starts from, in % of the portfolio, until the owner sets their own. */
export const DEFAULT_BUDGET_PERCENT = 5;
/** Analysts' target and rating count only where at least this many gave one, as in the mark's context. */
const MIN_ANALYSTS = 3;
/** Debt over this many times what belongs to the owners is "high debt", as in the mark's context. */
const HIGH_DEBT_TO_EQUITY = 2;

export type PlanSources = {
  sizing: SizingInput
  cash?: number
  keep?: number | null
  /** The stocks marked DIP BUY that the portfolio does not hold. */
  recommendations: Recommendation[]
  stocks: ReadonlyMap<string, Stock>
  cases: Record<string, StockCase>
  tied: TiedGroups
  /** The owner's loss budget for the plan, in % of the portfolio. */
  budgetPercent?: number
  leaveOut?: string[]
  /**
   * What the Watchlist's AI said lately of the candidates (watch-words.ts): with it, the plan picks from the stocks it
   * says buy some of. The shadow books' "buy-plan" rule passes none (pre-registered #13 judges the plan without it).
   */
  watch?: Record<string, WatchWord>
  /** The stocks the owner put back although the Watchlist's AI did not say buy some. */
  putBack?: string[]
  now?: Date
  /**
   * The other portfolios the owner counts as owned too: how many, what they are worth together (cash included) and
   * what they hold, valued today. The fit then weighs a stock against everything counted.
   */
  elsewhere?: { count: number, value: number, holdings: { symbol: string, value: number }[] }
};

export function planInputFor(s: PlanSources): BuyPlanInput {
  const groupOf = groupBySymbol(s.tied);
  const now = s.now ?? new Date();
  const candidate = (symbol: string, tested: TestedCases, held?: number): PlanCandidate => {
    const stock = s.stocks.get(symbol);
    const found = s.cases[symbol];
    const volatility = found?.volatility ?? (stock ? volatilityFor(stock) ?? undefined : undefined);
    return {
      symbol,
      cases: {bad: tested.lossPercent, typical: tested.typicalPercent, good: tested.gainPercent},
      ...(volatility !== undefined ? {volatility} : {}),
      ...(groupOf.get(symbol) ? {tied: groupOf.get(symbol)!.letter} : {}),
      ...(held !== undefined ? {held} : {}),
      beyondTests: !!found?.beyondTests,
      losingMoney: !!tested.losingMoney,
      context: contextOf(stock, now),
      ...(s.watch?.[symbol] ? {watch: s.watch[symbol]} : {}),
    };
  };
  const candidates: PlanCandidate[] = [
    ...s.recommendations.map(r => candidate(r.symbol, r.cases)),
    ...s.sizing.holdings.flatMap(h => h.cases ? [candidate(h.symbol, h.cases, h.value)] : []),
  ];

  const holdings = countedHoldings(s);
  const owned = new Map(lookThroughOf(s).exposures.map(e => [e.symbol, e.total]));
  const counted = s.elsewhere && s.elsewhere.count > 0 ? s.elsewhere : undefined;

  const pairs = new Map<string, number | undefined>();
  const correlation = (a: string, b: string): number | undefined => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!pairs.has(key)) {
      const x = s.stocks.get(a), y = s.stocks.get(b);
      pairs.set(key, x && y ? pairCorrelation(x, y) : undefined);
    }
    return pairs.get(key);
  };

  const portfolioValue = s.sizing.portfolioValue;
  const keep = s.keep ?? 0;
  return {
    portfolioValue,
    cashToUse: Math.max(0, (s.cash ?? 0) - keep),
    ...(keep > 0 ? {keep} : {}),
    lossBudget: portfolioValue * (s.budgetPercent ?? DEFAULT_BUDGET_PERCENT) / 100,
    limitPercent: s.sizing.limitPercent,
    candidates,
    holdings,
    correlation,
    owned: symbol => owned.get(symbol) ?? 0,
    ...(counted ? {ownedBase: countedValue(s), ownedWhere: `the ${counted.count + 1} portfolios counted`} : {}),
    ...(s.leaveOut?.length ? {leaveOut: s.leaveOut} : {}),
    ...(s.putBack?.length ? {putBack: s.putBack} : {}),
  };
}

/** What the page knows of a stock that no test used: analysts' target and rating, results, debt, margins. */
function contextOf(stock: Stock | undefined, now: Date): CandidateContext {
  if (!stock) {
    return {};
  }
  const out: CandidateContext = {};
  const analysis = stock.equity?.analysis;
  const estimate = analysis?.estimate;
  const price = stock.quote?.price;
  const median = estimate?.medianPriceTarget;
  if (isNum(median) && median > 0 && isNum(price) && price > 0 && (estimate?.numberOfPriceTargets ?? 0) >= MIN_ANALYSTS) {
    out.targetPercent = (median - price) / price * 100;
  }
  const rate = estimate?.recommendationRate;
  if (isNum(rate) && rate > 0 && (estimate?.numberOfAnalysts ?? 0) >= MIN_ANALYSTS) {
    out.rating = rate;
  }
  const results = daysUntilEarnings(stock, now);
  if (results !== undefined && results >= 0) {
    out.resultsInDays = results;
  }
  const debt = debtToEquity(stock);
  out.highDebt = debt !== undefined && debt > HIGH_DEBT_TO_EQUITY;
  const own = analysis?.companyMetrics?.averageGrossMargin5Year;
  const industry = analysis?.industryMetrics?.averageGrossMargin5Year;
  if (isNum(own) && isNum(industry)) {
    out.marginsAboveIndustry = own > industry;
  }
  return out;
}

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

/**
 * What the portfolio holds once its funds are opened up (MSN gives each fund's ten largest holdings): the plan's fit
 * counts it as owned, and the box shows the largest of it as "What you really own".
 */
export function lookThroughOf(s: PlanSources): LookThrough {
  const holdings = countedHoldings(s);
  const funds: Record<string, FundHolding[]> = {};
  holdings.forEach(h => {
    const inside = fundHoldingsOf(s.stocks.get(h.symbol) as { fund?: FundData } | undefined);
    if (inside.length) {
      funds[h.symbol] = inside;
    }
  });
  return lookThrough(holdings, funds, countedValue(s));
}

/** What is worth counting as owned: this portfolio, and the other portfolios the owner counts too. */
export function countedValue(s: PlanSources): number {
  return s.sizing.portfolioValue + (s.elsewhere && s.elsewhere.count > 0 ? s.elsewhere.value : 0);
}

/** The holdings counted, a symbol once: this portfolio's first, then what only the other portfolios hold. */
function countedHoldings(s: PlanSources): { symbol: string, value: number }[] {
  const bySymbol = new Map<string, number>();
  const add = (h: { symbol: string, value: number }) => bySymbol.set(h.symbol, (bySymbol.get(h.symbol) ?? 0) + h.value);
  s.sizing.holdings.forEach(add);
  if (s.elsewhere && s.elsewhere.count > 0) {
    s.elsewhere.holdings.forEach(add);
  }
  return [...bySymbol].map(([symbol, value]) => ({symbol, value}));
}

/** Another of the owner's portfolios, valued today (cash included), as the box offers it to be counted. */
export type OtherPortfolio = { id: string, name: string, value: number, holdings: { symbol: string, value: number }[] };

/** The other portfolios the owner ticked to count, added up; none when none is ticked. */
export function elsewhereOf(others: OtherPortfolio[], ids: string[]): PlanSources['elsewhere'] {
  const counted = others.filter(o => ids.includes(o.id));
  if (!counted.length) {
    return undefined;
  }
  return {
    count: counted.length,
    value: counted.reduce((sum, o) => sum + o.value, 0),
    holdings: counted.flatMap(o => o.holdings),
  };
}
