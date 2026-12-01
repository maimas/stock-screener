import {Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output} from "@angular/core";
import {Subscription} from "rxjs";
import {NgForOf, NgIf, NgTemplateOutlet} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {StockCase} from "../case-against";
import {groupBySymbol, groupTip, NO_GROUPS, TiedGroup, TiedGroups} from "../tied-groups";
import {ClaudeViewService} from "../claude-view.service";
import {localDay, ViewsState} from "../claude-view";
import {daysUntilEarnings, signalFor} from "../signal";
import {TestedChecks, testedChecksOf} from "../tested-checks";
import {PurchaseDraft, PurchaseFormComponent} from "../purchase-form/purchase-form.component";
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
import {againstOf, AngleGroup, anglesOf} from "./angles";
import {holdingNotesOf, MoveNote, planAgainstOf} from "./plan-meets-move";
import {HoldingPlan, holdingPlans, PlanStep} from "../plan";
import {AskState, NOT_ASKABLE} from "../one-ask";

type Column = 'symbol' | 'amount' | 'beside' | 'shares' | 'watch' | 'bad' | 'good' | 'against' | 'group';
/** The columns a first click orders from the top (A first, the smallest first, buy some first). */
const FROM_THE_TOP = new Set<Column>(['symbol', 'watch', 'group']);

/** A stock the buy leaves out, as a row: why, what speaks against it, and whether it can be put back. */
export type LeftRow = { symbol: string, why: string, putBack: boolean, against: { text: string, tip: string, count: number }, group?: string };

/** Before the portfolio has cash: what the box says, and what a candidate's row says in place of a reason. */
export const NEEDS_CASH_LEAD = 'Enter your cash to see what to buy.';
export const NEEDS_CASH = 'Marked DIP BUY. Enter your cash to size it.';
/** A stock marked DIP BUY that the buy neither picks nor names among those it left out (it buys nothing; there is no cash). */
export const NOT_SIZED = 'Marked DIP BUY. Nothing is bought this week.';
/** The part of the box that "Every angle" of a left-out stock is kept under. */
const LEFT = 'left';

/** A setting of one portfolio's part of the move, changed in the box: the page keeps it with that portfolio. */
export type MoveSettings = { id: string, planBudgetPercent?: number };

/**
 * What the move in use does in the portfolio shown, for the head of the view: what it buys there (dollars, and each
 * stock's tested bad case in % of them), that portfolio's loss budget for this purchase, and the AI's idea once asked.
 */
export type MoveShown = {
  buys: { symbol: string, amount: number, badPercent?: number }[]
  budget?: number
  /**
   * What 1 in 10 half-years would end below for what it buys there, in dollars (negative): the estimate the buy itself
   * holds against that budget, so that the head and the buy's own rows say one figure.
   */
  bad?: number
  /** Which buy the AI would be asked about now (its fingerprint): the page asks about each once by itself. */
  askKey?: string
  /** What the move buys in the other portfolios counted: the head of the box names it, since its rows are in the table. */
  elsewhere?: { name: string, count: number }[]
  ai?: { text: string, asked?: string, sources?: { title: string, url: string }[] }
  /** Whether the AI can be asked about the move now, for the view's one "Ask the AI". */
  ask: AskState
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
  imports: [NgIf, NgForOf, NgTemplateOutlet, MatCardModule, MatTooltipModule, MoreComponent, AboutComponent, OrderPlaceComponent, TipOnFocusDirective,
    PurchasesFormComponent, PurchaseFormComponent],
  templateUrl: "./buy-move.component.html",
  styleUrls: ["./buy-move.component.scss"],
})
export class BuyMoveComponent implements OnChanges, OnInit, OnDestroy {
  /** The portfolio shown first, then the ones it counts, as the page works each out. */
  @Input() portfolios: MovePortfolio[] = [];
  /** Placed inside the box of the portfolio, as its second part: no card of its own, its title a part's heading. */
  @Input() bare = false;
  /** The stocks that got their mark today. */
  @Input() fresh: ReadonlySet<string> = new Set<string>();
  /** The stocks marked DIP BUY when last checked whose figures did not load today: named, since they are in no table. */
  @Input() unchecked: string[] = [];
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
  readonly needsCashLead = NEEDS_CASH_LEAD;
  readonly leftPart = LEFT;
  readonly addTip = 'Record a purchase you made. Nothing is bought here.';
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
  /** The stocks the buy leaves out, as rows: every candidate it does not buy, with why and what speaks against it. */
  left: LeftRow[] = [];
  /** Whether the reader opened or closed "Left out"; until they do it is open only when the buy buys nothing. */
  leftChosen?: boolean;
  /** The row whose purchase is being recorded with "Add", by `portfolio:symbol`, and what was typed for each. */
  buying?: string;
  readonly drafts = new Map<string, PurchaseDraft>();
  private checksCache = new Map<string, TestedChecks | undefined>();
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
  protected aiStep?: AiStep;
  private aiReason?: string;
  /** The move whose AI answer was last looked up, by its fingerprint. */
  private aiLookedFor = '';
  private aiRequest?: { body: Record<string, unknown>, fingerprint: string };
  private aiWatching?: Subscription;

  private seen?: LookThrough;
  protected groups = new Map<string, TiedGroup>();
  protected viewsState: ViewsState = {views: {}, history: {}, failed: {}};
  /** The engine's own move, whichever amounts are shown: the table of the Portfolio view says it beside the AI's. */
  protected engineMove?: Move;
  private viewsSeen = '';
  private watching?: Subscription;
  private angleCache = new Map<string, AngleGroup[]>();

  constructor(private readonly store: StoreService, private readonly views: ClaudeViewService,
              protected readonly moveAi: MoveAiService, private readonly host: ElementRef<HTMLElement>) {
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
   * server and looked up again for this same move (its fingerprint) when the page comes back. `taken` is told how the
   * server took the question: the page asking by itself counts a question only once it went out.
   */
  askAi(taken?: (step: AiStep) => void): void {
    const request = this.aiRequest;
    if (!request) {
      return;
    }
    this.aiStep = 'asking';
    this.aiReason = undefined;
    this.work();
    this.moveAi.ask(request.body).subscribe(step => {
      taken?.(step);
      this.aiStep = step;
      // Busy: it may be answering this very buy, asked from another window. Followed too, so that its answer is taken
      // here when it comes and the buy is not asked about a second time.
      if (step === 'asking' || step === 'busy') {
        this.followAi(this.shownId, request.fingerprint);
      }
      this.work();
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
    // Under 50 cents rounds to nothing, which would take the row away as 0 does.
    if (field.validity?.badInput || field.value.trim() === '' || !Number.isFinite(value) || Math.round(value) < 1) {
      const was = amounts.find(it => it.account === account && it.symbol === symbol)?.amount ?? 0;
      field.value = String(was);
      this.budgetNote = {id: account, text: `${symbol}: type dollars above 0, or leave it out with ×. It stays at ${money(was)}.`};
      return;
    }
    if (this.budgetNote?.id === account) {
      this.budgetNote = undefined;
    }
    this.typed(account, symbol, Math.round(value));
  }

  /** An amount for one stock in one portfolio, typed or taken over from the AI: every other line keeps the amount it shows. */
  protected typed(account: string, symbol: string, amount: number): void {
    const amounts = this.own ?? this.engineAmounts();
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

  /** The question the AI would be asked about the buy shown, with its fingerprint; none while there is nothing to ask. */
  protected get aiRequestNow(): { body: Record<string, unknown>, fingerprint: string } | undefined {
    return this.aiRequest;
  }

  /** The AI answered about the move shown. */
  protected get answered(): AiMove | undefined {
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
  anglesFor(account: string, row: { symbol: string, amount: number }): AngleGroup[] {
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
        checks: this.checksOf(row.symbol)?.checks ?? [],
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

  // ---- "Could add", folded in (the owner, 2026-11-29: "Fold it in"): the stocks left out as rows, "Add" in a row ----

  private leftRow(symbol: string, why: string, putBack: boolean, resultsInDays?: number): LeftRow {
    const stock = this.stocks.get(symbol);
    const said = againstOf({stockCase: this.cases[symbol], resultsInDays: resultsInDays ?? (stock ? daysUntilEarnings(stock) : undefined)});
    const group = this.groups.get(symbol)?.letter;
    return {symbol, why, putBack, against: {text: said.tags.join(' · '), tip: said.tip, count: said.tags.length}, ...(group ? {group} : {})};
  }

  /** The stocks marked DIP BUY that the portfolio shown does not hold. */
  private shownCandidates(): string[] {
    return (this.portfolios[0]?.recommendations ?? []).map(r => r.symbol);
  }

  /** Every row that has an "Add": the picks of each portfolio, and the stocks left out (recorded into the shown portfolio). */
  private rowKeys(): Set<string> {
    const picks = (this.view?.accounts ?? []).flatMap(a => a.rows.map(r => `${a.id}:${r.symbol}`));
    return new Set([...picks, ...this.left.map(l => `${this.shownId}:${l.symbol}`)]);
  }

  /** "Not checked today: AAA and BBB ...": the stocks that were marked DIP BUY when last checked and could not be checked now. */
  get uncheckedSays(): string {
    const n = this.unchecked.length;
    if (n === 0) {
      return '';
    }
    const names = n < 2 ? this.unchecked.join('') : n > 6 ? `${this.unchecked.slice(0, 5).join(', ')} and ${n - 5} more`
      : `${this.unchecked.slice(0, -1).join(', ')} and ${this.unchecked[n - 1]}`;
    return `Not checked today: ${names}, marked DIP BUY when last checked. ${n === 1 ? 'Its figures' : 'Their figures'} did not load, so ` +
      `${n === 1 ? 'it is' : 'they are'} in no table here. Reload ${n === 1 ? 'it' : 'them'} with the button at the top.`;
  }

  get leftOpen(): boolean {
    return this.leftChosen ?? (!this.view || !!this.view.nothing);
  }

  toggleLeft(): void {
    this.leftChosen = !this.leftOpen;
  }

  /** The stocks left out, in the order the tables follow (by the columns the two tables share). */
  get leftRows(): LeftRow[] {
    const orders = this.orders.filter(order => order.column === 'symbol' || order.column === 'group' || order.column === 'against');
    if (!orders.length) {
      return this.left;
    }
    return inOrders(this.left, orders.map(order => ({
      keyOf: (row: LeftRow) => order.column === 'symbol' ? row.symbol : order.column === 'group' ? row.group ?? '~' : row.against.count,
      direction: order.direction,
    })), row => row.symbol);
  }

  /** How many columns a table of picks has: a row under a pick (its angles, its purchase) spans them all. */
  get pickColumns(): number {
    return 10 + (this.view?.beside ? 1 : 0);
  }

  /** The investor checks a stock passes that passed their own tests: tags after its reason, and angles of their own. */
  checksOf(symbol: string): TestedChecks | undefined {
    if (!this.checksCache.has(symbol)) {
      const stock = this.stocks.get(symbol);
      this.checksCache.set(symbol, stock ? testedChecksOf(stock, signalFor(stock)) : undefined);
    }
    return this.checksCache.get(symbol);
  }

  priceOf(symbol: string): number | undefined {
    const price = this.stocks.get(symbol)?.quote?.price;
    return typeof price === 'number' && price > 0 ? price : undefined;
  }

  /** "Add" in a row: the form to record a purchase made opens under it; a second click closes it. */
  startBuying(account: string, symbol: string): void {
    const key = `${account}:${symbol}`;
    this.buying = this.buying === key ? undefined : key;
    this.recording = undefined;
  }

  isBuying(account: string, symbol: string): boolean {
    return this.buying === `${account}:${symbol}`;
  }

  /** What the form of a row is filled in from: the portfolio's name, cash and what it holds. */
  buyingIn(account: string): { name: string, cash?: number, keep?: number | null, held: Record<string, Position> } {
    const p = this.portfolios.find(it => it.id === account);
    return {name: p?.name ?? '', cash: p?.cash, keep: p?.keep, held: this.positions[account] ?? {}};
  }

  /** The form closed without recording: the keyboard is back on the row's "Add". */
  cancelBuying(account: string, symbol: string): void {
    this.buying = undefined;
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`button.add[data-add="${account}:${symbol}"]`));
  }

  /** A purchase recorded from a row: handed on with its portfolio, as the purchases of "Add these" are. */
  bought(account: string, trade: Trade): void {
    this.buying = undefined;
    this.drafts.delete(`${account}:${trade.symbol}`);
    this.trades.emit({id: account, trades: [trade]});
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

  protected engineAmounts(): MoveAmount[] {
    return (this.move?.accounts ?? []).flatMap(a => a.lines.map(l => ({account: a.id, symbol: l.symbol, amount: l.amount})));
  }

  protected focusOnceShown(find: (box: HTMLElement) => HTMLElement | null): void {
    setTimeout(() => find(this.host.nativeElement)?.focus());
  }

  protected work(): void {
    this.angleCache.clear();
    this.checksCache.clear();
    this.groups = groupBySymbol(this.tied);
    if (this.loading || !this.portfolios.some(p => p.sizing)) {
      this.move = this.view = this.input = this.engineMove = undefined;
      // No buy to ask about: the question, and with it the answer, of the portfolio shown before is not this one's.
      this.aiRequest = undefined;
      // Nothing can be sized yet: the candidates are still listed, each with "Add" (the one way to record a first purchase).
      this.left = this.loading ? [] : this.shownCandidates().map(symbol => this.leftRow(symbol, NEEDS_CASH, false));
      this.notes.emit({});
      this.shown.emit({buys: [], ask: NOT_ASKABLE});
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
    // A stock ordered or recorded since the amounts were typed is one of the week's buys now and is offered no more:
    // it leaves the typed amounts too. Kept there, it stayed in the table with its amount beside the order that had
    // already taken its cash, flagged "not among the stocks marked DIP BUY" and "more than the cash" (an audit, 2026-12-01).
    if (this.own) {
      const bought = new Set(this.input.accounts.flatMap(a => (a.bought ?? []).map(b => b.symbol)));
      const left = this.own.filter(it => !bought.has(it.symbol));
      if (left.length !== this.own.length) {
        this.own = left.length > 0 ? left : undefined;
      }
    }
    const engine = buildMove(this.input);
    this.engineMove = engine;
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
    this.left = this.view.leftOut.map(l => this.leftRow(l.symbol, l.why, l.putBack, resultsIn[l.symbol]));
    // Every stock marked DIP BUY that the shown portfolio does not hold stays in sight, with its "Add", also when
    // the buy says nothing of it (no cash to use: the owner, 2026-11-22, "even if no cash - show the recommendation").
    // Not what a portfolio bought this week: that is said in its part and offered nowhere again.
    const said = new Set([
      ...this.left.map(l => l.symbol), ...this.view.accounts.flatMap(a => a.rows.map(r => r.symbol)),
      ...this.portfolios.flatMap(p => (p.boughtThisWeek ?? []).map(b => b.symbol)),
    ]);
    this.left.push(...this.shownCandidates().filter(symbol => !said.has(symbol)).map(symbol => this.leftRow(symbol, NOT_SIZED, false, resultsIn[symbol])));
    if (this.buying && !this.rowKeys().has(this.buying)) {
      this.buying = undefined;
    }
    this.notes.emit(shown ? holdingNotesOf(this.move, plans, {id: shown.id, name: shown.name}) : {});
    const here = this.move.accounts.find(a => a.id === shown?.id);
    this.shown.emit({
      buys: (here?.lines ?? []).filter(l => l.amount > 0).map(l => ({symbol: l.symbol, amount: l.amount, badPercent: -l.bad / l.amount * 100})),
      ...(here ? {budget: here.budget} : {}),
      ...(here && here.lines.some(l => l.amount > 0) ? {bad: here.bad} : {}),
      // A buy changed by hand (a stock left out or put back) is asked about by the button only: the page asking by
      // itself would pay for a question at every "×".
      ...(this.aiRequest && !this.leaveOut.length && !this.putBackList.length ? {askKey: this.aiRequest.fingerprint} : {}),
      ...elsewhereOf(this.move, shown?.id),
      ...(this.aiLine ? {ai: {text: this.aiLine.text, ...(this.aiLine.asked ? {asked: this.aiLine.asked} : {}), sources: this.aiLine.sources}} : {}),
      ask: {
        can: !!this.aiRequest && !!this.aiLine?.canAsk, busy: this.aiStep === 'asking',
        why: ai && this.aiStep !== 'asking' ? 'already answered for this buy; it is asked again once the cash or the picks change'
          : this.aiStep === 'not-installed' ? 'Claude Code is not set up on this computer' : !this.aiRequest ? 'there is nothing to buy with' : '',
      },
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

  protected takeAi(state: { state: string, reason?: string, answer?: AiMove }, shown: string, fingerprint: string): void {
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
      // A question that was not taken because the AI was busy stays "busy" until the server knows of an answer or of a
      // failure of this buy: "none" then only says that what it was busy with was something else.
      const wasBusy = this.aiStep === 'busy' && state.state === 'none';
      this.aiStep = state.state === 'asking' ? 'asking' : state.state === 'failed' ? 'failed' : wasBusy ? 'busy' : undefined;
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

/** What the move buys in the portfolios counted beside the one shown; nothing to say while it buys in none of them. */
function elsewhereOf(move: Move, shown: string | undefined): { elsewhere?: { name: string, count: number }[] } {
  const others = move.accounts.filter(a => a.id !== shown).map(a => ({name: a.name, count: a.lines.filter(l => l.amount > 0).length})).filter(it => it.count > 0);
  return others.length ? {elsewhere: others} : {};
}

/** What of the Watchlist AI's views the move reads: each stock's newest word and day, and the comparisons kept. */
function viewsKey(state: ViewsState): string {
  const views = Object.keys(state.views).sort().map(s => `${s}:${state.views[s].day}:${state.views[s].view}:${state.views[s].short}`);
  const picks = (state.picks ?? []).map(p => `${p.day}:${p.letter}:${p.asked}`);
  return `${views.join('|')}#${picks.join('|')}`;
}
