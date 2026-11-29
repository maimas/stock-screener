import {NoVerdict, SignalCellComponent} from "./signal-cell.component";
import {Signal} from "../../signal";

describe('SignalCellComponent: a stock without a mark', () => {
  const cell = (noVerdict: NoVerdict) => Object.assign(new SignalCellComponent(), {signal: null, noVerdict});

  // The page's legend calls DIP BUY, WATCH and PASS "marks"; the same thing must not be a "verdict" a few lines on.
  it('says why it has none in the page\'s own words: "mark", and "profit" and "results" rather than "earnings"', () => {
    expect(cell('fund').tooltip).toBe("Funds have no profit of their own, so the mark, which rests on a company's growth, does not apply.");
    expect(cell('too-new').tooltip).toBe(
      'Too young for the tested rule, which needs 8 reported quarters and a year of prices. No mark rather than an untested one.');
    expect(cell('no-data').tooltip).toBe("The history of the company's results is missing or incomplete at the data source, so there is no mark.");
  });

  // Found by a review: the legend said "no mark", the rows "FUND" and "TOO NEW", the details "No mark".
  it('is called "NO MARK", as in the legend and in its details, with why beside it', () => {
    expect(cell('fund').noMark).toBe('NO MARK');
    expect(['fund', 'too-new', 'no-data'].map(reason => cell(reason as NoVerdict).noVerdictLabel)).toEqual(['fund', 'too new', 'no data']);
  });
});

describe('SignalCellComponent: a DIP BUY that is losing money', () => {
  // A review (2026-11-28): the hover said "1 in 10 lost 31% or more" of all DIP BUYs, the details a worse bad case
  // for this one, and nothing joined the two.
  it('adds its own bad case to the hover, right after what the mark says of all DIP BUYs', () => {
    const losing = 'Losing money (a net loss in its latest yearly report): Bad case −47% (volatile DIP BUYs: −41%).';
    const cell = Object.assign(new SignalCellComponent(), {signal: {verdict: 'DIP BUY', headline: 'Made up.', earningsSoon: false} as unknown as Signal, losing});
    expect(cell.tooltip.split('\n\n').slice(0, 2)).toEqual(['DIP BUY: Made up.', losing]);
    const other = Object.assign(new SignalCellComponent(), {signal: {verdict: 'DIP BUY', headline: 'Made up.', earningsSoon: false} as unknown as Signal});
    expect(other.tooltip).not.toContain('Losing money');
  });
});
