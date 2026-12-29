import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {of, throwError} from "rxjs";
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
    const [one, two] = page().watchLists;
    one.symbols = ['AAA', 'BBB'];
    one.dataSource.data = [stock('AAA', 80), stock('BBB', 99)];
    one.state = 'ready';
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
});
