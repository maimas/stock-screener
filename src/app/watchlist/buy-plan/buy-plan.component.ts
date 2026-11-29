import {Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges} from "@angular/core";
import {Subscription} from "rxjs";
import {NgForOf, NgIf} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {Recommendation, SizingInput} from "../recommendations";
import {caseOf, StockCase} from "../case-against";
import {groupBySymbol, groupTip, NO_GROUPS, TiedGroup, TiedGroups} from "../tied-groups";
import {ClaudeViewService} from "../claude-view.service";
import {localDay, ViewsState} from "../claude-view";
import {watchWordsOf} from "./watch-words";
import {MoreComponent} from "../more/more.component";
import {AboutComponent} from "../more/about.component";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {ariaSortOf, directionIn, inOrders, ordersAfterClick, RowOrder} from "../row-order";
import {buildBuyPlan, BuyPlan, BuyPlanInput, DEFAULT_CONFIG, evaluateAmounts} from "./buy-plan";
import {BUY_PLAN, BuyPlanView, ExposureRow, exposuresOf, HeadLine, lessThanAShare, PickRow, TAG_HELP, viewOf} from "./buy-plan-view";
import {countedValue, DEFAULT_BUDGET_PERCENT, elsewhereOf, lookThroughOf, OtherPortfolio, planInputFor, PlanSources} from "./plan-input";
import {scoreboardOf, ScoreboardView, SHADOW_STATUS_KEY} from "./scoreboard-view";
import {StoreService} from "../store.service";
import {FROM_PLAN_INTRO, PurchaseLine, PurchasesFormComponent} from "../purchases-form/purchases-form.component";
import {Trade} from "../position-panel/position-panel.component";
import {Position} from "../positions";
import {FundData, fundHoldingsOf} from "./look-through";
import {aiLineOf, fingerprintOf, PlanReview, reviewRequestOf, ReviewView, reviewViewOf, WatchView} from "./review-view";
import {BuyPlanReviewService, ReviewState, ReviewStep} from "./buy-plan-review.service";

type Column = 'symbol' | 'group' | 'watch' | 'amount' | 'risk' | 'score' | 'bad' | 'typical' | 'good';
/** The columns a first click orders from the top (A first, or the smallest first; buy some first). */
const FROM_THE_TOP = new Set<Column>(['symbol', 'group', 'watch']);

export {BUY_PLAN};

/** What the box says about itself, behind its one "How to read this". */
/** Under the headline: how the plan's amounts stand beside the sizes in "Could add". */
export const BUY_PLAN_VS_COULD_ADD = 'These amounts differ from "Could add": there each is a stock\'s most on its own, ' +
  'here the cash is split between the picks. A forward test (#13) compares this way of splitting, applied to every stock ' +
  'marked DIP BUY without the Watchlist AI\'s word, with the split "Could add" makes; the plan from the Watchlist AI\'s ' +
  'picks is recorded beside it. A verdict in late 2027 at the earliest.';

export const BUY_PLAN_ABOUT = 'The plan picks among the stocks marked DIP BUY that the Watchlist\'s AI says buy some of ' +
  '(among all of them while it was not asked about them in the past week), keeping that AI\'s order within a group, and ' +
  'sizes them for this portfolio. ' +
  'It scores each stock on how little it moved with what you own (fit), on what the tests found for stocks that swing ' +
  'like it (tested) and on facts no test used (context); it picks the best, counting against a stock each pick already ' +
  'from its tied group, sizes the picks so that each carries the same share of the plan\'s risk, and invests as much ' +
  'as keeps a bad half-year of the plan within your loss budget. Type your own amounts in "Buy" to see their figures; ' +
  '"Back to the plan" undoes them. Nothing here is saved, and the plan is not advice. The tag beside a figure says what ' +
  'it rests on:';

/** At the pointer on the picks' "Watchlist AI" heading. */
export const WATCH_HEAD = 'What the Watchlist\'s AI says of each stock, asked about it on its own (never about this ' +
  'portfolio); not tested. The plan picks from the stocks it says buy some of, keeping its order within a group ("1st of A"); ' +
  '"put back" is a stock you put back.';

/**
 * The Buy plan: which of the stocks marked DIP BUY to buy for the portfolio shown, how much of each, how much to
 * keep as cash, how a bad half-year of the whole plan looks, and why, for every number (the owner, 2026-11-28:
 * "any result needs to explain the why"). The engine is buy-plan.ts; this box only shows it and lets the owner
 * change the budget, leave a stock out or type their own amounts. Nothing is saved.
 */
@Component({
  selector: "app-buy-plan",
  standalone: true,
  imports: [NgIf, NgForOf, MatCardModule, MatTooltipModule, MoreComponent, AboutComponent, OrderPlaceComponent, TipOnFocusDirective, PurchasesFormComponent],
  templateUrl: "./buy-plan.component.html",
  styleUrls: ["./buy-plan.component.scss"],
})
export class BuyPlanComponent implements OnChanges, OnInit, OnDestroy {
  /** The stocks marked DIP BUY that the portfolio does not hold, with their tested cases. */
  @Input() recommendations: Recommendation[] = [];
  /** What the portfolio is worth, its limit for one stock and what it holds; none while it is worth nothing. */
  @Input() sizing?: SizingInput;
  @Input() cash?: number;
  /** The dollars kept outside stocks ("Keep outside stocks"); null when none is set. */
  @Input() keep?: number | null;
  @Input() stocks: ReadonlyMap<string, Stock> = new Map();
  /** The case against each stock of "Could add", by symbol; a stock held is worked out here. */
  @Input() cases: Record<string, StockCase> = {};
  @Input() tied: TiedGroups = NO_GROUPS;
  /** The companies' names, by symbol, for the pointer on a symbol. */
  @Input() names: Record<string, string> = {};
  /** Prices are still arriving. */
  @Input() loading = false;
  /** Which portfolio is shown: what the owner changed in the box is forgotten when another one is shown. */
  @Input() portfolioId = '';
  /** What the portfolio shown holds, by symbol: a purchase of a stock held is added to it. */
  @Input() positions: Record<string, Position> = {};
  /** Today, as YYYY-MM-DD: the day a purchase starts from. */
  @Input() today = '';
  /** The name of the portfolio shown, for the form's words. */
  @Input() portfolio = '';
  /** The owner's other portfolios, valued today, that can be counted as owned too. */
  @Input() others: OtherPortfolio[] = [];
  /** The ids of the other portfolios the owner counts. */
  @Input() countWith: string[] = [];
  /** The loss budget kept with the portfolio, in %; none until the owner changed it. */
  @Input() savedBudget?: number;
  /** The owner changed the loss budget: the page keeps it with the portfolio. */
  @Output() budgetChange = new EventEmitter<number>();
  /** The owner changed which other portfolios count: the page keeps the choice with the portfolio. */
  @Output() countWithChange = new EventEmitter<string[]>();

  /** A portfolio was ticked or unticked to count as owned too: the plan is worked out again, and the choice handed on. */
  toggleCount(id: string, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.countWith = on ? [...this.countWith.filter(it => it !== id), id] : this.countWith.filter(it => it !== id);
    this.countWithChange.emit(this.countWith);
    this.work();
  }

  isCounted(id: string): boolean {
    return this.countWith.includes(id);
  }
  /** A symbol was clicked: its details. */
  @Output() open = new EventEmitter<string>();

  readonly title = BUY_PLAN;
  readonly about = BUY_PLAN_ABOUT;
  readonly tagHelp = TAG_HELP;
  /** What each tag means, under "How to read this": the tag as it looks, and its meaning without its name again. */
  readonly tagKey = (['Tested', 'Estimate', 'Context', 'AI'] as const).map(tag => ({tag, means: TAG_HELP[tag].replace(`${tag}: `, '')}));
  /** The link in front of the picks: the keyboard goes on at the first control under the table ("Put back" of a
   *  stock left out, else "Add these" or the form it opened). */
  skipTable(event: Event): void {
    event.preventDefault();
    const table = this.host.nativeElement.querySelector('table.picks')?.closest('.table-scroll');
    for (let next = table?.nextElementSibling; next; next = next.nextElementSibling) {
      const control = next.matches('button, input, a[href]') ? next as HTMLElement
        : next.querySelector<HTMLElement>('button:not([disabled]), input, a[href]');
      if (control) {
        control.focus({preventScroll: true});
        control.scrollIntoView({block: 'nearest'});
        return;
      }
    }
  }

  /** An amount typed below 0 is taken as $0, and said (a review, 2026-11-29: the stock left the buy line silently). */
  amountNote?: string;
  readonly defaultBudget = DEFAULT_BUDGET_PERCENT;
  readonly vsCouldAdd = BUY_PLAN_VS_COULD_ADD;
  readonly scoreHead = 'How well it suits this portfolio, 0 to 100: how little it moved with what you own (weighed 45), ' +
    `its tested cases (35) and facts no test used, such as analysts' views (20); ${DEFAULT_CONFIG.sameGroupPenalty} off ` +
    'for each pick before it in its group, which can take it below 0. The weights were not tested.';
  readonly fromPlan = FROM_PLAN_INTRO;
  readonly watchHead = WATCH_HEAD;
  readonly whyHead = 'The fact that set it apart most from the other picks. "more" gives every reason: the Watchlist AI\'s ' +
    'word, the parts of its score and why this amount.';
  /** Which amounts buy less than one share at today's price; none when every one buys a share or more. */
  partShare?: string;
  /** The Watchlist's AI views, by symbol, as that column last had them: never asked from here. */
  private watched: Record<string, { view: WatchView['view'], short: string }> = {};
  /** What the Watchlist's AI said and compared, as the server keeps it: the plan picks from its "buy some". */
  private viewsState: ViewsState = {views: {}, history: {}, failed: {}};
  /** What of the views the plan last read, to work the plan out again only when that changed. */
  private viewsSeen = '';
  private watching?: Subscription;
  private groups = new Map<string, TiedGroup>();

  budgetPercent = DEFAULT_BUDGET_PERCENT;
  /** Why a loss budget typed was changed into the one kept; none when it was taken as typed. */
  budgetNote?: string;
  leaveOut: string[] = [];
  /** The stocks the owner put back although the Watchlist's AI did not say buy some of them. */
  putBackList: string[] = [];
  /** The amounts the owner typed, by symbol; none while they typed nothing. */
  own?: Record<string, number>;
  orders: RowOrder<Column>[] = [];

  plan?: BuyPlan;
  view?: BuyPlanView;
  /** What the engine was given, kept to work out the owner's own amounts. */
  input?: BuyPlanInput;

  /** The largest shares of the portfolio with its funds opened up; none when no fund held says what it holds. */
  really?: { rows: ExposureRow[], funds: string[] };
  /** How each way of buying did in the shadow books, as the recorder last scored them; none until it kept one. */
  scoreboard?: ScoreboardView;

  /** The AI's review of this plan, its amounts worked out by the engine; none until one is kept for this plan. */
  review?: ReviewView;
  /** Where asking the AI stands: being asked, or why it could not be. */
  aiStep?: ReviewStep;
  private reviewed?: PlanReview;
  /** The plan whose review was last looked up, by its fingerprint. */
  private lookedFor = '';
  private following?: Subscription;

  constructor(private readonly store: StoreService, private readonly reviews: BuyPlanReviewService,
              private readonly views: ClaudeViewService, private readonly host: ElementRef<HTMLElement>) {
  }

  /** Asks the AI to review the plan: the portfolio's id and the plan, never the portfolio's name. */
  askAi(): void {
    if (!this.plan || !this.input) {
      return;
    }
    const body = reviewRequestOf(this.portfolioId, this.plan, this.input, new Map(Object.entries(this.names)));
    if (!body) {
      return;
    }
    this.aiStep = 'asking';
    this.reviews.ask(body).subscribe(step => {
      this.aiStep = step;
      if (step === 'asking') {
        this.followReview();
      }
    });
  }

  /** Types the AI's amounts into "Buy": the box then shows their figures, and "Back to the plan" undoes them. */
  useAi(): void {
    if (this.review) {
      this.own = {...this.review.amounts};
      this.work();
    }
  }

  ngOnDestroy(): void {
    this.following?.unsubscribe();
    this.watching?.unsubscribe();
  }

  /** The review kept for the plan now shown, looked up once a plan (its picks and amounts) changes. */
  private lookUpReview(): void {
    if (!this.portfolioId || !this.plan?.picks.length || !this.input) {
      this.review = undefined;
      return;
    }
    const plan = fingerprintOf(this.plan);
    if (plan === this.lookedFor) {
      this.review = this.reviewed ? reviewViewOf(this.reviewed, this.plan, this.input) : undefined;
      return;
    }
    this.lookedFor = plan;
    this.reviewed = this.review = this.aiStep = undefined;
    this.following?.unsubscribe();
    this.reviews.look(this.portfolioId, plan).subscribe(state => plan === this.lookedFor && this.take(state));
  }

  private take(state: ReviewState | undefined): void {
    if (state?.state === 'done' && state.review && this.plan && this.input) {
      this.reviewed = state.review;
      this.review = reviewViewOf(state.review, this.plan, this.input);
      this.aiStep = undefined;
    } else if (state?.state === 'asking') {
      this.aiStep = 'asking';
      this.followReview();
    } else if (state?.state === 'failed') {
      this.aiStep = state.reason === 'not-installed' ? 'not-installed' : 'failed';
    }
  }

  private followReview(): void {
    if (this.following && !this.following.closed) {
      return;
    }
    const plan = this.lookedFor;
    this.following = this.reviews.follow(this.portfolioId, plan).subscribe({
      next: state => plan === this.lookedFor && this.take(state),
      complete: () => {
        if (this.aiStep === 'asking') {
          this.aiStep = 'failed';
        }
      },
    });
  }

  /** The form for several purchases is open, filled in from the plan. */
  adding = false;
  addLines: PurchaseLine[] = [];
  /** Purchases the owner recorded from the plan: the page saves them, as it does those of "Could add". */
  @Output() trades = new EventEmitter<Trade[]>();

  /** Opens the form for several purchases, a line a pick at today's price, with the plan's amounts or the owner's. */
  addThese(): void {
    this.addLines = (this.plan?.picks ?? []).flatMap(p => {
      const dollars = this.own?.[p.symbol] ?? p.amount;
      const price = this.stocks.get(p.symbol)?.quote?.price;
      return dollars > 0 ? [{
        symbol: p.symbol, dollars, ...(typeof price === 'number' && price > 0 ? {price} : {}),
        ...(this.positions[p.symbol] ? {held: this.positions[p.symbol]} : {}),
      }] : [];
    });
    this.adding = this.addLines.length > 0;
  }

  /** The form was saved: the purchases go to the page together, which records them with one Undo. */
  recorded(trades: Trade[]): void {
    this.adding = false;
    this.trades.emit(trades);
  }

  ngOnInit(): void {
    this.store.load(SHADOW_STATUS_KEY).subscribe(stored => {
      this.scoreboard = stored.available ? scoreboardOf(stored.value) : undefined;
    });
    // What the Watchlist's AI said is kept by the server; it is loaded here too, for a page opened on the Portfolio.
    this.views.start();
    this.watching = this.views.state$.subscribe(state => {
      this.watched = state.views ?? {};
      this.viewsState = state;
      const seen = viewsKey(state);
      if (seen !== this.viewsSeen) {
        this.viewsSeen = seen;
        this.work();
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['portfolioId'] && !changes['portfolioId'].firstChange) {
      this.leaveOut = [];
      this.putBackList = [];
      this.own = undefined;
      this.budgetNote = undefined;
    }
    if (changes['savedBudget'] || changes['portfolioId']) {
      this.budgetPercent = this.savedBudget ?? DEFAULT_BUDGET_PERCENT;
    }
    this.work();
  }

  /** The rows in the order shown: the plan's (best score first), or by the column clicked. */
  /** The headline: what to buy and how much, the bad case against the budget, and the AI's line where it can be asked. */
  get headLines(): HeadLine[] {
    const lines = this.view?.lines ?? [];
    if (!lines.length || !this.portfolioId) {
      return lines;
    }
    const watch = (this.view?.rows ?? []).flatMap(r => this.watched[r.symbol] ? [{symbol: r.symbol, ...this.watched[r.symbol]}] : []);
    return [...lines, aiLineOf(this.review, this.aiStep, watch)];
  }

  readonly byKey = (_: number, line: HeadLine) => line.key;
  /**
   * The rows are known again by their stock: the box works its plan out anew on every amount typed, and without this
   * every row was built anew, so the keyboard lost its place (a review, 2026-11-29: Tab after an amount went to the
   * page itself).
   */
  readonly bySymbol = (_: number, row: { symbol: string }) => row.symbol;

  get rows(): PickRow[] {
    const rows = this.view?.rows ?? [];
    if (this.orders.length === 0) {
      return rows;
    }
    return inOrders(rows, this.orders.map(order => ({
      keyOf: (row: PickRow) => order.column === 'symbol' ? row.symbol : order.column === 'group' ? row.group : row.n[order.column],
      direction: order.direction,
    })), row => row.symbol);
  }

  /** The group a pick is in, for its coloured dot and letter, as the other tables show it. */
  groupOf(symbol: string): TiedGroup | undefined {
    return this.groups.get(symbol);
  }

  groupTipOf(symbol: string): string {
    return groupTip(symbol, this.tied);
  }

  get hasGroups(): boolean {
    return (this.view?.rows ?? []).some(row => !!row.group);
  }

  /** The plan picks from the Watchlist AI's "buy some": each row says what that AI said. */
  get hasWatch(): boolean {
    return (this.view?.rows ?? []).some(row => !!row.watch);
  }

  amountOf(row: PickRow): number {
    return this.own?.[row.symbol] ?? row.amount;
  }

  nameOf(symbol: string): string {
    return this.names[symbol] || this.stocks.get(symbol)?.quote?.displayName || symbol;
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

  /**
   * A loss budget typed: kept when it is a share above 0% and at most 50%. Anything else is changed, said under the
   * strip and put back in the field (a review found 0 turning into 5 and 60 into 50 with nothing said).
   */
  setBudget(event: Event): void {
    const field = event.target as HTMLInputElement;
    const value = field.value.trim() === '' ? NaN : Number(field.value);
    if (!Number.isFinite(value) || value <= 0) {
      this.budgetNote = `A loss budget is a share above 0%: it stays at ${this.budgetPercent}%.`;
      field.value = String(this.budgetPercent);
      return;
    }
    this.budgetPercent = Math.min(50, value);
    this.budgetNote = value > 50 ? 'At most 50% of the portfolio: it is 50%.' : undefined;
    field.value = String(this.budgetPercent);
    this.budgetChange.emit(this.budgetPercent);
    this.own = undefined;
    this.work();
  }

  /** One of the plan's amounts typed over: every other pick keeps the amount it shows. */
  setAmount(symbol: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.amountNote = Number.isFinite(value) && value < 0 ? `An amount is $0 or more: ${symbol} is $0.` : undefined;
    const amounts = this.own ?? Object.fromEntries((this.plan?.picks ?? []).map(p => [p.symbol, p.amount]));
    this.own = {...amounts, [symbol]: Number.isFinite(value) && value >= 0 ? Math.round(value) : 0};
    this.work();
  }

  backToPlan(): void {
    this.own = undefined;
    this.amountNote = undefined;
    this.work();
  }

  /**
   * A pick's ×: one the owner put back goes back out with the Watchlist AI's reason; any other is left out by them.
   * The keyboard goes on to the × now in that place (the next pick), or the last one, or the way back.
   */
  leave(symbol: string, at = 0): void {
    this.adding = false;
    if (this.putBackList.includes(symbol)) {
      this.putBackList = this.putBackList.filter(it => it !== symbol);
    } else {
      this.leaveOut = [...this.leaveOut, symbol];
    }
    this.own = undefined;
    this.work();
    this.focusOnceShown(box => {
      const leaves = Array.from(box.querySelectorAll<HTMLElement>('table.picks tbody button.leave'));
      return leaves[Math.min(at, leaves.length - 1)] ?? box.querySelector<HTMLElement>(`.left-by-you button[data-symbol="${symbol}"]`)
        ?? box.querySelector<HTMLElement>('.left-out summary, details.more-block summary');
    });
  }

  /**
   * "Put back": a stock the owner left out, or one the Watchlist's AI did not say buy some of, back among the
   * candidates. The keyboard goes to its × in the plan, where it can be left out again, or to the list it came from.
   */
  putBack(symbol: string): void {
    if (this.leaveOut.includes(symbol)) {
      this.leaveOut = this.leaveOut.filter(it => it !== symbol);
    } else if (!this.putBackList.includes(symbol)) {
      this.putBackList = [...this.putBackList, symbol];
    }
    this.own = undefined;
    this.work();
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`table.picks tbody button.leave[data-symbol="${symbol}"]`)
      ?? box.querySelector<HTMLElement>('.left-out button.link, details.more-block summary'));
  }

  /** Puts the keyboard on what `find` picks once the page has drawn the change, never on a control that went away. */
  private focusOnceShown(find: (box: HTMLElement) => HTMLElement | null): void {
    setTimeout(() => find(this.host.nativeElement)?.focus());
  }

  isLeftByOwner(symbol: string): boolean {
    return this.leaveOut.includes(symbol);
  }

  private work(): void {
    if (this.loading || !this.sizing) {
      this.plan = this.view = this.input = this.review = undefined;
      return;
    }
    const cases = {...this.cases};
    this.sizing.holdings.forEach(h => {
      if (h.cases && !cases[h.symbol]) {
        const found = caseOf(this.stocks.get(h.symbol));
        if (found) {
          cases[h.symbol] = found;
        }
      }
    });
    const candidates = [...this.recommendations.map(r => r.symbol), ...this.sizing.holdings.filter(h => h.cases).map(h => h.symbol)];
    const sources: PlanSources = {
      sizing: this.sizing, cash: this.cash, keep: this.keep, recommendations: this.recommendations,
      stocks: this.stocks, cases, tied: this.tied, budgetPercent: this.budgetPercent, leaveOut: this.leaveOut,
      elsewhere: elsewhereOf(this.others, this.countWith),
      watch: watchWordsOf(this.viewsState, this.today || localDay(new Date()), this.tied, candidates),
      putBack: this.putBackList,
    };
    this.input = planInputFor(sources);
    this.plan = buildBuyPlan(this.input);
    const own = this.own ? {amounts: this.own, mix: evaluateAmounts(this.input, this.own)} : undefined;
    this.view = viewOf(this.plan, own);
    this.groups = groupBySymbol(this.tied);
    this.partShare = lessThanAShare(
      Object.fromEntries(this.view.rows.map(r => [r.symbol, this.amountOf(r)])),
      Object.fromEntries(this.view.rows.flatMap(r => {
        const price = this.stocks.get(r.symbol)?.quote?.price;
        return typeof price === 'number' && price > 0 ? [[r.symbol, price]] : [];
      })));
    this.really = this.reallyOwned(sources);
    this.lookUpReview();
  }

  /** "What you really own": the largest shares of the portfolio once its funds are opened up, now and after buying. */
  private reallyOwned(sources: PlanSources): { rows: ExposureRow[], funds: string[] } | undefined {
    const seen = lookThroughOf(sources);
    if (!seen.funds.length) {
      return undefined;
    }
    const amounts = this.own ?? Object.fromEntries((this.plan?.picks ?? []).map(p => [p.symbol, p.amount]));
    const holdings = (symbol: string) => fundHoldingsOf(this.stocks.get(symbol) as { fund?: FundData } | undefined).length;
    return {
      rows: exposuresOf(seen, amounts, countedValue(sources)),
      funds: seen.funds.map(f => `${f.symbol}: its ${holdings(f.symbol)} largest holdings, ${f.seenPercent}% of it`),
    };
  }
}

/** What of the Watchlist AI's views the plan reads: each stock's newest word and day, and the comparisons kept. */
function viewsKey(state: ViewsState): string {
  const views = Object.keys(state.views).sort().map(s => `${s}:${state.views[s].day}:${state.views[s].view}:${state.views[s].short}`);
  const picks = (state.picks ?? []).map(p => `${p.day}:${p.letter}:${p.asked}`);
  return `${views.join('|')}#${picks.join('|')}`;
}
