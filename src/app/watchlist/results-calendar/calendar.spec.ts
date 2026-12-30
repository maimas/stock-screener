import {Stock} from "../../api/microsoft-money.service";
import {portfolioView} from "../portfolio-view";
import {Portfolio} from "../positions";
import {makeStock, reportedQuarters} from "../testing/fixtures";
import {CalendarPortfolio, countText, namesNote, resultsCalendar, ResultsCalendar, shareText, tipOf, whenOf, withOnly} from "./calendar";

// Wednesday Dec 30 2026, 10:00 where the test runs. Report days are at local noon, so they are that day in any time zone.
const NOW = new Date(2026, 11, 30, 10);
const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).toISOString();
const quarters = reportedQuarters(4);

/** A stock with this next report day; `null`: earnings data without a day, `undefined`: no earnings data. */
function stockOf(symbol: string, price: number | undefined, reports?: string | null): Stock {
  const stock = makeStock({symbol, price, quarters});
  if (price === undefined) {
    delete (stock.quote as Partial<Stock['quote']>).price;
  }
  stock.forecast = (reports === undefined ? undefined : {...stock.forecast, ExpectedReportDate: reports ?? undefined}) as Stock['forecast'];
  return stock;
}

const fund = (symbol: string, price?: number) => {
  const stock = stockOf(symbol, price);
  Object.assign(stock.quote, {securityType: 'ETF', displayName: `${symbol} Trust`});
  return stock;
};

type Account = { name: string, practice?: boolean, cash?: number, setAside?: number, holds: Record<string, number> };

/** The calendar as the page works it out: the shares are those of the portfolios' own views. */
function calendarOf(list: Stock[], accounts: Account[] = [], more: string[] = [], now = NOW): ResultsCalendar {
  const stocks = new Map(list.map(it => [it.quote.symbol, it]));
  const portfolios: CalendarPortfolio[] = accounts.map(it => {
    const portfolio = {
      v: 1, cash: it.cash, ...(it.setAside ? {broker: {name: 'alpaca-paper', syncedAt: '', setAside: it.setAside}} : {}),
      positions: Object.fromEntries(Object.entries(it.holds).map(([symbol, shares]) => [symbol, {symbol, shares, price: 1}])),
    } as unknown as Portfolio;
    return {name: it.name, practice: !!it.practice, rows: portfolioView(portfolio, stocks, {today: '2026-12-30', now}).rows};
  });
  return resultsCalendar({symbols: [...stocks.keys(), ...more], stocks, portfolios, now});
}

const said = (calendar: ResultsCalendar) =>
  calendar.due.map(it => `${it.symbol} ${whenOf(it)} · ${it.shares.map(shareText).join(', ') || 'not held'}`);

describe('resultsCalendar', () => {
  const JPM = stockOf('JPM', 300, noon(2027, 1, 14)), DAL = stockOf('DAL', 50, noon(2027, 1, 12));
  const SAVINGS = {name: 'Savings', cash: 5000, holds: {JPM: 10, DAL: 40}}, BROKERAGE = {name: 'Brokerage', holds: {JPM: 5, SPY: 10}};

  it('A: gives each portfolio its own share, soonest first, and leaves the fund out', () => {
    const calendar = calendarOf([JPM, DAL, fund('SPY', 600)], [SAVINGS, BROKERAGE]);
    expect(said(calendar)).toEqual([
      'DAL Jan 12, in 13 days · 20.0% of Savings', 'JPM Jan 14, in 15 days · 30.0% of Savings, 20.0% of Brokerage',
    ]);
    expect([calendar.unchecked, calendar.undated, calendar.later]).toEqual([[], [], []]);
  });

  it('B: a holding without a price, a fund too, makes the shares of its portfolio unknown and no other', () => {
    const calendar = calendarOf([JPM, DAL, fund('SPY')], [SAVINGS, BROKERAGE]);
    expect(said(calendar)[1]).toBe('JPM Jan 14, in 15 days · 30.0% of Savings, held in Brokerage, share not known');
    expect(tipOf(calendar.due[1])).toBe('Results expected Thu, Jan 14. The price can move sharply around then, up or down, and the mark ' +
      'may change afterwards. A holding in Brokerage has no price, so no share of Brokerage can be worked out.');
    expect(tipOf(calendar.due[0])).not.toContain('worked out');
  });

  it('B: a stock without a price of its own keeps its row', () => {
    expect(said(calendarOf([stockOf('DAL', undefined, noon(2027, 1, 12))], [{name: 'Savings', cash: 100, holds: {DAL: 1}}])))
      .toEqual(['DAL Jan 12, in 13 days · held in Savings, share not known']);
  });

  it('C: counts the money set aside for waiting orders into the total', () => {
    const calendar = calendarOf([stockOf('BAC', 50, noon(2027, 1, 15))], [{name: 'Alpaca (practice)', practice: true, cash: 3000, setAside: 1000, holds: {BAC: 20}}]);
    expect(said(calendar)).toEqual(['BAC Jan 15, in 16 days · 20.0% of Alpaca (practice)']);
  });

  it('C: takes day 0 to day 28, and tells a later day from one not known and from one not checked', () => {
    const calendar = calendarOf([
      stockOf('TODAY', 1, noon(2026, 12, 30)), stockOf('NEXT', 1, noon(2026, 12, 31)), stockOf('LAST', 1, noon(2027, 1, 27)), stockOf('OUT', 1, noon(2027, 1, 28)),
      stockOf('PAST', 1, noon(2026, 12, 29)), stockOf('OLD', 1, noon(2026, 12, 17)), stockOf('BLANK', 1, null), stockOf('WORD', 1, 'soon'),
      stockOf('NONE', 1),
    ], [], ['GONE']);
    expect(said(calendar)).toEqual(['TODAY Dec 30, today · not held', 'NEXT Dec 31, tomorrow · not held', 'LAST Jan 27, in 28 days · not held']);
    expect(calendar.later).toEqual(['OUT']);
    expect(calendar.undated).toEqual(['BLANK', 'OLD', 'PAST', 'WORD']);
    expect(calendar.unchecked).toEqual(['GONE', 'NONE']);
  });

  it('goes by calendar days, late in the evening too', () => {
    const late = new Date(2026, 11, 30, 23, 50);
    expect(said(calendarOf([stockOf('A', 1, noon(2026, 12, 31)), stockOf('B', 1, noon(2027, 1, 28))], [], [], late))).toEqual(['A Dec 31, tomorrow · not held']);
  });

  it('lists a stock of two lists once, and stocks of one day A to Z', () => {
    const day = noon(2027, 1, 12);
    const calendar = calendarOf([stockOf('ZZ', 1, day), stockOf('AA', 1, day)], [], ['ZZ', 'AA', 'GONE', 'GONE']);
    expect(calendar.due.map(it => it.symbol)).toEqual(['AA', 'ZZ']);
    expect(calendar.unchecked).toEqual(['GONE']);
  });

  it('says a very small share as under 0.1%, never as 0.0%', () => {
    const of = (cash: number) => said(calendarOf([stockOf('A', 1, noon(2027, 1, 12))], [{name: 'Savings', cash, holds: {A: 1}}]))[0];
    expect(of(9999)).toContain('under 0.1% of Savings');
    expect(of(1799)).toContain('0.1% of Savings');
    expect(of(1799)).not.toContain('under');
  });

  it('says that a share cannot be worked out when the portfolio comes to nothing or less, never 0%', () => {
    const {due: [it]} = calendarOf([stockOf('A', 1, noon(2027, 1, 12))], [{name: 'Savings', cash: -5, holds: {A: 5}}]);
    expect(it.shares.map(shareText)).toEqual(['held in Savings, share not known']);
    expect(tipOf(it)).toMatch(/afterwards\. No share of Savings can be worked out\.$/);
  });

  it('takes a holding of no shares for not held', () => {
    expect(said(calendarOf([stockOf('A', 1, noon(2027, 1, 12))], [{name: 'Savings', cash: 5, holds: {A: 0}}]))[0]).toContain('not held');
  });

  it('names the practice account as one, once', () => {
    const shares = calendarOf([stockOf('A', 1, noon(2027, 1, 12))], [
      {name: 'Alpaca', practice: true, cash: 1, holds: {A: 1}}, {name: 'My Practice', practice: true, cash: 1, holds: {A: 1}},
    ]).due[0].shares;
    expect(shares.map(shareText)).toEqual(['50.0% of Alpaca (practice)', '50.0% of My Practice']);
  });

  it('counts what is held, and what is held in the practice account only apart from it', () => {
    const day = noon(2027, 1, 12), three = [stockOf('A', 1, day), stockOf('B', 1, day), stockOf('C', 1, day)];
    const count = (...accounts: Account[]) => countText(calendarOf(three, accounts).due);
    const practice = (holds: Record<string, number>) => ({name: 'Alpaca', practice: true, holds});
    expect(count()).toBe('3 stocks, none you hold');
    expect(count({name: 'Savings', holds: {A: 1, B: 1}})).toBe('3 stocks, 2 you hold');
    expect(count({name: 'Savings', holds: {A: 1}}, practice({A: 1, B: 1}))).toBe('3 stocks, 1 you hold, 1 in practice only');
    expect(count(practice({B: 1}))).toBe('3 stocks, none you hold, 1 in practice only');
  });

  it('keeps only the stocks still on the page', () => {
    const calendar: ResultsCalendar = {
      due: ['A', 'B'].map(symbol => ({symbol, day: '2027-01-12', days: 13, shares: []})), later: ['C', 'D'], undated: ['E', 'F'], unchecked: ['G', 'H'],
    };
    const left = withOnly(calendar, ['B', 'D', 'F', 'H'], []);
    expect([left.due.map(it => it.symbol), left.later, left.undated, left.unchecked]).toEqual([['B'], ['D'], ['F'], ['H']]);
  });

  it('names up to four stocks without a day, then three and how many more', () => {
    expect(namesNote([])).toBe('');
    expect(namesNote(['NKE'])).toBe('No next date known: NKE.');
    expect(namesNote(['A', 'B', 'C', 'D'])).toBe('No next date known: A, B, C, D.');
    expect(namesNote(['A', 'B', 'C', 'D', 'E'])).toBe('No next date known: A, B, C and 2 more.');
  });
});
