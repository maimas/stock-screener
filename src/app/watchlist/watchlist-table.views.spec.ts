import {ComponentFixture, fakeAsync, flush, TestBed, tick} from "@angular/core/testing";
import {HttpClientTestingModule, HttpTestingController, TestRequest} from "@angular/common/http/testing";
import {By} from "@angular/platform-browser";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {MatSnackBar} from "@angular/material/snack-bar";
import {of, Subject, throwError} from "rxjs";
import {startsFolded, WatchlistTableComponent} from "./watchlist-table.component";
import {SymbolSuggestComponent} from "../shared/symbol-suggest/symbol-suggest.component";
import {PageView} from "./page-view";
import {PortfolioTableComponent} from "./portfolio-table/portfolio-table.component";
import {PortfolioAiService} from "./portfolio-ai.service";
import {PortfolioStoreService} from "./portfolio-store.service";
import {NamedPortfolio, parseBook} from "./portfolio-book";
import {BrokerService} from "./broker/broker.service";
import {AUTO_ASK, AUTO_COUNTS_KEY, BUSY_RETRY_MS, SETTLE_MS} from "./auto-ask";
import {AiStep} from "./buy-move/move-ai";
import {oneAsk} from "./one-ask";
import {makeStock} from "./testing/fixtures";

describe('WatchlistTableComponent: the two views of the one page', () => {
  beforeEach(() => {
    // Nothing kept from an earlier test: the page starts from its starting lists and one empty portfolio.
    localStorage.clear();
    TestBed.configureTestingModule({imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule]});
  });

  /** The page as the address /portfolio opens it: the view is given from the start, as the routed page gives it. */
  function create(): ComponentFixture<WatchlistTableComponent> {
    const fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'portfolio');
    fixture.detectChanges();
    return fixture;
  }

  function show(fixture: ComponentFixture<WatchlistTableComponent>, view: PageView): void {
    fixture.componentRef.setInput('shows', view);
    fixture.detectChanges();
  }

  const part = (fixture: ComponentFixture<WatchlistTableComponent>, selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(selector) as HTMLElement;
  const tags = (el: HTMLElement) => Array.from(el.children).map(it => it.tagName.toLowerCase());
  const say = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  // The owner, 2026-11-29: "a clean view of the portfolio - no noise ... and a clean what to buy". The bar (which
  // portfolio, every setting once), the head (the AI's conclusion, the risks, now and after), one box for what there
  // is to do ("What you own" and "This week's buy", with "Could add" folded into the buy), then how the plan was tested.
  // Since 2026-11-30 the head stands in the bar's own strip (the owner, of the header prototype's layout 1: "I like
  // this one"): the portfolios as tabs, then one strip with what to do, the settings, the AI and the head.
  it('opens on the portfolio\'s view: the bar with the head in its strip, one box for what to do, and how the plan was tested', () => {
    const fixture = create();
    expect(part(fixture, '.view-portfolio').hidden).toBeFalse();
    expect(part(fixture, '.view-watchlist').hidden).toBeTrue();
    expect(tags(part(fixture, '.view-portfolio'))).toEqual(['app-positions-card', 'section', 'app-plan-evidence']);
    expect(part(fixture, '.view-portfolio app-positions-card mat-card app-portfolio-head')).withContext('the head, in the strip').not.toBeNull();
    expect(part(fixture, '.view-portfolio app-positions-card .strip-top .todo-lead')).withContext('what to do, first in the strip').not.toBeNull();
  });

  // The owner's practice account at Alpaca (2026-11-30). The server copies it into the saved portfolios and answers
  // with the copy; the page puts it into its own book and does not save the book back: the server already holds it.
  it('a sync answer puts the copy in the book without saving the book to the store', () => {
    const fixture = create();
    const view = fixture.componentInstance;
    const copy: NamedPortfolio = {
      v: 1, id: 'alpaca-paper', name: 'Alpaca (practice)', broker: {name: 'alpaca-paper', syncedAt: '2026-11-20T20:05:00.000Z'},
      cash: 4400, positions: {AAA: {symbol: 'AAA', shares: 4, price: 100}},
    };
    const waiting = [{id: 'o1', symbol: 'BBB', side: 'buy' as const, qty: 2, limitPrice: 300, filledQty: 0}];
    const settings = {enabled: true, mode: 'alpaca-paper', maxOrderDollars: 1000, maxDayDollars: 2000, allowedSymbols: []};
    const sync = spyOn(TestBed.inject(BrokerService), 'sync').and.returnValue(of({synced: true, portfolio: copy, waiting, settings}));
    const save = spyOn(TestBed.inject(PortfolioStoreService), 'save').and.callThrough();
    const first = view.book.portfolios.map(it => it.id);
    view.syncBroker();
    fixture.detectChanges();
    expect(view.book.portfolios.map(it => it.id)).toEqual([...first, 'alpaca-paper']);
    expect(view.book.portfolios[view.book.portfolios.length - 1].cash).toBe(4400);
    expect(save).not.toHaveBeenCalled();
    expect(parseBook(localStorage.getItem('watchlist.portfolios.v2')!)!.portfolios.map(it => it.id)).withContext('kept in this browser').toContain('alpaca-paper');
    expect([view.brokerWaiting, view.brokerSettings, view.brokerStale] as unknown[]).toEqual([waiting, settings, false]);
    expect(Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.tabrow .name')).some(it => it.textContent!.trim().startsWith('Alpaca (practice)')))
      .withContext('a tab like the others').toBeTrue();
    // Alpaca not answering: the last copy stays, the page knows it is an older one, and what was waiting is still
    // taken as waiting (the review of 2026-11-30: "none waiting" brought "Order…" back on a row with an order).
    sync.and.returnValue(of({synced: false, reason: 'not-answering', portfolio: copy, waiting: [], settings}));
    view.syncBroker();
    expect([view.brokerStale, view.brokerWaiting] as unknown[]).toEqual([true, waiting]);
    // A change of the trading settings that the app does not take: said, and the settings in force are shown again.
    const change = spyOn(TestBed.inject(BrokerService), 'changeSettings').and.returnValue(of(undefined));
    jasmine.clock().install();
    view.changeBrokerSettings({maxOrderDollars: 5000});
    expect(view.notice!.text).toBe('That change to "Orders at Alpaca" was not saved: the app did not take it. The settings are as they were.');
    expect(view.brokerSettings).withContext('taken away, so that the fields are drawn again').toBeUndefined();
    jasmine.clock().tick(1);
    jasmine.clock().uninstall();
    expect(view.brokerSettings as unknown).toEqual(settings);
    change.and.returnValue(of({...settings, maxOrderDollars: 5000}));
    view.changeBrokerSettings({maxOrderDollars: 5000});
    expect(view.brokerSettings!.maxOrderDollars).toBe(5000);
    view.brokerSettings = settings;
    // The Alpaca portfolio shown: it cannot be renamed or removed from the page while Alpaca's keys are set.
    view.selectPortfolio('alpaca-paper');
    view.renamePortfolio('Mine');
    view.removePortfolio();
    expect(view.book.portfolios.map(it => it.name)).toContain('Alpaca (practice)');
    // An import of a file from before the account was there, and an Undo: the copy is put back into the page's book.
    view.selectPortfolio(first[0]);
    view.importBook(JSON.stringify({v: 2, active: 'p1', portfolios: [{v: 1, id: 'p1', name: 'From a file', positions: {}}]}));
    expect(view.book.portfolios.map(it => it.id)).toEqual(['p1', 'alpaca-paper']);
    expect(view.book.portfolios[1].cash).toBe(4400);
    view.undoChange();
    expect(view.book.portfolios.map(it => it.id)).toContain('alpaca-paper');
    // The keys are gone (the server says so): now the owner can let the portfolio go, and it stays gone.
    sync.and.returnValue(of({synced: false, reason: 'not-configured', portfolio: copy, waiting: []}));
    view.syncBroker();
    view.selectPortfolio('alpaca-paper');
    view.renamePortfolio('Mine');
    expect(view.book.portfolios.map(it => it.name)).withContext('still not renamed').toContain('Alpaca (practice)');
    view.removePortfolio();
    expect(view.book.portfolios.map(it => it.id)).not.toContain('alpaca-paper');
    view.addPortfolio('Another');
    expect(view.book.portfolios.map(it => it.id)).withContext('a later change does not bring it back').not.toContain('alpaca-paper');
    expect(sync).withContext('the page does not copy by itself in a test').toHaveBeenCalledTimes(3);
  });

  // Found by a review of the page: the box stood in the first screen while the prices loaded and then dropped by
  // hundreds of pixels, as the boxes over it grew.
  it('keeps "How the plan was tested" out of sight while the first prices arrive', () => {
    const fixture = create(), page = fixture.componentInstance;
    const box = () => part(fixture, '.view-portfolio > app-plan-evidence');
    expect(page.working).toBeTrue();
    expect(box().classList.contains('arriving')).toBeTrue();
    expect(getComputedStyle(box()).visibility).toBe('hidden');
  });

  it('keeps the watchlist\'s view in the page while it is hidden: what is marked, the lists and the new-list button', () => {
    const fixture = create();
    const classes = Array.from(part(fixture, '.view-watchlist').children).map(it => it.tagName === 'DIV' ? `.${it.className}` : it.tagName.toLowerCase());
    expect(classes).toEqual(['.page-tools', 'app-what-changed', 'app-results-calendar', 'app-dip-candidates', 'app-ai-record', '.lists-bar', '.lists']);
    // "New list" is at the top, on the line of "Your lists", not under the last list at the bottom of the page.
    expect(part(fixture, '.lists-bar .new-list button')).toBeTruthy();
  });

  // The owner, 2026-11-28: "this should probably go on the top of the page". In the line of "Your lists" the choice of
  // columns and "Find a stock" stood under "Dip candidates", below the first screen of a wide window; the choice sets
  // the columns of the top table too.
  it('puts the choice of columns and "Find a stock" at the top of the Watchlist, before "Dip candidates"', () => {
    const fixture = create();
    const toggle = part(fixture, '.view-watchlist > .page-tools > mat-button-toggle-group.columns');
    expect(toggle).withContext('the choice of columns, in the bar at the top').toBeTruthy();
    expect(toggle!.getAttribute('aria-label')).toBe('Columns shown in the tables');
    expect(part(fixture, '.view-watchlist > .page-tools > form.find')).withContext('"Find a stock", beside it').toBeTruthy();
    expect(part(fixture, '.lists-bar .columns')).withContext('not said twice').toBeNull();
    expect(part(fixture, '.lists-bar form.find')).toBeNull();
  });

  it('shows the watchlist\'s view when the address asks for it, and loads no price again', () => {
    const fixture = create(), http = TestBed.inject(HttpTestingController);
    expect(http.match(() => true).length).withContext('on opening').toBeGreaterThan(0);
    show(fixture, 'watchlist');
    expect(part(fixture, '.view-portfolio').hidden).toBeTrue();
    expect(part(fixture, '.view-watchlist').hidden).toBeFalse();
    show(fixture, 'portfolio');
    expect(part(fixture, '.view-portfolio').hidden).toBeFalse();
    expect(http.match(() => true).length).withContext('asked again on a switch').toBe(0);
  });

  it('starts a view at its top', () => {
    const fixture = create();
    const scrolled = spyOn(window, 'scrollTo');
    show(fixture, 'watchlist');
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('asks for the watchlist when a stock is opened from the portfolio\'s view: its details are there', () => {
    const fixture = create();
    const asked: PageView[] = [];
    fixture.componentInstance.go.subscribe(view => asked.push(view));
    fixture.componentInstance.showStock('ACME');
    expect(asked).toEqual(['watchlist']);
  });

  it('opens that stock once the watchlist is shown, without jumping to the top first', fakeAsync(() => {
    const fixture = create();
    const scrolled = spyOn(window, 'scrollTo');
    fixture.componentInstance.showStock('ACME');
    show(fixture, 'watchlist');
    flush();
    expect(scrolled).not.toHaveBeenCalled();
    // Going back puts the reader where they were when they opened the stock (see the tests of the way back)...
    show(fixture, 'portfolio');
    flush();
    expect(scrolled).toHaveBeenCalledTimes(1);
    // ...and the switch after that is an ordinary one again: to the top.
    show(fixture, 'watchlist');
    expect(scrolled).toHaveBeenCalledTimes(2);
    expect(scrolled.calls.mostRecent().args[0] as unknown).toEqual({top: 0});
  }));

  it('asks for nothing when a stock is opened on the watchlist itself', fakeAsync(() => {
    const fixture = create();
    show(fixture, 'watchlist');
    const asked: PageView[] = [];
    fixture.componentInstance.go.subscribe(view => asked.push(view));
    fixture.componentInstance.showStock('ACME');
    flush();
    expect(asked).toEqual([]);
  }));

  // Looking a stock up from "Could add" or "What you own" moves the reader to the other view. The details then
  // offer the way back, and the reader lands where they were, not at the top.
  it('offers the way back to the plan in the details of a stock opened from the portfolio\'s view, and to it alone', () => {
    const fixture = create(), page = fixture.componentInstance;
    expect(page.backFrom('ACME')).withContext('nothing was opened').toBe('');
    page.showStock('ACME');
    show(fixture, 'watchlist');
    expect(page.backFrom('ACME')).toBe('Back to your plan');
    expect(page.backFrom('ZED')).withContext('another stock, opened here').toBe('');
  });

  it('returns to where the reader was on the portfolio\'s view, by the link or by the browser\'s Back', fakeAsync(() => {
    const fixture = create(), page = fixture.componentInstance;
    const asked: PageView[] = [];
    page.go.subscribe(view => asked.push(view));
    spyOnProperty(window, 'scrollY').and.returnValue(640);
    page.showStock('ACME');
    show(fixture, 'watchlist');
    flush();
    const scrolled = spyOn(window, 'scrollTo');

    page.backToPlan();
    expect(asked).toEqual(['watchlist', 'portfolio']);
    show(fixture, 'portfolio');
    flush();
    expect(scrolled.calls.mostRecent().args[0] as unknown).toEqual({top: 640});
    expect(page.backFrom('ACME')).withContext('the way back is used up').toBe('');
  }));

  // Found by a review: Esc closed the details of a stock that was opened from the plan and left the reader on the
  // Watchlist, a view away from what they were doing.
  it('goes back to the plan when the details of a stock opened from it are closed', fakeAsync(() => {
    const fixture = create(), page = fixture.componentInstance;
    const asked: PageView[] = [];
    page.go.subscribe(view => asked.push(view));
    page.showStock('ACME');
    show(fixture, 'watchlist');
    flush();
    expect(page.backFrom('ACME')).not.toBe('');
    page.closeStock({quote: {symbol: 'ACME'}} as never);
    flush();
    expect(asked).withContext('to the Watchlist for the stock, and back on closing it').toEqual(['watchlist', 'portfolio']);
  }));

  it('says beside "Your lists" that a click on one heading ordered every list, and gives the way back', () => {
    const fixture = create(), page = fixture.componentInstance;
    expect(page.orderSays).withContext('as the lists start, by mark: nothing to say').toBe('');
    page.sortLists({active: 'growth', direction: 'desc'});
    fixture.detectChanges();
    expect(page.orderSays).toBe('All lists ordered by "Growing"');
    page.orderByMark();
    expect(page.orderSays).toBe('');
  });

  it('starts at the top again when the watchlist is opened by its tab: there is nothing to go back to', fakeAsync(() => {
    const fixture = create(), page = fixture.componentInstance;
    show(fixture, 'watchlist');
    page.showStock('ACME');
    flush();
    expect(page.backFrom('ACME')).toBe('');
  }));

  // "Dip candidates" is a box across the top of the Watchlist with the table of the marked stocks in it (the owner:
  // "a table on the top where it becomes a table like the other ones"). The table is shown until the reader puts it
  // away, in a window of any width; while the box was a pane of sentences it started folded above the lists.
  it('starts "Dip candidates" with its table shown, until the reader has put it away', () => {
    expect(startsFolded(null)).toBeFalse();
    expect(startsFolded('open')).toBeFalse();
    expect(startsFolded('folded')).withContext('the reader\'s own choice').toBeTrue();
  });

  it('puts the table of "Dip candidates" away when its box asks for it, and remembers it in this browser', () => {
    const fixture = create(), page = fixture.componentInstance;
    expect(page.paneFolded).withContext('shown to start with').toBeFalse();
    page.foldPane(true);
    fixture.detectChanges();
    expect(part(fixture, 'app-dip-candidates mat-card').classList.contains('folded')).toBeTrue();
    expect(TestBed.createComponent(WatchlistTableComponent).componentInstance.paneFolded).withContext('the next visit starts with it away').toBeTrue();
    page.foldPane(false);
    expect(TestBed.createComponent(WatchlistTableComponent).componentInstance.paneFolded).toBeFalse();
  });

  // The lists stand one under the other at every width, each as wide as the window: the owner asked for them
  // stacked (2026-11-27). From 2240px two used to stand side by side while they showed their key columns.
  it('stacks the lists one under the other: no list is put in a column, whichever columns they show', () => {
    const fixture = create(), page = fixture.componentInstance;
    const view = part(fixture, '.view-watchlist');
    const columns = () => Array.from(view.querySelectorAll<HTMLElement>('.lists > section.list')).map(list => list.style.gridColumnStart);
    expect(columns().length).toBeGreaterThan(1);
    expect(columns()).withContext('with the key columns').toEqual(columns().map(() => ''));
    expect(view.classList.contains('key-columns')).toBeFalse();

    page.foldPane(true);
    page.setView('all');
    fixture.detectChanges();
    expect(columns()).withContext('with every column').toEqual(columns().map(() => ''));
    expect(view.classList.contains('pane-folded')).withContext('the layout does not follow the box').toBeFalse();
  });

  // What comes after "New list" is typing its name: the field is ready for it without a second click.
  it('puts the keyboard into the name field when "New list" opens its form', () => {
    const fixture = create();
    show(fixture, 'watchlist');
    (part(fixture, '.new-list button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(part(fixture, '#new-list-name'));
  });

  // The new list stands first, right under the form that made it, ready to be named again or filled.
  it('puts a new list first, open for changes, where the button that made it is', () => {
    const fixture = create(), page = fixture.componentInstance;
    show(fixture, 'watchlist');
    page.newListTitle = 'Ideas to read about';
    page.addNewList();
    fixture.detectChanges();
    expect(page.watchLists[0].title).toBe('Ideas to read about');
    expect(page.editingListId).toBe(page.watchLists[0].id);
    expect(fixture.nativeElement.querySelector('.lists .list')?.textContent).toContain('Ideas to read about');
  });

  // Found by a review of the page: "Reload prices" took the plan away for the seconds a reload takes. The lines,
  // the "to do" on the portfolios' buttons and the rows of "Could add" vanished, the page jumped, and a form that
  // was open was thrown away with what had been typed.
  it('keeps the plan on the page while prices that are already there are loaded again', () => {
    const fixture = create(), page = fixture.componentInstance;
    expect(page.working).withContext('before the first prices').toBeTrue();
    page.loaded = true;
    page.pending = 0;
    expect(page.working).toBeFalse();
    page.pending = 6;
    expect(page.working).withContext('a reload: every list still shows its old rows').toBeFalse();
    page.pending = 0;
    expect(page.working).toBeFalse();
  });

  it('puts the keyboard back on "New list" when its form is cancelled', fakeAsync(() => {
    const fixture = create();
    show(fixture, 'watchlist');
    (part(fixture, '.new-list button') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.componentInstance.cancelNewList();
    fixture.detectChanges();
    tick();
    expect(document.activeElement).toBe(part(fixture, '.lists-bar .new-list button'));
    flush();
  }));

  // The owner: "the fact that watchlist is mapping to a random portfolio is odd". On the Watchlist a stock is
  // "held" when any portfolio holds it, whichever one the other view shows, and the tag says in which.
  it('counts a stock as held when any portfolio holds it, and says in which', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.book.portfolios[0].positions['ACME'] = {symbol: 'ACME', shares: 2, price: 50};
    const first = page.book.portfolios[0].name;
    page.addPortfolio('Savings');
    const stock = {quote: {symbol: 'ACME'}} as never;
    expect(page.isHeld(stock)).withContext('held in the portfolio that is not shown').toBeTrue();
    expect(page.heldWhere(stock)).toBe(`You hold this in ${first}.`);
    expect(page.isHeld({quote: {symbol: 'ZED'}} as never)).toBeFalse();
    fixture.detectChanges();
    expect(part(fixture, '.lists-bar .held-in')).withContext('no line about one portfolio any more').toBeNull();
  });

  it('names the view in the browser\'s tab', () => {
    const fixture = create();
    expect(document.title).toBe('Portfolio · Stock Screener');
    show(fixture, 'watchlist');
    expect(document.title).toBe('Watchlist · Stock Screener');
  });

  describe('where the portfolios are saved, as the store answers on opening', () => {
    const answerTheLoad = (answer: object) => {
      const fixture = create(), page = fixture.componentInstance;
      TestBed.inject(HttpTestingController).match(request => request.url === '/store/portfolios' && request.method === 'GET')
        .forEach(request => request.flush(answer));
      fixture.detectChanges();
      return page;
    };

    it('says the database when it answers', () => {
      expect(answerTheLoad({store: 'watchlist', value: null}).savedIn).toBe('database');
    });

    it('says memory when the answer says nothing is kept, as the development server does', () => {
      expect(answerTheLoad({store: 'watchlist', value: null, lasting: false}).savedIn).toBe('memory');
    });

    it('says the browser when nothing answers', () => {
      const fixture = create(), page = fixture.componentInstance;
      TestBed.inject(HttpTestingController).match(request => request.url === '/store/portfolios' && request.method === 'GET')
        .forEach(request => request.flush('down', {status: 503, statusText: 'Service Unavailable'}));
      expect(page.savedIn).toBe('browser');
    });

    describe('after a change is saved', () => {
      const changeAndAnswerTheSave = (answer: (request: TestRequest) => void) => {
        const page = answerTheLoad({store: 'watchlist', value: null});
        const http = TestBed.inject(HttpTestingController);
        // What opening itself saved is answered as the database would, so only the change is under test.
        http.match(request => request.url === '/store/portfolios' && request.method === 'PUT')
          .forEach(request => request.flush({store: 'watchlist', saved: true}));
        page.addPortfolio('Savings');
        const saves = http.match(request => request.url === '/store/portfolios' && request.method === 'PUT');
        expect(saves.length).withContext('one save for the change').toBe(1);
        answer(saves[0]);
        return page;
      };

      it('says the database when the store kept it', () => {
        expect(changeAndAnswerTheSave(save => save.flush({store: 'watchlist', saved: true})).savedIn).toBe('database');
      });

      it('says memory when the store kept it but says it keeps nothing past its end, as the development server does', () => {
        expect(changeAndAnswerTheSave(save => save.flush({store: 'watchlist', saved: true, lasting: false})).savedIn).toBe('memory');
      });

      it('says the browser when the store did not answer the save', () => {
        expect(changeAndAnswerTheSave(save => save.flush('down', {status: 503, statusText: 'Service Unavailable'})).savedIn).toBe('browser');
      });
    });

    it('tells, when the saved portfolios cannot be read, that the copy of this browser is shown and what the next change does', () => {
      const page = answerTheLoad({store: 'watchlist', value: {v: 2, active: 'p1', portfolios: [{id: 'p1', name: ''}]}});
      expect(page.notice?.text).toBe('The portfolios saved in the database could not be read, so the copy kept in this browser is shown. ' +
        'Your next change replaces them; the unreadable version is kept in the database as the one before.');
    });
  });

  describe('the daily copy of the records, as the page reads its outcome', () => {
    const answerWith = (value: unknown) => {
      const fixture = create(), page = fixture.componentInstance;
      TestBed.inject(HttpTestingController).match(request => request.url === '/store/copy-status' && request.method === 'GET')
        .forEach(request => request.flush({store: 'watchlist', value}));
      fixture.detectChanges();
      return page;
    };

    it('says, among the notes that need attention, that a copy could not be made', () => {
      expect(answerWith({triedAt: '2026-11-23T22:00:00.000Z', ok: false, message: 'no room'}).evidenceText).toContain(
        'The daily copy of your records could not be made on Nov 23. Check that Docker can write to the folder that holds your data.');
    });

    it('says nothing when the copy was made, or there is no record of one', () => {
      expect(answerWith({triedAt: '2026-11-23T22:00:00.000Z', ok: true, file: 'copy.json'}).evidenceText).toBe('');
      expect(answerWith(null).evidenceText).toBe('');
    });
  });

  // Thirty stocks in seven lists, each sorted by itself: a symbol had to be looked for down every list.
  // Found by a review of the page: on a day the data source or the database did not answer, the Portfolio view
  // was at its weakest. It said "Working it out" for good, or read like a first run to an owner with holdings.
  describe('when there is no plan to show', () => {
    const state = (page: WatchlistTableComponent, state: object) => Object.assign(page as unknown as object, state);

    it('says in the plan box that no price arrived, once the first load has failed and nothing is under way', () => {
      const fixture = create(), page = fixture.componentInstance;
      expect(page.noPrices).withContext('still loading').toBeFalse();
      state(page, {loading: 0});
      (page as unknown as { failedLists: Set<string> }).failedLists.add('any');
      fixture.detectChanges();
      expect(page.noPrices).toBeTrue();
      expect(say(part(fixture, 'app-plan-card .instead p'))).toBe('Today\'s prices could not be loaded: the data source did not answer. Without them there is no plan to show.');
      expect(part(fixture, 'app-plan-card .waiting')).toBeNull();
      const loadAll = spyOn(page, 'loadAll');
      part(fixture, 'app-plan-card .instead button').click();
      expect(loadAll).toHaveBeenCalledTimes(1);
    });

    // Found by a review of the page: on a day without prices the Watchlist said so in every list, six alerts and
    // six buttons; then once above the lists, besides the bar and "Dip candidates": three times in sight (a review,
    // 2026-11-28). The box at the top says it, with its "Try again"; nothing more above the lists.
    it('says that no price arrived at the top of "Dip candidates", and not again above the lists', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      state(page, {loading: 0});
      (page as unknown as { failedLists: Set<string> }).failedLists.add('any');
      fixture.detectChanges();
      expect(page.noPrices).toBeTrue();
      expect(part(fixture, '.lists-failed')).toBeNull();
      expect(say(part(fixture, 'app-dip-candidates .failed p'))).toBe('Today\'s prices could not be loaded: the data source did not answer.');
    });

    // A review (2026-11-28): while the lists came in one by one, the box's counts and rows grew under the reader.
    it('says in "Dip candidates" how many lists have answered while the first prices come in', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      const lists = page.shownLists;
      lists.forEach((list, i) => list.state = i === 0 ? 'ready' : 'loading');
      state(page, {loaded: true, pending: lists.length, wasComplete: false});
      expect(page.firstLoadText).toBe(`Still loading: 1 of ${lists.length} lists so far.`);
      state(page, {pending: 0, wasComplete: true});
      expect(page.firstLoadText).withContext('every list has answered once').toBe('');
    });

    // A review (2026-11-27): with no price at all, every list kept only its name, and the reader lost even which stocks
    // they follow. The symbols need no price.
    it('names the stocks of a list whose prices did not load', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      const list = page.shownLists.find(it => it.symbols.length > 0)!;
      list.state = 'error';
      state(page, {loading: 0});
      (page as unknown as { failedLists: Set<string> }).failedLists.add(list.id);
      fixture.detectChanges();
      const error = Array.from(fixture.nativeElement.querySelectorAll('.lists section.list .placeholder'))
        .find(it => say((it as HTMLElement).querySelector('h3')) === list.title) as HTMLElement;
      expect(say(error.querySelector('.symbols-only'))).toBe(`In this list: ${list.symbols.join(', ')}`);
    });

    // Seen on the page: after "Try again" had loaded every price, the bar still said that prices could not be
    // loaded. The list of what is held outside the lists had failed with the others and was then no longer shown.
    it('no longer counts a list as failed once it is not shown', () => {
      const fixture = create(), page = fixture.componentInstance;
      const inside = page as unknown as { failedLists: Set<string>, showLists(): void };
      inside.failedLists.add(page.heldOutside.id);
      inside.showLists();
      expect(inside.failedLists.size).toBe(0);
    });

    it('does not read like a first run when the saved portfolios could not be read and this browser has none', () => {
      const fixture = create(), page = fixture.componentInstance;
      state(page, {savedIn: 'browser'});
      fixture.detectChanges();
      expect(page.portfoliosUnread).toBeTrue();
      expect(say(part(fixture, 'app-plan-card .instead p'))).toContain('Your saved portfolios could not be read: the database is not answering. Start the app with "docker compose up -d", then try again. What is shown here is an empty portfolio kept in this browser only.');
      expect(part(fixture, 'app-plan-card .steps')).withContext('no START HERE').toBeNull();
    });

    it('does not count the development server as unread: its store answered, it only keeps nothing', () => {
      const fixture = create(), page = fixture.componentInstance;
      state(page, {savedIn: 'memory'});
      fixture.detectChanges();
      expect(page.portfoliosUnread).toBeFalse();
      expect(page.planTrouble).toBe('');
    });

    it('shows the plan as usual when the store is not answering but this browser has the holdings', () => {
      const fixture = create(), page = fixture.componentInstance;
      state(page, {savedIn: 'browser'});
      page.book.portfolios[0].positions['ACME'] = {symbol: 'ACME', shares: 2, price: 50};
      fixture.detectChanges();
      expect(page.portfoliosUnread).toBeFalse();
      expect(page.planTrouble).toBe('');
    });
  });

  // Found by a review of the page: a reload that failed kept the rows' old prices, as the bar says, but took the
  // market's figures off the page without a word (the GOOD TIME line of the plan, "Market since").
  it('keeps the market\'s last figures when a reload brings none', () => {
    const fixture = create(), page = fixture.componentInstance;
    const inside = page as unknown as { microsoftMoneyService: { getMarket(): unknown }, loadMarket(): void, indexNow?: number };
    spyOn(inside.microsoftMoneyService, 'getMarket').and.returnValues(of({spy: 600, vix: 30}), of({}));
    inside.loadMarket();
    expect([inside.indexNow, !!page.fear]).toEqual([600, true]);
    inside.loadMarket();
    expect([inside.indexNow, !!page.fear]).withContext('nothing came: the last figures stay').toEqual([600, true]);
  });

  // Found by a review of the page: a click on a heading reordered one list, and the others stayed as they were.
  it('orders every list by the column that was clicked in one of them, and remembers it for a list shown later', () => {
    const fixture = create(), page = fixture.componentInstance;
    expect(page.listSort).withContext('to begin with: the marks, DIP first').toEqual({active: 'signal', direction: 'desc'});
    const tables = [{sortTo: jasmine.createSpy('sortTo')}, {sortTo: jasmine.createSpy('sortTo')}];
    (page as unknown as { tables: unknown }).tables = tables;
    page.sortLists({active: 'oneYear', direction: 'asc'});
    tables.forEach(table => expect(table.sortTo).toHaveBeenCalledOnceWith('oneYear', 'asc'));
    expect(page.listSort).toEqual({active: 'oneYear', direction: 'asc'});
  });

  // The owner: "I need tables to support sorting by multiple coluns". A click with the Shift key held adds a column.
  it('orders every list by several columns once one was added in a list, says them in their order, and goes back to by mark', () => {
    const fixture = create(), page = fixture.componentInstance;
    const tables = [{sortTo: jasmine.createSpy('sortTo')}, {sortTo: jasmine.createSpy('sortTo')}];
    (page as unknown as { tables: unknown }).tables = tables;
    const also = [{active: 'oneYear', direction: 'desc' as const}];
    page.sortLists({active: 'group', direction: 'asc', further: also});
    tables.forEach(table => expect(table.sortTo).toHaveBeenCalledOnceWith('group', 'asc', also));
    expect(page.listSort).toEqual({active: 'group', direction: 'asc'});
    expect(page.listSortAlso).withContext('a list shown later starts with them').toEqual(also);
    expect(page.orderSays).toBe('All lists ordered by "Group", then "Past year"');
    // A column added to the order the lists start with is said too: they no longer stand as they start.
    page.sortLists({active: 'signal', direction: 'desc', further: [{active: 'volatility', direction: 'desc'}]});
    expect(page.orderSays).toBe('All lists ordered by "Mark · dropped", then "Swings"');
    page.orderByMark();
    expect(page.listSortAlso).toEqual([]);
    expect(page.orderSays).toBe('');
    tables.forEach(table => expect(table.sortTo.calls.mostRecent().args).toEqual(['signal', 'desc']));
  });

  // Found by a review of the page: each stock opened from the plan stays open on the watchlist, and they could
  // only be closed one by one.
  describe('the details that are open', () => {
    it('offers to close them all once two or more are open, and tells the address', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      spyOnProperty(page, 'openDetails', 'get').and.returnValue(3);
      fixture.detectChanges();
      const button = part(fixture, '.lists-bar .close-all');
      expect(say(button)).toBe('Close all 3 open details');
      page.rowToggled({row: {quote: {symbol: 'ACME'}} as never, open: true});
      const said: (string | undefined)[] = [];
      page.stockShown.subscribe(symbol => said.push(symbol));
      button.click();
      expect(said).withContext('no stock is open any more').toEqual([undefined]);
    });

    it('offers nothing of the kind for one open stock: its own button and its foot close it', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      spyOnProperty(page, 'openDetails', 'get').and.returnValue(1);
      fixture.detectChanges();
      expect(part(fixture, '.lists-bar .close-all')).toBeNull();
    });
  });

  // Found by a review of the page: a stock had no address. The bar stayed at /watchlist with details open, nothing
  // could be bookmarked, and a reload of the page closed whatever was open.
  describe('the address of a stock', () => {
    const complete = (page: WatchlistTableComponent) => {
      (page as unknown as { wasComplete: boolean }).wasComplete = true;
      (page as unknown as { openFromAddress(): void }).openFromAddress();
    };
    const told = (page: WatchlistTableComponent) => {
      const said: (string | undefined)[] = [];
      page.stockShown.subscribe(symbol => said.push(symbol));
      return said;
    };

    it('follows the details that are open: the stock that was opened last, and nothing once it is closed', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      const said = told(page);
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}, {symbol: 'ZED', name: 'Zed Energy Corp'}];
      page.findText = 'acme';
      page.findStock();
      page.rowToggled({row: {quote: {symbol: 'ZED'}} as never, open: true});
      page.rowToggled({row: {quote: {symbol: 'ACME'}} as never, open: false});
      expect(said).withContext('closing another row than the one named changes nothing').toEqual(['ACME', 'ZED']);
      page.rowToggled({row: {quote: {symbol: 'ZED'}} as never, open: false});
      expect(said).toEqual(['ACME', 'ZED', undefined]);
    });

    it('opens the stock the address names, once the lists have their prices and not before', () => {
      const fixture = create(), page = fixture.componentInstance;
      const open = spyOn(page as unknown as { openStock(symbol: string): void }, 'openStock');
      show(fixture, 'watchlist');
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}];
      fixture.componentRef.setInput('stock', 'ACME');
      fixture.detectChanges();
      expect(open).withContext('its row is not there yet').not.toHaveBeenCalled();
      complete(page);
      expect(open).toHaveBeenCalledOnceWith('ACME');
      complete(page);
      expect(open).withContext('once').toHaveBeenCalledTimes(1);
    });

    it('says why nothing opened for a stock that is in no list, and takes it out of the address', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      const said = told(page);
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}];
      fixture.componentRef.setInput('stock', 'GONE');
      fixture.detectChanges();
      complete(page);
      fixture.detectChanges();
      expect(say(part(fixture, '.find-problem'))).toBe('"GONE" is not in your lists. "Edit list" on a list adds a stock.');
      expect(said).toEqual([undefined]);
    });

    it('names the open stock again when the reader comes back to the watchlist from the other view', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      page.rowToggled({row: {quote: {symbol: 'ACME'}} as never, open: true});
      show(fixture, 'portfolio');
      const said = told(page);
      show(fixture, 'watchlist');
      expect(said).toEqual(['ACME']);
    });
  });

  describe('"Find a stock", at the top of the Watchlist', () => {
    it('stands in the bar at the top, named for a screen reader, and offers the stocks of the lists while typing', fakeAsync(() => {
      const fixture = create(), page = fixture.componentInstance;
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}, {symbol: 'ZED', name: 'Zed Energy Corp'}, {symbol: 'ZAP', name: 'Acme Zap Co'}];
      fixture.detectChanges();
      const form = part(fixture, '.page-tools form.find')!;
      expect(form.getAttribute('role')).toBe('search');
      expect(say(form.querySelector('label'))).toBe('Find a stock in your lists, by its symbol or its company\'s name');
      const input = form.querySelector('input')!;
      expect(input.getAttribute('placeholder')).toContain('Find a stock');
      input.value = 'ac';
      input.dispatchEvent(new Event('input'));
      tick();
      const suggest: SymbolSuggestComponent = fixture.debugElement.query(By.directive(SymbolSuggestComponent)).componentInstance;
      expect(suggest.options.map(it => [it.symbol, it.name]))
        .withContext('symbols that begin with it first, then names that begin with it')
        .toEqual([['ACME', 'Acme Tools Inc'], ['ZAP', 'Acme Zap Co']]);
      flush();
    }));

    it('says so beside the field when nothing in the lists fits, keeps what was typed, and takes the sentence back once something fits', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}];
      page.findText = 'nope';
      page.findStock();
      fixture.detectChanges();
      expect(say(part(fixture, '.find-problem'))).toBe('"nope" is not in your lists. "Edit list" on a list adds a stock.');
      expect(page.findText).toBe('nope');
      const field = part(fixture, '#find-stock') as HTMLInputElement;
      field.value = 'ac';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(say(part(fixture, '.find-problem'))).withContext('something fits again').toBe('');
    });

    // A review (2026-11-27): a stock no list has showed nothing while it was typed, and "not in my lists" could not be
    // told from a search that does not work.
    it('says so while typing, as soon as two letters or more fit no stock of the lists', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}];
      fixture.detectChanges();
      const field = part(fixture, '#find-stock') as HTMLInputElement;
      const type = (text: string) => {
        field.value = text;
        field.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        return say(part(fixture, '.find-problem'));
      };
      expect(type('ac')).withContext('the start of a symbol').toBe('');
      expect(type('tools')).withContext('a word of the name').toBe('');
      expect(type('q')).withContext('one letter: too soon to say').toBe('');
      expect(type('qq')).toBe('"qq" is not in your lists. "Edit list" on a list adds a stock.');
      expect(type('')).toBe('');
    });

    it('empties the field once the stock is found, ready for the next one', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      page.findable = [{symbol: 'ACME', name: 'Acme Tools Inc'}];
      page.findText = 'acme tools';
      page.findStock();
      expect([page.findText, page.findProblem, page.findNote]).toEqual(['', '', '']);
    });

    it('names the other stocks when what was typed fits several, and takes that back on the next key', () => {
      const fixture = create(), page = fixture.componentInstance;
      show(fixture, 'watchlist');
      page.findable = [{symbol: 'ACME', name: 'North Tools Inc'}, {symbol: 'TLS', name: 'North Toolmakers'}, {symbol: 'ZED', name: 'Zed Energy Corp'}];
      page.findText = 'north';
      page.findStock();
      fixture.detectChanges();
      expect(say(part(fixture, '.find-note'))).toBe('"north" also fits TLS.');
      part(fixture, '#find-stock')!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(say(part(fixture, '.find-note'))).toBe('');
    });

    it('takes the keyboard on "/" on the watchlist\'s view, and not while something is being typed elsewhere', () => {
      const fixture = create();
      show(fixture, 'watchlist');
      const field = part(fixture, '#find-stock') as HTMLInputElement;
      const key = (target: EventTarget) => {
        const event = new KeyboardEvent('keydown', {key: '/', bubbles: true, cancelable: true});
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(key(document.body)).withContext('the key is used up').toBeTrue();
      expect(document.activeElement).toBe(field);
      field.blur();
      (part(fixture, '.new-list button') as HTMLButtonElement).click();
      fixture.detectChanges();
      const name = part(fixture, '#new-list-name') as HTMLInputElement;
      expect(key(name)).withContext('a "/" typed into a name is a "/"').toBeFalse();
      expect(document.activeElement).toBe(name);
    });

    // Found by a review of the page: the one shortcut did nothing on the portfolio's view.
    it('leads to the watchlist on "/" from the portfolio\'s view, with the keyboard in the field once it is shown', fakeAsync(() => {
      const fixture = create(), page = fixture.componentInstance;
      const asked: PageView[] = [];
      page.go.subscribe(view => asked.push(view));
      const event = new KeyboardEvent('keydown', {key: '/', bubbles: true, cancelable: true});
      document.body.dispatchEvent(event);
      expect(event.defaultPrevented).toBeTrue();
      expect(asked).toEqual(['watchlist']);
      show(fixture, 'watchlist');
      flush();
      expect(document.activeElement).toBe(part(fixture, '#find-stock'));
    }));
  });

  // The notice with its Undo stands in the plan box, and that box is hidden while the watchlist is shown.
  it('offers to take a removal back where it was made: on the watchlist\'s view, in a message of its own', () => {
    const fixture = create(), page = fixture.componentInstance;
    const undo = new Subject<void>();
    const opened = spyOn(fixture.debugElement.injector.get(MatSnackBar), 'open').and.returnValue({onAction: () => undo} as any);
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    show(fixture, 'watchlist');

    page.removePosition('ACME');
    expect(page.portfolio.positions['ACME']).toBeUndefined();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened.calls.mostRecent().args.slice(0, 2)).toEqual(['Removed ACME from what you own.', 'Undo']);

    undo.next();
    expect(page.portfolio.positions['ACME']).withContext('back after Undo').toEqual(jasmine.objectContaining({shares: 10, price: 100}));
  });

  // A purchase is recorded where the stock's details are: on the watchlist's view. The holding and the cash change
  // in one save, a sentence says both, and one Undo takes both back.
  it('records a purchase with its money: the holding and the cash in one step, said in words, with one Undo', () => {
    const fixture = create(), page = fixture.componentInstance;
    const undo = new Subject<void>();
    const opened = spyOn(fixture.debugElement.injector.get(MatSnackBar), 'open').and.returnValue({onAction: () => undo} as any);
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    show(fixture, 'watchlist');

    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 40, price: 70}, cashChange: -1800, text: 'Bought 30 more shares of ACME at 60.00.'});
    expect(page.portfolio.positions['ACME']).toEqual(jasmine.objectContaining({shares: 40, price: 70}));
    expect(page.portfolio.cash).toBe(3200);
    expect(opened.calls.mostRecent().args.slice(0, 2)).toEqual(['Bought 30 more shares of ACME at 60.00. Cash is now $3,200.', 'Undo']);

    undo.next();
    expect(page.portfolio.positions['ACME']).withContext('the holding is back').toEqual(jasmine.objectContaining({shares: 10, price: 100}));
    expect(page.portfolio.cash).withContext('and so is the cash').toBe(5000);
  });

  it('says when a trade left the cash as it was, and takes a stock out when all of it was sold', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 6, price: 100}, cashChange: 0, text: 'Sold 4 shares of ACME.'});
    fixture.detectChanges();
    expect(say(part(fixture, 'app-positions-card .notice'))).toContain('Sold 4 shares of ACME. Cash was left as it was.');
    expect(page.portfolio.cash).toBe(5000);

    page.recordTrade({symbol: 'ACME', cashChange: 570.5, text: 'Sold all you held of ACME at 95.08.'});
    expect(page.portfolio.positions['ACME']).toBeUndefined();
    expect(page.portfolio.cash).toBe(5570.5);
  });

  // Roadmap 3: a sold stock left the portfolio and its result was forgotten.
  it('keeps a sale with its result when the stock is gone, takes it back with the one Undo, and lets a record be removed', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    fixture.detectChanges();
    expect(part(fixture, 'app-sold-list')).withContext('no box before the first sale').toBeNull();
    const sale = {symbol: 'ACME', shares: 10, price: 95, paid: 100, day: '2026-11-10'};
    const sell = () => page.recordTrade({symbol: 'ACME', cashChange: 950, sale, text: 'Sold all you held of ACME at 95.00.'});

    sell();
    fixture.detectChanges();
    expect(page.portfolio.positions['ACME']).toBeUndefined();
    expect(say(part(fixture, 'app-sold-list summary'))).toContain('−$50 (−5.0%) 1 sale');
    page.undoChange();
    fixture.detectChanges();
    expect([page.portfolio.sales, page.portfolio.cash, page.portfolio.positions['ACME']?.shares]).toEqual([undefined, 5000, 10]);
    expect(part(fixture, 'app-sold-list')).toBeNull();

    sell();
    page.removeSale(0);
    expect([page.portfolio.sales, page.portfolio.cash]).withContext('the record goes, the money stays').toEqual([undefined, 5950]);
    page.undoChange();
    expect(page.portfolio.sales).toEqual([sale]);
  });

  // Roadmap 5: a return can be told from money added only when both are kept (worth.ts).
  it('counts the money put in or taken out with every change of the record, and an Undo takes it back', () => {
    const page = create().componentInstance;
    const putIn = () => page.portfolio.putIn ?? 0;
    page.stocksBySymbol = new Map([['ACME', makeStock({symbol: 'ACME', price: 120})]]);
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    expect(putIn()).withContext('cash typed in').toBe(5000);
    page.saveSettings({cash: 5000, lossBudgetPercent: 12});
    expect(putIn()).withContext('a limit is no money').toBe(5000);
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    expect(putIn()).withContext('a holding entered by hand, at today\'s price').toBe(6200);

    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 20, price: 110}, cashChange: -1200,
      bought: {shares: 10, price: 120, day: page.today}, text: 'Bought.'});
    expect(putIn()).withContext('paid from the cash').toBe(6200);
    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 25, price: 111}, cashChange: 0,
      bought: {shares: 5, price: 115, day: page.today}, text: 'Bought.'});
    expect(putIn()).withContext('paid from elsewhere').toBe(6775);
    page.undoChange();
    expect(putIn()).withContext('taken back').toBe(6200);

    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 16, price: 110}, cashChange: 0,
      sale: {symbol: 'ACME', shares: 4, price: 125, paid: 110, day: page.today}, text: 'Sold.'});
    expect(putIn()).withContext('the money of a sale went elsewhere').toBe(5700);
    page.removeSale(0);
    expect(putIn()).withContext('a record removed moves no money').toBe(5700);
    page.removePosition('ACME');
    expect(putIn()).withContext('taken out at today\'s price').toBe(5700 - 16 * 120);
  });

  it('never gives the id of a portfolio an import or its Undo took away to a new one', () => {
    const page = create().componentInstance;
    page.addPortfolio('Second');
    page.importBook(JSON.stringify({v: 2, active: 'p1', portfolios: [{v: 1, id: 'p1', name: 'Old backup', positions: {}}, {v: 1, id: 'p7', name: 'Other', positions: {}}]}));
    page.undoChange();
    page.addPortfolio('New');
    expect(page.book.portfolios.map(it => it.id)).toEqual(['p1', 'p2', 'p8']);
  });

  it('counts what the recorded cash could not pay as put in', () => {
    const page = create().componentInstance;
    page.saveSettings({cash: 100, lossBudgetPercent: 10});
    page.recordTrade({symbol: 'ACME', holding: {symbol: 'ACME', shares: 5, price: 50}, cashChange: -250,
      bought: {shares: 5, price: 50, day: page.today}, text: 'Bought.'});
    expect([page.portfolio.cash, page.portfolio.putIn]).toEqual([0, 250]);
  });

  it('counts several purchases recorded together', () => {
    const page = create().componentInstance;
    const buy = (symbol: string, cashChange: number) => ({symbol, holding: {symbol, shares: 2, price: 50}, cashChange,
      bought: {shares: 2, price: 50, day: page.today}, text: ''});
    page.saveSettings({cash: 1000, lossBudgetPercent: 10});
    page.recordTrades([buy('ACME', -100), buy('CORE', 0)]);
    expect([page.portfolio.cash, page.portfolio.putIn]).toEqual([900, 1100]);
  });

  it('counts shares imported without a price once their price arrives, unless another window saved since', () => {
    const page = create().componentInstance;
    const store = TestBed.inject(PortfolioStoreService);
    page.importBook(JSON.stringify({v: 2, active: 'p1', portfolios: [{v: 1, id: 'p1', name: 'P', positions: {ACME: {symbol: 'ACME', shares: 10, price: 100}}}]}));
    expect(page.portfolio.toPrice).toEqual({ACME: 10});
    page.stocksBySymbol = new Map([['ACME', makeStock({symbol: 'ACME', price: 300})]]);
    const load = spyOn(store, 'load').and.returnValue(of({available: true, damaged: false, book: {...page.book, savedAt: '2099-01-01T00:00:00.000Z'}}));
    page.countWaiting();
    expect(page.portfolio.toPrice).withContext('a newer copy is there: left alone').toEqual({ACME: 10});
    load.and.returnValue(of({available: true, damaged: false, book: page.book}));
    page.countWaiting();
    expect([page.portfolio.putIn, page.portfolio.toPrice]).toEqual([3000, undefined]);
    expect(page.notice?.undo).withContext('the Undo of the import stays').toBeTruthy();
  });

  it('goes on counting from what stood here when a file is imported', () => {
    const page = create().componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    const {id} = page.portfolio as NamedPortfolio;
    page.importBook(JSON.stringify({v: 2, active: id, portfolios: [
      {v: 1, id, name: 'From a file', cash: 7000, putIn: 1, positions: {}}, {v: 1, id: 'p9', name: 'New here', cash: 10, positions: {}}]}));
    expect(page.book.portfolios.map(it => it.putIn)).toEqual([7000, undefined]);
  });

  it('keeps a sale in the portfolio it was recorded in, also when another one is shown', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    const first = page.book.active;
    page.addPortfolio('Second');
    const second = page.book.active;
    page.recordTrade({symbol: 'ACME', cashChange: 0, sale: {symbol: 'ACME', shares: 10, price: 95, paid: 100, day: '2026-11-10'}, text: 'Sold.'}, false, first);
    expect(page.book.active).toBe(second);
    expect(page.book.portfolios.map(it => it.sales?.length ?? 0)).toEqual([1, 0]);
  });

  it('does not call a portfolio of which everything was sold an empty one when the database does not answer', () => {
    const page = create().componentInstance;
    page.savedIn = 'browser';
    expect(page.portfoliosUnread).toBeTrue();
    page.recordTrade({symbol: 'ACME', cashChange: 0, sale: {symbol: 'ACME', shares: 10, price: 95, paid: 100, day: '2026-11-10'}, text: 'Sold.'});
    page.savedIn = 'browser';
    expect(page.portfoliosUnread).toBeFalse();
  });

  // "Edit" in a stock's details replaces what is recorded. It was the one overwrite without a way back, beside
  // three forms that have one.
  it('says a correction of a holding in a sentence and lets it be taken back', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    page.savePosition({symbol: 'ACME', shares: 12.5, price: 96});
    fixture.detectChanges();
    expect(say(part(fixture, 'app-positions-card .notice'))).toContain('ACME is now recorded as 12.5 shares at 96.00.');
    page.undoChange();
    expect(page.portfolio.positions['ACME']).withContext('as it was before the correction').toEqual(jasmine.objectContaining({shares: 10, price: 100}));
  });

  // A purchase entered in a row of "This week's buy" is said where the reader is when the bar, which holds the notice,
  // is not on screen.
  it('says a purchase entered away from the bar in a message of its own when the bar is out of sight', () => {
    const fixture = create(), page = fixture.componentInstance;
    const opened = spyOn(fixture.debugElement.injector.get(MatSnackBar), 'open').and.returnValue({onAction: () => new Subject<void>()} as any);
    const box = document.querySelector('app-positions-card') as HTMLElement;
    const place = spyOn(box, 'getBoundingClientRect');
    const trade = {symbol: 'ACME', holding: {symbol: 'ACME', shares: 4, price: 50}, cashChange: 0, text: 'Added 4 shares of ACME at 50.00.'};

    place.and.returnValue({top: 80} as DOMRect);
    page.recordTrade(trade, true);
    expect(opened).withContext('the notice in the plan box is in view').not.toHaveBeenCalled();

    place.and.returnValue({top: -900} as DOMRect);
    page.recordTrade({...trade, holding: {symbol: 'ACME', shares: 8, price: 50}, text: 'Bought 4 more shares of ACME at 50.00.'}, true);
    expect(String(opened.calls.mostRecent().args[0])).toMatch(/^Bought 4 more shares of ACME at 50\.00\./);
    expect(opened.calls.mostRecent().args[1]).toBe('Undo');
  });

  // Several purchases recorded together (the stocks ticked in "Could add"): one save, one sentence, one Undo.
  it('records several purchases in one step: every holding and the cash, named in one sentence, with one Undo for all', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    page.savePosition({symbol: 'ZED', shares: 50, price: 30});
    page.recordTrades([
      {symbol: 'ACME', holding: {symbol: 'ACME', shares: 40, price: 50}, cashChange: -2000, text: 'Added 40 shares of ACME at 50.00.'},
      {symbol: 'ZED', holding: {symbol: 'ZED', shares: 100, price: 25}, cashChange: -1000, text: 'Bought 50 more shares of ZED at 20.00.'},
      {symbol: 'TOOL', holding: {symbol: 'TOOL', shares: 5, price: 10}, cashChange: -50, text: 'Added 5 shares of TOOL at 10.00.'},
    ]);
    fixture.detectChanges();
    expect(Object.keys(page.portfolio.positions).sort()).toEqual(['ACME', 'TOOL', 'ZED']);
    expect(page.portfolio.positions['ZED']).toEqual(jasmine.objectContaining({shares: 100, price: 25}));
    expect(page.portfolio.cash).toBe(1950);
    expect(say(part(fixture, 'app-positions-card .notice'))).toContain('Recorded 3 purchases: ACME, ZED and TOOL. Cash is now $1,950.');

    page.undoChange();
    expect(Object.keys(page.portfolio.positions)).withContext('all three taken back').toEqual(['ZED']);
    expect(page.portfolio.positions['ZED']).toEqual(jasmine.objectContaining({shares: 50, price: 30}));
    expect(page.portfolio.cash).toBe(5000);
  });

  it('says a removal made on the portfolio\'s view in the plan box only: its notice is in view there', () => {
    const fixture = create(), page = fixture.componentInstance;
    const opened = spyOn(fixture.debugElement.injector.get(MatSnackBar), 'open');
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    page.removePosition('ACME');
    fixture.detectChanges();
    expect(opened).not.toHaveBeenCalled();
    expect(say(part(fixture, 'app-positions-card .notice'))).toContain('Removed ACME from what you own.');
  });

  // How far the stocks of the shown portfolio are one bet: said from what each is worth today and from the year of
  // prices the page has loaded, in place of the sentence that quoted a figure for the last month.
  it('works out for "What you own" how far the stocks of the shown portfolio are one bet', () => {
    const fixture = create(), page = fixture.componentInstance;
    // Two stocks whose prices go up and down on the same days, by the same amounts.
    const closes = [100];
    for (let i = 0; i < 252; i++) {
      closes.push(closes[i] * (1 + [0.02, 0.02, -0.02, -0.02][i % 4]));
    }
    const loaded = (page as unknown as { stocksBySymbol: Map<string, unknown> }).stocksBySymbol;
    ['ACME', 'ZED'].forEach(symbol => loaded.set(symbol, makeStock({symbol, price: 100, closes})));
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    page.savePosition({symbol: 'ZED', shares: 10, price: 100});
    expect(page.positionsTogether).toBe('Both of your stocks are in Technology. Over the past year your stocks moved like one stock.');
    // The same as figures, for the place beside the headline of "What you own".
    expect(page.positionsBet.map(it => [it.label, it.value])).toEqual([['Biggest sector', 'Technology, both stocks'], ['Moved like', 'one stock, not 2']]);

    // A third holding whose quote did not load: the sentence would be about two stocks under a headline of three.
    // NO PRICE says what to do; until then the sentence is not shown.
    page.savePosition({symbol: 'GONE', shares: 5, price: 20});
    expect(page.positionsTogether).withContext('a holding has no price').toBe('');
    expect(page.positionsBet).withContext('nor the figures').toEqual([]);
  });

  it('saves the level for taking a profit with the portfolio, and takes a save without one as "no level"', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10, takeProfitPercent: 15});
    expect(page.portfolio.takeProfitPercent).toBe(15);
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    expect(page.portfolio.takeProfitPercent).toBeUndefined();
  });

  // The owner weighs what all their accounts hold when buying for one: "This week's buy" is handed the other
  // portfolios, spends from the ones ticked, and keeps each portfolio's own settings with that portfolio.
  it('hands this week\'s buy the portfolios it counts, each with its own settings, and keeps them with each portfolio', () => {
    const fixture = create(), page = fixture.componentInstance;
    const box = () => fixture.debugElement.query(By.directive(PortfolioTableComponent)).componentInstance as PortfolioTableComponent;
    page.saveSettings({cash: 5000});
    const first = page.book.active, firstName = page.book.portfolios[0].name;
    page.addPortfolio('Savings');
    page.saveSettings({cash: 700});
    fixture.detectChanges();
    const second = page.book.active;
    expect(second).not.toBe(first);
    expect(page.moveOthers).toEqual([{id: first, name: firstName}]);
    expect(box().portfolios.map(p => p.id)).withContext('the shown one alone until another is ticked').toEqual([second]);
    page.saveCountWith([first]);
    fixture.detectChanges();
    expect(page.portfolio.countWith).toEqual([first]);
    expect(box().portfolios.map(p => [p.id, p.cash])).withContext('the shown one first').toEqual([[second, 700], [first, 5000]]);
    // A setting of the other portfolio is kept with that one, not with the one shown.
    page.saveMoveSettings({id: first, planBudgetPercent: 4});
    fixture.detectChanges();
    const other = page.book.portfolios.find(p => p.id === first)!;
    expect(other.planBudgetPercent).toBe(4);
    expect(page.portfolio.planBudgetPercent).toBeUndefined();
    expect(box().portfolios[1]).toEqual(jasmine.objectContaining({budgetPercent: 4}));
    expect(Object.keys(box().portfolios[1])).not.toContain('wholeShares');
    // A change of the plan box's own settings keeps the move's.
    page.saveSettings({cash: 800});
    expect(page.portfolio.countWith).toEqual([first]);
    page.saveCountWith([]);
    expect(page.portfolio.countWith).toBeUndefined();
  });

  // A purchase recorded from one portfolio's part of the move is saved in that portfolio, whichever is shown.
  it('records the purchases from this week\'s buy in the portfolio they were bought in', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000});
    const first = page.book.active;
    page.addPortfolio('Savings');
    page.saveSettings({cash: 700});
    page.recordMoveTrades({id: first, trades: [
      {symbol: 'ACME', holding: {symbol: 'ACME', shares: 10, price: 50}, cashChange: -500, text: 'Added 10 shares of ACME at 50.00.'},
      {symbol: 'BOLT', holding: {symbol: 'BOLT', shares: 4, price: 25}, cashChange: -100, text: 'Added 4 shares of BOLT at 25.00.'},
    ]});
    const other = page.book.portfolios.find(p => p.id === first)!;
    expect(Object.keys(other.positions).sort()).toEqual(['ACME', 'BOLT']);
    expect(other.cash).toBe(4400);
    expect(Object.keys(page.portfolio.positions)).toEqual([]);
    expect(page.portfolio.cash).toBe(700);
    // Kept with that portfolio as this week's buys (a review, 2026-11-29: the box proposed the same buy again), and
    // handed back to the box; one Undo takes both back.
    expect(other.weekBuys).toEqual([{symbol: 'ACME', dollars: 500, day: page.today}, {symbol: 'BOLT', dollars: 100, day: page.today}]);
    page.saveCountWith([first]);
    fixture.detectChanges();
    const box = fixture.debugElement.query(By.directive(PortfolioTableComponent)).componentInstance as PortfolioTableComponent;
    expect(box.portfolios.find(p => p.id === first)!.boughtThisWeek).toEqual([{symbol: 'ACME', dollars: 500}, {symbol: 'BOLT', dollars: 100}]);
    expect(box.portfolios.find(p => p.id !== first)!.boughtThisWeek).toBeUndefined();
  });

  // Added to a stock already held: what this week's buy spent is the cost added, not the whole holding.
  it('keeps as this week\'s buy only the cost added to a holding, and only buys of the past 7 days', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000});
    const id = page.book.active;
    page.savePosition({symbol: 'ACME', shares: 10, price: 40, day: '2026-01-05'});
    page['updateBook']({...page.book, portfolios: page.book.portfolios.map(p => ({...p, weekBuys: [{symbol: 'OLD', dollars: 300, day: '2020-01-01'}]}))});
    page.recordMoveTrades({id, trades: [
      {symbol: 'ACME', holding: {symbol: 'ACME', shares: 15, price: 43.333333}, cashChange: -250, text: 'Bought 5 more shares of ACME.'},
    ]});
    expect(page.portfolio.weekBuys).withContext('the one of 2020 is gone').toEqual([{symbol: 'ACME', dollars: 250, day: page.today}]);
    page.undoChange();
    expect(page.portfolio.weekBuys).toEqual([{symbol: 'OLD', dollars: 300, day: '2020-01-01'}]);
  });

  // The third setting of a portfolio, beside its cash and its limit: the share to keep outside stocks.
  it('saves the share to keep outside stocks with the cash and the limit, and takes it away again', () => {
    const fixture = create(), page = fixture.componentInstance;
    page.saveSettings({cash: 5000, lossBudgetPercent: 10, reservePercent: 20});
    expect([page.portfolio.cash, page.portfolio.lossBudgetPercent, page.portfolio.reservePercent]).toEqual([5000, 10, 20]);
    page.savePosition({symbol: 'ACME', shares: 10, price: 100});
    expect(page.portfolio.reservePercent).withContext('kept when something else of the portfolio changes').toBe(20);
    page.saveSettings({cash: 5000, lossBudgetPercent: 10});
    expect(page.portfolio.reservePercent).withContext('the field was emptied').toBeUndefined();
  });

});

// The view has two AIs and one button (the owner, 2026-11-29: "AI native, AI driven"). The reader on this computer
// answers one question at a time, so the holdings are asked first and the buy once that is answered.
describe('WatchlistTableComponent: the one "Ask the AI" of the Portfolio view', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule]});
  });
  const yes = {can: true, busy: false, why: ''};
  const no = {can: false, busy: false, why: 'nothing to ask'};
  function page() {
    const fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'portfolio');
    fixture.detectChanges();
    const buy = fixture.debugElement.query(By.directive(PortfolioTableComponent)).componentInstance as PortfolioTableComponent;
    const ai = TestBed.inject(PortfolioAiService);
    spyOn(buy, 'askAi');
    // The question about what is held is taken, and answered when the test says so (`onPortfolioAi`).
    const asked = spyOn(ai, 'askAbout').and.returnValue(of('asking'));
    return {fixture, it: fixture.componentInstance, buy, asked, hidden: fixture.componentInstance as unknown as { onPortfolioAi(asking: boolean): void }};
  }

  // One table (prototype 4, layout U; the owner, 2026-11-29: "the portfolio needs to clearly show positions plus
  // sugestion and new additions if any"): the box "What you own" and the box "This week's buy" are its parts now.
  it('places the bar once, and one table in the box for what there is to do', () => {
    const {fixture} = page();
    const view = (fixture.nativeElement as HTMLElement).querySelector('.view-portfolio')!;
    expect(Array.from(view.querySelectorAll('app-positions-card')).map(it => it.getAttribute('part'))).toEqual(['bar']);
    expect(view.querySelector('app-buy-move')).withContext('the buy is a part of the table').toBeNull();
    // One box for what there is to do: the two steps of the plan no row can say, the table, the notes on buying.
    expect(Array.from(view.querySelector('section.todo-box')!.children).map(it => it.tagName.toLowerCase()))
      .toEqual(['app-plan-card', 'app-portfolio-table', 'app-plan-card']);
    expect(view.querySelector('section.todo-box')!.getAttribute('aria-labelledby')).withContext('named by the line in the strip').toBe('todo-lead');
    expect(view.querySelectorAll('#todo-lead').length).toBe(1);
  });

  // What there is to do is named once, at the top of the box: the plan's steps about holdings that ask for something,
  // then how many stocks "This week's buy" buys here. The plan's own BUY line is gone: the buy is the BUY.
  it('names what there is to do once, at the top of the box, and says so when there is nothing', () => {
    const {fixture, it: view} = page();
    const lead = () => ((fixture.nativeElement as HTMLElement).querySelector('.todo-lead')!.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(lead()).withContext('while the first prices arrive').toBe('Your portfolio');
    const step = (kind: string, verb: string, symbols: string[]) => ({kind, verb, text: 'What to do.', why: 'Why.', items: symbols.map(symbol => ({symbol}))});
    spyOnProperty(view, 'working').and.returnValue(false);
    Object.assign(view, {
      plan: [step('trim', 'SELL SOME', ['AAA']), step('buy', 'BUY', []), step('level', 'YOUR LEVEL', ['BBB']), step('hold', 'KEEP', ['CCC'])],
      moveShown: {buys: [{symbol: 'DDD', amount: 500}, {symbol: 'EEE', amount: 400}], ask: {can: false, busy: false, why: ''}},
    });
    fixture.detectChanges();
    expect(lead()).toBe('To do: SELL SOME 1 stock · BUY 2 stocks');
    // The tab of the portfolio shown says the same as that line (its dots, and the words at the pointer).
    expect(view.tabsToDo[view.shownId]).toEqual({kinds: ['trim', 'buy'], says: 'to do: SELL SOME 1 stock, BUY 2 stocks'});
    expect(view.tabsToDo).withContext('the same object while nothing changed').toBe(view.tabsToDo);
    Object.assign(view, {plan: [step('hold', 'KEEP', ['CCC'])], moveShown: {buys: [], ask: {can: false, busy: false, why: ''}}});
    fixture.detectChanges();
    expect(lead()).toBe('Nothing to do today');
    expect(view.tabsToDo[view.shownId]).toEqual({kinds: [], says: 'nothing to do today'});
    // Whatever else the plan asks (a limit to set) is in the heading as it is on the tab: "Nothing to do today" stood
    // over an amber dot.
    Object.assign(view, {plan: [step('setup', 'YOUR LIMIT', []), step('hold', 'KEEP', ['CCC'])]});
    fixture.detectChanges();
    expect(lead()).toBe('To do: YOUR LIMIT');
    expect(view.tabsToDo[view.shownId]).toEqual({kinds: ['setup'], says: 'to do: YOUR LIMIT'});
    Object.assign(view, {moveShown: {buys: [{symbol: 'DDD', amount: 500}], ask: {can: false, busy: false, why: ''}}});
    fixture.detectChanges();
    expect(lead()).toBe('To do: YOUR LIMIT · BUY 1 stock');
    Object.assign(view, {plan: [step('hold', 'KEEP', ['CCC'])], moveShown: {buys: [], ask: {can: false, busy: false, why: ''}}});
    fixture.detectChanges();
    // What the buy buys in another portfolio counted is in the table under it, so it is named here too.
    Object.assign(view, {moveShown: {buys: [], ask: {can: false, busy: false, why: ''}, elsewhere: [{name: 'Savings', count: 2}]}});
    fixture.detectChanges();
    expect(lead()).toBe('To do: BUY 2 stocks in Savings');
    expect(view.tabsToDo[view.shownId].kinds).withContext('a purchase in another portfolio is not this tab\'s').toEqual([]);
    Object.assign(view, {moveShown: {buys: [{symbol: 'DDD', amount: 500}], ask: {can: false, busy: false, why: ''}, elsewhere: [{name: 'Savings', count: 1}]}});
    fixture.detectChanges();
    expect(lead()).toBe('To do: BUY 1 stock · BUY 1 stock in Savings');
  });

  it('asks the buy alone when only the buy can be asked', () => {
    const {it: view, buy, asked} = page();
    view.ask = oneAsk(yes, no);
    view.askTheAi();
    expect(buy.askAi).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it('asks about the holdings first, and the buy once that is answered', () => {
    const {it: view, buy, asked, hidden} = page();
    view.ask = oneAsk(yes, yes);
    view.askTheAi();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(buy.askAi).not.toHaveBeenCalled();
    expect(view.ask.busy).withContext('grey while either answers').toBeTrue();
    hidden.onPortfolioAi(true);
    expect(buy.askAi).not.toHaveBeenCalled();
    hidden.onPortfolioAi(false);
    expect(buy.askAi).toHaveBeenCalledTimes(1);
  });

  it('asks about the holdings alone when the buy is answered already', () => {
    const {it: view, buy, asked, hidden} = page();
    view.ask = oneAsk(no, yes);
    view.askTheAi();
    hidden.onPortfolioAi(true);
    hidden.onPortfolioAi(false);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(buy.askAi).not.toHaveBeenCalled();
  });

  // A question that is not taken does not leave the button grey for good: the AI was busy with another question, is
  // not set up on this computer, or refused. Only a refusal goes on to the buy; a busy reader would refuse that too.
  it('gives the button back when the question about the holdings is not taken', () => {
    for (const [step, thenBuy] of [['busy', 0], ['not-installed', 0], ['failed', 1]] as const) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule]});
      const {it: view, buy, asked} = page();
      asked.and.returnValue(of(step));
      view.ask = oneAsk(yes, yes);
      view.askTheAi();
      expect(view['standsBusy']).withContext(step).toBeFalse();
      expect(view['run']).withContext(step).toBeUndefined();
      expect(view.ask.busy).withContext(step).toBeFalse();
      expect(buy.askAi).withContext(step).toHaveBeenCalledTimes(thenBuy);
    }
  });

  // A review, 2026-11-30: what is sent could not be put together (the day's prices failed to load), the question
  // ended in an error nothing caught, and the button stayed grey until the page was loaded again.
  it('gives the button back when the question about the holdings could not be put together', () => {
    const {it: view, buy, asked} = page();
    asked.and.returnValue(throwError(() => new Error('no prices')));
    view.ask = oneAsk(yes, yes);
    view.askTheAi();
    expect(view['standsBusy']).toBeFalse();
    expect(view['run']).toBeUndefined();
    expect(view.ask.busy).toBeFalse();
    expect(buy.askAi).not.toHaveBeenCalled();
  });

  // The same review: the answer about one portfolio started the buy's question about whichever was shown by then.
  it('does not ask about the buy of another portfolio once the holdings are answered', () => {
    const {it: view, buy, hidden} = page();
    view.ask = oneAsk(yes, yes);
    view.askTheAi();
    hidden.onPortfolioAi(true);
    view['run']!.portfolio = 'the portfolio shown a minute ago';
    hidden.onPortfolioAi(false);
    expect(buy.askAi).not.toHaveBeenCalled();
    expect(view['run']).toBeUndefined();
    expect(view.ask.busy).toBeFalse();
  });

  // And an answer that stops before the server took this window's question (another window's question ended) starts
  // nothing: the buy waits for the answer to the question this window asked.
  it('waits with the buy until its own question about the holdings was taken and answered', () => {
    const {it: view, buy, asked, hidden} = page();
    const taken = new Subject<AiStep>();
    asked.and.returnValue(taken);
    view.ask = oneAsk(yes, yes);
    view.askTheAi();
    hidden.onPortfolioAi(false);
    expect(buy.askAi).withContext('not taken yet').not.toHaveBeenCalled();
    taken.next('asking');
    hidden.onPortfolioAi(true);
    hidden.onPortfolioAi(false);
    expect(buy.askAi).toHaveBeenCalledTimes(1);
  });

  it('asks only what it is told to when the page asks by itself, and the buy by the look-first way of the table', () => {
    const {it: view, buy, asked} = page();
    const itself = spyOn(buy, 'askUnlessAnswered');
    view.ask = oneAsk(yes, yes);
    view.askTheAi({stands: false, move: true}, {move: 'move:p1:the buy shown', fingerprint: 'the buy shown', storage: undefined});
    expect(asked).not.toHaveBeenCalled();
    expect(itself).toHaveBeenCalledTimes(1);
    expect(itself.calls.mostRecent().args[0]).withContext('the buy it means').toBe('the buy shown');
    expect(buy.askAi).withContext('the way a click asks').not.toHaveBeenCalled();
  });
});

// The owner, 2026-11-29: "AI needs to trigger automatically so that I don't have to click the button". The page asks
// by itself a few seconds after the last change, what is out of date and no more, each thing once.
describe('WatchlistTableComponent: the Portfolio view asks its AI by itself', () => {
  const yes = {can: true, busy: false, why: ''};
  const no = {can: false, busy: false, why: 'nothing to ask'};
  function page(on: boolean) {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: on ? [{provide: AUTO_ASK, useValue: true}] : [],
    });
    const fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'portfolio');
    fixture.detectChanges();
    const view = fixture.componentInstance;
    const buy = fixture.debugElement.query(By.directive(PortfolioTableComponent)).componentInstance as PortfolioTableComponent;
    spyOn(buy, 'askAi');
    // By itself the page asks through the table's look-first way; here the server keeps no answer, so it asks.
    const itself = spyOn(buy, 'askUnlessAnswered').and.callFake((_?: string, told?: (step: AiStep | 'answered' | 'gone') => void) => told?.('asking'));
    const ai = TestBed.inject(PortfolioAiService);
    const asked = spyOn(ai, 'askAbout').and.returnValue(of('asking'));
    const looked = spyOn(ai, 'refresh').and.returnValue(of(undefined));
    spyOnProperty(view, 'working').and.returnValue(false);
    // A buy that can be asked about, as "This week's buy" says it; nothing held, so no reading of holdings is wanted.
    const offer = (key: string, can = true) => {
      Object.assign(view, {moveShown: {buys: [{symbol: 'AAA', amount: 500}], ask: can ? yes : no, askKey: key}});
      view['refreshAsk']();
    };
    return {fixture, view, buy, itself, asked, looked, offer};
  }

  it('asks nothing by itself unless the app turns it on', fakeAsync(() => {
    const {buy, itself, asked, looked, offer} = page(false);
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS * 3);
    expect(buy.askAi).not.toHaveBeenCalled();
    expect(itself).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
    expect(looked).not.toHaveBeenCalled();
  }));

  it('asks about a buy once it has stood for a few seconds, and never the same buy twice', fakeAsync(() => {
    const {view, buy, itself, looked, offer} = page(true);
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS - 500);
    expect(itself).withContext('not while it may still change').not.toHaveBeenCalled();
    offer('p1=60|p1:AAA');
    tick(SETTLE_MS - 500);
    expect(itself).withContext('the wait starts again with every change').not.toHaveBeenCalled();
    tick(500);
    expect(itself).toHaveBeenCalledTimes(1);
    // First it looked at what the server keeps: another window may have asked meanwhile.
    expect(looked).toHaveBeenCalledTimes(1);
    expect(buy.askAi).withContext('a click\'s way of asking is not the page\'s own').not.toHaveBeenCalled();
    // The same buy again (the answer failed, the page was looked at again): not asked a second time by itself.
    offer('p1=60|p1:AAA');
    tick(SETTLE_MS * 2);
    expect(itself).toHaveBeenCalledTimes(1);
    expect(looked).withContext('nothing wanted: the server is not asked either').toHaveBeenCalledTimes(1);
    // Another buy is another question.
    offer('p1=60|p1:BBB');
    tick(SETTLE_MS);
    expect(itself).toHaveBeenCalledTimes(2);
    view.ngOnDestroy();
  }));

  it('asks at most three buys a day by itself: the button asks beyond that', fakeAsync(() => {
    const {view, buy, itself, offer} = page(true);
    for (const key of ['a', 'b', 'c', 'd', 'e']) {
      offer(`p1=50|p1:${key}`);
      tick(SETTLE_MS);
    }
    expect(itself).toHaveBeenCalledTimes(3);
    view.askTheAi();
    expect(buy.askAi).withContext('a click still asks, at once').toHaveBeenCalledTimes(1);
    view.ngOnDestroy();
  }));

  // Another window asked about this very buy since this one looked: the table takes that answer, nothing is asked,
  // and nothing is counted against the day.
  it('does not count a buy that turned out to be answered already', fakeAsync(() => {
    const {view, itself, offer} = page(true);
    itself.and.callFake((_?: string, told?: (step: AiStep | 'answered' | 'gone') => void) => told?.('answered'));
    for (const key of ['a', 'b', 'c', 'd']) {
      offer(`p1=50|p1:${key}`);
      tick(SETTLE_MS);
    }
    expect(itself).withContext('none of them was a question that went out').toHaveBeenCalledTimes(4);
    view.ngOnDestroy();
  }));

  // A review, 2026-11-30: a buy the AI was too busy for was counted as asked and never asked again by itself.
  it('asks a buy again once the AI may be free, when it was busy with another question, and counts it only once it went out', fakeAsync(() => {
    const {view, itself, offer} = page(true);
    itself.and.callFake((_?: string, told?: (step: AiStep | 'answered' | 'gone') => void) => told?.('busy'));
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS);
    expect(itself).toHaveBeenCalledTimes(1);
    expect(itself.calls.mostRecent().args[0]).withContext('the buy it means, by its fingerprint').toBe('p1=50|p1:AAA');
    expect(localStorage.getItem(AUTO_COUNTS_KEY)).withContext('nothing went out').toBeNull();
    tick(BUSY_RETRY_MS - 1000);
    expect(itself).withContext('not before the AI may be free').toHaveBeenCalledTimes(1);
    itself.and.callFake((_?: string, told?: (step: AiStep | 'answered' | 'gone') => void) => told?.('asking'));
    tick(1000 + SETTLE_MS);
    expect(itself).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(AUTO_COUNTS_KEY)!).counts).toEqual({'move:p1': 1});
    view.ngOnDestroy();
    flush();
  }));

  // The buy shown is another one by the time its turn comes: nothing is asked in its place, and the first is not
  // held to have been asked.
  it('may ask a buy later that was gone when its turn came', fakeAsync(() => {
    const {view, itself, offer} = page(true);
    itself.and.callFake((_?: string, told?: (step: AiStep | 'answered' | 'gone') => void) => told?.('gone'));
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS);
    expect(itself).toHaveBeenCalledTimes(1);
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS);
    expect(itself).withContext('its turn comes again').toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(AUTO_COUNTS_KEY)).toBeNull();
    view.ngOnDestroy();
  }));

  it('does not ask while the Watchlist is the view shown, and asks once the Portfolio view is back', fakeAsync(() => {
    const {fixture, view, itself, offer} = page(true);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    offer('p1=50|p1:AAA');
    tick(SETTLE_MS * 2);
    expect(itself).not.toHaveBeenCalled();
    fixture.componentRef.setInput('shows', 'portfolio');
    fixture.detectChanges();
    tick(SETTLE_MS);
    expect(itself).toHaveBeenCalledTimes(1);
    view.ngOnDestroy();
    flush();
  }));

  it('asks nothing once the page is gone', fakeAsync(() => {
    const {view, itself, looked, offer} = page(true);
    offer('p1=50|p1:AAA');
    view.ngOnDestroy();
    tick(SETTLE_MS * 2);
    expect(itself).not.toHaveBeenCalled();
    expect(looked).not.toHaveBeenCalled();
  }));
});
