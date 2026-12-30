import {Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, OnInit, Optional, Output, ViewChild} from "@angular/core";
import {map, Observable, Subscription} from "rxjs";
import {Stock} from "../../api/microsoft-money.service";
import {NgForOf, NgIf, NgTemplateOutlet} from "@angular/common";
import {FormsModule} from "@angular/forms";
import {MatButtonModule} from "@angular/material/button";
import {MatButtonToggleModule} from "@angular/material/button-toggle";
import {MatCardModule} from "@angular/material/card";
import {MatIconModule} from "@angular/material/icon";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Portfolio} from "../positions";
import {BROKER_ACCOUNT, isKeptByBroker, NamedPortfolio, PortfolioBook} from "../portfolio-book";
import {BrokerSettings} from "../broker/broker.service";
import {BrokerSettingsComponent} from "../broker/broker-settings.component";
import {asOfText} from "../broker/as-of";
import {PortfolioView, PositionRow} from "../portfolio-view";
import {asks, HoldingPlan, holdingPlans, PlanStep, saidInRows, StepKind} from "../plan";
import {CASES_CARD_NOTE, CASES_LIMIT, EVIDENCE, severalCardNote, takeProfitBrief, takeProfitFigures, takeProfitOffer} from "../evidence";
import {CASH_LABEL, DEFAULT_LIMIT_PERCENT, KEEP_OUT_LABEL, LIMIT_LABEL, NO_GAP_UNDER, OWN_TABLE, PLAN_BOX, TAKE_PROFIT_LABEL} from "../sizing";
import {Fact, LOSING_MONEY_TIP, sizingFor, toSell} from "../recommendations";
import {oneBetOf} from "../concentration";
import {planSent, portfolioAsked, StandsRequest} from "../portfolio-ai";
import {money, shareCount, shareText, signedMoney, signedPercent, signedWholeMoney} from "../format";
import {againstMarket, againstMarketFacts, againstMarketLines} from "../market-compare";
import {DEFAULT_SORT, positionKey, readsFromTheTop, RowSort, SortColumn, sortedRows} from "../position-sort";
import {ariaSortOf, directionIn, inOrders, ordersAfterClick, RowOrder} from "../row-order";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {FocusWhenShownDirective} from "../focus-when-shown.directive";
import {SaysComponent} from "../says/says.component";
import {byGroup, GROUP_HELP, groupBySymbol, groupTip, NO_GROUPS, TIED_NOTE, TiedGroup, TiedGroups} from "../tied-groups";
import {AboutComponent} from "../more/about.component";
import {againstCell, CASE_COLUMNS, CASE_HELP, caseOf, StockCase} from "../case-against";
import {loadLog} from "../snapshot-log";
import {localDay} from "../claude-view";
import {AiStep, PortfolioAiService} from "../portfolio-ai.service";
import {MOVE_TITLE} from "../buy-move/move-view";
import {OneAsk} from "../one-ask";
import {
  AI_COLUMN, AiCell, aiFailureText, askedOn, aiWaiting, ASK_STANDS, ASK_STANDS_TIP, ASKING_STANDS, HELD_COLUMN_HELP, heldCellOf, heldRank,
  heldTally, newestReading, NO_AI_STATE, NOT_TESTED, oldReadingNote, PortfolioAiState, Reading, readingIsOld, STANDS_TITLE, standsFacts,
} from "../portfolio-ai";

/**
 * The settings of a portfolio as the box hands them over: all of them each time, and one that is left out means
 * "none" (no cash, the starting limit, no share kept, no level for taking a profit).
 */
export type PortfolioSettings = { cash?: number, lossBudgetPercent?: number, reservePercent?: number, takeProfitPercent?: number };
/**
 * Where the portfolios are kept: the database, nothing at all on the development server (its store keeps nothing
 * past its own end), or this browser only while the database is not answering.
 */
export type SavedIn = 'checking' | 'database' | 'memory' | 'browser';
/** What the last change did, with the book as it was before when the change can be taken back. */
export type BookNotice = { text: string, undo?: PortfolioBook };
/** A word of the "Plan" column with the plan's sentence for it. */
export type PlanWord = { kind: StepKind, verb: string, text: string };
/** A column the rows of "What you own" can follow: the plan's, the group's, the two of a stock's case, and the AI's word. */
export type OwnColumn = SortColumn | 'group' | 'swings' | 'against' | 'ai';
/**
 * A figure beside "What you own": with the colour of a gain or a loss where it is a result, and the swatch of its
 * part of the split bar where it is one of the two parts (the stocks, the cash).
 */
export type OwnFact = Fact & { tone?: string, swatch?: 'stocks' | 'cash' };
/** Columns that are said once over the table when every row says the same in them. */
type SameColumn = 'group' | 'held' | 'market';

/**
 * The first box on the page, "Your plan today": everything about the portfolio being shown, read top to bottom.
 *  - Which portfolio (an account, say), with the names along the top, and the two numbers the plan works from:
 *    the account's cash and the limit for a loss on one stock.
 *  - The plan's lines for it, handed in by the page (`<app-plan-card>` between this component's tags): what is new
 *    and what asks for something.
 *  - "What you own", one table: what the plan says about each stock, its size, weight, result against the S&P 500,
 *    time held against the 6 months the tests followed, and what a tested bad case would cost and a good case
 *    would add. The plan's steps that only say where a stock stands (keep, no opinion) are said here alone, a word
 *    a row, with their sentences under the table.
 * It also says where it is all saved.
 */
/** From this share of the portfolio a limit reads like dollars typed into the field: the box says what it comes to. */
export const WIDE_LIMIT = 25;
/** What "Market since" is: in its heading, and where the line over the table says it once for every stock. */
export const MARKET_SINCE_HELP = 'What the market (the S&P 500, an index of 500 large US companies) did since you bought.';

@Component({
  selector: "app-positions-card",
  standalone: true,
  imports: [
    NgIf, NgForOf, NgTemplateOutlet, FormsModule, MatButtonModule, MatButtonToggleModule, MatCardModule, MatIconModule, MatTooltipModule,
    TipOnFocusDirective, SaysComponent, FocusWhenShownDirective, AboutComponent, OrderPlaceComponent, BrokerSettingsComponent,
  ],
  templateUrl: "./positions-card.component.html",
  styleUrls: ["./positions-card.component.scss"]
})
export class PositionsCardComponent implements OnInit, OnChanges, OnDestroy {
  /** Every portfolio and which one is shown. */
  @Input() book!: PortfolioBook;
  /** The portfolio being shown. */
  @Input() portfolio!: Portfolio;
  @Input() view!: PortfolioView;
  /** How much the holdings move together (sector and correlation), as a sentence. */
  @Input() together = '';
  /** The same as figures with their names, for the place beside the headline (the owner had it put in sight). */
  @Input() bet: Fact[] = [];
  /**
   * Today's plan for the portfolio being shown, the same steps as in the lines above the table: each stock's row
   * says which step it is under. Empty while prices are still arriving, as a plan worked out from half of them
   * would be wrong.
   */
  @Input() set plan(steps: PlanStep[]) {
    this.plans = holdingPlans(steps);
    this.planWords = steps.filter(saidInRows).map(({kind, verb, text}) => ({kind, verb, text}));
  }
  /**
   * What the plan expects in each portfolio, by its id: the verbs of its steps that ask for something. Empty while
   * prices are still arriving.
   */
  @Input() toDo: Record<string, string[]> = {};
  /**
   * Prices are still arriving. Until they are in, no stock has a price and the portfolio looks as if it were worth
   * its cash alone, so nothing that is worked out from prices is said: not the limit in dollars, not the share
   * that is cash, and not that a quote "did not load" while it may still do so.
   */
  @Input() loading = false;
  /**
   * Not one price arrived (the first load failed). The holdings are then listed from what is recorded, and the
   * sentences under the fields say nothing: what the portfolio is worth, and so what the limit and the cash come
   * to, cannot be said without prices (the cash alone would be called the whole portfolio).
   */
  @Input() unvalued = false;
  /**
   * Which columns "What you own" shows: the ones a decision rests on (what the plan says, how the stock stands,
   * what a half-year could do to it), or every column: also how it was bought, its mark, and the button that
   * removes it. The same choice as the lists' "Key columns / All columns", so the page hands it in and is told
   * when it is changed here. When a column the rows followed is no longer shown, the rows go back to the biggest
   * holding first: an order without a heading that shows it could not be read or undone.
   */
  @Input() set allColumns(all: boolean) {
    this.every = all;
    if (!all && this.orders.some(it => it.column !== 'group' && BOUGHT_COLUMNS.has(it.column as SortColumn))) {
      // A column that is put away cannot order the rows: the keys that are still in sight stay, or the table starts over.
      const kept = this.orders.filter(it => it.column === 'group' || !BOUGHT_COLUMNS.has(it.column as SortColumn));
      this.orders = kept.length > 0 ? kept : [DEFAULT_SORT];
    }
  }

  get allColumns(): boolean {
    return this.every;
  }

  @Output() allColumnsChange = new EventEmitter<boolean>();
  /**
   * The companies' names by symbol: a symbol alone says nothing to who does not know it. A name shows when its
   * symbol is pointed at or reached with the keyboard, so that the rows stay one line tall.
   */
  @Input() names: Record<string, string> = {};
  /**
   * Where "This week's buy" and the plan say different things about a stock held: what the move does with it ("this
   * week $500", "not this week"), with the move's reason for the pointer.
   */
  @Input() moveNotes: Record<string, { text: string, tip: string }> = {};
  /**
   * The page's stocks by symbol, the ones held among them: what the Portfolio view's own AI is told about each
   * holding, and where "Swings" and "Against" come from.
   */
  @Input() set stocks(stocks: ReadonlyMap<string, Stock>) {
    this.stockMap = stocks;
    const context = {log: loadLog(), today: localDay(new Date())};
    this.caseMap = new Map([...stocks].flatMap(([symbol, stock]) => {
      const found = caseOf(stock, context);
      return found ? [[symbol, found] as const] : [];
    }));
  }

  get stocks(): ReadonlyMap<string, Stock> {
    return this.stockMap;
  }

  private stockMap: ReadonlyMap<string, Stock> = new Map();
  private caseMap = new Map<string, StockCase>();
  readonly caseColumns = CASE_COLUMNS;
  readonly caseHelp = CASE_HELP;

  /** How much a holding's price swings and what speaks against it: the same figures as the rows of "Could add". */
  caseFor(symbol: string): StockCase | undefined {
    return this.caseMap.get(symbol);
  }

  /** "Swings" and "Against" are columns once one holding has a figure for them. */
  get hasStockCases(): boolean {
    return this.view?.rows.some(row => this.caseMap.has(row.symbol)) ?? false;
  }

  /** The tags of "Against" in a row: the first two, and how many more (their sentences are at the pointer). */
  againstText(symbol: string): string {
    const found = this.caseMap.get(symbol);
    if (!found || found.against.length === 0) {
      return '—';
    }
    const {tags, more} = againstCell(found.against);
    return tags.join(' · ') + (more > 0 ? ` +${more}` : '');
  }

  /** What a narrow box shows in place of the tags: the first, and how many more. */
  againstCount(symbol: string): string {
    const found = this.caseMap.get(symbol);
    if (!found || found.against.length === 0) {
      return '—';
    }
    const {tags, more} = againstCell(found.against, 1);
    return tags[0] + (more > 0 ? ` +${more}` : '');
  }

  // ---- The Portfolio view's own AI on this portfolio as it stands (portfolio-ai.ts): not tested ----

  readonly standsTitle = STANDS_TITLE;
  readonly notTested = NOT_TESTED;
  readonly askStandsTip = ASK_STANDS_TIP;
  readonly askingStands = ASKING_STANDS;
  private aiState: PortfolioAiState = NO_AI_STATE;
  private aiWatch?: Subscription;
  /** Why the last question about this portfolio got no answer, in words, and which portfolio it was for. */
  private standsFailure?: { portfolio: string, text: string };

  ngOnInit(): void {
    if (!this.ai) {
      return;
    }
    this.ai.start();
    this.aiWatch = this.ai.state$.subscribe(state => {
      this.aiState = state;
      const failed = state.failed[this.book?.active ?? ''];
      if (failed?.kind === 'stands' && !this.standsAsking && !this.standsFailure) {
        this.standsFailure = {portfolio: this.book.active, text: aiFailureText(failed.reason)};
      }
    });
  }

  ngOnDestroy(): void {
    this.aiWatch?.unsubscribe();
    this.withdrawQuestion();
  }

  ngOnChanges(): void {
    this.offerQuestion();
  }

  // ---- The question to the AI about this portfolio (it was put together by "Could add", which is folded away) ----

  private offered?: { portfolio: string, build: () => Observable<StandsRequest | undefined> };

  /**
   * "What you own" offers the AI's service the question about the portfolio shown, once it holds stocks the page
   * knows: the bar's "Ask the AI" asks with it. Offered by the placement that shows the holdings, for one portfolio
   * at a time.
   */
  private offerQuestion(): void {
    const id = this.book?.active;
    const can = (this.part !== 'bar' || this.asksAi) && !!this.ai && !!id && this.stockMap.size > 0 && (this.view?.rows.length ?? 0) > 0;
    if (can && this.offered?.portfolio === id) {
      return;
    }
    this.withdrawQuestion();
    if (can && id) {
      const build = () => this.standsRequest(id);
      this.offered = {portfolio: id, build};
      this.ai!.offer(id, build);
    }
  }

  private withdrawQuestion(): void {
    if (this.offered) {
      this.ai?.withdraw(this.offered.portfolio, this.offered.build);
      this.offered = undefined;
    }
  }

  /**
   * What the AI is told about this portfolio: each holding as a share of it, with its gain in %, the cash as a share,
   * the limit. Never dollars, never the portfolio's name. No stock to add is sent: what to buy is the buy's own AI.
   */
  private standsRequest(id: string): Observable<StandsRequest | undefined> {
    return this.ai!.context().pipe(map(context => {
      const sizing = sizingFor(this.view);
      const held = sizing?.holdings ?? [];
      const weighted = held.flatMap(it => {
        const stock = this.stockMap.get(it.symbol);
        return stock && it.value > 0 ? [{stock, value: it.value}] : [];
      });
      // What the plan says of each stock, in its own words, so that the AI's word can speak to the step: the share the
      // plan would keep of a stock it says to sell down, and the weeks held. Words and shares, never dollars.
      const selling = new Map(toSell(sizing).map(sell => [sell.symbol, sell] as const));
      const part = portfolioAsked({
        portfolio: id,
        held: held.map(it => {
          const position = this.portfolio.positions[it.symbol];
          const paid = position ? position.shares * position.price : 0;
          const days = this.view.rows.find(row => row.symbol === it.symbol)?.view.daysHeld;
          const plan = planSent(this.plans.get(it.symbol));
          return {
            symbol: it.symbol, value: it.value, gainPercent: paid > 0 ? (it.value / paid - 1) * 100 : undefined,
            ...(plan ? {plan} : {}), ...(selling.has(it.symbol) ? {keepValue: selling.get(it.symbol)!.keep} : {}),
            ...(days !== undefined ? {weeks: Math.floor(days / 7)} : {}),
          };
        }),
        worth: sizing?.portfolioValue, cash: this.portfolio.cash, limitPercent: sizing?.limitPercent,
        bets: oneBetOf(weighted).bets, stocks: this.stockMap, tied: this.groups, now: new Date(), context,
      });
      return part.holdings.length ? {...part, candidates: []} : undefined;
    }));
  }

  /** What the AI said last of the portfolio shown; none until it is asked. */
  get standsReading(): Reading | undefined {
    return this.book ? newestReading(this.aiState, this.book.active) : undefined;
  }

  /** What it leans on and lacks, then its words on the stocks held counted ("1 watch · 8 fine"): their rows are in the table. */
  get standsFigures() {
    const reading = this.standsReading;
    if (!reading) {
      return [];
    }
    const tally = heldTally(reading, this.view?.rows.map(row => row.symbol) ?? []);
    return [...standsFacts(reading), ...(tally ? [{label: 'Your stocks', value: tally}] : [])];
  }

  /** Before the AI has read the portfolio: what asking it gives, beside the button. */
  readonly standsInvite = 'What the portfolio leans on and lacks, and a word on each stock you hold.';

  get standsAsked(): string {
    const reading = this.standsReading;
    return reading ? askedOn(reading.asked) : '';
  }

  /** Under a reading asked of other holdings: what it was not told of ("asked without AMZN"), or nothing. */
  get standsOld(): string {
    const reading = this.standsReading;
    return reading ? oldReadingNote(reading, this.view?.rows.map(row => row.symbol) ?? []) : '';
  }

  /**
   * The AI's sentence on what the portfolio leans on and lacks, in sight under them: a review saw it only at the
   * pointer, which rested on the answer as it came (the button was there) and covered "Lacks".
   */
  get standsWhy(): string {
    return this.standsReading?.stands.why ?? '';
  }

  get standsAsking(): boolean {
    return this.aiState.asking?.portfolio === this.book?.active && this.aiState.asking?.kind === 'stands';
  }

  get aiBusy(): boolean {
    return !!this.aiState.asking;
  }

  /** While the AI answers another question: what the button waits for (it is grey then). */
  get standsWaiting(): string {
    return aiWaiting(this.aiState.asking, this.book?.active, 'stands');
  }

  /** The button is there once "Could add" has stocks to ask about with the portfolio. */
  get canAskStands(): boolean {
    return !!this.ai && !!this.book && this.ai.canAsk(this.book.active);
  }

  get askStandsLabel(): string {
    return this.standsReading ? 'Ask again' : ASK_STANDS(this.activeName);
  }

  get standsNote(): string {
    return this.standsFailure?.portfolio === this.book?.active ? this.standsFailure?.text ?? '' : '';
  }

  askAboutPortfolio(): void {
    if (!this.ai || !this.book || this.aiBusy) {
      return;
    }
    const portfolio = this.book.active;
    this.standsFailure = undefined;
    // The button says "asking" now and is gone: the keyboard stays in this part, on its heading.
    this.host?.nativeElement.querySelector<HTMLElement>('#ai-stands-title')?.focus();
    this.ai.askAbout(portfolio).subscribe((step: AiStep) => {
      this.standsFailure = step === 'asking' ? undefined : {portfolio, text: aiFailureText(step)};
    });
  }
  /**
   * Which stocks of the page moved together over the past year, as groups under a letter: each holding shows the
   * letter of its group, the same letter as in the lists and in "Could add".
   */
  @Input() set tied(tied: TiedGroups) {
    this.groups = tied;
    this.groupOf = groupBySymbol(tied);
  }

  groups: TiedGroups = NO_GROUPS;
  private groupOf = new Map<string, TiedGroup>();
  readonly groupHelp = GROUP_HELP;
  /** What the letters are, beside the table: its first sentence stands alone, "more" opens the rest. */
  readonly groupNote = TIED_NOTE;

  /** The link in front of the table that takes the keyboard past it, to the notes under it. */
  skipTable(event: Event): void {
    event.preventDefault();
    const after = this.host?.nativeElement.querySelector<HTMLElement>('.note.how');
    if (after) {
      after.tabIndex = -1;
      after.focus({preventScroll: true});
      after.scrollIntoView({block: 'nearest'});
    }
  }

  /** The column is there when a holding is in a group. */
  get hasGroups(): boolean {
    return this.view.rows.some(row => this.groupOf.has(row.symbol));
  }

  group(symbol: string): TiedGroup | undefined {
    return this.groupOf.get(symbol);
  }

  groupTipOf(symbol: string): string {
    return groupTip(symbol, this.groups);
  }
  @Input() savedIn: SavedIn = 'checking';
  @Input() notice?: BookNotice;
  /**
   * Which part this placement draws. The Portfolio view places the box twice (the owner, 2026-11-29: "a clean view of
   * the portfolio - no noise"): as the bar at its top (`bar`: which portfolio, and every setting once), and as "What
   * you own" (`own`: the holdings). `all` is both in one box, with the plan's lines between them.
   */
  @Input() part: 'all' | 'bar' | 'own' = 'all';
  /**
   * The bar offers the AI's service the question about the portfolio shown (what it holds, with the plan's step on
   * each stock), now that "What you own" is a part of the view's one table and no placement of this box.
   */
  @Input() asksAi = false;
  /** The bar: the owner's other portfolios that "This week's buy" can count and spend from, and the ones it does. */
  @Input() others: { id: string, name: string }[] = [];
  @Input() countWith: string[] = [];
  /** The bar: this portfolio's "Loss budget for this purchase", in %; no field while not given. */
  @Input() moveBudgetPercent?: number;
  /** The bar: the view's one "Ask the AI"; no button while not given. */
  @Input() ask?: OneAsk;
  /**
   * The bar: what each portfolio's plan asks for today, by its id: the kinds of its steps that ask (the dots on its
   * tab) and the same in words (at the pointer). No entry while a plan is not worked out yet: no dot then.
   */
  @Input() todoOf: Record<string, { kinds: string[], says: string }> = {};
  /** The bar, for the portfolio a broker keeps: the owner's switch and limits for orders there; none while not known. */
  @Input() brokerSettings?: BrokerSettings;
  /** The broker did not answer the last time it was asked: what is shown is its last copy. */
  @Input() brokerStale = false;
  /** The broker's keys are not set any more: its portfolio is only its last copy, and can be deleted. */
  @Input() brokerOff = false;
  @Output() brokerChange = new EventEmitter<Partial<BrokerSettings>>();
  @Output() countWithChange = new EventEmitter<string[]>();
  @Output() moveBudget = new EventEmitter<number>();
  @Output() askAi = new EventEmitter<void>();

  @Output() settings = new EventEmitter<PortfolioSettings>();
  /** Open this stock's row details (to edit the position). */
  @Output() open = new EventEmitter<string>();
  @Output() remove = new EventEmitter<string>();
  @Output() undo = new EventEmitter<void>();
  @Output() selectPortfolio = new EventEmitter<string>();
  @Output() addPortfolio = new EventEmitter<string>();
  @Output() renamePortfolio = new EventEmitter<string>();
  @Output() removePortfolio = new EventEmitter<void>();
  @Output() exportBook = new EventEmitter<void>();
  /** The text of a file chosen for import. */
  @Output() importBook = new EventEmitter<string>();

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('settingsButton') settingsButton?: ElementRef<HTMLButtonElement>;
  /** The bar: its fields are open under "Settings". Closed at first: they are entered once and seldom changed. */
  settingsOpen = false;

  /** Which small form is open beside the portfolio names: none, a new portfolio, or a new name for the shown one. */
  /** What is open in place of the three links: a name being typed, or the question asked before a portfolio is deleted. */
  naming: 'none' | 'new' | 'rename' | 'delete' = 'none';
  nameDraft = '';
  /** What the plan says about each stock in the table, by symbol. */
  private plans = new Map<string, HoldingPlan>();
  /**
   * The words of the "Plan" column that have no line of their own above the table (KEEP, NO OPINION), each with the
   * plan's own sentence: shown under the table, so that what a row says can be read without hovering it.
   */
  planWords: PlanWord[] = [];
  /** Which column the rows of the table follow, and which way: the biggest holding first until a heading is clicked. */
  get sort(): RowSort {
    return (this.orders.find(it => it.column !== 'group') as RowSort | undefined) ?? DEFAULT_SORT;
  }

  /**
   * The columns the rows follow, the first deciding first: the biggest share of the portfolio to start with. One
   * after a plain click on a heading; a click with the Shift key held adds a column as the next key (the owner:
   * "I need tables to support sorting by multiple coluns"). "Group" is one of the columns.
   */
  orders: RowOrder<OwnColumn>[] = [DEFAULT_SORT];
  private every = false;
  /** The rows as last ordered, with what they were ordered from, so the table is not sorted again on every look at it. */
  private ordered?: {
    from: PositionRow[], orders: RowOrder<OwnColumn>[], plans: Map<string, HoldingPlan>, groups: TiedGroups, cases: Map<string, StockCase>,
    reading?: Reading, rows: PositionRow[],
  };

  readonly money = money;
  readonly signedMoney = signedMoney;
  readonly signedPercent = signedPercent;
  readonly shareCount = shareCount;
  /** What "bad case" and "good case" are. */
  readonly casesNote = CASES_CARD_NOTE;
  /** The box's title, which texts elsewhere on the page point to. */
  readonly title = PLAN_BOX;
  /** The heading of the table of holdings. */
  readonly ownTitle = OWN_TABLE;
  /** The names of the two fields, which the plan points to. */
  readonly cashLabel = CASH_LABEL;
  readonly limitLabel = LIMIT_LABEL;
  /** The third field: a second limit of the user's own, the share of the portfolio to keep in cash. */
  readonly keepLabel = KEEP_OUT_LABEL;
  readonly keepTooltip = 'The share of this portfolio you want to keep in cash, whatever the plan offers: cash is the part that ' +
    `cannot fall with your stocks. The plan says when you are under it, and "${MOVE_TITLE}" leaves that money unspent. ` +
    'Leave it empty to keep nothing back.';
  readonly cashTooltip = 'The cash in this account. The portfolio is worth your stocks at today\'s prices plus this cash ' +
    '(and, on the portfolio Alpaca keeps, the money set aside for buys that wait there). ' +
    'The sizes in the plan are shares of that worth; they do not depend on how much of it is cash.';
  /**
   * Shown in that field while it is empty. It showed the limit the plan starts from, a grey "10 %", and a review
   * found that it read as a value already entered beside the plan's step asking to set one; the starting value is
   * said under the fields instead, in the figure of the limit.
   */
  readonly limitPlaceholder = 'not set';
  readonly limitTooltip = 'The most you are willing to lose on one stock in a bad half-year, as a share of this portfolio. ' +
    `Until you enter your own number the plan starts from ${DEFAULT_LIMIT_PERCENT}. ` +
    // Blind review 62 found the Buy plan's own loss setting beside this one with nothing to tell them apart; since
    // 2026-11-29 that setting is in "This week's buy", named "Loss budget" there.
    `"${MOVE_TITLE}" has its own "Loss budget": what its picks together may lose.`;
  /** What "Held" counts against: the plan keeps a stock for the 26 weeks the tests followed. */
  readonly heldColumnTooltip = 'How long you have held it. The tests followed each stock for 26 weeks (6 months), ' +
    'so the plan keeps it that long.';
  /** What the "Plan" column is: the plan's steps, turned around so that each stock says which one it is under. */
  /**
   * What the "Plan" column is. The words that have no line of their own in the plan above (KEEP, NO OPINION) are
   * explained under the pointer in each row; their sentences are repeated here because a heading can be reached
   * with the keyboard and a cell cannot.
   */
  get planColumnTooltip(): string {
    const words = this.planWords.map(word => `${word.verb}: ${word.text}`).join('\n');
    return 'What today\'s plan says about this stock. Point at a word for its sentence. The reasons are in ' +
      '"How the plan was tested", at the bottom of the page.' + (words ? `\n\n${words}` : '');
  }

  get hasPositions(): boolean {
    return this.view.rows.length > 0;
  }

  /**
   * The room held for the table while the first prices arrive: its heading, a row a holding, and the lines over and
   * under it. Close enough to what comes that the boxes under this one do not jump.
   */
  get waitingHeight(): number {
    return 225 + this.view.rows.length * 37;
  }

  /** The holdings in the order the table shows them: by the column chosen, the biggest holding first to start with. */
  get rows(): PositionRow[] {
    const from = this.view.rows, {orders, plans, groups} = this, cases = this.caseMap, reading = this.standsReading;
    if (this.ordered?.from !== from || this.ordered.orders !== orders || this.ordered.plans !== plans || this.ordered.groups !== groups
      || this.ordered.cases !== cases || this.ordered.reading !== reading) {
      this.ordered = {from, orders, plans, groups, cases, reading, rows: this.inOrder(from)};
    }
    return this.ordered.rows;
  }

  /** The holdings in the order of the columns chosen. */
  private inOrder(from: PositionRow[]): PositionRow[] {
    const {orders, plans} = this, first = orders[0];
    if (orders.length === 1 && first.column === 'group') {
      // By group alone: the holdings that move together side by side (those in no group go to the top when turned round).
      return byGroup(from, row => row.symbol, this.groups, first.direction);
    }
    if (orders.length === 1 && first.column !== 'swings' && first.column !== 'against' && first.column !== 'ai') {
      return sortedRows(from, first as RowSort, plans);
    }
    // Several columns. A holding in no group has nothing in "Group" and comes last in it, as in every other column.
    const groups = groupBySymbol(this.groups);
    return inOrders(from, orders.map(order => ({
      keyOf: order.column === 'group' ? (row: PositionRow) => groups.get(row.symbol)?.index
        // How much the price swings, and how many things speak against the stock: the most first.
        : order.column === 'swings' ? (row: PositionRow) => this.caseMap.get(row.symbol)?.volatility
        : order.column === 'against' ? (row: PositionRow) => this.caseMap.get(row.symbol)?.against.length
        // The AI's word: the one that asks for attention first ("rethink", then "watch", then "fine").
        : order.column === 'ai' ? (row: PositionRow) => heldRank(this.standsReading, row.symbol)
        : (row: PositionRow) => positionKey(row, order.column as SortColumn, plans),
      direction: order.direction,
    })), row => row.symbol);
  }

  /**
   * A click on a column heading: the rows follow that column, and a second click turns them around. With the Shift
   * key held the column is added to the order instead: rows level in the columns before it follow this one.
   */
  sortBy(column: OwnColumn, event?: { shiftKey?: boolean }): void {
    // The two of a stock's case, and the AI's word, start with the most: the most swings, the most against it, the
    // words that ask for attention first.
    const fromTheTop = column === 'group' || (column !== 'swings' && column !== 'against' && column !== 'ai' && readsFromTheTop(column));
    this.orders = ordersAfterClick(this.orders, column, fromTheTop, !!event?.shiftKey);
  }

  /** The way of "Group" while it is the first column the rows follow; nothing otherwise. */
  get groupSort(): 'asc' | 'desc' | undefined {
    return this.orders[0]?.column === 'group' ? this.orders[0].direction : undefined;
  }

  get groupSortedAs(): 'ascending' | 'descending' | null {
    return ariaSortOf(this.orders, 'group');
  }

  /** For a heading's arrow: which way its column goes in the order, the first key or a later one; null for no key. */
  wayOf(column: OwnColumn): 'asc' | 'desc' | null {
    return directionIn(this.orders, column) ?? null;
  }

  /**
   * Whether a row ends with the button that removes its holding: always in "What you own" on the Portfolio view,
   * which has one set of columns and no choice of them (the owner, 2026-11-29: "consolidate the info and remove the
   * buttons").
   */
  get showsRemove(): boolean {
    return this.allColumns || this.part === 'own';
  }

  /** At the pointer on a holding's value: how it was bought. "60 shares · paid 60.00 a share · 65.20 now · bought Oct 15, 2026". */
  boughtTip(row: PositionRow): string {
    const position = row.view.position, now = row.view.price;
    return [
      `${shareCount(position.shares)} ${position.shares === 1 ? 'share' : 'shares'}`, `paid ${position.price.toFixed(2)} a share`,
      ...(now === undefined ? [] : [`${now.toFixed(2)} now`]), ...(position.day ? [`bought ${this.day(row)}`] : []),
    ].join(' · ');
  }

  /** A click on "Key columns" or "All columns": shown at once, and the page is told, so the lists follow. */
  showColumns(all: boolean): void {
    if (all !== this.allColumns) {
      this.allColumns = all;
      this.allColumnsChange.emit(all);
    }
  }

  /** Which of the app's three marks a row's stock carries, as the class the shared mark is drawn with. */
  markClass(row: PositionRow): string {
    return row.verdict === 'DIP' ? 'dip' : row.verdict === 'WATCH' ? 'watch' : 'pass';
  }

  /** The company's name for a row, or nothing when it is not known or is only the symbol again. */
  nameOf(row: PositionRow): string {
    const name = this.names[row.symbol];
    return name && name !== row.symbol ? name : '';
  }

  /** The row whose stock has the keyboard (not a click of the pointer). */
  private keyboardOn?: string;

  onStockFocus(row: PositionRow, event: FocusEvent): void {
    const button = event.target as HTMLElement | null;
    this.keyboardOn = button?.matches?.(':focus-visible') ? row.symbol : undefined;
  }

  onStockBlur(): void {
    this.keyboardOn = undefined;
  }

  /**
   * What shows on a row's stock. Under the pointer: the company's name, as the owner of the page asked. With the
   * keyboard on it: the name, then what the cells of the row say to a pointer, each under the name of its column.
   * Those explanations were out of reach of the keyboard, and the stock is the row's one tab stop.
   */
  stockTip(row: PositionRow): string {
    const name = this.nameOf(row);
    if (this.keyboardOn !== row.symbol) {
      return name;
    }
    const cases = row.risk && row.cases
      ? [`Bad case: ${this.badCaseTooltip(row)}`, `Good case: ${this.goodCaseTooltip(row)}`] : [];
    // The AI's word last, under its own name: it is not one of the tested figures before it.
    const ai = this.hasHeldAi && this.heldCell(row.symbol) ? [`${STANDS_TITLE} (${NOT_TESTED}): ${this.aiTip(row.symbol)}`] : [];
    return [name, this.planTooltip(row), ...cases, ...ai].filter(Boolean).join('\n');
  }

  /** What a column heading tells a screen reader: which way its column is sorted, or nothing while the rows follow another. */
  sortedAs(column: OwnColumn): 'ascending' | 'descending' | null {
    return ariaSortOf(this.orders, column);
  }

  get activeName(): string {
    return this.book.portfolios.find(it => it.id === this.book.active)?.name ?? '';
  }

  /** Asked once before a portfolio is deleted: its name, and what goes with it. */
  get deleteQuestion(): string {
    const stocks = Object.keys(this.portfolio.positions).length;
    const sales = this.portfolio.sales?.length ?? 0;
    const record = sales ? `the record of its ${sales} sale${sales === 1 ? '' : 's'}` : '';
    return stocks === 0 ? `Delete "${this.activeName}"${record && ` with ${record}`}? It holds no stocks.`
      : `Delete "${this.activeName}" with its ${stocks} stock${stocks === 1 ? '' : 's'}${record && ` and ${record}`}?`;
  }

  /** The holding whose removal is being asked about, in a row under its own. */
  removing?: string;
  /**
   * A removal asked about here: where its stock stood among the rows, the notice that stood before it, and, once the
   * page has said it, the notice that says it. That notice stands where the stock was until another replaces it.
   */
  private removed?: { index: number, before?: BookNotice, notice?: BookNotice };

  /** "Remove AMZN (10 shares) from what you own? Nothing is sold." */
  removeQuestion(row: PositionRow): string {
    const shares = row.view.position.shares;
    return `Remove ${row.symbol} (${shareCount(shares)} ${shares === 1 ? 'share' : 'shares'}) from what you own? Nothing is sold.`;
  }

  /** The × of a row asks first. A second click on it asks the same, and the × of another row asks about that one. */
  askRemove(symbol: string): void {
    this.removing = symbol;
  }

  /** "Keep it", or Escape: the question closes and the keyboard is back on the row's ×. */
  keepHolding(): void {
    const symbol = this.removing;
    this.removing = undefined;
    if (symbol) {
      setTimeout(() => this.host?.nativeElement.querySelector<HTMLElement>(`button[data-remove="${symbol}"]`)?.focus());
    }
  }

  /** "Remove it": the page removes the holding, and its notice, with Undo, will stand where the row was. */
  confirmRemove(): void {
    const symbol = this.removing;
    this.removing = undefined;
    if (!symbol) {
      return;
    }
    this.removed = {index: Math.max(0, this.rows.findIndex(row => row.symbol === symbol)), before: this.notice};
    this.remove.emit(symbol);
  }

  /** The notice of the removal asked about here, while it is the page's notice: the first one after it. */
  get removedNotice(): BookNotice | undefined {
    const removed = this.removed;
    if (!removed || !this.notice) {
      return undefined;
    }
    if (!removed.notice && this.notice !== removed.before) {
      removed.notice = this.notice;
    }
    return this.notice === removed.notice ? this.notice : undefined;
  }

  /** Where that notice stands: before the row now at the removed stock's place, or after the last. -1: nowhere. */
  get removedAt(): number {
    return this.removedNotice ? Math.min(this.removed!.index, this.rows.length) : -1;
  }

  /** Every column of the table, for a row that spans it. */
  get columnCount(): number {
    return this.totalsSpan + 2 + this.totalsRest;
  }

  /** "Delete it": the answer to that question. The page removes the portfolio and still offers to take it back. */
  confirmDelete(): void {
    this.naming = 'none';
    this.removePortfolio.emit();
  }

  /**
   * The portfolio summed up beside "What you own", once: what it is all worth with its cash, then its two parts (the
   * stocks, the cash) with their shares, then the result since bought. It was said twice, with two different worths
   * ("worth $15,000" here and "Worth with cash $20,000" under the fields; figures made up, the case of the owner's picture of 2026-11-29). Without
   * cash the stocks are the whole: no "Worth" and no "Cash". Nothing without prices: the headline says how many then.
   */
  get worthFacts(): OwnFact[] {
    const s = this.view.summary, cash = this.portfolio.cash ?? 0, total = this.view.portfolioValue;
    if (this.loading || this.unvalued || s.value === undefined) {
      return [];
    }
    const without = this.without;
    const part = (amount: number) => {
      const share = total && total > 0 ? amount * 100 / total : undefined;
      const said = share === undefined ? '' : share > 0 && share < 0.5 ? 'under 1%' : `${Math.round(share)}%`;
      const parts = [said, without].filter(Boolean).join(', ');
      return money(amount) + (parts ? ` (${parts})` : '');
    };
    const count = this.summary.count;
    const since: OwnFact = {label: 'Since bought', value: `${signedMoney(s.gain)} (${signedPercent(s.gainPercent)})`, tone: this.gainClass(s.gainPercent)};
    if (!(cash > 0) || total === undefined) {
      return [{label: count, value: money(s.value) + (without ? ` (${without})` : '')}, since];
    }
    return [
      {label: 'Worth', value: money(total) + (without ? ` (${without})` : ''), tip: this.cashText},
      {label: count, value: part(s.value), swatch: 'stocks'},
      {label: 'Cash', value: part(cash), swatch: 'cash'},
      since,
    ];
  }

  /** The split of the worth into the stocks and the cash, as shares of it, for the thin bar beside the figures. */
  get split(): { stocks: number, cash: number } | undefined {
    const s = this.view.summary, cash = this.portfolio.cash ?? 0, total = this.view.portfolioValue;
    if (this.loading || this.unvalued || s.value === undefined || !(cash > 0) || !total || !(total > 0)) {
      return undefined;
    }
    return {stocks: s.value / total * 100, cash: cash / total * 100};
  }

  readonly marketSinceHelp = MARKET_SINCE_HELP;

  /**
   * The headline's parts, for the page to set its two figures stronger than the words around them: how many
   * stocks, what they are worth, the result so far, and whether that result is a gain or a loss. Without a price
   * there is only the count.
   */
  get summary(): { count: string, worth?: string, result?: string, tone: string } {
    const s = this.view.summary;
    const count = `${s.count} stock${s.count === 1 ? '' : 's'}`;
    return s.value === undefined ? {count, tone: ''} : {
      count,
      worth: money(s.value),
      result: `${signedMoney(s.gain)} (${signedPercent(s.gainPercent)})`,
      tone: this.gainClass(s.gainPercent),
    };
  }

  /**
   * "The same money in the market on the same days: +$310 (+2.4%). Your stocks are $95 ahead of it."
   * Right under the headline it is compared with; then, until the money has been in for 6 months, that it is too
   * early to mean much. Nothing while no stock can be compared (no purchase date, no price, or the market's
   * figure not loaded yet).
   */
  get marketLines(): string[] {
    return againstMarketLines(againstMarket(this.view.rows.map(row => row.view)));
  }

  /**
   * The same comparison as figures with their names, beside the headline. While no stock can be compared and some
   * have no purchase date, one figure says what the comparison needs.
   */
  get ownFacts(): Fact[] {
    const market = againstMarketFacts(againstMarket(this.view.rows.map(row => row.view)));
    const undated = this.undatedText;
    const compared = market.length > 0 || !undated ? market : [{label: 'Compared with the market', value: 'needs a purchase date', tip: undated}];
    // Then how far the stocks are one bet, as the page hands it in.
    return this.bet.length === 0 ? compared : [...compared, ...this.bet];
  }

  /**
   * The two cases of the marked stocks at once, for a row at the foot of the table: the sums of its two "case"
   * columns, with the bad one as a share of the portfolio. From two marked stocks; one has both figures in its row.
   */
  get totals(): { label: string, bad: string, share: string, good: string, tip: string } | undefined {
    const s = this.view.summary;
    if (s.togetherLoss === undefined || s.togetherCount < 2) {
      return undefined;
    }
    return {
      label: `${s.togetherCount === 2 ? 'Both' : `All ${s.togetherCount}`} marked DIP at once`,
      bad: signedMoney(-s.togetherLoss),
      share: s.togetherPercent === undefined ? '' : `${s.togetherPercent.toFixed(1)}% of this portfolio`,
      good: s.togetherGain === undefined ? '' : signedMoney(s.togetherGain),
      tip: this.togetherLines.join(' '),
    };
  }

  /** How many columns stand before the two "case" columns, and after them when every column is shown. */
  get totalsSpan(): number {
    return 5 + (this.showGroup ? 1 : 0) + (this.showHeld ? 1 : 0) + (this.showMarket ? 1 : 0) + (this.hasStockCases ? 1 : 0);
  }

  get totalsRest(): number {
    return (this.hasStockCases ? 1 : 0) + (this.allColumns ? 3 + (this.hasDates ? 1 : 0) : 0) + (this.showsRemove ? 1 : 0) + (this.hasHeldAi ? 1 : 0);
  }

  // ---- A column that says the same in every row is said once, over the table ----

  /**
   * What a column says in every row, when it says the same in all of them: the owner's picture (2026-11-29) had nine
   * stocks bought the same day, with "A", "week 1 of 26" and "+1.3%" in each of the nine rows. One row alone keeps its
   * columns: a table of one says everything once already.
   */
  private sameIn(column: SameColumn): string | undefined {
    const rows = this.view.rows;
    if (rows.length < 2) {
      return undefined;
    }
    const said = rows.map(row => column === 'group' ? this.groupOf.get(row.symbol)?.letter
      : column === 'held' ? (row.view.position.day && !this.heldNote(row) ? this.held(row) : undefined)
        : row.view.indexPercent === undefined ? undefined : this.signedPercent(row.view.indexPercent));
    return said[0] !== undefined && said.every(it => it === said[0]) ? said[0] : undefined;
  }

  get showGroup(): boolean {
    return this.hasGroups && this.sameIn('group') === undefined;
  }

  get showHeld(): boolean {
    return this.hasDates && this.sameIn('held') === undefined;
  }

  get showMarket(): boolean {
    return this.hasDates && this.sameIn('market') === undefined;
  }

  /**
   * The line over the table: each column said once, under its own name and with its own explanation. "Held" is left
   * out while the figures beside "What you own" say how long the money has been in (it is early): it would be said twice.
   */
  get sameFacts(): Fact[] {
    if (this.loading) {
      return [];
    }
    const group = this.sameIn('group'), held = this.sameIn('held'), market = this.sameIn('market');
    const heldSaid = this.ownFacts.some(it => it.label === 'Held');
    return [
      ...(group ? [{label: 'Group', value: group, tip: this.groupTipOf(this.view.rows[0].symbol)}] : []),
      ...(held && !heldSaid ? [{label: 'Held', value: held, tip: this.heldColumnTooltip}] : []),
      ...(market ? [{label: 'Market since', value: market, tip: MARKET_SINCE_HELP}] : []),
    ];
  }

  // ---- The AI's word on each stock held: a column of its own ("AI native", the owner, 2026-11-29) ----

  readonly aiColumn = AI_COLUMN;
  readonly aiColumnHeading = AI_COLUMN.replace('not tested', 'not tested');
  readonly heldColumnHelp = HELD_COLUMN_HELP;

  /** The column is there once the AI has said a word on a stock this portfolio holds. */
  get hasHeldAi(): boolean {
    const held = this.standsReading?.held;
    return !this.loading && !!held && this.view.rows.some(row => !!held[row.symbol]);
  }

  heldCell(symbol: string): AiCell | undefined {
    return heldCellOf(this.standsReading, symbol);
  }

  /** Asked of other holdings: its words are grey and struck through, and the pointer says why. */
  get heldAiOld(): boolean {
    const reading = this.standsReading;
    return !!reading && readingIsOld(reading, this.view.rows.map(row => row.symbol));
  }

  /** At the pointer on a row's word: its sentence, and that it was asked of other stocks when it was. */
  aiTip(symbol: string): string {
    const cell = this.heldCell(symbol);
    if (!cell) {
      return 'Not asked about this stock yet. "Ask again" above has it read with the others.';
    }
    return (this.heldAiOld ? `${this.standsOld}: this word was for those. ` : '') + `${cell.said}. ${cell.tip}`;
  }

  /** Under the table, in sight: when the three cases were tested, and that it can be worse. */
  readonly casesLimit = CASES_LIMIT;

  /** A stock of the table has tested cases (it is marked DIP): the line about the cases has something to be about. */
  get hasCases(): boolean {
    return this.view.rows.some(row => !!row.risk && !!row.cases);
  }

  /**
   * What the entries in the fields come to, as figures with their names under the fields: what the portfolio is
   * worth with its cash and how much of it the cash is, the limit in dollars, the share kept outside stocks in
   * dollars with whether the cash covers it, and both sides of the level picked for taking a profit in its test.
   */
  get settingFacts(): Fact[] {
    // The worth with its cash and the cash's share are said once, beside "What you own" (`worthFacts`).
    const facts: Fact[] = [];
    const limit = this.limitText;
    if (limit) {
      // Under the name of its field: "Limit on one stock" beside sizes that are larger read as a cap on what goes in.
      const about = [this.view.limitIsDefault ? `starting value, ${this.view.limitPercent}%` : '', this.without].filter(Boolean);
      facts.push({label: LIMIT_LABEL, value: money(this.view.budget) + (about.length ? ` (${about.join('; ')})` : ''), tip: limit});
    }
    const reserve = this.view.reserve, kept = this.reserveText;
    if (reserve && kept) {
      // A holding without a price: the amount to keep is the least it can be, and "covers it" cannot be said.
      const least = reserve.atLeast ? 'at least ' : '';
      const stands = reserve.short >= NO_GAP_UNDER ? `: cash is ${least}${money(reserve.short)} short` : reserve.atLeast ? '' : ': cash covers it';
      facts.push({label: 'Kept outside stocks', value: `${least}${money(reserve.dollars)}${stands}`, tip: kept});
    }
    const level = this.profitLevel, sides = level === undefined ? undefined : takeProfitFigures(level);
    if (level !== undefined && sides) {
      // Each says by itself what it is: where one runs onto the next line, it is still read alone.
      facts.push({label: `In the test at +${level}%, ended with a loss`, value: sides.loss, tip: this.profitText},
        {label: `In the test at +${level}%, made on average`, value: sides.mean, tip: this.profitText});
    }
    return facts;
  }

  trackByLabel(_: number, fact: Fact): string {
    return fact.label;
  }

  /**
   * The box has explanations to keep behind its one control: what the entries come to, or, once it holds
   * something and the prices are in, what is said about the table.
   */
  get hasAbout(): boolean {
    return this.savedIn !== 'checking' && (!!this.cashText || !!this.limitText || !!this.reserveText || !!this.profitText
      || (this.hasPositions && !this.loading) || !this.hasPositions);
  }

  /**
   * While the portfolio holds nothing: what a row will show once it does. Explanation, so behind "How to read this
   * box"; in sight it stood as a second sentence after the instruction (the owner, 2026-11-29: too verbose).
   */
  readonly rowsAbout = 'Each stock you own gets a row here: how it is doing, how it compares with the market, and what a ' +
    'bad or a good half-year could mean for it.';

  /**
   * Whether a line of the comparison with the market is the one that says it is too early to tell. The first
   * figure a reader meets here is the result so far, often a loss in red; this sentence is what puts it in
   * proportion, so the page sets it in the full ink and not in the grey of a note.
   */
  saysTooEarly(line: string): boolean {
    return line.startsWith('Too early');
  }

  /**
   * How a purchase or a sale is told to the page: said under the table once a portfolio holds something. A stock
   * that is owned is acted on from its details (its symbol here opens them). One that is not owned yet has no row
   * in this table and no form in its details (the owner had "Enter what you hold" removed from them): its first
   * purchase is recorded from its row in "Could add".
   */
  readonly howToChange = `Bought or sold? Click its symbol to record it. A new stock: "Add" in "${MOVE_TITLE}".`;

  /** What the user's limit comes to in dollars, once it is known. */
  /**
   * Under the fields, for a limit of a quarter of the portfolio or more: what it comes to, and what to enter if the
   * number was meant as dollars. Review 14 typed 50 meaning $50, and it was taken as half the portfolio without a
   * word: every other place on the page says the limit in dollars. A wide limit is still taken; it is the user's.
   */
  get limitWarning(): string {
    const percent = this.view?.limitPercent, worth = this.view?.portfolioValue, budget = this.view?.budget;
    if (this.loading || this.view?.limitIsDefault || percent === undefined || percent < WIDE_LIMIT
      || worth === undefined || !(worth > 0) || budget === undefined) {
      return '';
    }
    // Two short sentences (the owner, 2026-11-29: the two long ones were "too verbose and hard to understand").
    const part = percent >= 100 ? 'the whole portfolio' : percent > 50 ? 'over half the portfolio' : percent === 50 ? 'half the portfolio'
      : percent > WIDE_LIMIT ? 'over a quarter of the portfolio' : 'a quarter of the portfolio';
    return `${percent}% means you accept losing ${money(budget)} on one stock: ${part}. ` +
      // To three figures: at two, "0.11" for $50 of $43,900 came to $48.
      `Meant $${percent}? Enter ${Number((percent / worth * 100).toPrecision(3))}.`;
  }

  get limitText(): string {
    if (this.loading || this.unvalued || this.view.budget === undefined) {
      return '';
    }
    // Both say what the number is a limit of (a loss, not what can be put in: the sizes beside it are larger). The
    // sentence stands beside the two fields, so it names the field to fill in rather than saying where it is.
    return this.view.limitIsDefault
      ? `The plan assumes you accept to lose ${money(this.view.budget)} on one stock: the app's starting value, ` +
        `${this.view.limitPercent}% of this portfolio. Enter your own under "${LIMIT_LABEL}".`
      // Under the field "Most I can lose on one stock", which says what the number is: only what it comes to in dollars.
      : `${this.view.limitPercent}% of this portfolio is ${money(this.view.budget)}. No size in the plan goes above what fits it.`;
  }

  /**
   * What the share to keep outside stocks comes to. It stands under the field that shows the share, so it says
   * only what the field does not: that share in dollars, and whether the cash covers it.
   */
  /**
   * The fourth setting, a level of the user's own for taking a profit: there because taking a profit passed its test
   * at these levels (pre-registered #9), and only while it offers one. A choice among them, not a number to type.
   */
  readonly profitLabel = TAKE_PROFIT_LABEL;
  readonly profitLevels: readonly number[] = takeProfitOffer().map(it => it.level);
  // At most 50 words (a review of the page's words, 2026-11-28: 84). "no level" is the field's first choice, in sight.
  readonly profitTooltip = 'Your own level for taking a profit on a DIP in its first 6 months: once it is up that much, the plan ' +
    'says so, with a sell order\'s price. Tested: selling there made a loss rarer but gave less on average than keeping; ' +
    'the plan still says KEEP.';

  /** The level in force: the portfolio's, when it is one that is on offer. A level the tests do not offer counts as none. */
  get profitLevel(): number | undefined {
    const level = this.portfolio.takeProfitPercent;
    return level !== undefined && this.profitLevels.includes(level) ? level : undefined;
  }

  /**
   * Under the fields, while a level is picked: what that level did in the test, both sides, and which stocks it
   * counts for. A portfolio typed in from a broker's list has no purchase days: the level then names nothing, and
   * this is where the page says why.
   */
  get profitText(): string {
    const level = this.profitLevel;
    return level === undefined ? ''
      : `${takeProfitBrief(level)} It counts for the stocks you bought as a DIP, in their first 6 months: ` +
        'a stock needs its purchase day for that.';
  }

  get reserveText(): string {
    const reserve = this.view.reserve;
    if (this.loading || this.unvalued || this.view.portfolioValue === undefined) {
      return '';
    }
    if (!reserve) {
      // An empty field says nothing about itself: what it is for, until a share is entered.
      // ("What you keep outside stocks" is the share that is set: with none set, the cash is not called that.)
      return `No share is set to keep outside stocks. Enter one under "${KEEP_OUT_LABEL}" to have the plan and ` +
        `"${MOVE_TITLE}" leave it in cash.`;
    }
    const share = `${shareText(reserve.percent)}% of this portfolio is`;
    if (reserve.atLeast) {
      // A holding without a price adds nothing to what the portfolio is worth, so the amount to keep is the least
      // it can be: a gap is at least that gap, and "covers it" cannot be said.
      return `${share} at least ${money(reserve.dollars)}, because a stock has no price: ` +
        (reserve.short >= NO_GAP_UNDER ? `your cash is at least ${money(reserve.short)} short of it.`
          : 'whether your cash covers it cannot be said until the price loads.');
    }
    const stands = reserve.short >= NO_GAP_UNDER ? `is ${money(reserve.short)} short of it` : 'covers it';
    return `${share} ${money(reserve.dollars)}: your cash ${stands}.`;
  }

  /** "This portfolio is worth $40,000: these stocks plus $120 in cash (0.3%)." Only when cash is entered. */
  get cashText(): string {
    const cash = this.portfolio.cash, total = this.view.portfolioValue;
    if (this.loading || this.unvalued || !cash || total === undefined) {
      return '';
    }
    // The cash is in the field above and what the stocks are worth is in the table's headline: this adds the two up.
    return `With its cash this portfolio is worth ${money(total)}; the cash is ${(cash / total * 100).toFixed(1)}% of it.`;
  }

  /** Why some rows show dashes for the time held and the index comparison. */
  get undatedText(): string {
    const count = this.view.rows.filter(row => !row.view.position.day).length;
    if (count === 0) {
      return '';
    }
    const one = count === 1 && this.view.rows.length > 1;
    const which = count === this.view.rows.length ? 'These stocks have' : one ? 'One stock has' : `${count} stocks have`;
    return `${which} no purchase date, so the app cannot show how long you have held ${one ? 'it' : 'them'} or compare ` +
      `${one ? 'it' : 'them'} with the market. ${one ? 'Click it to add the date.' : 'Click a stock to add its date.'}`;
  }

  /**
   * What the tested bad cases add up to if they happen together, which is how dips in one theme tend to go, and the
   * good cases the same way. Both count from today's prices, so the total since the stocks were bought is said
   * beside each.
   */
  get togetherText(): string {
    return this.togetherLines.join(' ');
  }

  /** The same as two lines, the bad outcome and the good one, so that neither is buried in the other. */
  get togetherLines(): string[] {
    const s = this.view.summary;
    if (s.togetherLoss === undefined) {
      return [];
    }
    const which = s.togetherCount === 1 ? 'your stock marked DIP'
      : `${s.togetherCount === 2 ? 'both' : `all ${s.togetherCount}`} of your stocks marked DIP at once`;
    const share = s.togetherPercent === undefined ? '' : `, ${s.togetherPercent.toFixed(1)}% of this portfolio`;
    // With no gain or loss so far (under half a cent, which shows as $0) each case is the whole of it already.
    const soFar = s.gain !== undefined && Math.abs(s.gain) >= 0.005 ? s.gain : undefined;
    const sinceBought = soFar === undefined || s.sinceBoughtIfBad === undefined ? ''
      : ` ${soFar < 0 ? 'Added to your loss so far' : 'Taken from your gain so far'}, that is ` +
        `${signedMoney(s.sinceBoughtIfBad)} (${signedPercent(s.sinceBoughtIfBadPercent)}) since bought.`;
    const goodSinceBought = soFar === undefined || s.sinceBoughtIfGood === undefined ? ''
      : `, which would be ${signedMoney(s.sinceBoughtIfGood)} (${signedPercent(s.sinceBoughtIfGoodPercent)}) since bought`;
    const good = s.togetherGain === undefined ? [] : [`If the good case did: ${signedMoney(s.togetherGain)}${goodSinceBought}.`];
    return [`If the bad case hit ${which}: ${signedMoney(-s.togetherLoss)}${share}.${sinceBought}`, ...good];
  }

  /**
   * Whether any stock has a purchase date. Three columns need one (how long it has been held, the market since,
   * the date itself); while no stock has one they would be dashes from top to bottom, so they are left out and the
   * note under the table says how to add a date.
   */
  get hasDates(): boolean {
    return this.view.rows.some(row => !!row.view.position.day);
  }

  get unpricedText(): string {
    const symbols = this.loading ? [] : this.view.summary.unpriced;
    // On a day no price arrives at all the plan box says so already: one short line here, not every symbol by name.
    if (this.unvalued && symbols.length > 1) {
      return `No price for any of your ${symbols.length} stocks, so nothing here is valued.`;
    }
    return symbols.length ? `No price for ${symbols.join(', ')}: the quote did not load, so it is left out of the totals.` : '';
  }

  get savedText(): string {
    switch (this.savedIn) {
      case 'database':
        return 'Saved in the database on this computer.';
      case 'memory':
        return 'Not saved: the development server forgets what you enter when it stops.';
      case 'browser':
        return 'Saved in this browser only: the database is not answering. Start the app with "docker compose up -d".';
      default:
        return 'Checking where your portfolios are saved.';
    }
  }

  /** The purchase day, or a dash for a position recorded without one. */
  day(row: PositionRow): string {
    const day = row.view.position.day;
    return day ? new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'}) : '—';
  }

  /**
   * How long the stock has been held, in a few words: the week it is in of the 26 the tests followed, or the
   * number of weeks once it is past them. A dash without a purchase date.
   */
  held(row: PositionRow): string {
    const v = row.view;
    if (v.daysHeld === undefined) {
      return '—';
    }
    return v.beyondTested ? `${Math.floor(v.daysHeld / 7)} weeks` : `week ${v.week} of 26`;
  }

  /**
   * What is unusual about that time, said apart from it: on a line of its own under the weeks, so that one long
   * sentence does not make the column, and with it the whole table, wider than a laptop screen.
   */
  heldNote(row: PositionRow): string {
    if (row.view.daysHeld === undefined || !row.view.beyondTested) {
      return '';
    }
    // The plan keeps a stock that is marked DIP today whenever it was bought (holding it is the same bet as
    // buying it today), and counts its 6 months from today. Saying only that it is older than the tests would
    // contradict the word KEEP beside it.
    return row.verdict === 'DIP' ? 'DIP today: counts from today' : 'longer than the tests followed';
  }

  /** What that note means, in a sentence, where the pointer rests on the cell. Nothing for a cell without a note. */
  heldTip(row: PositionRow): string {
    if (!this.heldNote(row)) {
      return '';
    }
    const longer = 'Held for longer than the 6 months the tests followed.';
    return row.verdict === 'DIP'
      ? `${longer} It is marked DIP today, and holding it is the same bet as buying it today: the plan keeps it and counts its 6 months from today.`
      // In the words of the plan's own line and reason for such a stock (YOUR CALL).
      : `${longer} After that the tests disagree, so the plan has no rule for it.`;
  }

  /**
   * Held for longer than the tests followed, with nothing that starts the count again: worth a second look, so
   * the cell is set in the colour of a warning. A stock marked DIP today is not: the plan covers it as it stands.
   */
  pastTheTests(row: PositionRow): boolean {
    return !!row.view.beyondTested && row.verdict !== 'DIP';
  }

  /** What the bad case would cost, as one amount. Its share of the portfolio is in the explanation, not in the cell. */
  badCase(row: PositionRow): string {
    // Whole dollars: a case is worked out from tests, not counted, and the column keeps one precision.
    return row.risk && row.cases ? signedWholeMoney(-row.risk.loss) : '—';
  }

  /**
   * Every holding has a price, so the limit (a share of what the portfolio is worth) is what it is. While one has
   * none the worth lacks it and the limit is too low: a review saw a stock tagged "over your limit" in its row while
   * the plan, which asks to sell none until the prices load, said KEEP.
   */
  get limitKnown(): boolean {
    return this.view.summary.unpriced.length === 0;
  }

  /** What the worth and the limit leave out while a holding has no price, said beside them: "without AMZN, MSFT". */
  private get without(): string {
    const symbols = this.loading ? [] : this.view.summary.unpriced;
    return !symbols.length ? '' : symbols.length <= 3 ? `without ${symbols.join(', ')}` : `without ${symbols.length} stocks`;
  }

  badCaseTooltip(row: PositionRow): string {
    if (!row.risk || !row.cases) {
      return NOT_MEASURED;
    }
    const share = row.risk.ofPortfolioPercent === undefined ? '' : ` (${row.risk.ofPortfolioPercent.toFixed(1)}% of this portfolio)`;
    const limit = row.risk.overBudget === undefined || !this.limitKnown ? ''
      : `, which is ${row.risk.overBudget ? 'over' : 'within'} your limit of ${money(this.view.budget)}`;
    return `In tests, 1 in 10 stocks like this lost ${row.cases.lossPercent}% or more after 6 months. ` +
      (row.cases.losingMoney ? `${LOSING_MONEY_TIP} ` : '') + `Here that would be the amount shown${share}${limit}.`;
  }

  goodCase(row: PositionRow): string {
    return row.risk && row.cases ? signedWholeMoney(row.risk.gain) : '—';
  }

  goodCaseTooltip(row: PositionRow): string {
    if (!row.risk || !row.cases) {
      return NOT_MEASURED;
    }
    return `In tests, 1 in 10 stocks like this gained ${row.cases.gainPercent}% or more after 6 months. Here that would be the amount shown.`;
  }

  /** What the plan says about this stock; undefined until the plan is worked out. */
  planOf(row: PositionRow): HoldingPlan | undefined {
    return this.plans.get(row.symbol);
  }

  /**
   * "your level: up 18%", beside the plan's word for a stock that is up to the level the user set for taking a
   * profit. The plan's own word stays (KEEP, or SELL SOME for a stock that is over the limit): the level reports.
   */
  levelNote(row: PositionRow): string {
    return this.planOf(row)?.level?.label ?? '';
  }

  /** What "This week's buy" does with a stock where it and the plan disagree; nothing where they agree. */
  moveNote(row: PositionRow): string {
    return this.moveNotes[row.symbol]?.text ?? '';
  }

  /** The amount that goes with the plan's verb: what to keep, or what can be added. Nothing for most stocks. */
  planNote(row: PositionRow): string {
    const plan = this.planOf(row);
    return plan?.amount ?? plan?.add?.label ?? '';
  }

  /**
   * Whether the note beside a stock's verb is an amount that could be bought ("add 4.8% ($2,000)"). Only that one
   * is in the green of BUY. An amount that belongs to another verb ("keep $3,000" beside SELL SOME, "up 19%" beside
   * YOUR LEVEL) is in plain ink: in green, "keep $3,000" read as good news right after an amber SELL SOME.
   */
  noteIsPurchase(row: PositionRow): boolean {
    const plan = this.planOf(row);
    return !!plan && !plan.amount && !!plan.add;
  }

  /** Whether the plan asks for something on this stock: its verb then wears the filled mark it has in the plan's lines. */
  planAsks(row: PositionRow): boolean {
    const plan = this.planOf(row);
    return !!plan && asks(plan);
  }

  /** The plan's own sentence for this stock's step, under its verb; then the one about buying when more can be added. */
  planTooltip(row: PositionRow): string {
    const plan = this.planOf(row);
    if (!plan) {
      return 'The plan is worked out once every price has loaded.';
    }
    // The one place a row's word is explained (the owner's choice: the same sentences used to stand under the
    // table as well, and read as a repeat). Who uses the keyboard finds them in the heading's explanation.
    const move = this.moveNotes[row.symbol];
    return `${plan.verb}: ${plan.text}` + (plan.level ? `\n${plan.level.verb}: ${plan.level.text}` : '') +
      (plan.add ? `\n${plan.add.verb}: ${plan.add.text}` : '') + (move ? `\n${move.tip}` : '');
  }

  /**
   * Said while the plan covers one or two of the stocks: how many the tests found worth holding together, and why.
   * Nothing once it covers that many, when it covers none (the plan then has no opinion on what is owned), or
   * before the plan is worked out.
   */
  get spreadText(): string {
    const covered = [...this.plans.values()].filter(plan => plan.kind === 'hold' || plan.kind === 'trim').length;
    return covered >= 1 && covered < SEVERAL_COUNT ? severalCardNote(covered) : '';
  }

  /**
   * "to do: SELL SOME, BUY": what a portfolio's button says after its name when its plan asks for something. It
   * names what is expected, in the words of the plan's own lines, so that it can be read without opening the
   * portfolio; "to do" keeps it from reading as what the button itself does.
   */
  toDoText(portfolioId: string): string {
    const verbs = this.toDo[portfolioId] ?? [];
    return verbs.length > 0 ? `to do: ${verbs.join(', ')}` : '';
  }

  /**
   * The bar: the dots on a portfolio's tab (the owner, 2026-11-30: "tabs with green/red/neutral dot to signify
   * action", and amber for what asks for a decision). Red: its plan says to sell some of a stock. Amber: it asks for
   * something that is neither a sale nor a purchase (your call on a stock, a setting, a price). Green: there is
   * something to buy. Grey: nothing is asked. No dot while the plan is not worked out.
   */
  dotsOf(portfolioId: string): string[] | undefined {
    const kinds = this.todoOf[portfolioId]?.kinds;
    if (!kinds) {
      return undefined;
    }
    const dots = [
      kinds.includes('trim') ? 'sell' : '', kinds.some(kind => kind !== 'trim' && kind !== 'buy') ? 'decide' : '', kinds.includes('buy') ? 'buy' : '',
    ].filter(Boolean);
    return dots.length ? dots : ['none'];
  }

  /**
   * The portfolio shown is the one a broker keeps (the owner's practice account at Alpaca): its cash and holdings are
   * the broker's, so the bar offers no rename, no delete and no typing of its cash, and it counts no other portfolio.
   */
  get kept(): boolean {
    return isKeptByBroker(this.portfolio);
  }

  /** The other portfolios "Also count" can offer: never the broker's, which is not the owner's real money. */
  get countable(): { id: string, name: string }[] {
    return this.others.filter(other => other.id !== BROKER_ACCOUNT);
  }

  /**
   * In sight, over the figures, when the last try to copy the account failed: they are then an older copy. ("as of"
   * stood only beside the cash, inside "Settings", which is closed.)
   */
  get staleSaid(): string {
    const when = asOfText(this.portfolio.broker?.syncedAt ?? '', new Date());
    return `Alpaca is not answering: what is shown is its copy${when ? ' ' + when : ''}. Orders that wait there may be missing from the table until it answers.`;
  }

  /** "as of 14:05": when the broker's portfolio was last copied, beside its cash. */
  get asOf(): string {
    return asOfText(this.portfolio.broker?.syncedAt ?? '', new Date(), this.brokerStale);
  }

  /** The same in words: at the pointer on the tab, and after its name for a screen reader. */
  tabSays(portfolioId: string): string {
    return this.todoOf[portfolioId]?.says ?? '';
  }

  /** The bar: what "Settings" says while its fields are closed: the limits that are set, in the order of their fields. */
  get settingsSaid(): string {
    const percent = (share: number) => `${+share.toFixed(2)}%`;
    const p = this.portfolio;
    return [
      this.kept && this.brokerSettings ? `trading ${this.brokerSettings.enabled ? 'on' : 'off'}` : '',
      p.lossBudgetPercent == null ? 'limit not set' : `${percent(p.lossBudgetPercent)} a stock`,
      this.moveBudgetPercent !== undefined ? `${percent(this.moveBudgetPercent)} this week's buy` : '',
      p.reservePercent ? `keep ${percent(p.reservePercent)}` : '',
      this.profitLevel !== undefined ? `profit at +${this.profitLevel}%` : '',
    ].filter(Boolean).join(' · ');
  }

  /** At the pointer on "Settings": which fields it opens; and, while one of them warns, the warning itself. */
  get settingsTip(): string {
    const fields = [
      this.cashLabel, this.limitLabel, this.keepLabel, ...(this.profitLevels.length > 0 ? [this.profitLabel] : []),
      ...(this.moveBudgetPercent !== undefined ? [this.moveBudgetLabel] : []), ...(this.countable.length > 0 && !this.kept ? [this.countWithLabel] : []),
    ];
    const warning = this.problem || this.limitWarning;
    return `What the plan works from, to read and to change: ${fields.join(', ')}.` + (warning ? `\n${warning}` : '');
  }

  /** Escape in the open settings: they close, and the keyboard is back on their button. */
  closeSettings(event?: Event): void {
    if (this.settingsOpen) {
      event?.stopPropagation();
      this.settingsOpen = false;
      this.settingsButton?.nativeElement.focus();
    }
  }

  /** A click anywhere outside the open settings closes them. */
  @HostListener('document:click', ['$event'])
  clickedElsewhere(event: Event): void {
    const menu = this.host?.nativeElement.querySelector('.settings-menu');
    if (this.settingsOpen && !(event.target instanceof Node && menu?.contains(event.target))) {
      this.settingsOpen = false;
    }
  }

  weight(row: PositionRow): string {
    return row.view.weightPercent === undefined ? '—' : `${row.view.weightPercent.toFixed(1)}%`;
  }

  gainClass(value?: number): string {
    return value === undefined || Math.abs(value) < 0.05 ? '' : value > 0 ? 'gain' : 'loss';
  }

  trackBySymbol(_: number, row: PositionRow): string {
    return row.symbol;
  }

  trackById(_: number, portfolio: NamedPortfolio): string {
    return portfolio.id;
  }

  /**
   * What was wrong with the last entry in one of the two fields, said under them. It is about the portfolio it was
   * typed for, so it is gone when another portfolio is shown, and when the next entry is taken.
   */
  get problem(): string {
    return this.refused?.portfolio === this.portfolio ? this.refused.text : '';
  }

  readonly moveBudgetLabel = 'Loss budget';
  readonly moveBudgetTooltip = `Loss budget for this purchase, in % of this portfolio: the most the stocks "${MOVE_TITLE}" buys here ` +
    'should lose together in a bad half-year. Above 0, at most 50.';
  readonly countWithLabel = 'Also count';
  readonly countWithTooltip = `The other portfolios "${MOVE_TITLE}" counts as owned and spends from, each with its own cash and limits. ` +
    'Kept with the portfolio shown.';

  readonly trackByOther = (_: number, other: { id: string }) => other.id;

  isCounted(id: string): boolean {
    return this.countWith.includes(id);
  }

  toggleCount(id: string, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.countWithChange.emit(on ? [...this.countWith.filter(it => it !== id), id] : this.countWith.filter(it => it !== id));
  }

  /** The loss budget for this purchase, typed: kept when above 0% and at most 50%; else what was there stays, and a line says why. */
  setMoveBudget(field: HTMLInputElement): void {
    const value = field.value.trim() === '' ? NaN : Number(field.value);
    if (!Number.isFinite(value) || value <= 0) {
      this.refuse(field, this.moveBudgetPercent, 'A loss budget is a share above 0%, so it stays as it was.');
      return;
    }
    const percent = Math.min(50, value);
    field.value = String(percent);
    this.refused = value > 50 ? {portfolio: this.portfolio, text: 'A loss budget is at most 50% of the portfolio: it is 50%.'} : undefined;
    this.moveBudget.emit(percent);
  }

  /**
   * Saves the cash when its field is committed. An emptied field means no cash. An amount below zero is not saved:
   * what was there stays, is put back into the field, and a line under the fields says why.
   */
  setCash(field: HTMLInputElement): void {
    if (unreadable(field)) {
      this.refuse(field, this.portfolio.cash, 'That is not a number, so the cash stays as it was.');
      return;
    }
    const cash = notNegative(field.value);
    if (field.value.trim() !== '' && cash === undefined) {
      this.refuse(field, this.portfolio.cash, 'Cash cannot be less than zero, so it stays as it was.');
      return;
    }
    this.refused = undefined;
    this.emitSettings({cash});
  }

  /**
   * Saves the limit the same way. An emptied field means the limit the plan starts from. The limit is a share of
   * the portfolio, so zero, less, or more than 100 is not saved.
   */
  setBudget(field: HTMLInputElement): void {
    if (unreadable(field)) {
      this.refuse(field, this.portfolio.lossBudgetPercent, 'That is not a number, so the limit stays as it was.');
      return;
    }
    const percent = positive(field.value);
    if (field.value.trim() !== '' && (percent === undefined || percent > 100)) {
      this.refuse(field, this.portfolio.lossBudgetPercent, 'The limit is a share of this portfolio: above 0, at most 100. It stays as it was.');
      return;
    }
    this.refused = undefined;
    this.emitSettings({lossBudgetPercent: percent});
  }

  /**
   * Saves the share to keep outside stocks the same way. An emptied field, or a zero, means none. It is a part of
   * the portfolio, so less than zero, or all of it and more, is not saved.
   */
  setKeep(field: HTMLInputElement): void {
    if (unreadable(field)) {
      this.refuse(field, this.portfolio.reservePercent, 'That is not a number, so the share to keep outside stocks stays as it was.');
      return;
    }
    const percent = notNegative(field.value);
    if (field.value.trim() !== '' && (percent === undefined || percent >= 100)) {
      this.refuse(field, this.portfolio.reservePercent,
        'The share to keep outside stocks is a part of this portfolio: from 0 to under 100. It stays as it was.');
      return;
    }
    this.refused = undefined;
    this.emitSettings({reservePercent: percent || undefined});
  }

  /** Saves the level for taking a profit when one is chosen; "no level" means none. */
  setProfit(field: HTMLSelectElement): void {
    const level = Number(field.value);
    this.refused = undefined;
    this.emitSettings({takeProfitPercent: field.value !== '' && this.profitLevels.includes(level) ? level : undefined});
  }

  /**
   * Hands over all the settings with one of them changed: one that is left out would mean "none". The level for
   * taking a profit is named only when there is one, so that a portfolio without one is handed over as before.
   */
  private emitSettings(change: PortfolioSettings): void {
    // A level in the file that is not on offer is not in force and cannot be shown: it is not carried on, or it
    // would come to life unpicked if that level were ever offered.
    const {takeProfitPercent, ...others} = {
      cash: this.portfolio.cash, lossBudgetPercent: this.portfolio.lossBudgetPercent, reservePercent: this.portfolio.reservePercent,
      takeProfitPercent: this.profitLevel, ...change,
    };
    this.settings.emit(takeProfitPercent === undefined ? others : {...others, takeProfitPercent});
  }

  private refused?: { portfolio: Portfolio, text: string };

  private refuse(field: HTMLInputElement, kept: number | undefined, text: string): void {
    field.value = kept === undefined ? '' : String(kept);
    this.refused = {portfolio: this.portfolio, text};
  }

  /**
   * A name being typed, or the question before a portfolio is deleted, was closed without a change (Cancel, "Keep
   * it", Esc): the three links are back, and the keyboard goes to the one that had opened it. It used to be left
   * on nothing.
   */
  closeNaming(): void {
    const opener = this.naming;
    this.naming = 'none';
    if (opener !== 'none') {
      setTimeout(() => this.host?.nativeElement.querySelector<HTMLElement>(`.manage [data-opens="${opener}"]`)?.focus());
    }
  }

  /** Not there when a test makes the box by hand; the keyboard is then left where it is. */
  constructor(@Optional() private readonly host?: ElementRef<HTMLElement>, @Optional() private readonly ai?: PortfolioAiService) {
  }

  /**
   * The cash as the field shows it: an amount with cents has both of them ("40.50"), as the sentence beside it
   * says "$40.50". The field used to show "40.5".
   */
  get cashValue(): string {
    const cash = this.portfolio.cash;
    return cash === undefined ? '' : Number.isInteger(cash) ? String(cash) : cash.toFixed(2);
  }

  startNaming(kind: 'new' | 'rename'): void {
    this.naming = kind;
    this.nameDraft = kind === 'rename' ? this.activeName : '';
    setTimeout(() => this.nameInput?.nativeElement.focus());   // the field appears on the next render
  }

  submitName(): void {
    const name = this.nameDraft.trim();
    if (!name) {
      return;
    }
    (this.naming === 'new' ? this.addPortfolio : this.renamePortfolio).emit(name);
    this.naming = 'none';
  }

  /** Reads the chosen file and hands its text on; the page checks it before replacing anything. */
  async readImport(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    input.value = '';   // so choosing the same file again is noticed
    this.importBook.emit(text);
  }
}

const NOT_MEASURED = 'Only stocks marked DIP were measured in the tests; this one is not marked now.';
/** The columns about how a stock was bought, shown only with "All columns". */
const BOUGHT_COLUMNS = new Set<SortColumn>(['shares', 'paid', 'now', 'bought']);
/** How many stocks the tests found worth holding together (pre-registered #8). */
const SEVERAL_COUNT = EVIDENCE.several.count;

function positive(text: string): number | undefined {
  const value = Number(text);
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Cash can be zero, but not negative. */

/**
 * Whether a number field holds something it cannot read ("2-0", "e", "."). Such a field hands over an empty text,
 * which would otherwise count as emptied, and emptied means "none": the entry is refused instead.
 */
function unreadable(field: HTMLInputElement): boolean {
  return field.validity?.badInput === true;
}

function notNegative(text: string): number | undefined {
  const value = Number(text);
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 ? value : undefined;
}
