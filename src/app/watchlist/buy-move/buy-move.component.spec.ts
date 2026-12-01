import {ComponentFixture, fakeAsync, TestBed, tick} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {MOVE_AI_ROUTE} from "./move-ai.service";
import {Stock} from "../../api/microsoft-money.service";
import {Recommendation} from "../recommendations";
import {BuyMoveComponent, MoveSettings, MoveShown} from "./buy-move.component";
import {NOT_ASKABLE} from "../one-ask";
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
    id: 'p2', name: 'Second', cash: 4_000, recommendations,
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
    box.shown.subscribe(it => lastShown = it);
    show([first, second]);
  });
  /** What the box last told the page of the portfolio shown: the head of the view says the AI's line from it. */
  let lastShown: MoveShown | undefined;

  it('answers first: "This week\'s buy", how much in which portfolios, and the cash kept', () => {
    expect(all('h2')[0].textContent).toBe('This week\'s buy');
    const answer = all('.headline li.answer .line')[0].textContent!;
    expect(answer).toMatch(/^Buy \$[\d,]+ in First and Second · keep \$[\d,]+ as cash$/);
    expect(all('.headline li[data-key="risk"] .line')[0].textContent).toMatch(/^Bad case −\$[\d,]+ in all, each portfolio within its loss budget$/);
  });

  // The head of the view draws the shown portfolio after the buy: the box says what it buys there.
  it('tells the page what it buys in the portfolio shown, each with its tested bad case, and that portfolio\'s loss budget', () => {
    const said: MoveShown[] = [];
    box.shown.subscribe(it => said.push(it));
    show([first, second]);
    const last = said[said.length - 1];
    const rows = Array.from(all('section.account')[0].querySelectorAll('tbody tr:not(.angles-row) th .symbol')).map(it => it.textContent?.trim());
    expect(last.buys.map(b => b.symbol)).toEqual(rows as string[]);
    expect(last.buys.every(b => b.amount > 0 && (b.badPercent === 23 || b.badPercent === 41))).toBeTrue();
    expect(last.budget).toBeGreaterThan(0);
    box.loading = true;
    box.ngOnChanges();
    expect(said[said.length - 1]).toEqual({buys: [], ask: NOT_ASKABLE});
  });

  it('gives each portfolio its stocks with dollars and shares, cash kept, and bad case against its loss budget', () => {
    expect(all('.account-name').map(it => it.textContent)).toEqual(['First', 'Second']);
    const parts = all('section.account');
    parts.forEach((part, index) => {
      const labels = Array.from(part.querySelectorAll('.fact dt')).map(it => it.textContent?.trim());
      // The shown portfolio's loss budget is a field of the bar, with its other settings; a counted one's is in its part.
      expect(labels).toEqual(['Cash to use', 'Buy', 'Cash kept', 'Bad case', ...(index === 0 ? [] : ['Loss budget'])]);
      expect(part.querySelector('.fact .of')?.textContent).toMatch(/^of \$[\d,]+$/);
    });
    const symbols = all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent?.trim());
    expect(new Set(symbols).size).withContext('a stock in one portfolio only').toBe(symbols.length);
    all('td.shares span').forEach(s => expect(s.textContent).toMatch(/^\d+(\.\d\d)?$/));
    all('td.why').forEach(why => expect(why.textContent!.trim().length).toBeGreaterThan(5));
  });

  // The owner, 2026-11-29: "worst and best case should be sufficient". No table of the box, open or folded, has a
  // "Typical" column, and every angle shows none.
  it('shows the bad and good case and no "Typical" anywhere in the box', () => {
    all('button.angles-toggle')[0].click();
    all('details').forEach(d => d.setAttribute('open', ''));
    fixture.detectChanges();
    const heads = all('th').map(th => th.textContent?.trim() ?? '');
    expect(heads).toContain('Bad case');
    expect(heads).toContain('Good case');
    expect(text()).not.toMatch(/typical/i);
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

  // A review, 2026-11-29: "-300" or "abc" took the row away without a word, and only "Back to the engine's split"
  // (losing every amount typed) brought it back. The amount stays as it was, and the part says why.
  it('keeps the amount and says why when what is typed is not 0 or more dollars', () => {
    const before = all('section.account[data-account="p2"] tbody tr:not(.angles-row) th').map(it => it.textContent!.trim());
    const input = all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement;
    const was = input.value;
    input.value = '-300';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(all('section.account[data-account="p2"] tbody tr:not(.angles-row) th').map(it => it.textContent!.trim())).toEqual(before);
    expect((all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement).value).toBe(was);
    expect(all('section.account[data-account="p2"] p.budget-note')[0].textContent)
      .toBe(`${before[0]}: type dollars above 0, or leave it out with ×. It stays at $${Number(was).toLocaleString('en-US')}.`);
    expect(text()).not.toContain('Figures of your amounts.');
    // Under 50 cents rounds to nothing: it is no amount either, and the row stays.
    const again = all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement;
    again.value = '0.4';
    again.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(all('section.account[data-account="p2"] tbody tr:not(.angles-row) th').map(it => it.textContent!.trim())).toEqual(before);
    expect((all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement).value).toBe(was);
  });

  // A blind review, 2026-11-29: emptying the field (to type again) or typing 0 took the row away, with no "Put back".
  ['', '0'].forEach(typed => it(`keeps the amount and says why when the field is ${typed ? 'set to 0' : 'emptied'}`, () => {
    const before = all('section.account[data-account="p2"] tbody tr:not(.angles-row) th').map(it => it.textContent!.trim());
    const input = all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement;
    const was = input.value;
    input.value = typed;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(all('section.account[data-account="p2"] tbody tr:not(.angles-row) th').map(it => it.textContent!.trim())).toEqual(before);
    expect((all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement).value).toBe(was);
    expect(all('section.account[data-account="p2"] p.budget-note')[0].textContent).toContain('or leave it out with ×');
  }));

  it('says that the purchases form is filled in from this week\'s buy', () => {
    all('section.account[data-account="p2"] button.add-these')[0].click();
    fixture.detectChanges();
    expect(all('app-purchases-form')[0].textContent).toContain('Filled in from "This week\'s buy", at today\'s prices.');
    expect(all('app-purchases-form')[0].textContent).not.toContain('ticked');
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

  // No "Whole shares only" (the owner, 2026-11-29: "not needed there"): a pick under one share says it takes a broker
  // that sells parts of a share.
  it('hands on a counted portfolio\'s loss budget, leaves the shown one\'s to the bar, and has no "Whole shares only"', () => {
    const said: MoveSettings[] = [];
    box.settings.subscribe(s => said.push(s));
    expect(all('section.account[data-account="p1"] .budget input').length).toBe(0);
    const budget = all('section.account[data-account="p2"] .budget input')[0] as HTMLInputElement;
    budget.value = '8';
    budget.dispatchEvent(new Event('change'));
    expect(said).toEqual([{id: 'p2', planBudgetPercent: 8}]);
    expect(all('input[type="checkbox"]').map(i => i.parentElement?.textContent?.trim())).not.toContain('Whole shares only');
    expect(text()).not.toMatch(/whole shares/i);
  });

  // Two blind reviews, 2026-11-29: "×" shared the buy out again without a word, its "Put back" stood at the foot of the
  // box, and the keyboard went on to the next ×, so a second Enter took a second stock. The note stands above the
  // parts, says what happened, and takes the keyboard.
  it('says above the parts what leaving a stock out did, and puts the keyboard on its "Put back"', fakeAsync(() => {
    const symbol = all('table.lines tbody tr:not(.angles-row) th')[0].textContent!.trim();
    box.leave(symbol);
    fixture.detectChanges();
    tick();
    const note = all('.left-by-you')[0];
    expect(note.textContent).toContain(`You left out ${symbol}: the buy is shared out again without it.`);
    expect(note.compareDocumentPosition(all('section.account')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(note.querySelector('button'));
  }));

  // A blind review, 2026-11-29: after Cancel (or Escape) the keyboard fell to the page.
  it('puts the keyboard back on "Add these" when the form is closed without recording', fakeAsync(() => {
    const add = all('section.account[data-account="p2"] button.add-these')[0];
    add.click();
    fixture.detectChanges();
    const cancel = Array.from(host().querySelectorAll<HTMLButtonElement>('app-purchases-form button')).find(b => b.textContent!.trim() === 'Cancel')!;
    cancel.click();
    fixture.detectChanges();
    tick();
    expect(all('app-purchases-form').length).toBe(0);
    expect(document.activeElement).toBe(all('section.account[data-account="p2"] button.add-these')[0]);
  }));

  // A blind review, 2026-11-29: amounts typed went back to the engine's split, without a word, on "×", "Put back" or a
  // loss budget changed; and they followed the box to another portfolio as "(your amounts)".
  describe('amounts typed', () => {
    const typeIn = (account: string, value: string) => {
      const input = all(`section.account[data-account="${account}"] td.amount input`)[0] as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    const firstAmount = (account: string) => (all(`section.account[data-account="${account}"] td.amount input`)[0] as HTMLInputElement).value;
    const symbols = (account: string) => all(`section.account[data-account="${account}"] tbody tr:not(.angles-row) th`).map(it => it.textContent!.trim());

    it('stay when another stock is left out and put back', () => {
      typeIn('p2', '777');
      const other = symbols('p1')[0];
      box.leave(other);
      fixture.detectChanges();
      expect(firstAmount('p2')).toBe('777');
      expect(all('.headline li.answer .line')[0].textContent).toContain('(your amounts)');
      box.putBack(other);
      fixture.detectChanges();
      expect(firstAmount('p2')).toBe('777');
      expect(symbols('p1')).toContain(other);
    });

    it('stay when the page hands the box the same portfolio again (a loss budget changed), and go with another', () => {
      typeIn('p2', '777');
      show([{...first}, {...second}]);
      expect(firstAmount('p2')).toBe('777');
      show([second, first]);
      expect(all('.headline li.answer .line')[0].textContent).not.toContain('(your amounts)');
    });
  });

  // Two blind reviews, 2026-11-29: the box followed a portfolio tab far below it and never said so. The tabs and "Also
  // count" are in the bar at the top of the view now, right above: the box has no control of its own for them.
  it('leaves which portfolios it counts to the bar', () => {
    expect(all('fieldset.count-with').length).toBe(0);
    expect(text()).not.toContain('Also count');
  });

  // Two blind reviews, 2026-11-29: 85 Tab stops in the box, 6 a row, and the folds at its right came after every row.
  it('lets the keyboard skip the rows, and stops on a share count only where it says something', () => {
    const skip = all('a.skip-over.skip-rows')[0];
    expect(skip.textContent!.trim()).toBe('Skip the buy\'s rows');
    skip.click();
    expect(document.activeElement).toBe(all('.side summary')[0]);
    all('td.shares span').forEach(s => expect(s.hasAttribute('tabindex')).withContext(s.textContent!).toBe(s.closest('td')!.classList.contains('part')));
  });

  // Two blind reviews, 2026-11-29: "Add these to" filled in amounts over the cash, and the form said nothing of it.
  it('says in the purchases form when the amounts break a rule', () => {
    const input = all('section.account[data-account="p2"] td.amount input')[0] as HTMLInputElement;
    input.value = '99000';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    all('section.account[data-account="p2"] button.add-these')[0].click();
    fixture.detectChanges();
    expect(all('section.account[data-account="p2"] app-purchases-form')[0].textContent).toContain('These amounts break a rule: Second: $');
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

  // An audit, 2026-12-01: amounts typed, then one of the stocks ordered or recorded. It stayed in the table with its
  // amount beside the purchase that had taken its cash, flagged as "not among the stocks marked DIP BUY".
  it('drops from the typed amounts a stock that was bought since they were typed', () => {
    const rows = () => all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent!.trim());
    const symbols = rows();
    expect(symbols.length).toBeGreaterThan(1);
    const input = all('td.amount input')[0] as HTMLInputElement;
    input.value = '250';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(rows()).withContext('typed: every row is the owner\'s now').toEqual(symbols);
    show([{...first, boughtThisWeek: [{symbol: symbols[0], dollars: 250}]}, second]);
    expect(rows()).not.toContain(symbols[0]);
    expect(rows().length).withContext('the other typed rows stay').toBe(symbols.filter(symbol => symbol !== symbols[0]).length);
    expect(text()).not.toContain('is not among the stocks marked DIP BUY');
  });

  // A review, 2026-11-29: after "Record these purchases" the box proposed the same buy again, the notice stood in
  // another box, and the keyboard fell to the page. The part says what was bought, and the keyboard lands there.
  it('says in a portfolio\'s part what it bought this week, proposes none of it again, and puts the keyboard there', fakeAsync(() => {
    all('section.account[data-account="p2"] button.add-these')[0].click();
    fixture.detectChanges();
    const symbols = all('section.account[data-account="p2"] table.lines tbody tr:not(.angles-row) th').map(it => it.textContent!.trim());
    expect(symbols.length).toBeGreaterThan(0);
    box.recorded([]);
    show([first, {...second, cash: 1_000, boughtThisWeek: symbols.map(symbol => ({symbol, dollars: 300}))}]);
    tick();
    const bought = all('section.account[data-account="p2"] p.bought')[0];
    expect(bought.textContent).toMatch(/^Bought this week: /);
    symbols.forEach(symbol => expect(bought.textContent).toContain(`${symbol} $300`));
    expect(document.activeElement).toBe(bought);
    const now = all('table.lines tbody tr:not(.angles-row) th').map(it => it.textContent!.trim());
    symbols.forEach(symbol => expect(now).withContext(symbol).not.toContain(symbol));
  }));

  it('says "Buy nothing this week" with its reason when no portfolio has cash', () => {
    show([{...first, cash: 0}, {...second, cash: 0}]);
    expect(all('.headline li.answer .line')[0].textContent).toBe('Buy nothing this week');
    expect(all('.headline li.nothing')[0].textContent).toContain('No cash to use');
    expect(all('table.lines:not(.left-lines)').length).withContext('no picks; the candidates stay in sight under "Left out"').toBe(0);
  });

  // "Could add" is folded into the box (the owner, 2026-11-29: "Fold it in"): the stocks the buy leaves out are rows
  // under the portfolios' parts, each with why, "Put back" and "Add"; there is one set of columns and no choice of them
  // ("the key and all columns don't make sense in the portfolio - consolidate the info and remove the buttons").
  describe('the stocks left out, and "Add" in a row', () => {
    const fold = () => all('.left-title button.fold')[0];
    const leftRows = () => all('table.left-lines tbody tr[data-symbol]');
    const symbolOf = (row: HTMLElement) => row.querySelector('th .symbol')!.textContent!.trim();
    const firstPick = () => all('table.lines:not(.left-lines) tbody tr[data-symbol]')[0];

    it('lists them as one table after the portfolios\' parts, closed until asked for', () => {
      const symbol = symbolOf(firstPick());
      box.leave(symbol);
      fixture.detectChanges();
      expect(fold().textContent!.replace(/\s+/g, ' ').trim()).toBe('▸ Left out (1)');
      expect(fold().getAttribute('aria-expanded')).toBe('false');
      expect(leftRows().length).toBe(0);
      const parts = all('section.account');
      expect(parts[parts.length - 1].compareDocumentPosition(all('section.left-out')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fold().click();
      fixture.detectChanges();
      expect(leftRows().map(symbolOf)).toEqual([symbol]);
      expect(all('table.left-lines thead th').map(th => th.textContent!.trim()).slice(0, 4)).toEqual(['Stock', 'Why', 'Against', 'Group']);
      expect(leftRows()[0].querySelector('td.why')!.textContent!.trim().length).toBeGreaterThan(5);
    });

    it('has no choice of columns', () => {
      expect(all('mat-button-toggle').length).toBe(0);
      expect(text()).not.toContain('All columns');
    });

    it('puts a stock back from its row', () => {
      const symbol = symbolOf(firstPick());
      box.leave(symbol);
      fixture.detectChanges();
      fold().click();
      fixture.detectChanges();
      (leftRows()[0].querySelector('button.put-back') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(all('section.left-out').length).toBe(0);
      expect(all('table.lines:not(.left-lines) tbody tr[data-symbol]').map(symbolOf)).toContain(symbol);
    });

    it('opens when the buy buys nothing', () => {
      show([{...first, cash: 0}, {...second, cash: 0}]);
      expect(fold().getAttribute('aria-expanded')).toBe('true');
      expect(leftRows().length).toBe(4);
    });

    it('opens the purchase form under a pick\'s row with "Add", filled in with its amount, and records into that row\'s portfolio', () => {
      const said: { id: string, trades: { symbol: string }[] }[] = [];
      box.trades.subscribe(it => said.push(it));
      const row = all('section.account[data-account="p2"] table.lines tbody tr[data-symbol]')[0];
      const symbol = symbolOf(row);
      const add = row.querySelector('button.add') as HTMLButtonElement;
      expect(add.getAttribute('aria-label')).toBe(`Add ${symbol}: record a purchase you made`);
      add.click();
      fixture.detectChanges();
      const formRow = row.nextElementSibling as HTMLElement;
      expect(formRow.classList).toContain('form-row');
      const form = formRow.querySelector('app-purchase-form')!;
      expect(form).not.toBeNull();
      expect(add.getAttribute('aria-expanded')).toBe('true');
      box.bought('p2', {symbol, holding: {symbol, shares: 2, price: 50}, cashChange: -100, text: `Bought 2 shares of ${symbol} at 50.00.`});
      fixture.detectChanges();
      expect(said.map(it => [it.id, it.trades.map(t => t.symbol)])).toEqual([['p2', [symbol]]]);
      expect(all('tr.form-row').length).toBe(0);
    });

    it('records a left-out stock\'s purchase into the portfolio shown', () => {
      const said: { id: string }[] = [];
      box.trades.subscribe(it => said.push(it));
      const symbol = symbolOf(firstPick());
      box.leave(symbol);
      fixture.detectChanges();
      fold().click();
      fixture.detectChanges();
      (leftRows()[0].querySelector('button.add') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(leftRows()[0].nextElementSibling!.querySelector('app-purchase-form')).not.toBeNull();
      box.bought(box.shownId, {symbol, holding: {symbol, shares: 1, price: 50}, cashChange: -50, text: 'Bought.'});
      expect(said.map(it => it.id)).toEqual(['p1']);
    });

    it('opens every angle on a stock left out, its tested cases in percent, never as "$0"', () => {
      const symbol = symbolOf(firstPick());
      box.leave(symbol);
      fixture.detectChanges();
      fold().click();
      fixture.detectChanges();
      (leftRows()[0].querySelector('button.angles-toggle') as HTMLButtonElement).click();
      fixture.detectChanges();
      const angles = leftRows()[0].nextElementSibling as HTMLElement;
      expect(angles.classList).toContain('angles-row');
      expect(angles.textContent).toContain('DIP BUY');
      expect(angles.textContent).not.toContain('$0');
    });

    it('lists the candidates with "Add" before the portfolio has any cash, and says what is missing', () => {
      show([{id: 'p1', name: 'First', recommendations: recommendations.slice(0, 2)}]);
      expect(text()).toContain('Enter your cash to see what to buy.');
      expect(fold().textContent!.replace(/\s+/g, ' ').trim()).toBe('▾ Marked DIP BUY (2)');
      expect(leftRows().map(symbolOf)).toEqual(['AAA', 'BBB']);
      expect(leftRows().every(row => !!row.querySelector('button.add'))).toBeTrue();
      expect(leftRows()[0].querySelector('button.put-back')).toBeNull();
    });

    it('names the stocks that could not be checked today: they are in no table', () => {
      box.unchecked = ['YYY', 'ZZZ'];
      fixture.detectChanges();
      expect(all('p.unchecked')[0].textContent).toBe('Not checked today: YYY and ZZZ, marked DIP BUY when last checked. ' +
        'Their figures did not load, so they are in no table here. Reload them with the button at the top.');
    });

    // The investor checks that passed their own tests (tested-checks.ts) stood in a column of "Could add". Here they are
    // tags after a row's reason, in the tested mark's colours, and angles of their own under "Every angle".
    it('says the tested investor checks a stock passes after its reason, and among its angles; nothing for a stock that passes none', () => {
      const symbol = symbolOf(firstPick());
      expect(all('.check-tag').length).withContext('these made-up stocks pass neither check').toBe(0);
      const passes = {checks: [{id: 'quality' as const, tag: 'Quality: fewer deep falls in tests', text: 'In the test, such dips fell hard less often.'}], tip: ''};
      spyOn(box, 'checksOf').and.callFake((asked: string) => asked === symbol ? passes : undefined);
      box.ngOnChanges();
      fixture.detectChanges();
      const row = all(`table.lines tbody tr[data-symbol="${symbol}"]`)[0];
      expect(Array.from(row.querySelectorAll('td.why .check-tag')).map(it => it.textContent)).toEqual(['Quality: fewer deep falls in tests']);
      expect(all('.check-tag').length).toBe(1);
      (row.querySelector('button.angles-toggle') as HTMLButtonElement).click();
      fixture.detectChanges();
      const tested = (row.nextElementSibling as HTMLElement).querySelector('.angle-group[data-tag="Tested"]')!;
      expect(tested.textContent).toContain('Tested check');
      expect(tested.textContent).toContain('Quality: fewer deep falls in tests');
    });

    it('marks a stock that got its mark today', () => {
      const symbol = symbolOf(firstPick());
      box.fresh = new Set([symbol]);
      box.leave(symbol);
      fixture.detectChanges();
      fold().click();
      fixture.detectChanges();
      expect(leftRows()[0].querySelector('.new-mark')!.textContent).toBe('new');
    });
  });

  describe('the AI\'s move', () => {
    let http: HttpTestingController;
    beforeEach(() => http = TestBed.inject(HttpTestingController));

    /** The box's look-up of the AI's move for the move shown, answered with the server's word made for its fingerprint. */
    const answerLookUp = (stateOf: (move: string) => Record<string, unknown>): void => {
      const looked = http.match(req => req.method === 'GET' && req.url.startsWith(`${MOVE_AI_ROUTE}/p1`));
      expect(looked.length).toBe(1, 'one look-up for the move shown');
      const move = looked[0].request.params.get('move') ?? new URL(looked[0].request.urlWithParams, 'http://localhost').searchParams.get('move')!;
      looked[0].flush({store: 'watchlist', ...stateOf(move)});
      fixture.detectChanges();
    };
    const engineLines = () => box.move!.accounts.flatMap(a => a.lines.map(l => ({account: a.id, symbol: l.symbol, amount: l.amount})));
    const aiAnswer = (move: string, buys: { portfolio: string, symbol: string, amount: number, why: string }[]) => ({
      asked: '2026-11-29T15:10:00.000Z', move, decision: 'BUY', idea: 'Buy one calm stock now. Keep the rest as cash until results.',
      buys, watch: ['Results are close for two picks.'], sources: [],
    });

    it('comes first: not asked yet, "Ask the AI" asks with each portfolio by its id, never its name', () => {
      answerLookUp(() => ({state: 'none'}));
      // Its line is said in the head of the view and its button is the bar's: the box tells the page both.
      expect(all('.headline li.ai').length).toBe(0);
      expect(lastShown!.ai!.text).toBe('The AI has not decided this week\'s buy yet.');
      expect(lastShown!.ask).toEqual({can: true, busy: false, why: ''});
      box.askAi();
      const asked = http.expectOne(req => req.method === 'POST' && req.url === MOVE_AI_ROUTE);
      expect(JSON.stringify(asked.request.body)).not.toMatch(/First|Second/);
      expect((asked.request.body.accounts as { id: string }[]).map(a => a.id)).toEqual(['p1', 'p2']);
      asked.flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
      fixture.detectChanges();
      expect(lastShown!.ai!.text).toContain('The AI is deciding this week\'s buy');
      expect(lastShown!.ask).toEqual(jasmine.objectContaining({can: false, busy: true}));
    });

    it('once answered, the box shows the AI\'s move with its reasons, the engine\'s split beside it, and one click uses either', () => {
      const pick = engineLines()[0];
      answerLookUp(move => ({state: 'done', answer: aiAnswer(move, [{portfolio: pick.account, symbol: pick.symbol, amount: 1000, why: 'Its tested bad case is the smallest.'}])}));
      expect(lastShown!.ai).toEqual(jasmine.objectContaining({asked: 'Asked Nov 29'}));
      expect(lastShown!.ai!.text).toContain('Buy one calm stock now.');
      expect(lastShown!.ask.can).withContext('an answered move is not asked again').toBeFalse();
      expect(lastShown!.ask.why).toContain('already answered');
      expect(all('.headline li.answer .line')[0].textContent).toBe(`Buy $1,000 in ${pick.account === 'p1' ? 'First' : 'Second'} (the AI's amounts) · keep $12,000 as cash`);
      expect(all('.headline li.answer .tag')[0].textContent).toBe('AI');
      expect(all('table.lines thead th.beside-head')[0].textContent!.trim()).toBe('Engine');
      const row = all(`section.account[data-account="${pick.account}"] table.lines tbody tr[data-symbol="${pick.symbol}"]`)[0];
      expect(row.querySelector('td.why')!.textContent).toContain('Its tested bad case is the smallest.');
      expect(row.querySelector('td.beside')!.textContent!.trim()).toMatch(/^\$[\d,]+$/);
      const other = all('.headline li.other')[0];
      expect(other.textContent).toMatch(/The engine's split: buy \$[\d,]+ in/);
      const use = other.querySelector('button.use') as HTMLButtonElement;
      use.focus();
      use.click();
      fixture.detectChanges();
      expect(all('.headline li.answer .tag')[0].textContent).toBe('Estimate');
      expect(all('.headline li.other')[0].textContent).toMatch(/The AI's move: buy \$1,000 in/);
      expect(all('table.lines thead th.beside-head')[0].textContent!.trim()).toBe('AI');
      expect(document.activeElement).toBe(all('.headline li.other button.use')[0], 'the keyboard stays on "Use it"');
      all('.headline li.other button.use')[0].click();
      fixture.detectChanges();
      expect(all('.headline li.answer .tag')[0].textContent).toBe('AI');
    });

    it('flags the AI\'s amounts that break a rule, and never changes them', () => {
      answerLookUp(move => ({state: 'done', answer: aiAnswer(move, [{portfolio: 'p2', symbol: 'AAA', amount: 9000, why: 'All in.'}])}));
      expect(all('.headline li.answer .line')[0].textContent).toContain('Buy $9,000 in Second (the AI\'s amounts)');
      expect(all('p.flag').map(f => f.textContent)).toContain('Second: $9,000 is $5,000 more than its $4,000 of cash to use.');
    });

    it('the AI\'s "buy nothing" is the answer, with its reason', () => {
      answerLookUp(move => ({state: 'done', answer: {...aiAnswer(move, []), decision: 'NOTHING', idea: 'Results are close for every pick: wait a week.'}}));
      expect(all('.headline li.answer .line')[0].textContent).toBe('Buy nothing this week');
      expect(all('.headline li.answer .tag')[0].textContent).toBe('AI');
      expect(all('.headline li.nothing').length).toBe(0, 'said once, in the line of the AI');
      expect(lastShown!.ai!.text).toContain('Results are close for every pick: wait a week.');
      expect(all('.headline li.other')[0].textContent).toMatch(/The engine's split: buy \$/);
    });
  });
});
