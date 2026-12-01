import {ComponentFixture, TestBed} from '@angular/core/testing';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {asOfText} from './as-of';
import {BrokerSettingsComponent} from './broker-settings.component';
import {BrokerSettings} from './broker.service';

describe('BrokerSettingsComponent: the switch and limits for orders at Alpaca', () => {
  let fixture: ComponentFixture<BrokerSettingsComponent>;
  let el: HTMLElement;
  let sent: Partial<BrokerSettings>[];
  const settings: BrokerSettings = {enabled: false, mode: 'sim', maxOrderDollars: 1000, maxDayDollars: 2000, allowedSymbols: []};

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [BrokerSettingsComponent, NoopAnimationsModule]});
    fixture = TestBed.createComponent(BrokerSettingsComponent);
    el = fixture.nativeElement;
    sent = [];
    fixture.componentInstance.changed.subscribe(change => sent.push(change));
    fixture.componentRef.setInput('settings', settings);
    fixture.detectChanges();
  });

  const field = (name: string) => el.querySelector(`input[name="${name}"]`) as HTMLInputElement;
  const type = (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  it('shows the switch and the two limits by name, with what is set', () => {
    expect(Array.from(el.querySelectorAll('label > span:first-child')).map(it => it.textContent?.trim())).toEqual(['Trading', 'Most per order', 'Most per day']);
    expect(el.querySelector('.on-off')!.textContent!.trim()).toBe('off');
    expect([field('max-order').value, field('max-day').value]).toEqual(['1000', '2000']);
  });

  it('turning trading on sends enabled and the alpaca-paper mode', () => {
    field('trading').click();
    expect(sent).toEqual([{enabled: true, mode: 'alpaca-paper'}]);
    fixture.componentRef.setInput('settings', {...settings, enabled: true, mode: 'alpaca-paper'});
    fixture.detectChanges();
    expect(el.querySelector('.on-off')!.textContent!.trim()).toBe('on');
    field('trading').click();
    expect(sent[1]).withContext('turning it off sends that alone').toEqual({enabled: false});
  });

  it('a limit of 0 or less is not sent', () => {
    type('max-order', '0');
    type('max-day', '-5');
    type('max-order', '');
    expect(sent).toEqual([]);
    expect([field('max-order').value, field('max-day').value]).withContext('the fields go back to the limits in force').toEqual(['1000', '2000']);
    type('max-order', '750');
    type('max-day', '1500.5');
    expect(sent).toEqual([{maxOrderDollars: 750}, {maxDayDollars: 1500.5}]);
  });

  it('shows nothing while the settings are not known', () => {
    fixture.componentRef.setInput('settings', undefined);
    fixture.detectChanges();
    expect(el.querySelector('fieldset')).toBeNull();
  });
});

describe('asOfText: when the account was last copied from Alpaca', () => {
  const now = new Date(2026, 10, 20, 15, 30);

  it('says the time on the same day, and the day too on another', () => {
    expect(asOfText(new Date(2026, 10, 20, 14, 5).toISOString(), now)).toBe('as of 14:05');
    expect(asOfText(new Date(2026, 10, 19, 9, 7).toISOString(), now)).toBe('as of Nov 19, 09:07');
  });

  it('says that Alpaca is not answering when the last try failed', () => {
    expect(asOfText(new Date(2026, 10, 20, 14, 5).toISOString(), now, true)).toBe('as of 14:05 · Alpaca is not answering');
    expect(asOfText('not a time', now, true)).toBe('Alpaca is not answering');
    expect(asOfText('not a time', now)).toBe('');
  });
});
