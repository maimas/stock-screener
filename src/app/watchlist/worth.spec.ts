import {correctedTo, movedByTrade, settled, withPutIn, worthOn} from "./worth";
import {parsePortfolio, Portfolio} from "./positions";
import {activeOf, addPortfolio, emptyBook, keepingIds, parseBook, reconcile, removePortfolio, stamped, withActive} from "./portfolio-book";

const TODAY = '2026-11-20';
const PRICES: Record<string, number> = {ACME: 120, CORE: 50};
const priceOf = (symbol: string) => PRICES[symbol];
const portfolio = (o: Partial<Portfolio> = {}): Portfolio => ({v: 1, cash: 1000, positions: {ACME: {symbol: 'ACME', shares: 10, price: 100}}, ...o});

describe('worthOn (what a portfolio is worth on a day)', () => {
  it('adds the stocks at the day\'s prices to the cash, with the running total of money put in beside it', () => {
    expect(worthOn(portfolio({putIn: 2500}), priceOf)).toEqual({w: 2200, c: 1000, in: 2500});
    expect(worthOn(portfolio(), priceOf)).withContext('nothing put in since the count began').toEqual({w: 2200, c: 1000, in: 0});
  });

  it('leaves the cash out where none is recorded: not known is not zero', () => {
    expect(worthOn(portfolio({cash: undefined}), priceOf)).toEqual({w: 1200, in: 0});
  });

  it('is not known while one stock has no price: a part would read as a fall', () => {
    expect(worthOn(portfolio({positions: {ACME: {symbol: 'ACME', shares: 1, price: 1}, NONE: {symbol: 'NONE', shares: 1, price: 1}}}), priceOf)).toBe('no-price');
  });

  it('says nothing of a portfolio never used, and that one emptied since is worth nothing', () => {
    expect(worthOn({v: 1, positions: {}}, priceOf)).toBeUndefined();
    expect(worthOn({v: 1, positions: {}, putIn: -1200}, priceOf)).toEqual({w: 0, in: -1200});
  });

  // Alpaca keeps that account: what was put in there is not something the page records.
  it('counts the money set aside for waiting buys on the broker\'s portfolio, and gives no money put in', () => {
    const kept = portfolio({broker: {name: 'alpaca-paper', syncedAt: '2026-11-20T20:00:00Z', setAside: 300}});
    expect(worthOn(kept, priceOf)).toEqual({w: 2500, c: 1000});
  });
});

describe('movedByTrade (money a trade puts in or takes out)', () => {
  const holding = (shares: number, price: number) => ({symbol: 'ACME', shares, price});
  const buy = {symbol: 'ACME', holding: holding(15, 105), cashChange: 0, bought: {shares: 5, price: 115, day: TODAY}};
  const sale = {symbol: 'ACME', shares: 4, price: 110, paid: 100, day: TODAY};

  it('is nothing when the portfolio\'s own cash paid for it or took the money', () => {
    expect(movedByTrade({...buy, cashChange: -575}, -575, priceOf, TODAY)).toEqual({dollars: 0});
    expect(movedByTrade({symbol: 'ACME', cashChange: 440, sale}, 440, priceOf, TODAY)).toEqual({dollars: 0});
  });

  it('is the cost of a purchase of today paid from elsewhere, and what a sale brought when it went elsewhere', () => {
    expect(movedByTrade(buy, 0, priceOf, TODAY)).toEqual({dollars: 575});
    expect(movedByTrade({symbol: 'ACME', cashChange: 0, sale}, 0, priceOf, TODAY)).toEqual({dollars: -440});
  });

  // A stock bought long ago and entered now: its gain until today was not made in the days recorded.
  it('counts a purchase of an earlier day, or of no known day, at today\'s price', () => {
    expect(movedByTrade({...buy, bought: {...buy.bought, day: '2026-03-02'}}, 0, priceOf, TODAY)).toEqual({dollars: 600});
    expect(movedByTrade({...buy, bought: {shares: 5, price: 115}}, 0, priceOf, TODAY)).toEqual({dollars: 600});
    expect(movedByTrade({...buy, bought: {shares: 5, price: 115}}, 0, () => undefined, TODAY)).withContext('without a price, its shares wait for one').toEqual({dollars: 0, waiting: {ACME: 5}});
  });
});

describe('correctedTo (a change that is no trade)', () => {
  it('counts the change of the cash as money put in or taken out', () => {
    expect(correctedTo(portfolio(), portfolio({cash: 1500}), priceOf).putIn).toBe(500);
    expect(correctedTo(portfolio({putIn: 500}), portfolio({putIn: 500, cash: 200}), priceOf).putIn).toBe(-300);
    expect(correctedTo(portfolio({cash: undefined}), portfolio({cash: 50}), priceOf).putIn).withContext('entered for the first time').toBe(50);
  });

  it('counts shares added, corrected or removed at today\'s price, so that no correction looks like a gain or a loss', () => {
    const twelve = portfolio({positions: {ACME: {symbol: 'ACME', shares: 12, price: 90}}});
    expect(correctedTo(portfolio(), twelve, priceOf).putIn).toBe(240);
    expect(correctedTo(portfolio(), portfolio({positions: {}}), priceOf).putIn).toBe(-1200);
    const added = portfolio({positions: {...portfolio().positions, CORE: {symbol: 'CORE', shares: 2, price: 10}}});
    expect(correctedTo(portfolio(), added, priceOf).putIn).toBe(100);
  });

  it('changes nothing when only the price paid is corrected, and counts on from the total before', () => {
    const paid = portfolio({positions: {ACME: {symbol: 'ACME', shares: 10, price: 90}}});
    expect('putIn' in correctedTo(portfolio(), paid, priceOf)).toBeFalse();
    // An imported file brings its own total, or none: the count goes on from what stood here.
    expect(correctedTo(portfolio({putIn: 700}), {...paid, putIn: 9}, priceOf).putIn).toBe(700);
  });
});

// A guess at the price would stay in the total for good: 10 shares paid 100 and worth 300 read as 2,000 gained in a day.
describe('shares that came in while their price was not known', () => {
  const none = () => undefined;
  const imported = correctedTo(portfolio(), portfolio({positions: {...portfolio().positions, NEWS: {symbol: 'NEWS', shares: 10, price: 100}}}), none);
  const at300 = (symbol: string) => symbol === 'NEWS' ? 300 : PRICES[symbol];

  it('wait for a price, and are counted at the first one', () => {
    expect([imported.putIn, imported.toPrice]).toEqual([undefined, {NEWS: 10}]);
    const later = settled(imported, at300);
    expect([later.putIn, 'toPrice' in later]).toEqual([3000, false]);
    expect(settled(imported, priceOf)).withContext('still none: left as it is').toBe(imported);
  });

  it('are in the day\'s total at the day\'s price, so that they read as no gain meanwhile', () => {
    expect(worthOn(imported, at300)).toEqual({w: 1000 + 1200 + 3000, c: 1000, in: 3000});
  });

  it('come out again as they went in when they are removed before a price was known', () => {
    const removed = correctedTo(imported, portfolio(), none);
    expect([removed.putIn, 'toPrice' in removed]).toEqual([undefined, false]);
  });

  it('a stock removed without a price today counts at the last one recorded, which its worth was last kept at', () => {
    const removed = correctedTo(portfolio(), portfolio({positions: {}}), none, () => 110);
    expect(removed.putIn).toBe(-1100);
    expect(correctedTo(portfolio(), portfolio({positions: {}}), none).putIn).withContext('never recorded: nothing to take out').toBeUndefined();
  });

  it('are kept through the book and a file, and odd ones are read as none', () => {
    const book = withActive(emptyBook(), imported);
    expect(activeOf(parseBook(JSON.stringify(book))!).toPrice).toEqual({NEWS: 10});
    expect('toPrice' in parsePortfolio('{"v":1,"positions":{},"toPrice":{"A":"x","B":-1}}')!).toBeFalse();
  });
});

describe('the running total in the saved book', () => {
  it('is kept to the cent, through the book and a file, and an odd one is read as none', () => {
    const p = withPutIn(portfolio(), 0.1 + 0.2);
    expect(p.putIn).toBe(0.3);
    const book = withActive(emptyBook(), p);
    expect(activeOf(parseBook(JSON.stringify(book))!).putIn).toBe(0.3);
    expect('putIn' in parsePortfolio('{"v":1,"positions":{},"putIn":"x"}')!).toBeFalse();
    expect('putIn' in withPutIn(p, -0.3)).withContext('back at nothing').toBeFalse();
  });

  // The browser's own fresh book used to win over it, and the next change wrote that over the total and the ids.
  it('is not taken for an empty book when everything was taken out', () => {
    const emptied = withActive(emptyBook(), {v: 1, positions: {}, putIn: -1200});
    expect(activeOf(reconcile(emptyBook(), emptied).book).putIn).toBe(-1200);
    const deleted = removePortfolio(emptyBook(), 'p1');
    expect(reconcile(emptyBook(), deleted).book.lastId).toBe(1);
    expect(reconcile(emptyBook(), emptyBook()).writeFile).withContext('a fresh one is still empty').toBeFalse();
  });

  // The database did not answer, a portfolio was added and deleted in an empty browser, and the database came back.
  it('never puts a book without content over one with holdings, however late it was saved', () => {
    const saved = stamped(withActive(emptyBook(), portfolio()), new Date('2026-11-01T10:00:00Z'));
    const late = new Date('2026-11-20T10:00:00Z');
    const deleted = stamped(removePortfolio(addPortfolio(emptyBook(), 'Second'), 'p2'), late);
    const emptied = stamped(withActive(emptyBook(), {v: 1, positions: {}, putIn: -5}), late);
    for (const local of [deleted, emptied, stamped(removePortfolio(emptyBook(), 'p1'), late)]) {
      const {book, writeFile, writeBrowser} = reconcile(local, saved);
      expect([activeOf(book).positions, writeFile, writeBrowser]).toEqual([portfolio().positions, false, true]);
      expect(reconcile(saved, local)).withContext('and the other way round').toEqual({book: saved, writeFile: true, writeBrowser: false});
    }
    expect(activeOf(addPortfolio(reconcile(deleted, saved).book, 'New')).id).withContext('its ids stay used').toBe('p3');
  });

  it('takes the later of two emptied books', () => {
    const at = (putIn: number, day: string) => stamped(withActive(emptyBook(), {v: 1, positions: {}, putIn}), new Date(day));
    const early = at(-1, '2026-11-01'), late = at(-2, '2026-11-20');
    expect(reconcile(early, late)).toEqual({book: late, writeFile: false, writeBrowser: true});
    expect(reconcile(late, early)).toEqual({book: late, writeFile: true, writeBrowser: false});
  });

  it('keeps the ids of a book that is replaced as used', () => {
    const two = addPortfolio(emptyBook(), 'Second');
    expect(activeOf(addPortfolio(keepingIds(emptyBook(), two), 'New')).id).toBe('p3');
    expect(keepingIds(two, emptyBook())).withContext('nothing to keep').toBe(two);
  });

  // The days are kept by a portfolio's id: a new portfolio under a deleted one's id would go on with its history.
  it('never gives a new portfolio the id of a deleted one', () => {
    const two = addPortfolio(emptyBook(), 'Second');
    const again = addPortfolio(removePortfolio(two, 'p2'), 'Third');
    expect(again.portfolios.map(it => it.id)).toEqual(['p1', 'p3']);
    const read = parseBook(JSON.stringify(removePortfolio(two, 'p2')))!;
    expect(activeOf(addPortfolio(read, 'Third')).id).withContext('also after a reload').toBe('p3');
    expect(activeOf(removePortfolio(emptyBook(), 'p1')).id).withContext('the fresh one after the last is deleted').toBe('p2');
  });
});
