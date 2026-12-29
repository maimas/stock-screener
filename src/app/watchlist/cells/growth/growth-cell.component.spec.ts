import {TestBed} from "@angular/core/testing";
import {GrowthCell, GrowthCellComponent} from "./growth-cell.component";
import {GrowthOutlook} from "../../signal";

const cell = (growth?: GrowthOutlook) => Object.assign(new GrowthCellComponent(), {growth});
const growth = (epsOutlook: number, revenueGrowth: number, o: Partial<GrowthOutlook> = {}): GrowthOutlook =>
  ({epsOutlook, revenueGrowth, growing: epsOutlook >= 10 || revenueGrowth >= 15, shrinking: false, tested: true, ...o});

describe('GrowthCellComponent (the two numbers a mark rests on)', () => {
  it('ticks the number that passes its test', () => {
    const both = cell(growth(21, 44.7)), sales = cell(growth(6.7, 27.1)), neither = cell(growth(0.8, 1.6));
    expect([both.epsPass, both.revPass]).toEqual([true, true]);
    expect([sales.epsPass, sales.revPass]).toEqual([false, true]);
    expect([neither.epsPass, neither.revPass]).toEqual([false, false]);
  });

  // A review of the page's words (2026-11-28): 59 words in every row, how both figures are worked out, which the
  // column's heading and a stock's details say once. The row's own figures, each with its bar, and what they make.
  it('gives the row\'s own two figures with the bar each must reach, and what they make of the company', () => {
    expect(cell(growth(21.1, 44.7)).tooltip).toBe('Profit per share +21.1% (passes at 10%), sales +44.7% (passes at 15%): growing, as DIP and WATCH need.');
    expect(cell(growth(0.8, -1.6)).tooltip).toBe('Profit per share +0.8% (passes at 10%), sales −1.6% (passes at 15%): not growing, so the mark is PASS.');
    expect(cell({revenueGrowth: 20, growing: true, shrinking: false, tested: true}).tooltip)
      .toBe('Profit per share not known (passes at 10%), sales +20.0% (passes at 15%): growing, as DIP and WATCH need.');
  });

  // The owner, 2026-12-28: a company whose expected profit per share fell by 100.8% was called growing.
  it('says that the sales alone pass where the profit falls', () => {
    expect(cell(growth(-100.8, 44)).tooltip)
      .toBe('Profit per share −100.8% (passes at 10%), sales +44.0% (passes at 15%): its sales grow and its profit falls; one of the two is enough for DIP and WATCH.');
  });

  it('gives no tick to a company too young for the tested rule, and says its numbers are context only', () => {
    const young = cell(growth(43, 377.9, {tested: false}));
    expect([young.epsPass, young.revPass]).toEqual([false, false]);
    expect(young.tooltip).toMatch(/^Context only\./);
  });

  // The owner asked for less in the tables' cells. "Could add" writes the same figures in whole percent.
  it('writes the figures in whole percent, and with a tenth where a whole number would reach a bar the figure is under', () => {
    const c = cell(growth(21, 44.7));
    expect([c.show(21.1, 10), c.show(44.7, 15), c.show(379.3, 15), c.show(-27.6, 10)]).toEqual(['+21%', '+45%', '+379%', '−28%']);
    expect([c.show(0.4, 10), c.show(-0.4, 10), c.show(undefined, 10)]).toEqual(['0%', '0%', '—']);
    expect([c.show(9.6, 10), c.show(14.6, 15), c.show(10, 10), c.show(15.2, 15)]).withContext('just under a bar: not "+10%" without its tick')
      .toEqual(['+9.6%', '+14.6%', '+10%', '+15%']);
  });

  it('says so when there is nothing to work the growth out from', () => {
    expect(cell().tooltip).toBe('No history of results to work the growth out from.');
  });
});

describe('GrowthCellComponent: a company losing money', () => {
  // Reviews (2026-11-28): "Profit —" read as "no data" on a loss-maker, two loss-makers showed "Profit +NN%" with
  // nothing else, and then "Profit +NN% loss" read as a riddle. "losing money", the details' words, after the two.
  beforeEach(() => TestBed.configureTestingModule({imports: [GrowthCellComponent]}));

  const shownText = (growth: GrowthCell) => {
    const fixture = TestBed.createComponent(GrowthCellComponent);
    fixture.componentRef.setInput('growth', growth);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelectorAll('mat-icon').forEach(icon => icon.remove());
    // The name and its figure are apart by a margin, not a space.
    el.querySelectorAll('.key').forEach(key => key.insertAdjacentText('afterend', ' '));
    return Array.from(el.querySelectorAll('.container > *')).map(it => it.textContent!.replace(/\s+/g, ' ').trim());
  };

  it('says "losing money" after the two figures, whether or not there is a profit figure, and why in the hover', () => {
    expect(shownText({epsOutlook: 12, revenueGrowth: 20, growing: true, shrinking: false, tested: true, losing: true}))
      .toEqual(['Profit +12%', 'Sales +20%', 'losing money']);
    expect(shownText({revenueGrowth: 20, growing: true, shrinking: false, tested: true, losing: true}))
      .toEqual(['Profit —', 'Sales +20%', 'losing money']);
    expect(shownText({epsOutlook: 12, revenueGrowth: 20, growing: true, shrinking: false, tested: true}))
      .toEqual(['Profit +12%', 'Sales +20%']);
    const losing = Object.assign(new GrowthCellComponent(), {growth: {revenueGrowth: 20, growing: true, shrinking: false, tested: true, losing: true}});
    expect(losing.tooltip).toContain('Losing money: a net loss in its latest yearly report.');
  });
});
