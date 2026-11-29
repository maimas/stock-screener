import {ComponentFixture, TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {Stock} from "../../api/microsoft-money.service";
import {Recommendation} from "../recommendations";
import {BuyMoveComponent, MoveSettings} from "./buy-move.component";
import {MovePortfolio} from "./move-input";

// The box "This week's buy" on the page: the answer first, one part a portfolio with its stocks, every angle on a
// stock one click away, amounts typed over and checked. Made-up portfolios, symbols and amounts; no store, no AI.
describe('BuyMoveComponent', () => {
  let fixture: ComponentFixture<BuyMoveComponent>;
  let box: BuyMoveComponent;
  const days = Array.from({length: 120}, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
  const series = (k: number, drift: number) => days.map((_, i) => 100 + 8 * Math.sin(i / k) + Math.cos(i * k) + i * drift);
  const stock = (symbol: string, k: number, drift: number, price = 50): Stock =>
    ({instrumentId: symbol, quote: {symbol, price, displayName: `${symbol} Corp`, price52wLow: 40, price52wHigh: 90}, equity: {}, forecast: {}, keyRatios: {},
      chart: {timeStamps: days, prices: series(k, drift)}} as unknown as Stock);
  const calm = {group: 'calm' as const, lossPercent: 23, typicalPercent: 4.3, gainPercent: 41};
  const volatile = {group: 'volatile' as const, lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
  const recommendations: Recommendation[] = [
    {symbol: 'AAA', cases: calm}, {symbol: 'BBB', cases: volatile}, {symbol: 'CCC', cases: volatile}, {symbol: 'DDD', cases: calm},
  ];
  const stocks = new Map<string, Stock>([
    ['AAA', stock('AAA', 3, 0.1)], ['BBB', stock('BBB', 5, 0.2)], ['CCC', stock('CCC', 7, -0.1, 400)],
    ['DDD', stock('DDD', 11, 0.05)], ['FND', stock('FND', 13, 0.1)],
  ]);
  const first: MovePortfolio = {
    id: 'p1', name: 'First', cash: 9_000, recommendations,
    sizing: {portfolioValue: 60_000, limitPercent: 5, holdings: [{symbol: 'FND', value: 51_000}]},
  };
  const second: MovePortfolio = {
    id: 'p2', name: 'Second', cash: 4_000, recommendations, wholeShares: true,
    sizing: {portfolioValue: 30_000, limitPercent: 5, holdings: [{symbol: 'FND', value: 26_000}]},
  };

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const all = (selector: string) => Array.from(host().querySelectorAll<HTMLElement>(selector));
  const show = (portfolios: MovePortfolio[]) => {
    box.portfolios = portfolios;
    box.ngOnChanges();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [BuyMoveComponent, NoopAnimationsModule], providers: [provideHttpClient(), provideHttpClientTesting()]});
    fixture = TestBed.createComponent(BuyMoveComponent);
    box = fixture.componentInstance;
    box.stocks = stocks;
    box.today = '2026-11-29';
    show([first, second]);
  });

  it('answers first: "This week\'s buy", how much in which portfolios, and the cash kept', () => {
    expect(all('h2')[0].textContent).toBe('This week\'s buy');
    const answer = all('.headline li.answer .line')[0].textContent!;
    expect(answer).toMatch(/^Buy \$[\d,]+ in First and Second · keep \$[\d,]+ as cash$/);
    expect(all('.headline li[data-key="risk"] .line')[0].textContent).toMatch(/^Bad case −\$[\d,]+ in all, each portfolio within its loss budget$/);
  });

  it('gives each portfolio its stocks with dollars and shares, cash kept, and bad case against its loss budget', () => {
    expect(all('.account-name').map(it => it.textContent)).toEqual(['First', 'Second']);
    const parts = all('section.account');
    parts.forEach(part => {
      const labels = Array.from(part.querySelectorAll('.fact dt')).map(it => it.textContent?.trim());
      expect(labels).toEqual(['Cash to use', 'Buy', 'Cash kept', 'Bad case', 'Loss budget']);
      expect(part.querySelector('.fact .of')?.textContent).toMatch(/^of \$[\d,]+$/);
    });
    const symbols = all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent?.trim());
    expect(new Set(symbols).size).withContext('a stock in one portfolio only').toBe(symbols.length);
    all('section.account[data-account="p2"] td.shares span').forEach(s => expect(s.textContent).toMatch(/^\d+$/));
    all('td.why').forEach(why => expect(why.textContent!.trim().length).toBeGreaterThan(5));
  });

  it('opens every angle on a stock with one click, grouped by what each figure rests on, and closes it again', () => {
    const toggle = all('button.angles-toggle')[0];
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const panel = host().querySelector<HTMLElement>(`#${toggle.getAttribute('aria-controls')}`)!;
    expect(panel).not.toBeNull();
    const groups = Array.from(panel.querySelectorAll('.angle-group')).map(g => g.getAttribute('data-tag'));
    expect(groups).toEqual(jasmine.arrayContaining(['Tested', 'Estimate', 'Context']));
    expect(panel.textContent).toContain('Past-year range');
    panel.querySelectorAll('.angle dd span[tabindex]').forEach(v => expect(v.getAttribute('tabindex')).toBe('0'));
    toggle.click();
    fixture.detectChanges();
    expect(host().querySelector(`#${toggle.getAttribute('aria-controls')}`)).toBeNull();
  });

  it('checks an amount typed over and says what it breaks, without changing it', () => {
    const input = all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement;
    input.value = '9000';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(text()).toContain('Figures of your amounts.');
    expect(all('.flag').map(f => f.textContent)).toContain(jasmine.stringMatching(/^Second: \$9,000 is \$[\d,]+ more than its \$4,000 of cash to use\.$/));
    expect((all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement).value).toBe('9000');
    (all('.own button')[0]).click();
    fixture.detectChanges();
    expect(all('.flag').length).toBe(0);
  });

  it('hands on a portfolio\'s settings: its loss budget and whole shares only', () => {
    const said: MoveSettings[] = [];
    box.settings.subscribe(s => said.push(s));
    const whole = all('section.account[data-account="p1"] .whole input')[0] as HTMLInputElement;
    whole.click();
    const budget = all('section.account[data-account="p1"] .budget input')[0] as HTMLInputElement;
    budget.value = '8';
    budget.dispatchEvent(new Event('change'));
    expect(said).toEqual([{id: 'p1', wholeShares: true}, {id: 'p1', planBudgetPercent: 8}]);
  });

  it('leaves a stock out and keeps it in sight with "Put back"', () => {
    const symbol = all('table.lines tbody tr:not(.angles-row) th')[0].textContent!.trim();
    box.leave(symbol);
    fixture.detectChanges();
    expect(all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent?.trim())).not.toContain(symbol);
    expect(all('.left-by-you')[0].textContent).toContain(`You left out ${symbol}`);
    (all('.left-by-you button')[0]).click();
    fixture.detectChanges();
    expect(all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent?.trim())).toContain(symbol);
  });

  it('records the purchases of one portfolio into that portfolio', () => {
    const got: { id: string }[] = [];
    box.trades.subscribe(t => got.push(t));
    all('section.account[data-account="p2"] button.add-these')[0].click();
    fixture.detectChanges();
    expect(all('section.account[data-account="p2"] app-purchases-form').length).toBe(1);
    box.recorded([]);
    expect(got).toEqual([{id: 'p2', trades: []} as any]);
  });

  it('says "Buy nothing this week" with its reason when no portfolio has cash', () => {
    show([{...first, cash: 0}, {...second, cash: 0}]);
    expect(all('.headline li.answer .line')[0].textContent).toBe('Buy nothing this week');
    expect(all('.headline li.nothing')[0].textContent).toContain('No cash to use');
    expect(all('table.lines').length).toBe(0);
  });
});
