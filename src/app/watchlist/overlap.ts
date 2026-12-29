import {Stock} from "../api/microsoft-money.service";
import {LINKED_CORRELATION, pairCorrelation} from "./concentration";

/**
 * How much of a stock the reader has already, by another name: how many of the stocks and funds held in any of the
 * portfolios moved with it over the past year. The owner, 2026-12-28, first of what the Watchlist lacked: "Overlap
 * with his portfolio on each row, for example "moves with 5 stocks you hold"". Until then only "This week's buy" on
 * the Portfolio view said it, and only of the stocks it picked.
 *
 * "Moved with" is the measure of the page's groups: daily returns with a correlation of 0.5 or more. A fact about
 * past prices; it changes no mark and no order, and it is never sent to the Watchlist's AI, which is not told what
 * anybody owns.
 */
export type Overlap = {
  /** How many of those compared it moved with, and how many were compared. */
  count: number, of: number,
  /** The ones it moved with, the closest first. */
  names: string[],
  /** Held as well, with too few prices to compare. */
  unknown: number,
};

export const OVERLAP_COLUMN = 'Moves with yours';
export const OVERLAP_HELP = 'How many of the other stocks and funds you hold, in all your portfolios, moved with this one ' +
  'over the past year. Many: buying it adds to a bet you already have. A fact about past prices, not a test. Point at a figure for their names.';

/** Names said before "and N more". */
const MOST_NAMES = 8;

/** Undefined where nothing else is held, or nothing could be compared. */
export function overlapOf(stock: Stock, held: Stock[]): Overlap | undefined {
  const symbol = stock.quote?.symbol;
  const others = held.filter(it => it.quote?.symbol !== symbol)
    .map(it => ({symbol: it.quote?.symbol ?? '', level: pairCorrelation(stock, it)}));
  const known = others.filter((it): it is { symbol: string, level: number } => it.level !== undefined);
  if (known.length === 0) {
    return undefined;
  }
  const names = known.filter(it => it.level >= LINKED_CORRELATION)
    .sort((a, b) => b.level - a.level || a.symbol.localeCompare(b.symbol)).map(it => it.symbol);
  return {count: names.length, of: known.length, names, unknown: others.length - known.length};
}

/** The figure in words, with the names: at the pointer, and in a stock's details. */
export function overlapText(it: Overlap): string {
  const more = it.names.length - MOST_NAMES;
  const names = more > 0 ? `${it.names.slice(0, MOST_NAMES).join(', ')} and ${more} more` : it.names.join(', ');
  const others = it.of === 1 ? 'the one other' : `${it.count} of the ${it.of} others`;
  return [
    it.count === 0 ? 'Moved with none of the others you hold over the past year.'
      : `Moved with ${others} you hold over the past year: ${names}. Buying it adds more to the same bet.`,
    it.unknown ? `${it.unknown} more ${it.unknown === 1 ? 'has' : 'have'} too few prices to compare.` : '',
    'A fact about past prices, not a test.',
  ].filter(part => !!part).join(' ');
}
