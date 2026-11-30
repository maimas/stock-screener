import {Stock} from "../api/microsoft-money.service";
import {LINKED_CORRELATION, pairCorrelation, tiedTo} from "./concentration";
import {EVIDENCE, Figures} from "./evidence";
import {money} from "./format";
import {PortfolioView} from "./portfolio-view";
import {LIMIT_SLACK, TestedCases} from "./sizing";

/**
 * A recommendation: one stock marked DIP BUY, sized for one portfolio. The watchlist finds the stock (the mark is
 * the tested part); this file says how much of one portfolio it would take, and what the portfolio already holds
 * that is like it. It never says which stock: every marked stock is listed, from A to Z, because the tests found
 * no dependable way to tell which will do best.
 *
 * The size is a share of the portfolio, worked out so that every stock in it carries the same risk: each is sized
 * so that its tested bad half-year would cost the same (a stock whose price swings more gets less). That is
 * arithmetic on the tested bad cases, the way the user chose to size their pretend portfolio; it is NOT a tested
 * rule, and no test compared it with equal amounts. Two things bound it:
 *  - the tested plan held three or more stocks, so a portfolio with fewer is split as if it held three;
 *  - the user's limit for the loss on one stock: no size is more than fits it.
 * The cash in the portfolio plays no part beyond being counted in what the portfolio is worth.
 *
 * Each size is worked out for that one stock joining what is held now: the rows of "Could add" do not add up to a
 * plan for all of them, and the box says so. Under its table the first row is worked out in words (`readingOf`).
 */

/**
 * A figure with its name: what a sentence used to carry, set so that the number is found at a glance (the owner, of
 * a page of careful sentences: "too much text and not much signal"). `tip` is the sentence it comes from, for the
 * pointer and the keyboard, so that nothing is said only in short.
 */
export type Fact = { label: string, value: string, tip?: string };

/**
 * The names of the columns that hold a row's numbers. The example under the table has a line under each of the
 * first three; the fourth is the split of the cash, shown while something is ticked and explained by its own lines.
 * Once what selling would free is counted in the split the money is no longer the cash alone, and a portfolio may
 * have no cash at all: the fourth column, and the heading over its lines, are then named by `money`.
 */
export const COLUMNS = {
  size: 'Size', bad: 'Bad case', good: 'Good case', cash: 'With your cash', money: 'With the money',
  // A stock's fit, as two short cells that can be read down the table (they were one sentence a row).
  sector: 'Sector (you own)', moves: 'Moves with yours',
} as const;

/**
 * The sentences of the cash split (cash-split.ts): the user ticks stocks, and the box says what the portfolio's
 * cash would buy of each and what the purchase would change. The app never ticks and never orders: which stocks
 * is the user's choice, and these sentences only say how much and what follows.
 */

/** Under half a cent an amount shows as $0, and counts as none. */
export const CENT = 0.005;

/**
 * With the notes of a table whose headings order its rows (the owner asked for every table to be sortable): the
 * page starts from A to Z and ranks nothing, so an order by a column is the reader's own view. It says so, in
 * "Could add" and under "Dip candidates" alike.
 */
export const ORDER_NOTE = 'A click on a heading orders the rows by its column, and a second click turns the order round. ' +
  'With the Shift key held, a click adds the column to the order. That is your own view of them: the page ranks nothing.';

/**
 * A stock's fit as two short cells, for a table whose rows are one line tall and whose columns are read down: its
 * sector with, in brackets, how many of the stocks held are in it ("Technology (4)", "Utilities (none)"), and
 * "closely" when its price moves closely with theirs. The two figures behind "closely" are the tip, shown where
 * the pointer rests; when it does not move closely the cell says nothing and the tip still has the figures.
 * Nothing for an empty portfolio, or for a stock the page knows too little of.
 */
/**
 * The stocks held that a stock moved closely with, closest first: each pair at 0.5 or more over the past year, then
 * any held stock of its group (a group's stocks are 0.5 or more on average, so one of them may be a little under).
 */
export function movesWith(fit: Fit | undefined, sameGroup: readonly string[] = []): string[] {
  const named = (fit?.with ?? []).map(it => it.symbol);
  return [...named, ...sameGroup.filter(symbol => !named.includes(symbol))];
}

const SCALE = ' (0 = not at all, 1 = exactly together; closely is 0.5 or more)';

/**
 * A stock's fit in two short cells: its sector with how many held stocks are in it, and the stocks held that it moved
 * closely with ("AAA", "AAA +1", or "none"). They name the holding, by the measure the groups are made by: "closely"
 * beside the letter of another group read as a contradiction to a review. The figures are at the pointer.
 */
export function fitBrief(fit: Fit | undefined, sameGroup: readonly string[] = []): { sector: string, moves: string, tip: string } {
  if (!fit) {
    return {sector: '', moves: '', tip: ''};
  }
  const sector = fit.sector ? `${fit.sector} (${fit.sameSector === 0 ? 'none' : fit.sameSector})` : '';
  const names = movesWith(fit, sameGroup);
  // Blank only where it is not known (no prices to compare): "none" is said, so that the two can be told apart.
  if (fit.tied === undefined && names.length === 0) {
    return {sector, moves: '', tip: ''};
  }
  const moves = names.length === 0 ? 'none' : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
  const figure = new Map((fit.with ?? []).map(it => [it.symbol, it.correlation.toFixed(2)] as const));
  const first = names.length === 0 ? 'Its price moved closely with none of your stocks over the past year'
    : `Its price moved closely with ${andList(names.map(symbol => figure.has(symbol) ? `${symbol} (${figure.get(symbol)})` : symbol))} ` +
      'over the past year, as the stocks of one group do';
  const average = fit.tied === undefined ? ''
    : `With your stocks on average: ${fit.tied.toFixed(2)} over the past year` +
      (fit.recent === undefined ? '' : `, ${fit.recent.toFixed(2)} over the last month`);
  return {sector, moves, tip: average ? `${first}. ${average}${SCALE}.` : `${first}${SCALE}.`};
}

/** "AAA", "AAA and BBB", "AAA, BBB and CCC". */
function andList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * The sell side of a rebalance: a holding the plan says to sell some of. `keep` is the most of it that fits the
 * limit, `free` what selling down to that would free.
 */
export type ToSell = { symbol: string, keep: number, free: number };

/**
 * The holdings the plan says to sell some of. The plan has one reason to sell and this is it again, worked out
 * from what the sizes are worked out from: a stock whose tested bad half-year would cost more than the limit, by
 * more than the tenth the plan lets pass (SELL SOME on the plan card, plan.ts; a test holds the two together).
 * Only a stock marked DIP BUY has a tested bad case, so no other holding is ever named, however big it is.
 * Nothing while the portfolio is worth nothing.
 */
export function toSell(input: SizingInput | undefined): ToSell[] {
  const limit = input ? input.portfolioValue * input.limitPercent / 100 : 0;
  if (!input || !(limit > 0)) {
    return [];
  }
  return input.holdings.flatMap((held): ToSell[] => {
    if (!held.cases || !(held.value * held.cases.lossPercent / 100 > limit * (1 + LIMIT_SLACK))) {
      return [];
    }
    const keep = limit / (held.cases.lossPercent / 100);
    return [{symbol: held.symbol, keep, free: held.value - keep}];
  });
}

/**
 * Why a stock's bad case is worse than that of others with the same swings: the company lost money in its latest
 * yearly report, and losing money was found to be a risk of its own (pre-registered #10, sizing.ts).
 */
export const LOSING_MONEY_TIP = 'More than others with the same swings: losing money in its latest yearly report made a bad ' +
  'half-year worse in tests.';

/** A stock marked DIP BUY, with what the tests found for stocks of its kind. */
export type Marked = { symbol: string, cases: TestedCases };

/** A stock the portfolio holds that has a price: what is held of it, and its tested cases when it is marked DIP BUY now. */
export type Held = { symbol: string, value: number, cases?: TestedCases };

/** What a size is worked out from. */
export type SizingInput = {
  /** What the portfolio is worth: its stocks at today's prices plus its cash. */
  portfolioValue: number
  /** The most to lose on one stock, as % of the portfolio. */
  limitPercent: number
  holdings: Held[]
};

export type Sized = {
  /** The share of the portfolio, in %. */
  sharePercent: number
  dollars: number
  /** What the tested bad case and the tested good case would mean at that size, in dollars. */
  loss: number
  gain: number
  /** The limit made it smaller than an equal share of the risk. */
  capped: boolean
};

/** What the portfolio already holds that is like a stock. Facts, not a tested reason to pick it. */
export type Fit = {
  /** How many stocks the portfolio holds. */
  holdings: number
  sector?: string
  /** How many of them are in that sector. */
  sameSector: number
  /** How closely its price has moved with theirs over the past year (0 = not at all, 1 = exactly together). */
  tied?: number
  /** The same over the last month: stocks that drift apart over a year often fall together in a sell-off. */
  recent?: number
  /**
   * The stocks held that its price moved closely with over the past year, each pair at 0.5 or more, the closest
   * first: the measure the groups are made by, so that a row's "Moves with yours" and its group's letter agree (a
   * review found "not closely" beside the letter of a stock held).
   */
  with?: { symbol: string, correlation: number }[]
  /** Whether it moved closely with any of them. */
  close: boolean
};

/** `size` is unknown while the portfolio is worth nothing; `fit` while it holds nothing. */
export type Recommendation = Marked & { size?: Sized, fit?: Fit };

/** What can still be added to a stock the portfolio holds. */
export type Addition = Sized & { symbol: string };

/**
 * The share of a portfolio (0 to 1) that one stock takes when every stock in it carries the same risk: shares in
 * proportion to 1 / the tested bad case, so that the bad case costs the same for each.
 *
 * @param lossPercent the stock's own tested bad case
 * @param others      the bad cases of the other stocks of the portfolio
 * @param o.atLeast   the portfolio is split as if it held at least this many stocks
 * @param o.standIn   the bad case counted for those missing ones
 */
export function equalRiskShare(lossPercent: number, others: number[], o: { atLeast: number, standIn: number }): number {
  const missing = Math.max(0, o.atLeast - 1 - others.length);
  const all = others.reduce((sum, loss) => sum + 1 / loss, 1 / lossPercent) + missing / o.standIn;
  return 1 / lossPercent / all;
}

/**
 * What the sizes of one portfolio are worked out from: what it is worth, its limit, and the stocks it holds that
 * have a price. Undefined while it is worth nothing (no cash and no priced stock): there is nothing to take a share of.
 */
export function sizingFor(view: PortfolioView): SizingInput | undefined {
  if (view.portfolioValue === undefined) {
    return undefined;
  }
  return {
    portfolioValue: view.portfolioValue, limitPercent: view.limitPercent,
    holdings: view.rows.filter(row => row.view.value !== undefined)
      .map(row => ({symbol: row.symbol, value: row.view.value!, cases: row.cases})),
  };
}

/** The size the plan gives a stock the portfolio does not hold. */
export function sizeOfNew(cases: TestedCases, input: SizingInput, f: Figures = EVIDENCE): Sized {
  return sized(cases, input.holdings.map(it => lossOf(it, f)), input, f).size;
}

/**
 * What can still be added to the stocks held: for each one that is marked DIP BUY now, what it is short of its
 * equal share of the risk. One that is at or near its share is left out ("add $12" is noise), and so is a stock
 * with no mark: the tests say nothing about its bad case.
 */
export function additions(input: SizingInput, f: Figures = EVIDENCE): Addition[] {
  const result: Addition[] = [];
  input.holdings.forEach((held, i) => {
    if (!held.cases) {
      return;
    }
    const others = input.holdings.filter((_, j) => j !== i).map(it => lossOf(it, f));
    const {size: whole} = sized(held.cases, others, input, f);
    const room = whole.dollars - held.value;
    if (room >= whole.dollars * LIMIT_SLACK) {
      result.push({symbol: held.symbol, ...amount(room, held.cases, input.portfolioValue, whole.capped)});
    }
  });
  return result.sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/**
 * Every stock marked DIP BUY that the portfolio does not hold, from A to Z (which is no order of merit), each
 * with its size. Without a size while the portfolio is worth nothing: there is nothing to take a share of.
 */
export function recommend(marked: Marked[], input: SizingInput | undefined, f: Figures = EVIDENCE): Recommendation[] {
  return [...marked].sort((a, b) => a.symbol.localeCompare(b.symbol))
    .map(it => input ? {symbol: it.symbol, cases: it.cases, size: sizeOfNew(it.cases, input, f)} : {symbol: it.symbol, cases: it.cases});
}

/**
 * What the stocks held have in common with a stock: how many are in its sector, and how closely its price has
 * moved with theirs. Undefined for an empty portfolio.
 */
export function fitOf(stock: Stock | undefined, held: Stock[]): Fit | undefined {
  if (!stock || held.length === 0) {
    return undefined;
  }
  const sector = stock.equity?.company?.sector || undefined;
  const tied = tiedTo(stock, held);
  const closeTo = held
    .map(other => ({symbol: other.quote?.symbol ?? '', correlation: other === stock ? undefined : pairCorrelation(stock, other)}))
    .filter((it): it is { symbol: string, correlation: number } =>
      !!it.symbol && it.correlation !== undefined && it.correlation >= LINKED_CORRELATION)
    .sort((a, b) => Math.round(b.correlation * 100) - Math.round(a.correlation * 100) || a.symbol.localeCompare(b.symbol));
  return {
    holdings: held.length, sector,
    sameSector: sector ? held.filter(it => it.equity?.company?.sector === sector).length : 0,
    tied: tied.year, recent: tied.month, with: closeTo, close: closeTo.length > 0,
  };
}

/**
 * "20.1%": to one decimal, as in the "% of total" column of what you own. A whole percent did not seem to agree
 * with the dollars beside it: "9% $3,400" in a portfolio worth $40,000, where the share is 8.5%.
 * A share too small to show (a small "add") says so instead of "0.0%".
 */
export function shareText(percent: number): string {
  return percent < 0.05 ? 'under 0.1%' : `${percent.toFixed(1)}%`;
}

/** "20.1% ($2,013)": the share of the portfolio first, the dollars second. */
export function sizeLabel(size: Sized): string {
  return `${shareText(size.sharePercent)} (${money(size.dollars)})`;
}

/** "add 8.4% ($840)": what can be added to a stock already held. */
export function addLabel(size: Sized): string {
  return `add ${sizeLabel(size)}`;
}

/** The bad case counted for a stock held: its own when it is marked DIP BUY, the one of a stock in between when not. */
function lossOf(held: Held, f: Figures): number {
  return held.cases?.lossPercent ?? f.cases.middle.bad;
}

/** A stock's whole size in a portfolio whose other stocks have these bad cases: an equal share of the risk, within the limit. */
function sized(cases: TestedCases, others: number[], input: SizingInput, f: Figures): { size: Sized } {
  const equal = equalRiskShare(cases.lossPercent, others, {atLeast: f.several.count, standIn: f.cases.middle.bad});
  const fits = Math.min(1, input.limitPercent / cases.lossPercent);
  const capped = equal > fits;
  return {size: amount((capped ? fits : equal) * input.portfolioValue, cases, input.portfolioValue, capped)};
}

function amount(dollars: number, cases: TestedCases, portfolioValue: number, capped: boolean): Sized {
  return {
    sharePercent: dollars / portfolioValue * 100, dollars,
    loss: dollars * cases.lossPercent / 100, gain: dollars * cases.gainPercent / 100, capped,
  };
}
