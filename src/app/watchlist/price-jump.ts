import {ChartSeries, Stock} from "../api/microsoft-money.service";

/**
 * A day in a stock's year of daily closes that moved the price by a share split's ratio, or far beyond any real day:
 * the guard of pre-registered #12 (tools/signal-backtest/quality_rules.py, written before it was run). A split that
 * the prices or the quote do not adjust for makes the swings, the past year and the drop from the high wrong: on the
 * development page one stock's year read 637% "volatile" and thousands of percent up, in the colours of the page's
 * strongest signals, because one day was 8.9 times the day before (a blind review, 2026-11-28).
 *
 * The test found that on the tested prices, which show no unadjusted splits (#11 CLEAN), the guard would have fired on
 * 2.8% of the DIP BUYs, all real moves of a third or a half; withholding the mark needed 1% or less. So, as written
 * before the run (FLAG ONLY), a stock with such a day keeps its mark, and its price-history figures lose their colour
 * and say that they include the jump.
 */

/** The ratios a share split moves a price by (SPLIT_RATIOS of the test). */
export const SPLIT_RATIOS: readonly number[] = [1 / 10, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 2, 2, 3, 4, 5, 10];
/** How near a split's ratio a day's move counts, in log terms (SPLIT_WINDOW). */
export const SPLIT_WINDOW = 0.02;
/** A close at this share of the day before's or less is beyond any real day the test allowed (JUMP_DOWN). */
export const JUMP_DOWN = 0.4;
/** A close at this many times the day before's or more (JUMP_UP). */
export const JUMP_UP = 2.5;

/** The day of the move (YYYY-MM-DD) and the close over the close before it. */
export type PriceJump = { day: string, ratio: number };

/**
 * The word a flagged figure carries in place of "volatile" or "calm": one short word ("price jump" ran 5px past its
 * cell at 1250), neutral about the cause (on the tested prices every day the guard fired on was a real move).
 */
export const JUMP_NOTE = 'jump';

const LOG_RATIOS = SPLIT_RATIOS.map(Math.log);

/** A move the guard counts: a split's ratio, or beyond 0.4 and 2.5 times. */
export function isJump(ratio: number): boolean {
  return ratio <= JUMP_DOWN || ratio >= JUMP_UP || LOG_RATIOS.some(k => Math.abs(Math.log(ratio) - k) <= SPLIT_WINDOW);
}

/**
 * The largest such move of the series, or nothing. Each close is set against the last close before it that has a
 * price: a day without one is left out, not read as zero.
 */
export function priceJump(series: ChartSeries | undefined): PriceJump | undefined {
  const prices = series?.prices ?? [];
  const days = series?.timeStamps ?? [];
  let before: number | undefined;
  let found: PriceJump | undefined;
  for (let i = 0; i < Math.min(prices.length, days.length); i++) {
    const close = prices[i];
    if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
      continue;
    }
    if (before !== undefined) {
      const ratio = close / before;
      if (isJump(ratio) && (!found || Math.abs(Math.log(ratio)) > Math.abs(Math.log(found.ratio)))) {
        found = {day: days[i].slice(0, 10), ratio};
      }
    }
    before = close;
  }
  return found;
}

const cache = new WeakMap<Stock, PriceJump | null>();

/** The stock's jump, worked out once a stock (every row of every list asks on every look). */
export function priceJumpFor(stock: Stock): PriceJump | undefined {
  if (!cache.has(stock)) {
    cache.set(stock, priceJump(stock.chart) ?? null);
  }
  return cache.get(stock) ?? undefined;
}

/**
 * The jump when it falls inside the last `days` days of the stock's year of prices: a change over a week does not
 * include a jump of two months ago. With no `days`, the whole year.
 */
export function jumpWithin(stock: Stock, days?: number): PriceJump | undefined {
  const jump = priceJumpFor(stock);
  if (!jump || days === undefined) {
    return jump;
  }
  const stamps = stock.chart?.timeStamps ?? [];
  const last = stamps[stamps.length - 1]?.slice(0, 10);
  if (!last) {
    return jump;
  }
  const apart = (Date.parse(`${last}T12:00:00Z`) - Date.parse(`${jump.day}T12:00:00Z`)) / 86_400_000;
  return apart < days ? jump : undefined;
}

/** The sentence a flagged figure shows under the pointer, and the details show in full. */
export function jumpNote(jump: PriceJump): string {
  const day = new Date(`${jump.day}T12:00:00`).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
  return `On ${day} the price was ×${jump.ratio.toFixed(2)} the day before's: a share split the data does not adjust for, ` +
    'or a real one-day move. The swings, the past year and the drop include it; check for a share split before reading them.';
}
