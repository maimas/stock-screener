import {Component, ViewChild} from "@angular/core";
import {ComponentFixture, fakeAsync, TestBed, tick} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {MatTooltip} from "@angular/material/tooltip";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {Stock} from "../../api/microsoft-money.service";
import {MOVE_AI_ROUTE} from "../buy-move/move-ai.service";
import {MoveShown} from "../buy-move/buy-move.component";
import {MovePortfolio} from "../buy-move/move-input";
import {PlanStep} from "../plan";
import {NO_AI_STATE, Reading} from "../portfolio-ai";
import {PortfolioAiService} from "../portfolio-ai.service";
import {PortfolioView, PositionRow} from "../portfolio-view";
import {viewOf} from "../positions";
import {Recommendation} from "../recommendations";
import {riskOf, summarize, TestedCases} from "../sizing";
import {PortfolioTableComponent} from "./portfolio-table.component";

/** The table as the page places it: with a template for a stock's details under an opened row. */
@Component({
  standalone: true,
  imports: [PortfolioTableComponent],
  template: `
    <app-portfolio-table [detail]="details"></app-portfolio-table>
    <ng-template #details let-row="row"><p class="its-details">Details of {{ row.quote.symbol }}</p></ng-template>`,
})
class Host {
  @ViewChild(PortfolioTableComponent, {static: true}) table!: PortfolioTableComponent;
}

// The one table of the Portfolio view (prototype 4, layout U): what is held, what this week's buy adds, what it leaves
// out; the plan's step and the AI's suggestion side by side. Made-up portfolios, symbols and amounts; no store, no AI.
describe('PortfolioTableComponent', () => {
  let fixture: ComponentFixture<Host>;
  let box: PortfolioTableComponent;
  let http: HttpTestingController;
  let lastShown: MoveShown | undefined;
  const TODAY = '2026-11-29';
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
    ['DDD', stock('DDD', 11, 0.05)], ['FND', stock('FND', 13, 0.1)], ['HHH', stock('HHH', 17, 0.3, 100)],
  ]);

  // The portfolio shown is worth $60,000: $9,000 in cash, $36,000 in FND and $15,000 in HHH, whose tested bad case
  // (41% of it, $6,150) is over the limit of 5% ($3,000).
  const held = (symbol: string, shares: number, paid: number, now: number, cases?: TestedCases, day?: string): PositionRow => {
    const view = viewOf({symbol, shares, price: paid, ...(day ? {day} : {})}, {price: now, portfolioValue: 60_000, today: TODAY, indexThen: 100, indexNow: 108});
    const risk = riskOf(view, cases, 3000, 60_000);
    return {symbol, view, ...(cases ? {verdict: 'DIP BUY' as const, cases} : {}), ...(risk ? {risk} : {})};
  };
  const ROWS = [held('FND', 720, 40, 50, undefined, '2026-08-01'), held('HHH', 150, 80, 100, volatile as unknown as TestedCases, '2026-10-01')];
  const own: PortfolioView = {
    rows: ROWS, portfolioValue: 60_000, budget: 3000, limitPercent: 5, limitIsDefault: false,
    summary: summarize(ROWS.map(row => row.view), new Map(ROWS.flatMap(row => row.risk ? [[row.symbol, row.risk] as const] : [])), 60_000),
  };
  const plan: PlanStep[] = [
    {kind: 'trim', verb: 'SELL SOME', text: 'This stock could lose more than your $3,000 limit. Keep only the amount shown.', why: 'Why.', items: [{symbol: 'HHH', label: 'keep $7,317'}]},
    {kind: 'outside', verb: 'NO OPINION', text: 'The plan does not cover this stock.', why: 'Why.', items: [{symbol: 'FND'}]},
  ];
  const first: MovePortfolio = {
    id: 'p1', name: 'First', cash: 9_000, recommendations,
    sizing: {portfolioValue: 60_000, limitPercent: 5, holdings: [{symbol: 'FND', value: 36_000}, {symbol: 'HHH', value: 15_000, cases: volatile as unknown as TestedCases}]},
  };
  const second: MovePortfolio = {
    id: 'p2', name: 'Second', cash: 4_000, recommendations,
    sizing: {portfolioValue: 30_000, limitPercent: 5, holdings: [{symbol: 'FND', value: 26_000}]},
  };

  const host = () => fixture.nativeElement as HTMLElement;
  const all = (selector: string) => Array.from(host().querySelectorAll<HTMLElement>(selector));
  const one = (selector: string) => host().querySelector<HTMLElement>(selector)!;
  const say = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const rowOf = (part: string, symbol: string) => one(`tbody[data-part^="${part}"] tr.srow[data-symbol="${symbol}"]`);
  const symbolsIn = (part: string) => all(`tbody[data-part^="${part}"] tr.srow`).map(row => row.dataset['symbol']);
  const dollars = (text: string | null | undefined): number => Number((text ?? '').replace(/[^0-9.−-]/g, '').replace('−', '-'));
  const show = (portfolios: MovePortfolio[], more: Partial<PortfolioTableComponent> = {}) => {
    Object.assign(box, {portfolios, ...more});
    box.ngOnChanges();
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({imports: [Host, NoopAnimationsModule], providers: [provideHttpClient(), provideHttpClientTesting()]});
    fixture = TestBed.createComponent(Host);
    box = fixture.componentInstance.table;
    http = TestBed.inject(HttpTestingController);
    Object.assign(box, {stocks, today: TODAY, ownView: own, planSteps: plan, names: {HHH: 'Hotel Chips Inc'}});
    box.shown.subscribe(it => lastShown = it);
    fixture.detectChanges();
    show([first]);
  });

  /** The look-up of the AI's move for the buy shown, answered with the server's word made for its fingerprint. */
  const answerLookUp = (stateOf: (move: string) => Record<string, unknown>): void => {
    const looked = http.match(req => req.method === 'GET' && req.url.startsWith(`${MOVE_AI_ROUTE}/p1`));
    const last = looked[looked.length - 1];
    const move = last.request.params.get('move') ?? new URL(last.request.urlWithParams, 'http://localhost').searchParams.get('move')!;
    looked.slice(0, -1).forEach(it => it.flush({store: 'watchlist', state: 'none'}));
    last.flush({store: 'watchlist', ...stateOf(move)});
    fixture.detectChanges();
  };
  const aiAnswer = (move: string, buys: { portfolio: string, symbol: string, amount: number, why: string }[]) => ({
    asked: '2026-11-29T15:10:00.000Z', move, decision: 'BUY', idea: 'Buy one calm stock now.', buys, watch: [], sources: [],
  });
  const reading = (more: Partial<Reading> = {}): Reading => ({
    asked: '2026-11-29T15:00:00.000Z', holdings: ['FND', 'HHH'], candidates: [], rows: {}, sources: [],
    stands: {leans: 'one fund', lacks: 'defence', why: 'Most of it is one fund.'},
    held: {
      HHH: {word: 'WATCH', short: 'A passing fall', why: 'I would wait for its results.', act: 'WAIT', until: '2026-12-20'},
      FND: {word: 'FINE', short: 'Does its part', why: 'It spreads the money.'},
    },
    ...more,
  });
  const say$ = (state: Partial<typeof NO_AI_STATE> & { asking?: { portfolio: string, kind: 'stands' | 'mix', symbols: string[] } }) => {
    TestBed.inject(PortfolioAiService).state$.next({...NO_AI_STATE, ...state});
    fixture.detectChanges();
  };

  it('is one table: the runs of columns named over them, what is held, what the buy adds, each part summed up', () => {
    expect(all('table.rows').length).toBe(1);
    expect(all('thead tr.bands th').map(say).filter(Boolean)).toEqual(['Your position', 'Risk', 'From the Watchlist', 'What to do']);
    expect(all('thead tr.cols th').map(say).slice(0, -1)).toEqual(['Stock', 'Value', '% of total', 'Gain $', 'Gain %', 'Vs the marketVs market', 'Bad case', 'Good case',
      'Mark · dropped', 'Watchlist AI', 'Holders in profitIn profit', 'The plan']);
    expect(all('table.rows > tbody').map(body => body.dataset['part'])).toEqual(['held', 'add:p1', 'later']);
    expect(say(one('tbody[data-part="held"] tr.sep'))).toBe('Your positions 2 stocks · $51,000');
    expect(symbolsIn('held')).toEqual(['FND', 'HHH']);
    expect(say(one('tbody[data-part="add:p1"] tr.sep'))).toMatch(/^New additions \d stocks · buy \$[\d,]+ of \$9,000 cash to use · keep \$[\d,]+ Estimate I bought these: record them$/);
    // Every row of the table spans the same columns.
    const span = (row: HTMLTableRowElement) => Array.from(row.cells).reduce((sum, cell) => sum + cell.colSpan, 0);
    const spans = new Set(Array.from(one('table.rows').querySelectorAll<HTMLTableRowElement>(':scope > thead > tr, :scope > tbody > tr')).map(span));
    expect([...spans]).toEqual([box.columns]);
  });

  it('says in a held stock\'s row what the plan says to do, what a bad half-year would cost, and that it is over the limit', () => {
    const row = rowOf('held', 'HHH');
    expect(say(row.querySelector('td.plan-cell'))).toBe('SELL SOME $7,683 keep $7,317');
    expect(row.querySelector('.plan-verb')!.classList).toContain('asks');
    expect(say(row.querySelector('td.loss'))).toBe('−$6,150');
    expect(row.querySelector('td.loss')!.classList).toContain('over');
    expect(say(row.querySelector('td.act'))).toBe('Sold…');
    expect(row.querySelector('button.toggle')!.getAttribute('aria-label')).toBe('Open details for HHH');
    // A stock that is not marked DIP BUY has no case, said as a quiet dash, never as a figure.
    const fund = rowOf('held', 'FND');
    expect(say(fund.querySelector('td.plan-cell'))).toBe('NO OPINION');
    expect(Array.from(fund.querySelectorAll('td.quiet')).map(say)).toContain('—');
    expect(fund.querySelector('td.act button')).toBeNull();
    expect(lastShown!.elsewhere).withContext('one portfolio counted: nothing bought elsewhere').toBeUndefined();
    // Summed up: what the stocks are worth and their share; the cash under them.
    expect(all('tbody[data-part="held"] tr.total > *').map(say).slice(0, 5)).toEqual(['Both', '$51,000', '85.0%', '+$10,200', '+25.0%']);
    expect(all('tbody[data-part="held"] tr.cash > *').map(say).slice(0, 3)).toEqual(['Cash', '$9,000', '15.0%']);
  });

  it('sums the buy from the amounts in its rows, and tells the page the same figure the row of sums holds against the loss budget', () => {
    const rows = all('tbody[data-part="add:p1"] tr.srow');
    expect(rows.length).toBeGreaterThan(0);
    const amounts = rows.map(row => dollars(row.querySelector<HTMLInputElement>('input.amount-field')!.value));
    const total = one('tbody[data-part="add:p1"] tr.total') as HTMLTableRowElement;
    expect(dollars(total.cells[1].textContent)).toBe(amounts.reduce((sum, n) => sum + n, 0));
    expect(dollars(total.querySelector('td.loss')!.textContent)).toBe(rows.reduce((sum, row) => sum + dollars(row.querySelector('td.loss')!.textContent), 0));
    expect(lastShown!.buys.map(b => b.amount)).toEqual(amounts);
    // "together about −$X of your $Y loss budget": X is what the head of the view is given (`bad`), Y its budget.
    const says = say(total.querySelector('td.says'));
    const [, bad, budget] = /together about (−\$[\d,]+) of your (\$[\d,]+) loss budget/.exec(says)!;
    expect(dollars(bad)).toBe(Math.round(lastShown!.bad!));
    expect(dollars(budget)).toBe(Math.round(lastShown!.budget!));
    expect(lastShown!.askKey).withContext('which buy the AI would be asked about').toMatch(/^p1=90\|p1:/);
  });

  it('opens a row to its stock\'s details with a click anywhere on it, and closes it again', () => {
    const opened: string[] = [];
    box.rowOpened.subscribe(symbol => opened.push(symbol));
    const row = rowOf('held', 'HHH');
    // A click on a cell with no control of its own: the bad case.
    row.querySelector<HTMLElement>('td.loss')!.click();
    fixture.detectChanges();
    const details = row.nextElementSibling as HTMLElement;
    expect(details.classList).toContain('details-row');
    expect(row.querySelector('button.toggle')!.getAttribute('aria-expanded')).toBe('true');
    expect(row.querySelector('button.toggle')!.getAttribute('aria-label')).toBe('Close the details of HHH');
    expect(opened).toEqual(['HHH']);
    // Why each voice says what it says, then the stock's details as the page hands them in.
    expect(all('tr.details-row .voice dt').map(say)).toEqual(['The plan Tested']);
    expect(say(details.querySelector('.voice dd'))).toContain('SELL SOME: This stock could lose more than your $3,000 limit.');
    expect(say(details.querySelector('.its-details'))).toBe('Details of HHH');
    row.querySelector<HTMLElement>('button.toggle')!.click();
    fixture.detectChanges();
    expect(all('tr.details-row').length).toBe(0);
  });

  it('does not open a row when a field or a button of its own is clicked', () => {
    const row = all('tbody[data-part="add:p1"] tr.srow')[0];
    row.querySelector<HTMLElement>('input.amount-field')!.click();
    fixture.detectChanges();
    expect(all('tr.details-row').length).toBe(0);
    row.querySelector<HTMLElement>('button.add')!.click();
    fixture.detectChanges();
    expect(all('tr.details-row').length).toBe(0);
    expect((row.nextElementSibling as HTMLElement).classList).toContain('form-row');
  });

  it('"Sold…" opens the row, and "Close these details" from inside closes it with the keyboard back on the stock', fakeAsync(() => {
    rowOf('held', 'HHH').querySelector<HTMLElement>('button.act-main')!.click();
    fixture.detectChanges();
    tick();
    expect(all('tr.details-row').length).toBe(1);
    box.closeRow('HHH');
    fixture.detectChanges();
    tick();
    expect(all('tr.details-row').length).toBe(0);
    expect(document.activeElement).toBe(rowOf('held', 'HHH').querySelector('button.toggle'));
  }));

  it('orders the rows of each part by a heading, a second click turns them round, and one click goes back to the plan\'s order', () => {
    const heading = (name: string) => all('thead tr.cols th').find(th => say(th).startsWith(name))!;
    heading('Value').querySelector('button')!.click();
    fixture.detectChanges();
    expect(symbolsIn('held')).withContext('the largest first').toEqual(['FND', 'HHH']);
    expect(heading('Value').getAttribute('aria-sort')).toBe('descending');
    heading('Value').querySelector('button')!.click();
    fixture.detectChanges();
    expect(symbolsIn('held')).toEqual(['HHH', 'FND']);
    const amounts = () => all('tbody[data-part="add:p1"] input.amount-field').map(field => dollars((field as HTMLInputElement).value));
    expect(amounts()).withContext('the additions follow the same heading').toEqual([...amounts()].sort((a, b) => a - b));
    one('button.plan-order').click();
    fixture.detectChanges();
    expect(symbolsIn('held')).toEqual(['FND', 'HHH']);
    expect(host().querySelector('button.plan-order')).toBeNull();
  });

  it('points out the rows a chip is about and fades the others, with how many each chip is about', () => {
    const chip = (key: string) => one(`button.fchip[data-filter="${key}"]`);
    expect(say(chip('over'))).toBe('Over your limit 1');
    expect(say(chip('decide'))).toBe(`To decide ${1 + symbolsIn('add').length}`);
    expect((chip('soon') as HTMLButtonElement).disabled).withContext('nothing to point out').toBeTrue();
    chip('over').click();
    fixture.detectChanges();
    expect(chip('over').getAttribute('aria-pressed')).toBe('true');
    expect(rowOf('held', 'HHH').classList).toContain('hit');
    expect(rowOf('held', 'FND').classList).toContain('off');
    expect(all('tbody[data-part="add:p1"] tr.srow.off').length).toBe(symbolsIn('add').length);
    chip('over').click();
    fixture.detectChanges();
    expect(all('tr.srow.off').length).toBe(0);
  });

  describe('the portfolio\'s AI', () => {
    it('has no column until it said something or is being asked', () => {
      expect(all('thead th.ai-head').length).toBe(0);
      say$({asking: {portfolio: 'p1', kind: 'stands', symbols: []}});
      expect(say(one('thead th.ai-head'))).toBe('AIPortfolio AI');
      const dots = rowOf('held', 'HHH').querySelector('td.ai-cell .ai-dots');
      expect(dots).withContext('three dots while the AI is asked').not.toBeNull();
      expect(dots!.getAttribute('aria-label')).toBe('asking');
      expect(say(one('.ai-status'))).toBe('AI The AI is reading what you hold: about a minute.');
      expect(one('.ai-status').getAttribute('aria-busy')).toBe('true');
    });

    it('says what it would do about the plan\'s step beside it, and that the step stays', () => {
      say$({readings: {p1: {[TODAY]: reading()}}});
      const cell = rowOf('held', 'HHH').querySelector('td.ai-cell')!;
      expect(say(cell)).toBe('wait until Dec 20 A passing fall');
      expect(cell.querySelector('.ai-said')!.classList).toContain('differs');
      expect(cell.querySelector('.ai-said')!.classList).withContext('a wait is an amber pill').toContain('wait');
      // The plan's own cell is as it was, and the stock is still over the limit.
      expect(say(rowOf('held', 'HHH').querySelector('td.plan-cell'))).toBe('SELL SOME $7,683 keep $7,317');
      expect(rowOf('held', 'HHH').querySelector('td.loss')!.classList).toContain('over');
      expect(say(rowOf('held', 'FND').querySelector('td.ai-cell'))).toBe('fine Does its part');
      // Its few words are cut where they are long: at the pointer they say all of it, as the pill does (the owner, 2026-12-02).
      const tipOf = (selector: string) => fixture.debugElement.query(By.css(selector)).injector.get(MatTooltip).message;
      const hhh = 'tbody[data-part="held"] tr[data-symbol="HHH"] td.ai-cell';
      expect(tipOf(`${hhh} .ai-short`)).withContext('the words beside the pill').toBe(tipOf(`${hhh} .ai-said`));
      expect(tipOf(`${hhh} .ai-short`)).toContain('A passing fall. I would wait for its results.');
      expect(say(one('button.fchip[data-filter="differs"]'))).toBe('AI differs from the plan 1');
      // Once it answered, the line over the table is gone: the head of the view says when it was asked.
      expect(all('.ai-status').length).toBe(0);
      // Its reason, without who says it once more, in the opened row.
      rowOf('held', 'HHH').querySelector<HTMLElement>('button.toggle')!.click();
      fixture.detectChanges();
      expect(say(one('tr.details-row .voice.ai dd'))).toBe('wait until Dec 20. A passing fall. I would wait for its results. ' +
        'The plan\'s step stays as it is: the stock is over your limit for as long as you wait.');
    });

    it('marks a reading of other holdings as old', () => {
      say$({readings: {p1: {[TODAY]: reading({holdings: ['FND']})}}});
      expect(rowOf('held', 'FND').querySelector('td.ai-cell')!.classList).toContain('old');
    });

    it('leaves the engine\'s amounts in use when it answers about the buy, and says its own beside them with "use it"', () => {
      const lines = box.move!.accounts[0].lines;
      const [more, less] = [lines[0], lines[1]];
      answerLookUp(move => ({state: 'done', answer: aiAnswer(move, [
        {portfolio: 'p1', symbol: more.symbol, amount: Math.round(more.amount) + 500, why: 'The calmest pick.'},
        {portfolio: 'p1', symbol: less.symbol, amount: Math.round(less.amount)},
      ].map(buy => ({why: 'As the engine has it.', ...buy})))}));
      const field = (symbol: string) => rowOf('add', symbol).querySelector<HTMLInputElement>('input.amount-field')!;
      expect(dollars(field(more.symbol).value)).withContext('the plan\'s amount stays').toBe(Math.round(more.amount));
      const cell = rowOf('add', more.symbol).querySelector('td.ai-cell')!;
      expect(say(cell)).toBe(`buy more: $${(Math.round(more.amount) + 500).toLocaleString('en-US')} use it`);
      expect(say(rowOf('add', less.symbol).querySelector('td.ai-cell'))).toBe('agrees');
      expect(say(one('.buy-lines li.other'))).toMatch(/^The AI's move: buy \$[\d,]+ in First · keep \$[\d,]+ as cash AI Use the AI's amounts$/);
      // "use it" types the AI's amount into that row alone; every figure follows.
      cell.querySelector<HTMLElement>('button.use-it')!.click();
      fixture.detectChanges();
      expect(dollars(field(more.symbol).value)).toBe(Math.round(more.amount) + 500);
      expect(dollars(field(less.symbol).value)).withContext('every other row keeps its amount').toBe(Math.round(less.amount));
      expect(say(rowOf('add', more.symbol).querySelector('td.ai-cell'))).toMatch(/^buy more: \$[\d,]+ in use$/);
      expect(say(one('.buy-lines li.own'))).toContain('The amounts are yours now');
      expect(lastShown!.buys.find(b => b.symbol === more.symbol)!.amount).toBe(Math.round(more.amount) + 500);
      // Back to the engine's split, then the AI's whole move.
      one('.buy-lines li.own button').click();
      fixture.detectChanges();
      one('.buy-lines li.other button.use').click();
      fixture.detectChanges();
      expect(symbolsIn('add')).withContext('the AI buys these two').toEqual(jasmine.arrayWithExactContents([more.symbol, less.symbol]));
      expect(say(one('.buy-lines li.other'))).toMatch(/^The engine's split: buy .* Estimate Back to the engine's split$/);
    });
  });

  // The page asking by itself: another window may have asked about this very buy since this one looked.
  describe('asked by the page itself', () => {
    const lookUps = () => http.match(req => req.method === 'GET' && req.url.startsWith(`${MOVE_AI_ROUTE}/p1`));
    const moveOf = (looked: { request: { urlWithParams: string } }) => new URL(looked.request.urlWithParams, 'http://localhost').searchParams.get('move')!;

    it('asks when the server keeps no answer for the buy and none is under way', () => {
      lookUps().forEach(it => it.flush({store: 'watchlist', state: 'none'}));
      const went: string[] = [];
      box.askUnlessAnswered(undefined, step => went.push(step));
      lookUps()[0].flush({store: 'watchlist', state: 'none'});
      const sent = http.expectOne(req => req.method === 'POST' && req.url === MOVE_AI_ROUTE);
      expect(JSON.stringify(sent.request.body)).withContext('never a portfolio\'s name').not.toContain('First');
      expect(went).withContext('not said to have gone out before the server took it').toEqual([]);
      sent.flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
      fixture.detectChanges();
      expect(went).toEqual(['asking']);
      expect(box.moveAsking).toBeTrue();
    });

    // A review, 2026-11-30: a question the AI was too busy for was counted as asked, and never asked again by itself.
    it('says so when the AI is busy with another question: the question did not go out', () => {
      lookUps().forEach(it => it.flush({store: 'watchlist', state: 'none'}));
      const went: string[] = [];
      box.askUnlessAnswered(undefined, step => went.push(step));
      lookUps()[0].flush({store: 'watchlist', state: 'none'});
      http.expectOne(req => req.method === 'POST' && req.url === MOVE_AI_ROUTE)
        .flush({store: 'watchlist', state: 'busy'}, {status: 409, statusText: 'Conflict'});
      expect(went).toEqual(['busy']);
      box.ngOnDestroy();
    });

    it('asks nothing about a buy that is not the one the page meant', () => {
      lookUps().forEach(it => it.flush({store: 'watchlist', state: 'none'}));
      const went: string[] = [];
      box.askUnlessAnswered('the buy of a minute ago', step => went.push(step));
      expect(went).toEqual(['gone']);
      expect(lookUps().length).withContext('the server is not looked at for it either').toBe(0);
      http.expectNone(req => req.method === 'POST');
    });

    it('takes the answer the server keeps, and asks nothing', () => {
      lookUps().forEach(it => it.flush({store: 'watchlist', state: 'none'}));
      const went: string[] = [];
      box.askUnlessAnswered(undefined, step => went.push(step));
      const looked = lookUps()[0];
      const line = box.move!.accounts[0].lines[0];
      looked.flush({store: 'watchlist', state: 'done', answer: aiAnswer(moveOf(looked), [{portfolio: 'p1', symbol: line.symbol, amount: Math.round(line.amount) + 400, why: 'The calmest pick.'}])});
      fixture.detectChanges();
      http.expectNone(req => req.method === 'POST');
      expect(went).toEqual(['answered']);
      expect(say(rowOf('add', line.symbol).querySelector('td.ai-cell'))).toMatch(/^buy more: \$[\d,]+ use it$/);
    });

    it('follows a question that is under way, and asks nothing', fakeAsync(() => {
      lookUps().forEach(it => it.flush({store: 'watchlist', state: 'none'}));
      const went: string[] = [];
      box.askUnlessAnswered(undefined, step => went.push(step));
      lookUps()[0].flush({store: 'watchlist', state: 'asking'});
      fixture.detectChanges();
      http.expectNone(req => req.method === 'POST');
      expect(went).toEqual(['answered']);
      expect(box.moveAsking).toBeTrue();
      box.ngOnDestroy();
    }));
  });

  it('takes an amount typed with a comma, and keeps what was there when what is typed is no amount', () => {
    const symbol = symbolsIn('add')[0]!;
    const field = () => rowOf('add', symbol).querySelector<HTMLInputElement>('input.amount-field')!;
    const type = (value: string) => {
      field().value = value;
      field().dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    type('1,250');
    expect(field().value).toBe('1,250');
    expect(lastShown!.buys.find(b => b.symbol === symbol)!.amount).toBe(1250);
    expect(say(rowOf('add', symbol).querySelector('td.plan-cell'))).toBe('BUY $ your amount');
    expect(rowOf('add', symbol).querySelector('input.amount-field')!.getAttribute('aria-label')).toBe(`Buy ${symbol}, dollars`);
    type('lots');
    expect(field().value).withContext('as it was, written as before').toBe('1,250');
    expect(say(one('tr.note-row'))).toBe(`${symbol}: type dollars above 0, or leave it out with ×. It stays at $1,250.`);
  });

  it('records a purchase from a row: "Bought…" opens its form under the row, and the page is handed the trade', () => {
    const said: { id: string, trades: { symbol: string }[] }[] = [];
    box.trades.subscribe(it => said.push(it));
    const symbol = symbolsIn('add')[0]!;
    const add = rowOf('add', symbol).querySelector<HTMLButtonElement>('button.add')!;
    expect(add.getAttribute('aria-label')).toBe(`Bought ${symbol}: record a purchase you made`);
    add.click();
    fixture.detectChanges();
    expect((rowOf('add', symbol).nextElementSibling as HTMLElement).querySelector('app-purchase-form')).not.toBeNull();
    box.bought('p1', {symbol, holding: {symbol, shares: 2, price: 50}, cashChange: -100, text: `Bought 2 shares of ${symbol} at 50.00.`});
    fixture.detectChanges();
    expect(said.map(it => [it.id, it.trades.map(t => t.symbol)])).toEqual([['p1', [symbol]]]);
    expect(all('tr.form-row').length).toBe(0);
  });

  it('leaves a stock out with ×, says so over the table, and lists it under "Not this week" with its way back', fakeAsync(() => {
    const symbol = symbolsIn('add')[0]!;
    rowOf('add', symbol).querySelector<HTMLElement>('button.leave')!.click();
    fixture.detectChanges();
    tick();
    expect(symbolsIn('add')).not.toContain(symbol);
    expect(say(one('.buy-lines .left-by-you'))).toBe(`You left out ${symbol}: the buy is shared out again without it. Put back`);
    const fold = one('tbody[data-part="later"] button.fold');
    expect(say(fold)).toMatch(/^▸ Not this week \(\d+\)$/);
    expect(symbolsIn('later')).withContext('closed until asked for').toEqual([]);
    fold.click();
    fixture.detectChanges();
    expect(symbolsIn('later')).toContain(symbol);
    expect(say(rowOf('later', symbol).querySelector('td.plan-cell'))).toBe('NOT THIS WEEK');
    one('.buy-lines .left-by-you button').click();
    fixture.detectChanges();
    tick();
    expect(symbolsIn('add')).toContain(symbol);
  }));

  it('gives a counted portfolio a part of its own, with its loss budget, and records its purchases into it', () => {
    show([first, second]);
    expect(all('table.rows > tbody').map(body => body.dataset['part']).filter(part => part !== 'later')).toEqual(['held', 'add:p1', 'add:p2']);
    expect(say(one('tbody[data-part="add:p2"] tr.sep .sep-title'))).toBe('New additions in Second');
    expect(say(one('tbody[data-part="add:p1"] tr.sep .sep-title'))).toBe('New additions in First');
    // The page is told what is bought in the other portfolio: the head of the box names it.
    expect(lastShown!.elsewhere).toEqual([{name: 'Second', count: symbolsIn('add:p2').length}]);
    expect(one('tbody[data-part="add:p1"] tr.sep').querySelector('label.budget')).withContext('the shown one\'s is a field of the bar').toBeNull();
    const settings: unknown[] = [];
    box.settings.subscribe(it => settings.push(it));
    const budget = one('tbody[data-part="add:p2"] tr.sep label.budget input') as HTMLInputElement;
    budget.value = '4';
    budget.dispatchEvent(new Event('change'));
    expect(settings).toEqual([{id: 'p2', planBudgetPercent: 4}]);
    one('tbody[data-part="add:p2"] button.add-these').click();
    fixture.detectChanges();
    expect(one('tbody[data-part="add:p2"] tr.form-row app-purchases-form')).not.toBeNull();
  });

  it('says so while prices arrive, while the portfolios are looked for, and for a portfolio with nothing in it', () => {
    show([first], {loading: true});
    expect(say(one('.empty.waiting'))).toBe('Working it out from today\'s prices.');
    expect(all('table.rows').length).toBe(0);
    const nothing: PortfolioView = {...own, rows: [], summary: summarize([], new Map(), undefined), portfolioValue: undefined, budget: undefined};
    show([{id: 'p1', name: 'First', recommendations: []}], {loading: false, ownView: nothing, checking: true});
    expect(say(one('.empty'))).toBe('Looking for your portfolios on this computer.');
    show([{id: 'p1', name: 'First', recommendations: []}], {checking: false});
    expect(say(one('.empty'))).toMatch(/^Nothing in this portfolio yet\./);
  });

  it('lists the stocks marked DIP BUY before the portfolio has cash, each with "Bought…"', () => {
    const nothing: PortfolioView = {...own, rows: [], summary: summarize([], new Map(), undefined), portfolioValue: undefined, budget: undefined};
    show([{id: 'p1', name: 'First', recommendations}], {ownView: nothing});
    expect(say(one('.needs-cash'))).toBe('Enter your cash to see what to buy.');
    expect(say(one('tbody[data-part="later"] button.fold'))).toBe('▾ Marked DIP BUY (4)');
    expect(symbolsIn('later')).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    expect(rowOf('later', 'AAA').querySelector('button.add')).not.toBeNull();
  });

  // What an independent review found on 2026-11-30, each with the test that would have caught it.
  describe('after the review of 2026-11-30', () => {
    const nothing: PortfolioView = {...own, rows: [], summary: summarize([], new Map(), undefined), portfolioValue: undefined, budget: undefined};

    it('says what to enter to a portfolio without cash, and why nothing is bought to one that has cash', () => {
      show([{id: 'p1', name: 'First', recommendations: []}], {ownView: nothing});
      expect(say(one('.empty'))).toBe('Nothing in this portfolio yet. Enter its cash in the bar at the top: then a stock marked DIP BUY on the ' +
        'Watchlist shows here, with "Bought…" to record a purchase.');
      show([{id: 'p1', name: 'First', cash: 5000, recommendations: [], sizing: {portfolioValue: 5000, limitPercent: 5, holdings: []}}], {ownView: nothing});
      expect(box.view?.nothing).withContext('the buy says why it buys nothing').toBeTruthy();
      expect(say(one('.empty'))).toBe(`Nothing in this portfolio yet. ${box.view!.nothing} Once there is something to buy, a stock marked DIP BUY on the ` +
        'Watchlist shows here, with "Bought…" to record a purchase.');
      expect(say(one('.empty'))).not.toContain('Enter its cash');
    });

    it('takes an amount at Enter and keeps the keyboard in the field; Enter with nothing typed over changes nothing', () => {
      const symbol = symbolsIn('add')[0]!;
      const field = () => rowOf('add', symbol).querySelector<HTMLInputElement>('input.amount-field')!;
      const enter = () => {
        field().dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
        fixture.detectChanges();
      };
      field().focus();
      enter();
      expect(box.own).withContext('nothing was typed over: the amounts are not the owner\'s').toBeUndefined();
      expect(all('.buy-lines li.own').length).toBe(0);
      field().value = '1,300';
      enter();
      expect(lastShown!.buys.find(b => b.symbol === symbol)!.amount).toBe(1300);
      expect(field().value).toBe('1,300');
      expect(document.activeElement).withContext('the keyboard stays where the amount was typed').toBe(field());
    });

    it('asks the AI by itself about no buy that was changed by hand: the button asks about it', fakeAsync(() => {
      expect(lastShown!.askKey).toBeTruthy();
      const symbol = symbolsIn('add')[0]!;
      box.leave(symbol);
      tick();
      expect(lastShown!.askKey).withContext('a stock left out with ×').toBeUndefined();
      expect(lastShown!.ask.can).withContext('the button can still ask').toBeTrue();
      box.putBack(symbol);
      tick();
      expect(lastShown!.askKey).toBeTruthy();
    }));

    it('sends the keyboard to "I bought these" when the form for a part is closed without recording', fakeAsync(() => {
      one('tbody[data-part="add:p1"] button.add-these').click();
      fixture.detectChanges();
      expect(one('tbody[data-part="add:p1"] tr.form-row app-purchases-form')).not.toBeNull();
      box.cancelRecording();
      fixture.detectChanges();
      tick();
      expect(document.activeElement).toBe(one('tbody[data-part="add:p1"] button.add-these'));
    }));

    it('sends the keyboard to the name of the positions once the purchases of a part are recorded', fakeAsync(() => {
      const said: { id: string }[] = [];
      box.trades.subscribe(it => said.push(it));
      one('tbody[data-part="add:p1"] button.add-these').click();
      fixture.detectChanges();
      box.recorded([]);
      fixture.detectChanges();
      tick();
      expect(said.map(it => it.id)).toEqual(['p1']);
      expect((document.activeElement as HTMLElement).classList).toContain('sep-title');
    }));

    it('opens the folded part when a row pointed out is in it', fakeAsync(() => {
      const symbol = symbolsIn('add')[0]!;
      box.leave(symbol);
      tick();
      fixture.detectChanges();
      expect(box.leftOpen).toBeFalse();
      box.pointOut('over');
      expect(box.leftOpen).withContext('none of the rows pointed out is in it').toBeFalse();
      box.pointOut(undefined);
      box.table!.sections.find(section => section.part === 'later')!.rows[0].is.soon = true;
      box.pointOut('soon');
      expect(box.leftOpen).toBeTrue();
    }));

    it('says a row is pointed out in words too, and explains a row\'s cells to the keyboard at its button', () => {
      one('button.fchip[data-filter="over"]').click();
      fixture.detectChanges();
      expect(say(rowOf('held', 'HHH').querySelector('th.stock'))).toBe('▸HHH (pointed out)');
      expect(say(rowOf('held', 'FND').querySelector('th.stock'))).toBe('▸FND');
      const row = box.table!.sections[0].rows.find(it => it.symbol === 'HHH')!;
      const tip = box.keyTip(row);
      expect(tip.split('\n')[0]).toBe('Hotel Chips Inc');
      expect(tip).toContain('Bad case −$6,150: ');
      expect(tip).toContain('The plan: SELL SOME: This stock could lose more than your $3,000 limit.');
      // Under the pointer the button says the company's name alone.
      expect(box.keyOn).toBeUndefined();
    });

    it('announces no part of the lines over the table twice: each line that changes says so itself', () => {
      expect(one('ul.buy-lines').getAttribute('aria-live')).toBeNull();
    });
  });

  // The owner's practice account at Alpaca as the portfolio shown (2026-11-30): Alpaca keeps its record, so nothing is
  // recorded by hand; the rows that ask for a buy or a sale can be ordered there instead.
  describe('the portfolio a broker keeps', () => {
    const act = (part: string, symbol: string) => say(rowOf(part, symbol).querySelector('td.act'));
    const kept = (waiting: unknown[] = []) => show([first], {broker: {account: 'p1', waiting}} as Partial<PortfolioTableComponent>);

    it('a kept row shows Order… and no Bought… or Sold…', () => {
      expect(act('held', 'HHH')).withContext('recorded by hand').toContain('Sold…');
      kept();
      expect(act('held', 'HHH')).toBe('Order…');
      expect(act('held', 'FND')).withContext('the plan asks nothing of it').toBe('');
      const added = symbolsIn('add')[0]!;
      expect(act('add', added)).toContain('Order…');
      expect(all('td.act').map(say).join(' ')).not.toMatch(/Bought…|Sold…/);
      expect(say(one('tbody[data-part="add:p1"] tr.sep'))).withContext('nothing is recorded by hand').not.toContain('I bought these');
    });

    it('no Order… without a price', () => {
      spyOn(box, 'priceOf').and.returnValue(0);
      kept();
      expect(all('td.act button.order')).toEqual([]);
    });

    it('Order… opens the order under its row, with the row\'s amount, price and shares held; placed, it closes and the page is told', () => {
      let ordered = 0;
      box.ordered.subscribe(() => ordered++);
      kept();
      rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.order')!.click();
      fixture.detectChanges();
      const panel = one('tr.form-row app-broker-order');
      expect(say(panel.querySelector('.what'))).toBe('Sell HHH at Alpaca (practice)');
      expect(say(panel.querySelector('.shares-line'))).toMatch(/^\$7,683 the plan frees ÷ \$100\.00 = 76 whole shares/);
      expect(rowOf('held', 'HHH').querySelector('button.order')!.getAttribute('aria-expanded')).toBe('true');
      const preview = http.expectOne('/broker/preview');
      expect(preview.request.body).toEqual({symbol: 'HHH', side: 'sell', qty: 76, limitPrice: 100});
      preview.flush({allowed: true, dollars: 7600, token: 't1'});
      fixture.detectChanges();
      panel.querySelector<HTMLButtonElement>('button.confirm')!.click();
      const order = http.expectOne('/broker/orders');
      expect(order.request.body).toEqual({token: 't1', confirm: true});
      expect(ordered).withContext('not before Alpaca answered').toBe(0);
      order.flush({placed: true}, {status: 201, statusText: 'Created'});
      fixture.detectChanges();
      expect(ordered).toBe(1);
      expect(host().querySelector('app-broker-order')).withContext('the panel closes').toBeNull();
    });

    it('while an order is being sent its panel stays, and an outcome that is not known has the page look again', () => {
      let ordered = 0;
      box.ordered.subscribe(() => ordered++);
      kept();
      const button = () => rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.order')!;
      button().click();
      fixture.detectChanges();
      http.expectOne('/broker/preview').flush({allowed: true, dollars: 7600, token: 't1'});
      fixture.detectChanges();
      one('app-broker-order button.confirm').click();
      fixture.detectChanges();
      button().click();                                                  // a second click on "Order…" while it is on its way
      fixture.detectChanges();
      expect(host().querySelector('app-broker-order')).withContext('the panel is the one place the answer arrives').not.toBeNull();
      http.expectOne('/broker/orders').flush('down', {status: 500, statusText: 'Server Error'});
      fixture.detectChanges();
      expect(ordered).withContext('the page copies the account: the order may be there').toBe(1);
      expect(say(one('app-broker-order .said'))).toContain('does not know whether Alpaca took the order');
      expect(host().querySelector('app-broker-order button.confirm')).toBeNull();
    });

    // They were one line over the table; the owner, with orders in it (2026-11-30): "I am not seeing my alpaca
    // orders". Each is a row of the table now, in a part of its own.
    it('a waiting order of a stock without a row has a row under "Waiting at Alpaca", with its Cancel order', () => {
      let ordered = 0;
      box.ordered.subscribe(() => ordered++);
      kept();
      expect(host().querySelector('tbody[data-part^="ordered"]')).toBeNull();
      kept([{id: 'o9', symbol: 'ZZZ', side: 'buy', qty: 2, limitPrice: 300, filledQty: 0}]);
      expect(say(one('tbody[data-part^="ordered"] tr.sep'))).toBe('Waiting at Alpaca 1 order · $600 set aside for it');
      expect(symbolsIn('ordered')).toEqual(['ZZZ']);
      const row = rowOf('ordered', 'ZZZ');
      expect(say(row.querySelector('td.value'))).toBe('$600');
      expect(say(row.querySelector('td.plan-cell'))).toBe('ORDERED buy 2 at $300.00');
      expect(act('ordered', 'ZZZ')).withContext('the order is said in the row: the button alone').toBe('Cancel order');
      // An order just placed: "Order…" is off on its row until a fresh copy of the account comes.
      const held = rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.order')!;
      expect(held.disabled).toBeFalse();
      box.orderDone({key: 'held:p1:HHH'} as never);
      fixture.detectChanges();
      expect(ordered).withContext('the page is asked to copy the account').toBe(1);
      ordered = 0;
      expect(rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.order')!.disabled).toBeTrue();
      kept([{id: 'o9', symbol: 'ZZZ', side: 'buy', qty: 2, limitPrice: 300, filledQty: 0}]);
      expect(rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.order')!.disabled).withContext('a fresh copy came').toBeFalse();
      expect(row.querySelector('button.order, button.add, button.leave, input')).withContext('nothing to order, record or type on it').toBeNull();
      (box as any).aiStep = 'asking';
      expect(box.moveAsking).withContext('the buy is being asked').toBeTrue();
      expect(box.aiAsking({part: 'ordered'} as any)).withContext('no dots on a waiting order: the AI is asked nothing of it').toBeFalse();
      (box as any).aiStep = undefined;
      row.querySelector<HTMLButtonElement>('button.cancel-order')!.click();
      const asked = http.expectOne('/broker/orders/cancel');
      expect(asked.request.body).toEqual({id: 'o9'});
      asked.flush({canceled: true});
      expect(ordered).toBe(1);
    });

    it('a waiting row shows the order and Cancel order, which cancels and emits ordered', () => {
      let ordered = 0;
      box.ordered.subscribe(() => ordered++);
      kept([{id: 'o1', symbol: 'HHH', side: 'sell', qty: 2, limitPrice: 300, filledQty: 0}]);
      expect(act('held', 'HHH')).toBe('waiting: sell 2 at $300.00 Cancel order');
      // A cancel that does not go through says so beside the order, and the page looks again.
      let looked = 0;
      const watching = box.ordered.subscribe(() => looked++);
      rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.cancel-order')!.click();
      http.expectOne('/broker/orders/cancel').flush({canceled: false, reason: 'The order is already filled.'}, {status: 409, statusText: 'Conflict'});
      fixture.detectChanges();
      expect(say(rowOf('held', 'HHH').querySelector('.cancel-said'))).toBe('Not cancelled: The order is already filled. It may have filled: the page is looking again.');
      expect(looked).toBe(1);
      watching.unsubscribe();
      ordered = 0;
      // Of an order partly filled, what is left of it and how much has filled.
      expect(box.waitingText({id: 'o2', symbol: 'HHH', side: 'buy', qty: 10, limitPrice: 50, filledQty: 4})).toBe('waiting: buy 6 at $50.00 · 4 of 10 filled');
      expect(rowOf('held', 'HHH').querySelector('button.order')).toBeNull();
      rowOf('held', 'HHH').querySelector<HTMLButtonElement>('button.cancel-order')!.click();
      const asked = http.expectOne('/broker/orders/cancel');
      expect(asked.request.body).toEqual({id: 'o1'});
      expect(ordered).withContext('not before Alpaca answered').toBe(0);
      asked.flush({canceled: true});
      expect(ordered).toBe(1);
    });
  });
});
