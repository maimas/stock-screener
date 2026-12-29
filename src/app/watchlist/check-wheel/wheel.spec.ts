import {TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {Stock} from "../../api/microsoft-money.service";
import {MORE_THEMES} from "../../investors/evaluators-more";
import {makeStock} from "../testing/fixtures";
import {CheckWheelComponent} from "./check-wheel.component";
import {cellPath, labelOf, polar, RING, SHORT_NAMES, wedgeAngles, wedgeSays, wheelOf, wheelSummary, wheelTotal, wheelTotalText} from "./wheel";

const NOW = new Date('2026-11-21T12:00:00Z');

/** A made-up company with the figures several checklists read; every number is invented. */
function acme(): Stock {
  const stock = makeStock({symbol: 'ACME'}) as any;
  stock.quote = {...stock.quote, peRatio: 14, marketCap: 40e9, yieldPercent: 1.2};
  stock.equity.analysis.companyMetrics = {
    ...stock.equity.analysis.companyMetrics, debtEquityRatio: 0.4, currentRatio: 2.1, averageGrossMargin5Year: 55,
    returnOnCapital5YearAverage: 19, operatingMargin: 24, revenue5YearAverageGrowthRate: 9,
  };
  return stock as Stock;
}

describe('The check wheel: the investor checklists by theme', () => {
  it('has a wedge for every theme, in the themes\' own order, and all fifty checks', () => {
    const wheel = wheelOf(acme(), NOW)!;
    expect(wheel.wedges.map(w => w.theme)).toEqual(MORE_THEMES.map(t => t.id));
    expect(wheel.wedges.map(w => w.short)).toEqual(MORE_THEMES.map(t => SHORT_NAMES[t.id]));
    expect(wheel.wedges.reduce((n, w) => n + w.cells.length, 0)).toBe(50);
    wheel.wedges.forEach(w => expect(w.passed + w.failed + w.unknown).toBe(w.cells.length));
  });

  it('keeps every check in the same place whatever the stock, so that two wheels can be compared cell by cell', () => {
    const empty = makeStock({symbol: 'BARE'}) as any;
    empty.equity.analysis.companyMetrics = {};
    const a = wheelOf(acme(), NOW)!, b = wheelOf(empty, NOW);
    // A stock with almost nothing to check still has its wheel while one check could be made; its cells line up.
    if (b) {
      a.wedges.forEach((w, i) => expect(b.wedges[i].cells.map(c => c.check)).toEqual(w.cells.map(c => c.check)));
    }
    expect(a.wedges.find(w => w.theme === 'debt')!.cells.map(c => c.investor)).toContain('Benjamin Graham');
  });

  it('draws nothing for no stock', () => {
    expect(wheelOf(undefined)).toBeUndefined();
  });

  it('says a wedge in words, its count first and then each check with its figure, so it does not rest on colour', () => {
    const says = wedgeSays({
      theme: 'size', label: 'Big, established company', short: 'Big company', passed: 1, failed: 1, unknown: 0,
      cells: [
        {investor: 'Benjamin Graham', check: 'Not a small company (worth at least $2 billion)', result: 'pass', value: '$40.0B'},
        {investor: 'Bill Ackman', check: 'Large', result: 'fail', value: '$1.0B'},
      ],
    });
    expect(says).toBe('Big, established company: 1 of 2 checks pass, 1 fails\n' +
      '✓ passes · Benjamin Graham: Not a small company (worth at least $2 billion) ($40.0B)\n' +
      '✗ fails · Bill Ackman: Large ($1.0B)');
  });

  // The owner, 2026-12-28: "One total for the investor checks, such as "34 of 50"." There was none until then.
  it('counts how many of all the checks pass, and how many could not be made', () => {
    const wheel = wheelOf(acme(), NOW)!, total = wheelTotal(wheel);
    const count = (result: string) => wheel.wedges.flatMap(w => w.cells).filter(c => c.result === result).length;
    expect(total).toEqual({passed: count('pass'), of: 50, unknown: count('unknown')});
    expect(wheelTotalText({passed: 34, of: 50, unknown: 0})).toBe('34 of 50 pass');
    expect(wheelTotalText({passed: 34, of: 50, unknown: 6})).toBe('34 of 50 pass, 6 could not be checked');
  });

  it('sums up a small wheel by wedge for a screen reader, and gives no total', () => {
    const summary = wheelSummary('ACME', wheelOf(acme(), NOW)!);
    expect(summary).toMatch(/^ACME, investor checklists by theme: Earns well \d+ of 8, Steady record \d+ of 6,/);
    expect(summary).not.toMatch(/score|total|overall/i);
  });
});

describe('The check wheel: its geometry', () => {
  it('starts at 12 o\'clock and goes clockwise', () => {
    expect(polar(100, 0)).toEqual([0, -100]);
    expect(polar(100, Math.PI / 2)).toEqual([100, 0]);
  });

  it('leaves a gap between wedges and closes the circle', () => {
    const [a0] = wedgeAngles(0, 10);
    const [, a1] = wedgeAngles(9, 10);
    expect(a0).toBeCloseTo(RING.wedgeGap, 6);
    expect(a1).toBeCloseTo(2 * Math.PI - RING.wedgeGap, 6);
  });

  it('makes the cells of a wedge reach the same rim whatever their number, the first nearest the centre', () => {
    const outerRadius = (path: string) => Number(/A([\d.]+),/.exec(path)![1]);
    const innerRadius = (path: string) => Number(/L[-\d.]+,[-\d.]+ A([\d.]+),/.exec(path)![1]);
    expect(outerRadius(cellPath(0, 10, 1, 2))).toBeCloseTo(RING.outer - RING.cellGap / 2, 5);
    expect(outerRadius(cellPath(0, 10, 7, 8))).toBeCloseTo(RING.outer - RING.cellGap / 2, 5);
    expect(innerRadius(cellPath(0, 10, 0, 8))).toBeCloseTo(RING.inner + RING.cellGap / 2, 5);
  });

  it('puts the names left of the wheel to end there and those right of it to start there', () => {
    expect(labelOf(2, 10).anchor).toBe('start');
    expect(labelOf(7, 10).anchor).toBe('end');
  });
});

describe('CheckWheelComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({imports: [CheckWheelComponent, NoopAnimationsModule]}));

  function render(small: boolean) {
    const fixture = TestBed.createComponent(CheckWheelComponent);
    fixture.componentInstance.stock = acme();
    fixture.componentInstance.symbol = 'ACME';
    fixture.componentInstance.small = small;
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('full size: a stop of the keyboard a wedge, each with its words, the names around it and a key', () => {
    const el = render(false);
    const wedges = el.querySelectorAll('g.wedge');
    expect(wedges.length).toBe(10);
    wedges.forEach(g => {
      expect(g.getAttribute('tabindex')).toBe('0');
      expect(g.getAttribute('aria-label')).toMatch(/^[^:]+: \d+ of \d+ checks? pass/);
    });
    expect(el.querySelectorAll('path.cell').length).toBe(50);
    expect(el.querySelectorAll('text.name').length).toBe(10);
    expect(el.querySelector('.key')!.textContent).toContain('no data');
  });

  it('small: one stop of the keyboard that sums it up, the symbol in the middle, no names', () => {
    const el = render(true);
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.getAttribute('aria-label')).toMatch(/^ACME, investor checklists by theme/);
    expect(el.querySelectorAll('g.wedge[tabindex]').length).toBe(0);
    expect(el.querySelectorAll('text.name').length).toBe(0);
    expect(el.querySelector('text.symbol')!.textContent).toBe('ACME');
  });

  it('stripes a failed check, so that it does not rest on red alone', () => {
    const el = render(false);
    const failed = el.querySelector('path.cell.fail');
    if (failed) {
      expect(failed.getAttribute('fill')).toMatch(/^url\(#wheel-stripes-\d+\)$/);
    }
    expect(el.querySelector('pattern')).not.toBeNull();
  });
});
