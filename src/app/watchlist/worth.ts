/**
 * What a portfolio is worth on a day, and the money put into it or taken out. The app's daily recording keeps both,
 * a line a day, under the store key `worth` (tools/recorder/worth.js): in the database only, not in the browser and not
 * in an exported file. A return can be worked out later only from both: money added is no gain, money taken out no loss.
 *
 * The money put in is a running total kept with the portfolio (`putIn`), so an Undo takes it back with the change it
 * undoes and a day on which nothing was recorded loses nothing: the difference between two days is what moved between
 * them. It starts at nothing on the day this came into the app.
 */
import type {Portfolio} from "./positions";
import type {Sale} from "./sales";

/** `w` worth in dollars; `c` its cash, left out when none is recorded; `in` the running total of money put in, less what was taken out. */
export type WorthDay = { w: number, c?: number, in?: number };
type PriceOf = (symbol: string) => number | undefined;

const cents = (value: number) => Math.round(value * 100) / 100;

/** The day's line of one portfolio. 'no-price' when a stock it holds has none; undefined for one with nothing in it yet. */
export function worthOn(portfolio: Portfolio, priceOf: PriceOf): WorthDay | 'no-price' | undefined {
  const held = Object.values(portfolio.positions);
  if (!held.length && portfolio.cash === undefined && portfolio.putIn === undefined) {
    return undefined;
  }
  let worth = (portfolio.cash ?? 0) + (portfolio.broker?.setAside ?? 0);
  for (const position of held) {
    const price = priceOf(position.symbol);
    if (typeof price !== 'number' || !(price > 0)) {
      return 'no-price';
    }
    worth += position.shares * price;
  }
  return {
    w: cents(worth), ...(portfolio.cash === undefined ? {} : {c: cents(portfolio.cash)}),
    // What was put into the practice account is Alpaca's to know: no total, rather than one that says nothing was.
    ...(portfolio.broker ? {} : {in: portfolio.putIn ?? 0}),
  };
}

/** The part of a trade that is needed here (position-panel's `Trade`). */
type Traded = { symbol: string, cashChange: number, sale?: Sale, bought?: { shares: number, price: number, day?: string } };

/**
 * The money one trade put in (above 0) or took out. Nothing when it was settled with the portfolio's own cash. A
 * purchase paid from elsewhere counts at its cost when it was made today, and otherwise at today's price: what the stock
 * did before it was entered here is no gain of the days recorded.
 *
 * @param cashMoved what the trade did to the recorded cash
 */
export function movedByTrade(trade: Traded, cashMoved: number, priceOf: PriceOf, today: string): number {
  const bought = trade.bought;
  const shares = !bought ? 0 : trade.cashChange !== 0 || bought.day === today ? bought.shares * bought.price
    : bought.shares * (priceOf(trade.symbol) ?? bought.price);
  return cents(cashMoved + shares - (trade.sale ? trade.sale.shares * trade.sale.price : 0));
}

/**
 * The portfolio after a change that is no trade (the cash typed in, a holding corrected or removed, a file imported),
 * with its running total: the change of the cash, and of the shares at today's price (what was paid, without one).
 */
export function correctedTo<T extends Portfolio>(before: Portfolio, after: T, priceOf: PriceOf): T {
  let moved = (after.cash ?? 0) - (before.cash ?? 0);
  new Set([...Object.keys(before.positions), ...Object.keys(after.positions)]).forEach(symbol => {
    const was = before.positions[symbol], is = after.positions[symbol];
    const shares = (is?.shares ?? 0) - (was?.shares ?? 0);
    moved += shares === 0 ? 0 : shares * (priceOf(symbol) ?? (is ?? was).price);
  });
  return withPutIn({...after, putIn: before.putIn}, moved);
}

/** The portfolio with that much more put in (less than 0: taken out). A total of nothing is not kept. */
export function withPutIn<T extends Portfolio>(portfolio: T, moved: number): T {
  const {putIn, ...rest} = portfolio;
  const total = cents((putIn ?? 0) + moved);
  return (total === 0 ? rest : {...rest, putIn: total}) as T;
}
