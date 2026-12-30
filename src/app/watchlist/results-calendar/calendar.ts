import {Stock} from "../../api/microsoft-money.service";
import {isFund} from "../fund";
import {PositionRow} from "../portfolio-view";
import {earningsWhen} from "../results-soon";
import {daysUntilEarnings, nextEarningsDate} from "../signal";
import {shortDate} from "../whats-new";

/**
 * "Results in the next 4 weeks" on the Watchlist: which of the stocks on the page report their results soon, and how
 * much of each portfolio is in them. Facts (Context): the day is the one the source expects, and it does not say
 * which days are confirmed; the share is what the holding is worth, not what it could lose.
 *
 * What is missing is said, and never passes for "no results": no earnings data, no day, no price.
 */

/** How many days ahead are looked at, today (0) and the last one included. */
const AHEAD_DAYS = 28;
/** How many symbols a note names; of more it names three and counts the others, as `uncheckedSentence` does. */
export const NAMED = 4;

/**
 * How much of one portfolio is in a stock, in %. Not known when any holding there has no price, a fund too (what is
 * left would add up to 100% without it), or when the portfolio comes to nothing or less.
 */
export type Share = { portfolio: string, practice?: true } & ({ percent: number } | { unknown: 'no-price' | 'no-total' });
/** A stock that reports within the window: its day (YYYY-MM-DD here), how many days away, and who holds it. */
export type Due = { symbol: string, day: string, days: number, shares: Share[] };

export type ResultsCalendar = {
  /** Soonest first, those of one day A to Z. */
  due: Due[]
  /** The other stocks (no funds), A to Z: report later, have no known next day, could not be checked. */
  later: string[]
  undated: string[]
  unchecked: string[]
};

/** Whether the reader's saved portfolios are known: only then is a stock none of them holds "not held". */
export type Holdings = 'read' | 'checking' | 'unread';

/** A portfolio with its holdings at today's prices. `practice`: the broker's practice account, not real money. */
export type CalendarPortfolio = { name: string, practice: boolean, rows: readonly Pick<PositionRow, 'symbol' | 'view'>[] };

/**
 * @param o.symbols    every symbol on a shown list, loaded or not
 * @param o.portfolios in the order of their tabs
 */
export function resultsCalendar(o: {
  symbols: readonly string[], stocks: ReadonlyMap<string, Stock>, portfolios: readonly CalendarPortfolio[], now: Date
}): ResultsCalendar {
  const calendar: ResultsCalendar = {due: [], later: [], undated: [], unchecked: []};
  [...new Set(o.symbols)].sort().forEach(symbol => {
    const stock = o.stocks.get(symbol);
    if (stock && isFund(stock)) {
      return;
    }
    const date = stock && nextEarningsDate(stock, o.now), days = stock && daysUntilEarnings(stock, o.now);
    if (!stock?.forecast) {
      calendar.unchecked.push(symbol);
    } else if (!date || days === undefined) {
      calendar.undated.push(symbol);
    } else if (days > AHEAD_DAYS) {
      calendar.later.push(symbol);
    } else {
      calendar.due.push({symbol, day: localDay(date), days, shares: sharesOf(symbol, o.portfolios)});
    }
  });
  calendar.due.sort((a, b) => a.days - b.days);
  return calendar;
}

/** The same stocks and days without the stocks that have left the page, with the shares as the portfolios are now. */
export function withOnly(calendar: ResultsCalendar, symbols: readonly string[], portfolios: readonly CalendarPortfolio[]): ResultsCalendar {
  const listed = new Set(symbols), still = (symbol: string) => listed.has(symbol);
  return {
    due: calendar.due.filter(it => still(it.symbol)).map(it => ({...it, shares: sharesOf(it.symbol, portfolios)})),
    later: calendar.later.filter(still),
    undated: calendar.undated.filter(still), unchecked: calendar.unchecked.filter(still),
  };
}

const sharesOf = (symbol: string, portfolios: readonly CalendarPortfolio[]) => portfolios.flatMap(it => shareOf(symbol, it));

function shareOf(symbol: string, {name, practice, rows}: CalendarPortfolio): Share[] {
  const holds = rows.filter(it => it.view.position.shares > 0);
  const view = holds.find(it => it.symbol === symbol)?.view;
  if (!view) {
    return [];
  }
  const of = {portfolio: practice && !/practice/i.test(name) ? `${name} (practice)` : name, ...(practice ? {practice} : {})};
  if (holds.some(it => it.view.value === undefined)) {
    return [{...of, unknown: 'no-price'}];
  }
  return [view.weightPercent === undefined ? {...of, unknown: 'no-total'} : {...of, percent: view.weightPercent}];
}

/** The day of a moment by the clock here, as YYYY-MM-DD (`toISOString` would give the one in Greenwich). */
function localDay(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(it => String(it).padStart(2, '0')).join('-');
}

/** "Jan 6, in 7 days". */
export function whenOf({day, days}: Due): string {
  return `${shortDate(day)}, ${earningsWhen(days)}`;
}

/** "6.2% of Savings", or "held in Savings, share not known". */
export function shareText(share: Share): string {
  if ('unknown' in share) {
    return `held in ${share.portfolio}, share not known`;
  }
  return `${share.percent < 0.05 ? 'under 0.1' : share.percent.toFixed(1)}% of ${share.portfolio}`;
}

/** What a stock's button says at the pointer: the day in full, what a report can do, and why a share is not known. */
export function tipOf({day, shares}: Due): string {
  const weekday = new Date(`${day}T12:00:00`).toLocaleDateString('en-US', {weekday: 'short'});
  return [
    `Results expected ${weekday}, ${shortDate(day)}. The price can move sharply around then, up or down, and the mark may change afterwards.`,
    ...shares.flatMap(it => !('unknown' in it) ? [] : it.unknown === 'no-price'
      ? [`A holding in ${it.portfolio} has no price, so no share of ${it.portfolio} can be worked out.`]
      : [`No share of ${it.portfolio} can be worked out.`]),
  ].join(' ');
}

/** "12 stocks, 3 you hold". What only the practice account holds is not money of the reader's, and is counted apart. */
export function countText(due: readonly Due[]): string {
  const own = due.filter(it => it.shares.some(share => !share.practice)).length;
  const practice = due.filter(it => it.shares.length > 0).length - own;
  return `${due.length} stocks, ${own || 'none'} you hold${practice ? `, ${practice} in practice only` : ''}`;
}

/** "No next date known: NKE.", with more than four shortened; empty without any. */
export function namesNote(symbols: readonly string[]): string {
  const names = symbols.length > NAMED ? `${symbols.slice(0, 3).join(', ')} and ${symbols.length - 3} more` : symbols.join(', ');
  return names && `No next date known: ${names}.`;
}
