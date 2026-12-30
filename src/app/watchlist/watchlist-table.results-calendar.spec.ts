import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {Subject} from "rxjs";
import {MicrosoftMoneyService, Stock} from "../api/microsoft-money.service";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {ReadingService} from "./reading.service";
import {NamedPortfolio} from "./portfolio-book";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";

describe('WatchlistTableComponent: "Results in the next 4 weeks" on the Watchlist', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;
  let answers: { symbols: string[], reply: Subject<Stock[]> }[];
  const quarters = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120});
  const page = () => fixture.componentInstance;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const block = (): HTMLElement | null => fixture.nativeElement.querySelector('app-results-calendar section');
  const head = () => Array.from(block()?.querySelectorAll('.head > *') ?? []).map(say).join(' ');
  const chips = () => Array.from(block()?.querySelectorAll<HTMLButtonElement>('ul button') ?? []);
  /** Each stock with what is said of who holds it. */
  const held = () => chips().map(it => `${say(it.querySelector('.symbol'))}: ${say(it.querySelector('.held'))}`);

  /** A stock that reports in this many days; without a number its earnings call failed. */
  const stock = (symbol: string, price: number, days?: number): Stock => {
    const it = makeStock({symbol, price, high52: price, quarters, closes: flatCloses(250, price)});
    const now = new Date();
    const at = days === undefined ? undefined : new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12).toISOString();
    it.forecast = (at && {...it.forecast, ExpectedReportDate: at}) as Stock['forecast'];
    return it;
  };
  const portfolio = (id: string, name: string, cash: number, shares: Record<string, number>, more: Partial<NamedPortfolio> = {}): NamedPortfolio => ({
    v: 1, id, name, cash, positions: Object.fromEntries(Object.entries(shares).map(([symbol, count]) => [symbol, {symbol, shares: count, price: 10}])), ...more,
  });
  const hold = (...portfolios: NamedPortfolio[]) => {
    page().book = {v: 2, active: portfolios[0].id, portfolios};
    (page() as unknown as { showBook(): void }).showBook();
    fixture.detectChanges();
  };
  const answer = (symbol: string, stocks: Stock[] | 'fails') => {
    const [{reply}] = answers.splice(answers.findIndex(it => it.symbols.includes(symbol)), 1);
    if (stocks === 'fails') {
      reply.error(new Error('no answer'));
    } else {
      reply.next(stocks);
      reply.complete();
    }
    fixture.detectChanges();
  };
  const load = () => {
    page().shownLists.forEach(list => page().loadList(list));
    fixture.detectChanges();
  };

  /** The page with these lists of the reader's, all on their way. */
  function open(...lists: string[][]): void {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: new FakeClaudeViews()}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    answers = [];
    spyOn(console, 'warn');
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    page().watchLists = page().watchLists.slice(0, lists.length);
    page().watchLists.forEach((list, i) => list.symbols = lists[i]);
    page().shownLists = page().watchLists;
    page().pending = 0;   // the page's own first requests, which nothing answers here
    page().calendar = undefined;
    spyOn(TestBed.inject(MicrosoftMoneyService), 'getStocks').and.callFake((symbols: string[]) => {
      const reply = new Subject<Stock[]>();
      answers.push({symbols, reply});
      return reply;
    });
    load();
  }

  afterEach(() => localStorage.clear());

  it('claims nothing until every list has answered, then stands above "Dip candidates"', () => {
    open(['AAA'], ['BBB']);
    expect(head()).toBe('Results in the next 4 weeks Checking your stocks…');
    answer('AAA', [stock('AAA', 100, 40)]);
    expect(head()).withContext('BBB is on its way').toBe('Results in the next 4 weeks Checking your stocks…');
    answer('BBB', [stock('BBB', 100, 40)]);
    expect(head()).toBe('Results in the next 4 weeks Context None expected.');
    const dips = fixture.nativeElement.querySelector('app-dip-candidates') as HTMLElement;
    expect(block()!.compareDocumentPosition(dips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const changed = fixture.nativeElement.querySelector('app-what-changed') as HTMLElement;
    expect(block()!.compareDocumentPosition(changed) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('keeps what it said while the lists load again, without a stock that has left them', () => {
    open(['AAA', 'BBB'], ['CCC']);
    answer('AAA', [stock('AAA', 100, 5), stock('BBB', 100, 6)]);
    answer('CCC', [stock('CCC', 100, 7)]);
    expect(held()).toEqual(['AAA: not held', 'BBB: not held', 'CCC: not held']);
    load();
    expect(held().length).toBe(3);
    page().shownLists[0].symbols = ['BBB'];
    (page() as unknown as { refreshSummary(): void }).refreshSummary();
    fixture.detectChanges();
    expect(held()).toEqual(['BBB: not held', 'CCC: not held']);
  });

  it('has a stock that is held and in none of the lists, once its own load has answered', () => {
    open(['AAA']);
    answer('AAA', [stock('AAA', 100, 9)]);
    hold(portfolio('p1', 'Savings', 500, {OUT: 5}));
    answer('OUT', [stock('OUT', 100, 3)]);
    expect(held()).toEqual(['OUT: 50.0% of Savings', 'AAA: not held']);
  });

  it('follows the portfolios: a purchase, a sale, and one share for each portfolio, never added', () => {
    open(['AAA']);
    answer('AAA', [stock('AAA', 100, 9)]);
    hold(portfolio('p1', 'Savings', 900, {AAA: 1}), portfolio('p2', 'Brokerage', 0, {}));
    expect(held()).toEqual(['AAA: 10.0% of Savings']);
    hold(portfolio('p1', 'Savings', 900, {AAA: 1}), portfolio('p2', 'Brokerage', 600, {AAA: 4}));
    expect(held()).toEqual(['AAA: 10.0% of Savings, 40.0% of Brokerage']);
    // The tab chosen changes neither the shares nor their order.
    page().book = {...page().book, active: 'p2'};
    (page() as unknown as { showBook(): void }).showBook();
    fixture.detectChanges();
    expect(held()).toEqual(['AAA: 10.0% of Savings, 40.0% of Brokerage']);
    page().removePosition('AAA');
    fixture.detectChanges();
    expect(held()).toEqual(['AAA: 10.0% of Savings']);
  });

  it('names a holding of the practice account only as that', () => {
    open(['AAA']);
    answer('AAA', [stock('AAA', 100, 9)]);
    hold(portfolio('p1', 'Savings', 900, {}), portfolio('alpaca-paper', 'Alpaca', 200, {AAA: 1}, {
      broker: {name: 'alpaca-paper', syncedAt: '2026-11-20T20:05:00.000Z', setAside: 200},
    } as Partial<NamedPortfolio>));
    expect(held()).toEqual(['AAA: 20.0% of Alpaca (practice)']);
  });

  it('names a stock whose earnings data did not come as not checked, and never says that none is expected', () => {
    open(['AAA', 'BBB']);
    answer('AAA', [stock('AAA', 100), stock('BBB', 100, 40)]);
    expect(head()).toContain('None found among the stocks checked. AAA could not be checked today.');
  });

  it('takes the day of a stock of two lists from the list whose earnings data came', () => {
    open(['AAA'], ['AAA', 'BBB']);
    answer('AAA', [stock('AAA', 100, 9)]);
    answer('BBB', [stock('AAA', 100), stock('BBB', 100, 40)]);
    expect(held()).toEqual(['AAA: not held']);
    expect(head()).not.toContain('could not be checked');
  });

  it('names a stock whose quote never came, and gives its portfolio no shares', () => {
    open(['AAA', 'BBB']);
    hold(portfolio('p1', 'Savings', 0, {AAA: 1, BBB: 1}));
    answer('AAA', [stock('AAA', 100, 9)]);
    expect(held()).withContext('not 100%').toEqual(['AAA: held in Savings, share not known']);
    expect(head()).toContain('BBB could not be checked today.');
  });

  it('says so when no list could be loaded, and claims nothing else', () => {
    open(['AAA'], ['BBB']);
    answer('AAA', 'fails');
    answer('BBB', 'fails');
    expect(head()).toBe('Results in the next 4 weeks AAA and BBB could not be checked today.');
  });

  it('opens a stock\'s details in its own list', () => {
    open(['AAA']);
    answer('AAA', [stock('AAA', 100, 9)]);
    const opened = spyOn(page(), 'showStock');
    chips()[0].click();
    expect(opened).toHaveBeenCalledOnceWith('AAA');
  });
});
