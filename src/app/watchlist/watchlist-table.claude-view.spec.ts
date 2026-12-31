import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule, HttpTestingController} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {By} from "@angular/platform-browser";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeAskComponent} from "./claude-ask/claude-ask.component";
import {ClaudeViewCellComponent} from "./cells/claude-view/claude-view-cell.component";
import {ClaudeViewService} from "./claude-view.service";
import {RECORD_POINTER, VIEW_HEADING, VIEW_HELP} from "./claude-view";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews, keptView} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";

// The owner of the page asked for the details of a stock "summarized by AI and added to a column as an AI suggestion
// to act on the stock", and chose one button for the whole list. On the Watchlist every list of the reader's own has
// that button, and its table a column "AI · not tested".
describe("WatchlistTableComponent: Claude's view of the stocks of a list", () => {
  let views: FakeClaudeViews;
  let fixture: ComponentFixture<WatchlistTableComponent>;

  const stock = (symbol: string) => makeStock({
    symbol, price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80),
  });

  beforeEach(() => {
    localStorage.clear();
    views = new FakeClaudeViews();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: views}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    // The first of the reader's lists with two stocks loaded, and the list of what is held outside every list with one.
    const page = fixture.componentInstance, first = page.watchLists[0];
    first.dataSource.data = [stock('ABCD'), stock('EFGH')];
    first.state = 'ready';
    page.heldOutside.symbols = ['HELD'];
    page.heldOutside.dataSource.data = [stock('HELD')];
    page.heldOutside.state = 'ready';
    page.shownLists = [...page.watchLists, page.heldOutside];
    fixture.detectChanges();
  });

  const page = () => fixture.componentInstance;
  /** What the database's daily log answers. */
  const logged = (days: object) => {
    TestBed.inject(HttpTestingController).match(it => it.url === '/store/log' && it.method === 'GET')
      .forEach(it => it.flush({store: 'watchlist', value: {v: 1, days}}));
    fixture.detectChanges();
  };
  /** The database's daily log cannot be read: no answer, or a record that is damaged. */
  const logFails = (how: 'no answer' | 'damaged') => {
    TestBed.inject(HttpTestingController).match(it => it.url === '/store/log' && it.method === 'GET')
      .forEach(it => how === 'damaged' ? it.flush({store: 'watchlist', value: null, damaged: true}) :
        it.flush('no database', {status: 503, statusText: 'Service Unavailable'}));
    fixture.detectChanges();
  };
  const lists = (): HTMLElement[] => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.lists > section.list'));
  const listOf = (title: string): HTMLElement => lists().find(it => it.querySelector('h3')?.textContent?.trim() === title)!;
  const headings = (list: HTMLElement): string[] =>
    Array.from(list.querySelectorAll('th')).map(it => (it.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);

  it('puts the button in the head of a list of the reader\'s own, with the stocks of that list', () => {
    const first = listOf(page().watchLists[0].title);
    expect(first.querySelector('app-claude-ask button')!.textContent!.trim()).toBe('Ask AI about these 2');
    const asks = fixture.debugElement.queryAll(By.directive(ClaudeAskComponent));
    expect(asks.length).withContext('one for the one list that is loaded').toBe(1);
    expect((asks[0].componentInstance as ClaudeAskComponent).stocks.map(it => it.quote!.symbol)).toEqual(['ABCD', 'EFGH']);
  });

  // The owner: "claude needs to factor also the same group stocks so compare". The button is handed the page's groups.
  it('hands the button the page\'s groups of stocks that move together, so that Claude can compare them after the list', () => {
    const ask = fixture.debugElement.query(By.directive(ClaudeAskComponent)).componentInstance as ClaudeAskComponent;
    expect(ask.tied).toBe(page().tied);
    page().tied = {groups: [{letter: 'A', index: 0, symbols: ['ABCD', 'EFGH'], level: 0.7, sector: ''}], alone: [], unknown: []};
    fixture.detectChanges();
    expect(ask.tied.groups.map(it => it.letter)).toEqual(['A']);
  });

  it('has no button for the stocks held outside every list: asking about that list would send out what is owned', () => {
    const held = listOf(page().heldOutside.title);
    expect(held).withContext('the list is on the page').toBeTruthy();
    expect(held.querySelector('app-claude-ask')).toBeNull();
  });

  // The owner: "Move "Claude · not tested" as a column next to Mark · dropped". It stood last, after the tested columns.
  it('shows the column in the short view of the table, right after the mark, one way in every table', () => {
    page().setView('decision');
    fixture.detectChanges();
    const shown = headings(listOf(page().watchLists[0].title));
    expect(shown[shown.indexOf('Mark · dropped') + 1]).withContext('the column after "Mark · dropped"').toBe(VIEW_HEADING);
    const cells = fixture.debugElement.queryAll(By.directive(ClaudeViewCellComponent)).map(it => it.componentInstance as ClaudeViewCellComponent);
    expect(cells.length).toBe(3);
    // A review (2026-11-28): the column read one way in the top table and another in the lists. The cell holds its
    // place and its few words of why in both, and shows the why where the box is wide (its own styles).
    expect(cells.some(it => it.compact)).toBeFalse();
    expect(cells.map(it => it.symbol).sort()).toEqual(['ABCD', 'EFGH', 'HELD']);
    expect(cells.every(it => it.today === page().today)).toBeTrue();
  });

  it('shows it among all the columns too, with the short reason', () => {
    page().setView('all');
    fixture.detectChanges();
    expect(headings(listOf(page().watchLists[0].title))).toContain(VIEW_HEADING);
    const cells = fixture.debugElement.queryAll(By.directive(ClaudeViewCellComponent)).map(it => it.componentInstance as ClaudeViewCellComponent);
    expect(cells.some(it => it.compact)).toBeFalse();
  });

  // The record stood here too, with other numbers than the table's would have been (roadmap 7).
  it('says on the heading what the column is, that it is not tested, and where its past results are once they are shown', () => {
    logged({});
    const column = page().tableDefinition.find(it => it.columnName === 'claudeView')!;
    expect(column.columnDisplayName).toBe('AI · not tested');
    expect(column.columnTooltip).toBe(VIEW_HELP);
    views.knows({views: {ABCD: {'2020-01-06': keptView('WAIT')}}});
    expect(page().tableDefinition.find(it => it.columnName === 'claudeView')!.columnTooltip).toBe(`${VIEW_HELP}\n\n${RECORD_POINTER}`);
  });

  // Roadmap 7: "When the AI said buy some, wait or avoid, how did those stocks do afterwards, next to the market?"
  describe('"How the AI\'s views turned out"', () => {
    const box = () => (fixture.nativeElement as HTMLElement).querySelector('app-ai-record section');
    const text = () => (box()?.textContent ?? '').replace(/\s+/g, ' ');
    const on = (days: number) => {
      const day = new Date(`${page().today}T12:00:00Z`);
      day.setUTCDate(day.getUTCDate() + days);
      return day.toISOString().slice(0, 10);
    };

    it('waits for the daily log of the database, and is not there while no view is kept', () => {
      views.knows({views: {ABCD: {[page().today]: keptView('WAIT')}}});
      fixture.detectChanges();
      expect(box()).withContext('this browser\'s copy may lack days').toBeNull();
      logged({});
      expect(text()).toContain('Too early: the first view can be judged from');
      views.knows({views: {}});
      fixture.detectChanges();
      expect(box()).toBeNull();
    });

    it('counts a view by the prices of the log four weeks apart, and stands between the marks and the lists', () => {
      logged({[on(-40)]: {spy: 100, s: {ABCD: {p: 50, v: '-'}}}, [on(-12)]: {spy: 101, s: {ABCD: {p: 55, v: '-'}}}});
      views.knows({views: {ABCD: {[on(-40)]: keptView('WAIT')}, GONE: {[on(-40)]: keptView('AVOID')}}});
      fixture.detectChanges();
      expect(text()).toContain('Too early: Buy some 0 of 10 views, Wait 1 of 10, Avoid 0 of 10');
      expect(text()).toContain('1 could not be judged');
    });

    const LOG_UNREAD = 'The daily price log could not be read, so no view can be judged.';
    const oldView = () => {
      views.knows({views: {ABCD: {[on(-40)]: keptView('WAIT')}}});
      fixture.detectChanges();
    };

    // A review of roadmap 7: a log that could not be read was judged by as if it were read, and "empty" was said of it.
    (['no answer', 'damaged'] as const).forEach(how => it(`judges nothing by a log that could not be read (${how}), and reads it again when asked`, () => {
      oldView();
      logFails(how);
      expect(text()).toContain(LOG_UNREAD);
      expect(text()).not.toMatch(/empty|could not be judged/);
      const button = box()!.querySelector('button')!;
      button.click();
      fixture.detectChanges();
      expect(text()).toContain('Reading the daily price log again…');
      expect(box()!.querySelector('button')).withContext('the keyboard stays on it').toBe(button);
      expect(views.retried).withContext('the views were read').toBe(0);
      logFails(how);
      expect(text()).toContain(LOG_UNREAD);
      button.click();
      logged({[on(-40)]: {spy: 100, s: {ABCD: {p: 50, v: '-'}}}, [on(-12)]: {spy: 101, s: {ABCD: {p: 55, v: '-'}}}});
      expect(text()).toContain('Wait 1 of 10');
      expect(box()!.querySelector('button')).toBeNull();
    }));

    it('keeps what it said when a later look at the log fails, and says nothing of the log while no view is kept', () => {
      logFails('no answer');
      expect(box()).toBeNull();
      oldView();
      expect(text()).toContain(LOG_UNREAD);
      page().recheckStoredBook();
      logged({});
      expect(text()).toContain('The daily price log is empty');
      page().recheckStoredBook();
      logFails('no answer');
      expect(text()).toContain('The daily price log is empty');
    });

    it('reads both again when neither could be read, and speaks of the views first', () => {
      views.read$.next('failed');
      logFails('no answer');
      expect(text()).toContain("The AI's past views could not be read.");
      expect(text()).not.toContain(LOG_UNREAD);
      box()!.querySelector('button')!.click();
      expect(views.retried).toBe(1);
      expect(TestBed.inject(HttpTestingController).match(it => it.url === '/store/log' && it.method === 'GET').length).toBe(1);
    });

    it('follows the daily log, and the day', () => {
      logged({});
      oldView();
      expect(text()).toContain('The daily price log is empty');
      page().recheckStoredBook();
      logged({[on(-40)]: {spy: 100, s: {ABCD: {p: 50, v: '-'}}}, [on(-12)]: {spy: 101, s: {ABCD: {p: 55, v: '-'}}}});
      expect(text()).toContain('Wait 1 of 10');
      views.knows({views: {ABCD: {[on(-28)]: keptView('WAIT')}}});
      fixture.detectChanges();
      expect(text()).toContain('the first view can be judged from');
      const tomorrow = on(1);
      Object.defineProperty(page(), 'today', {value: tomorrow, configurable: true});
      fixture.detectChanges();
      expect(text()).toContain('Too early: Buy some 0 of 10 views');
    });

    it('loads the views on a page without a single row', () => {
      const before = views.started, bare = TestBed.createComponent(WatchlistTableComponent);
      bare.componentInstance.watchLists = bare.componentInstance.shownLists = [];
      // The page itself, before any part of it is drawn: the Portfolio view's table happens to load them as well.
      bare.componentInstance.ngOnInit();
      expect(views.started).toBe(before + 1);
    });

    it('loads the views by itself, and asks for them again when they could not be read', () => {
      expect(views.started).toBeGreaterThan(0);
      logged({});
      views.read$.next('failed');
      fixture.detectChanges();
      expect(text()).toContain("The AI's past views could not be read.");
      box()!.querySelector('button')!.click();
      expect(views.retried).toBe(1);
    });
  });

  // The owner: every table of the page can be put in order by any of its columns. The order is the reader's own.
  it('can be put in order by Claude\'s word like every other column: BUY SOME, WAIT, AVOID, then the stocks with none', () => {
    const column = page().tableDefinition.find(it => it.columnName === 'claudeView')!;
    views.knows({views: {ABCD: {'2026-11-14': keptView('AVOID')}, EFGH: {'2026-11-14': keptView('BUY SOME')}, WXYZ: {'2026-11-14': keptView('WAIT')}}});
    const order = ['ABCD', 'EFGH', 'WXYZ', 'NONE'].map(symbol => column.sortValue!(stock(symbol)));
    expect(order).toEqual([2, 0, 1, 3]);
    expect(column.sortStart).toBe('asc');
  });

  // The owner, 2026-11-28: "I need the AI analisys to grade 3 best ones from a group in order ... I need to chose the
  // best ones in order."
  it('puts the AI\'s places in its group first among the stocks with the same word: 1st, 2nd, then the others', () => {
    const column = page().tableDefinition.find(it => it.columnName === 'claudeView')!;
    const today = page().today;
    views.knows({
      views: {ABCD: {[today]: keptView('BUY SOME')}, EFGH: {[today]: keptView('BUY SOME')}, IJKL: {[today]: keptView('BUY SOME')},
        MNOP: {[today]: keptView('WAIT')}},
      picks: {[today]: {A: {
        first: 'IJKL', why: 'It makes a profit.', order: [{symbol: 'IJKL', why: 'It makes a profit.'}, {symbol: 'ABCD', why: 'Cheaper.'}],
        members: ['ABCD', 'EFGH', 'IJKL', 'MNOP'],
      }}},
    });
    const value = (symbol: string): number => column.sortValue!(stock(symbol)) as number;
    expect(['EFGH', 'MNOP', 'ABCD', 'IJKL', 'NONE'].sort((a, b) => value(a) - value(b))).toEqual(['IJKL', 'ABCD', 'EFGH', 'MNOP', 'NONE']);
  });

  // A review, 2026-11-28: the test above compared two stocks without a place, so a place that crossed a word, or a
  // third place that tied with no place, went unseen.
  it('never lets a place take a stock past another word, and puts a third place before no place', () => {
    const column = page().tableDefinition.find(it => it.columnName === 'claudeView')!;
    const today = page().today;
    views.knows({
      views: {ABCD: {[today]: keptView('WAIT')}, EFGH: {[today]: keptView('BUY SOME')}, IJKL: {[today]: keptView('WAIT')},
        MNOP: {[today]: keptView('WAIT')}, QRST: {[today]: keptView('WAIT')}},
      picks: {[today]: {A: {
        first: 'ABCD', why: 'a.', order: [{symbol: 'ABCD', why: 'a.'}, {symbol: 'IJKL', why: 'b.'}, {symbol: 'MNOP', why: 'c.'}],
        members: ['ABCD', 'EFGH', 'IJKL', 'MNOP', 'QRST'],
      }}},
    });
    const value = (symbol: string): number => column.sortValue!(stock(symbol)) as number;
    expect(value('ABCD')).withContext('"Wait 1st" after "Buy some" with no place').toBeGreaterThan(value('EFGH'));
    expect(value('MNOP')).withContext('"Wait 3rd" before "Wait" with no place').toBeLessThan(value('QRST'));
  });

  it('gives a place only where the stock\'s row shows it: from a comparison of its group as it is today', () => {
    const column = page().tableDefinition.find(it => it.columnName === 'claudeView')!;
    const today = page().today;
    views.knows({
      views: {UVWX: {[today]: keptView('WAIT')}, QRST: {[today]: keptView('WAIT')}},
      picks: {[today]: {C: {first: 'UVWX', why: 'a.', order: [{symbol: 'UVWX', why: 'a.'}], members: ['UVWX', 'ZZZZ']}}},
    });
    views.setTied({groups: [{letter: 'B', index: 0, symbols: ['QRST', 'UVWX'], level: 0.7, sector: ''}], alone: [], unknown: []});
    const value = (symbol: string): number => column.sortValue!(stock(symbol)) as number;
    expect(value('UVWX')).withContext('compared with ZZZZ, which is in no group with it today').toBe(value('QRST'));
  });
});
