import {EVIDENCE, Figures, inTen} from "./evidence";

/** One figure of the strip with its name; `risk` is set on the one that is a risk, not a gain. */
export type TestedFigure = { label: string, value: string, risk?: boolean, tip?: string, tone?: 'gain' | 'loss' };

/**
 * What stocks with the mark did in the tests, as figures: a line that says of what, the figures, their limits, and
 * the sentence that leads from them into the account of all the tested lists.
 */
export type TestedStrip = { title: string, figures: TestedFigure[], limits: string, bridge: string };

/**
 * The tested result of the mark as figures a reader can compare at a glance, in one place for every view that
 * shows them (the owner: one strip on both views): what a stock marked DIP BUY gained over 6 months on average and
 * typically (the typical one gained less than the average, and stands beside it so that the average is not read
 * alone), what the market gained, and how much the worst tenth lost. The risk is one of the figures: shown without
 * it, the gains were the upside in sight and the downside a click away.
 *
 * The figures are those of the newest test (the owner's choice between it and all lists pooled): the stocks that no
 * earlier test had used, on the question written down before the test, "does following the plan make a profit". It
 * is the more sober of the two results. The account of all the tested lists together (`CARD_NOTE` in evidence.ts)
 * stays behind "How to read this"; `bridge` leads into it there.
 */
export function testedStrip(f: Figures = EVIDENCE): TestedStrip {
  const newest = f.seventh;
  return {
    title: `In tests on ${newest.stocks} new stocks, over 6 months`,
    figures: [
      // Each with a short hover of what it is: a review (2026-11-28) found none, and "points" said nowhere what it is.
      {label: 'DIP BUY, on average', value: gained(newest.profit.mean),
        tip: `What a stock marked DIP BUY gained on average in the 6 months after it was marked, in the newest test: ${newest.stocks} ` +
          'stocks that no earlier test had used.'},
      {label: 'DIP BUY, the typical one', value: gained(newest.profit.typical),
        tip: 'The middle stock: half did better, half worse. A few big winners pull the average above it.'},
      {label: 'The market', value: gained(newest.market.sp500), tip: 'The S&P 500, an index of 500 large US companies, over the same 6 months.'},
      // How far the average DIP BUY was from the market, as one figure with its name: two reviews (2026-11-27) found
      // that the reader had to subtract the two figures above to see that DIP BUY did worse than the market in this
      // test. The owner said yes to it (2026-11-28). Worked out from the two figures as shown, so the sum is the reader's.
      // The two comparisons with the market take the colour of their sign, as a change in the tables does; the gains
      // above stay black. A review (2026-11-28): set in the black of the gains beside a column of green marks, the
      // figures that said "no better than the market" carried no weight.
      {label: 'Against the market', value: points(newest.profit.mean, newest.market.sp500),
        tone: toneOf(gapTenths(newest.profit.mean, newest.market.sp500)),
        tip: 'The average DIP BUY\'s gain minus the market\'s, in percentage points. Below 0, the market did better.'},
      // How many beat the market, said as a figure: the strip never said that DIP BUY did worse than the market in
      // this test, and the reader had to compare three small figures beside a column of green badges (a review,
      // 2026-11-27). The owner chose this of three ways: a figure of the same test, with its name.
      {label: 'Beat the market', value: `${inTen(newest.market.beatPercent)} DIP BUYs`,
        // Below 5 in 10 (as the figure is shown) is fewer than half: a loss against the market.
        tone: toneOf(Math.round(newest.market.beatPercent / 10) - 5),
        tip: 'How many in 10 stocks marked DIP BUY gained more than the market over the same 6 months.'},
      {label: '1 in 10 DIP BUYs lost', value: `${newest.profit.worstTenth}% or more`, risk: true,
        tip: 'The worst tenth: 1 in 10 stocks marked DIP BUY lost this much or more in the 6 months.'},
    ],
    // The years are the span of all the tested lists, the newest among them: the newest list records none of its own.
    // And that every tested list holds companies that exist today: with 29 failed ones added, an audit (2026-11-27,
    // tools/signal-backtest/README.md) found DIP BUY about level with the market. A limit, with no figure of its own.
    // "and no failed companies" read as "no company failed" (the owner, 2026-11-29: too hard to understand).
    limits: `Tests cover ${f.firstBuy.slice(0, 4)}–${f.lastBuy.slice(0, 4)} only and leave out companies that failed.`,
    bridge: `Other tests: all the lists together, the older ones as well as the newest (above: ${newest.stocks} stocks no earlier test had used).`,
  };
}

/** How far a gain was from the market's, in percentage points, from the two figures as the strip shows them. */
function points(gain: number, market: number): string {
  const gap = gapTenths(gain, market);
  return `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) / 10).toFixed(1)} points`;
}

/** The same gap in tenths of a point, from the two figures as shown. */
function gapTenths(gain: number, market: number): number {
  const tenths = (percent: number) => Math.round(Number(percent.toFixed(1)) * 10);
  return tenths(gain) - tenths(market);
}

/** The colour of a figure by its sign: none at 0. */
function toneOf(sign: number): 'gain' | 'loss' | undefined {
  return sign > 0 ? 'gain' : sign < 0 ? 'loss' : undefined;
}

/** A gain in the tests as the sentences about them write it: a sign, one decimal, the true minus. */
function gained(percent: number): string {
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent).toFixed(1)}%`;
}
