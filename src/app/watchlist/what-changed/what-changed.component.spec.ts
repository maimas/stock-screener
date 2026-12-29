import {ComponentFixture, TestBed} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {StockChange, WhatChanged} from "./changes";
import {WhatChangedComponent} from "./what-changed.component";

describe('WhatChangedComponent ("What changed" at the top of the Watchlist)', () => {
  let fixture: ComponentFixture<WhatChangedComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const chips = () => Array.from(el().querySelectorAll<HTMLButtonElement>('ul button'));
  const toggle = () => el().querySelector<HTMLButtonElement>('button.link-button');
  const gained = (symbol: string): StockChange => ({symbol, mark: {gained: true, now: 'DIP BUY'}});
  const many = (count: number) => Array.from({length: count}, (_, i) => gained(`S${i + 1}`));
  const show = (stocks: StockChange[], unchecked: string[] = []) => {
    const changes: WhatChanged = {since: '2026-12-24', session: '2026-12-28', prices: 'so far', stocks, unchecked};
    fixture.componentRef.setInput('changes', changes);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [WhatChangedComponent, NoopAnimationsModule]});
    fixture = TestBed.createComponent(WhatChangedComponent);
    fixture.detectChanges();
  });

  it('takes no room without a change, also when stocks could not be checked', () => {
    expect(el().children.length).toBe(0);
    show([], ['AMD']);
    expect(el().children.length).toBe(0);
    expect(el().offsetHeight).toBe(0);
  });

  it('names the days in its title line, with what they rest on at the pointer and the keyboard', () => {
    show([gained('AMD')]);
    const section = el().querySelector('section')!;
    expect(say(document.getElementById(section.getAttribute('aria-labelledby')!))).toBe('What changed');
    const days = fixture.debugElement.query(By.css('.days'));
    expect(say(days.nativeElement)).toBe('since Dec 24, prices so far today');
    expect(days.nativeElement.tabIndex).toBe(0);
    expect(days.injector.get(MatTooltip).message)
      .toBe('Compared with the daily log this app keeps, as logged that day. Facts, not a tested signal.');
  });

  it('makes each stock a button with its changes, which opens it', () => {
    show([{symbol: 'AMD', mark: {gained: false, now: 'WATCH'}, price: {percent: 9, from: '2026-12-24', to: '2026-12-28'}}, gained('MU')]);
    expect(chips().map(say)).toEqual(['AMD was DIP BUY, now WATCH, price +9%, open details', 'MU now DIP BUY, open details']);
    expect(chips().every(it => it.type === 'button' && !it.hasAttribute('aria-label'))).toBeTrue();
    expect(fixture.debugElement.query(By.css('ul button')).injector.get(MatTooltip).message).toContain('not a signal to sell');
    const opened: string[] = [];
    fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
    chips()[1].click();
    expect(opened).toEqual(['MU']);
  });

  it('names the stocks that could not be checked beside the changes', () => {
    show([gained('AMD')], ['MU', 'ARM']);
    expect(say(el().querySelector('.head'))).toContain('ARM and MU could not be checked today.');
  });

  it('shows all of up to 7, and from 8 the first 6 with a way to the rest and back', () => {
    show(many(7));
    expect([chips().length, toggle()]).toEqual([7, null]);
    show(many(8));
    expect(chips().length).toBe(6);
    expect(say(toggle())).toBe('Show all 8');
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('ul')!.id).toBe(toggle()!.getAttribute('aria-controls')!);
    toggle()!.click();
    fixture.detectChanges();
    expect(chips().length).toBe(8);
    expect(say(toggle())).toBe('Show fewer');
    expect(toggle()!.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps a stock\'s button, and the keyboard on it, when the prices arrive again', () => {
    show([gained('AMD'), gained('MU')]);
    const button = chips()[1];
    show([gained('MU')]);
    expect(chips()).toEqual([button]);
  });
});
