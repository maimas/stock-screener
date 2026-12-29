import {Stock} from "../api/microsoft-money.service";
import {overlapOf, overlapText} from "./overlap";
import {makeStock, weeklyPattern} from "./testing/fixtures";

// The owner, 2026-12-28, first of what the Watchlist lacked: "Overlap with his portfolio on each row, for example
// "moves with 5 stocks you hold"".
describe('overlapOf (how many of the stocks held a stock moved with)', () => {
  const UP_DOWN = [0.05, -0.04, 0.03, -0.05], OTHER = [0.05, 0.05, -0.04, -0.04];
  const stock = (symbol: string, pattern: number[]): Stock => makeStock({symbol, closes: weeklyPattern(250, pattern)});
  const chip = stock('CHIP', UP_DOWN), twin = stock('TWIN', UP_DOWN), third = stock('THRD', UP_DOWN), apart = stock('APRT', OTHER);

  it('counts the held stocks it moved with over the past year, and names them', () => {
    expect(overlapOf(chip, [twin, apart, third])).toEqual({count: 2, of: 3, names: ['THRD', 'TWIN'], unknown: 0});
  });

  it('does not count the stock itself: owning it already is said by its "held" tag', () => {
    expect(overlapOf(chip, [chip, twin])).toEqual({count: 1, of: 1, names: ['TWIN'], unknown: 0});
  });

  it('says how many could not be compared, and does not count them as moving apart', () => {
    const young = makeStock({symbol: 'YUNG', closes: weeklyPattern(20, UP_DOWN)});
    expect(overlapOf(chip, [twin, young])).toEqual({count: 1, of: 1, names: ['TWIN'], unknown: 1});
  });

  it('says nothing where nothing else is held, or nothing could be compared', () => {
    expect(overlapOf(chip, [])).toBeUndefined();
    expect(overlapOf(chip, [chip])).toBeUndefined();
    expect(overlapOf(makeStock({symbol: 'BARE'}), [twin])).toBeUndefined();
  });

  it('says it in words, the names after the count', () => {
    expect(overlapText({count: 2, of: 3, names: ['THRD', 'TWIN'], unknown: 0}))
      .toBe('Moved with 2 of the 3 others you hold over the past year: THRD, TWIN. Buying it adds more to the same bet. A fact about past prices, not a test.');
    expect(overlapText({count: 0, of: 1, names: [], unknown: 2}))
      .toBe('Moved with none of the others you hold over the past year. 2 more have too few prices to compare. A fact about past prices, not a test.');
  });

  it('keeps to 50 words with many names', () => {
    const names = Array.from({length: 20}, (_, i) => `S${i}`);
    const text = overlapText({count: 20, of: 25, names, unknown: 3});
    expect(text).toContain('S7 and 12 more');
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(50);
  });
});
