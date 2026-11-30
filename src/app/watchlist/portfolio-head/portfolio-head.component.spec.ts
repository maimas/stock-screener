import {ComponentFixture, TestBed} from '@angular/core/testing';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import type {TiedGroups} from '../tied-groups';
import {headOf, HeadSources} from './head-view';
import {HEAD_NOT_ASKED, PortfolioHeadComponent} from './portfolio-head.component';

const tied: TiedGroups = {groups: [{letter: 'A', index: 0, symbols: ['AAA', 'BBB'], level: 0.8, sector: ''}], alone: ['CCC', 'EEE'], unknown: []};
const sources = (over: Partial<HeadSources> = {}): HeadSources => ({
  holdings: [
    {symbol: 'AAA', value: 13600, cases: {group: 'volatile', lossPercent: 43, typicalPercent: 4, gainPercent: 80}},
    {symbol: 'BBB', value: 6200, cases: {group: 'volatile', lossPercent: 41, typicalPercent: 4, gainPercent: 75}},
    {symbol: 'CCC', value: 14100},
  ],
  cash: 10000, limitPercent: 8, buys: [{symbol: 'EEE', amount: 2400, badPercent: 23}], budget: 2195, tied, ...over,
});

describe('PortfolioHeadComponent', () => {
  let fixture: ComponentFixture<PortfolioHeadComponent>;
  let el: HTMLElement;

  function show(inputs: Partial<PortfolioHeadComponent>): void {
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({imports: [PortfolioHeadComponent, NoopAnimationsModule]}).compileComponents();
    fixture = TestBed.createComponent(PortfolioHeadComponent);
    el = fixture.nativeElement;
  });

  const texts = (selector: string) => Array.from(el.querySelectorAll(selector)).map(it => (it.textContent ?? '').replace(/\s+/g, ' ').trim());

  it('draws nothing without a portfolio worth something', () => {
    show({view: undefined});
    expect(el.querySelector('.head')).toBeNull();
  });

  it('says it is working while prices arrive', () => {
    show({loading: true});
    expect(el.textContent).toContain('Working it out from today\'s prices.');
    expect(el.querySelector('.bar')).toBeNull();
  });

  it('draws the portfolio today and after the steps, a part a stock, cash last', () => {
    show({view: headOf(sources())});
    expect(texts('.side-name')).toEqual(['Now', 'After']);
    const bars = Array.from(el.querySelectorAll('.bar'));
    expect(bars[0].getAttribute('aria-label')).toBe('Now: AAA 31%, BBB 14%, CCC 32%, Cash 23%');
    expect(bars[1].getAttribute('aria-label')).toContain('EEE 5%');
    expect(Array.from(bars[0].querySelectorAll('i')).map(i => i.className.replace('mat-mdc-tooltip-trigger', '').trim())).toEqual(['g0', 'g0', 'alone', 'cash']);
  });

  it('draws one bar when no step changes anything', () => {
    show({view: headOf(sources({limitPercent: 20, buys: []}))});
    expect(texts('.side-name')).toEqual(['Now']);
  });

  it('gives each figure with what the steps make of it, better in green and worse in red', () => {
    show({view: headOf(sources())});
    expect(texts('.figures [data-key="group"] dd')).toEqual(['A 45% → A 33%']);
    expect(el.querySelector('.figures [data-key="group"] .now')!.classList).toContain('better');
    expect(texts('.figures [data-key="limit"] dd')).toEqual(['AAA → none']);
    expect(texts('.figures [data-key="budget"] dd')).toEqual(['−$552 of $2,195']);
    expect(el.querySelector('.figures [data-key="group"]')!.getAttribute('aria-label')).toBe('Biggest group: A 45% today, A 33% after');
  });

  it('shows the risks as chips, the one that asks for something first, and a chip goes to its stock', () => {
    show({view: headOf(sources())});
    expect(texts('.chip')).toEqual(['AAA over your limit', 'Group A is 45% of the portfolio']);
    expect(el.querySelector('.chip')!.classList).toContain('hot');
    const jumps: string[] = [];
    fixture.componentInstance.jump.subscribe(symbol => jumps.push(symbol));
    (el.querySelector('.chip') as HTMLButtonElement).click();
    expect(jumps).toEqual(['AAA']);
  });

  it('says so when there is nothing to flag', () => {
    show({view: headOf(sources({limitPercent: 20, cash: 60000}))});
    expect(el.querySelector('.chip')).toBeNull();
    expect(el.textContent).toContain('Nothing to flag');
  });

  it('leads with what the AI concluded, tagged as not tested', () => {
    show({view: headOf(sources()), ai: {text: 'Trim AAA, then spread the cash outside group A.', asked: 'Asked Nov 29'}, canAsk: true});
    expect(texts('.ai .tag')).toEqual(['AI · not tested']);
    expect(el.querySelector('.ai .idea')!.textContent).toContain('Trim AAA');
    expect(el.querySelector('.ai .asked')!.textContent).toContain('Asked Nov 29');
  });

  it('invites to ask while the AI has said nothing, and says nothing of it where no AI can be asked', () => {
    show({view: headOf(sources()), canAsk: true});
    expect(el.querySelector('.ai .idea')!.textContent).toContain(HEAD_NOT_ASKED);
    show({canAsk: false});
    expect(el.querySelector('.ai')).toBeNull();
  });
});
