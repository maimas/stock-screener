import {ViewRecord, viewRecord, WordRecord} from "./claude-view-record";
import {ViewWord} from "./claude-view";
import {emptyLog, record, SnapshotLog} from "./snapshot-log";

type Days = Record<string, { spy?: number, s: Record<string, number> }>;

/** A daily log from made-up prices: {day: {spy, s: {symbol: price}}}. */
function logOf(days: Days): SnapshotLog {
  let log = emptyLog();
  Object.keys(days).sort().forEach(day => {
    const s = Object.fromEntries(Object.entries(days[day].s).map(([symbol, p]) => [symbol, {p, v: '-' as const}]));
    log = record(log, day, {spy: days[day].spy, s});
  });
  return log;
}

const said = (calls: Record<string, Record<string, ViewWord>>) => Object.fromEntries(
  Object.entries(calls).map(([symbol, days]) => [symbol, Object.fromEntries(Object.entries(days).map(([day, view]) => [day, {view}]))]));

/** As `said`, for many stocks with the same word on the same day. */
const all = (symbols: string[], day: string, view: ViewWord) => Object.fromEntries(symbols.map(symbol => [symbol, {[day]: {view}}]));
const NONE: WordRecord = {calls: 0, up: 0, ahead: 0, periods: 0, enough: false, noPrice: 0, jump: 0};

// A view of Claude is an opinion no test stands behind. What the page can show for or against it is how the stocks
// did in the four weeks after each view, from the prices of its own daily log, beside the S&P 500 over the same days.
describe("viewRecord (how Claude's past views turned out)", () => {
  const TODAY = '2026-12-31';

  it('has nothing to say before any view was asked for', () => {
    expect(viewRecord({}, emptyLog(), TODAY)).toEqual({byWord: {'BUY SOME': NONE, 'WAIT': NONE, 'AVOID': NONE}, old: 0, repeats: 0});
  });

  // The analyst's example A.
  describe('of five views given at the end of November', () => {
    const prices = (): Days => ({
      '2026-11-26': {spy: 100, s: {AAAA: 50, BBBB: 20, CCCC: 100}},
      '2026-12-10': {spy: 101, s: {AAAA: 52, BBBB: 21, CCCC: 100}},
      '2026-12-24': {spy: 102, s: {AAAA: 55, BBBB: 19, CCCC: 50}},
      '2026-12-30': {spy: 90, s: {AAAA: 10, BBBB: 40, CCCC: 50}},
    });
    const views = said({
      AAAA: {'2026-11-26': 'BUY SOME', '2026-12-01': 'BUY SOME'}, BBBB: {'2026-11-26': 'BUY SOME'}, CCCC: {'2026-11-26': 'BUY SOME'},
      DDDD: {'2026-11-26': 'BUY SOME'},
    });
    const judged = (days: Days): ViewRecord => viewRecord(views, logOf(days), TODAY);

    it('counts the judged ones, beside the market over the same two days, and says why the others are not', () => {
      const made = judged(prices()), word = made.byWord['BUY SOME'];
      expect(word).toEqual({calls: 2, up: 1, ahead: 1, typical: jasmine.any(Number) as unknown as number,
        sp500: jasmine.any(Number) as unknown as number, periods: 1, enough: false, noPrice: 1, jump: 1});
      expect(word.typical).toBeCloseTo(2.5, 6);
      expect(word.sp500).toBeCloseTo(2, 6);
      expect(made.repeats).withContext('AAAA again within 4 weeks').toBe(1);
      expect(made.old).toBe(5);
      expect(made.firstCheck).toBeUndefined();
    });

    it('does not change with a price of a later day: changed, taken away or added', () => {
      const before = judged(prices()), changed = prices(), without = prices();
      changed['2026-12-30'] = {spy: 500, s: {AAAA: 900, BBBB: 1, CCCC: 1}};
      delete without['2026-12-30'];
      expect(judged(changed)).toEqual(before);
      expect(judged(without)).toEqual(before);
      expect(judged({...prices(), '2026-12-31': {spy: 300, s: {AAAA: 1, BBBB: 2, CCCC: 3, DDDD: 4}}})).toEqual(before);
    });

    it('still counts a stock that has left every list since, when its four weeks have prices', () => {
      const days = prices();
      days['2026-12-30'] = {spy: 90, s: {BBBB: 40}};
      expect(judged(days).byWord['BUY SOME'].calls).toBe(2);
    });
  });

  // The analyst's example B: ten views on three days more than four weeks apart.
  it('counts how many rose and how many beat the market, and gives the middle change of both', () => {
    const groups: { start: string, end: string, market: number, changes: number[] }[] = [
      {start: '2026-08-03', end: '2026-08-31', market: 2, changes: [-6, -4, -2, -1]},
      {start: '2026-09-07', end: '2026-10-05', market: -1, changes: [1, 3, 4]},
      {start: '2026-10-12', end: '2026-11-09', market: 3, changes: [5, 8, 20]},
    ];
    const days: Days = {}, views: Record<string, Record<string, ViewWord>> = {};
    groups.forEach(({start, end, market, changes}, g) => {
      const named = changes.map((change, i) => [`S${g}${i}`, change] as const);
      days[start] = {spy: 100, s: Object.fromEntries(named.map(([symbol]) => [symbol, 100]))};
      days[end] = {spy: 100 + market, s: Object.fromEntries(named.map(([symbol, change]) => [symbol, 100 + change]))};
      named.forEach(([symbol]) => views[symbol] = {[start]: 'WAIT'});
    });
    const word = viewRecord(said(views), logOf(days), TODAY).byWord['WAIT'];
    expect([word.calls, word.up, word.ahead, word.periods, word.enough]).toEqual([10, 6, 6, 3, true]);
    expect(word.typical).toBeCloseTo(2, 6);
    expect(word.sp500).toBeCloseTo(2, 6);
  });

  describe('is enough for a result', () => {
    const symbols = (count: number) => Array.from({length: count}, (_, i) => `S${i}`);
    /** So many views of WAIT on each of these days, each day with its own stocks, all with prices. */
    const enough = (perDay: Record<string, number>): WordRecord => {
      const days: Days = {}, views: Record<string, Record<string, ViewWord>> = {};
      Object.entries(perDay).forEach(([day, count], d) => symbols(count).forEach(symbol => {
        const end = new Date(Date.parse(`${day}T12:00:00Z`) + 28 * 86_400_000).toISOString().slice(0, 10);
        [day, end].forEach(it => (days[it] ??= {spy: 100, s: {}}).s[`${symbol}D${d}`] = 100);
        views[`${symbol}D${d}`] = {[day]: 'WAIT'};
      }));
      return viewRecord(said(views), logOf(days), '2027-06-01').byWord['WAIT'];
    };

    it('not with ten views of one day', () => {
      const word = enough({'2026-11-26': 10});
      expect([word.calls, word.periods, word.enough]).toEqual([10, 1, false]);
    });

    it('not with nine views of three periods, and with ten', () => {
      expect(enough({'2026-08-03': 3, '2026-09-07': 3, '2026-10-12': 3}).enough).toBeFalse();
      expect(enough({'2026-08-03': 3, '2026-09-07': 3, '2026-10-12': 4}).enough).toBeTrue();
    });

    // The analyst's example D: 11-26, then 12-24 (28 days on), then 01-21.
    it('counts a period from the first view, and the next from the first view four weeks later', () => {
      expect(enough({'2026-11-26': 1, '2026-12-10': 1, '2026-12-24': 1, '2027-01-21': 1}).periods).toBe(3);
      expect(enough({'2026-11-26': 1, '2026-12-23': 1}).periods).withContext('27 days').toBe(1);
    });
  });

  it('counts the periods by the days of the views, whatever order their stocks are in', () => {
    const days: Days = {};
    ['2026-10-01', '2026-10-29', '2026-11-26', '2026-12-24'].forEach(day => days[day] = {spy: 100, s: {LATE: 50, MID: 50, SOON: 50}});
    const made = viewRecord(said({LATE: {'2026-11-26': 'WAIT'}, SOON: {'2026-10-01': 'WAIT'}, MID: {'2026-10-29': 'WAIT'}}), logOf(days), TODAY);
    expect([made.byWord['WAIT'].calls, made.byWord['WAIT'].periods]).toEqual([3, 3]);
  });

  // The analyst's example C: a view of Dec 2.
  describe('judges a view once, on the 29th day', () => {
    const view = said({ABCD: {'2026-12-02': 'WAIT'}});
    const START = {'2026-12-02': {spy: 100, s: {ABCD: 50}}};
    const waited = (days: Days, today = TODAY) => viewRecord(view, logOf(days), today);

    it('not on the 28th, even when that day is in the log', () => {
      const made = waited({...START, '2026-12-30': {spy: 110, s: {ABCD: 55}}}, '2026-12-30');
      expect(made).toEqual({byWord: {'BUY SOME': NONE, 'WAIT': NONE, 'AVOID': NONE}, old: 0, repeats: 0, firstCheck: '2026-12-31'});
    });

    it('by the last price of day 25 to 28; as much as the market is not better than it', () => {
      const made = waited({...START, '2026-12-27': {spy: 110, s: {ABCD: 55}}});
      expect([made.byWord['WAIT'].calls, made.byWord['WAIT'].up, made.byWord['WAIT'].ahead]).toEqual([1, 1, 0]);
      expect(made.firstCheck).toBeUndefined();
      // +20% both: the stock's division ends 2e-14 above the market's.
      const level = waited({'2026-12-02': {spy: 100, s: {ABCD: 31}}, '2026-12-27': {spy: 120, s: {ABCD: 37.2}}}).byWord['WAIT'];
      expect([level.calls, level.up, level.ahead]).toEqual([1, 1, 0]);
    });

    it('as better than the market by however little, and as risen only when it stands higher', () => {
      const of = (spy: number, stock: number) => {
        const word = waited({'2026-12-02': {spy: 100, s: {ABCD: 100}}, '2026-12-27': {spy, s: {ABCD: stock}}}).byWord['WAIT'];
        return [word.up, word.ahead];
      };
      expect(of(101, 101.01)).toEqual([1, 1]);
      expect(of(99, 100)).withContext('a price that did not move').toEqual([0, 1]);
    });

    // The page joins the database's log with the browser's (mergeLogs): their days follow in no order.
    it('whatever order the days of the log are in', () => {
      const days = logOf({...START, '2026-12-05': {spy: 100, s: {ABCD: 60}}, '2026-12-26': {spy: 100, s: {ABCD: 70}}, '2026-12-30': {spy: 100, s: {ABCD: 55}}}).days;
      const mixed: SnapshotLog = {v: 1, days: Object.fromEntries(Object.entries(days).reverse())};
      expect(viewRecord(view, mixed, TODAY).byWord['WAIT'].typical).toBeCloseTo(10, 6);
    });

    it('never by an older or a later price: it stays one that could not be judged', () => {
      const early = {...START, '2026-12-26': {spy: 110, s: {ABCD: 55}}};
      expect(waited(early).byWord['WAIT']).toEqual({...NONE, noPrice: 1});
      expect(waited({...early, '2026-12-31': {spy: 110, s: {ABCD: 55}}}).byWord['WAIT']).toEqual({...NONE, noPrice: 1});
    });

    it('from the first price of the day itself or the three after it, never from one before it', () => {
      const end = {'2026-12-30': {spy: 110, s: {ABCD: 55}}};
      expect(waited({'2026-12-05': {spy: 100, s: {ABCD: 50}}, ...end}).byWord['WAIT'].calls).toBe(1);
      expect(waited({'2026-12-01': {spy: 100, s: {ABCD: 50}}, '2026-12-06': {spy: 100, s: {ABCD: 50}}, ...end}).byWord['WAIT'])
        .toEqual({...NONE, noPrice: 1});
    });

    it('only by days that have a price of the market too', () => {
      expect(waited({'2026-12-02': {s: {ABCD: 10}}, '2026-12-03': {spy: 100, s: {ABCD: 50}}, '2026-12-28': {spy: 110, s: {ABCD: 60}},
        '2026-12-30': {s: {ABCD: 1}}}).byWord['WAIT'].typical).toBeCloseTo(20, 6);
      expect(waited({'2026-12-02': {s: {ABCD: 50}}, '2026-12-30': {s: {ABCD: 55}}}).byWord['WAIT']).toEqual({...NONE, noPrice: 1});
    });

    it('not across a jump of the market\'s price either, and never by a jump after its end', () => {
      expect(waited({...START, '2026-12-15': {spy: 50, s: {ABCD: 50}}, '2026-12-30': {spy: 51, s: {ABCD: 50}}}).byWord['WAIT']).toEqual({...NONE, jump: 1});
      expect(waited({...START, '2026-12-30': {spy: 100, s: {ABCD: 50}}, '2026-12-31': {spy: 50, s: {ABCD: 25}}}).byWord['WAIT'].calls).toBe(1);
    });
  });

  describe('counts the same word on the same stock once in four weeks', () => {
    const log = logOf({
      '2026-10-01': {spy: 100, s: {ABCD: 50}}, '2026-10-05': {spy: 100, s: {ABCD: 50}}, '2026-10-28': {spy: 100, s: {ABCD: 50}},
      '2026-10-29': {spy: 100, s: {ABCD: 50}}, '2026-11-01': {spy: 100, s: {ABCD: 50}}, '2026-11-25': {spy: 100, s: {ABCD: 50}},
      '2026-11-26': {spy: 100, s: {ABCD: 50}},
    });

    it('from the first, then from the first one 28 days after the last that counted', () => {
      const made = viewRecord(said({ABCD: {'2026-10-01': 'WAIT', '2026-10-28': 'WAIT', '2026-10-29': 'WAIT'}}), log, TODAY);
      expect([made.byWord['WAIT'].calls, made.repeats]).toEqual([2, 1]);
    });

    it('whatever order the days were kept in, and another word is a view of its own', () => {
      const made = viewRecord(said({ABCD: {'2026-10-05': 'WAIT', '2026-10-01': 'WAIT', '2026-10-04': 'AVOID'}}), log, TODAY);
      expect([made.byWord['WAIT'].calls, made.byWord['AVOID'].calls, made.repeats]).toEqual([1, 1, 1]);
    });

    it('also when the first of them could not be judged: which views count is not chosen by their prices', () => {
      const made = viewRecord(said({ABCD: {'2026-09-20': 'WAIT', '2026-10-01': 'WAIT'}}), log, TODAY);
      expect(made.byWord['WAIT']).toEqual({...NONE, noPrice: 1});
      expect(made.repeats).toBe(1);
    });

    it('and does not count among the repeats one that is not old enough yet', () => {
      const made = viewRecord(said({ABCD: {'2026-11-26': 'WAIT', '2026-12-10': 'WAIT'}}), log, TODAY);
      expect([made.old, made.repeats]).toEqual([1, 0]);
    });
  });

  it('gives the day the first of all views can be judged, whichever stock it is of', () => {
    expect(viewRecord({...all(['ABCD'], '2026-12-10', 'BUY SOME'), ...all(['EFGH'], '2026-12-03', 'WAIT')}, emptyLog(), TODAY).firstCheck).toBe('2027-01-01');
  });
});
