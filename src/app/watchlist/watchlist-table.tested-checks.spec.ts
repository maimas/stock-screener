import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {By} from "@angular/platform-browser";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {VIEW_HEADING} from "./claude-view";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";
import {TestedChecksCellComponent} from "./cells/tested-checks/tested-checks-cell.component";
import {TESTED_CHECKS_COLUMN, TESTED_CHECKS_HELP} from "./tested-checks";

// Backlog story #1: the investor checks that passed their tests stand on the DIP BUY rows of the Watchlist.
describe('WatchlistTableComponent: the tested investor checks', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;

  // ABCD is marked DIP BUY (20% below its high, growing); FLAT is not growing, so it is not.
  const dip = makeStock({symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80)});
  const flat = makeStock({symbol: 'FLAT', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 100}), closes: flatCloses(250, 80)});

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchlistTableComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [{provide: ClaudeViewService, useValue: new FakeClaudeViews()}, {provide: ReadingService, useValue: new FakeReadings()}],
    });
    fixture = TestBed.createComponent(WatchlistTableComponent);
    fixture.componentRef.setInput('shows', 'watchlist');
    fixture.detectChanges();
    const page = fixture.componentInstance, first = page.watchLists[0];
    first.dataSource.data = [dip, flat];
    first.state = 'ready';
    page.shownLists = [first];
    page.setView('decision');
    fixture.detectChanges();
  });

  const page = () => fixture.componentInstance;

  it('is a column of the short view, after Claude\'s view, which stays right beside the mark', () => {
    const list = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.lists > section.list')!;
    const shown = Array.from(list.querySelectorAll('th')).map(it => (it.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    expect(shown).toContain(TESTED_CHECKS_COLUMN);
    expect(shown[shown.indexOf('Mark · dropped') + 1]).toBe(VIEW_HEADING);
    expect(shown.indexOf(TESTED_CHECKS_COLUMN)).toBeGreaterThan(shown.indexOf(VIEW_HEADING));
  });

  it('cannot order the rows, and says what it is at its heading', () => {
    const def = page().tableDefinition.find(it => it.columnName === 'testedChecks')!;
    expect(def.sortValue).toBeUndefined();
    expect(def.columnTooltip).toBe(TESTED_CHECKS_HELP);
  });

  it('works the checks out for the DIP BUY row only', () => {
    const cells = fixture.debugElement.queryAll(By.directive(TestedChecksCellComponent)).map(it => it.componentInstance as TestedChecksCellComponent);
    expect(cells.length).toBe(2);
    const withChecks = cells.filter(it => !!it.checks);
    expect(withChecks.length).withContext('the DIP BUY row').toBe(1);
    // The made-up stock has no yearly statements, so neither check applies: a dash, and why under the pointer.
    expect(withChecks[0].checks!.checks).toEqual([]);
    expect(withChecks[0].checks!.tip).toContain('Neither tested check applies');
  });
});
