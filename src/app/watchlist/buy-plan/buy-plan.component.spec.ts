import {ComponentFixture, TestBed} from "@angular/core/testing";
import {SimpleChange} from "@angular/core";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {Stock} from "../../api/microsoft-money.service";
import {Recommendation, SizingInput} from "../recommendations";
import {BUY_PLAN, BUY_PLAN_VS_COULD_ADD, BuyPlanComponent} from "./buy-plan.component";
import {BUY_PLAN as VIEW_NAME} from "./buy-plan-view";
import {fingerprintOf} from "./review-view";
import {ClaudeViewService} from "../claude-view.service";

// The Buy plan box on the page: figures with a reason each, a row per pick, leaving a stock out and typing one's own
// amounts. Made-up symbols and amounts; no store and no AI.
describe('BuyPlanComponent', () => {
  let fixture: ComponentFixture<BuyPlanComponent>;
  let box: BuyPlanComponent;
  const days = Array.from({length: 120}, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
  const series = (k: number, drift: number) => days.map((_, i) => 100 + 8 * Math.sin(i / k) + Math.cos(i * k) + i * drift);
  const stock = (symbol: string, k: number, drift: number): Stock =>
    ({instrumentId: symbol, quote: {symbol, price: 50, displayName: `${symbol} Corp`}, equity: {}, forecast: {}, keyRatios: {},
      chart: {timeStamps: days, prices: series(k, drift)}} as unknown as Stock);
  const calm = {group: 'calm' as const, lossPercent: 23, typicalPercent: 4.3, gainPercent: 41};
  const volatile = {group: 'volatile' as const, lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
  const recommendations: Recommendation[] = [
    {symbol: 'AAA', cases: calm}, {symbol: 'BBB', cases: volatile}, {symbol: 'CCC', cases: volatile}, {symbol: 'DDD', cases: calm},
  ];
  const stocks = new Map<string, Stock>([
    ['AAA', stock('AAA', 3, 0.1)], ['BBB', stock('BBB', 5, 0.2)], ['CCC', stock('CCC', 7, -0.1)],
    ['DDD', stock('DDD', 11, 0.05)], ['FND', stock('FND', 13, 0.1)],
  ]);
  const sizing: SizingInput = {portfolioValue: 60_000, limitPercent: 5, holdings: [{symbol: 'FND', value: 48_000}]};

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const all = (selector: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [BuyPlanComponent, NoopAnimationsModule], providers: [provideHttpClient(), provideHttpClientTesting()]});
    fixture = TestBed.createComponent(BuyPlanComponent);
    box = fixture.componentInstance;
    box.recommendations = recommendations;
    box.sizing = sizing;
    box.cash = 9_500;
    box.keep = null;
    box.stocks = stocks;
    box.ngOnChanges({});
    fixture.detectChanges();
  });

  it('shows the plan\'s figures, each with its name and what it rests on', () => {
    expect(text()).toContain('Buy plan');
    expect(BUY_PLAN).withContext('the component hands on the name of the pure module').toBe(VIEW_NAME);
    const labels = all('.fact dt').map(it => it.textContent?.trim());
    expect(labels).toEqual(jasmine.arrayContaining(['Keep as cash', 'Typical', 'Good case', 'Loss budget for this purchase']));
    expect(all('.fact .tag').map(it => it.textContent?.trim())).toContain('Tested');
  });

  it('gives every figure and every row\'s number a reason under the pointer', () => {
    expect(box.view!.figures.every(f => f.tip.length > 20)).toBeTrue();
    expect(box.view!.rows.length).toBeGreaterThanOrEqual(3);
    box.view!.rows.forEach(row => {
      expect(row.amountWhy.length).toBeGreaterThan(20);
      expect(row.scoreTip.length).toBeGreaterThan(20);
      expect(row.more.length).toBeGreaterThan(40);
    });
    expect(all('table.picks tbody tr').length).toBeGreaterThanOrEqual(3);
  });

  it('leaves a stock out on its button, says so and puts it back', () => {
    const first = box.view!.rows[0].symbol;
    box.leave(first);
    fixture.detectChanges();
    expect(box.view!.rows.map(r => r.symbol)).not.toContain(first);
    expect(box.view!.leftOut.find(l => l.symbol === first)?.why).toBe('You left it out.');
    box.putBack(first);
    fixture.detectChanges();
    expect(box.view!.rows.map(r => r.symbol)).toContain(first);
  });

  // A review found "Put back" only inside the closed "Not in the plan": what the owner left out stays in sight.
  it('keeps the stocks the owner left out in sight under the table, each with "Put back"', () => {
    const first = box.view!.rows[0].symbol;
    expect(all('.left-by-you').length).toBe(0);
    box.leave(first);
    fixture.detectChanges();
    const line = all('.left-by-you')[0];
    expect(line.textContent).toContain(`You left out ${first}`);
    (line.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(box.view!.rows.map(r => r.symbol)).toContain(first);
    expect(all('.left-by-you').length).toBe(0);
  });

  // A review found three amounts for one stock on the view, and the plan's step pointing at "Could add": the box
  // says in sight what its amounts are beside the sizes there.
  it('says how its amounts stand beside the sizes in "Could add"', () => {
    expect(all('.relation')[0].textContent?.trim()).toBe(BUY_PLAN_VS_COULD_ADD);
    expect(BUY_PLAN_VS_COULD_ADD).toContain('"Could add"');
    expect(BUY_PLAN_VS_COULD_ADD).toContain('#13');
    // What shows before "more": the difference in one short sentence.
    expect(BUY_PLAN_VS_COULD_ADD).toMatch(/^Not the "Could add" amounts: there each stock is sized alone, here the picks share your cash\. /);
  });

  it('says the headline\'s second figure, all at their bad case, with its own tag', () => {
    const also = all('.headline li[data-key="risk"] .also')[0];
    expect(also.textContent).toContain('All at their bad case');
    expect(also.querySelector('.tag')!.textContent?.trim()).toBe('Tested');
  });

  it('warns in sight when the amounts typed add up to more than the cash', () => {
    box.setAmount(box.view!.rows[0].symbol, {target: {value: '99999'}} as unknown as Event);
    fixture.detectChanges();
    expect(all('.main p.flag').map(p => p.textContent?.trim())).toEqual([jasmine.stringMatching(/^Your amounts add up to \$[\d,]+, \$[\d,]+ more than the \$9,500 of cash to use\.$/)]);
  });

  // A review found the budget snapping (0 to 5, 60 to 50) with nothing said; cash and limit explain theirs.
  it('says why a loss budget it cannot take is changed, and shows the one it kept', () => {
    const field = {value: '0'} as HTMLInputElement;
    box.setBudget({target: field} as unknown as Event);
    expect(box.budgetPercent).toBe(5);
    expect(field.value).toBe('5');
    expect(box.budgetNote).toBe('A loss budget is a share above 0%: it stays at 5%.');
    box.setBudget({target: {value: '60'}} as unknown as Event);
    expect(box.budgetPercent).toBe(50);
    expect(box.budgetNote).toBe('At most 50% of the portfolio: it is 50%.');
    fixture.detectChanges();
    expect(all('.budget-note')[0].textContent?.trim()).toBe('At most 50% of the portfolio: it is 50%.');
    box.setBudget({target: {value: '4'}} as unknown as Event);
    expect(box.budgetNote).toBeUndefined();
  });

  it('says which amounts buy less than one share', () => {
    const first = box.view!.rows[0].symbol;
    box.stocks = new Map([...stocks].map(([s, st]) => [s, s === first ? {...st, quote: {...st.quote, price: 1_000_000}} as Stock : st]));
    box.ngOnChanges({});
    fixture.detectChanges();
    expect(all('.part-share')[0].textContent).toContain(`Less than one share: ${first} $`);
  });

  // A review (2026-11-29) found the box the one without "How to read this", and the key to its tags in a "more".
  it('keeps how to read it behind "How to read this", with a key to the four tags', () => {
    const about = all('app-about .about-toggle');
    expect(about.map(b => b.textContent?.trim())).toEqual(['How to read this']);
    expect(all('.tag-key dt').map(dt => dt.textContent?.trim())).toEqual(['Tested', 'Estimate', 'Context', 'AI']);
    expect(all('.tag-key dd')[0].textContent?.trim()).toBe('from the backtests of stocks marked DIP BUY.');
  });

  it('says when an amount below $0 is taken as $0, and stops saying it once the amount is right', () => {
    const first = box.view!.rows[0].symbol;
    box.setAmount(first, {target: {value: '-500'}} as unknown as Event);
    fixture.detectChanges();
    expect(all('.budget-note').map(p => p.textContent?.trim())).toEqual([`An amount is $0 or more: ${first} is $0.`]);
    box.setAmount(first, {target: {value: '200'}} as unknown as Event);
    fixture.detectChanges();
    expect(all('.budget-note').length).toBe(0);
  });

  it('lets the keyboard skip the table of picks to the first control under it', () => {
    const skip = all('.table-scroll > a.skip-over')[0];
    expect(skip.textContent?.trim()).toBe(`Skip the table of ${box.rows.length} picks`);
    skip.click();
    expect(document.activeElement?.classList.contains('add-these')).toBeTrue();
  });

  it('fills the purchase form "from the plan", not from ticked rows', () => {
    box.addThese();
    fixture.detectChanges();
    expect(all('app-purchases-form .intro')[0].textContent).toContain('Filled in from the plan');
  });

  // The other tables show a group as its coloured dot and letter, and "—" for none: the Buy plan does the same.
  it('shows a group as the other tables do: a dot of its colour and its letter, "—" for none', () => {
    box.tied = {groups: [{letter: 'A', index: 0, symbols: ['BBB', 'CCC'], level: 0.8, sector: ''}], alone: ['AAA', 'DDD'], unknown: []};
    box.ngOnChanges({});
    fixture.detectChanges();
    const cells = all('table.picks tbody td.group-cell');
    expect(cells.length).toBe(box.rows.length);
    box.rows.forEach((row, i) => {
      if (row.group) {
        expect(cells[i].querySelector('.tied-tag i.g0')).withContext(row.symbol).not.toBeNull();
        expect(cells[i].textContent?.trim()).toBe('A');
      } else {
        expect(cells[i].textContent?.trim()).withContext(row.symbol).toBe('—');
      }
    });
  });

  // The headline is four lines: where the picks came from, what to buy and how much, the bad case against the loss
  // budget, and the AI's line, which stands only where the AI can be asked (a portfolio shown). Each line carries its
  // tag and, at the pointer and the keyboard, its reason.
  it('heads the box with where the picks came from, what to buy and how much, then the bad case against the loss budget', () => {
    const lines = all('.headline li');
    expect(lines.length).toBe(3);
    expect(lines[0].textContent).toContain('Picked from all 4 DIP BUYs');
    expect(lines[1].textContent).toMatch(/^\s*Buy [A-Z]{3} \$[\d,]+, /);
    expect(lines[2].textContent).toMatch(/Bad case −\$[\d,]+, within your \$3,000 loss budget/);
    lines.forEach(line => {
      expect(line.querySelector('.tag')).withContext(line.textContent ?? '').not.toBeNull();
      expect(line.querySelector('[tabindex="0"]')).withContext(line.textContent ?? '').not.toBeNull();
    });
  });

  // The plan gives each pick the same share of the risk, so its bars were all one length (a review read them as
  // dashes): they are drawn once the shares differ, as with amounts typed over.
  it('draws a bar of each pick\'s share of the risk once the shares differ', () => {
    expect(all('table.picks tbody .risk-bar').length).withContext('the even shares of the plan').toBe(0);
    const first = box.rows[0];
    box.setAmount(first.symbol, {target: {value: String(first.amount * 3)}} as unknown as Event);
    fixture.detectChanges();
    const bars = all('table.picks tbody .risk-bar');
    expect(bars.length).toBe(box.rows.length);
    bars.forEach((bar, i) => {
      expect(bar.getAttribute('aria-hidden')).toBe('true');
      const width = bar.querySelector<HTMLElement>('.fill')!.style.width;
      expect(width.endsWith('%')).toBeTrue();
      expect(Number.parseFloat(width)).toBeCloseTo(box.rows[i].riskBar, 2);
    });
  });

  it('works out the owner\'s own amounts and goes back to the plan', () => {
    const first = box.view!.rows[0].symbol;
    box.setAmount(first, {target: {value: '100'}} as unknown as Event);
    fixture.detectChanges();
    expect(box.own![first]).toBe(100);
    expect(text()).toContain('Back to the plan');
    expect(all('.headline li')[1].textContent).toContain('(your amounts)');
    expect(box.view!.alternatives.some(a => a.mine)).toBeTrue();
    box.backToPlan();
    fixture.detectChanges();
    expect(box.own).toBeUndefined();
    expect(all('p.own').length).toBe(0);
  });

  it('"Add these" opens the form for several purchases, filled in from the plan, and hands on what is saved', () => {
    box.addThese();
    fixture.detectChanges();
    expect(box.adding).toBeTrue();
    expect(box.addLines.map(l => l.symbol)).toEqual(box.plan!.picks.map(p => p.symbol));
    expect(box.addLines.map(l => l.dollars)).toEqual(box.plan!.picks.map(p => p.amount));
    expect(box.addLines.every(l => l.price === 50)).toBeTrue();
    expect(all('app-purchases-form').length).toBe(1);
    const handed: unknown[] = [];
    box.trades.subscribe(t => handed.push(t));
    const trade = {symbol: 'AAA', cashChange: -500, text: 'Bought 10 shares of AAA at 50.00.'};
    box.recorded([trade]);
    fixture.detectChanges();
    expect(handed).toEqual([[trade]]);
    expect(box.adding).toBeFalse();
  });

  it('"Add these" uses the amounts the owner typed, when they typed some', () => {
    const first = box.view!.rows[0].symbol;
    box.setAmount(first, {target: {value: '700'}} as unknown as Event);
    box.addThese();
    expect(box.addLines.find(l => l.symbol === first)!.dollars).toBe(700);
  });

  it('invests less when the loss budget is smaller', () => {
    const before = box.plan!.invested;
    box.setBudget({target: {value: '1'}} as unknown as Event);
    expect(box.plan!.invested).toBeLessThan(before);
  });

  it('starts from the loss budget kept with the portfolio, and hands on a change to keep', () => {
    box.savedBudget = 2;
    box.ngOnChanges({savedBudget: new SimpleChange(undefined, 2, false)});
    expect(box.budgetPercent).toBe(2);
    expect(box.input!.lossBudget).toBe(60_000 * 0.02);
    const handed: number[] = [];
    box.budgetChange.subscribe(b => handed.push(b));
    box.setBudget({target: {value: '3.5'}} as unknown as Event);
    expect(handed).toEqual([3.5]);
    box.savedBudget = undefined;
    box.ngOnChanges({savedBudget: new SimpleChange(3.5, undefined, false)});
    expect(box.budgetPercent).toBe(5);
  });

  it('says why there is no plan without cash', () => {
    box.cash = 0;
    box.ngOnChanges({});
    fixture.detectChanges();
    expect(text()).toContain('No cash to use');
  });

  it('shows the rule scoreboard the recorder kept, "too early" until weeks are judged', () => {
    // The first change detection (in beforeEach) started the box, which asked for the recorder's status once.
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/store/shadow-status').flush({store: 'watchlist', value: {
      ok: true, day: '2026-12-07', scoreboard: [{rule: 'buy-plan', batches: 2, scored: 0, tooEarly: true, interim: 1}],
    }});
    fixture.detectChanges();
    expect(text()).toContain('Rule scoreboard');
    expect(all('.scoreboard td').map(it => it.textContent?.trim())).toContain('too early');
  });

  it('leaves the scoreboard out while the recorder has kept none', () => {
    // The first change detection (in beforeEach) started the box, which asked for the recorder's status once.
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/store/shadow-status').flush({store: 'watchlist', value: null});
    fixture.detectChanges();
    expect(text()).not.toContain('Rule scoreboard');
  });

  it('opens up the funds held into "What you really own", now and after the plan', () => {
    expect(text()).not.toContain('What you really own');
    const fund = {...stocks.get('FND')!, fund: {holdings: [{entity: {symbol: 'AAA'}, percentage: 6}, {entity: {symbol: 'ZZZ'}, percentage: 4}]}} as unknown as Stock;
    box.stocks = new Map([...stocks, ['FND', fund]]);
    box.ngOnChanges({});
    fixture.detectChanges();
    expect(text()).toContain('What you really own');
    const rows = all('.really tbody tr');
    expect(rows.map(r => r.querySelector('th')?.textContent?.trim())).toContain('ZZZ');
    const zzz = rows.find(r => r.querySelector('th')?.textContent?.trim() === 'ZZZ')!;
    // $48,000 of FND, 4% of it in ZZZ: $1,920 of a $60,000 portfolio.
    expect(zzz.textContent).toContain('3.2%');
    expect(zzz.textContent).toContain('$1,920 through FND');
    expect(text()).toContain('FND: its 2 largest holdings, 10% of it');
  });

  it('counts what the other portfolios hold once they are ticked, and hands on the choice to keep', () => {
    box.others = [{id: 'p2', name: 'Second', value: 40_000, holdings: [{symbol: 'AAA', value: 8_000}]}];
    box.ngOnChanges({});
    fixture.detectChanges();
    const tick = all('.count-with input[type="checkbox"]');
    expect(tick.length).toBe(1);
    expect(all('.count-with label').map(l => l.textContent?.trim())).toEqual(['Second']);
    expect(box.input!.ownedBase).toBeUndefined();
    const handed: string[][] = [];
    box.countWithChange.subscribe(ids => handed.push(ids));
    tick[0].click();
    fixture.detectChanges();
    expect(handed).toEqual([['p2']]);
    expect(box.input!.ownedBase).toBe(100_000);
    expect(box.input!.owned('AAA')).toBe(8_000);
    tick[0].click();
    expect(handed[1]).toEqual([]);
    expect(box.input!.ownedBase).toBeUndefined();
  });

  it('starts from the portfolios the owner chose to count before', () => {
    box.others = [{id: 'p2', name: 'Second', value: 40_000, holdings: []}, {id: 'p3', name: 'Third', value: 1_000, holdings: []}];
    box.countWith = ['p3'];
    box.ngOnChanges({});
    fixture.detectChanges();
    expect(all('.count-with input[type="checkbox"]').map(i => (i as HTMLInputElement).checked)).toEqual([false, true]);
    expect(box.input!.ownedWhere).toBe('the 2 portfolios counted');
  });

  // The owner, 2026-11-29: "this info in the AI column should be factored in the portfolio picks - the intent for the
  // portfolio is to show the watchlist best picks and then reason on the selections".
  describe('from the Watchlist AI\'s picks', () => {
    const said = (view: 'WAIT' | 'BUY SOME' | 'AVOID', short: string) =>
      ({view, short, why: `${short}.`, sources: [], asked: '2026-11-27T10:00:00Z', day: '2026-11-27'});

    beforeEach(() => {
      box.today = '2026-11-28';
      const views = TestBed.inject(ClaudeViewService);
      views.state$.next({...views.state$.value, views: {
        AAA: said('BUY SOME', 'Strong orders'), BBB: said('WAIT', 'Results next week'), CCC: said('BUY SOME', 'Growing fast'),
        DDD: said('AVOID', 'Losing money'),
      }});
      fixture.detectChanges();
    });

    it('picks only the stocks the Watchlist\'s AI says buy some of, and says so first', () => {
      expect(box.plan!.picks.map(p => p.symbol).sort()).toEqual(['AAA', 'CCC']);
      expect(all('.headline li')[0].textContent).toContain('Picked from the Watchlist AI\'s "buy some": 2 of 4 DIP BUYs');
      expect(all('.headline li')[0].querySelector('.tag')!.textContent?.trim()).toBe('AI');
    });

    it('shows the Watchlist AI\'s word in a column of the picks, its reason at the pointer', () => {
      const heads = all('table.picks thead th').map(th => th.textContent?.trim());
      expect(heads).toContain('Watchlist AI');
      const cells = all('table.picks tbody td.watch');
      expect(cells.length).toBe(2);
      cells.forEach(cell => expect(cell.textContent?.trim()).toBe('Buy some'));
      expect(box.view!.rows[0].watch!.tip).toMatch(/^The Watchlist's AI says buy some: (strong orders|growing fast) \(Nov 27\)\.$/);
    });

    it('lists what it left out with its reason, puts one back and takes it out again on its ×', () => {
      const out = box.view!.leftOut.find(l => l.symbol === 'BBB')!;
      expect(out.why).toContain('The Watchlist\'s AI says wait: results next week (Nov 27)');
      expect(out.putBack).toBeTrue();
      box.putBack('BBB');
      fixture.detectChanges();
      expect(box.plan!.picks.map(p => p.symbol)).toContain('BBB');
      const cell = all('table.picks tbody tr').find(tr => tr.querySelector('th')?.textContent?.trim() === 'BBB')!.querySelector('td.watch')!;
      expect(cell.textContent?.replace(/\s+/g, ' ').trim()).toBe('Wait · put back');
      box.leave('BBB');
      expect(box.plan!.picks.map(p => p.symbol)).not.toContain('BBB');
      expect(box.leaveOut).not.toContain('BBB');
      expect(box.view!.leftOut.find(l => l.symbol === 'BBB')!.why).toContain('says wait');
    });

    it('keeps the stocks it left out in sight, to put back, when it says buy some of none', () => {
      const views = TestBed.inject(ClaudeViewService);
      views.state$.next({...views.state$.value, views: {
        AAA: said('WAIT', 'a'), BBB: said('WAIT', 'b'), CCC: said('AVOID', 'c'), DDD: said('WAIT', 'd'),
      }});
      fixture.detectChanges();
      expect(text()).toContain('says buy some of none of the 4 stocks marked DIP BUY');
      const back = all('ul.left-out button.link');
      expect(back.length).toBe(4);
      back[0].click();
      fixture.detectChanges();
      expect(box.plan!.picks.length).toBe(1);
    });
  });

  describe('the AI\'s review', () => {
    const route = (r: { url: string }) => r.url.startsWith('/claude/buy-plan-review');
    const reviewOfPlan = () => ({
      asked: '2026-11-28T18:00:00.000Z', plan: fingerprintOf(box.plan!), verdict: 'ADJUST', summary: 'Less in the swingy one.',
      picks: [{symbol: box.plan!.picks[0].symbol, action: 'LESS', changePercent: -20, why: 'Results next week.'}],
      add: [{symbol: 'ZZZ', why: 'Calmer, same business.'}], watch: ['Results next week'], sources: [],
    });

    beforeEach(() => {
      box.portfolioId = 'e2e-1';
      box.ngOnChanges({});
      fixture.detectChanges();
    });

    it('looks up the review of this plan, and shows the AI\'s amounts worked out by the engine, tagged AI', () => {
      const http = TestBed.inject(HttpTestingController);
      const looked = http.expectOne(route);
      expect(looked.request.url).toBe(`/claude/buy-plan-review/e2e-1?plan=${encodeURIComponent(fingerprintOf(box.plan!))}`);
      looked.flush({store: 'watchlist', state: 'done', review: reviewOfPlan()});
      fixture.detectChanges();
      expect(text()).toContain('The AI would change it');
      expect(text()).toContain('Less in the swingy one.');
      expect(all('.ai-review td').map(it => it.textContent?.trim())).toContain('Less −20%');
      expect(all('.ai-review .tag').map(it => it.textContent?.trim())).toContain('AI');
      expect(text()).toContain('ZZZ');
      const line = all('.headline li')[3];
      expect(line.textContent).toContain(`Where the AI differs: ${box.plan!.picks[0].symbol} less −20%`);
      expect(line.querySelector('.tag')!.textContent?.trim()).toBe('AI');
    });

    it('types in the AI\'s amounts with one click, and the plan\'s come back with "Back to the plan"', () => {
      TestBed.inject(HttpTestingController).expectOne(route).flush({store: 'watchlist', state: 'done', review: reviewOfPlan()});
      fixture.detectChanges();
      const first = box.plan!.picks[0];
      all('.ai-review button').find(b => b.textContent?.includes('Use the AI\'s amounts'))!.click();
      fixture.detectChanges();
      expect(box.own![first.symbol]).toBe(Math.round(first.amount * 0.8));
      expect(all('p.own').length).toBe(1);
    });

    // The owner, 2026-11-29: "show the watchlist best picks and then reason on the selections". A stock the
    // Watchlist's AI would wait on is out of the plan; put back, it is a pick again and the AI's line names it.
    it('names a pick the owner put back although the Watchlist\'s AI would wait on it, while the plan has no review', () => {
      const views = TestBed.inject(ClaudeViewService);
      const first = box.plan!.picks[0].symbol;
      box.today = '2026-11-28';
      const said = (view: 'WAIT' | 'BUY SOME', short: string) =>
        ({view, short, why: `${short}.`, sources: [], asked: '2026-11-27T10:00:00Z', day: '2026-11-27'});
      views.state$.next({...views.state$.value, views: Object.fromEntries(recommendations.map(r =>
        [r.symbol, r.symbol === first ? said('WAIT', 'Results next week') : said('BUY SOME', 'Growing')]))});
      expect(box.plan!.picks.map(p => p.symbol)).not.toContain(first);
      box.putBack(first);
      TestBed.inject(HttpTestingController).match(route).forEach(r => r.flush({store: 'watchlist', state: 'none'}));
      fixture.detectChanges();
      expect(box.plan!.picks.map(p => p.symbol)).toContain(first);
      expect(all('.headline li')[3].textContent).toContain(`the Watchlist's AI says wait on ${first}`);
    });

    it('asks the AI with the plan, never the portfolio\'s name, and says it is reviewing', () => {
      const http = TestBed.inject(HttpTestingController);
      http.expectOne(route).flush({store: 'watchlist', state: 'none'});
      fixture.detectChanges();
      expect(all('.headline li')[3].textContent).toContain('Not reviewed by the AI yet');
      box.portfolio = 'Practice';
      all('.ai-review button').find(b => b.textContent?.includes('Ask AI'))!.click();
      const asked = http.expectOne(r => r.method === 'POST' && route(r));
      expect(asked.request.body.portfolio).toBe('e2e-1');
      expect(JSON.stringify(asked.request.body)).not.toContain('Practice');
      asked.flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
      fixture.detectChanges();
      expect(text()).toContain('The AI is reviewing the plan');
      expect(all('.headline li')[3].textContent).toContain('The AI is reviewing the plan');
    });
  });

  it('shows nothing but "working" while prices arrive', () => {
    box.loading = true;
    box.ngOnChanges({});
    fixture.detectChanges();
    expect(text()).toContain('Working it out');
    expect(all('table').length).toBe(0);
  });
});
