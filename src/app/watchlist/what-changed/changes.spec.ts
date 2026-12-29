import {Stock} from "../../api/microsoft-money.service";
import {volatilityFor} from "../market-math";
import {Snap, SnapshotLog} from "../snapshot-log";
import {makeStock, reportedQuarters} from "../testing/fixtures";
import {pricesWords, StockChange, tipOf, whatChanged, wordsOf} from "./changes";

// Monday Dec 28 2026, 15:00 in New York; Friday the 25th was a holiday, so the session before is Thursday the 24th.
const AFTERNOON = new Date('2026-12-28T20:00:00Z');
const TODAY = '2026-12-28';

/** The trading days that end on `last`, oldest first (weekdays without Dec 25). */
function sessions(count: number, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${last}T05:00:00Z`); days.length < count; at -= 86_400_000) {
    const date = new Date(at), day = date.toISOString().slice(0, 10);
    if (date.getUTCDay() % 6 !== 0 && day !== '2026-12-25') {
      days.unshift(day);
    }
  }
  return days;
}

const HEALTHY = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120});
const SLOW = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 100});

type Spec = { mark?: Snap['v'], tail?: number[], history?: number[], last?: string, target?: number, targets?: number };

/** A stock with this mark now, whose newest closes are `tail` (the last of them on `last`) after those of `history`. */
function stockOf(symbol: string, o: Spec = {}): Stock {
  const mark = o.mark ?? 'W';
  const stock = makeStock({
    symbol, price: mark === 'D' ? 80 : 99, high52: 100, medianTarget: o.target,
    quarters: mark === '-' ? undefined : mark === 'P' ? SLOW : HEALTHY,
  });
  // A stock without a year of prices has no mark, so one that is asked for a mark has it.
  const closes = [...o.history ?? new Array<number>(o.mark ? 250 : 0).fill(100), ...o.tail ?? [100, 100]];
  stock.chart = {prices: closes, timeStamps: sessions(closes.length, o.last ?? TODAY).map(day => `${day}T05:00:00Z`)} as Stock['chart'];
  if (o.targets !== undefined) {
    stock.equity.analysis.estimate.numberOfPriceTargets = o.targets;
  }
  return stock;
}

/** The same with a year of prices whose swings come to exactly `swing` % a year, the tail counted in. */
function swinging(symbol: string, swing: number, tail: number[], o: Spec = {}): Stock {
  let low = 0, high = 0.5, stock = stockOf(symbol, {...o, tail});
  for (let step = 0; step < 50; step++) {
    const move = (low + high) / 2;
    const history = Array.from({length: 250}, (_, i) => Math.floor((249 - i) / 5) % 2 ? tail[0] * (1 + move) : tail[0]);
    stock = stockOf(symbol, {...o, tail, history});
    volatilityFor(stock)! < swing ? low = move : high = move;
  }
  expect(volatilityFor(stock)).toBeCloseTo(swing, 6);
  return stock;
}

const snap = (v: Snap['v'] = 'W', more: Partial<Snap> = {}): Snap => ({p: 100, v, ...more});
const logOf = (days: Record<string, Record<string, Snap>>): SnapshotLog =>
  ({v: 1, days: Object.fromEntries(Object.entries(days).map(([day, s]) => [day, {s}]))});

function changed(log: SnapshotLog, stocks: Stock[], o: { now?: Date, today?: string, symbols?: string[], read?: Record<string, Date> } = {}) {
  return whatChanged({
    log, today: o.today ?? TODAY, now: o.now ?? AFTERNOON,
    stocks: new Map(stocks.map(stock => [stock.quote.symbol, {stock, read: o.read?.[stock.quote.symbol] ?? o.now ?? AFTERNOON}])), symbols: o.symbols ?? stocks.map(it => it.quote.symbol),
  });
}

/** What is said of the stocks, against a log of one earlier day. */
function said(before: Record<string, Snap>, stocks: Stock[], day = '2026-12-24'): string[] {
  return (changed(logOf({[day]: before}), stocks)?.stocks ?? []).map(it => `${it.symbol} ${wordsOf(it)}`);
}

describe('whatChanged (the changes at the top of the Watchlist)', () => {
  describe('the marks', () => {
    it('says which stocks became DIP BUY and which no longer are, with their mark now', () => {
      expect(said({AAA: snap('W'), BBB: snap('P'), CCC: snap('D'), DDD: snap('D'), EEE: snap('D'), FFF: snap('W')}, [
        stockOf('BBB', {mark: 'D'}), stockOf('AAA', {mark: 'D'}), stockOf('DDD', {mark: 'P'}), stockOf('CCC', {mark: 'W'}),
        stockOf('EEE', {mark: 'D'}), stockOf('FFF', {mark: 'P'}),
      ])).toEqual(['AAA now DIP BUY', 'BBB now DIP BUY', 'CCC was DIP BUY, now WATCH', 'DDD was DIP BUY, now PASS']);
    });

    it('never makes news of a mark that is missing on either day', () => {
      const found = changed(logOf({'2026-12-24': {LOST: snap('D'), BLANK: snap('-'), GONE: snap('D'), OUT: snap('D')}}),
        [stockOf('LOST', {mark: '-'}), stockOf('BLANK', {mark: 'D'}), stockOf('NEW', {mark: 'D'})], {symbols: ['LOST', 'BLANK', 'NEW', 'GONE']})!;
      expect(found.stocks).toEqual([]);
      expect(found.unchecked).withContext('GONE is on a list but did not load; OUT is on none').toEqual(['GONE', 'LOST']);
    });

    it('does not count a stock whose quote has no price as having left', () => {
      const stock = stockOf('AAA', {mark: 'W'});
      stock.quote.price = 0;
      expect(changed(logOf({'2026-12-24': {AAA: snap('D')}}), [stock])).toEqual(jasmine.objectContaining({stocks: [], unchecked: ['AAA']}));
    });
  });

  // One list fails to load again in a page left open for days: its rows are from before the logged day.
  describe('a stock whose last close is older than the newest session', () => {
    const others = [stockOf('BBB'), stockOf('CCC')];
    const against = (before: Snap, stock: Stock) => changed(logOf({'2026-12-24': {AAA: before}}), [stock, ...others])!;

    it('is not compared: a DIP BUY of the logged day could not be checked, and is not lost', () => {
      const lost = against(snap('D'), stockOf('AAA', {mark: 'W', last: '2026-12-23'}));
      expect([lost.stocks, lost.unchecked]).toEqual([[], ['AAA']]);
      const kept = against(snap('D'), stockOf('AAA', {mark: 'D', last: '2026-12-23'}));
      expect([kept.stocks, kept.unchecked]).toEqual([[], ['AAA']]);
      const gained = against(snap('W'), stockOf('AAA', {mark: 'D', last: '2026-12-23'}));
      expect([gained.stocks, gained.unchecked]).toEqual([[], []]);
    });

    it('has no changed target either', () => {
      expect(against(snap('W', {t: 100}), stockOf('AAA', {target: 90, last: '2026-12-23'})).stocks).toEqual([]);
      expect(against(snap('W', {t: 100}), stockOf('AAA', {target: 90})).stocks).withContext('with a close of the session').toHaveSize(1);
    });

    it('is compared as ever when it has no chart at all', () => {
      const stock = stockOf('AAA', {mark: 'W'});
      stock.chart = undefined;
      const found = against(snap('D'), stock);
      expect([found.stocks.map(wordsOf), found.unchecked]).toEqual([['was DIP BUY, now WATCH'], []]);
    });
  });

  describe('an unusual price move', () => {
    it('is one of 2.5 times the stock\'s own daily swing or more, and never under 4%', () => {
      expect(said({AAA: snap()}, [swinging('AAA', 48, [100, 107.5])])).toEqual(['AAA price +8%']);
      expect(said({AAA: snap()}, [swinging('AAA', 48, [100, 107.4])])).toEqual([]);
      expect(said({AAA: snap()}, [swinging('AAA', 16, [100, 96])])).toEqual(['AAA price −4%']);
      expect(said({AAA: snap()}, [swinging('AAA', 16, [100, 96.1])])).toEqual([]);
    });

    it('may be wider over more days, by the square root of the sessions between', () => {
      const four = (close: number) => said({AAA: snap()}, [swinging('AAA', 48, [100, 100, 100, 100, close])], '2026-12-21');
      expect(four(115)).toEqual(['AAA price +15%']);
      expect(four(114.9)).toEqual([]);
    });

    it('takes a daily swing of 3% where the stock has too little history', () => {
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 107.5]})])).toEqual(['AAA price +8%']);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 107.4]})])).toEqual([]);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 100, 110.6]})], '2026-12-23')).toEqual(['AAA price +11%']);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 100, 110.5]})], '2026-12-23')).toEqual([]);
    });

    it('starts at the last close up to the logged day, when that day had no session', () => {
      const move = changed(logOf({'2026-12-25': {AAA: snap()}}), [stockOf('AAA', {tail: [100, 107.5]})])!.stocks[0].price!;
      expect([move.from, move.to]).toEqual(['2026-12-24', '2026-12-28']);
    });

    it('is worded as a jump at a share split\'s ratio, also when the move since is an ordinary one', () => {
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 50]})])).toEqual(['AAA price ×0.50, a share split or a real move']);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 50, 100]})], '2026-12-23')).withContext('there and back').toHaveSize(1);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 50, 50]})])).withContext('a jump before the logged day').toEqual([]);
    });

    it('is not looked for without a close on the page\'s last session, or before the logged day', () => {
      const others = [stockOf('BBB'), stockOf('CCC')], before = {AAA: snap(), BBB: snap(), CCC: snap()};
      expect(said(before, [stockOf('AAA', {tail: [100, 60], last: '2026-12-24'}), ...others], '2026-12-23')).toEqual([]);
      expect(said(before, [stockOf('AAA', {tail: [60]}), ...others])).toEqual([]);
      expect(said({BBB: snap()}, [stockOf('AAA', {tail: [100, 60]}), ...others])).withContext('not in the log that day').toEqual([]);
    });

    it('leaves out a day without a price', () => {
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 0, NaN, 101]})], '2026-12-22')).toEqual([]);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 0, 101]})])).withContext('the logged day: it would be the divisor').toEqual([]);
      expect(said({AAA: snap()}, [stockOf('AAA', {tail: [100, 0, 110]})])).toEqual(['AAA price +10%']);
      for (const none of [0, NaN]) {
        const found = changed(logOf({'2026-12-23': {AAA: snap()}}), [stockOf('AAA', {tail: [100, 110, none]})])!;
        expect([found.session, found.stocks.map(wordsOf)]).withContext(`${none} on the last day`).toEqual(['2026-12-24', ['price +10%']]);
      }
    });
  });

  describe('the analysts\' target', () => {
    const target = (from: number | undefined, to: number | undefined, more: Spec = {}, p = 100) =>
      said({AAA: snap('W', {p, t: from})}, [stockOf('AAA', {target: to, ...more})]);

    it('changed when it moved 3% or more', () => {
      expect(target(100, 97)).toEqual(['AAA analyst target cut 3%']);
      expect(target(100, 97.1)).toEqual([]);
      expect(target(100, 112)).toEqual(['AAA analyst target raised 12%']);
    });

    it('is no news when it is missing on either day, or rests on fewer than 3 analysts', () => {
      expect(target(undefined, 97)).toEqual([]);
      expect(target(100, undefined)).toEqual([]);
      expect(target(0, 97)).toEqual([]);
      expect(target(100, 90, {targets: 2})).toEqual([]);
      expect(target(100, 90, {targets: 3})).toEqual(['AAA analyst target cut 10%']);
      const stock = stockOf('AAA', {target: 90});
      delete (stock.equity.analysis.estimate as { numberOfPriceTargets?: number }).numberOfPriceTargets;
      expect(said({AAA: snap('W', {t: 100})}, [stock])).toEqual([]);
    });

    it('is worded as a jump at a share split\'s ratio', () => {
      expect(target(100, 50)).toEqual(['AAA analyst target ×0.50, a share split or a real change']);
    });

    it('says nothing after a split that the chart was adjusted for', () => {
      expect(said({AAA: snap('W', {p: 100, t: 120})}, [swinging('AAA', 48, [50, 51], {target: 60})])).toEqual([]);
      expect(target(100, 90, {}, 125)).withContext('the logged price is 1.25 times the close').toEqual([]);
      expect(target(100, 90, {}, 80)).withContext('0.8 times').toEqual([]);
      expect(target(100, 90, {}, 124)).toHaveSize(1);
    });

    it('is still compared for a stock without a chart', () => {
      const stock = stockOf('AAA', {target: 90});
      stock.chart = undefined;
      expect(said({AAA: snap('W', {t: 100})}, [stock])).toEqual(['AAA analyst target cut 10%']);
    });
  });

  it('names a stock once, with all that changed', () => {
    expect(said({AAA: snap('W', {t: 100})}, [stockOf('AAA', {mark: 'D', tail: [100, 91], target: 92})]))
      .toEqual(['AAA now DIP BUY, price −9%, analyst target cut 8%']);
  });

  it('orders by the first change: marks A to Z, then prices and targets with the largest first', () => {
    const stocks = [
      stockOf('T1', {target: 95}), stockOf('T2', {target: 120}), stockOf('P1', {tail: [100, 110]}), stockOf('P3', {tail: [100, 85]}),
      stockOf('P2', {tail: [100, 110]}), stockOf('L1', {tail: [100, 130]}), stockOf('G2', {mark: 'D'}), stockOf('G1', {mark: 'D', tail: [100, 90]}),
    ];
    const before = Object.fromEntries(stocks.map(it => [it.quote.symbol, snap(it.quote.symbol === 'L1' ? 'D' : 'W', {t: 100})]));
    expect(changed(logOf({'2026-12-24': before}), stocks)!.stocks.map(it => it.symbol)).toEqual(['G1', 'G2', 'L1', 'P3', 'P1', 'P2', 'T2', 'T1']);
  });

  describe('the days', () => {
    const MOVED = [stockOf('AAA', {tail: [100, 100, 120]})];
    const days = logOf({'2026-12-22': {AAA: snap()}, '2026-12-23': {AAA: snap()}, '2026-12-24': {AAA: snap()}, '2026-12-28': {AAA: snap()}});

    it('has nothing to compare without an earlier day that holds stocks', () => {
      expect(changed(logOf({}), MOVED)).toBeUndefined();
      expect(changed(logOf({[TODAY]: {AAA: snap('D')}}), MOVED)).toBeUndefined();
      expect(changed(logOf({'2026-12-24': {}}), MOVED)).toBeUndefined();
    });

    it('takes the latest logged day before the last session', () => {
      expect(changed(days, MOVED)!.since).toBe('2026-12-24');
    });

    // The daily recorder writes a day's row after its close: before the next session the prices are that row's own.
    it('ignores the bar of a session that has not opened: at 09:29 in New York the last session is the one before', () => {
      const early = changed(days, MOVED, {now: new Date('2026-12-28T14:29:00Z')})!;
      expect([early.since, early.session, early.stocks.length]).toEqual(['2026-12-23', '2026-12-24', 0]);
      expect(pricesWords(early)).toBe('prices at the close on Dec 24');
      const open = changed(days, MOVED, {now: new Date('2026-12-28T14:30:00Z')})!;
      expect([open.since, open.session, open.stocks.length]).toEqual(['2026-12-24', '2026-12-28', 1]);
      expect(pricesWords(open)).toBe('prices so far today');
    });

    it('says whose prices they are', () => {
      const at = (now: string, today = TODAY) => pricesWords(changed(days, MOVED, {now: new Date(now), today})!);
      expect(at('2026-12-28T20:59:00Z')).toBe('prices so far today');
      expect(at('2026-12-28T21:00:00Z')).toBe('prices at today\'s close');
      expect(at('2026-12-29T13:00:00Z', '2026-12-29')).toBe('prices at the close on Dec 28');
    });

    describe('when they were read before the page looks again', () => {
      const found = (read: string, now: string, others: Record<string, Date> = {}) =>
        changed(days, [...MOVED, stockOf('BBB'), stockOf('CCC', {last: '2026-12-24'})],
          {now: new Date(now), today: now.slice(0, 10), read: {AAA: new Date(read), BBB: new Date(read), CCC: new Date(read), ...others}})!;
      const words = (...its: Parameters<typeof found>) => pricesWords(found(...its));

      it('goes by the moment they were read', () => {
        expect(words('2026-12-28T16:00:00Z', '2026-12-28T22:00:00Z')).toBe('prices so far today');
        expect(words('2026-12-28T16:00:00Z', '2026-12-29T13:00:00Z')).toBe('prices during Dec 28, before its close');
        expect(words('2026-12-28T21:00:00Z', '2026-12-28T22:00:00Z')).toBe('prices at today\'s close');
        expect(words('2026-12-28T21:00:00Z', '2026-12-29T13:00:00Z')).toBe('prices at the close on Dec 28');
        expect(words('2026-12-29T13:00:00Z', '2026-12-29T15:00:00Z')).toBe('prices at the close on Dec 28');
      });

      it('goes by the earliest of those with a price of the session, not by an older row', () => {
        const noon = new Date('2026-12-28T17:00:00Z');
        expect(words('2026-12-28T21:30:00Z', '2026-12-28T22:00:00Z', {BBB: noon})).toBe('prices so far today');
        expect(words('2026-12-28T21:30:00Z', '2026-12-28T22:00:00Z', {CCC: noon})).toBe('prices at today\'s close');
      });

      it('leaves out a bar read before the session opened, also once it has', () => {
        expect(found('2026-12-28T14:29:00Z', '2026-12-28T20:00:00Z').session).toBe('2026-12-24');
      });

      it('says in the tip that the move ends during the day', () => {
        const tip = (read: string) => tipOf(found(read, '2026-12-29T13:00:00Z').stocks[0]);
        expect(tip('2026-12-28T16:00:00Z')).toContain('from the close on Dec 24 to a price during Dec 28, before its close, dividends not counted.');
        expect(tip('2026-12-28T21:00:00Z')).toContain('from the close on Dec 24 to Dec 28, dividends not counted.');
      });
    });

    it('takes the session most stocks have, the later one when two are as common', () => {
      const old = (symbol: string) => stockOf(symbol, {last: '2026-12-24'});
      expect(changed(days, [old('B'), old('C'), ...MOVED])!.session).toBe('2026-12-24');
      expect(changed(days, [old('B'), ...MOVED])!.session).toBe('2026-12-28');
    });

    it('compares with the latest day before today when no stock has a chart, and says nothing about prices', () => {
      const stock = stockOf('AAA', {mark: 'D'});
      stock.chart = undefined;
      const found = changed(days, [stock])!;
      expect([found.since, found.session, pricesWords(found)]).toEqual(['2026-12-24', undefined, '']);
      expect(found.stocks.map(wordsOf)).toEqual(['now DIP BUY']);
    });
  });

  describe('tipOf', () => {
    const price = {percent: -9, from: '2026-12-24', to: '2026-12-28'};
    const JUMP = 'A move of this size can be a share split, which changes the price and not what you own.';
    const tip = (change: Omit<StockChange, 'symbol'>) => tipOf({symbol: 'AAA', ...change});

    it('explains each change in a sentence, one after the other', () => {
      expect(tip({mark: {gained: true, now: 'DIP BUY'}})).toBe('It has dropped far enough while the business keeps growing.');
      expect(tip({mark: {gained: false, now: 'PASS'}})).toBe('It no longer fits the DIP BUY rule. That is not a signal to sell.');
      expect(tip({price})).toBe('A bigger move than is usual for this stock, from the close on Dec 24 to Dec 28, dividends not counted. ' +
        'The page does not know why.');
      expect(tip({target: {percent: -8}})).toBe('The middle of the analysts\' price targets changed; one analyst can be enough. The marks do not use it.');
      expect(tip({mark: {gained: true, now: 'DIP BUY'}, price: {...price, jump: 0.5}}))
        .toBe(`It has dropped far enough while the business keeps growing. ${JUMP}`);
    });

    it('says what a jump can be once, when the price and the target both jumped', () => {
      expect(tip({price: {...price, jump: 0.5}, target: {percent: -50, jump: 0.5}}).split(JUMP).length).toBe(2);
      expect(tip({target: {percent: -50, jump: 0.5}})).toContain(JUMP);
    });
  });
});
