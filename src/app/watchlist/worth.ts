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
    // Shares still waiting for a price count at the day's, so that they are no gain of that day.
    ...(portfolio.broker ? {} : {in: settled(portfolio, priceOf).putIn ?? 0}),
  };
}

/** The part of a trade that is needed here (position-panel's `Trade`). */
type Traded = { symbol: string, cashChange: number, sale?: Sale, bought?: { shares: number, price: number, day?: string } };
/** Money put in (above 0) or taken out, and shares that came in and have no price yet. */
type Moved = { dollars: number, waiting?: Record<string, number> };

/**
 * The money one trade put in or took out. Nothing when it was settled with the portfolio's own cash. A purchase paid
 * from elsewhere counts at its cost when it was made today, and otherwise at today's price: what the stock did before
 * it was entered here is no gain of the days recorded.
 *
 * @param cashMoved what the trade did to the recorded cash
 */
export function movedByTrade(trade: Traded, cashMoved: number, priceOf: PriceOf, today: string): Moved {
  const {bought, sale, symbol} = trade;
  const rest = cashMoved - (sale ? sale.shares * sale.price : 0);
  if (!bought) {
    return {dollars: cents(rest)};
  }
  const price = trade.cashChange !== 0 || bought.day === today ? bought.price : priceOf(symbol);
  return price === undefined ? {dollars: cents(rest), waiting: {[symbol]: bought.shares}} : {dollars: cents(rest + bought.shares * price)};
}

/**
 * The portfolio after a change that is no trade (the cash typed in, a holding corrected or removed, a file imported),
 * with its running total: the change of the cash, and of the shares at today's price. Shares that come in without a
 * price wait for one. Shares that go out without one take back what waited, and the rest counts at the last price
 * recorded, which is what the portfolio's worth was last kept at; one never recorded was never in a worth.
 */
export function correctedTo<T extends Portfolio>(before: Portfolio, after: T, priceOf: PriceOf, lastPriceOf: PriceOf = () => undefined): T {
  const from = settled(before, priceOf);
  const waiting = {...from.toPrice};
  let moved = (after.cash ?? 0) - (before.cash ?? 0);
  new Set([...Object.keys(before.positions), ...Object.keys(after.positions)]).forEach(symbol => {
    const shares = (after.positions[symbol]?.shares ?? 0) - (before.positions[symbol]?.shares ?? 0);
    const price = priceOf(symbol);
    if (shares === 0) {
      return;
    }
    if (price !== undefined) {
      moved += shares * price;
    } else if (shares > 0) {
      waiting[symbol] = (waiting[symbol] ?? 0) + shares;
    } else {
      const back = Math.min(waiting[symbol] ?? 0, -shares);
      waiting[symbol] = (waiting[symbol] ?? 0) - back;
      moved += (shares + back) * (lastPriceOf(symbol) ?? 0);
    }
  });
  return withPutIn(withWaiting({...after, putIn: from.putIn}, waiting), moved);
}

/** The portfolio with that much more put in (less than 0: taken out). A total of nothing is not kept. */
export function withPutIn<T extends Portfolio>(portfolio: T, moved: number): T {
  const {putIn, ...rest} = portfolio;
  const total = cents((putIn ?? 0) + moved);
  return (total === 0 ? rest : {...rest, putIn: total}) as T;
}

/** The portfolio after a trade's money, the shares without a price put with those that wait. */
export function withMoved<T extends Portfolio>(portfolio: T, moved: Moved): T {
  const waiting = {...portfolio.toPrice};
  Object.entries(moved.waiting ?? {}).forEach(([symbol, shares]) => waiting[symbol] = (waiting[symbol] ?? 0) + shares);
  return withPutIn(withWaiting(portfolio, waiting), moved.dollars);
}

/** The shares that waited for a price, counted at the one there is now. The same portfolio when none of them has one. */
export function settled<T extends Portfolio>(portfolio: T, priceOf: PriceOf): T {
  const waiting = {...portfolio.toPrice};
  let moved = 0, any = false;
  Object.entries(waiting).forEach(([symbol, shares]) => {
    const price = priceOf(symbol);
    if (price !== undefined) {
      moved += shares * price;
      any = true;
      delete waiting[symbol];
    }
  });
  return any ? withPutIn(withWaiting(portfolio, waiting), moved) : portfolio;
}

function withWaiting<T extends Portfolio>(portfolio: T, waiting: Record<string, number>): T {
  const {toPrice, ...rest} = portfolio;
  const left = Object.entries(waiting).filter(([, shares]) => shares > 0);
  return (left.length ? {...rest, toPrice: Object.fromEntries(left)} : rest) as T;
}
