import {DividendBook, MARKET_SYMBOL, marketReceived, Payment, paymentsOf, receivedBetween, stockReceived, yahooSymbol} from "./dividends";
import {viewOf} from "./positions";

// Made-up payments: 0.50 a share each quarter.
const QUARTERLY: Payment[] = [
  {day: '2026-03-13', amount: 0.5}, {day: '2026-06-12', amount: 0.5}, {day: '2026-09-11', amount: 0.5},
];

/** A Yahoo chart answer with the given payments, as it comes: by the time of day, in seconds. */
const yahoo = (dividends?: Record<string, { amount: number, date: number }>) =>
  ({chart: {result: [{meta: {symbol: 'XYZ'}, timestamp: [], ...(dividends ? {events: {dividends}} : {})}], error: null}});

describe('paymentsOf (the dividends in a Yahoo chart answer)', () => {
  it('gives each payment\'s ex-dividend day and amount, oldest first', () => {
    const answer = yahoo({
      '1789738200': {amount: 0.75, date: 1789738200},              // 2026-09-18, 14:30 in New York's morning
      '1774013400': {amount: 0.25, date: 1774013400},              // 2026-03-20
    });
    expect(paymentsOf(answer)).toEqual([{day: '2026-03-20', amount: 0.25}, {day: '2026-09-18', amount: 0.75}]);
  });

  it('gives an empty list for a stock that paid none, and nothing for an answer that is not one', () => {
    expect(paymentsOf(yahoo())).toEqual([]);
    expect(paymentsOf({chart: {result: null, error: {code: 'Not Found'}}})).toBeUndefined();
    expect(paymentsOf(undefined)).toBeUndefined();
  });

  it('leaves out a payment without an amount or a day', () => {
    expect(paymentsOf(yahoo({a: {amount: 0, date: 1774013400}, b: {amount: 1, date: NaN}}))).toEqual([]);
  });
});

describe('yahooSymbol', () => {
  it('writes a share class with a dash, as Yahoo does', () => {
    expect(yahooSymbol('brk.b')).toBe('BRK-B');
    expect(yahooSymbol('XYZ')).toBe('XYZ');
  });
});

describe('receivedBetween (what a share bought on one day received until another)', () => {
  it('adds the payments whose ex-dividend day is after the purchase day and not after today', () => {
    expect(receivedBetween('2026-01-05', '2026-11-20', QUARTERLY)).toEqual({perShare: 1.5, how: 'paid'});
    expect(receivedBetween('2026-06-01', '2026-11-20', QUARTERLY)).toEqual({perShare: 1, how: 'paid'});
  });

  it('gives nothing for a purchase on the ex-dividend day itself, and counts a payment on the last day', () => {
    expect(receivedBetween('2026-09-11', '2026-11-20', QUARTERLY)!.perShare).withContext('bought on the ex-day').toBe(0);
    expect(receivedBetween('2026-09-10', '2026-09-11', QUARTERLY)!.perShare).withContext('the day before it').toBe(0.5);
  });

  it('is nothing, and from the payments, for a stock that paid none', () => {
    expect(receivedBetween('2026-01-05', '2026-11-20', [], {yieldPercent: 3, price: 100})).toEqual({perShare: 0, how: 'paid'});
  });

  it('estimates from the yield and the price today when the payments did not load: as if paid evenly over the year', () => {
    // 2% of 100 a year is 2.00 a share; 73 days are a fifth of the year.
    const it = receivedBetween('2026-09-08', '2026-11-20', undefined, {yieldPercent: 2, price: 100})!;
    expect(it.how).toBe('estimated');
    expect(it.perShare).toBeCloseTo(0.4, 6);
  });

  it('knows nothing without the payments and without a yield or a price', () => {
    expect(receivedBetween('2026-09-08', '2026-11-20', undefined)).toBeUndefined();
    expect(receivedBetween('2026-09-08', '2026-11-20', undefined, {yieldPercent: 2})).toBeUndefined();
    expect(receivedBetween('2026-09-08', '2026-11-20', undefined, {price: 100})).toBeUndefined();
  });
});

describe('stockReceived and marketReceived (from what the page knows)', () => {
  const book: DividendBook = {paid: new Map([['XYZ', QUARTERLY], [MARKET_SYMBOL, [{day: '2026-06-19', amount: 2}]]]), marketYield: 1};

  it('reads the stock\'s payments, and the market\'s under its own symbol', () => {
    expect(stockReceived(book, 'XYZ', '2026-01-05', '2026-11-20', {})).toEqual({perShare: 1.5, how: 'paid'});
    expect(marketReceived(book, '2026-01-05', '2026-11-20', 500)).toEqual({perShare: 2, how: 'paid'});
  });

  it('estimates the market\'s from its yield when its payments did not load', () => {
    const without: DividendBook = {paid: new Map(), marketYield: 1};
    expect(marketReceived(without, '2025-11-20', '2026-11-20', 500)).toEqual({perShare: 5, how: 'estimated'});
    expect(marketReceived({paid: new Map()}, '2025-11-20', '2026-11-20', 500)).withContext('nor a yield').toBeUndefined();
  });

  it('has nothing to say before the page knows any dividends', () => {
    expect(stockReceived(undefined, 'XYZ', '2026-01-05', '2026-11-20', {yieldPercent: 2, price: 100})).toBeUndefined();
    expect(marketReceived(undefined, '2026-01-05', '2026-11-20', 500)).toBeUndefined();
  });
});

describe('viewOf with dividends', () => {
  // 10 shares paid 100 on 2026-01-05, 110 now. The market went from 500 to 520 (+4%) and paid 5 a share (+1%).
  const position = {symbol: 'XYZ', shares: 10, price: 100, day: '2026-01-05'};
  const base = {price: 110, today: '2026-11-20', indexThen: 500, indexNow: 520};

  it('counts the dividends of both sides in the comparison, and keeps the gain the price alone', () => {
    const view = viewOf(position, {...base, dividends: {perShare: 1.5, how: 'paid'}, indexDividends: {perShare: 5, how: 'paid'}});
    expect(view.gainPercent).withContext('as a broker shows it').toBeCloseTo(10, 6);
    expect(view.dividends).toBeCloseTo(15, 6);
    expect(view.resultPercent).toBeCloseTo(11.5, 6);              // (100 + 15) / 1,000
    expect(view.indexPercent).toBeCloseTo(5, 6);                  // +4% in price, +1% in dividends
    expect(view.withDividends).toBeTrue();
    expect([view.dividendsHow, view.indexDividendsHow]).toEqual(['paid', 'paid']);
  });

  it('counts dividends on neither side while the market\'s are not known: one side alone would lean one way', () => {
    const view = viewOf(position, {...base, dividends: {perShare: 1.5, how: 'paid'}});
    expect(view.withDividends).toBeUndefined();
    expect(view.dividends).toBeUndefined();
    expect(view.resultPercent).toBeCloseTo(10, 6);
    expect(view.indexPercent).toBeCloseTo(4, 6);
  });

  it('counts the market\'s alone for a stock whose dividends are not known at all', () => {
    const view = viewOf(position, {...base, indexDividends: {perShare: 5, how: 'estimated'}});
    expect(view.withDividends).toBeTrue();
    expect(view.dividends).toBeUndefined();
    expect(view.resultPercent).toBeCloseTo(10, 6);
    expect(view.indexDividendsHow).toBe('estimated');
  });
});
