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

  it('says the cost at the price as it is sent, to the cent', () => {
    panel();
    type('limit', '300.004');
    expect(say('.cost')).toBe('Cost $600.00');
  });

  // Seen on the stand-in: a row sized as 19 whole shares at $152.55 says "$2,898" and its order was for 18.
  it('takes an amount within half a dollar of a share as that share', () => {
    panel({dollars: 2898, price: 152.55});
    expect([field('shares').value, say('.shares-line')]).toEqual(['19', '$2,898 in use ÷ $152.55 = 19 whole shares']);
    TestBed.resetTestingModule();
    panel({dollars: 2897, price: 152.55});
    expect(field('shares').value).toBe('18');
  });

  // An audit, 2026-12-01: the fields kept what the panel opened with under a line worked out from the new numbers.
  it('follows the row when its amount or the price changes, until the owner has typed a number', () => {
    panel();
    answer(allowed);
    fixture.componentRef.setInput('dollars', 1300);
    fixture.detectChanges();
    expect([field('shares').value, say('.shares-line')]).toEqual(['4', '$1,300 in use ÷ $300.00 = 4 whole shares; $100 left over']);
    expect(previews[previews.length - 1].draft).toEqual({symbol: 'AAA', side: 'buy', qty: 4, limitPrice: 300});
    expect(confirm()!.disabled).withContext('the earlier answer was for 2 shares').toBeTrue();
    fixture.componentRef.setInput('price', 310);
    fixture.detectChanges();
    expect([field('shares').value, field('limit').value]).toEqual(['4', '310.00']);
    // Once a number is typed the fields are the owner's: the row's changes leave them.
    type('shares', '1');
    fixture.componentRef.setInput('dollars', 2000);
    fixture.detectChanges();
    expect([field('shares').value, field('limit').value]).toEqual(['1', '310.00']);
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
    // Refused by the app itself, before anything reached Alpaca: not said as Alpaca's refusal.
    answer({...allowed, token: 't1b'});
    confirm()!.click();
    placed[1].answer.next({placed: false, reason: 'The preview is no longer good: preview the order again.', byApp: true});
    fixture.detectChanges();
    expect(say('.said')).toBe('The order was not sent: The preview is no longer good: preview the order again.');
    placed.splice(1, 1);
    previews.splice(1, 1);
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

  // The review of 2026-11-30. Nothing is placed without the click on "Confirm order": not by Enter in a field (the
  // browser sends a form on Enter), not by a key held down when "Order…" was pressed with the keyboard.
  it('Enter in a field, or the form being sent, places nothing', () => {
    panel();
    answer(allowed);
    for (const name of ['shares', 'limit']) {
      const enter = new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true});
      field(name).dispatchEvent(enter);
      expect(enter.defaultPrevented).withContext(name).toBeTrue();
    }
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', {cancelable: true}));
    expect(placed).toEqual([]);
    expect(confirm()!.getAttribute('type')).toBe('button');
  });

  it('an order whose outcome is not known is not called refused: no Confirm, no new preview, and the page is asked to look', () => {
    panel();
    let unsure = 0;
    fixture.componentInstance.unsure.subscribe(() => unsure++);
    answer(allowed);
    confirm()!.click();
    placed[0].answer.next({placed: false, reason: 'The app could not reach Alpaca.', unknown: true});
    fixture.detectChanges();
    expect(say('.said')).toBe('The app does not know whether Alpaca took the order. Look at what is waiting before you order again.');
    expect(previews.length).withContext('Confirm is not armed again by itself').toBe(1);
    expect(confirm()).toBeNull();
    expect([unsure, done]).toEqual([1, []]);
    type('shares', '1');
    expect(previews.length).withContext('a change by the owner asks again').toBe(2);
  });

  it('while the order is being sent the panel cannot be closed', () => {
    panel();
    const sending: boolean[] = [];
    let canceled = 0;
    fixture.componentInstance.sendingChange.subscribe(it => sending.push(it));
    fixture.componentInstance.cancel.subscribe(() => canceled++);
    answer(allowed);
    confirm()!.click();
    fixture.detectChanges();
    const cancel = Array.from(el.querySelectorAll('button')).find(it => it.textContent?.trim() === 'Cancel') as HTMLButtonElement;
    expect(cancel.disabled).toBeTrue();
    el.querySelector('form')!.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(canceled).toBe(0);
    placed[0].answer.next({placed: true});
    expect(sending).toEqual([true, false]);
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
