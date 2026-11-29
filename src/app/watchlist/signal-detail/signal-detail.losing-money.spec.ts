import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {TestBed} from "@angular/core/testing";
import {AnnualStatements} from "../../api/microsoft-money.service";
import {SignalDetailComponent} from "./signal-detail.component";
import {ReadingService} from "../reading.service";
import {FakeReadings} from "../testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "../testing/fixtures";
import {MORE_STORAGE_KEY} from "../more/more.service";

const DAY = 86_400_000;
const isoDay = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);

/** A DIP BUY (20% below its high, sales +20%) whose latest yearly report, ended 10 months ago and filed 8 months ago, shows `netIncome`. */
function dipBuyReporting(netIncome: number) {
  const stock = makeStock({
    symbol: 'ABCD', price: 80, high52: 100,
    quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80),
  });
  stock.equity.analysis.annualStatements = {
    latest: {netIncome, endDate: `${isoDay(300 * DAY)}T00:00:00Z`, sourceDate: `${isoDay(240 * DAY)}T00:00:00Z`},
  } as unknown as AnnualStatements;
  return stock;
}

function riskRows(netIncome: number): string[][] {
  TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
  const fixture = TestBed.createComponent(SignalDetailComponent);
  fixture.componentRef.setInput('stock', dipBuyReporting(netIncome));
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const risk = Array.from(el.querySelectorAll('.about-stock section')).find(it => it.querySelector('h4')?.textContent?.trim() === 'Risk of this stock')!;
  return Array.from(risk.querySelectorAll('dl.mark-facts > div')).map(row => [clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
}

describe('SignalDetailComponent: a DIP BUY that is losing money (pre-registered #10)', () => {
  beforeEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  it('says under "Risk of this stock" what bad case it is counted at, beside its group\'s: a name and a figure', () => {
    const rows = riskRows(-3e6);
    expect(rows.map(it => it[0])).toEqual(['Swings', 'Fell a further 20%', 'Losing money']);
    expect(rows[2][1]).toMatch(/^Bad case −\d+% \((calm|volatile) DIP BUYs: −\d+%\) · a net loss in its latest yearly report$/);
  });

  it('has no such line when the latest yearly report shows a profit', () => {
    expect(riskRows(5e6).map(it => it[0])).toEqual(['Swings', 'Fell a further 20%']);
  });
});
