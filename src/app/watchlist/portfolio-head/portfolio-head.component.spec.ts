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
    expect(Array.from(bars[0].querySelectorAll('i')).map(i => i.className.replace('mat-mdc-tooltip-trigger', '').trim())).toEqual(['g0 over', 'g0', 'alone', 'cash']);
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

  // The owner, 2026-11-30, of the header prototype's layout 1: "I like this one".
  it('gives the figures in one row, what it is all worth first', () => {
    show({view: headOf(sources())});
    expect(texts('.figures dt')).toEqual(['Worth', 'Cash', 'Biggest group', 'Over your limit', 'All at their bad case', 'Loss budget']);
    expect(texts('.figures [data-key="worth"] dd')).toEqual(['$43,900']);
    expect(el.querySelector('.head')!.closest('mat-card')).withContext('no card of its own: the strip is the bar\'s').toBeNull();
  });

  it('says in a part what the steps do to it, and beside each bar what every group comes to', () => {
    show({view: headOf(sources())});
    const bars = Array.from(el.querySelectorAll('.bar'));
    const parts = (bar: Element) => Array.from(bar.querySelectorAll('i')).map(i => (i.textContent ?? '').trim());
    expect(parts(bars[0])).toEqual(['AAA · over your limit', 'BBB', 'CCC', 'Cash $10,000']);
    expect(parts(bars[1])[0]).toMatch(/^AAA · −\$5,43\d$/);
    const fresh = bars[1].querySelector('i.fresh')!;
    expect(fresh.textContent!.trim()).withContext('a stock not held today: hatched, named').toBe('EEE');
    expect(texts('.share')).toEqual(['A45%', 'no group32%', 'cash23%', 'A33%', 'no group38%', 'cash30%']);
    expect(el.querySelector('.key')).withContext('the shares are the key of the colours').toBeNull();
  });

  it('keeps the AI\'s sentence on one row, and "more" opens one that is cut; the page remembers it', () => {
    show({view: headOf(sources()), ai: {text: 'Trim AAA, then spread the cash outside group A.'}});
    expect(el.querySelector('.ai .more')).withContext('it fits its row').toBeNull();
    fixture.componentInstance.aiClipped = true;
    fixture.detectChanges();
    const more = () => el.querySelector('.ai .more') as HTMLButtonElement;
    expect(more().textContent!.trim()).toBe('more');
    more().click();
    fixture.detectChanges();
    expect(el.querySelector('.ai .idea')!.classList).toContain('open');
    expect(more().textContent!.trim()).toBe('less');
    expect(more().getAttribute('aria-expanded')).toBe('true');
    expect(JSON.parse(localStorage.getItem('explanations.open')!)).toContain('head-ai');
  });

  it('leads with what the AI concluded, marked as an AI\'s word that is not tested', () => {
    show({view: headOf(sources()), ai: {text: 'Trim AAA, then spread the cash outside group A.', asked: 'Asked Nov 29'}, canAsk: true});
    expect(texts('.ai .ai-cap')).toEqual(['AI · not tested']);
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
