import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {makeStock, reportedQuarters, weeklyPattern} from "./testing/fixtures";

// The owner, 2026-12-28, comparing six stocks on the Watchlist: how much of each he has already, what speaks against
// it, one total for the investor checks and the dollars at risk were not to be seen in the rows.
describe('WatchlistTableComponent: overlap, the case against, checks and dollars at risk', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;
  const quarters = reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120});
  const stock = (symbol: string, pattern: number[]) => makeStock({symbol, price: 80, high52: 100, quarters, closes: weeklyPattern(250, pattern)});

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: new FakeClaudeViews()}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    const first = page().watchLists[0];
    first.dataSource.data = [stock('ABCD', [0.05, -0.04, 0.03, -0.05]), stock('TWIN', [0.05, -0.04, 0.03, -0.05]), stock('APRT', [0.05, 0.05, -0.04, -0.04])];
    first.state = 'ready';
    page().shownLists = [first];
    page().savePosition({symbol: 'TWIN', shares: 2, price: 50});
    page().savePosition({symbol: 'APRT', shares: 2, price: 50});
    (page() as any).refreshSummary();
    fixture.detectChanges();
  });

  const page = () => fixture.componentInstance;
  const text = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const cell = (symbol: string, column: string) => {
    const list = (fixture.nativeElement as HTMLElement).querySelector('.lists > section.list')!;
    const row = Array.from(list.querySelectorAll('tr.mat-mdc-row')).find(it => text(it.querySelector('.mat-column-symbol')).startsWith(symbol))!;
    return text(row.querySelector(`.mat-column-${column}`));
  };

  it('says in every row of the short view how many of the stocks held it moved with', () => {
    page().setView('decision');
    fixture.detectChanges();
    expect(cell('ABCD', 'overlap')).toBe('1 of 2');
    expect(cell('TWIN', 'overlap')).withContext('itself not counted').toBe('0 of 1');
  });

  it('has the three others under "All columns"', () => {
    page().setView('all');
    fixture.detectChanges();
    expect(cell('ABCD', 'badQuarter')).toMatch(/^\$\d{3}$/);
    expect(cell('ABCD', 'against')).toBe('—');
    const names = page().tableDefinition.map(it => it.columnName);
    ['overlap', 'against', 'badQuarter', 'investorChecks', 'holders', 'oneYear'].forEach(it => expect(names).toContain(it));
  });

  it('says a dash for the overlap while nothing is held', () => {
    page().book.portfolios.forEach(it => it.positions = {});
    (page() as any).refreshPositions();
    page().setView('decision');
    fixture.detectChanges();
    expect(cell('ABCD', 'overlap')).toBe('—');
  });

  it('keeps each heading\'s hover to 50 words', () => {
    for (const name of ['overlap', 'against', 'badQuarter', 'investorChecks']) {
      const tip = page().tableDefinition.find(it => it.columnName === name)!.columnTooltip!;
      expect(tip.split(/\s+/).length).withContext(name).toBeLessThanOrEqual(50);
    }
  });
});
