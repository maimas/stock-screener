import {Stock} from "../../api/microsoft-money.service";
import {signedWholePercent} from "../format";
import {volatilityFor} from "../market-math";
import {isJump, priceJump} from "../price-jump";
import {Snap, SnapshotLog, snapshotOf} from "../snapshot-log";
import {shortDate} from "../whats-new";

/**
 * "What changed" at the top of the Watchlist: which stocks changed since the last logged day before the newest
 * session. Four kinds: became DIP BUY, no longer DIP BUY, a price move that is unusual for the stock, and a changed
 * analyst target. Facts read off the daily log and the year of closes (Context): no test stands behind them.
 *
 * What is missing is never news: a figure that is not there on either day is not compared.
 */

/** A move counts from this many times the stock's own daily swing, widened by the square root of the sessions. */
const UNUSUAL_SWINGS = 2.5;
/** And never under this, in %. */
const LEAST_MOVE_PERCENT = 4;
/** The daily swing, in %, of a stock with too little history for one of its own. */
const UNKNOWN_DAILY_SWING = 3;
/** The square root of a year's trading days: from a year's swings to a day's. */
const YEAR_TO_DAY = 16;
/** The smallest change of the analysts' target that is said, in %, and the fewest analysts it may rest on. */
const LEAST_TARGET_PERCENT = 3;
const LEAST_TARGETS = 3;
/**
 * The logged price against the close of the same day: outside these the chart was adjusted for a share split since,
 * and the logged target is of the shares before it.
 */
const SAME_SHARES = {over: 0.8, under: 1.25};

export type MarkChange = { gained: boolean, now: 'DIP BUY' | 'WATCH' | 'PASS' };
/** A move in %, between the closes of two days; `jump` is the ratio of a day in it that can be a share split. */
export type PriceChange = { percent: number, from: string, to: string, jump?: number };
export type TargetChange = { percent: number, jump?: number };
/** One stock with all that changed: at least one of the three. */
export type StockChange = { symbol: string, mark?: MarkChange, price?: PriceChange, target?: TargetChange };

export type WhatChanged = {
  /** The logged day compared with, YYYY-MM-DD. */
  since: string
  /** The newest session most stocks have a price of; none when no stock has a chart. */
  session?: string
  /** Whether that session is over, is today's and still open, or was today's. */
  prices: 'last close' | 'so far' | 'today\'s close'
  stocks: StockChange[]
  /** Marked DIP BUY that day, and the mark could not be worked out now. A to Z. */
  unchecked: string[]
};

export type ChangesInput = {
  log: SnapshotLog
  /** The loaded stocks by symbol, and every symbol on a shown list, loaded or not. */
  stocks: ReadonlyMap<string, Stock>
  symbols: readonly string[]
  /** Today as the log writes it, and the moment itself. */
  today: string
  now: Date
};

type Bar = { day: string, close: number };

const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** The day (YYYY-MM-DD) and the time (HH:MM) in New York, where the sessions are. */
function newYork(now: Date): { day: string, time: string } {
  const part = Object.fromEntries(NEW_YORK.formatToParts(now).map(it => [it.type, it.value]));
  return {day: `${part['year']}-${part['month']}-${part['day']}`, time: `${part['hour']}:${part['minute']}`};
}

/** The stock's closes that are prices, oldest first, without the bar of a session that has not opened yet. */
function barsOf(stock: Stock, at: { day: string, time: string }): Bar[] {
  const prices = stock.chart?.prices ?? [], stamps = stock.chart?.timeStamps ?? [];
  return prices.slice(0, stamps.length).map((close, i) => ({day: String(stamps[i]).slice(0, 10), close}))
    .filter(({day, close}) => Number.isFinite(close) && close > 0 && (day < at.day || (day === at.day && at.time >= '09:30')));
}

/** The last day most of the stocks have, the later of two that are as common. */
function sessionOf(bars: Iterable<Bar[]>): string | undefined {
  const counts = new Map<string, number>();
  for (const its of bars) {
    const day = its[its.length - 1]?.day;
    if (day) {
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
  }
  return [...counts].sort(([a, n], [b, m]) => m - n || b.localeCompare(a))[0]?.[0];
}

/** The change in %, worked out so that 100 to 107.5 is 7.5 and not 7.4999, which would be said as 7%. */
const percentFrom = (was: number, is: number) => (is - was) / was * 100;
const oneDecimal = (value: number) => Math.round(Math.abs(value) * 10) / 10;

/**
 * What changed on the page since the latest logged day before the newest session. The recorder writes a day's row
 * after that day's close, so before the next session opens the prices are that row's own, and the day before it is
 * the one to compare with.
 *
 * The stocks are read as they stand on the page, not from today's row of the log: that row can hold a mark from
 * earlier today or from another tab.
 *
 * @returns undefined when the log has no such day
 */
export function whatChanged({log, stocks, symbols, today, now}: ChangesInput): WhatChanged | undefined {
  const at = newYork(now);
  const bars = new Map([...stocks].map(([symbol, stock]) => [symbol, barsOf(stock, at)]));
  const session = sessionOf(bars.values());
  const since = Object.keys(log.days)
    .filter(day => day < today && day < (session ?? today) && Object.keys(log.days[day].s ?? {}).length > 0).sort().pop();
  if (!since) {
    return undefined;
  }
  const changes: StockChange[] = [], unchecked: string[] = [];
  new Set([...symbols, ...stocks.keys()]).forEach(symbol => {
    const before = log.days[since].s[symbol], stock = stocks.get(symbol);
    if (!before) {
      return;
    }
    const its = bars.get(symbol) ?? [];
    // Without a close of the newest session the row may be from an earlier load (its list failed to load again), so
    // nothing of it is compared. A halted stock is treated the same, on purpose.
    const old = !!session && its.length > 0 && its[its.length - 1].day < session;
    const is = stock && !old ? snapshotOf(stock, now) : undefined;
    if (before.v === 'D' && (!is || is.v === '-')) {
      unchecked.push(symbol);
    }
    if (!stock || !is) {
      return;
    }
    const change: StockChange = {symbol};
    const mark = markChange(before.v, is.v);
    const price = session ? priceChange(stock, its, since, session) : undefined;
    const target = targetChange(before, is.t, stock, closeAt(its, since)?.close);
    if (mark) {
      change.mark = mark;
    }
    if (price) {
      change.price = price;
    }
    if (target) {
      change.target = target;
    }
    if (mark || price || target) {
      changes.push(change);
    }
  });
  return {
    since, ...(session ? {session} : {}),
    prices: session && session < at.day ? 'last close' : at.time < '16:00' ? 'so far' : 'today\'s close',
    stocks: changes.sort((a, b) => kindOf(a) - kindOf(b) || sizeOf(b) - sizeOf(a) || a.symbol.localeCompare(b.symbol)),
    unchecked: unchecked.sort(),
  };
}

const MARKS = {D: 'DIP BUY', W: 'WATCH', P: 'PASS'} as const;

/** DIP BUY gained or lost; a mark that is missing on either day says nothing. */
function markChange(was: Snap['v'], is: Snap['v']): MarkChange | undefined {
  return was === '-' || is === '-' || (was === 'D') === (is === 'D') ? undefined : {gained: is === 'D', now: MARKS[is]};
}

/** The last bar on that day or before it. */
function closeAt(bars: Bar[], day: string): Bar | undefined {
  return bars.filter(it => it.day <= day).pop();
}

/** From the last close up to the logged day to the newest one: both from the chart, which is adjusted for splits. */
function priceChange(stock: Stock, bars: Bar[], since: string, session: string): PriceChange | undefined {
  const from = closeAt(bars, since), to = bars[bars.length - 1];
  if (!from || to.day !== session) {
    return undefined;
  }
  const after = bars.filter(it => it.day > since);
  const percent = percentFrom(from.close, to.close);
  const year = volatilityFor(stock);
  const daily = year === null ? UNKNOWN_DAILY_SWING : year / YEAR_TO_DAY;
  const limit = oneDecimal(Math.max(LEAST_MOVE_PERCENT, UNUSUAL_SWINGS * daily * Math.sqrt(after.length)));
  const moved = [from, ...after];
  const jump = priceJump({...stock.chart!, prices: moved.map(it => it.close), timeStamps: moved.map(it => it.day)})?.ratio;
  if (jump === undefined && oneDecimal(percent) < limit) {
    return undefined;
  }
  return {percent, from: from.day, to: to.day, ...(jump === undefined ? {} : {jump})};
}

function targetChange(before: Snap, now: number | undefined, stock: Stock, close: number | undefined): TargetChange | undefined {
  const was = before.t, analysts = stock.equity?.analysis?.estimate?.numberOfPriceTargets ?? 0;
  if (!was || !now || !(was > 0) || !(now > 0) || !(analysts >= LEAST_TARGETS)) {
    return undefined;
  }
  if (close !== undefined && !(before.p / close > SAME_SHARES.over && before.p / close < SAME_SHARES.under)) {
    return undefined;
  }
  const ratio = now / was, percent = percentFrom(was, now);
  return oneDecimal(percent) < LEAST_TARGET_PERCENT ? undefined : {percent, ...(isJump(ratio) ? {jump: ratio} : {})};
}

/** The place of a stock's first change: now DIP BUY, was DIP BUY, price, target. */
function kindOf(change: StockChange): number {
  return change.mark ? (change.mark.gained ? 0 : 1) : change.price ? 2 : 3;
}

/** How large the change is that a stock stands at; the marks have no size and go A to Z. */
function sizeOf({mark, price, target}: StockChange): number {
  return mark ? 0 : Math.abs(price ? shownPercent(price) : target?.percent ?? 0);
}

/** A jump is said as its own ratio, so that is what it is ordered by. */
function shownPercent({percent, jump}: PriceChange): number {
  return jump === undefined ? percent : (jump - 1) * 100;
}

/** "prices at the close on Dec 28"; empty when no stock has a chart, so nothing says of when they are. */
export function pricesWords({session, prices}: WhatChanged): string {
  return !session ? '' : prices === 'last close' ? `prices at the close on ${shortDate(session)}`
    : prices === 'so far' ? 'prices so far today' : 'prices at today\'s close';
}

/** "was DIP BUY, now WATCH, price −9%": all that changed, without the symbol. */
export function wordsOf({mark, price, target}: StockChange): string {
  const words: string[] = [];
  if (mark) {
    words.push(mark.gained ? 'now DIP BUY' : `was DIP BUY, now ${mark.now}`);
  }
  if (price) {
    words.push(price.jump === undefined ? `price ${signedWholePercent(price.percent)}`
      : `price ×${price.jump.toFixed(2)}, a share split or a real move`);
  }
  if (target) {
    words.push(target.jump === undefined ? `analyst target ${target.percent < 0 ? 'cut' : 'raised'} ${Math.round(Math.abs(target.percent))}%`
      : `analyst target ×${target.jump.toFixed(2)}, a share split or a real change`);
  }
  return words.join(', ');
}

/** What each change means, a sentence or two each: at the pointer and the keyboard. */
export function tipOf({mark, price, target}: StockChange): string {
  const says: string[] = [];
  if (mark) {
    says.push(mark.gained ? 'It has dropped far enough while the business keeps growing.'
      : 'It no longer fits the DIP BUY rule. That is not a signal to sell.');
  }
  if (price && price.jump === undefined) {
    says.push(`A bigger move than is usual for this stock, from the close on ${shortDate(price.from)} to ${shortDate(price.to)}, ` +
      'dividends not counted. The page does not know why.');
  }
  if (target) {
    says.push('The middle of the analysts\' price targets changed; one analyst can be enough. The marks do not use it.');
  }
  if (price?.jump !== undefined || target?.jump !== undefined) {
    says.push('A move of this size can be a share split, which changes the price and not what you own.');
  }
  return says.join(' ');
}
