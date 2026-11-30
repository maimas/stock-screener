import {TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {of} from "rxjs";
import {CouldAddComponent} from "./could-add.component";
import {Recommendation, SizingInput} from "../recommendations";
import {TestedCases} from "../sizing";
import {MicrosoftMoneyService, Stock} from "../../api/microsoft-money.service";
import {flatCloses, makeStock, reportedQuarters} from "../testing/fixtures";
import {TestedChecksCellComponent} from "../cells/tested-checks/tested-checks-cell.component";
import {By} from "@angular/platform-browser";
import {TESTED_CHECKS_COLUMN} from "../tested-checks";

const MIDDLE: TestedCases = {group: 'middle', lossPercent: 31, typicalPercent: -0.1, gainPercent: 56};
const ACME: Recommendation = {
  symbol: 'ACME', cases: MIDDLE,
  size: {sharePercent: 12.2, dollars: 1220, loss: 378.2, gain: 683.2, capped: false},
  fit: {holdings: 3, sector: 'Energy', sameSector: 0, tied: 0.31, recent: 0.2, with: [], close: false},
};
const SIZING: SizingInput = {portfolioValue: 10_000, limitPercent: 20, holdings: []};

// Backlog story #1: the investor checks that passed their tests stand on the rows of "Could add" too.
describe('CouldAddComponent: the tested investor checks', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [CouldAddComponent, NoopAnimationsModule],
    providers: [provideHttpClient(), provideHttpClientTesting(), {provide: MicrosoftMoneyService, useValue: {getMarket: () => of({})}}],
  }));

  function create(stocks: ReadonlyMap<string, Stock>) {
    const fixture = TestBed.createComponent(CouldAddComponent);
    Object.entries({recommendations: [ACME], portfolio: 'Brokerage', marked: 1, sizing: SIZING, cash: 1000, stocks})
      .forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    return fixture;
  }
  const headings = (el: HTMLElement) => Array.from(el.querySelectorAll('.table-scroll thead th')).map(it => (it.textContent ?? '').replace(/\s+/g, ' ').trim());

  it('has no column while the stocks\' numbers are not at hand', () => {
    const fixture = create(new Map());
    expect(headings(fixture.nativeElement)).not.toContain(TESTED_CHECKS_COLUMN);
  });

  it('shows the column, a cell a row, once they are; its heading orders nothing', () => {
    const acme = makeStock({symbol: 'ACME', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80)});
    const fixture = create(new Map([['ACME', acme]]));
    const el = fixture.nativeElement as HTMLElement;
    expect(headings(el)).toContain(TESTED_CHECKS_COLUMN);
    expect(el.querySelector('th.checks-head button')).withContext('no sort button').toBeNull();
    const cells = fixture.debugElement.queryAll(By.directive(TestedChecksCellComponent));
    expect(cells.length).toBe(1);
    expect((cells[0].componentInstance as TestedChecksCellComponent).checks?.tip).toContain('Neither tested check applies');
    // The heading over the owned rows spans the new column too.
    expect(fixture.componentInstance.columnCount).toBe(el.querySelectorAll('.table-scroll thead th').length);
  });
});
