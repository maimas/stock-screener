import {badQuarterOf, BAD_QUARTER_HELP} from "./bad-quarter";

// The owner, 2026-12-28: "Dollars at risk, for example what $1,000 could become in a bad quarter."
describe('badQuarterOf (what $1,000 could become in a bad quarter)', () => {
  it('works it out from how much the price swings: 1 quarter in 10 would end lower', () => {
    // 40% a year is 20% a quarter; the worst tenth of a normal curve begins 1.28 such swings down: exp(-0.2563) = 0.774.
    expect(badQuarterOf(40)).toBe(770);
    expect(badQuarterOf(80)).toBe(600);
  });

  it('is lower the more the price swings, and never more than was put in', () => {
    const all = [5, 20, 45, 90, 200].map(it => badQuarterOf(it)!);
    expect(all).toEqual([...all].sort((a, b) => b - a));
    expect(all.every(it => it > 0 && it < 1000)).toBeTrue();
  });

  it('says nothing without a year of prices', () => {
    expect([undefined, NaN, 0].map(it => badQuarterOf(it))).toEqual([undefined, undefined, undefined]);
  });

  it('is called an estimate, says what it rests on and that it can be worse, in at most 50 words', () => {
    expect(BAD_QUARTER_HELP).toMatch(/^Estimate, not tested/);
    expect(BAD_QUARTER_HELP).toMatch(/worse/);
    expect(BAD_QUARTER_HELP.split(/\s+/).length).toBeLessThanOrEqual(50);
  });
});
