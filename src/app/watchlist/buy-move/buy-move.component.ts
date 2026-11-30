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
import {AccountView, AI_AMOUNTS, LineRow, MOVE_TITLE, MoveView, MoveViewOptions, moveViewOf, SPLIT_WHY} from "./move-view";
import {AI_TIP, aiAmountsOf, AiLine, aiLineOf, AiMove, aiMoveRequestOf, AiStep, aiWhysOf, otherMoveText} from "./move-ai";
import {MoveAiService} from "./move-ai.service";
import {AngleGroup, anglesOf} from "./angles";
import {holdingNotesOf, MoveNote, planAgainstOf} from "./plan-meets-move";
import {HoldingPlan, holdingPlans, PlanStep} from "../plan";

type Column = 'symbol' | 'amount' | 'beside' | 'shares' | 'watch' | 'bad' | 'good' | 'against' | 'group';
/** The columns a first click orders from the top (A first, the smallest first, buy some first). */
const FROM_THE_TOP = new Set<Column>(['symbol', 'watch', 'group']);

/** A setting of one portfolio's part of the move, changed in the box: the page keeps it with that portfolio. */
export type MoveSettings = { id: string, planBudgetPercent?: number };

/**
 * What the move in use does in the portfolio shown, for the head of the view: what it buys there (dollars, and each
 * stock's tested bad case in % of them), that portfolio's loss budget for this purchase, and the AI's idea once asked.
 */
export type MoveShown = {
  buys: { symbol: string, amount: number, badPercent?: number }[]
  budget?: number
  ai?: { text: string, asked?: string }
  /** Whether the AI can be asked about the move at all. */
  canAsk?: boolean
};

/** Above the form for recording purchases: where its lines come from (a review, 2026-11-29: it said "ticked"). */
export const FROM_MOVE_INTRO = `Filled in from "${MOVE_TITLE}", at today's prices. Change each to what you bought; ` +
  'empty the shares of a stock to leave it out.';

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
  /** What the move in use buys in the portfolio shown: the head of the view draws the portfolio after it. */
  @Output() shown = new EventEmitter<MoveShown>();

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
  recording?: { id: string, name: string, lines: PurchaseLine[], cash?: number, keep?: number | null, intro: string };
  /** The portfolio the typed amounts were typed for: they go when another one is shown. */
  private ownFor?: string;
  really?: { rows: ExposureRow[], funds: string[] };
  scoreboard?: ScoreboardView;

  /** The AI's line, first in the box: its idea, or where its answer stands. */
  aiLine?: AiLine;
  /** The move not in use, in a line under the answer, with "Use it": the engine's split, or the AI's move. */
  other?: { text: string, use: 'ai' | 'engine', tag: 'AI' | 'Estimate', tip: string };
  /** Whose move is in use while the owner typed no amounts: the AI's once it answered, unless the owner chose the engine's. */
  use: 'ai' | 'engine' = 'ai';
  private aiAnswer?: AiMove;
  private aiStep?: AiStep;
  private aiReason?: string;
  /** The move whose AI answer was last looked up, by its fingerprint. */
  private aiLookedFor = '';
  private aiRequest?: { body: Record<string, unknown>, fingerprint: string };
  private aiWatching?: Subscription;

  private seen?: LookThrough;
  private groups = new Map<string, TiedGroup>();
  private viewsState: ViewsState = {views: {}, history: {}, failed: {}};
  private viewsSeen = '';
  private watching?: Subscription;
  private angleCache = new Map<string, AngleGroup[]>();

  constructor(private readonly store: StoreService, private readonly views: ClaudeViewService,
              private readonly moveAi: MoveAiService, private readonly host: ElementRef<HTMLElement>) {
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
    this.aiWatching?.unsubscribe();
  }

  /**
   * "Ask the AI": the move asked about, every portfolio counted by its id, never its name. The answer is kept by the
   * server and looked up again for this same move (its fingerprint) when the page comes back.
   */
  askAi(): void {
    const request = this.aiRequest;
    if (!request) {
      return;
    }
    this.aiStep = 'asking';
    this.aiReason = undefined;
    this.work();
    this.moveAi.ask(request.body).subscribe(step => {
      this.aiStep = step;
      if (step === 'asking') {
        this.followAi(this.shownId, request.fingerprint);
      }
      this.work();
      this.focusOnceShown(box => box.querySelector<HTMLElement>('.headline li.ai button.ask') ?? box.querySelector<HTMLElement>('.headline li.ai .line'));
    });
  }

  /** One click uses the other move: the AI's or the engine's. The keyboard stays on "Use it", now for the first one. */
  useMove(which: 'ai' | 'engine'): void {
    this.use = which;
    this.own = undefined;
    this.work();
    this.focusOnceShown(box => box.querySelector<HTMLElement>('.headline li.other button.use'));
  }

  ngOnChanges(): void {
    // Typed amounts belong to the portfolio they were typed for (a review, 2026-11-29, found them carried to another
    // as "(your amounts)"); a loss budget changed hands the box the same portfolio again, and they stay.
    if (this.own && this.ownFor !== this.shownId) {
      this.own = undefined;
    }
    this.work();
  }

  /** "Skip the buy's rows": the keyboard goes on to the folds beside them. */
  skipRows(event: Event): void {
    event.preventDefault();
    this.host.nativeElement.querySelector<HTMLElement>('.side summary')?.focus();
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
    this.settings.emit({id: a.id, planBudgetPercent: percent});
  }

  /** One amount typed over: every other line keeps the amount it shows; the engine checks them all. */
  setAmount(account: string, symbol: string, event: Event): void {
    const field = event.target as HTMLInputElement;
    const value = Number(field.value);
    const amounts = this.own ?? this.engineAmounts();
    // Not dollars ("abc", which a number field hands on as nothing) or less than 0: the amount stays, and the part says
    // why (a review, 2026-11-29: the row went without a word, and only "Back to" brought it back, losing every amount).
    // Emptied (to type again) or 0 took the row away with no "Put back" (another review, the same day): "×" leaves out.
    if (field.validity?.badInput || field.value.trim() === '' || !Number.isFinite(value) || value <= 0) {
      const was = amounts.find(it => it.account === account && it.symbol === symbol)?.amount ?? 0;
      field.value = String(was);
      this.budgetNote = {id: account, text: `${symbol}: type dollars above 0, or leave it out with ×. It stays at ${money(was)}.`};
      return;
    }
    if (this.budgetNote?.id === account) {
      this.budgetNote = undefined;
    }
    const amount = Math.round(value);
    // In place: the rows keep their order, and the keyboard its place (a row moved to the end took the focus with it).
    const at = amounts.findIndex(it => it.account === account && it.symbol === symbol);
    this.own = at < 0 ? [...amounts, {account, symbol, amount}] : amounts.map((it, i) => i === at ? {account, symbol, amount} : it);
    this.ownFor = this.shownId;
    this.work();
  }

  backToMove(): void {
    this.own = undefined;
    this.work();
  }

  /** "Back to the AI's move" or "Back to the engine's split", after amounts typed. */
  get backTo(): string {
    return this.use === 'ai' && this.answered ? 'Back to the AI\'s move' : 'Back to the engine\'s split';
  }

  /** The AI answered about the move shown. */
  private get answered(): AiMove | undefined {
    return this.aiAnswer && this.aiAnswer.move === this.aiRequest?.fingerprint ? this.aiAnswer : undefined;
  }

  /** A stock's ×: one the owner put back goes back out; any other is left out of the move by them. */
  leave(symbol: string): void {
    this.recording = undefined;
    if (this.putBackList.includes(symbol)) {
      this.putBackList = this.putBackList.filter(it => it !== symbol);
    } else {
      this.leaveOut = [...this.leaveOut, symbol];
    }
    // Typed amounts stay, less the stock left out (a review, 2026-11-29: they went back to the engine's without a word).
    const typed = this.own?.filter(it => it.symbol !== symbol);
    this.own = typed?.length ? typed : undefined;
    this.work();
    // The keyboard goes to its "Put back", in the note above the parts that says what happened (two blind reviews,
    // 2026-11-29: on the next ×, a second Enter took a second stock, and nothing said the buy was shared out again).
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`.left-by-you button[data-symbol="${symbol}"]`)
      ?? box.querySelector<HTMLElement>('.left-out summary'));
  }

  /** "Put back": a stock the owner left out, or one the Watchlist's AI did not say buy some of, back among the picks. */
  putBack(symbol: string): void {
    if (this.leaveOut.includes(symbol)) {
      this.leaveOut = this.leaveOut.filter(it => it !== symbol);
    } else if (!this.putBackList.includes(symbol)) {
      this.putBackList = [...this.putBackList, symbol];
    }
    // Typed amounts stay; the stock put back comes in at the engine's amount for it.
    const typed = this.own;
    this.own = undefined;
    this.work();
    if (typed) {
      const back = this.engineAmounts().filter(it => it.symbol === symbol && !typed.some(t => t.symbol === symbol));
      this.own = [...typed, ...back];
      this.work();
    }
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
      const aiBuy = this.answered?.buys.find(b => b.portfolio === account && b.symbol === row.symbol);
      found = anglesOf({
        symbol: row.symbol, stock, stockCase: this.cases[row.symbol], amount: row.amount, marked: !!candidate,
        ...(pick ? {fit: pick.score.notes.fit} : {}),
        ...(this.move?.mix.riskShares[row.symbol] !== undefined ? {riskShare: this.move.mix.riskShares[row.symbol]} : {}),
        ...(group ? {group: {letter: group.letter, tip: groupTip(row.symbol, this.tied)}} : {}),
        ...(candidate?.watch ? {watch: candidate.watch} : {}),
        ...(via.length ? {through: via.map(v => `${money(v.dollars)} through ${v.fund}`).join(', ')} : {}),
        ...(stock ? {resultsInDays: daysUntilEarnings(stock)} : {}),
        ...(aiBuy ? {ai: aiBuy.why} : {}),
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
    // What breaks a rule is said in the form too (a review, 2026-11-29: it filled in amounts over the cash, silent).
    const broken = [
      ...(this.view?.flags ?? []).filter(f => f.startsWith(`${a.name}:`)),
      ...(a.within ? [] : [`${a.name}: its bad case ${a.badText} is over its ${a.budgetText} loss budget.`]),
    ];
    this.recording = {
      id: a.id, name: a.name, cash: p?.cash, keep: p?.keep,
      intro: FROM_MOVE_INTRO + (broken.length ? ` These amounts break a rule: ${broken.join(' ')}` : ''),
      lines: a.rows.flatMap(r => {
        const price = this.stocks.get(r.symbol)?.quote?.price;
        return r.amount > 0 ? [{
          symbol: r.symbol, dollars: r.amount, ...(typeof price === 'number' && price > 0 ? {price} : {}),
          ...(held[r.symbol] ? {held: held[r.symbol]} : {}),
        }] : [];
      }),
    };
  }

  /** The form closed without recording: the keyboard goes back to the button that opened it (a review, 2026-11-29). */
  cancelRecording(): void {
    const id = this.recording?.id;
    this.recording = undefined;
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`section.account[data-account="${id}"] button.add-these`));
  }

  recorded(trades: Trade[]): void {
    const id = this.recording?.id;
    this.recording = undefined;
    if (id) {
      this.trades.emit({id, trades});
      // The part now says what was bought this week: the keyboard goes there, not to the page (a review, 2026-11-29).
      setTimeout(() => {
        const part = this.host.nativeElement.querySelector<HTMLElement>(`section.account[data-account="${id}"]`);
        (part?.querySelector<HTMLElement>('p.bought') ?? part?.querySelector<HTMLElement>('.account-name'))?.focus();
      });
    }
  }

  // ---- the tables' order: the owner's word, every table sortable, Shift+click adds a column ----

  rowsOf(a: AccountView): LineRow[] {
    if (!this.orders.length) {
      return a.rows;
    }
    return inOrders(a.rows, this.orders.map(order => ({
      keyOf: (row: LineRow) => order.column === 'symbol' ? row.symbol : order.column === 'group' ? row.group ?? '~'
        : order.column === 'beside' ? row.beside?.n ?? 0 : row.n[order.column],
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
      this.shown.emit({buys: []});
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
    this.aiRequest = aiMoveRequestOf(engine, this.input, {shown: this.shownId, stocks: this.stocks, names: this.names, now: new Date()});
    if ((this.aiRequest?.fingerprint ?? '') !== this.aiLookedFor) {
      this.lookUpAi();
    }
    // The AI's answer first, once there is one for this move; the engine re-checks its amounts and flags, never fixes.
    const ai = this.answered;
    const aiInUse = !this.own && this.use === 'ai' && !!ai;
    const amounts = this.own ?? (aiInUse ? aiAmountsOf(ai!) : undefined);
    this.move = amounts ? moveWith(this.input, engine, amounts) : engine;
    const flags = amounts ? checkMove(this.input, amounts) : [];
    const aiMove = ai ? (aiInUse ? this.move : moveWith(this.input, engine, aiAmountsOf(ai))) : undefined;
    const keyed = (m: Move) => Object.fromEntries(m.accounts.flatMap(a => a.lines.map(l => [`${a.id}:${l.symbol}`, l.amount])));
    const aiOptions: Partial<MoveViewOptions> = !ai || this.own ? {} : aiInUse
      ? {whose: AI_AMOUNTS, whys: aiWhysOf(ai), beside: {label: 'Engine', whose: 'The engine', amounts: keyed(engine)},
        ...(ai.decision === 'NOTHING' ? {nothingWhy: ai.idea} : {})}
      : {beside: {label: 'AI', whose: 'The AI', amounts: keyed(aiMove!)}};
    this.other = ai && !this.own
      ? aiInUse ? {text: otherMoveText(engine, 'The engine\'s split'), use: 'engine', tag: 'Estimate', tip: SPLIT_WHY}
        : {text: otherMoveText(aiMove!, 'The AI\'s move'), use: 'ai', tag: 'AI', tip: AI_TIP}
      : undefined;
    this.aiLine = this.aiRequest || ai ? aiLineOf(ai, this.aiStep, this.aiReason) : undefined;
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
    this.view = moveViewOf(this.move, {flags, cases: this.cases, resultsIn, plan, ...aiOptions, ...(this.own ? {whose: 'your amounts'} : {})});
    this.notes.emit(shown ? holdingNotesOf(this.move, plans, {id: shown.id, name: shown.name}) : {});
    const here = this.move.accounts.find(a => a.id === shown?.id);
    this.shown.emit({
      buys: (here?.lines ?? []).filter(l => l.amount > 0).map(l => ({symbol: l.symbol, amount: l.amount, badPercent: -l.bad / l.amount * 100})),
      ...(here ? {budget: here.budget} : {}),
      ...(ai ? {ai: {text: ai.idea, ...(this.aiLine?.asked ? {asked: this.aiLine.asked} : {})}} : {}),
      canAsk: !!this.aiLine,
    });
    this.groups = groupBySymbol(this.tied);
    const together = togetherOf(sources);
    this.seen = lookThroughOf(together);
    this.really = this.reallyOwned(together);
  }

  /** The AI's answer kept for the move now shown, looked up once that move (its fingerprint) changes. */
  private lookUpAi(): void {
    const fingerprint = this.aiRequest?.fingerprint ?? '';
    const shown = this.shownId;
    this.aiLookedFor = fingerprint;
    this.aiWatching?.unsubscribe();
    this.aiWatching = undefined;
    this.aiStep = this.aiReason = undefined;
    if (!fingerprint || !shown) {
      return;
    }
    this.aiWatching = this.moveAi.look(shown, fingerprint).subscribe(state => {
      if (state && fingerprint === this.aiLookedFor) {
        this.takeAi(state, shown, fingerprint);
      }
    });
  }

  private takeAi(state: { state: string, reason?: string, answer?: AiMove }, shown: string, fingerprint: string): void {
    if (state.answer) {
      this.aiAnswer = state.answer;
    }
    this.aiStep = state.state === 'asking' ? 'asking' : state.state === 'failed' ? 'failed' : undefined;
    this.aiReason = state.state === 'failed' ? state.reason : undefined;
    if (state.state === 'asking') {
      this.followAi(shown, fingerprint);
    }
    this.work();
  }

  /** Where the AI's answer stands, every two seconds, until it is answered. */
  private followAi(shown: string, fingerprint: string): void {
    this.aiWatching?.unsubscribe();
    this.aiWatching = this.moveAi.follow(shown, fingerprint).subscribe(state => {
      if (fingerprint !== this.aiLookedFor) {
        return;
      }
      if (state.answer) {
        this.aiAnswer = state.answer;
      }
      this.aiStep = state.state === 'asking' ? 'asking' : state.state === 'failed' ? 'failed' : undefined;
      this.aiReason = state.state === 'failed' ? state.reason : undefined;
      if (state.state !== 'asking') {
        this.work();
      }
    });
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
