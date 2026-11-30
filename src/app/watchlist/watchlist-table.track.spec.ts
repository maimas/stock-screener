import {emptyLog, record, SnapshotLog} from "./snapshot-log";
import {trackFigure, trackText} from "./watchlist-table.component";

/** A log with one DIP BUY first flagged on 2026-11-21 (a Saturday in these made-up figures), read again on `later`. */
function logTo(later: string): SnapshotLog {
  let log = record(emptyLog(), '2026-11-21', {spy: 600, s: {ABCD: {p: 100, v: 'D'}}});
  log = record(log, later, {spy: 606, s: {ABCD: {p: 103, v: 'D'}}});
  return log;
}

// A review (2026-11-28): two days of the live record were quoted as a result beside the tested strip, while the
// AI's record said "too early to tell" for four weeks.
describe('trackText (the live record under "Dip candidates")', () => {
  it('says that it is too early to tell for four weeks, and from which day it can be checked', () => {
    const text = trackText(logTo('2026-11-22'), '2026-11-22');
    expect(text).toMatch(/^Since .+ this page has flagged 1 DIP BUY\. Too early to tell how it did: it can be checked from Dec 19\.$/);
    expect(text).not.toContain('%');
  });

  // The owner, 2026-11-29: "the typical one" makes no sense to them. A live record has no bad or good case, and its
  // extremes are what one wrong first price rules: it says how many are up.
  it('says how many are up, and the market over the same days, from then on', () => {
    const text = trackText(logTo('2026-12-19'), '2026-12-19');
    expect(text).toContain('flagged 1 DIP BUY: 1 of 1 is up so far; the market moved +1.0% over the same days.');
    expect(text).not.toMatch(/typical/i);
  });
});

// The page shows the record as a figure with its name; the sentence above is what the pointer and the keyboard get.
describe('trackFigure (the live record under "Dip candidates", as a figure)', () => {
  it('names the day it began and gives the count and the day of the first check while it is too early', () => {
    const figure = trackFigure(logTo('2026-11-22'), '2026-11-22')!;
    expect(figure.label).toMatch(/^Flagged since .+2026$/);
    expect(figure.value).toBe('1 DIP BUY · first check Dec 19');
    expect(figure.tip).toBe(trackText(logTo('2026-11-22'), '2026-11-22'));
  });

  it('gives how many are up and the market from then on', () => {
    const figure = trackFigure(logTo('2026-12-19'), '2026-12-19')!;
    expect(figure.value).toBe('1 DIP BUY · 1 of 1 up · market +1.0%');
    expect(figure.tip).toContain('Recorded day by day, not worked out from past prices.');
  });

  it('is nothing before the log has flagged anything', () => {
    expect(trackFigure(emptyLog(), '2026-11-22')).toBeUndefined();
  });
});
