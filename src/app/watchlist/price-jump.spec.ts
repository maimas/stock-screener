import {chartOf, flatCloses, makeStock} from "./testing/fixtures";
import {JUMP_NOTE, jumpNote, priceJump, priceJumpFor} from "./price-jump";

// Pre-registered #12 (tools/signal-backtest/quality_rules.py, result FLAG ONLY): a day whose close is a share
// split's ratio of the day before's (within 2% in log terms), or 0.4 times it or less, or 2.5 times it or more, marks
// the stock's price history as resting on a price jump. The mark stays; the figures lose their colour and say so.
describe('priceJump', () => {
  const withDay = (closes: number[]) => chartOf(closes, {endDay: '2026-11-27'});

  it('finds the day a price moved by a share split\'s ratio, or far beyond any real day', () => {
    const halved = [...flatCloses(200, 100), ...flatCloses(51, 50)];
    expect(priceJump(withDay(halved))).toEqual({day: jasmine.any(String), ratio: 0.5});
    const reverse = [...flatCloses(240, 10), ...flatCloses(11, 88.55)];
    expect(priceJump(withDay(reverse))?.ratio).toBeCloseTo(8.855, 3);
    expect(priceJump(withDay([...flatCloses(100, 30), ...flatCloses(151, 20.1)]))?.ratio).toBeCloseTo(0.67, 2);   // 3 for 2
    expect(priceJump(withDay([...flatCloses(100, 100), ...flatCloses(151, 39)]))?.ratio).toBeCloseTo(0.39, 2);    // a fall of 61%
  });

  it('leaves alone a year of ordinary days, a big fall that is no split\'s ratio, and a missing price', () => {
    expect(priceJump(withDay(flatCloses(251, 100)))).toBeUndefined();
    expect(priceJump(withDay([...flatCloses(200, 100), ...flatCloses(51, 82.7)]))).toBeUndefined();   // −17.3% in a day
    expect(priceJump(withDay([...flatCloses(200, 100), ...flatCloses(51, 55)]))).toBeUndefined();     // −45%: not 1/2 within 2%
    const gap = withDay([...flatCloses(10, 100), ...flatCloses(10, 101)]);
    gap.prices[5] = null as unknown as number;
    expect(priceJump(gap)).toBeUndefined();
    expect(priceJump(undefined)).toBeUndefined();
  });

  it('keeps the largest when there are two, and its day', () => {
    const closes = [...flatCloses(100, 100), ...flatCloses(100, 50), ...flatCloses(51, 500)];
    const series = withDay(closes);
    expect(priceJump(series)).toEqual({day: series.timeStamps[200].slice(0, 10), ratio: 10});
  });

  it('is worked out once a stock', () => {
    const stock = makeStock({closes: [...flatCloses(200, 100), ...flatCloses(51, 50)]});
    expect(priceJumpFor(stock)).toBe(priceJumpFor(stock));
    expect(priceJumpFor(makeStock({closes: flatCloses(251, 100)}))).toBeUndefined();
  });

  it('says what the jump is and what rests on it, in a sentence of plain words', () => {
    expect(jumpNote({day: '2026-11-23', ratio: 8.855})).toBe(
      'On Nov 23 the price was ×8.86 the day before\'s: a share split the data does not adjust for, or a real one-day move. ' +
      'The swings, the past year and the drop include it; check for a share split before reading them.');
    expect(jumpNote({day: '2026-02-03', ratio: 0.5})).toContain('On Feb 3 the price was ×0.50 the day before\'s');
    expect(JUMP_NOTE).withContext('one short word: "price jump" ran 5px past its cell at 1250').toBe('jump');
  });
});
