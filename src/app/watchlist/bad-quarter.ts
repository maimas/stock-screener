/**
 * What $1,000 in a stock could become in a bad quarter: the risk in dollars, which the owner asked for (2026-12-28,
 * "Dollars at risk, for example what $1,000 could become in a bad quarter").
 *
 * An estimate from the stock's own swings, not a tested figure: three months of a price that swings as much as it did
 * over the past year and neither rises nor falls on the whole, at the point 1 quarter in 10 ends below. The tested bad
 * case beside it in the details is another thing: what stocks marked DIP lost over 6 months, by group. Real falls are
 * deeper than this curve now and then, and the text says so.
 */
export const BAD_QUARTER_COLUMN = '$1,000 in a bad quarter';
export const BAD_QUARTER_HELP = 'Estimate, not tested: what $1,000 in this stock could become in a bad quarter, one in ten, if its price ' +
  'keeps swinging as it did over the past year. A crash or bad news about the company can be worse.';

/** The amount the figure is for. */
const STAKE = 1000;
/** How many standard deviations down the worst tenth of a normal curve begins. */
const WORST_TENTH = 1.2816;
/** Quarters in a year: swings grow with the square root of the time. */
const QUARTERS = 4;

/** @param volatility the stock's swings a year, in %; the answer is in dollars, to the nearest ten */
export function badQuarterOf(volatility: number | null | undefined): number | undefined {
  if (typeof volatility !== 'number' || !Number.isFinite(volatility) || volatility <= 0) {
    return undefined;
  }
  return Math.round(STAKE * Math.exp(-WORST_TENTH * volatility / 100 / Math.sqrt(QUARTERS)) / 10) * 10;
}
