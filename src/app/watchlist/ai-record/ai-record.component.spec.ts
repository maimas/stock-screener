import {ComponentFixture, TestBed} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {AiRecordComponent} from "./ai-record.component";
import {RecordBox} from "./record-box";

describe('AiRecordComponent ("How the AI\'s views turned out" on the Watchlist)', () => {
  let fixture: ComponentFixture<AiRecordComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const say = (it: Element | null | undefined) => (it?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const head = () => Array.from(el().querySelectorAll('.head > *')).map(say).join(' | ');
  const show = (box: RecordBox | undefined) => {
    fixture.componentRef.setInput('box', box);
    fixture.detectChanges();
  };
  const TABLE: RecordBox = {
    table: {
      rows: [
        {word: 'Buy some', judged: '12', result: {rose: '7 of 12', ahead: '5 of 12', middle: '+1.8%', market: '+2.0%'}},
        {word: 'Wait', judged: '11', early: 'too early: 11 views from 2 of 3 four-week periods'},
        {word: 'Avoid', judged: '4', early: 'too early: 4 of 10 views'},
      ],
      notes: ['A look back.'], about: ['Judged: once.', 'Stock rose: up.'],
    },
    leftOut: {text: '4 could not be judged', tip: 'Wait: 4 had no price.'},
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({imports: [AiRecordComponent, NoopAnimationsModule]});
    fixture = TestBed.createComponent(AiRecordComponent);
    fixture.detectChanges();
  });

  afterEach(() => localStorage.clear());

  it('is not there without something to say', () => {
    expect(el().children.length).toBe(0);
  });

  it('says a state on one line, with its explanation for the keyboard too', () => {
    show({state: {text: 'Too early: the first view can be judged from Dec 25', tip: 'Each view is judged once.'}});
    expect(head()).toBe("How the AI's views turned out | AI · not tested | Too early: the first view can be judged from Dec 25");
    const tip = fixture.debugElement.query(By.css('.days'));
    expect(tip.nativeElement.tabIndex).toBe(0);
    expect(tip.injector.get(MatTooltip).message).toBe('Each view is judged once.');
    expect(el().querySelector('table')).toBeNull();
    expect(el().querySelector('app-about')).toBeNull();
    show({state: {text: 'The daily price log is empty, so no view can be judged.', tip: ''}});
    expect(el().querySelector('.days')).withContext('nothing more to say at the pointer').toBeNull();
    expect(head()).toContain('log is empty');
  });

  it('shows a row for each word, named for a screen reader, and one cell over the columns of a word without a result', () => {
    show(TABLE);
    expect(Array.from(el().querySelectorAll('thead th')).map(say)).toEqual(['AI said', 'Judged', 'Stock rose', 'Beat the market', 'Middle change', "Market's"]);
    expect(Array.from(el().querySelectorAll('thead th')).every(it => it.getAttribute('scope') === 'col')).toBeTrue();
    expect(Array.from(el().querySelectorAll('tbody tr')).map(row => Array.from(row.children).map(say))).toEqual([
      ['Buy some', '12', '7 of 12', '5 of 12', '+1.8%', '+2.0%'],
      ['Wait', '11', 'too early: 11 views from 2 of 3 four-week periods'],
      ['Avoid', '4', 'too early: 4 of 10 views'],
    ]);
    expect(Array.from(el().querySelectorAll('tbody th')).map(it => it.getAttribute('scope'))).toEqual(['row', 'row', 'row']);
    expect(el().querySelectorAll<HTMLTableCellElement>('td.early')[1].colSpan).toBe(4);
    expect(head()).toContain('4 could not be judged');
    expect(say(el())).toContain('A look back.');
    expect(Array.from(el().querySelectorAll('app-about p')).map(say)).toEqual(['Judged: once.', 'Stock rose: up.']);
  });

  it('keeps its rows, and the keyboard where it is, when the views arrive again', () => {
    show(TABLE);
    const row = el().querySelector('tbody tr'), left = el().querySelector<HTMLElement>('.days')!;
    show(JSON.parse(JSON.stringify(TABLE)));
    expect(el().querySelector('tbody tr')).toBe(row);
    expect(el().querySelector<HTMLElement>('.days')).toBe(left);
  });

  it('fits a phone without a scroll bar of its own', () => {
    el().style.width = '343px';
    show(TABLE);
    // A test window is wide: the gap that a narrow window's media query gives is set here, and the table made as narrow as it goes.
    const table = el().querySelector('table')!;
    table.querySelectorAll<HTMLElement>('tr > :not(:first-child)').forEach(it => it.style.paddingLeft = '12px');
    table.style.width = '1px';
    expect(table.offsetWidth).toBeLessThanOrEqual(343);
  });

  it('asks again when the views could not be read, once at a time', () => {
    let asked = 0;
    fixture.componentInstance.retry.subscribe(() => asked++);
    show({unread: {text: "The AI's past views could not be read.", trying: false}});
    const button = el().querySelector<HTMLButtonElement>('button')!;
    expect(head()).toBe("How the AI's views turned out | AI · not tested | The AI's past views could not be read. | Try again");
    button.click();
    expect(asked).toBe(1);
    show({unread: {text: "Reading the AI's past views again…", trying: true}});
    expect(el().querySelector('button')).withContext('the keyboard stays on it').toBe(button);
    expect(say(el().querySelector('[role=status]'))).toBe("Reading the AI's past views again…");
    button.click();
    expect(asked).toBe(1);
  });
});
