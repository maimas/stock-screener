import {ComponentFixture, TestBed} from "@angular/core/testing";
import {HttpClientTestingModule} from "@angular/common/http/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {WatchlistTableComponent} from "./watchlist-table.component";
import {ClaudeViewService} from "./claude-view.service";
import {ReadingService} from "./reading.service";
import {FakeClaudeViews} from "./testing/fake-claude-views";
import {FakeReadings} from "./testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "./testing/fixtures";

// The owner, 2027-01-01, on the column "Tested checks": "remove". The checks stay in a stock's details and in "Could add".
describe('WatchlistTableComponent: the tested investor checks', () => {
  let fixture: ComponentFixture<WatchlistTableComponent>;

  const dip = makeStock({symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80)});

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
    first.dataSource.data = [dip];
    first.state = 'ready';
    page.shownLists = [first];
  });

  (['decision', 'all'] as const).forEach(view => it(`are no column of the tables (view: ${view})`, () => {
    fixture.componentInstance.setView(view);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const heads = Array.from(el.querySelectorAll('th')).map(it => (it.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(heads).toContain('Mark · dropped');
    expect(heads.filter(it => /tested checks/i.test(it))).toEqual([]);
    expect(el.querySelector('td app-tested-checks-cell')).toBeNull();
  }));
});
