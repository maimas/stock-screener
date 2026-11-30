import {money, signedMoney, signedPercent} from "./format";
import {PositionView, TESTED_DAYS} from "./positions";
import type {Fact} from "./recommendations";
import {DIVIDENDS_COUNTED} from "./dividends";

/**
 * "Your portfolio against the market": what the money that went into the stocks would have made had it gone into
 * the market instead, each purchase counted from its own day. It is the one figure that says whether owning these
 * stocks has paid off more than simply owning the market, which is what the tests of the plan left open (the plan
 * made money on new stocks, but no more than the market).
 *
 * A fact about what happened, not a tested signal: nothing in the plan depends on it. It counts only what is owned
 * now (a stock that was sold is not in the portfolio any more). Dividends count on both sides, as cash on the day
 * each was paid, once the market's are known (dividends.ts); until then neither side counts them.
 */
export type AgainstMarket = {
  /** How many stocks could be compared, and how many are held. */
  compared: number
  held: number
  /** What was paid for the compared stocks. */
  cost: number
  /**
   * What they have gained since bought, in dollars and as % of what was paid: like with like with the market's, so
   * with their dividends when `withDividends`.
   */
  gain: number
  gainPercent: number
  /** What the same money would have gained in the market, each amount from the day it was paid. */
  marketGain: number
  marketPercent: number
  /** How far the stocks are ahead of that (behind when negative). */
  ahead: number
  /** How long the money has been in, in days: each purchase's time weighted by what was paid for it. */
  days: number
  /** Whether both sides count dividends; `dividends` is what the stocks received, in dollars. */
  withDividends: boolean
  dividends: number
  /** The stocks whose dividends were estimated from the yield (their payments did not load), and whether the market's were. */
  estimated: string[]
  marketEstimated: boolean
};

/**
 * A stock can be compared when it has a price today and the market's change since its purchase day. The page knows
 * that change for a purchase day within the year of market prices it loads; a stock without a purchase day, or
 * bought earlier than that, has none.
 */
export function againstMarket(views: PositionView[]): AgainstMarket | undefined {
  const compared = views.filter(it => it.gain !== undefined && it.indexPercent !== undefined && it.daysHeld !== undefined && it.cost > 0);
  if (compared.length === 0) {
    return undefined;
  }
  const sum = (amount: (view: PositionView) => number) => compared.reduce((total, view) => total + amount(view), 0);
  const cost = sum(it => it.cost);
  const withDividends = compared.every(it => it.withDividends);
  const dividends = withDividends ? sum(it => it.dividends ?? 0) : 0;
  const gain = sum(it => it.gain!) + dividends;
  const marketGain = sum(it => it.cost * it.indexPercent! / 100);
  return {
    compared: compared.length, held: views.length, cost,
    gain, gainPercent: gain / cost * 100,
    marketGain, marketPercent: marketGain / cost * 100,
    ahead: gain - marketGain,
    days: sum(it => it.cost * it.daysHeld!) / cost,
    withDividends, dividends,
    estimated: withDividends ? compared.filter(it => it.dividendsHow === 'estimated' && (it.dividends ?? 0) > 0).map(it => it.position.symbol) : [],
    marketEstimated: withDividends && compared.some(it => it.indexDividendsHow === 'estimated'),
  };
}

/**
 * The comparison as sentences for the "What you own" box, a paragraph each:
 *  - "The same money in the market on the same days: +$310 (+2.4%). Your stocks are $95 ahead of it."
 *  - "with dividends" in it when both sides count them, and which were estimated from the yield, when any were;
 *  - only when some stocks could not be compared, who is left out and why;
 *  - until the money has been in for the 6 months the tests looked at, that it is too early to tell.
 * When not every stock is compared, the first sentence gives the result of the ones that are, so that the two
 * figures are about the same stocks; the headline above it counts every stock that has a price.
 */
export function againstMarketLines(it: AgainstMarket | undefined): string[] {
  if (!it) {
    return [];
  }
  const all = it.compared === it.held;
  const who = all ? (it.held === 1 ? 'Your stock is' : 'Your stocks are') : it.compared === 1 ? 'That one is' : `Those ${it.compared} are`;
  // Under half a cent shows as $0: then they are level.
  const stands = Math.abs(it.ahead) < 0.005 ? 'level with it' : `${money(it.ahead)} ${it.ahead > 0 ? 'ahead of' : 'behind'} it`;
  const withDividends = it.withDividends ? ', with dividends' : '';
  const own = all ? '' : `For ${it.compared} of your ${it.held} stocks: ${signedMoney(it.gain)} (${signedPercent(it.gainPercent)}) since bought${withDividends}. `;
  const lines = [
    `${own}The same money in the market on the same days${withDividends}: ${signedMoney(it.marketGain)} (${signedPercent(it.marketPercent)}). ${who} ${stands}.`,
  ];
  if (it.estimated.length > 0) {
    const one = it.estimated.length === 1;
    lines.push(`Dividends estimated from the yield for ${listOf(it.estimated)}: ${one ? 'its' : 'their'} payments did not load.`);
  }
  if (it.marketEstimated) {
    lines.push('The market\'s dividends are estimated from its yield: they did not load.');
  }
  if (!all) {
    lines.push(`Left out: ${it.held - it.compared} with no price today, no purchase date, or bought over a year ago.`);
  }
  if (Math.round(it.days) < TESTED_DAYS) {
    lines.push(`Too early to tell: on average this money has been in for ${timeIn(it.days)}. The tests looked at 6 months.`);
  }
  return lines;
}

/**
 * The comparison as figures with their names, for the place beside the "What you own" headline: how far the stocks
 * are from the market (named with how many of them it is about, when it cannot count them all), and, until the
 * money has been in for the 6 months the tests looked at, how long it has been in and that this is too early to
 * mean much. Each carries the sentences of `againstMarketLines` it comes from as its tip.
 */
export function againstMarketFacts(it: AgainstMarket | undefined): Fact[] {
  if (!it) {
    return [];
  }
  const lines = againstMarketLines(it);
  const early = Math.round(it.days) < TESTED_DAYS;
  // The owner, 2026-11-29, of "Against the market $99.43 ahead": "it's not clear what that is". The label says which
  // way ("Ahead of the market"), the value is the amount alone, in whole dollars as the headline beside it (the
  // sentence under the pointer keeps the cents). Under half a dollar shows as $0: then they are level.
  const whole = Math.round(it.ahead);
  const way = whole === 0 ? 'Level with the market' : whole > 0 ? 'Ahead of the market' : 'Behind the market';
  const facts: Fact[] = [{
    label: it.compared === it.held ? way : `${way}, ${it.compared} of ${it.held} stocks`,
    value: whole === 0 ? 'so far' : money(whole),
    // The sentences about the comparison itself: all but the one about the time, and how dividends were counted.
    tip: [...(early ? lines.slice(0, -1) : lines), ...(it.withDividends ? [DIVIDENDS_COUNTED] : [])].join(' '),
  }];
  if (early) {
    // "Held", as the table's column of the same name.
    facts.push({label: 'Held', value: `${timeIn(it.days)}: too early to tell`, tip: lines[lines.length - 1]});
  }
  return facts;
}

/** "KO", "KO and PEP", "KO, PEP and XOM". */
function listOf(items: readonly string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** "less than a day", "1 day", "13 days", then whole weeks: "2 weeks". */
function timeIn(days: number): string {
  const whole = Math.round(days);
  if (whole < 1) {
    return 'less than a day';
  }
  if (whole < 14) {
    return `${whole} day${whole === 1 ? '' : 's'}`;
  }
  return `${Math.floor(whole / 7)} weeks`;
}
