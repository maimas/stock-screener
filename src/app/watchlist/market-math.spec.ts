import {closeOnOrBefore, closeOnOrBeforeIn, firstDayOf, volatilityFor} from "./market-math";
import type {ChartSeries} from "../api/microsoft-money.service";

// A holding bought more than a year ago had no market figure: the year of daily prices does not reach back to it.
describe('closeOnOrBeforeIn', () => {
  const series = (days: string[], prices: number[]) => ({prices, timeStamps: days.map(day => `${day}T05:00:00Z`)}) as unknown as ChartSeries;
  const year = series(['2025-12-01', '2025-12-02', '2026-11-20'], [600, 605, 730]);
  const weeks = series(['2021-12-03', '2024-06-07', '2024-06-14', '2026-11-27'], [450, 530, 540, 725]);
  const months = series(['1993-01-29', '2015-06-30', '2015-07-31'], [44, 205, 210]);

  it('takes the close from the finest history that reaches back to the day', () => {
    expect(firstDayOf(year)).toBe('2025-12-01');
    expect(closeOnOrBeforeIn([year, weeks, months], '2025-12-02')).withContext('inside the year: that day').toBe(605);
    expect(closeOnOrBeforeIn([year, weeks, months], '2024-06-12')).withContext('before it: the last weekly close').toBe(530);
    expect(closeOnOrBeforeIn([year, weeks, months], '2015-07-15')).withContext('before the weeks: the last monthly close').toBe(205);
    expect(closeOnOrBeforeIn([year, weeks, months], '1990-01-01')).withContext('before everything').toBeUndefined();
    expect(closeOnOrBeforeIn([year], '2024-06-12')).withContext('only the year loaded').toBeUndefined();
    expect(closeOnOrBeforeIn([undefined, weeks], '2024-06-12')).withContext('the year did not load').toBe(530);
  });
});
import {chartOf, flatCloses, makeStock, weeklyPattern} from "./testing/fixtures";

describe('closeOnOrBefore', () => {
  // Three daily bars: Nov 18 = 700, Nov 19 = 710, Nov 20 = 690.
  const series = chartOf([700, 710, 690], {endDay: '2026-11-20T05:00:00Z'});

  it('gives the close of that trading day', () => {
    expect(closeOnOrBefore(series, '2026-11-19')).toBe(710);
  });

  it('gives the last close before a day without trading (a weekend)', () => {
    expect(closeOnOrBefore(series, '2026-11-21')).toBe(690);
  });

  it('is unknown for a day before the history starts', () => {
    expect(closeOnOrBefore(series, '2026-11-17')).toBeUndefined();
  });

  it('is unknown without a price history', () => {
    expect(closeOnOrBefore(undefined, '2026-11-19')).toBeUndefined();
  });
});

describe('volatilityFor', () => {
  it('annualises the spread of weekly returns (weeks alternating +10% and back down: about 68.8% a year)', () => {
    // 49 weekly returns: 25 of +10% and 24 of -1/11. Population standard deviation 9.5435%, times sqrt(52) = 68.8%.
    const stock = makeStock({closes: weeklyPattern(250, [0.10, -1 / 11])});
    expect(volatilityFor(stock)).toBeCloseTo(68.8, 1);
  });

  it('is zero for a price that never moves', () => {
    expect(volatilityFor(makeStock({closes: flatCloses(250)}))).toBe(0);
  });

  it('is unknown with less than about 40 weeks of prices', () => {
    expect(volatilityFor(makeStock({closes: weeklyPattern(150, [0.10, -1 / 11])}))).toBeNull();
  });

  it('is unknown when the price history did not load', () => {
    expect(volatilityFor(makeStock())).toBeNull();
  });
});
