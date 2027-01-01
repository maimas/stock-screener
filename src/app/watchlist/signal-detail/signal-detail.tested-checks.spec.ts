import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {TestBed} from "@angular/core/testing";
import {computeSignal} from "../signal";
import {lynchText, qualityText, TESTED_TAGS} from "../tested-checks";
import {SignalDetailComponent} from "./signal-detail.component";
import {ReadingService} from "../reading.service";
import {FakeReadings} from "../testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "../testing/fixtures";

// The column "Tested checks" went from the tables at the owner's word (2027-01-01); a stock's details still say them.
describe('SignalDetailComponent: the investor checks that passed their tests', () => {
  /** A made-up stock that passes both checks: steady profits, and expensive for its growth. `high` decides its mark. */
  function shownWith(high: number) {
    const stock = makeStock({symbol: 'ABCD', price: 80, high52: high, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80)});
    Object.assign(stock.quote as object, {peRatio: 60, marketCap: 80e9});
    Object.assign(stock.equity.analysis.companyMetrics as object, {debtEquityRatio: 0.3, dilutedEPS3YearGrowth: 3, revenue5YearAverageGrowthRate: 2});
    Object.assign(stock.equity.analysis as object, {annualStatements: Object.fromEntries(Array.from({length: 10}, (_, i) => [String(2016 + i), {
      eps: 2 + i * 0.35, netIncome: (2 + i * 0.35) * 1e9, revenue: 10e9 * (1 + i * 0.08), returnOnEquity: 0.25, netProfitMargin: 22, averagePE: 60,
    }]))});
    TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}],
    });
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', stock);
    fixture.detectChanges();
    return {mark: computeSignal(stock)?.verdict, page: fixture.componentInstance, line: (fixture.nativeElement as HTMLElement).querySelector('.tested-under-wheel')};
  }

  it('say the tags of a DIP under its checklists, with the tests\' figures behind it', () => {
    const {mark, page, line} = shownWith(100);
    expect(mark).toBe('DIP');
    expect(line?.querySelector('.tested-label')?.textContent).toBe('Tested:');
    expect(Array.from(line!.querySelectorAll('.tag')).map(it => it.textContent)).toEqual([TESTED_TAGS['quality'], TESTED_TAGS['lynch-avoids']]);
    expect(page.testedChecks!.tip).toBe(`${qualityText()}\n\n${lynchText()}`);
  });

  it('say nothing for a stock with another mark', () => {
    const {mark, line} = shownWith(82);
    expect(mark).toBe('WATCH');
    expect(line).toBeNull();
  });
});
