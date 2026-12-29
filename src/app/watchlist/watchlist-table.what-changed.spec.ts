import {ComponentFixture, fakeAsync, flush, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {of, Subject, throwError} from "rxjs";
import {MicrosoftMoneyService, Stock} from "../api/microsoft-money.service";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {chartOf, flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";
import {Snap} from "./snapshot-log";

describe('WatchlistTableComponent: "What changed" at the top of the Watchlist', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;
  const quarters = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120});
  const page = () => fixture.componentInstance;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const block = (): HTMLElement | null => fixture.nativeElement.querySelector('app-what-changed section');
  const chips = () => Array.from(block()?.querySelectorAll<HTMLButtonElement>('ul button') ?? []);
  /** Days by the clock, well clear of midnight in any time zone: the last session is two days ago. */
  const daysAgo = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(it => String(it).padStart(2, '0')).join('-');
  };
  const stock = (symbol: string, price: number): Stock => {
    const it = makeStock({symbol, price, high52: 100, quarters});
    it.chart = chartOf(flatCloses(250, price), {endDay: `${daysAgo(2)}T05:00:00Z`});
    return it;
  };
  const refresh = () => {
    (page() as unknown as { refreshSummary(): void }).refreshSummary();
    fixture.detectChanges();
  };
  const marks = (of: Record<string, Snap['v']>) =>
    Object.fromEntries(Object.entries(of).map(([symbol, v]) => [symbol, {p: 100, v}]));

  function start(before: Record<string, Snap['v']> | undefined): void {
    localStorage.clear();
    if (before) {
      localStorage.setItem('watchlist.log.v1', JSON.stringify({v: 1, days: {[daysAgo(5)]: {s: marks(before)}}}));
    }
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: new FakeClaudeViews()}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    page().pending = 0;   // the page's own first requests, which nothing answers here
    const [one, two] = page().watchLists;
    one.symbols = ['AAA', 'BBB'];
    one.dataSource.data = [stock('AAA', 80), stock('BBB', 99)];
    one.state = 'ready';
    one.readAt = new Date();
    two.symbols = ['CCC'];
    two.dataSource.data = [];
    two.state = 'loading';
    page().shownLists = [one, two];
    refresh();
  }

  function finishSecond(): void {
    const [, two] = page().shownLists;
    two.dataSource.data = [stock('CCC', 99)];
    two.state = 'ready';
    two.readAt = new Date();
    refresh();
  }

  afterEach(() => localStorage.clear());

  it('waits for the first load of every list, then says what changed once, above "Dip candidates"', () => {
    start({AAA: 'W', BBB: 'D', CCC: 'W'});
    expect(block()).withContext('a list is still loading').toBeNull();
    finishSecond();
    expect(chips().map(say)).toEqual(['AAA now DIP BUY, open details', 'BBB was DIP BUY, now WATCH, open details']);
    const dips = fixture.nativeElement.querySelector('app-dip-candidates') as HTMLElement;
    expect(block()!.compareDocumentPosition(dips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(say(dips)).not.toContain('New today');
  });

  it('shows nothing on a quiet day, and nothing without an earlier day', () => {
    start({AAA: 'D', BBB: 'W', CCC: 'W'});
    finishSecond();
    expect(block()).toBeNull();
    TestBed.resetTestingModule();
    start(undefined);
    finishSecond();
    expect(block()).toBeNull();
  });

  it('says it too when the last list to answer failed, and names its lost DIP BUY as not checked', () => {
    start({AAA: 'W', BBB: 'W', CCC: 'D'});
    spyOn(TestBed.inject(MicrosoftMoneyService), 'getStocks').and.returnValue(throwError(() => new Error('no answer')));
    spyOn(console, 'warn');
    page().loadList(page().shownLists[1]);
    fixture.detectChanges();
    expect(chips().map(say)).toEqual(['AAA now DIP BUY, open details']);
    expect(say(block())).toContain('CCC could not be checked today.');
  });

  it('says it too when the last list to answer had no stock in its answer', () => {
    start({AAA: 'W', BBB: 'W', CCC: 'D'});
    spyOn(TestBed.inject(MicrosoftMoneyService), 'getStocks').and.returnValue(of([]));
    page().loadList(page().shownLists[1]);
    fixture.detectChanges();
    expect(chips().map(say)).toEqual(['AAA now DIP BUY, open details']);
  });

  it('stays while a list loads again, without a stock that has left the lists', () => {
    start({AAA: 'W', BBB: 'D', CCC: 'W'});
    finishSecond();
    const [one, two] = page().shownLists;
    two.dataSource.data = [];
    two.state = 'loading';
    refresh();
    expect(chips().length).toBe(2);
    one.symbols = ['BBB'];
    one.dataSource.data = one.dataSource.data.filter(it => it.quote.symbol === 'BBB');
    refresh();
    expect(chips().map(say)).toEqual(['BBB was DIP BUY, now WATCH, open details']);
  });

  it('opens a stock\'s details in its own list', () => {
    start({AAA: 'W', BBB: 'W', CCC: 'W'});
    finishSecond();
    const opened = spyOn(page(), 'showStock');
    chips()[0].click();
    expect(opened).toHaveBeenCalledOnceWith('AAA');
  });

  // The loads as the page makes them, on a clock of our own: Monday Dec 28 2026, after Thursday the 24th.
  describe('through its loads', () => {
    let answers: { symbols: string[], reply: Subject<Stock[]> }[];

    /** Its closes end on these days, the last of them its price now. */
    const priced = (symbol: string, price: number, closes: number[]): Stock => {
      const it = makeStock({symbol, price, high52: 100, quarters});
      const old = chartOf(flatCloses(250, closes[0]), {endDay: '2026-12-23T05:00:00Z'});
      const days = ['2026-12-24', '2026-12-28'].slice(0, closes.length).map(day => `${day}T05:00:00Z`);
      it.chart = {...old, prices: [...old.prices, ...closes], timeStamps: [...old.timeStamps, ...days]};
      return it;
    };
    const at = (time: string) => jasmine.clock().mockDate(new Date(time));
    const answer = (symbol: string, stocks: Stock[] | 'fails') => {
      const index = answers.findIndex(it => it.symbols.includes(symbol));
      const [{reply}] = answers.splice(index, 1);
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

    /** Two lists of the reader's, neither loaded yet. */
    function open(first: string[], second: string[], before: Record<string, Snap['v']>): void {
      start(undefined);
      answers = [];
      spyOn(console, 'warn');
      spyOn(TestBed.inject(MicrosoftMoneyService), 'getStocks').and.callFake((symbols: string[]) => {
        const reply = new Subject<Stock[]>();
        answers.push({symbols, reply});
        return reply;
      });
      (page() as unknown as { log: unknown }).log = {v: 1, days: {'2026-12-24': {s: marks(before)}}};
      [first, second].forEach((symbols, i) => {
        const list = page().shownLists[i];
        list.symbols = symbols;
        list.dataSource.data = [];
        list.state = undefined;
      });
      load();
    }

    it('says of when the prices were read, not of when the page looks at them again', fakeAsync(() => {
      at('2026-12-28T16:00:00Z');
      open(['AAA'], ['BBB'], {AAA: 'W', BBB: 'W'});
      answer('AAA', [priced('AAA', 80, [100, 80])]);
      answer('BBB', [priced('BBB', 99, [99, 99])]);
      expect(say(block())).toContain('since Dec 24, prices so far today');
      at('2026-12-28T22:00:00Z');
      refresh();
      expect(say(block())).withContext('17:00 in New York').toContain('prices so far today');
      at('2026-12-29T13:00:00Z');
      refresh();
      expect(say(block())).withContext('the next morning').toContain('prices during Dec 28, before its close');
      load();
      answer('AAA', [priced('AAA', 80, [100, 80])]);
      answer('BBB', 'fails');
      expect(say(block())).withContext('one list still has the older prices').toContain('before its close');
      load();
      answer('BBB', [priced('BBB', 99, [99, 99])]);
      answer('AAA', [priced('AAA', 80, [100, 80])]);
      expect(say(block())).toContain('prices at the close on Dec 28');
      flush();
    }));

    it('keeps the moment of the rows a list keeps when it is edited', fakeAsync(() => {
      at('2026-12-28T16:00:00Z');
      open(['AAA', 'BBB'], ['CCC'], {AAA: 'W', BBB: 'W', CCC: 'W'});
      answer('AAA', [priced('AAA', 80, [100, 80]), priced('BBB', 99, [99, 99])]);
      answer('CCC', [priced('CCC', 99, [99, 99])]);
      at('2026-12-28T22:00:00Z');
      const inside = page() as unknown as { listBook: { lists: { symbols: string[] }[] }, watchLists: unknown[], applyLists(): void };
      const [first] = page().shownLists;
      inside.listBook = {...inside.listBook, lists: [{...first, symbols: ['AAA']} as never]};
      inside.applyLists();
      fixture.detectChanges();
      expect(chips().map(say)).toEqual(['AAA now DIP BUY, price −20%, open details']);
      expect(say(block())).toContain('prices so far today');
      flush();
    }));

    it('reads a stock of two lists from the list that was read last', fakeAsync(() => {
      at('2026-12-28T16:00:00Z');
      open(['AAA', 'BBB'], ['AAA', 'CCC'], {AAA: 'W', BBB: 'W', CCC: 'W'});
      const load1 = () => answer('BBB', [priced('AAA', 80, [100, 80]), priced('BBB', 80, [100, 80])]);
      load1();
      answer('CCC', [priced('AAA', 99, [99, 99]), priced('CCC', 99, [99, 99])]);
      at('2026-12-28T17:00:00Z');
      load();
      load1();
      answer('CCC', 'fails');
      expect(chips().map(say)).toEqual([
        'AAA now DIP BUY, price −20%, open details', 'BBB now DIP BUY, price −20%, open details',
      ]);
      flush();
    }));

    it('does so too when it is the first of the two that failed to load again', fakeAsync(() => {
      at('2026-12-28T16:00:00Z');
      open(['AAA', 'BBB'], ['AAA', 'CCC'], {AAA: 'W', BBB: 'W', CCC: 'W'});
      answer('BBB', [priced('AAA', 99, [99, 99]), priced('BBB', 99, [99, 99])]);
      const second = () => answer('CCC', [priced('AAA', 80, [100, 80]), priced('CCC', 99, [99, 99])]);
      second();
      at('2026-12-28T17:00:00Z');
      load();
      answer('BBB', 'fails');
      second();
      expect(chips().map(say)).toEqual(['AAA now DIP BUY, price −20%, open details']);
      flush();
    }));

    it('keeps what it said while lists load again, until the last answer, whatever that is', fakeAsync(() => {
      const first = () => answer('AAA', [priced('AAA', 80, [100, 80])]), second = () => answer('BBB', [priced('BBB', 80, [100, 80])]);
      at('2026-12-28T16:00:00Z');
      open(['AAA'], ['BBB'], {AAA: 'W', BBB: 'D'});
      first();
      second();
      const before = say(block());
      expect(chips().length).toBe(2);
      at('2026-12-29T16:00:00Z');
      const next = (symbol: string) => {
        const it = priced(symbol, 80, [100, 80]);
        it.chart = {...it.chart!, prices: [...it.chart!.prices, 80], timeStamps: [...it.chart!.timeStamps, '2026-12-29T05:00:00Z']};
        return it;
      };
      (page() as unknown as { log: unknown }).log = {v: 1, days: {'2026-12-28': {s: marks({AAA: 'W', BBB: 'D'})}}};
      load();
      answer('AAA', [next('AAA')]);
      expect(say(block())).withContext('BBB is on its way').toBe(before);
      answer('BBB', 'fails');
      expect(say(block())).withContext('the last answer is a failure').toContain('BBB could not be checked today.');
      load();
      answer('BBB', [next('BBB')]);
      const [, two] = page().shownLists;
      page().shownLists[0].symbols = ['AAA'];   // edited meanwhile: its answer is dropped
      answer('AAA', [next('AAA')]);
      expect(say(block())).withContext('the last answer is dropped').not.toContain('could not be checked');
      expect(two.state).toBe('ready');
      flush();
    }));
  });
});
