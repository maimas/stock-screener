import {ViewRecord, WordRecord} from "../claude-view-record";
import {ViewsRead} from "../claude-view.service";
import {EARLY_TIP, recordBox, RecordBox} from "./record-box";

const word = (of: Partial<WordRecord> = {}): WordRecord => ({calls: 0, up: 0, ahead: 0, periods: 0, enough: false, noPrice: 0, jump: 0, ...of});
const full = (of: Partial<WordRecord> = {}) => word({calls: 12, up: 7, ahead: 5, typical: 1.84, sp500: 2, periods: 3, enough: true, ...of});
const made = (byWord: Partial<ViewRecord['byWord']> = {}, of: Partial<ViewRecord> = {}): ViewRecord =>
  ({byWord: {'BUY SOME': word(), 'WAIT': word(), 'AVOID': word(), ...byWord}, old: 1, repeats: 0, ...of});
const box = (record: ViewRecord, of: { read?: ViewsRead, logRead?: ViewsRead, kept?: boolean, logged?: boolean } = {}): RecordBox | undefined =>
  recordBox({read: 'read', logRead: 'read', kept: true, logged: true, ...of}, record);

describe('recordBox (what "How the AI\'s views turned out" says)', () => {
  it('is nothing before the views are read, and when none are kept', () => {
    expect(box(made(), {read: 'reading', kept: false})).toBeUndefined();
    expect(box(made(), {read: 'reading', kept: true})).withContext('a list was taken before what is kept was read').toBeUndefined();
    expect(box(made(), {kept: false})).toBeUndefined();
  });

  it('says that the views could not be read, and stays while they are read again', () => {
    expect(box(made(), {read: 'failed', kept: false})).toEqual({unread: {text: "The AI's past views could not be read.", trying: false}});
    expect(box(made(), {read: 'retrying', kept: false})).toEqual({unread: {text: "Reading the AI's past views again…", trying: true}});
  });

  it('judges nothing until the daily log is read, and says when it could not be', () => {
    const early = made({}, {old: 0, firstCheck: '2026-12-25'});
    expect(box(early, {logRead: 'reading'})).toBeUndefined();
    expect(box(early, {logRead: 'failed'})).toEqual({unread: {text: 'The daily price log could not be read, so no view can be judged.', trying: false}});
    expect(box(early, {logRead: 'retrying'})).toEqual({unread: {text: 'Reading the daily price log again…', trying: true}});
    expect(box(early, {logRead: 'failed', kept: false})).toBeUndefined();
    expect(box(early, {logRead: 'failed', read: 'reading'})).toBeUndefined();
    expect(box(early, {logRead: 'failed', read: 'failed'})!.unread!.text).toContain('past views');
  });

  it('gives the day the first view can be judged, and what a result needs', () => {
    expect(box(made({}, {old: 0, firstCheck: '2026-12-25'}))).toEqual({state: {text: 'Too early: the first view can be judged from Dec 25', tip: EARLY_TIP}});
    expect(EARLY_TIP).toBe('Each view is judged once, 4 weeks after it was given, beside the S&P 500 over the same days. ' +
      'A word needs 10 judged views, from 3 separate four-week periods, before its result is shown.');
  });

  it('counts each word\'s views while no word has enough', () => {
    const at = (byWord: Partial<ViewRecord['byWord']>) => box(made(byWord))!.state!.text;
    expect(at({'BUY SOME': word({calls: 3, periods: 1}), 'WAIT': word({calls: 5, periods: 2}), 'AVOID': word({calls: 1, periods: 1})}))
      .toBe('Too early: Buy some 3 of 10 views, Wait 5 of 10, Avoid 1 of 10');
    expect(at({'BUY SOME': word({calls: 3, periods: 1}), 'WAIT': word({calls: 12, periods: 1})}))
      .toBe('Too early: Buy some 3 of 10 views, Wait 12 views from 1 of 3 four-week periods, Avoid 0 of 10 views');
    expect(at({'BUY SOME': word({calls: 10, periods: 2})}))
      .toBe('Too early: Buy some 10 views from 2 of 3 four-week periods, Wait 0 of 10 views, Avoid 0 of 10');
  });

  it('shows every word once one has a result, with no figure for the others', () => {
    const it = box(made({'BUY SOME': full(), 'WAIT': word({calls: 11, up: 9, ahead: 9, typical: 9, sp500: 1, periods: 2}), 'AVOID': word({calls: 4, up: 4, periods: 3})}))!;
    expect(it.state).toBeUndefined();
    expect(it.table!.rows).toEqual([
      {word: 'Buy some', judged: '12', result: {rose: '7 of 12', ahead: '5 of 12', middle: '+1.8%', market: '+2.0%'}},
      {word: 'Wait', judged: '11', early: 'too early: 11 views from 2 of 3 four-week periods'},
      {word: 'Avoid', judged: '4', early: 'too early: 4 of 10 views'},
    ]);
    expect(it.table!.notes).toEqual(['A look back, not a test: only stocks from your lists, about 4 weeks each.']);
  });

  it('says how to read Avoid only when it has a result', () => {
    expect(box(made({'AVOID': full()}))!.table!.notes[1]).toBe('For Avoid, few beating the market is what the word expects.');
  });

  it('counts in sight the views that could not be judged, in both forms, and says why for each word', () => {
    const left = {'WAIT': word({noPrice: 2, jump: 1}), 'AVOID': word({jump: 1})};
    const early = box(made(left, {repeats: 2}))!, table = box(made({...left, 'BUY SOME': full()}))!;
    expect(early.leftOut!.text).toBe('4 could not be judged');
    expect(table.leftOut!.text).toBe('4 could not be judged');
    expect(early.leftOut!.tip).toBe('Wait: 2 had no price, 1 had a price jump.\nAvoid: 1 had a price jump.\n' +
      'No price: the daily log lacks one near the day of the view or 4 weeks later. Price jump: a share split, or a real move of that size.\n' +
      '2 more were not counted: the same word on the same stock again within 4 weeks.');
    expect(table.leftOut!.tip).not.toContain('not counted');
  });

  it('says repeats alone with the state or among the explanations, not as views that could not be judged', () => {
    const early = box(made({'WAIT': word({calls: 2, periods: 1})}, {repeats: 1}))!;
    expect(early.leftOut).toBeUndefined();
    expect(early.state!.tip).toBe(`${EARLY_TIP}\n1 more was not counted: the same word on the same stock again within 4 weeks.`);
    const table = box(made({'BUY SOME': full()}, {repeats: 3}))!;
    expect(table.leftOut).toBeUndefined();
    expect(table.table!.about.join(' ')).toContain('3 more were not counted: the same word on the same stock again within 4 weeks.');
  });

  it('says that the log is empty in place of counting every view as left out', () => {
    expect(box(made({'WAIT': word({noPrice: 9})}, {repeats: 1}), {logged: false}))
      .toEqual({state: {text: 'The daily price log is empty, so no view can be judged.', tip: ''}});
    expect(box(made({}, {old: 0, firstCheck: '2026-12-25'}), {logged: false})!.state!.text).toContain('from Dec 25');
  });

  it('explains every column, never says "typical" or good and bad, and takes no figure from another', () => {
    const it = box(made({'BUY SOME': full(), 'AVOID': full()}, {repeats: 1}))!.table!;
    const about = it.about.join('\n');
    ['Judged: ', 'Stock rose: ', 'Beat the market: ', 'Middle change: ', 'Dividends', '12 separate tries', 'months ahead', 'Nothing on the page acts on'].forEach(part =>
      expect(about).toContain(part));
    expect(`${about} ${it.notes.join(' ')} ${EARLY_TIP}`).not.toMatch(/typical|\bgood\b|\bbad\b|\bright\b|\bwrong\b/i);
  });
});
