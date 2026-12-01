import {ComponentFixture, TestBed} from '@angular/core/testing';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {Subject} from 'rxjs';
import {BrokerOrderComponent} from './broker-order.component';
import {BrokerService, OrderDraft, Placed, Preview} from './broker.service';

// Made-up symbols and round amounts only. The broker's service is a stand-in: nothing reaches a server.
describe('BrokerOrderComponent: an order at Alpaca, prepared for the owner\'s confirmation', () => {
  let fixture: ComponentFixture<BrokerOrderComponent>;
  let el: HTMLElement;
  let previews: { draft: OrderDraft, answer: Subject<Preview> }[];
  let placed: { token: string, answer: Subject<Placed> }[];
  let done: boolean[];

  function panel(inputs: Partial<BrokerOrderComponent> = {}): void {
    previews = [];
    placed = [];
    done = [];
    const service = {
      preview: (draft: OrderDraft) => {
        const answer = new Subject<Preview>();
        previews.push({draft, answer});
        return answer;
      },
      place: (token: string) => {
        const answer = new Subject<Placed>();
        placed.push({token, answer});
        return answer;
      },
    };
    TestBed.configureTestingModule({imports: [BrokerOrderComponent, NoopAnimationsModule], providers: [{provide: BrokerService, useValue: service}]});
    fixture = TestBed.createComponent(BrokerOrderComponent);
    el = fixture.nativeElement;
    Object.entries({symbol: 'AAA', side: 'buy', dollars: 700, price: 300, ...inputs}).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.componentInstance.done.subscribe(it => done.push(it));
    fixture.detectChanges();
  }

  const say = (selector: string) => (el.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const field = (name: string) => el.querySelector(`input[name="${name}"]`) as HTMLInputElement;
  const type = (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const confirm = () => el.querySelector('button.confirm') as HTMLButtonElement | null;
  const answer = (preview: Preview) => {
    previews[previews.length - 1].answer.next(preview);
    fixture.detectChanges();
  };
  const allowed: Preview = {allowed: true, dollars: 600, reasons: [], token: 't1'};

  afterEach(() => TestBed.resetTestingModule());

  it('starts at whole shares rounded down and shows what is left over', () => {
    panel();
    expect(say('.what')).toBe('Buy AAA at Alpaca (practice)');
    expect([field('shares').value, field('limit').value]).toEqual(['2', '300.00']);
    expect(say('.shares-line')).toBe('$700 in use ÷ $300.00 = 2 whole shares; $100 left over');
    expect(say('.limit-line')).toBe('the order fills at this price or better, today only');
    expect(previews.map(it => it.draft)).toEqual([{symbol: 'AAA', side: 'buy', qty: 2, limitPrice: 300}]);
    expect(confirm()!.disabled).withContext('while the preview is on its way').toBeTrue();
    answer(allowed);
    expect(say('.cost')).toBe('Cost $600.00');
    expect(say('.limits')).toBe('within your limits');
    expect(confirm()!.disabled).toBeFalse();
  });

  it('a sale is capped at the shares held', () => {
    panel({side: 'sell', dollars: 700, price: 100, held: 5});
    expect(say('.what')).toBe('Sell AAA at Alpaca (practice)');
    expect(field('shares').value).toBe('5');
    expect(say('.shares-line')).toBe('$700 the plan frees ÷ $100.00 = 7 whole shares; you hold 5');
    expect(previews[0].draft).toEqual({symbol: 'AAA', side: 'sell', qty: 5, limitPrice: 100});
    type('shares', '9');
    expect(previews.length).withContext('more than is held is not asked for').toBe(1);
    expect(say('.limits')).toBe('You hold 5 shares: enter 5 or fewer.');
    expect(confirm()).toBeNull();
    answer(allowed);
    expect(confirm()).withContext('an answer for the earlier 5 does not bring Confirm back for 9').toBeNull();
  });

  it('below one share: says so, no Confirm, no preview sent', () => {
    panel({dollars: 250, price: 300});
    expect(say('.limits')).toBe('$250 is less than one share at $300.00.');
    expect(confirm()).toBeNull();
    expect(previews).toEqual([]);
  });

  it('refused: shows the reasons and no Confirm', () => {
    panel();
    answer({allowed: false, dollars: 600, reasons: ['Trading is turned off.', 'The order is $600.00, above your limit of $500 for one order.']});
    expect(Array.from(el.querySelectorAll('.reasons li')).map(it => it.textContent?.trim()))
      .toEqual(['Trading is turned off.', 'The order is $600.00, above your limit of $500 for one order.']);
    expect(confirm()).toBeNull();
    expect(say('.limits')).toBe('');
  });

  it('Confirm sends the token once and is disabled until the answer', () => {
    panel();
    answer(allowed);
    confirm()!.click();
    fixture.detectChanges();
    expect(placed.map(it => it.token)).toEqual(['t1']);
    expect(confirm()!.disabled).toBeTrue();
    confirm()!.click();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(placed.length).withContext('a second click sends nothing').toBe(1);
    placed[0].answer.next({placed: true});
    fixture.detectChanges();
    expect(say('.said')).toBe('Sent to Alpaca.');
    expect(done).toEqual([true]);
  });

  it('an order Alpaca refuses says why, and Confirm comes back only after a new preview', () => {
    panel();
    answer(allowed);
    confirm()!.click();
    placed[0].answer.next({placed: false, reason: 'insufficient buying power'});
    fixture.detectChanges();
    expect(say('.said')).toBe('Alpaca did not take the order: insufficient buying power');
    expect(done).toEqual([]);
    expect(previews.length).withContext('the token is used up: a new preview is asked for').toBe(2);
    expect(confirm()!.disabled).toBeTrue();
    answer({...allowed, token: 't2'});
    confirm()!.click();
    expect(placed.map(it => it.token)).toEqual(['t1', 't2']);
  });

  it('a changed price asks for a new preview', () => {
    panel();
    answer(allowed);
    type('limit', '310.5');
    expect(previews[1].draft).toEqual({symbol: 'AAA', side: 'buy', qty: 2, limitPrice: 310.5});
    expect(confirm()!.disabled).withContext('the earlier token is for the earlier price').toBeTrue();
    expect(say('.cost')).toBe('Cost $621.00');
    type('shares', '20');
    expect(say('.cost')).withContext('thousands are set apart').toBe('Cost $6,210.00');
    type('shares', '2');
    type('shares', '1');
    expect(previews[4].draft.qty).toBe(1);
    previews[1].answer.next(allowed);                                  // the answer to the earlier question arrives late
    fixture.detectChanges();
    expect(confirm()!.disabled).withContext('only the answer to the last question counts').toBeTrue();
    type('limit', '0');
    expect(previews.length).toBe(5);
    expect(say('.limits')).toBe('Enter a price above 0.');
    type('shares', '1.5');
    expect(say('.limits')).toBe('Enter a whole number of shares above 0.');
  });

  it('Cancel and Escape close the panel without an order', () => {
    panel();
    let canceled = 0;
    fixture.componentInstance.cancel.subscribe(() => canceled++);
    (Array.from(el.querySelectorAll('button')).find(it => it.textContent?.trim() === 'Cancel') as HTMLButtonElement).click();
    el.querySelector('form')!.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(canceled).toBe(2);
    expect(placed).toEqual([]);
  });
});
