import {ComponentFixture, TestBed} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {Due, ResultsCalendar} from "./calendar";
import {ResultsCalendarComponent} from "./results-calendar.component";

describe('ResultsCalendarComponent ("Results in the next 4 weeks" on the Watchlist)', () => {
  let fixture: ComponentFixture<ResultsCalendarComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** The head line, its parts (each stands on its own) with a space between them. */
  const head = () => Array.from(el().querySelectorAll('.head > *')).map(say).join(' ');
  const chips = () => Array.from(el().querySelectorAll<HTMLButtonElement>('ul button'));
  const toggle = () => el().querySelector<HTMLButtonElement>('button.link-button');
  const tips = () => fixture.debugElement.queryAll(By.directive(MatTooltip)).map(it => it.injector.get(MatTooltip).message);
  const due = (symbol: string, shares: Due['shares'] = []): Due => ({symbol, day: '2027-01-06', days: 7, shares});
  const many = (count: number) => Array.from({length: count}, (_, i) => due(`S${i + 1}`));
  const show = (of: Partial<ResultsCalendar> | undefined) => {
    fixture.componentRef.setInput('calendar', of && {due: [], later: [], undated: [], unchecked: [], ...of});
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [ResultsCalendarComponent, NoopAnimationsModule]});
    fixture = TestBed.createComponent(ResultsCalendarComponent);
    fixture.detectChanges();
  });

  it('says that it is checking before the first answer, and claims nothing', () => {
    expect(head()).toBe('Results in the next 4 weeks Checking your stocks…');
    expect(el().querySelector('.tag, ul, [aria-live], [role=status]')).toBeNull();
  });

  it('takes no room without a stock to check', () => {
    show({});
    expect(el().children.length).toBe(0);
    expect(el().offsetHeight).toBe(0);
  });

  it('says what it rests on, and at the pointer and the keyboard that dates can move and funds are left out', () => {
    show({due: [due('STZ')]});
    const section = el().querySelector('section')!;
    expect(say(document.getElementById(section.getAttribute('aria-labelledby')!))).toBe('Results in the next 4 weeks');
    expect(head()).toBe('Results in the next 4 weeks Context expected dates, can move');
    expect(tips()[0]).toBe('Context: your own settings, or facts no test used.');
    expect(el().querySelector<HTMLElement>('.tag')!.tabIndex).toBe(-1);
    const dates = el().querySelector<HTMLElement>('.days')!;
    expect(dates.tabIndex).toBe(0);
    expect(tips()[1]).toBe('The day each company is expected to report its quarterly results. The source does not say which dates are confirmed. ' +
      'A share is how much of that portfolio is in the stock, not what you could lose. Funds are not included; companies inside them report too.');
  });

  it('makes each stock a button with its day and every share, which opens it', () => {
    show({due: [due('STZ', [{portfolio: 'Savings', percent: 6.2}, {portfolio: 'Brokerage', percent: 3}]), due('DAL')]});
    // What is read out: without the dot, which is there for the eye only.
    const name = (it: Element) => {
      const copy = it.cloneNode(true) as Element;
      copy.querySelectorAll('[aria-hidden=true]').forEach(hidden => hidden.remove());
      return say(copy);
    };
    expect(chips().map(name)).toEqual([
      'STZ Jan 6, in 7 days, 6.2% of Savings, 3.0% of Brokerage, open details', 'DAL Jan 6, in 7 days, not held, open details',
    ]);
    expect(say(chips()[1].querySelector('[aria-hidden=true]'))).toBe('·');
    expect(tips()[2]).toBe('Results expected Wed, Jan 6. The price can move sharply around then, up or down, and the mark may change afterwards.');
    const opened: string[] = [];
    fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
    chips()[1].click();
    expect(opened).toEqual(['DAL']);
  });

  it('says that none is expected only when every stock was checked and has a day', () => {
    show({later: ['AAPL']});
    expect(head()).toBe('Results in the next 4 weeks Context None expected.');
    expect(el().querySelector('ul')).toBeNull();
    show({later: ['AAPL'], undated: ['NKE']});
    expect(head()).toBe('Results in the next 4 weeks Context None found among the stocks checked. No next date known: NKE.');
    show({later: ['AAPL'], unchecked: ['ZZA']});
    expect(head()).toBe('Results in the next 4 weeks Context None found among the stocks checked. ZZA could not be checked today.');
  });

  it('says only that nothing could be checked when nothing was', () => {
    show({unchecked: ['A', 'B']});
    expect(head()).toBe('Results in the next 4 weeks A and B could not be checked today.');
  });

  it('gives a shortened note its every name, at the pointer and the keyboard', () => {
    show({due: [due('STZ')], undated: ['NKE'], unchecked: ['A', 'B', 'C', 'D', 'E']});
    const [unchecked, undated] = Array.from(el().querySelectorAll<HTMLElement>('.note'));
    expect(say(unchecked)).toBe('A, B, C and 2 more could not be checked today.');
    expect([unchecked.tabIndex, unchecked.classList.contains('days')]).toEqual([0, true]);
    expect(tips()).toContain('Could not be checked today: A, B, C, D, E.');
    expect(say(undated)).toBe('No next date known: NKE.');
    expect([undated.tabIndex, undated.classList.contains('days')]).toEqual([-1, false]);
    show({due: [due('STZ')], undated: ['A', 'B', 'C', 'D', 'E']});
    expect(tips()).toContain('No next date known: A, B, C, D, E.');
  });

  it('shows all of up to 7, and from 8 the first 6 with the count and a way to the rest and back', () => {
    show({due: many(7)});
    expect([chips().length, toggle()]).toEqual([7, null]);
    expect(head()).not.toContain('7 stocks');
    show({due: many(8)});
    const button = toggle()!;
    expect(chips().length).toBe(6);
    expect(head()).toContain('8 stocks, none you hold');
    expect([say(button), button.getAttribute('aria-expanded')]).toEqual(['Show all 8', 'false']);
    expect(el().querySelector('ul')!.id).toBe(button.getAttribute('aria-controls')!);
    button.click();
    fixture.detectChanges();
    expect(chips().length).toBe(8);
    expect(toggle()).withContext('the keyboard stays on it').toBe(button);
    expect([say(button), button.getAttribute('aria-expanded')]).toEqual(['Show fewer', 'true']);
  });

  it('does not call a stock not held while the portfolios could not be read', () => {
    fixture.componentRef.setInput('holdingsUnread', true);
    show({due: many(8)});
    expect(say(chips()[0])).toContain('your holdings could not be read');
    expect(say(el())).not.toContain('not held');
    expect(head()).toContain('8 stocks Show all 8');
    fixture.componentRef.setInput('holdingsUnread', false);
    fixture.detectChanges();
    expect(say(chips()[0])).toContain('not held');
  });

  it('keeps a stock\'s button, and the keyboard on it, when the prices arrive again', () => {
    show({due: [due('STZ'), due('DAL')]});
    const button = chips()[1];
    show({due: [due('DAL')]});
    expect(chips()).toEqual([button]);
  });
});
