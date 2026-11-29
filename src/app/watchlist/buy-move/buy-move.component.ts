import {Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output} from "@angular/core";
import {Subscription} from "rxjs";
import {NgForOf, NgIf} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {StockCase} from "../case-against";
import {groupBySymbol, groupTip, NO_GROUPS, TiedGroup, TiedGroups} from "../tied-groups";
import {ClaudeViewService} from "../claude-view.service";
import {localDay, ViewsState} from "../claude-view";
import {daysUntilEarnings} from "../signal";
import {MoreComponent} from "../more/more.component";
import {AboutComponent} from "../more/about.component";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {ariaSortOf, directionIn, inOrders, ordersAfterClick, RowOrder} from "../row-order";
import {PurchaseLine, PurchasesFormComponent} from "../purchases-form/purchases-form.component";
import {Trade} from "../position-panel/position-panel.component";
import {Position} from "../positions";
import {money} from "../buy-plan/buy-plan";
import {exposuresOf, ExposureRow, TAG_HELP} from "../buy-plan/buy-plan-view";
import {watchWordsOf} from "../buy-plan/watch-words";
import {lookThroughOf, countedValue} from "../buy-plan/plan-input";
import {FundData, fundHoldingsOf, LookThrough} from "../buy-plan/look-through";
import {scoreboardOf, ScoreboardView, SHADOW_STATUS_KEY} from "../buy-plan/scoreboard-view";
import {StoreService} from "../store.service";
import {buildMove, checkMove, Move, MoveAmount, MoveInput, moveWith} from "./move";
import {moveInputFor, MovePortfolio, MoveSources, togetherOf} from "./move-input";
import {AccountView, LineRow, MOVE_TITLE, MoveView, moveViewOf} from "./move-view";
import {AngleGroup, anglesOf} from "./angles";
import {holdingNotesOf, MoveNote, planAgainstOf} from "./plan-meets-move";
import {HoldingPlan, holdingPlans, PlanStep} from "../plan";

type Column = 'symbol' | 'amount' | 'shares' | 'watch' | 'bad' | 'typical' | 'good' | 'against' | 'group';
/** The columns a first click orders from the top (A first, the smallest first, buy some first). */
const FROM_THE_TOP = new Set<Column>(['symbol', 'watch', 'group']);

/** A setting of one portfolio's part of the move, changed in the box: the page keeps it with that portfolio. */
export type MoveSettings = { id: string, wholeShares?: boolean, planBudgetPercent?: number };

/** What the box says about itself, behind its one "How to read this". */
export const MOVE_ABOUT = 'One buy across the portfolios you count. The picks come from the stocks marked DIP BUY that the ' +
  'Watchlist\'s AI says buy some of (all of them while it was not asked in the past week), scored on how little each moved ' +
  'with everything you own (fit), on what the tests found (tested) and on facts no test used (context). They are shared ' +
  'out by each portfolio\'s room, a stock in one portfolio only, and sized so each carries the same share of that ' +
  'portfolio\'s risk, within its cash, its "Most I can lose on one stock" and its loss budget for this purchase. ' +
  'Type your own amounts to see them checked; nothing here is saved or bought, and it is not advice. Each figure\'s tag ' +
  'says what it rests on:';

/** At the pointer on the move's "Watchlist AI" heading. */
const WATCH_HEAD = 'What the Watchlist\'s AI says of each stock, asked about it on its own (never about what you own); not tested.';

/**
 * "This week's buy": one buy move across the owner's portfolios, first on the Portfolio view (the owner, 2026-11-29:
 * "improved toward the signal and recommendation for the buy move"). Which stock, in which portfolio, how much, and
 * why; what speaks against each in its row; every angle on a pick one click away. The engine is move.ts; this box
 * shows it, lets the owner leave a stock out, type their own amounts (re-checked, never fixed) and record purchases.
 */
@Component({
  selector: "app-buy-move",
  standalone: true,
  imports: [NgIf, NgForOf, MatCardModule, MatTooltipModule, MoreComponent, AboutComponent, OrderPlaceComponent, TipOnFocusDirective, PurchasesFormComponent],
  templateUrl: "./buy-move.component.html",
  styleUrls: ["./buy-move.component.scss"],
})
export class BuyMoveComponent implements OnChanges, OnInit, OnDestroy {
  /** The portfolio shown first, then the ones it counts, as the page works each out. */
  @Input() portfolios: MovePortfolio[] = [];
  /** The owner's other portfolios, which can be counted: "Also count what you own in". */
  @Input() others: { id: string, name: string }[] = [];
  /** The ids of the other portfolios counted, kept with the portfolio shown. */
  @Input() countWith: string[] = [];
  @Input() stocks: ReadonlyMap<string, Stock> = new Map();
  /** The case against each stock marked DIP BUY, by symbol. */
  @Input() cases: Record<string, StockCase> = {};
  @Input() tied: TiedGroups = NO_GROUPS;
  /** The companies' names, by symbol, for the pointer on a symbol. */
  @Input() names: Record<string, string> = {};
  @Input() loading = false;
  @Input() today = '';
  /** What each portfolio holds, by its id: a purchase of a stock held is added to it. */
  @Input() positions: Record<string, Record<string, Position>> = {};
  /** The tested plan of the portfolio shown, as "Your plan today" has it: where it and the move disagree, both say so. */
  @Input() planSteps: PlanStep[] = [];

  /** A symbol's "Open in the Watchlist": its details there. */
  @Output() open = new EventEmitter<string>();
  @Output() countWithChange = new EventEmitter<string[]>();
  @Output() settings = new EventEmitter<MoveSettings>();
  /** Purchases recorded from one portfolio's part of the move: the page saves them in that portfolio. */
  @Output() trades = new EventEmitter<{ id: string, trades: Trade[] }>();
  /** For the rows of "What you own": what the move does with a stock held where it and the plan disagree. */
  @Output() notes = new EventEmitter<Record<string, MoveNote>>();

  readonly title = MOVE_TITLE;
  readonly about = MOVE_ABOUT;
  readonly tagHelp = TAG_HELP;
  readonly watchHead = WATCH_HEAD;
  readonly tagKey = (['Tested', 'Estimate', 'Context', 'AI'] as const).map(tag => ({tag, means: TAG_HELP[tag].replace(`${tag}: `, '')}));

  move?: Move;
  input?: MoveInput;
  view?: MoveView;
  leaveOut: string[] = [];
  putBackList: string[] = [];
  /** The amounts the owner typed; none while they typed nothing. */
  own?: MoveAmount[];
  orders: RowOrder<Column>[] = [];
  /** The rows whose every angle is open, by `account:symbol`. */
  readonly opened = new Set<string>();
  /** The portfolio whose purchases are being recorded, with the form's lines. */
  recording?: { id: string, name: string, lines: PurchaseLine[], cash?: number, keep?: number | null };
  really?: { rows: ExposureRow[], funds: string[] };
  scoreboard?: ScoreboardView;

  private seen?: LookThrough;
  private groups = new Map<string, TiedGroup>();
  private viewsState: ViewsState = {views: {}, history: {}, failed: {}};
  private viewsSeen = '';
  private watching?: Subscription;
  private angleCache = new Map<string, AngleGroup[]>();

  constructor(private readonly store: StoreService, private readonly views: ClaudeViewService,
              private readonly host: ElementRef<HTMLElement>) {
  }

  ngOnInit(): void {
    this.store.load(SHADOW_STATUS_KEY).subscribe(stored => {
      this.scoreboard = stored.available ? scoreboardOf(stored.value) : undefined;
    });
    this.views.start();
    this.watching = this.views.state$.subscribe(state => {
      this.viewsState = state;
      const seen = viewsKey(state);
      if (seen !== this.viewsSeen) {
        this.viewsSeen = seen;
        this.work();
      }
    });
  }

  ngOnDestroy(): void {
    this.watching?.unsubscribe();
  }

  ngOnChanges(): void {
    this.work();
  }

  /** The portfolios counted: the one shown first. */
  get shownId(): string {
    return this.portfolios[0]?.id ?? '';
  }

  isCounted(id: string): boolean {
    return this.countWith.includes(id);
  }

  toggleCount(id: string, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.countWithChange.emit(on ? [...this.countWith.filter(it => it !== id), id] : this.countWith.filter(it => it !== id));
  }

  /** "Loss budget for this purchase" typed for one portfolio: kept when above 0% and at most 50%, else put back. */
  budgetNote?: { id: string, text: string };

  setBudget(a: AccountView, event: Event): void {
    const field = event.target as HTMLInputElement;
    const value = field.value.trim() === '' ? NaN : Number(field.value);
    if (!Number.isFinite(value) || value <= 0) {
      this.budgetNote = {id: a.id, text: `A loss budget is a share above 0%: it stays at ${a.budgetPercent}%.`};
      field.value = String(a.budgetPercent);
      return;
    }
    const percent = Math.min(50, value);
    this.budgetNote = value > 50 ? {id: a.id, text: 'At most 50% of the portfolio: it is 50%.'} : undefined;
    field.value = String(percent);
    this.own = undefined;
    this.settings.emit({id: a.id, planBudgetPercent: percent});
  }

  setWhole(a: AccountView, event: Event): void {
    this.own = undefined;
    this.settings.emit({id: a.id, wholeShares: (event.target as HTMLInputElement).checked});
  }

  /** One amount typed over: every other line keeps the amount it shows; the engine checks them all. */
  setAmount(account: string, symbol: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    const amounts = this.own ?? this.engineAmounts();
    const amount = Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
    // In place: the rows keep their order, and the keyboard its place (a row moved to the end took the focus with it).
    const at = amounts.findIndex(it => it.account === account && it.symbol === symbol);
    this.own = at < 0 ? [...amounts, {account, symbol, amount}] : amounts.map((it, i) => i === at ? {account, symbol, amount} : it);
    this.work();
  }

  backToMove(): void {
    this.own = undefined;
    this.work();
  }

  /** A stock's ×: one the owner put back goes back out; any other is left out of the move by them. */
  leave(symbol: string): void {
    this.recording = undefined;
    const crosses = () => Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('table.lines tbody button.leave'));
    const at = crosses().findIndex(b => b.dataset['symbol'] === symbol);
    if (this.putBackList.includes(symbol)) {
      this.putBackList = this.putBackList.filter(it => it !== symbol);
    } else {
      this.leaveOut = [...this.leaveOut, symbol];
    }
    this.own = undefined;
    this.work();
    // The keyboard goes on from the × that now stands where this one was (the next stock), else to its "Put back".
    this.focusOnceShown(box => {
      const after = crosses();
      return after[Math.min(Math.max(at, 0), after.length - 1)]
        ?? box.querySelector<HTMLElement>(`.left-by-you button[data-symbol="${symbol}"]`)
        ?? box.querySelector<HTMLElement>('.left-out summary');
    });
  }

  /** "Put back": a stock the owner left out, or one the Watchlist's AI did not say buy some of, back among the picks. */
  putBack(symbol: string): void {
    if (this.leaveOut.includes(symbol)) {
      this.leaveOut = this.leaveOut.filter(it => it !== symbol);
    } else if (!this.putBackList.includes(symbol)) {
      this.putBackList = [...this.putBackList, symbol];
    }
    this.own = undefined;
    this.work();
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`table.lines tbody button.leave[data-symbol="${symbol}"]`)
      ?? box.querySelector<HTMLElement>('.left-out summary, .answer'));
  }

  /** Opens or closes every angle on one line; the keyboard stays on its button. */
  toggle(account: string, symbol: string): void {
    const key = `${account}:${symbol}`;
    if (this.opened.has(key)) {
      this.opened.delete(key);
    } else {
      this.opened.add(key);
    }
  }

  isOpen(account: string, symbol: string): boolean {
    return this.opened.has(`${account}:${symbol}`);
  }

  /** Every angle on one line of the move, worked out once per move. */
  anglesFor(account: string, row: LineRow): AngleGroup[] {
    const key = `${account}:${row.symbol}:${row.amount}`;
    let found = this.angleCache.get(key);
    if (!found) {
      const stock = this.stocks.get(row.symbol);
      const candidate = this.input?.candidates.find(c => c.symbol === row.symbol);
      const pick = this.move?.plan.picks.find(p => p.symbol === row.symbol);
      const group = this.groups.get(row.symbol);
      const via = this.seen?.exposures.find(e => e.symbol === row.symbol)?.viaFunds ?? [];
      found = anglesOf({
        symbol: row.symbol, stock, stockCase: this.cases[row.symbol], amount: row.amount, marked: !!candidate,
        ...(pick ? {fit: pick.score.notes.fit} : {}),
        ...(this.move?.mix.riskShares[row.symbol] !== undefined ? {riskShare: this.move.mix.riskShares[row.symbol]} : {}),
        ...(group ? {group: {letter: group.letter, tip: groupTip(row.symbol, this.tied)}} : {}),
        ...(candidate?.watch ? {watch: candidate.watch} : {}),
        ...(via.length ? {through: via.map(v => `${money(v.dollars)} through ${v.fund}`).join(', ')} : {}),
        ...(stock ? {resultsInDays: daysUntilEarnings(stock)} : {}),
        now: new Date(),
      });
      this.angleCache.set(key, found);
    }
    return found;
  }

  /** Opens the form for one portfolio's purchases, a line a stock at today's price, with the amounts shown. */
  record(a: AccountView): void {
    const p = this.portfolios.find(it => it.id === a.id);
    const held = this.positions[a.id] ?? {};
    this.recording = {
      id: a.id, name: a.name, cash: p?.cash, keep: p?.keep,
      lines: a.rows.flatMap(r => {
        const price = this.stocks.get(r.symbol)?.quote?.price;
        return r.amount > 0 ? [{
          symbol: r.symbol, dollars: r.amount, ...(typeof price === 'number' && price > 0 ? {price} : {}),
          ...(held[r.symbol] ? {held: held[r.symbol]} : {}),
        }] : [];
      }),
    };
  }

  recorded(trades: Trade[]): void {
    const id = this.recording?.id;
    this.recording = undefined;
    if (id) {
      this.trades.emit({id, trades});
    }
  }

  // ---- the tables' order: the owner's word, every table sortable, Shift+click adds a column ----

  rowsOf(a: AccountView): LineRow[] {
    if (!this.orders.length) {
      return a.rows;
    }
    return inOrders(a.rows, this.orders.map(order => ({
      keyOf: (row: LineRow) => order.column === 'symbol' ? row.symbol : order.column === 'group' ? row.group ?? '~' : row.n[order.column],
      direction: order.direction,
    })), row => row.symbol);
  }

  sortBy(column: Column, event?: { shiftKey?: boolean }): void {
    this.orders = ordersAfterClick(this.orders, column, FROM_THE_TOP.has(column), !!event?.shiftKey);
  }

  sortedAs(column: Column): 'ascending' | 'descending' | null {
    return ariaSortOf(this.orders, column);
  }

  wayOf(column: Column): 'asc' | 'desc' | null {
    return directionIn(this.orders, column) ?? null;
  }

  groupOf(symbol: string): TiedGroup | undefined {
    return this.groups.get(symbol);
  }

  groupTipOf(symbol: string): string {
    return groupTip(symbol, this.tied);
  }

  nameOf(symbol: string): string {
    return this.names[symbol] || this.stocks.get(symbol)?.quote?.displayName || symbol;
  }

  readonly byId = (_: number, a: { id: string }) => a.id;
  readonly bySymbol = (_: number, row: { symbol: string }) => row.symbol;
  readonly byTag = (_: number, g: { tag: string }) => g.tag;

  private engineAmounts(): MoveAmount[] {
    return (this.move?.accounts ?? []).flatMap(a => a.lines.map(l => ({account: a.id, symbol: l.symbol, amount: l.amount})));
  }

  private focusOnceShown(find: (box: HTMLElement) => HTMLElement | null): void {
    setTimeout(() => find(this.host.nativeElement)?.focus());
  }

  private work(): void {
    this.angleCache.clear();
    if (this.loading || !this.portfolios.some(p => p.sizing)) {
      this.move = this.view = this.input = undefined;
      this.notes.emit({});
      return;
    }
    const candidates = new Set<string>();
    this.portfolios.forEach(p => {
      p.recommendations.forEach(r => candidates.add(r.symbol));
      p.sizing?.holdings.filter(h => h.cases).forEach(h => candidates.add(h.symbol));
    });
    const sources: MoveSources = {
      portfolios: this.portfolios, stocks: this.stocks, cases: this.cases, tied: this.tied,
      watch: watchWordsOf(this.viewsState, this.today || localDay(new Date()), this.tied, [...candidates]),
      leaveOut: this.leaveOut, putBack: this.putBackList,
    };
    this.input = moveInputFor(sources);
    const engine = buildMove(this.input);
    this.move = this.own ? moveWith(this.input, engine, this.own) : engine;
    const flags = this.own ? checkMove(this.input, this.own) : [];
    const resultsIn: Record<string, number | undefined> = {};
    candidates.forEach(symbol => {
      const stock = this.stocks.get(symbol);
      resultsIn[symbol] = stock ? daysUntilEarnings(stock) : undefined;
    });
    const plans: ReadonlyMap<string, HoldingPlan> = holdingPlans(this.planSteps);
    const shown = this.portfolios[0];
    const plan: Record<string, { against?: { tag: string, text: string }, add?: string }> = {};
    plans.forEach((p, symbol) => {
      const against = planAgainstOf(p, shown?.name ?? '');
      if (against || p.add) {
        plan[symbol] = {...(against ? {against} : {}), ...(p.add ? {add: p.add.label} : {})};
      }
    });
    this.view = moveViewOf(this.move, {flags, cases: this.cases, resultsIn, plan, ...(this.own ? {whose: 'your amounts'} : {})});
    this.notes.emit(shown ? holdingNotesOf(this.move, plans, {id: shown.id, name: shown.name}) : {});
    this.groups = groupBySymbol(this.tied);
    const together = togetherOf(sources);
    this.seen = lookThroughOf(together);
    this.really = this.reallyOwned(together);
  }

  /** "What you really own": the largest shares of everything counted once its funds are opened up, now and after buying. */
  private reallyOwned(together: ReturnType<typeof togetherOf>): { rows: ExposureRow[], funds: string[] } | undefined {
    if (!this.seen?.funds.length || !this.move) {
      return undefined;
    }
    const amounts: Record<string, number> = {};
    this.move.accounts.forEach(a => a.lines.forEach(l => amounts[l.symbol] = (amounts[l.symbol] ?? 0) + l.amount));
    const holdings = (symbol: string) => fundHoldingsOf(this.stocks.get(symbol) as { fund?: FundData } | undefined).length;
    return {
      rows: exposuresOf(this.seen, amounts, countedValue(together)),
      funds: this.seen.funds.map(f => `${f.symbol}: its ${holdings(f.symbol)} largest holdings, ${f.seenPercent}% of it`),
    };
  }
}

/** What of the Watchlist AI's views the move reads: each stock's newest word and day, and the comparisons kept. */
function viewsKey(state: ViewsState): string {
  const views = Object.keys(state.views).sort().map(s => `${s}:${state.views[s].day}:${state.views[s].view}:${state.views[s].short}`);
  const picks = (state.picks ?? []).map(p => `${p.day}:${p.letter}:${p.asked}`);
  return `${views.join('|')}#${picks.join('|')}`;
}
