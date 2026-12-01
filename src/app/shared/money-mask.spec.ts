import {TestBed} from '@angular/core/testing';
import {maskText, MoneyMaskService} from './money-mask';

describe('maskText: what a shared screen may show', () => {
  it('hides every dollar amount, its sign kept, and leaves percentages alone', () => {
    expect(maskText('+$4,175')).toBe('+$***');
    expect(maskText('−$2,640')).toBe('−$***');
    expect(maskText('$0.45')).toBe('$***');
    expect(maskText('Cash $6,000 → $1,210')).toBe('Cash $*** → $***');
    expect(maskText('buy $3.4k in Brokerage · keep $1,150 as cash')).toBe('buy $*** in Brokerage · keep $*** as cash');
    expect(maskText('$ 1,725')).toBe('$***');
    expect(maskText('+12.5% against +4.0%')).toBe('+12.5% against +4.0%');
    expect(maskText('$1,725 keep $5,050')).toBe('$*** keep $***');
  });

  it('hides how many shares, which with the price would say the amount', () => {
    expect(maskText('3.25 shares · paid 41.10 a share')).toBe('*** shares · paid 41.10 a share');
    expect(maskText('1 share')).toBe('*** share');
    expect(maskText('under one share')).toBe('under one share');
  });

  it('leaves text without an amount as it is', () => {
    expect(maskText('DIP BUY −40%')).toBe('DIP BUY −40%');
    expect(maskText('S&P 500')).toBe('S&P 500');
    expect(maskText('')).toBe('');
  });
});

describe('MoneyMaskService: hiding the amounts on the page', () => {
  let box: HTMLElement;
  let mask: MoneyMaskService;
  const settle = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    try {
      localStorage.removeItem('privacy.hide-amounts');
    } catch {
      // A browser without storage: the switch starts off all the same.
    }
    box = document.createElement('div');
    box.innerHTML = '<p>Value $6,400 · <b title="Paid $3,200">+$3,200</b> +100.0%</p><input data-money value="5000">';
    document.body.appendChild(box);
    mask = TestBed.inject(MoneyMaskService);
  });

  afterEach(() => {
    mask.set(false);
    box.remove();
  });

  it('starts with the amounts shown', () => {
    expect(mask.hidden).toBeFalse();
    expect(box.textContent).toBe('Value $6,400 · +$3,200 +100.0%');
  });

  it('hides what is on the page, then what comes later, and puts every amount back when asked', async () => {
    mask.set(true);
    expect(box.textContent).toBe('Value $*** · +$*** +100.0%');
    expect(box.querySelector('b')!.title).toBe('Paid $***');
    expect(document.documentElement.classList).toContain('mask-money');

    // A new row, and a figure the page writes anew (as Angular does: the same text node, a new value).
    const row = document.createElement('span');
    row.textContent = 'keep $5,050';
    box.appendChild(row);
    box.querySelector('b')!.firstChild!.nodeValue = '+$3,500';
    await settle();
    expect(row.textContent).toBe('keep $***');
    expect(box.querySelector('b')!.textContent).toBe('+$***');

    mask.set(false);
    expect(box.textContent).toBe('Value $6,400 · +$3,500 +100.0%keep $5,050');
    expect(box.querySelector('b')!.title).toBe('Paid $3,200');
    expect(document.documentElement.classList).not.toContain('mask-money');
  });

  it('does not put back an old amount over a figure the page changed after it was hidden', async () => {
    mask.set(true);
    box.querySelector('b')!.firstChild!.nodeValue = '+100.0%';
    await settle();
    mask.set(false);
    expect(box.querySelector('b')!.textContent).toBe('+100.0%');
  });

  it('remembers the choice, so that a reload while sharing keeps the amounts hidden', () => {
    mask.toggle();
    expect(mask.hidden).toBeTrue();
    expect(localStorage.getItem('privacy.hide-amounts')).toBe('1');
    mask.toggle();
    expect(localStorage.getItem('privacy.hide-amounts')).toBe('0');
  });
});
