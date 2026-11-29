import {emptyLog, record, SnapshotLog} from "./snapshot-log";
import {trackText} from "./watchlist-table.component";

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

  it('gives the typical one against the market from then on', () => {
    const text = trackText(logTo('2026-12-19'), '2026-12-19');
    expect(text).toContain('the typical one is +3.0% so far, against +1.0% for the market over the same days.');
  });
});
