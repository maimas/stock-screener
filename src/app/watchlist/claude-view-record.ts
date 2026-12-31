import {VIEW_WORDS, ViewWord} from "./claude-view";
import {isJump} from "./price-jump";
import {SnapshotLog} from "./snapshot-log";

/**
 * How Claude's past views turned out: for every view, how the stock did in the four weeks after it, beside the
 * S&P 500 over the same days.
 *
 * A view is Claude's opinion and no test stands behind it. This is what the page can show for or against it, and it
 * is a look, not a test: the stocks are the reader's own lists, the weeks are few, and nothing on the page acts on
 * it. Both prices come from the page's daily log, the stock's and the market's alike, so the two are read the same
 * way. Every view is judged once, over the same length of time: nothing logged after its four weeks is read, so a
 * result never changes with a later price. The log keeps 800 days: a view older than that has no price any more, and
 * goes from judged to not judgeable. (Until roadmap 7 the end was the latest day of the log, and a view of
 * ten weeks ago stood beside one of four.)
 */

/** The live record of the marks is first read after this many days (the Watchlist and a stock's details). */
export const CHECK_AFTER_DAYS = 28;
/** A view is judged from its day, or the first of this many days after it on which the log has both prices ... */
const START_WITHIN = 3;
/** ... to the last such day among these after it. */
const END_FROM = 25, END_TO = 28;
/** The same word on the same stock counts again this many days after the last one that counted; so does a period. */
const PERIOD_DAYS = 28;
/** A word has a result from this many judged views, from this many periods: views of one day share one market. */
export const ENOUGH_VIEWS = 10, ENOUGH_PERIODS = 3;

export type WordRecord = {
  /** The views judged. */
  calls: number,
  /** How many of them went up: what the page says (the owner, 2026-11-29, found "typical" made no sense). */
  up: number,
  /** How many of them did better than the S&P 500 over the same two days. */
  ahead: number,
  /**
   * The middle one of the stocks' changes, and of the S&P 500's over the same days, in percent. The one less the
   * other is no gap (they may be of different views): `ahead` compares, view by view.
   */
  typical?: number, sp500?: number,
  /** Four-week periods the judged views come from. */
  periods: number,
  /** Enough views, from enough periods, to show a result. */
  enough: boolean,
  /** Views that could not be judged: no price near the start or the end, or a jump of the price between them. */
  noPrice: number, jump: number,
};

export type ViewRecord = {
  byWord: Record<ViewWord, WordRecord>,
  /** The views old enough to be judged, whatever became of them. */
  old: number,
  /** Of those, the ones not counted: the same word on the same stock within four weeks of one that was. */
  repeats: number,
  /** While no view is old enough: the day the first one will be. */
  firstCheck?: string,
};

const dayNumber = (day: string): number => Date.parse(`${day}T12:00:00Z`) / 86_400_000;
const daysBetween = (from: string, to: string): number => Math.round(dayNumber(to) - dayNumber(from));
export const dayAfter = (day: string, days: number): string => new Date((dayNumber(day) + days) * 86_400_000).toISOString().slice(0, 10);

function middle(values: number[]): number | undefined {
  if (!values.length) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b), half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** The days that count when each has to be four weeks or more after the last one that did. `days` in order. */
function spaced(days: string[]): string[] {
  const counted: string[] = [];
  days.forEach(day => {
    if (!counted.length || daysBetween(counted[counted.length - 1], day) >= PERIOD_DAYS) {
      counted.push(day);
    }
  });
  return counted;
}

type Judged = { day: string, change: number, market: number };

/** What became of the stock in the four weeks after `day`, or why that cannot be said. */
function judge(symbol: string, day: string, log: SnapshotLog, logged: string[]): Judged | 'noPrice' | 'jump' {
  const last = dayAfter(day, END_TO);
  const prices = logged.filter(it => it >= day && it <= last)
    .map(it => ({day: it, stock: log.days[it].s[symbol]?.p, spy: log.days[it].spy ?? 0}))
    .filter(it => it.stock > 0 && it.spy > 0);
  const start = prices[0], end = prices[prices.length - 1];
  if (!start || start.day > dayAfter(day, START_WITHIN) || end.day < dayAfter(day, END_FROM)) {
    return 'noPrice';
  }
  if (prices.some((it, i) => i > 0 && (isJump(it.stock / prices[i - 1].stock) || isJump(it.spy / prices[i - 1].spy)))) {
    return 'jump';
  }
  return {day, change: (end.stock / start.stock - 1) * 100, market: (end.spy / start.spy - 1) * 100};
}

/**
 * @param history every view kept, by stock and by day (`history` of what the server said)
 * @param log     the page's daily log
 * @param today   YYYY-MM-DD
 */
export function viewRecord(history: Record<string, Record<string, { view: ViewWord }>>, log: SnapshotLog, today: string): ViewRecord {
  const logged = Object.keys(log.days).sort();
  // Judged from the day after its four weeks, when the last of their days is over.
  const isOld = (day: string) => daysBetween(day, today) > END_TO;
  const days = Object.values(history).flatMap(views => Object.keys(views)).sort();
  let repeats = 0;

  const recordOf = (word: ViewWord): WordRecord => {
    const judged: Judged[] = [], left = {noPrice: 0, jump: 0};
    Object.entries(history).forEach(([symbol, views]) => {
      // Which views count is settled before a price is looked at: one that cannot be judged still stands for its repeats.
      const said = Object.keys(views).filter(day => views[day].view === word).sort(), counted = spaced(said);
      repeats += said.filter(day => isOld(day) && !counted.includes(day)).length;
      counted.filter(isOld).forEach(day => {
        const it = judge(symbol, day, log, logged);
        if (typeof it === 'string') {
          left[it]++;
        } else {
          judged.push(it);
        }
      });
    });
    const calls = judged.length, periods = spaced(judged.map(it => it.day).sort()).length;
    return {
      calls, periods, enough: calls >= ENOUGH_VIEWS && periods >= ENOUGH_PERIODS, ...left,
      up: judged.filter(it => it.change > 0).length,
      // As much as the market is not better than it, whatever the last digit of the division says.
      ahead: judged.filter(it => it.change - it.market > 1e-9).length,
      ...(calls ? {typical: middle(judged.map(it => it.change)), sp500: middle(judged.map(it => it.market))} : {}),
    };
  };

  const byWord = Object.fromEntries(VIEW_WORDS.map(word => [word, recordOf(word)])) as Record<ViewWord, WordRecord>;
  const old = days.filter(isOld).length;
  return {byWord, old, repeats, ...(days.length && !old ? {firstCheck: dayAfter(days[0], END_TO + 1)} : {})};
}
