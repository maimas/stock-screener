/**
 * Dividends in the comparison with the market: what a stock, and the market (the S&P 500 ETF, SPY), paid per share
 * between two days. A dividend counts as cash received on its ex-dividend day: whoever held the stock before that
 * day gets it. Nothing is reinvested, on either side.
 *
 * The days and amounts come from Yahoo's price history (`/yahoo`, see proxy.conf.json); MSN, where the page's prices
 * come from, gives only today's yield and the next payment. When a stock's payments did not load, its dividends are
 * estimated from its yield today, for the days held, and said to be estimated. Without any figure for the market's
 * dividends both sides are left without them: a comparison with dividends on one side only would lean one way.
 *
 * A fact about what happened, not a tested signal: the plan's tests counted prices only.
 */

/** One dividend: its ex-dividend day (YYYY-MM-DD) and the amount per share, in dollars. */
export type Payment = { day: string, amount: number };

/** The symbol the market's own payments are kept under. */
export const MARKET_SYMBOL = 'SPY';

/**
 * What the page knows of dividends: the payments of the past year that loaded, by symbol (the market's under
 * `MARKET_SYMBOL`), and the market's yield today for when its payments did not load. A symbol that loaded with no
 * payments has an empty list: it paid none.
 */
export type DividendBook = {
  paid: ReadonlyMap<string, readonly Payment[]>
  /** SPY's dividend yield today, in %. */
  marketYield?: number
};

/**
 * Dividends per share received between two days. `paid`: from the payments themselves; `estimated`: from the
 * yield today, as if paid evenly over the year.
 */
export type Received = { perShare: number, how: 'paid' | 'estimated' };

/**
 * The payments in a Yahoo chart answer (`/v8/finance/chart/...&events=div`), oldest first; an empty list when it
 * paid none; undefined when the answer is not one (an error, or a symbol Yahoo does not know).
 */
export function paymentsOf(response: unknown): Payment[] | undefined {
  const result = (response as any)?.chart?.result?.[0];
  if (!result || typeof result !== 'object') {
    return undefined;
  }
  const dividends = result.events?.dividends;
  if (!dividends || typeof dividends !== 'object') {
    return [];
  }
  return Object.values(dividends as Record<string, any>)
    .filter(it => Number.isFinite(it?.date) && Number.isFinite(it?.amount) && it.amount > 0)
    .map(it => ({day: new Date(it.date * 1000).toISOString().slice(0, 10), amount: it.amount}))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Yahoo writes a share class with a dash (BRK-B) where the page writes a dot (BRK.B). */
export function yahooSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\./g, '-');
}

/**
 * What a share bought on `from` received until `to` (both YYYY-MM-DD): every payment whose ex-dividend day is after
 * the purchase day and not after `to`. Without the payments, an estimate from the yield and the price today; without
 * a yield either, nothing is known.
 */
export function receivedBetween(from: string, to: string, payments: readonly Payment[] | undefined,
                                estimate: { yieldPercent?: number, price?: number } = {}): Received | undefined {
  if (payments) {
    const perShare = payments.filter(it => it.day > from && it.day <= to).reduce((total, it) => total + it.amount, 0);
    return {perShare, how: 'paid'};
  }
  const {yieldPercent, price} = estimate;
  if (yieldPercent === undefined || !Number.isFinite(yieldPercent) || yieldPercent < 0 || !(price! > 0)) {
    return undefined;
  }
  const days = Math.max(0, (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
  return {perShare: price! * yieldPercent / 100 * days / 365, how: 'estimated'};
}

/** What a stock paid per share between two days, from the book; undefined while the page has no book. */
export function stockReceived(book: DividendBook | undefined, symbol: string, from: string, to: string,
                              estimate: { yieldPercent?: number, price?: number }): Received | undefined {
  return book ? receivedBetween(from, to, book.paid.get(symbol), estimate) : undefined;
}

/** What the market (SPY) paid per share between two days; undefined when neither its payments nor its yield are known. */
export function marketReceived(book: DividendBook | undefined, from: string, to: string, indexNow?: number): Received | undefined {
  return book ? receivedBetween(from, to, book.paid.get(MARKET_SYMBOL), {yieldPercent: book.marketYield, price: indexNow}) : undefined;
}

/** How dividends are counted, for the tips beside a comparison that counts them. */
export const DIVIDENDS_COUNTED = 'Dividends count on both sides, as cash on the day each was paid.';
