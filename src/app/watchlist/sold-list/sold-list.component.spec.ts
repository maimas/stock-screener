import {TestBed} from "@angular/core/testing";
import {SoldListComponent} from "./sold-list.component";
import {Sale} from "../sales";
import {maskText} from "../../shared/money-mask";

describe('SoldListComponent', () => {
  const SALES: Sale[] = [
    {symbol: 'ACME', shares: 4, price: 90, paid: 100, day: '2026-11-10', bought: '2026-10-01'},
    {symbol: 'CORE', shares: 2.5, price: 130, paid: 100, day: '2026-11-12'},
  ];

  function shown(sales: Sale[] | undefined) {
    TestBed.configureTestingModule({imports: [SoldListComponent]});
    const fixture = TestBed.createComponent(SoldListComponent);
    fixture.componentRef.setInput('sales', sales);
    fixture.detectChanges();
    return {el: fixture.nativeElement as HTMLElement, page: fixture.componentInstance};
  }

  const cells = (row: Element) => Array.from(row.children).map(it => it.textContent!.trim());

  it('shows nothing at all without a sale', () => {
    expect(shown(undefined).el.querySelector('details')).toBeNull();
  });

  it('says in one line, closed, how many sales there were and what they came to', () => {
    const box = shown(SALES).el.querySelector('details')!;
    expect(box.open).toBeFalse();
    expect(box.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('What you sold +$35 (+5.4%) 2 sales, 1 of them at a gain');
  });

  it('lists each sale with its day, shares, prices and result, the newest first', () => {
    const rows = Array.from(shown(SALES).el.querySelectorAll('tbody tr')).map(cells);
    const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
    expect(rows).toEqual([
      ['CORE', day('2026-11-12'), '—', '2.5 shares', '$100.00', '$130.00', '+$75 (+30.0%)', 'Remove'],
      ['ACME', day('2026-11-10'), '40 days', '4 shares', '$100.00', '$90.00', '−$40 (−10.0%)', 'Remove'],
    ]);
  });

  it('names the record to remove by its place in the portfolio, not in the list', () => {
    const {el, page} = shown(SALES), asked: number[] = [];
    page.remove.subscribe(index => asked.push(index));
    el.querySelectorAll<HTMLButtonElement>('tbody button')[0].click();
    expect(asked).toEqual([1]);
  });

  it('gives no amount away with "Hide amounts" on', () => {
    const row = shown(SALES).el.querySelectorAll('tbody tr')[1];
    const hidden = cells(row).map(maskText);
    expect(hidden[3]).toBe('*** shares');
    expect(hidden[6]).toBe('−$*** (−10.0%)');
  });
});
