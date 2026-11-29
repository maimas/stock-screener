import {FIGURES_2026_11_21} from "./testing/figures";
import {testedStrip} from "./tested-strip";

describe('testedStrip (what the mark was worth in the tests, as figures)', () => {
  const strip = testedStrip(FIGURES_2026_11_21);

  // The owner chose the newest test for the one strip both views show: the stocks no earlier test had used.
  it('says of what the figures are, in one quiet line: the newest test', () => {
    expect(strip.title).toBe('In tests on 202 new stocks, over 6 months');
  });

  // The typical stock gained less than the average: it stands beside the average, so the average is not read alone.
  it('gives the average and the typical stock with the mark, then the market', () => {
    expect(strip.figures.slice(0, 3).map(({label, value}) => ({label, value}))).toEqual([
      {label: 'DIP BUY, on average', value: '+9.3%'},
      {label: 'DIP BUY, the typical one', value: '+3.6%'},
      {label: 'The market', value: '+10.2%'},
    ]);
  });

  // A review (2026-11-27): the strip never said that DIP BUY did worse than the market in the newest test, and the
  // reader had to compare three small figures beside 18 green badges. The owner chose, of three ways, a figure of the
  // same test with its name: "Beat the market: 4 in 10 DIP BUYs".
  it('says how many DIP BUYs beat the market, after how far they were from it', () => {
    expect(strip.figures[4]).toEqual(jasmine.objectContaining({label: 'Beat the market', value: '4 in 10 DIP BUYs'}));
  });

  // Two reviews (2026-11-27): to see that the average DIP BUY did worse than the market, the reader had to subtract
  // "+10.2%" from "+9.3%". The owner said yes (2026-11-28) to one figure with its name, right after the market.
  it('says how far the average DIP BUY was from the market, in points, after the market', () => {
    expect(strip.figures[3]).toEqual(jasmine.objectContaining({label: 'Against the market', value: '−0.9 points'}));
  });

  // A review (2026-11-28): the two figures that say "no better than the market" were set in the plain black of the
  // gains beside a column of green marks. They take the colour of their sign, as the tables' changes do.
  it('gives the two comparisons with the market the colour of their sign, and the gains none', () => {
    expect(strip.figures.map(it => it.tone)).toEqual([undefined, undefined, undefined, 'loss', 'loss', undefined]);
    const seventh = FIGURES_2026_11_21.seventh;
    const ahead = testedStrip({...FIGURES_2026_11_21, seventh: {...seventh, profit: {...seventh.profit, mean: 11.26},
      market: {...seventh.market, sp500: 10.24, beatPercent: 62}}});
    expect(ahead.figures.slice(3, 5).map(it => it.tone)).toEqual(['gain', 'gain']);
    const even = testedStrip({...FIGURES_2026_11_21, seventh: {...seventh, profit: {...seventh.profit, mean: 10.2},
      market: {...seventh.market, beatPercent: 48}}});
    expect(even.figures.slice(3, 5).map(it => it.tone)).withContext('0.0 points, and 5 in 10 as shown').toEqual([undefined, undefined]);
  });

  it('works that out from the figures as shown, with a plus when the average did better', () => {
    const seventh = FIGURES_2026_11_21.seventh;
    const ahead = testedStrip({...FIGURES_2026_11_21, seventh: {...seventh, profit: {...seventh.profit, mean: 11.26},
      market: {...seventh.market, sp500: 10.24}}});
    expect(ahead.figures.slice(2, 4).map(it => it.value)).toEqual(['+10.2%', '+1.1 points']);
    const level = testedStrip({...FIGURES_2026_11_21, seventh: {...seventh, profit: {...seventh.profit, mean: 10.2}}});
    expect(level.figures[3].value).toBe('0.0 points');
  });

  // Found by a review: gains stood in sight and what limits them was a click away.
  // What "typical" is was said twice in sight, in the line under the figures and under the pointer at the figure
  // (a review of the page's words, 2026-11-28): it is said at the figure only.
  it('gives the risk as the last of the figures, says at the typical one what it is, and which years the tests cover', () => {
    expect(strip.figures.length).toBe(6);
    expect(strip.figures[5]).toEqual(jasmine.objectContaining({label: '1 in 10 DIP BUYs lost', value: '31% or more', risk: true}));
    expect(strip.figures[1].tip).toBe('The middle stock: half did better, half worse. A few big winners pull the average above it.');
    // Every tested list holds companies that exist today: with 29 failed ones added, an audit (2026-11-27) found DIP
    // BUY about level with the market. Said in sight as a limit, with no figure of its own.
    expect(strip.limits).toBe('Tests cover 2023–2026 only and leave out companies that failed.');
  });

  it('leads into the account of all the tested lists, which stays behind "How to read this"', () => {
    // Review 24: the pooled figures led their paragraph beside the strip's. A label says what they are and what differs.
    expect(strip.bridge).toBe('Other tests: all the lists together, the older ones as well as the newest (above: 202 stocks no earlier test had used).');
  });

  // A review (2026-11-28): no figure of the strip said on hover what it is.
  it('says of each figure what it is, in a short hover', () => {
    expect(strip.figures.every(it => !!it.tip && it.tip.length < 160)).withContext(JSON.stringify(strip.figures)).toBeTrue();
    expect(strip.figures[3].tip).toContain('percentage points');
    expect(strip.figures[0].tip).toContain('202 stocks');
  });

  it('writes a loss with the true minus sign and nothing with no sign', () => {
    const seventh = FIGURES_2026_11_21.seventh;
    const lost = testedStrip({...FIGURES_2026_11_21, seventh: {...seventh, profit: {...seventh.profit, mean: -2.34, typical: 0}}});
    expect(lost.figures.slice(0, 2).map(it => it.value)).toEqual(['−2.3%', '0.0%']);
  });
});
