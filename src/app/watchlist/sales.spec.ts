import {Sale, saleEntryProblem, saleOf, saleRows, salesTotal, withoutSale, withSale} from "./sales";
import {emptyPortfolio, parsePortfolio, Portfolio} from "./positions";
import {emptyBook, parseBook, reconcile, withActive, activeOf} from "./portfolio-book";

const TODAY = '2026-11-20';
const sale = (o: Partial<Sale> = {}): Sale => ({symbol: 'ACME', shares: 4, price: 90, paid: 100, day: '2026-11-10', ...o});

describe('a recorded sale', () => {
  it('keeps the shares, both prices and both days, taken from the holding it was sold from', () => {
    expect(saleOf({symbol: 'ACME', shares: 10, price: 100, day: '2026-10-01'}, 4, 95, '2026-11-10'))
      .toEqual({symbol: 'ACME', shares: 4, price: 95, paid: 100, day: '2026-11-10', bought: '2026-10-01'});
    expect('bought' in saleOf({symbol: 'ACME', shares: 10, price: 100}, 4, 95, '2026-11-10')).toBeFalse();
  });

  it('asks for a price and a day that can be, in words', () => {
    expect(saleEntryProblem(undefined, TODAY, TODAY)).toBe('Enter the price you sold at.');
    expect(saleEntryProblem(0, TODAY, TODAY)).toBe('Enter the price you sold at.');
    expect(saleEntryProblem(90, '', TODAY)).toBe('Enter the day you sold.');
    expect(saleEntryProblem(90, '2026-11-21', TODAY)).toBe('The day you sold cannot be in the future.');
    expect(saleEntryProblem(90, TODAY, TODAY)).toBeUndefined();
  });

  it('is worth its result in dollars and as a share of what the shares sold had cost', () => {
    const [row] = saleRows([sale({bought: '2026-10-01'})]);
    expect([row.result, row.resultPercent, row.daysHeld]).toEqual([-40, -10, 40]);
  });

  it('says no days held without a purchase day, or when the averaged day is after the sale', () => {
    expect(saleRows([sale(), sale({bought: '2026-11-15'})]).map(it => it.daysHeld)).toEqual([undefined, undefined]);
  });

  it('is listed the newest first, and two of one day the last recorded first, each with its place in the record', () => {
    const rows = saleRows([sale({day: '2026-11-10', symbol: 'A'}), sale({day: '2026-11-12', symbol: 'B'}), sale({day: '2026-11-10', symbol: 'C'})]);
    expect(rows.map(it => [it.sale.symbol, it.index])).toEqual([['B', 1], ['C', 2], ['A', 0]]);
  });

  it('is added up with the others: the dollars, what they are of the cost, and how many made money', () => {
    expect(salesTotal([sale(), sale({price: 130, shares: 2})])).toEqual({count: 2, result: 20, resultPercent: 20 / 600 * 100, up: 1});
    expect(salesTotal([])).toBeUndefined();
  });
});

describe('the sales of a portfolio', () => {
  const sold = (): Portfolio => withSale(withSale(emptyPortfolio(), sale()), sale({symbol: 'CORE'}));

  it('grow by one and lose one by its place, without changing the portfolio given', () => {
    const empty = emptyPortfolio(), two = sold();
    expect(empty.sales).toBeUndefined();
    expect(two.sales?.map(it => it.symbol)).toEqual(['ACME', 'CORE']);
    expect(withoutSale(two, 0).sales?.map(it => it.symbol)).toEqual(['CORE']);
    expect(two.sales?.length).toBe(2);
    expect('sales' in withoutSale(withoutSale(two, 0), 0)).withContext('no empty list is left').toBeFalse();
  });

  it('are read back from a file as they were written, and an old file without them is read as before', () => {
    expect(parsePortfolio(JSON.stringify(sold()))).toEqual(sold());
    expect(parsePortfolio('{"v":1,"positions":{}}')).toEqual({v: 1, positions: {}});
  });

  // A sale is a record like a holding: a file with one that cannot be read is refused whole, not read without it.
  it('refuse the file when one of them cannot be read', () => {
    for (const odd of [{shares: 0}, {price: -1}, {paid: undefined}, {day: '10/11/2026'}, {day: '2026-13-45'}, {symbol: ' '}, {bought: 'x'}]) {
      expect(parsePortfolio(JSON.stringify({...emptyPortfolio(), sales: [{...sale(), ...odd}]}))).withContext(JSON.stringify(odd)).toBeUndefined();
    }
    expect(parsePortfolio('{"v":1,"positions":{},"sales":{}}')).toBeUndefined();
  });

  it('stay with the portfolio in the book, through an export and an import', () => {
    const book = withActive(emptyBook(), sold());
    expect(activeOf(book).sales?.length).toBe(2);
    expect(parseBook(JSON.stringify(book, undefined, 2))).toEqual(book);
  });

  // Everything sold and no cash recorded: the book holds no position, and it is not an empty one.
  it('make a book worth keeping when nothing is held any more', () => {
    const book = {...withActive(emptyBook(), sold()), savedAt: '2026-11-20T10:00:00.000Z'};
    expect(reconcile(emptyBook(), book).book).toBe(book);
    expect(reconcile(book, undefined).writeFile).toBeTrue();
  });
});
