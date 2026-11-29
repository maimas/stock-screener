import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";
import {jumpNote, priceJumpFor} from "./price-jump";
import {Stock} from "../api/microsoft-money.service";

// A blind review (2026-11-28) found one stock of the development lists 637% "volatile" in orange and thousands of
// percent up in green: one day of its year of prices was 8.9 times the day before. Pre-registered #12 decided, before
// it was run, what a guard may do: it fired on 2.8% of the tested DIP BUYs, all real moves, so it only flags. The mark
// stays; the figures worked out from the prices lose their colour and say what they include.
describe('WatchlistTableComponent: a stock whose price jumped by a share split\'s ratio in a day', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;
  const quarters = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120});
  /** Halved from one day to the next, as an unadjusted 2-for-1 split would show; the year's figures say -50%. */
  const halved = (): Stock => {
    const stock = makeStock({symbol: 'ABCD', price: 40, high52: 100, quarters, closes: [...flatCloses(200, 80), ...flatCloses(50, 40)]});
    stock.quote!.return1Year = -50;
    stock.quote!.return6Month = -50;
    stock.quote!.return1Week = 0;
    return stock;
  };
  const steady = (): Stock => {
    const stock = makeStock({symbol: 'EFGH', price: 80, high52: 100, quarters, closes: flatCloses(250, 80)});
    stock.quote!.return1Year = -20;
    return stock;
  };
  const page = () => fixture.componentInstance;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const cell = (symbol: string, column: string): HTMLElement =>
    fixture.nativeElement.querySelector(`.lists [data-symbol="${symbol}"]`)!.closest('tr')!.querySelector(`td.mat-column-${column}`)!;
  const tipIn = (element: HTMLElement): string => {
    const holder = fixture.debugElement.queryAll(By.directive(MatTooltip)).find(it => element.contains(it.nativeElement));
    return holder ? holder.injector.get(MatTooltip).message : '';
  };
  let jumped: Stock;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: new FakeClaudeViews()}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    const [one] = page().watchLists;
    jumped = halved();
    one.symbols = ['ABCD', 'EFGH'];
    one.dataSource.data = [jumped, steady()];
    one.state = 'ready';
    page().shownLists = [one];
    (page() as unknown as { refreshSummary(): void }).refreshSummary();
    fixture.detectChanges();
  });

  it('keeps the swings figure, without the colour of "volatile", and says "jump" with what it includes', () => {
    const swings = cell('ABCD', 'volatility');
    expect(priceJumpFor(jumped)).withContext('the day is found').toBeDefined();
    const parts = (within: Element) => Array.from(within.querySelectorAll('.value, .label')).map(it => say(it)).join(' ');
    expect(parts(swings)).toMatch(/^\d+% jump$/);
    expect(swings.querySelector('.value.high')).withContext('not in the colour of the volatile group').toBeNull();
    expect(tipIn(swings)).toBe(jumpNote(priceJumpFor(jumped)!));
    expect(parts(cell('EFGH', 'volatility'))).withContext('a stock without a jump keeps its word').toBe('0% calm');
  });

  it('shows the past year with its sign in the quiet ink, with the same sentence at the pointer', () => {
    page().setView('all');
    fixture.detectChanges();
    const year = cell('ABCD', 'oneYear');
    expect(say(year)).toBe('−50.0%');
    expect(year.querySelector<HTMLElement>('app-percent-change-cell div')!.style.color).toBe('var(--ink-2)');
    expect(tipIn(year)).toBe(jumpNote(priceJumpFor(jumped)!));
    expect(cell('EFGH', 'oneYear').querySelector<HTMLElement>('app-percent-change-cell div')!.style.color)
      .withContext('green and red stay for the others (the owner\'s choice in "All columns")').toBe('var(--loss)');
    expect(tipIn(cell('EFGH', 'oneYear'))).toBe('');
  });

  it('flags a shorter period only when the jump falls inside it', () => {
    page().setView('all');
    fixture.detectChanges();
    expect(tipIn(cell('ABCD', 'sixMonths'))).withContext('50 trading days ago is inside 6 months').toBe(jumpNote(priceJumpFor(jumped)!));
    expect(tipIn(cell('ABCD', 'oneWeek'))).withContext('and not inside the last week').toBe('');
  });

  it('keeps the mark: the guard only flags', () => {
    expect(say(cell('ABCD', 'signal'))).toContain('DIP BUY');
  });
});
