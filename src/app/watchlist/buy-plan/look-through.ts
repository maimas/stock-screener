/**
 * What a portfolio really owns: each fund it holds is opened up into its largest holdings, so that a stock held
 * through funds counts beside the shares held directly. MSN's quote of a fund (`QuoteSummary`, already fetched by
 * `getQuotes`) carries `fund.holdings`: the top 10 with their weight in % (`percentage`). The rest of the fund is
 * not seen and is left out of every stock's total; `funds[].seenPercent` says how much each fund showed.
 * No Angular: the recorder runs it too.
 */

/** The part of MSN's fund quote this file reads. */
export type FundData = {
  holdings?: { entity?: { symbol?: string, displayName?: string }, percentage?: number }[]
  topEquitySectorHoldings?: Record<string, number>
};

export type FundHolding = { symbol: string, percentage: number };

export type Exposure = {
  symbol: string
  /** Dollars held directly. */
  direct: number
  /** Dollars held through each fund, largest first. */
  viaFunds: { fund: string, dollars: number }[]
  /** Dollars in all. */
  total: number
  /** `total` as a share of the portfolio's value (0 to 1). */
  share: number
};

export type LookThrough = {
  /** Every stock seen, directly or through a fund, largest first; a fund without known holdings counts as itself. */
  exposures: Exposure[]
  /** The funds opened up and how much of each was seen (the top 10 of a broad fund are a small part of it). */
  funds: { symbol: string, value: number, seenPercent: number }[]
};

/** The holdings MSN gives with a fund's quote; nothing for a stock or a fund without them. */
export function fundHoldingsOf(stock: { fund?: FundData } | undefined): FundHolding[] {
  const holdings = stock?.fund?.holdings ?? [];
  const out: FundHolding[] = [];
  for (const h of holdings) {
    const symbol = h?.entity?.symbol;
    const percentage = h?.percentage;
    if (symbol && typeof percentage === 'number' && Number.isFinite(percentage) && percentage > 0) {
      out.push({symbol: symbol.toUpperCase(), percentage});
    }
  }
  return out;
}

/**
 * @param held what is held, in dollars at today's prices, funds and stocks alike
 * @param funds each fund's holdings by its symbol (`fundHoldingsOf`); a held symbol not in it counts as itself
 * @param portfolioValue what `share` is a share of (stocks, funds and cash)
 */
export function lookThrough(held: { symbol: string, value: number }[], funds: Record<string, FundHolding[]>, portfolioValue: number): LookThrough {
  const bySymbol = new Map<string, Exposure>();
  const entry = (symbol: string): Exposure => {
    let e = bySymbol.get(symbol);
    if (!e) {
      e = {symbol, direct: 0, viaFunds: [], total: 0, share: 0};
      bySymbol.set(symbol, e);
    }
    return e;
  };
  const opened: LookThrough['funds'] = [];
  for (const {symbol, value} of held) {
    const holdings = funds[symbol];
    if (holdings?.length) {
      let seen = 0;
      for (const h of holdings) {
        entry(h.symbol).viaFunds.push({fund: symbol, dollars: value * h.percentage / 100});
        seen += h.percentage;
      }
      opened.push({symbol, value, seenPercent: Math.round(seen * 10) / 10});
    } else {
      entry(symbol).direct += value;
    }
  }
  const exposures = [...bySymbol.values()].map(e => {
    const viaFunds = [...e.viaFunds].sort((a, b) => b.dollars - a.dollars);
    const total = e.direct + viaFunds.reduce((sum, v) => sum + v.dollars, 0);
    return {...e, viaFunds, total, share: portfolioValue > 0 ? total / portfolioValue : 0};
  });
  exposures.sort((a, b) => b.total - a.total || a.symbol.localeCompare(b.symbol));
  return {exposures, funds: opened};
}

/**
 * The exposures once a purchase is made from cash: what it buys is held directly, and the portfolio is worth the same
 * (cash became shares). Largest first.
 */
export function afterPurchase(seen: LookThrough, amounts: Record<string, number>, portfolioValue: number): Exposure[] {
  const bySymbol = new Map(seen.exposures.map(e => [e.symbol, {...e, viaFunds: [...e.viaFunds]}]));
  for (const [symbol, dollars] of Object.entries(amounts)) {
    if (!(dollars > 0)) {
      continue;
    }
    const e = bySymbol.get(symbol) ?? {symbol, direct: 0, viaFunds: [], total: 0, share: 0};
    bySymbol.set(symbol, {...e, direct: e.direct + dollars, total: e.total + dollars});
  }
  return [...bySymbol.values()]
    .map(e => ({...e, share: portfolioValue > 0 ? e.total / portfolioValue : 0}))
    .sort((a, b) => b.total - a.total || a.symbol.localeCompare(b.symbol));
}
