/**
 * From what the Portfolio view already works out for each portfolio (its worth, limit and holdings, the stocks marked
 * DIP BUY it does not hold) to what the buy move is worked out from. No Angular.
 */
import type {Stock} from '../../api/microsoft-money.service';
import type {Held, Recommendation, SizingInput} from '../recommendations';
import type {StockCase} from '../case-against';
import type {TiedGroups} from '../tied-groups';
import type {WatchWord} from '../buy-plan/buy-plan';
import {DEFAULT_BUDGET_PERCENT, planInputFor, PlanSources} from '../buy-plan/plan-input';
import type {MoveInput} from './move';
import {EVIDENCE} from '../evidence';
import {signalFor} from '../signal';
import {casesOfSwings} from '../sizing';
import type {TestedCases} from '../sizing';
import type {Cases} from '../buy-plan/mix-model';

/** One portfolio counted, as the page has it. */
export type MovePortfolio = {
  id: string
  name: string
  cash?: number
  /** Dollars kept outside stocks ("Keep outside stocks"); none when not set. */
  keep?: number | null
  /** "Loss budget for this purchase", in %; the Buy plan's default until the owner sets one. */
  budgetPercent?: number
  /** None while the portfolio is worth nothing. */
  sizing?: SizingInput
  /** The stocks marked DIP BUY it does not hold. */
  recommendations: Recommendation[]
  /** What it bought this week from "This week's buy", recorded: not offered again, and taken from its loss budget. */
  boughtThisWeek?: { symbol: string, dollars: number }[]
  /**
   * It buys whole shares only: the portfolio a broker keeps, whose orders are whole shares. Sized in parts of a share,
   * its table showed amounts of which only a part could be ordered ("buy $2,000" for orders that came to $1,010).
   */
  wholeShares?: boolean
};

export type MoveSources = {
  /** The portfolio shown first, then the ones it counts. */
  portfolios: MovePortfolio[]
  stocks: ReadonlyMap<string, Stock>
  cases: Record<string, StockCase>
  tied: TiedGroups
  watch?: Record<string, WatchWord>
  leaveOut?: string[]
  putBack?: string[]
  now?: Date
};

/** The portfolios counted that are worth something: the ones the move can size. */
function countedOf(s: MoveSources): (MovePortfolio & { sizing: SizingInput })[] {
  return s.portfolios.filter((p): p is MovePortfolio & { sizing: SizingInput } => !!p.sizing);
}

/**
 * Every portfolio counted as if it were one: what they hold together (a symbol once), the stocks marked DIP BUY that
 * none of them holds. What the Buy plan's own input and "What you really own" are worked out from.
 */
export function togetherOf(s: MoveSources): PlanSources {
  const counted = countedOf(s);
  const holdings = new Map<string, Held>();
  counted.forEach(p => p.sizing.holdings.forEach(h => {
    const was = holdings.get(h.symbol);
    holdings.set(h.symbol, {symbol: h.symbol, value: (was?.value ?? 0) + h.value, ...(h.cases ?? was?.cases ? {cases: h.cases ?? was!.cases} : {})});
  }));
  const recommendations = new Map<string, Recommendation>();
  counted.forEach(p => p.recommendations.forEach(r => {
    if (!holdings.has(r.symbol) && !recommendations.has(r.symbol)) {
      recommendations.set(r.symbol, r);
    }
  }));
  const value = counted.reduce((sum, p) => sum + p.sizing.portfolioValue, 0);
  return {
    sizing: {portfolioValue: value, limitPercent: counted[0]?.sizing.limitPercent ?? 0, holdings: [...holdings.values()]},
    recommendations: [...recommendations.values()],
    stocks: s.stocks, cases: s.cases, tied: s.tied,
    ...(s.watch ? {watch: s.watch} : {}),
    ...(s.now ? {now: s.now} : {}),
  };
}

/**
 * Every portfolio counted that is worth something, as an account of the move; the stocks marked DIP BUY once each
 * (what one portfolio holds is offered to the others, and can be added to where it is held); and what all of them hold,
 * funds opened up, as what is owned. The candidates, their context, the tied groups and the correlations are the Buy
 * plan's own (plan-input.ts), worked out on everything counted as if it were one portfolio.
 */
export function moveInputFor(s: MoveSources): MoveInput {
  const counted = countedOf(s);
  const plan = planInputFor(togetherOf(s));
  // What a portfolio bought this week is not offered again this week, in any portfolio (a review, 2026-11-29: the box
  // proposed what had just been recorded).
  const boughtNow = new Set(counted.flatMap(p => (p.boughtThisWeek ?? []).map(b => b.symbol)));
  // A stock bought this week takes its tested bad case from the week's loss budget. Its cases are known only while it
  // is marked DIP BUY: once the mark went (or its quote did not load), the purchase took $0 and the page said "+$0".
  // It was a DIP BUY when it was bought, so its swings' own case is used then; and the worst of the tested cases
  // when even its swings are not known, so that a purchase never counts as no risk.
  const worst = Math.max(...Object.values(EVIDENCE.cases).map(tested => tested.bad));
  const worstCases = Object.values(EVIDENCE.cases).find(tested => tested.bad === worst)!;
  const tested = (it: TestedCases | undefined): Cases | undefined => it ? {bad: it.lossPercent, typical: it.typicalPercent, good: it.gainPercent} : undefined;
  /** The cases a purchase of this week is counted with in the week's mix (move.ts, `boughtIn`). */
  const casesOf = (p: MovePortfolio & { sizing: SizingInput }, symbol: string): Cases =>
    plan.candidates.find(c => c.symbol === symbol)?.cases ?? tested(p.sizing.holdings.find(h => h.symbol === symbol)?.cases)
    ?? tested(casesOfSwings(s.stocks.get(symbol) ? signalFor(s.stocks.get(symbol)!) : null))
    ?? {bad: worstCases.bad, typical: worstCases.typical, good: worstCases.good};
  const badOf = (p: MovePortfolio & { sizing: SizingInput }, symbol: string): number =>
    p.sizing.holdings.find(h => h.symbol === symbol)?.cases?.lossPercent ?? casesOf(p, symbol).bad;
  const prices: Record<string, number> = {};
  plan.candidates.forEach(c => {
    const price = s.stocks.get(c.symbol)?.quote?.price;
    if (typeof price === 'number' && price > 0) {
      prices[c.symbol] = price;
    }
  });
  return {
    accounts: counted.map(p => {
      const keep = p.keep ?? 0;
      return {
        id: p.id, name: p.name, value: p.sizing.portfolioValue,
        cashToUse: Math.max(0, (p.cash ?? 0) - keep),
        ...(keep > 0 ? {keep} : {}),
        budgetPercent: p.budgetPercent ?? DEFAULT_BUDGET_PERCENT,
        // Parts of a share everywhere: "Whole shares only" is not a setting (the owner, 2026-11-29). The portfolio a
        // broker keeps is the exception, and not by a setting: its orders are whole shares.
        ...(p.wholeShares ? {wholeShares: true} : {}),
        limitPercent: p.sizing.limitPercent,
        held: Object.fromEntries(p.sizing.holdings.map(h => [h.symbol, h.value])),
        ...(p.boughtThisWeek?.length ? {bought: p.boughtThisWeek.map(b => {
          return {symbol: b.symbol, amount: b.dollars, badPercent: badOf(p, b.symbol), cases: casesOf(p, b.symbol)};
        })} : {}),
      };
    }),
    candidates: plan.candidates.filter(c => !boughtNow.has(c.symbol)).map(c => {
      const {held: _held, ...rest} = c;
      return rest;
    }),
    holdings: plan.holdings,
    correlation: plan.correlation,
    owned: plan.owned,
    prices,
    ...(s.leaveOut?.length ? {leaveOut: s.leaveOut} : {}),
    ...(s.putBack?.length ? {putBack: s.putBack} : {}),
  };
}
