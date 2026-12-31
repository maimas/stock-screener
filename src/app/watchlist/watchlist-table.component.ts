import {SoldListComponent} from "./sold-list/sold-list.component";
import {withoutSale, withSale} from "./sales";
import {correctedTo, movedByTrade, settled, withMoved, withPutIn} from "./worth";
import {NO_PRICES, NO_PRICES_SHORT, PORTFOLIOS_UNREAD} from "./plan-trouble";
import {
  Component, EventEmitter, HostBinding, HostListener, Input, OnChanges, OnDestroy, OnInit, Output, QueryList, SimpleChanges, TemplateRef, ViewChild,
  ViewChildren
} from "@angular/core";
import {MatTableDataSource} from "@angular/material/table";
import {SmartTableComponent, TableDef, SortKey} from "../dashboard/dashboard-components/smart-table/smart-table.component";
import {PriceCellComponent} from "./cells/price/price-cell.component";
import {PercentChangeCellComponent} from "./cells/percent-change/percent-change-cell.component";
import {PriceRangeCellComponent} from "./cells/price-range/price-range-cell.component";
import {ChartSeries, MarketSnapshot, MicrosoftMoneyService, Stock} from "../api/microsoft-money.service";
import {ProjectionRangeCellComponent} from "./cells/projection-range/projection-range-cell.component";
import {AnalystRecommendationCellComponent} from "./cells/analyst-recommendation/analyst-recommendation-cell.component";
import {OwnershipCellComponent} from "./cells/ownership/ownership-cell.component";
import {SectorDistributionWidgetComponent} from "./sector-distribution-widget/sector-distribution-widget.component";
import {NgForOf, NgIf, NgSwitch, NgSwitchCase, NgSwitchDefault, NgTemplateOutlet} from "@angular/common";
import {MatButtonModule} from "@angular/material/button";
import {MatButtonToggleModule} from "@angular/material/button-toggle";
import {MatTooltipModule} from "@angular/material/tooltip";
import {MatSnackBar, MatSnackBarModule} from "@angular/material/snack-bar";
import {FormsModule} from "@angular/forms";
import {MatAutocompleteModule} from "@angular/material/autocomplete";
import {SymbolSuggestComponent} from "../shared/symbol-suggest/symbol-suggest.component";
import {SymbolCellComponent} from "./cells/symbol/symbol-cell.component";
import {NoVerdict, SignalCellComponent} from "./cells/signal/signal-cell.component";
import {TestedChecksCellComponent} from "./cells/tested-checks/tested-checks-cell.component";
import {TESTED_CHECKS_COLUMN, TESTED_CHECKS_HELP, testedChecksOf} from "./tested-checks";
import {GrowthCell, GrowthCellComponent} from "./cells/growth/growth-cell.component";
import {VolatilityCellComponent} from "./cells/volatility/volatility-cell.component";
import {inject} from "@angular/core";
import {FocusMonitor} from "@angular/cdk/a11y";
import {ClaudeViewCellComponent} from "./cells/claude-view/claude-view-cell.component";
import {ClaudeAskComponent} from "./claude-ask/claude-ask.component";
import {pickIn, RECORD_POINTER, shortDay, VIEW_HEADING, VIEW_HELP, VIEW_WORDS, ViewsState} from "./claude-view";
import {CHECK_AFTER_DAYS, dayAfter, viewRecord} from "./claude-view-record";
import {ClaudeViewService, ViewsRead} from "./claude-view.service";
import {AiRecordComponent} from "./ai-record/ai-record.component";
import {recordBox, RecordBox} from "./ai-record/record-box";
import {SignalDetailComponent} from "./signal-detail/signal-detail.component";
import {BookNotice, PortfolioSettings, PositionsCardComponent, SavedIn} from "./positions-card/positions-card.component";
import {PositionPanelComponent, Trade} from "./position-panel/position-panel.component";
import {money, shareCount} from "./format";
import {Portfolio, Position, WeekBuy, weekBuysHeld, weekBuysOn, withoutPosition, withPosition} from "./positions";
import {
  activeOf, addPortfolio, loadBook, parseBook, PortfolioBook, reconcile, removePortfolio, renamePortfolio, saveBook,
  keepingIds, NamedPortfolio, selectPortfolio, stamped, symbolsHeld, withActive, withSettings, BROKER_ACCOUNT, isKeptByBroker, withBrokerCopy
} from "./portfolio-book";
import {AUTO_SYNC, BrokerService, BrokerSettings, Waiting} from "./broker/broker.service";
import {PortfolioStoreService} from "./portfolio-store.service";
import {StoreService} from "./store.service";
import {ListEditorComponent} from "./list-editor/list-editor.component";
import {PlanCardComponent} from "./plan-card/plan-card.component";
import {PlanEvidenceComponent} from "./plan-evidence/plan-evidence.component";
import {asks, PlanStep, StepKind, toDoKinds, toDoVerbs} from "./plan";
import {planFor, PortfolioPlan} from "./portfolio-plan";
import {losingMoney, losingMoneyFact} from "./loss-risk";
import {
  addList, defaultBook, loadWatchlists, moveList, parseWatchlists, reconcileLists, removeList, renameList, saveWatchlists,
  stampedLists, symbolProblem, WatchlistBook, WatchlistDef, withoutSymbol, withSymbol
} from "./watchlists";
import {portfolioView, PortfolioView, PositionRow} from "./portfolio-view";
import {casesFor, TestedCases} from "./sizing";
import {
  daysUntilEarnings,
  debtToEquity,
  DIP_PERCENT,
  forwardPE,
  GROWTH_EPS_PERCENT,
  GROWTH_REVENUE_PERCENT,
  growthChipText,
  growthOutlook,
  industryDebtToEquity,
  lastEarnings,
  MarketFear,
  marketFear,
  nextEarningsDate,
  signalFor,
  signalSortValue,
  swingTier,
  whyNoVerdict
} from "./signal";
import {againstCell, againstOf, CASE_COLUMNS, CASE_HELP, caseOf, StockCase} from "./case-against";
import {alsoFits, Findable, findMatches, notFound} from "./find-stock";
import {costDistributionFor, firstDayOf, trendFor, volatilityFor} from "./market-math";
import {jumpNote, jumpWithin, PriceJump} from "./price-jump";
import {CostDistributionCellComponent} from "./cells/cost-distribution/cost-distribution-cell.component";
import {TrendCellComponent} from "./cells/trend/trend-cell.component";
import {EarningsDateCellComponent} from "./cells/earnings-date/earnings-date-cell.component";
import {DebtEquityCellComponent} from "./cells/debt-equity/debt-equity-cell.component";
import {addDays, biggestDropSinceHigh, DROP_WORDS, DropNews, isoDay, namesCompany, newsQuery, parseHeadlines} from "./drop-news";
import {movingTogetherFigures, movingTogetherText, oneBetFacts, oneBetText, TogetherFigure} from "./concentration";
import {GROUP_HELP, groupBySymbol, groupsAmong, groupTip, keepGroups, keepLetters, KeptGroup, keptGroups, NO_GROUPS, TiedGroup, TiedGroups, tiedGroups} from "./tied-groups";
import {heldIn, heldText} from "./held-in";
import {VOLATILITY_COLUMN_NOTE} from "./evidence";
import {
  dayChange, DayLog, dipBuySince, keepingMarks, loadLog, mergeLogs, missingIn, parseLog, record, saveLog, snapshotOf, SnapshotLog,
  trackRecord, trimChange
} from "./snapshot-log";
import {copyLine, evidenceLine, joinNotes, recorderLine} from "./status-lines";
import {AiCount, aiTallyOf, DipCandidate, DipCandidatesComponent} from "./dip-candidates/dip-candidates.component";
import {WhatChangedComponent} from "./what-changed/what-changed.component";
import {ReadStock, WhatChanged, whatChanged} from "./what-changed/changes";
import {ResultsCalendarComponent} from "./results-calendar/results-calendar.component";
import {Holdings, resultsCalendar, ResultsCalendar, withOnly} from "./results-calendar/calendar";
import {isFund} from "./fund";
import {latestQuoteTime, PriceStatusService} from "./price-status.service";
import {MoveSettings, MoveShown} from "./buy-move/buy-move.component";
import {PortfolioTableComponent} from "./portfolio-table/portfolio-table.component";
import {
  AUTO_ASK, autoAskOf, AutoKind, BUSY_RETRY_MS, counted, loadCounts, MOST_BUSY_RETRIES, moveKeyOf, saveCounts, SETTLE_MS, standsKeyOf, stepsAskedOf,
} from "./auto-ask";
import {MOST_HOLDINGS, newestReading, planSent, readingIsOld} from "./portfolio-ai";
import {holdingPlans} from "./plan";
import {HeadAi, PortfolioHeadComponent} from "./portfolio-head/portfolio-head.component";
import {headOf, HeadView, notesOf} from "./portfolio-head/head-view";
import {AskState, NOT_ASKABLE, oneAsk, OneAsk} from "./one-ask";
import {PortfolioAiService} from "./portfolio-ai.service";
import {DEFAULT_BUDGET_PERCENT} from "./buy-plan/plan-input";
import {MovePortfolio} from "./buy-move/move-input";
import {FocusWhenShownDirective} from "./focus-when-shown.directive";
import {Recommendation, SizingInput} from "./recommendations";
import {PageView} from "./page-view";
import {finalize, map, of, Subscription, switchMap} from "rxjs";

import {Overlap, OVERLAP_COLUMN, OVERLAP_HELP, overlapOf, overlapText} from "./overlap";
import {BAD_QUARTER_COLUMN, BAD_QUARTER_HELP, badQuarterOf} from "./bad-quarter";
import {CHECKS_COLUMN, CHECKS_HELP, wheelOf, wheelTotal, wheelTotalText} from "./check-wheel/wheel";
import {FactCell, FactCellComponent} from "./cells/fact/fact-cell.component";

export type ViewMode = 'decision' | 'all';

/**
 * The short default view: the mark, what it rests on (growth, and the results that will change it), the price,
 * the one tested measure of risk, and how many of the stocks held it moves with (the owner, 2026-12-28; it took the
 * place of the past year, which nothing rests on). The past year, the analysts' target and the range of the past year are
 * context no test used, and the range says again what stands beside the mark (how far the price dropped): all
 * are under "All columns".
 */
const DECISION_COLUMNS = ['symbol', 'group', 'signal', 'price', 'growth', 'earnings', 'volatility', 'overlap', 'claudeView', 'testedChecks'];
/** The same in the table at the top, in "Dip candidates": there a column also says which list a stock is in. */
const DIP_DECISION_COLUMNS = [...DECISION_COLUMNS, 'list'];
/** Where a click on "Claude · not tested" puts each of its words; a stock with no view comes last. */
const VIEW_ORDER = new Map<string, number>(VIEW_WORDS.map((word, at) => [word, at]));
const VIEW_STORAGE_KEY = 'watchlist.view';
/** Where this browser keeps whether the "Dip candidates" box is folded. */
const PANE_STORAGE_KEY = 'watchlist.candidates';
/** How long a message with "Undo" stays: long enough to read it, look at what changed and reach the button. */
const UNDO_MS = 30_000;
/** A holding as a stock's details show it: in which portfolio, and what that portfolio's forms need. */
type Stake = { id: string, name: string, row: PositionRow, budget?: number, cash?: number, keep?: number, kept: boolean };
/**
 * What the page asked the view's AI by itself: which reading of the holdings and which buy (their keys in what it
 * already asked, and the buy's fingerprint), and where the day's count is kept.
 */
type AskedItself = { stands?: string, move?: string, fingerprint?: string, storage: Storage | undefined };
/**
 * One "Ask the AI", by a click or by the page itself: the portfolio it is about (an answer never starts a question
 * about another one), whether the buy's AI follows the holdings' answer, and whether the server took the question.
 */
type AskRun = { portfolio: string, thenMove: boolean, taken: boolean, itself?: AskedItself };

/** The link in a stock's details that returns to the portfolio's view, whose first box is "Your plan today". */
const BACK_TO_PLAN = 'Back to your plan';
/** Above this, P/E mostly reflects near-zero earnings rather than valuation. */
const MAX_MEANINGFUL_PE = 200;
const HELD_LIST_TITLE = 'HELD, NOT IN A LIST';
/** The id of that extra list. Your own lists have ids of their own (l1, l2, ...). */
const HELD_LIST_ID = 'held-outside';
/** The store key of your lists in the database. */
const LISTS_KEY = 'watchlists';
/** The store key of the daily log in the database. The daily recorder (tools/recorder) writes to it too. */
const LOG_KEY = 'log';
/** What the recorder and the re-run of the backtests leave behind after each run. */
const RECORDER_STATUS_KEY = 'recorder-status';
const EVIDENCE_STATUS_KEY = 'evidence-status';
/** What the app keeps of its last daily copy of the records: {triedAt, ok, file} or {triedAt, ok: false, message}. */
const COPY_STATUS_KEY = 'copy-status';

/** A stock marked DIP, before it is known which portfolio is shown: whether it is held is added for that one. */
export type Opportunity = Omit<DipCandidate, 'held'>;

export type ListState = 'loading' | 'ready' | 'error' | 'empty';

@Component({
  selector: "app-watchlist-table",
  standalone: true,
  imports: [
    SoldListComponent,
    SmartTableComponent,
    MatAutocompleteModule,
    SymbolSuggestComponent,
    PriceCellComponent,
    SymbolCellComponent,
    PercentChangeCellComponent,
    PriceRangeCellComponent,
    ProjectionRangeCellComponent,
    AnalystRecommendationCellComponent,
    OwnershipCellComponent,
    SectorDistributionWidgetComponent,
    NgIf,
    NgForOf,
    NgSwitch,
    NgSwitchCase,
    NgSwitchDefault,
    NgTemplateOutlet,
    SignalCellComponent,
    TestedChecksCellComponent,
    FactCellComponent,
    SignalDetailComponent,
    PositionsCardComponent,
    PositionPanelComponent,
    ListEditorComponent,
    PlanCardComponent,
    PlanEvidenceComponent,
    DipCandidatesComponent,
    WhatChangedComponent,
    ResultsCalendarComponent,
    PortfolioTableComponent,
    PortfolioHeadComponent,
    EarningsDateCellComponent,
    DebtEquityCellComponent,
    CostDistributionCellComponent,
    TrendCellComponent,
    GrowthCellComponent,
    VolatilityCellComponent,
    ClaudeViewCellComponent, ClaudeAskComponent, AiRecordComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatTooltipModule,
    MatSnackBarModule,
    FormsModule,
    FocusWhenShownDirective,
  ],
  templateUrl: "./watchlist-table.component.html",
  styleUrls: ["./watchlist-table.component.scss"]
})
export class WatchlistTableComponent implements OnInit, OnChanges, OnDestroy {
  /**
   * Which of the page's two views is shown: the portfolio's (what you own, what could be added, how the plan was
   * tested) or the watchlist's (what is marked, and your lists). Both are in the page all the time and read the
   * same prices; the one not shown is only hidden, so its open rows and its editor are there when it comes back.
   */
  @Input() shows: PageView = 'portfolio';
  /** Asks for the other view: a stock's details are on the watchlist. */
  @Output() go = new EventEmitter<PageView>();
  /**
   * Not one price arrived, and no load is under way: the first load failed. The Portfolio view then says so where
   * the plan and the sizes are looked for, and lists what is held from what is recorded.
   */
  get noPrices(): boolean {
    return !this.loaded && this.pending === 0 && this.failedLists.size > 0;
  }

  /** The database did not answer and this browser has no holding and no sale of its own: what is shown is not the reader's book. */
  get portfoliosUnread(): boolean {
    return this.savedIn === 'browser' && !this.book.portfolios.some(it => Object.keys(it.positions).length > 0 || !!it.sales?.length);
  }

  /**
   * Whether "not held" can be said of a stock. Not while this browser has no holding of the reader's own and the saved
   * portfolios are still on their way, did not come or are damaged. With holdings of its own this browser's copy is
   * what the whole page goes by, and so does this. The practice account is copied from the broker: it says nothing
   * about the reader's own portfolios.
   */
  get holdings(): Holdings {
    const own = this.book.portfolios.some(it => !isKeptByBroker(it) && (Object.keys(it.positions).length > 0 || !!it.sales?.length));
    return own ? 'read' : this.bookRead;
  }

  /** What the plan box says in place of the plan when it cannot be worked out; empty when it can. */
  get planTrouble(): string {
    return this.portfoliosUnread ? PORTFOLIOS_UNREAD : this.noPrices ? NO_PRICES : '';
  }

  readonly noPricesShort = NO_PRICES_SHORT;

  /** "Try again" in the plan box: reads the saved portfolios again, loads the prices again, whichever failed. */
  retry(): void {
    if (this.portfoliosUnread) {
      this.loadStoredBook();
    }
    if (this.noPrices) {
      this.loadAll();
    }
  }

  /** The stock the address names (/watchlist?stock=ACME): its details open once the lists have their prices. */
  @Input() stock?: string;
  /**
   * The stock whose details were opened last on the watchlist, and nothing once they are closed. The address
   * follows it, so that a reload of the page or a bookmark comes back to the stock: a stock had no address, and a
   * reload closed whatever was open.
   */
  @Output() stockShown = new EventEmitter<string | undefined>();
  /** What `stockShown` said last. */
  private shownStock?: string;
  /** The stock the address names, until its details have been opened. */
  private stockFromAddress?: string;
  /** The stock to open once the watchlist is shown: it was asked for from the portfolio's view. */
  private stockToShow?: string;
  /** The stock that was opened from the portfolio's view, and how far down that view the reader was. */
  private cameFrom?: { symbol: string, top: number };

  tableDefinition: TableDef[] = [];
  view: ViewMode = readView();
  visibleColumns?: string[] = this.view === 'decision' ? DECISION_COLUMNS : undefined;

  /** DIPs across every list, A to Z: no ranking among them has passed a test. */
  opportunities: Opportunity[] = [];
  /**
   * The same stocks as the rows of the table at the top of the Watchlist, in the box "Dip candidates" (the owner:
   * "a table on the top where it becomes a table like the other ones"): the lists' own rows, so a cell says there
   * what it says in the stock's list. One data source for as long as the page lives: an open row stays open when
   * prices arrive again.
   */
  readonly dipSource = new MatTableDataSource<Stock>([]);
  /** That table's columns: the lists' own, and one that says which list a stock is in. */
  dipDefinition: TableDef[] = [];
  /** Which of them it shows: the lists' choice ("Key columns" or all of them), with "List" in either. */
  dipColumns?: string[] = this.view === 'decision' ? DIP_DECISION_COLUMNS : undefined;
  /**
   * The marked stocks the AI may be asked about from that table: those in a list of the reader's own. A stock that
   * is only among those held outside every list is on the page because it is owned, and nothing owned is sent.
   */
  dipAskable: Stock[] = [];
  /** What changed since the last logged day, at the top of the Watchlist; none until every list has answered once. */
  changes?: WhatChanged;
  /** Which stocks report their results in the next four weeks; none until every list has answered once. */
  calendar?: ResultsCalendar;
  /** How many stocks on the page carry each mark, and how many have none (funds, companies too new to judge). */
  marks = {dipBuy: 0, watch: 0, pass: 0, none: 0};
  loaded = false;
  /** Lists still loading (first load or a refresh). The top bar is told, so its button can say so and wait. */
  get pending(): number {
    return this.loading;
  }

  set pending(count: number) {
    this.loading = count;
    if (count === 0 && this.loaded) {
      this.wasComplete = true;
      if (this.failedLists.size === 0) {
        this.lastChecked = new Date();
      }
      if (this.stockFromAddress) {
        // The rows are there now: the stock the address names can be opened (once they are drawn).
        setTimeout(() => this.openFromAddress());
      }
    }
    if (count === 0) {
      // The last answer is in, whatever it was: also a failure, or one that was dropped.
      this.refreshChanges();
      this.refreshCalendar();
    }
    this.tellBar();
  }

  private loading = 0;
  /** When the newest price on the page is from: what the top bar shows as "Prices as of". */
  private newest?: Date;

  /**
   * Tells the top bar how the prices stand, just after the look at the page that is going on and never in the
   * middle of it: the bar is drawn before the page inside it, and what it shows must not change while a screen
   * is half drawn.
   */
  private tellBar(): void {
    Promise.resolve().then(() => {
      this.status.pending = this.loading;
      this.status.latest = this.newest;
      this.status.failed = this.failedLists.size > 0;
      this.status.partly = this.failedLists.size > 0 && this.shownLists.some(list => !this.failedLists.has(list.id));
      this.status.failedNames = this.shownLists.filter(list => this.failedLists.has(list.id)).map(list => list.title);
      this.status.checked = this.lastChecked;
    });
  }

  /** When every list last answered with prices: the bar says it beside the age of the prices themselves. */
  private lastChecked?: Date;

  /**
   * The names of the lists whose prices did not load and that show no stock: their DIPs are not in "Dip
   * candidates", which names them (a review, 2026-11-28: the table quietly lost a list's stocks, and the count beside
   * its title dropped with them). The same array while nothing changes, as the box takes it as an input.
   */
  get missingLists(): string[] {
    const now = this.noPrices ? [] : this.shownLists
      .filter(list => this.failedLists.has(list.id) && list.dataSource.data.length === 0).map(list => list.title);
    if (now.join('\n') !== this.missingShown.join('\n')) {
      this.missingShown = now;
    }
    return this.missingShown;
  }

  private missingShown: string[] = [];

  /**
   * While the first prices are still coming in: how many of the lists have answered, for "Dip candidates", whose
   * counts and rows grow until every list is in (a review, 2026-11-28, read a third of the DIPs as the count).
   * Empty once every list has answered once; a reload keeps the old rows and says nothing here.
   */
  get firstLoadText(): string {
    if (!this.loaded || this.wasComplete || this.pending === 0) {
      return '';
    }
    const answered = this.shownLists.filter(list => list.state !== undefined && list.state !== 'loading').length;
    return `Still loading: ${answered} of ${this.shownLists.length} lists so far.`;
  }

  /** The lists whose last try to load prices failed: the bar says that the prices on the page are the old ones. */
  private readonly failedLists = new Set<string>();

  /**
   * A list whose last try to load its prices failed while another list's did not, and that still shows the prices
   * it had: it says from when, over its rows (a review, 2026-11-28: nothing marked them). When every list failed, the
   * bar says it for all of them.
   */
  isStale(list: Watchlist): boolean {
    return list.state === 'ready' && this.failedLists.has(list.id) && this.shownLists.some(other => !this.failedLists.has(other.id));
  }

  /** "Nov 21, 05:55 PM": when the newest of the prices a list still shows is from. */
  staleTime(list: Watchlist): string {
    const time = latestQuoteTime(list.dataSource.data);
    return time ? time.toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'}) : 'an earlier load';
  }
  /** The top bar's requests to load the prices again, for as long as the page is there. */
  private readonly reloads: Subscription;
  /** Market-wide context from the VIX; validated separately from the per-stock verdict. */
  fear?: MarketFear;
  /** Where the S&P 500 stands against its 52-week high, as a sentence. */
  indexLine = '';
  /** How much the DIPs are one bet: shared sector and how closely they have moved together. */
  oneBet = '';
  /** The same as figures with names, for the market line of "Dip candidates": only when it is a risk. */
  together: TogetherFigure[] = [];
  /** What the AI said of the stocks in the table at the top, word by word: worked out again only when either changed. */
  get aiTally(): AiCount[] {
    const state = this.claudeViews.state$.value, rows = this.dipSource.data;
    if (this.tallied?.state !== state || this.tallied.rows !== rows) {
      this.tallied = {state, rows, tally: aiTallyOf(rows.map(row => state.views[this.symbolOf(row)]?.view))};
    }
    return this.tallied.tally;
  }
  private tallied?: { state: ViewsState, rows: Stock[], tally: AiCount[] };
  /** Which of the stocks on the page moved together over the past year, as groups under a letter. */
  tied: TiedGroups = NO_GROUPS;
  /** The groups of the page's last grouping with every list in (kept in this browser): their letters stay. */
  private lettersFrom: KeptGroup[] = keptGroups();
  /** The same groups as the candidates' box shows them: its own stocks of each. */
  tiedCandidates: TiedGroups = NO_GROUPS;
  private groupOf = new Map<string, TiedGroup>();
  readonly groupHelp = GROUP_HELP;

  /** What a row of a list shows in "Group": the letter and colour of its stock's group, and what the pointer is told. */
  groupCell(stock: Stock): { letter?: string, index?: number, tip: string } {
    const symbol = stock.quote?.symbol ?? '';
    const group = this.groupOf.get(symbol);
    return {letter: group?.letter, index: group?.index, tip: groupTip(symbol, this.tied)};
  }
  /** The live record of the verdict since the log began: a figure with its name, the sentence at the pointer. */
  track?: TrackFigure;
  /** The daily log: the copy in this browser at first, joined with the one in the database once that is read. */
  log: SnapshotLog = loadLog();
  /** What the daily recorder last did, when it has ever run. */
  recorderText = '';
  /**
   * Set when something needs a look: the last re-run of the backtests was stopped by a check or left a note, or the
   * last daily copy of the records could not be made.
   */
  evidenceText = '';
  private evidenceNote = '';
  private copyNote = '';
  /**
   * The local calendar day, read from the clock each time. It was read once, when the page opened: a tab left open
   * over midnight then counted the days held and the week's buys from yesterday, and a reload of the prices wrote
   * the new day's readings into yesterday's entry of the daily log (an audit, 2026-12-01).
   */
  get today(): string {
    return localDay(new Date());
  }
  /** "Why it dropped" context per symbol, fetched once for each stock that is in a dip. */
  private dropNews = new Map<string, DropNews>();
  private newsRequested = new Set<string>();
  private noVerdictCache = new WeakMap<Stock, NoVerdict>();

  /** Every portfolio the user keeps and which one is shown. Saved to the database and to this browser. */
  book: PortfolioBook = loadBook();
  /** The portfolio being shown: its positions and the two settings the sizing works from. */
  portfolio: Portfolio = activeOf(this.book);
  /**
   * Where the book is kept: the database, nothing at all on the development server (its store keeps nothing past its
   * own end), or this browser only while the database is not answering.
   */
  savedIn: SavedIn = 'checking';
  /** Whether the saved portfolios were read, or replaced by a save from here. */
  private bookRead: Holdings = 'checking';
  /** What the last change did, with the book as it was before when the change can be taken back. */
  notice?: BookNotice;
  /** The holdings joined with today's prices, verdicts and tested bad cases. */
  positions: PortfolioView = portfolioView(this.portfolio, new Map(), {today: this.today});
  /** Every portfolio's plan by its id, with today's prices: what a stock's details show of a holding in any of them. */
  private plansById = new Map<string, PortfolioPlan>();
  /** In a stock's details, the portfolio whose holding the reader chose to see there, by symbol. Not saved. */
  private readonly stakeChoice = new Map<string, string>();
  /** What `stakeOf` worked out, until the book or the plans change. */
  private readonly stakes = new Map<string, Stake | undefined>();
  /** "Growing" with whether the company is losing money, worked out once a stock. */
  private readonly growthCache = new WeakMap<Stock, GrowthCell | undefined>();
  /** How far the holdings are one bet (where the money is, how they moved over the year), as sentences. */
  positionsTogether = '';
  /** The same as figures with their names, for the place beside the headline of "What you own". */
  positionsBet: { label: string, value: string, tip?: string }[] = [];
  /**
   * Who each stock held is, by symbol: the company's name, its sector and its industry. "What you own" shows it
   * when a symbol is pointed at or reached with the keyboard, as the lists do.
   */
  companyNames: Record<string, string> = {};
  /** The tested plan applied to the portfolio being shown: what to look at today, in order. */
  plan: PlanStep[] = [];
  /** What the plan expects in each portfolio, by its id: the verbs of its steps that ask for something, named on that portfolio's button. */
  toDo: Record<string, string[]> = {};
  /** The same by kind of step, once each: the dots on that portfolio's tab. */
  planKinds: Record<string, string[]> = {};
  /** What the portfolio's box is given while prices are still arriving: no plan for its rows and nothing on the buttons, as its plan lines show none. */
  readonly noSteps: PlanStep[] = [];
  readonly nothingYet: Record<string, string[]> = {};
  /** The stocks marked DIP that the portfolio being shown does not hold, each sized for it: its "Could add". */
  recommendations: Recommendation[] = [];
  sizing?: SizingInput;
  /** The owner's other portfolios, valued today, that "This week's buy" can count and spend from too. */
  moveOthers: { id: string, name: string }[] = [];
  /** The portfolio shown, then the ones it counts: what "This week's buy" is worked out from. */
  movePortfolios: MovePortfolio[] = [];
  /** The case against each stock marked DIP that any of those portfolios could buy or add to, by symbol. */
  moveCases: Record<string, StockCase> = {};
  /** The names of those companies, by symbol. */
  moveNames: Record<string, string> = {};
  /** The stocks marked DIP when last checked that the shown portfolio does not hold and that could not be checked today: "This week's buy" names them. */
  moveUnchecked: string[] = [];
  /** What each of those portfolios holds, by its id: a purchase of a stock held is added to it. */
  movePositions: Record<string, Record<string, Position>> = {};
  /** The names of the companies in the view's table, by symbol: the stocks held and the ones the buy could add. */
  tableNames: Record<string, string> = {};
  /** The head of the Portfolio view: the shown portfolio today and after the steps, its risks; none while it is worth nothing. */
  head?: HeadView;
  /** What the AI concluded about the buy, for the head; none until it was asked. */
  headAi?: HeadAi;
  /** What "This week's buy" buys in the shown portfolio, as it last said. */
  private moveShown: MoveShown = {buys: [], ask: NOT_ASKABLE};
  /** The view's one "Ask the AI", in the bar: what a click asks (the buy, the holdings, or both, one after the other). */
  ask: OneAsk = oneAsk(NOT_ASKABLE, NOT_ASKABLE);
  /**
   * The question the page has out about the holdings, and what follows its answer: the buy's AI is asked once the
   * holdings' AI has answered (the reader takes one question at a time), about the same portfolio and in the same
   * way (by a click, or by itself). None while nothing of the page's own is out.
   */
  private run?: AskRun;
  private standsBusy = false;
  private readonly portfolioAi = inject(PortfolioAiService);
  private aiWatch?: Subscription;
  /**
   * The page asks the view's AI by itself (the owner, 2026-11-29: "AI needs to trigger automatically so that I don't
   * have to click the button"): auto-ask.ts says when. What it asked since it was opened is not asked again by itself.
   */
  private readonly asksItself = inject(AUTO_ASK);
  /** The owner's practice account at Alpaca: the server copies it into the portfolios; the page asks it to. */
  private readonly broker = inject(BrokerService);
  private readonly syncsItself = inject(AUTO_SYNC);
  /** The orders still waiting at Alpaca, as of the last copy. */
  brokerWaiting: Waiting[] = [];
  /** The owner's switch and limits for orders at Alpaca; none until a copy was asked for. */
  brokerSettings?: BrokerSettings;
  /** Alpaca did not answer the last time: the portfolio shown is its last copy. */
  brokerStale = false;
  /** Alpaca's keys are not set (the server said so): its portfolio is a last copy the owner may delete. */
  brokerOff = false;
  /** The last copy the server gave: put back into every book the page makes (an Undo, an import, any change). */
  private brokerCopy?: NamedPortfolio;
  private readonly askedItself = new Set<string>();
  private readonly busyLooks = new Map<string, number>();
  private askTimer?: ReturnType<typeof setTimeout>;
  private gone = false;
  @ViewChild(PortfolioTableComponent) private buyMove?: PortfolioTableComponent;
  /** "Find a stock", above the lists: every stock in the lists, what is typed, and what is said when nothing fits. */
  findable: Findable[] = [];
  findText = '';
  findProblem = '';
  /** After a stock was opened that was one of several fitting what was typed: which the others are. */
  findNote = '';
  /** The stocks that got their mark today. */
  newlyMarked: ReadonlySet<string> = new Set<string>();
  private positionBySymbol = new Map<string, PositionRow>();
  private casesCache = new WeakMap<Stock, TestedCases | null>();
  /** Every stock of the page by symbol, a new map with each load: the Portfolio view's two boxes read it for their own AI. */
  stocksBySymbol = new Map<string, Stock>();
  /** By symbol, how many of the stocks held in any portfolio the stock moved with (overlap.ts). */
  overlaps = new Map<string, Overlap>();
  indexNow?: number;
  /** One year of S&P 500 closes, to compare each position with the index since it was bought. */
  private indexHistory?: ChartSeries;
  /** The index before that year (weeks, then months), asked once and only when a holding was bought before it. */
  private indexHistoryLong?: ChartSeries[];
  private longAsked = false;

  readonly maxMeaningfulPe = MAX_MEANINGFUL_PE;

  @ViewChildren(SmartTableComponent) tables!: QueryList<SmartTableComponent>;

  @ViewChild('priceCellTemplate', {static: true}) priceCellTemplate!: TemplateRef<any>;
  @ViewChild('peCellTemplate', {static: true}) peCellTemplate!: TemplateRef<any>;
  @ViewChild('neutralPercentCellTemplate', {static: true}) neutralPercentCellTemplate!: TemplateRef<any>;
  @ViewChild('plainPercentCellTemplate', {static: true}) plainPercentCellTemplate!: TemplateRef<any>;
  @ViewChild('historyPercentCellTemplate', {static: true}) historyPercentCellTemplate!: TemplateRef<any>;
  @ViewChild('symbolCellTemplate', {static: true}) symbolCellTemplate!: TemplateRef<any>;
  @ViewChild('groupCellTemplate', {static: true}) groupCellTemplate!: TemplateRef<any>;
  @ViewChild('dayRangeCellTemplate', {static: true}) dayRangeCellTemplate!: TemplateRef<any>;
  @ViewChild('range52wCellTemplate', {static: true}) range52wCellTemplate!: TemplateRef<any>;
  @ViewChild('projectionRangeCellTemplate', {static: true}) projectionRangeCellTemplate!: TemplateRef<any>;
  @ViewChild('analystRecommendationCellTemplate', {static: true}) analystRecommendationCellTemplate!: TemplateRef<any>;
  @ViewChild('ownershipCellTemplate', {static: true}) ownershipCellTemplate!: TemplateRef<any>;
  @ViewChild('signalCellTemplate', {static: true}) signalCellTemplate!: TemplateRef<any>;
  @ViewChild('testedChecksCellTemplate', {static: true}) testedChecksCellTemplate!: TemplateRef<any>;
  @ViewChild('growthCellTemplate', {static: true}) growthCellTemplate!: TemplateRef<any>;
  @ViewChild('factCellTemplate', {static: true}) factCellTemplate!: TemplateRef<any>;
  @ViewChild('volatilityCellTemplate', {static: true}) volatilityCellTemplate!: TemplateRef<any>;
  @ViewChild('claudeViewCellTemplate', {static: true}) claudeViewCellTemplate!: TemplateRef<any>;
  /** Claude's views of the stocks, asked for with the button above a list (the column "Claude · not tested"). */
  private readonly claudeViews = inject(ClaudeViewService);
  private readonly focusMonitor = inject(FocusMonitor);
  /** How the AI's past views turned out, kept while neither the views nor the daily log changed. */
  private recorded?: { of: ViewsState, read: ViewsRead, logRead: ViewsRead, log: SnapshotLog, today: string, box: RecordBox | undefined };
  /** Whether the database's daily log was read, once: until then this browser's copy may lack its days. As with the views, a later failure takes nothing away. */
  private logRead: ViewsRead = 'reading';
  @ViewChild('earningsDateCellTemplate', {static: true}) earningsDateCellTemplate!: TemplateRef<any>;
  @ViewChild('debtEquityCellTemplate', {static: true}) debtEquityCellTemplate!: TemplateRef<any>;
  @ViewChild('costDistributionCellTemplate', {static: true}) costDistributionCellTemplate!: TemplateRef<any>;
  @ViewChild('trendCellTemplate', {static: true}) trendCellTemplate!: TemplateRef<any>;
  @ViewChild('listCellTemplate', {static: true}) listCellTemplate!: TemplateRef<any>;

  /** The lists saved in this browser, if you have edited them; the starting lists are shown otherwise. */
  private listsSaved = loadWatchlists();
  /** Your lists: names and symbols. Edited on the page, saved to the database and to this browser. */
  listBook: WatchlistBook = this.listsSaved ?? defaultBook();
  /** The same lists with their loaded quotes. */
  watchLists: Watchlist[] = this.listBook.lists.map(toWatchlist);
  /** The list whose editor is open. */
  editingListId?: string;
  /** The list a typed symbol is being checked for, and why the last symbol typed was not added. */
  checkingListId?: string;
  listProblem?: { listId: string, text: string };
  /** The name being typed for a new list; undefined while that form is closed. */
  newListTitle?: string;

  /**
   * Holdings that are in none of the lists above get a list of their own, so every position has a price and a row
   * to open. It follows the portfolios: a stock leaves it when its position is removed or it joins a list above.
   */
  heldOutside: Watchlist = {id: HELD_LIST_ID, title: HELD_LIST_TITLE, showSymbolName: true, symbols: [], dataSource: new MatTableDataSource<Stock>([])};
  /** The lists on the page: the ones above, then the holdings outside them when there are any. */
  shownLists: Watchlist[] = this.watchLists;

  readonly symbolOf = (stock: Stock) => stock.quote?.symbol ?? '';
  /**
   * What the button at the end of a list's row says where the pointer rests or the Tab key lands: the company, its
   * sector and its industry. The same as the symbol's own mouse-over, which the keyboard cannot reach.
   */
  /** What a row's button says with the keyboard on it: the company, and in which portfolios the stock is held. */
  readonly rowTipOf = (stock: Stock) => [this.symbolTooltip(stock), this.heldWhere(stock)].filter(it => !!it).join('\n');

  constructor(private microsoftMoneyService: MicrosoftMoneyService, private portfolioStore: PortfolioStoreService,
              private store: StoreService, private snackBar: MatSnackBar, private status: PriceStatusService) {
    // "Reload prices" is in the top bar, outside this page: the bar asks through the status it shares with the page.
    this.reloads = this.status.reload$.subscribe(() => this.loadAll());
    this.aiWatch = this.portfolioAi.state$.subscribe(state => this.onPortfolioAi(!!state.asking));
    this.syncHeldList();
    this.loadAll();
    this.loadStoredBook();
    this.loadStoredLists();
    this.loadStoredLog();
    if (this.syncsItself) {
      this.syncBroker();
    }
  }

  /**
   * Looks at the saved records again when the page comes back into view: the portfolios or the lists may have been changed
   * in another tab or browser meanwhile, and a stale copy here must not be what the next change saves over them.
   * The log may have gained days from the recorder.
   */
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  recheckStoredBook(): void {
    if (document.visibilityState === 'visible') {
      this.loadStoredBook();
      this.loadStoredLists();
      this.loadStoredLog();
      this.considerAsking();
      if (this.syncsItself) {
        this.syncBroker();
      }
    }
  }

  ngOnInit(): void {
    this.tableDefinition = this.getTableDefinition()
    this.dipDefinition = this.withListColumn(this.tableDefinition);
    // For "How the AI's views turned out", which needs no price of today: no row may be there to load the views.
    this.claudeViews.start();
  }

  /** The address changed to the other view: it starts at its top, or at the stock that was asked for. */
  ngOnChanges(changes: SimpleChanges): void {
    const view = changes['shows'];
    if (view) {
      // The view's own name in the browser's tab and in its history: both were "Stock Screener".
      document.title = `${this.shows === 'watchlist' ? 'Watchlist' : 'Portfolio'} · Stock Screener`;
    }
    if (changes['stock'] && this.stock && this.stock !== this.shownStock) {
      this.stockFromAddress = this.stock;
      this.openFromAddress();
    }
    if (!view || view.firstChange) {
      return;
    }
    if (this.findAfterShown) {
      this.findAfterShown = false;
      if (this.shows === 'watchlist') {
        setTimeout(() => document.getElementById('find-stock')?.focus());
      }
    }
    if (this.shows === 'watchlist' && this.shownStock && !this.stockToShow) {
      // Back on the watchlist with a stock's details still open: the address names it again.
      this.stockShown.emit(this.shownStock);
    }
    const symbol = this.shows === 'watchlist' ? this.stockToShow : undefined;
    this.stockToShow = undefined;
    if (symbol) {
      this.openStock(symbol);
    } else if (this.shows === 'portfolio' && this.cameFrom) {
      // Back from a stock that was looked up from here (by the link in its details or the browser's Back): to
      // where the reader was, once the view is shown again.
      const {top, symbol: from} = this.cameFrom;
      this.cameFrom = undefined;
      setTimeout(() => {
        window.scrollTo({top});
        // The keyboard comes back too, to the stock the reader left by: it used to be on nothing.
        document.querySelector<HTMLElement>(`.view-portfolio button.symbol[aria-label="Open details for ${from}"]`)
          ?.focus({preventScroll: true});
      });
    } else {
      window.scrollTo({top: 0});
    }
    // The Portfolio view came into sight: its AI is asked now if it was waiting for that.
    this.considerAsking();
  }

  /** The top bar outlives the page: a page that is gone must not answer its "Reload prices" any more. */
  ngOnDestroy(): void {
    this.gone = true;
    clearTimeout(this.askTimer);
    this.reloads.unsubscribe();
    this.aiWatch?.unsubscribe();
  }

  /**
   * A holding bought before the year of index prices has no market to stand beside: the longer history is asked for
   * then, once. Nothing is asked while every purchase is inside the year.
   */
  private askLongHistory(): void {
    const first = firstDayOf(this.indexHistory);
    if (this.longAsked || !first) {
      return;
    }
    const older = this.book.portfolios.some(portfolio => Object.values(portfolio.positions).some(position => !!position.day && position.day < first));
    if (!older) {
      return;
    }
    this.longAsked = true;
    this.microsoftMoneyService.getIndexHistoryLong().subscribe(series => {
      if (series.length === 0) {
        this.longAsked = false;   // asked again with the next reload
        return;
      }
      this.indexHistoryLong = series;
      this.refreshPositions();
    });
  }

  /** Loads (or reloads) the market backdrop and every list. Lists already on screen stay visible meanwhile. */
  loadAll(): void {
    this.loadMarket();
    this.microsoftMoneyService.getIndexHistory().subscribe(series => {
      // The same for the market's history: a reload that brought none keeps the one the page has.
      if (series || !this.indexHistory) {
        this.indexHistory = series;
      }
      this.refreshPositions();
    });
    this.shownLists.forEach(list => this.loadList(list));
  }

  loadList(list: Watchlist): void {
    if (list.symbols.length === 0) {
      list.dataSource = new MatTableDataSource<Stock>([]);
      list.state = 'empty';
      this.refreshSummary();
      return;
    }
    if (list.dataSource.data.length === 0) {
      list.state = 'loading';
    }
    this.pending++;
    const symbols = list.symbols;
    // An answer for a set of symbols the list no longer has (it was edited meanwhile) is dropped.
    const outdated = () => list.symbols !== symbols;
    this.microsoftMoneyService.getStocks(symbols).pipe(finalize(() => this.pending--)).subscribe({
      next: stocks => {
        if (outdated()) {
          return;
        }
        // An answer without a single stock is a failed load too (the source answered, with nothing): the prices
        // already on the page stay, and the bar says that they are the old ones.
        if (stocks.length === 0) {
          this.failedLists.add(list.id);
          if (list.dataSource.data.length === 0) {
            list.state = 'error';
          }
          return;
        }
        this.failedLists.delete(list.id);
        list.dataSource = new MatTableDataSource<Stock>(stocks);
        list.readAt = new Date();
        list.state = 'ready';
        this.recordSnapshot(stocks);
        this.refreshSummary();
        stocks.forEach(stock => this.loadDropNews(stock));
      },
      error: error => {
        console.warn(`Could not load ${list.title}`, error);
        // A failure for a set of symbols the list no longer has is dropped like an answer for it: the list of what
        // is held outside the lists empties when the lists arrive, and its late failure kept the bar on "could not
        // be loaded" after every price had loaded.
        if (outdated()) {
          return;
        }
        // Said in the top bar, with the age of the prices that are still shown and a way to try again.
        this.failedLists.add(list.id);
        this.tellBar();
        // Keep showing the last good prices if there are any; otherwise say so and offer a retry.
        if (list.dataSource.data.length === 0 && !outdated()) {
          list.state = 'error';
        }
      },
    });
  }

  setView(view: ViewMode): void {
    this.view = view;
    this.visibleColumns = view === 'decision' ? DECISION_COLUMNS : undefined;
    this.dipColumns = view === 'decision' ? DIP_DECISION_COLUMNS : undefined;
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // Storage unavailable (private mode etc.): the choice just isn't remembered.
    }
  }

  /**
   * Whether the table of "Dip candidates" is put away ("Hide the table" in the box): its three lines stay (the
   * marks with their counts, the market, the tested figures) and the lists begin right under them. Kept in this
   * browser, like the choice of columns.
   */
  paneFolded = readFolded();

  foldPane(folded: boolean): void {
    this.paneFolded = folded;
    try {
      localStorage.setItem(PANE_STORAGE_KEY, folded ? 'folded' : 'open');
    } catch {
      // Storage unavailable: the choice just isn't remembered.
    }
  }

  /**
   * Opens a stock's details. The rows are on the watchlist: asked from the portfolio's view, the page first asks
   * to be shown as the watchlist and opens the stock once it is.
   */
  showStock(symbol: string): void {
    if (this.shows !== 'watchlist') {
      this.stockToShow = symbol;
      // Remembered, so that the stock's details can offer the way back to this place.
      this.cameFrom = {symbol, top: window.scrollY};
      this.go.emit('watchlist');
      return;
    }
    this.openStock(symbol);
  }

  /**
   * "Find a stock" was sent (Enter): the row of the stock that was meant opens, as a click on a candidate opens it,
   * and the field is emptied for the next one. When nothing in the lists fits, a sentence beside the field says so
   * and what was typed stays, to be corrected.
   */
  /**
   * While "Find a stock" is typed in: what the last Enter said goes, and once two letters or more fit no stock of the
   * lists, that is said at once. It said so only on Enter, and a reader who typed a stock no list has saw nothing
   * happen: "not in my lists" could not be told from a search that does not work (a review, 2026-11-27).
   */
  onFindInput(typed: string): void {
    this.findNote = '';
    this.findProblem = typed.trim().length >= 2 && findMatches(typed, this.findable).length === 0 ? notFound(typed) : '';
  }

  findStock(): void {
    const [symbol, ...others] = findMatches(this.findText, this.findable);
    this.findNote = '';
    if (!symbol) {
      this.findProblem = this.findText.trim() ? notFound(this.findText) : '';
      return;
    }
    // One of several: the first from A to Z opens, and the others are named beside the field.
    this.findNote = alsoFits(this.findText, others);
    if (this.findNote) {
      // Said also where the reader now is: the page scrolls to the row that opened, and the bar may be out of sight.
      this.snackBar.open(this.findNote, undefined, {duration: 8000});
    }
    this.findText = '';
    this.findProblem = '';
    this.openStock(symbol);
  }

  /**
   * The "/" key puts the keyboard into "Find a stock", as it does on many pages with a search field. Only on the
   * watchlist's view, where the field is, and never while something is being typed into another field.
   */
  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (event.key === 'Escape') {
      this.closeOnEscape(event, target);
      return;
    }
    const typing = !!target?.closest?.('input, textarea, select, [contenteditable="true"]');
    if (event.key !== '/' || typing || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (this.shows !== 'watchlist') {
      // The field is on the watchlist: the key leads there, with the keyboard in the field once it is shown. It
      // used to do nothing on this view, so the one shortcut of the page worked on one view of two.
      this.findAfterShown = true;
      this.go.emit('watchlist');
      return;
    }
    document.getElementById('find-stock')?.focus();
  }

  /**
   * Esc while the keyboard is on no control (the page, or its <main>, which a click puts it on): the details opened
   * last close, as "Close these details" does. Details opened with a click on a symbol or a cell left the keyboard
   * there, and Esc did nothing; it closed them only while the keyboard was inside them (a review, 2026-11-27). A
   * field, a button, a link, the details themselves (they close on Esc by themselves) and anything open over the
   * page keep the key for what they do with it.
   */
  private closeOnEscape(event: KeyboardEvent, target: HTMLElement | null): void {
    const control = target?.closest?.('input, textarea, select, button, a[href], [contenteditable="true"], app-signal-detail, ' +
      '.cdk-overlay-container, [role="dialog"]');
    if (control || event.defaultPrevented || this.shows !== 'watchlist' || !this.shownStock) {
      return;
    }
    const stock = this.stocksBySymbol.get(this.shownStock);
    if (stock) {
      this.closeStock(stock);
    }
  }

  /**
   * "Skip to your lists" in "Dip candidates": the keyboard goes past the box (a stop a stock) to the first control
   * of the lists, the choice of columns, and the lists come into view.
   */
  toLists(): void {
    const first = document.querySelector<HTMLElement>('.lists-bar button, .lists-bar input');
    first?.focus();
    first?.scrollIntoView({block: 'start'});
  }

  /** "/" was pressed on the portfolio's view: the keyboard goes into "Find a stock" once the watchlist is shown. */
  private findAfterShown = false;

  /**
   * "Back to your plan", for the details of the stock that was opened from the portfolio's view; nothing for any
   * other stock. Looking a stock up from "Could add" or "What you own" changes the view: this is the way back.
   */
  backFrom(symbol: string): string {
    return this.shows === 'watchlist' && this.cameFrom?.symbol === symbol ? BACK_TO_PLAN : '';
  }

  /**
   * Closes a stock's details from their foot. The row they belong to is brought back into view and gets the
   * keyboard: after a long panel closes, the reader is where they started, not somewhere further down the page.
   */
  closeStock(stock: Stock): void {
    const symbol = stock.quote?.symbol;
    // Opened from the plan (a symbol in "What you own" or "Could add"), these details are a look-up: closing them,
    // with Esc or at their foot, goes back to where the reader was, as "Back to your plan" does. Staying on the
    // Watchlist left the reader a view away from what they were doing (a review, of the Esc key).
    const toPlan = !!symbol && this.backFrom(symbol) !== '';
    // A marked stock has a row in the table at the top and one in its list: the reader goes back to the row of the
    // table they are in (the keyboard is inside the details that are being closed).
    const within: ParentNode = (document.activeElement as HTMLElement | null)?.closest('app-smart-table')
      ?? document.querySelector(`tr.detail-row.open[data-detail="${symbol}"]`)?.closest('app-smart-table') ?? document;
    this.tables?.forEach(table => table.collapse(stock));
    if (symbol === this.shownStock) {
      this.tellStock(undefined);
    }
    if (toPlan) {
      this.backToPlan();
      return;
    }
    setTimeout(() => {
      const row = within.querySelector(`[data-symbol="${symbol}"]`)?.closest('tr');
      row?.scrollIntoView({block: 'nearest'});
      // As the page's own move, not a key's: focused after an Esc, the button counted as reached with the keyboard,
      // and its tooltip (the company's name) opened over the table and stayed while the pointer moved on (a review,
      // 2026-11-28).
      const button = row?.querySelector<HTMLElement>('button.toggle');
      if (button) {
        this.focusMonitor.focusVia(button, 'program', {preventScroll: true});
      }
    });
  }

  /** Goes back to the portfolio's view, to where the reader was when they opened the stock (see `ngOnChanges`). */
  backToPlan(): void {
    this.go.emit('portfolio');
  }

  /**
   * The column every list is ordered by, and which way. One order for all the lists, as there is one choice of
   * columns for them: a click on a heading in one list used to reorder that list alone, and the same question
   * ("which fell furthest this year?") had to be asked list by list.
   */
  listSort: { active: string, direction: 'asc' | 'desc' } = {active: 'signal', direction: 'desc'};
  /**
   * The columns the lists follow after that one, where rows are level in it: added with a click on a heading while
   * the Shift key is held (the owner: "I need tables to support sorting by multiple coluns"). Empty until then.
   */
  listSortAlso: SortKey[] = [];

  /**
   * Said beside "Your lists" once the reader has ordered them: a click on a heading in one list orders every list,
   * and nothing on the page said so (a review: "sorting one list re-sorts all six"). Nothing while the lists stand
   * as they start, by mark.
   */
  get orderSays(): string {
    const {active, direction} = this.listSort;
    if (active === 'signal' && direction === 'desc' && this.listSortAlso.length === 0) {
      return '';
    }
    const nameOf = (column: string) => this.tableDefinition.find(it => it.columnName === column)?.columnDisplayName ?? '';
    const names = [active, ...this.listSortAlso.map(it => it.active)].map(nameOf).filter(Boolean).map(name => `"${name}"`);
    return names.length > 0 ? `All lists ordered by ${names.join(', then ')}` : '';
  }

  /** The order of the table at the top, once the reader has ordered it: it starts A to Z, by "Stock". */
  private dipSort: { active: string, direction: 'asc' | 'desc', further: SortKey[] } = {active: 'symbol', direction: 'asc', further: []};

  /**
   * Said in the box at the top once the reader has ordered its table, as the lists' order is said beside "Your
   * lists" (a review, 2026-11-28: the top table showed only the numbers on its headings). Nothing while A to Z.
   */
  get dipOrderSays(): string {
    const {active, direction, further} = this.dipSort;
    if (active === 'symbol' && direction === 'asc' && further.length === 0) {
      return '';
    }
    const nameOf = (column: string) => this.dipDefinition.find(it => it.columnName === column)?.columnDisplayName ?? '';
    const names = [active, ...further.map(it => it.active)].map(nameOf).filter(Boolean).map(name => `"${name}"`);
    return names.length > 0 ? `Ordered by ${names.join(', then ')}` : '';
  }

  dipSorted(order: { active: string, direction: 'asc' | 'desc', further?: SortKey[] }): void {
    this.dipSort = {active: order.active, direction: order.direction, further: order.further ?? []};
  }

  /** The table at the top back to how it starts: A to Z. */
  dipOrderBack(): void {
    this.tables?.find(table => table.dataSource === this.dipSource)?.sortTo('symbol', 'asc');
    this.dipSort = {active: 'symbol', direction: 'asc', further: []};
  }

  /**
   * No stock has an answer of the AI yet (a first visit, or it was never asked): its column is narrow at wide windows
   * (the styles), every table alike. At 1,920px it was a band of dashes a quarter of the table wide between the mark
   * and the figures (a review, 2026-11-28). It widens with the first answer.
   */
  @HostBinding('class.no-ai') get noAiAnswers(): boolean {
    return Object.keys(this.claudeViews.state$.value.views).length === 0;
  }

  /** Back to how the lists start: by mark. */
  orderByMark(): void {
    this.sortLists({active: 'signal', direction: 'desc'});
  }

  /**
   * A heading was clicked in one list: the other lists follow, and a list shown later starts the same way. With
   * the Shift key held the click added a column to the order (`further`): the lists follow all of them.
   */
  sortLists(order: { active: string, direction: 'asc' | 'desc', further?: SortKey[] }): void {
    const also = order.further ?? [];
    this.listSort = {active: order.active, direction: order.direction};
    this.listSortAlso = also;
    this.listTables.forEach(table => also.length > 0 ? table.sortTo(order.active, order.direction, also) : table.sortTo(order.active, order.direction));
  }

  /** How many stocks have their details open, over all the lists. */
  get openDetails(): number {
    return this.tables?.reduce((count, table) => count + table.openCount, 0) ?? 0;
  }

  /** "Close all open details", in the line of "Your lists". */
  closeAllDetails(): void {
    this.tables?.forEach(table => table.collapseAll());
    this.tellStock(undefined);
    // The button that was pressed is gone with the last open details: the keyboard goes to "Find a stock".
    setTimeout(() => document.getElementById('find-stock')?.focus());
  }

  /** The link in front of a list that takes the keyboard past it, to the list after it. */
  skipList(event: Event, index: number): void {
    event.preventDefault();
    const next = document.querySelectorAll<HTMLElement>('.lists > section.list')[index + 1];
    if (next) {
      next.tabIndex = -1;
      next.focus({preventScroll: true});
      next.scrollIntoView({block: 'start'});
    }
  }

  /** The reader opened or closed a row's details themself: the address follows (see `stockShown`). */
  rowToggled(change: { row: Stock, open: boolean }): void {
    const symbol = this.symbolOf(change.row);
    if (change.open) {
      this.tellStock(symbol);
    } else if (symbol === this.shownStock) {
      this.tellStock(undefined);
    }
  }

  /** Says which stock's details are open now, when that is news. */
  private tellStock(symbol: string | undefined): void {
    if (symbol !== this.shownStock) {
      this.shownStock = symbol;
      this.stockShown.emit(symbol);
    }
  }

  /**
   * Opens the stock the address names, once, when its row is there: on the watchlist, after the lists have their
   * prices. A stock that is in no list (any more) opens nothing: the line beside "Find a stock" says why, and
   * the address is put right.
   */
  private openFromAddress(): void {
    const symbol = this.stockFromAddress;
    if (!symbol || this.shows !== 'watchlist' || !this.wasComplete) {
      return;
    }
    this.stockFromAddress = undefined;
    if (this.findable.some(it => it.symbol === symbol)) {
      this.openStock(symbol);
    } else {
      this.findProblem = notFound(symbol);
      this.stockShown.emit(undefined);
    }
  }

  /** Opens a stock's details, scrolls to its row, moves the keyboard there and briefly highlights it. */
  private openStock(symbol: string): void {
    this.tellStock(symbol);
    // In its own list: a marked stock also has a row in the table at the top, which is left as it is.
    this.listTables.forEach(table => {
      const row = table.dataSource.data.find((it: Stock) => it.quote?.symbol === symbol);
      if (row) {
        table.expand(row);
      }
    });
    // Wait for the details to render so the scroll lands on the final layout.
    setTimeout(() => {
      const row = document.querySelector(`.lists [data-symbol="${symbol}"]`)?.closest('tr');
      if (!row) {
        return;
      }
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      // The row comes into view together with its list's name and column heads when it is near enough to them (a
      // list is a handful of rows): at the very top of the window its figures stood there without their headings.
      const list = row.closest<HTMLElement>('section.list');
      const near = !!list && row.getBoundingClientRect().top - list.getBoundingClientRect().top < window.innerHeight * 0.45;
      (near ? list! : row).scrollIntoView({behavior: calm ? 'auto' : 'smooth', block: 'start'});
      // The row was opened from elsewhere on the page: the keyboard, and a screen reader, go with it.
      row.querySelector<HTMLElement>('button.toggle')?.focus({preventScroll: true});
      row.classList.add('row-highlight');
      setTimeout(() => row.classList.remove('row-highlight'), 1600);
    });
  }

  /** Saves the snapshot log as a file, so it can be kept safe or tested later with the Python tools. */
  exportLog(): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.log)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `watchlist-log-${this.today}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  trackByList(_: number, list: Watchlist): string {
    return list.id;
  }

  trackByPortfolio(_: number, portfolio: { id: string }): string {
    return portfolio.id;
  }

  trackBySymbolOf(_: number, stock: Findable): string {
    return stock.symbol;
  }

  /**
   * "ACME Tools Inc · Technology · Tools", skipping parts the API doesn't provide (e.g. ETFs): the middle dot the rest
   * of the page puts between parts (it was "|", a review, 2026-11-28).
   */
  symbolTooltip(stock: Stock): string {
    return [stock.quote?.displayName, stock.equity?.company?.sector, stock.equity?.company?.industry]
      .filter(it => !!it)
      .join(' · ');
  }

  newsFor(stock: Stock): DropNews | undefined {
    return this.dropNews.get(stock.quote?.symbol);
  }

  /** Why a stock has no verdict (only meaningful when it has none). */
  noVerdictFor(stock: Stock): NoVerdict {
    if (!this.noVerdictCache.has(stock)) {
      this.noVerdictCache.set(stock, isFund(stock) ? 'fund' : whyNoVerdict(stock) ?? 'no-data');
    }
    return this.noVerdictCache.get(stock)!;
  }

  /** The holding in this stock, if there is one. */
  positionOf(stock: Stock): PositionRow | undefined {
    return this.positionBySymbol.get(stock.quote?.symbol);
  }

  /**
   * Which portfolio's holding a stock's details show: the one the reader chose there; else the portfolio being
   * shown, if it holds the stock; else the first that does. A review (2026-11-28) found the details of a stock held
   * in another portfolio showing none of it, beside a button that switched the whole app (the Portfolio view too)
   * to see it, without a word.
   */
  stakeIdOf(stock: Stock): string {
    const symbol = stock.quote?.symbol ?? '', shown = activeOf(this.book).id;
    const chosen = this.stakeChoice.get(symbol);
    if (chosen && this.book.portfolios.some(it => it.id === chosen)) {
      return chosen;
    }
    const holders = this.book.portfolios.filter(it => !!it.positions[symbol]);
    return holders.length === 0 || holders.some(it => it.id === shown) ? shown : holders[0].id;
  }

  /** Shows in this stock's details what that portfolio holds of it. The app goes on showing the portfolio it showed. */
  showStakeIn(stock: Stock, id: string): void {
    this.stakeChoice.set(stock.quote?.symbol ?? '', id);
  }

  /** The holding a stock's details show, with what that portfolio's forms need; nothing when it holds none of it. */
  stakeOf(stock: Stock): Stake | undefined {
    const id = this.stakeIdOf(stock), symbol = stock.quote?.symbol ?? '', key = `${id} ${symbol}`;
    if (!this.stakes.has(key)) {
      const portfolio = this.book.portfolios.find(it => it.id === id);
      const view = id === activeOf(this.book).id ? this.positions : this.plansById.get(id)?.view;
      const row = view?.rows.find(it => it.symbol === symbol);
      this.stakes.set(key, portfolio && view && row
        ? {id, name: portfolio.name, row, budget: view.budget, cash: portfolio.cash, keep: view.reserve?.dollars, kept: isKeptByBroker(portfolio)}
        : undefined);
    }
    return this.stakes.get(key);
  }

  /** The portfolio with that id; the one being shown if there is none. */
  private portfolioById(id: string): NamedPortfolio {
    return this.book.portfolios.find(it => it.id === id) ?? activeOf(this.book);
  }

  /** The book with that portfolio's content replaced, the portfolio being shown left as it was. */
  private withIn(id: string, portfolio: Portfolio): PortfolioBook {
    const target = (this.book.portfolios.find(it => it.id === id) ?? activeOf(this.book)).id;
    return target === activeOf(this.book).id ? withActive(this.book, portfolio)
      : {...withActive({...this.book, active: target}, portfolio), active: this.book.active};
  }

  /** " in Savings" for a change to a portfolio other than the one being shown; nothing otherwise. */
  private inName(id: string): string {
    return id === activeOf(this.book).id ? '' : ` in ${this.portfolioById(id).name}`;
  }

  /**
   * For the mark's hover of a DIP that is losing money: its own bad case as its details count it, beside the
   * mark's "1 in 10 lost ..." of all DIPs (a review, 2026-11-28, found the two apart with nothing joining them).
   */
  private losingLine(stock: Stock): string {
    const fact = losingMoneyFact(this.casesOf(stock));
    return fact ? `${fact.label} (${fact.needs}): ${fact.value}.` : '';
  }

  /** "Growing" with whether the company is losing money (a net loss in its latest yearly report). */
  private growthOf(stock: Stock): GrowthCell | undefined {
    if (!this.growthCache.has(stock)) {
      const growth = growthOutlook(stock);
      this.growthCache.set(stock, growth && {...growth, losing: losingMoney(stock) === true});
    }
    return this.growthCache.get(stock);
  }

  /**
   * Whether any of the user's portfolios holds the stock. On the Watchlist "held" used to mean "held in the
   * portfolio last chosen on the other view", which the owner called odd: the Watchlist is about the market, not
   * about one portfolio.
   */
  isHeld(stock: Stock): boolean {
    return heldIn(this.book, stock.quote?.symbol).length > 0;
  }

  /** In which portfolios, as the "held" tag says it: "You hold this in Savings and Brokerage." */
  heldWhere(stock: Stock): string {
    return heldText(heldIn(this.book, stock.quote?.symbol), this.book.portfolios.length);
  }

  /** What tested DIPs of this volatility did, for a stock that is a DIP now (the sizing works from the bad case). */
  casesOf(stock: Stock): TestedCases | undefined {
    if (!this.casesCache.has(stock)) {
      this.casesCache.set(stock, casesFor(signalFor(stock)) ?? null);
    }
    return this.casesCache.get(stock) ?? undefined;
  }

  // ---- Your lists: edited on the page, saved to the database and to this browser. ----

  /** The saved definition of one of your lists. */
  listDef(id: string): WatchlistDef | undefined {
    return this.listBook.lists.find(it => it.id === id);
  }

  toggleListEditor(id: string): void {
    this.editingListId = this.editingListId === id ? undefined : id;
    this.listProblem = undefined;
  }

  /** "Done" or Esc in a list's editor: it closes, and the keyboard goes back to that list's "Edit list". */
  closeListEditor(id: string): void {
    this.editingListId = undefined;
    this.listProblem = undefined;
    setTimeout(() => document.querySelector<HTMLElement>(`[data-edits="${id}"]`)?.focus());
  }

  /** Cancel or Esc in the form of "New list": the button is back, and the keyboard is on it. */
  cancelNewList(): void {
    this.newListTitle = undefined;
    setTimeout(() => document.querySelector<HTMLElement>('.lists-bar .new-list button')?.focus());
  }

  /**
   * Whether the plan is still being worked out: until the first prices of every list are in. A reload of prices
   * that are already there does not count: every list keeps its old rows until its new ones arrive, so the plan
   * stays complete all the way through. It used to be taken away for the seconds a reload takes: the plan's lines,
   * the "to do" on the portfolios' buttons and the rows of "Could add" vanished, the page jumped, and a form that
   * was open in "Could add" was thrown away with what was typed in it.
   */
  get working(): boolean {
    return !this.loaded || (this.pending > 0 && !this.wasComplete);
  }

  /** Every list has had its first prices at least once. */
  private wasComplete = false;

  /** Adds a stock to a list once the data source confirms it has a quote for exactly that symbol. */
  addSymbol(listId: string, text: string): void {
    const symbol = text.trim().toUpperCase();
    const list = this.listDef(listId);
    const problem = symbolProblem(text) ?? (list?.symbols.includes(symbol) ? `${symbol} is already in this list.` : undefined);
    if (!list || problem) {
      this.listProblem = {listId, text: problem ?? ''};
      return;
    }
    this.listProblem = undefined;
    this.checkingListId = listId;
    this.microsoftMoneyService.getStocks([symbol]).pipe(finalize(() => this.checkingListId = undefined)).subscribe({
      next: stocks => {
        if (stocks.some(stock => stock.quote?.symbol?.toUpperCase() === symbol)) {
          this.updateLists(withSymbol(this.listBook, listId, symbol));
        } else {
          this.listProblem = {listId, text: `No quote found for ${symbol}, so it was not added.`};
        }
      },
      error: () => this.listProblem = {listId, text: `${symbol} could not be checked: the data source did not answer. Try again.`},
    });
  }

  removeSymbol(listId: string, symbol: string): void {
    this.updateLists(withoutSymbol(this.listBook, listId, symbol), `Removed ${symbol} from ${this.listDef(listId)?.title ?? 'the list'}.`);
  }

  renameList(id: string, title: string): void {
    this.updateLists(renameList(this.listBook, id, title));
  }

  moveList(id: string, by: -1 | 1): void {
    this.updateLists(moveList(this.listBook, id, by));
  }

  removeList(id: string): void {
    this.updateLists(removeList(this.listBook, id), `Deleted the list ${this.listDef(id)?.title ?? ''}.`);
  }

  /** Adds the list being named in the "New list" form and opens its editor, ready for its stocks. */
  addNewList(): void {
    const after = addList(this.listBook, this.newListTitle ?? '');
    if (after === this.listBook) {
      return;
    }
    this.newListTitle = undefined;
    this.updateLists(after);
    this.editingListId = after.lists[0].id;
  }

  /**
   * Applies a change to the lists and saves it: to this browser at once, and to the database.
   * With `undoText`, says what was removed and offers to take it back.
   */
  private updateLists(book: WatchlistBook, undoText?: string): void {
    const before = this.listBook;
    this.listBook = stampedLists(book, new Date());
    this.listsSaved = this.listBook;
    saveWatchlists(this.listBook);
    this.applyLists();
    this.store.save(LISTS_KEY, this.listBook).subscribe();
    if (undoText) {
      this.snackBar.open(undoText, 'Undo', {duration: UNDO_MS}).onAction().subscribe(() => this.updateLists(before));
    }
  }

  /** Rebuilds the lists on the page from the saved ones, keeping the quotes already loaded and loading only what is new. */
  private applyLists(): void {
    const shown = new Map(this.watchLists.map(list => [list.id, list]));
    const toLoad: Watchlist[] = [];
    this.watchLists = this.listBook.lists.map(def => {
      const current = shown.get(def.id);
      if (current && current.symbols.join() === def.symbols.join()) {
        current.title = def.title;
        return current;
      }
      const list = toWatchlist(def);
      // Rows already loaded stay on screen for the stocks that remain; the list is fetched again only when one was added.
      const kept = (current?.dataSource.data ?? []).filter(stock => def.symbols.includes(stock.quote?.symbol));
      list.dataSource = new MatTableDataSource<Stock>(kept);
      list.readAt = current?.readAt;
      list.state = def.symbols.length === 0 ? 'empty' : kept.length ? 'ready' : undefined;
      if (kept.length < def.symbols.length) {
        toLoad.push(list);
      }
      return list;
    });
    if (this.editingListId && !this.watchLists.some(list => list.id === this.editingListId)) {
      this.editingListId = undefined;
    }
    // A holding taken out of its list moves to the list of holdings, and back out when it joins a list again.
    if (this.syncHeldList() && this.heldOutside.dataSource.data.length < this.heldOutside.symbols.length) {
      toLoad.push(this.heldOutside);
    }
    this.showLists();
    toLoad.forEach(list => this.loadList(list));
    this.refreshSummary();
  }

  /**
   * Brings in the lists kept in the database, when the store is answering, and settles which copy is current: the later
   * save wins (see `reconcileLists`). Until a list is edited nothing is saved anywhere and the starting lists show.
   */
  private loadStoredLists(): void {
    this.store.load(LISTS_KEY).subscribe(stored => {
      if (!stored.available) {
        return;
      }
      const inFile = stored.value === undefined ? undefined : parseWatchlists(JSON.stringify(stored.value));
      const unreadable = !!stored.damaged || (stored.value !== undefined && !inFile);
      const {book, writeFile, writeBrowser} = reconcileLists(this.listsSaved, inFile, unreadable);
      if (writeBrowser && book) {
        this.listBook = book;
        this.listsSaved = book;
        saveWatchlists(book);
        this.applyLists();
      }
      if (writeFile) {
        this.store.save(LISTS_KEY, this.listBook).subscribe();
      }
    });
  }

  /**
   * A correction of what is recorded ("Edit" in a stock's details). It replaces the holding, so it is said in a
   * sentence and can be taken back, like the purchases and sales entered beside it. The cash is not touched.
   */
  savePosition(position: Position, id = activeOf(this.book).id): void {
    const shares = `${shareCount(position.shares)} share${position.shares === 1 ? '' : 's'}`;
    this.changeWithUndo(this.withIn(id, correctedTo(this.portfolioById(id), withPosition(this.portfolioById(id), position), this.priceNow, this.lastPrice)),
      `${position.symbol} is now recorded as ${shares} at ${position.price.toFixed(2)}${this.inName(id)}.`, this.book);
  }

  /**
   * Records a purchase or a sale that happened: the holding that results and, when the reader said the money
   * came from or went to this portfolio's cash, the cash, in one save. Otherwise the money of a purchase would be
   * counted twice (as the stock and as cash) and every size the plan gives would be too large. What was recorded
   * is said in a sentence, with what it did to the cash, and can be taken back.
   */
  /**
   * @param away the trade was entered away from the plan box (in "Could add"): the sentence and its Undo are then
   *             also shown where the reader is, when the plan box is not on screen
   */
  recordTrade(trade: Trade, away = false, id = activeOf(this.book).id): void {
    this.applyTrades([trade], trade.text, away, id);
  }

  /**
   * Records several purchases together (the stocks ticked in "Could add"): every holding and the cash in one save,
   * one sentence that names them, and one Undo that takes them all back.
   */
  recordTrades(trades: Trade[]): void {
    if (trades.length === 1) {
      this.recordTrade(trades[0], true);
    } else if (trades.length > 1) {
      const symbols = trades.map(trade => trade.symbol);
      this.applyTrades(trades, `Recorded ${trades.length} purchases: ${symbols.slice(0, -1).join(', ')} and ${symbols[symbols.length - 1]}.`, true);
    }
  }

  /** The holdings and the cash after the trades given, saved in one step, said in one sentence, with one Undo. */
  private applyTrades(trades: Trade[], text: string, away: boolean, id = activeOf(this.book).id,
                      also: (portfolio: Portfolio) => Portfolio = it => it): void {
    const before = this.book;
    // Shares still without a price are counted first: at today's, or at what they are sold for now.
    const soldAt = (symbol: string) => trades.find(it => it.symbol === symbol)?.sale?.price;
    let portfolio: Portfolio = also(settled(this.portfolioById(id), symbol => this.priceNow(symbol) ?? soldAt(symbol)));
    trades.forEach(trade => portfolio = trade.holding ? withPosition(portfolio, trade.holding) : withoutPosition(portfolio, trade.symbol));
    trades.forEach(trade => portfolio = trade.sale ? withSale(portfolio, trade.sale) : portfolio);
    // What was sold again is no longer one of the week's buys.
    portfolio = weekBuysHeld(portfolio);
    const change = trades.reduce((sum, trade) => sum + trade.cashChange, 0), had = portfolio.cash ?? 0;
    let cashText = portfolio.cash === undefined ? '' : ' Cash was left as it was.';
    if (change !== 0) {
      const cash = Math.max(0, Math.round(((portfolio.cash ?? 0) + change) * 100) / 100);
      portfolio = {...portfolio, cash};
      cashText = ` Cash is now ${money(cash)}.`;
    }
    // The money that came from outside or went there (worth.ts); what the recorded cash paid moved nothing. A cash that
    // could not cover all of it stops at zero: the rest came from outside.
    portfolio = withPutIn(portfolio, change === 0 ? 0 : (portfolio.cash ?? 0) - had - change);
    trades.forEach(trade => portfolio = withMoved(portfolio, movedByTrade(trade, trade.cashChange, this.priceNow, this.today)));
    const where = this.inName(id) ? ` Recorded${this.inName(id)}.` : '';
    this.changeWithUndo(this.withIn(id, portfolio), text + where + cashText, before, away && !this.planBoxOnScreen());
  }

  /** Today's price of a stock, for the money its shares stand for. */
  private readonly priceNow = (symbol: string): number | undefined => {
    const price = this.stocksBySymbol.get(symbol)?.quote?.price;
    return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : undefined;
  };

  /** The last price recorded in the log for a stock without one now: what its portfolio's worth was last kept at. */
  private readonly lastPrice = (symbol: string): number | undefined => {
    const day = Object.keys(this.log.days).sort().reverse().find(it => this.log.days[it].s[symbol]?.p > 0);
    return day ? this.log.days[day].s[symbol].p : undefined;
  };

  /**
   * Counts the shares that waited for a price (worth.ts), once prices are in. It is a save nobody asked for, so it is
   * made only over the very copy this page shows: another window may have saved since. The Undo offered stays.
   */
  countWaiting(): void {
    const count = (book: PortfolioBook): PortfolioBook => ({...book, portfolios: book.portfolios.map(it => settled(it, this.priceNow))});
    const waits = () => this.book.portfolios.some(it => settled(it, this.priceNow) !== it);
    if (!waits()) {
      return;
    }
    this.portfolioStore.load().subscribe(stored => {
      if (stored.available && !stored.damaged && stored.book && stored.book.savedAt === this.book.savedAt && waits()) {
        this.book = stamped(count(this.book), new Date());
        saveBook(this.book);
        this.portfolio = activeOf(this.book);
        this.writeFile();
      }
    });
  }

  /** Whether the top of the plan box, where the notice of a change stands, is in the window now. */
  private planBoxOnScreen(): boolean {
    const box = document.querySelector('app-positions-card')?.getBoundingClientRect();
    return !!box && box.top >= 0 && box.top < window.innerHeight - 160;
  }

  /** Takes the record of a sale out of the portfolio shown (one entered by mistake), with an Undo. Nothing else changes. */
  removeSale(index: number): void {
    const sale = this.portfolio.sales?.[index];
    if (sale) {
      this.changeWithUndo(withActive(this.book, withoutSale(this.portfolio, index)),
        `Removed the record of ${sale.symbol} sold on ${sale.day}. Your shares and cash stay as they are.`, this.book, !this.planBoxOnScreen());
    }
  }

  removePosition(symbol: string, id = activeOf(this.book).id): void {
    // The button pressed in a stock's details goes with the holding it stood under, and the keyboard fell to the page
    // (a review, 2026-11-28): it is put back on the row's own button, where Esc and Enter go on from.
    const details = (document.activeElement as HTMLElement | null)?.closest('tr.detail-row');
    this.changeWithUndo(this.withIn(id, correctedTo(this.portfolioById(id), weekBuysHeld(withoutPosition(this.portfolioById(id), symbol)), this.priceNow, this.lastPrice)),
      `Removed ${symbol} from what you own${this.inName(id)}.`, this.book);
    if (details) {
      setTimeout(() => {
        if (!details.isConnected || (document.activeElement && document.activeElement !== document.body)) {
          return;
        }
        details.previousElementSibling?.querySelector<HTMLElement>('button.toggle')?.focus();
      });
    }
  }

  /** Applies a change to what is owned, says it in a sentence and offers to take it back. */
  private changeWithUndo(book: PortfolioBook, text: string, before: PortfolioBook, alsoHere = false): void {
    this.updateBook(book, {text, undo: before});
    // The notice with its Undo stands in the plan box. On the watchlist's view that box is hidden, so the same
    // sentence and the same way back are shown where the change was made. It takes back only this change: once
    // another change has replaced the notice, the message does nothing.
    if (this.shows === 'watchlist' || alsoHere) {
      this.snackBar.open(text, 'Undo', {duration: UNDO_MS}).onAction().subscribe(() => {
        if (this.notice?.undo === before) {
          this.undoChange();
        }
      });
    }
  }

  saveSettings(settings: PortfolioSettings): void {
    this.updateBook(withActive(this.book, correctedTo(this.portfolio, {
      ...this.portfolio, cash: settings.cash, lossBudgetPercent: settings.lossBudgetPercent, reservePercent: settings.reservePercent,
      takeProfitPercent: settings.takeProfitPercent,
    }, this.priceNow)));
  }

  /** The ticks of the other portfolios "This week's buy" counts and spends from: kept with the shown portfolio. */
  saveCountWith(ids: string[]): void {
    const {countWith, ...rest} = this.portfolio;
    this.updateBook(withActive(this.book, ids.length ? {...rest, countWith: ids} : rest));
  }

  /** A setting of one portfolio's part of "This week's buy" (its loss budget): kept with that portfolio. */
  saveMoveSettings(settings: MoveSettings): void {
    const {id, ...rest} = settings;
    this.updateBook(withSettings(this.book, id, rest));
  }

  /** The purchases recorded from one portfolio's part of "This week's buy": saved in that portfolio, with one Undo. */
  recordMoveTrades(recorded: { id: string, trades: Trade[] }): void {
    const {id, trades} = recorded;
    if (!trades.length) {
      return;
    }
    // Kept as this week's buys, in the same step (one Undo): the box then neither proposes them again nor gives the
    // loss budget again (a review, 2026-11-29). What a purchase spent is the cost it added to the holding.
    const held = this.portfolioById(id).positions;
    const buys: WeekBuy[] = trades.flatMap(trade => {
      const was = held[trade.symbol];
      const dollars = trade.holding ? Math.round((trade.holding.shares * trade.holding.price - (was ? was.shares * was.price : 0)) * 100) / 100 : 0;
      return dollars > 0 ? [{symbol: trade.symbol, dollars, day: this.today}] : [];
    });
    const withBuys = (portfolio: Portfolio): Portfolio => {
      const {weekBuys, ...rest} = portfolio;
      const kept = [...weekBuysOn(weekBuys, this.today), ...buys];
      return kept.length ? {...rest, weekBuys: kept} : rest;
    };
    const symbols = trades.map(trade => trade.symbol);
    const text = trades.length === 1 ? trades[0].text
      : `Recorded ${trades.length} purchases: ${symbols.slice(0, -1).join(', ')} and ${symbols[symbols.length - 1]}.`;
    this.applyTrades(trades, text, true, id, withBuys);
  }

  selectPortfolio(id: string): void {
    // What "This week's buy" buys is the shown portfolio's: the strip of another portfolio starts without it, until
    // the table says what it buys there.
    if (id !== activeOf(this.book).id) {
      this.moveShown = {buys: [], ask: NOT_ASKABLE};
    }
    this.updateBook(selectPortfolio(this.book, id));
    if (id === BROKER_ACCOUNT && this.syncsItself) {
      this.syncBroker();
    }
  }

  /**
   * Asks the server to copy the practice account from Alpaca, and shows the copy. The server has already written it
   * into the saved portfolios, so the page puts it into its own book and its browser copy and does NOT save the book
   * back. Without keys, and before any copy, the answer has no portfolio and nothing changes. When Alpaca did not
   * answer, the last copy is shown and the bar says so.
   */
  syncBroker(): void {
    this.broker.sync().subscribe(answer => {
      // What is waiting is known only when Alpaca answered: "none" from a try that failed would bring "Order…" back
      // on a row whose order is still there.
      if (answer.synced) {
        this.brokerWaiting = answer.waiting;
      }
      this.brokerOff = !answer.synced && answer.reason === 'not-configured';
      // Old whenever the copy could not be made, also when the app's own server did not answer and sent no copy
      // along: what is on screen is then the copy the book already holds.
      this.brokerStale = !answer.synced && !this.brokerOff;
      if (answer.settings) {
        this.brokerSettings = answer.settings;
      }
      if (answer.portfolio) {
        this.brokerCopy = answer.portfolio;
        this.book = withBrokerCopy(this.book, answer.portfolio);
        saveBook(this.book);
        this.showBook();
      }
    });
  }

  /**
   * For the table: the broker's portfolio and the orders waiting there, while that portfolio is among the saved ones.
   * The same object until a copy brings other orders, so the table is not worked out again on every look.
   */
  get brokerOfTable(): { account: string, waiting: Waiting[] } | undefined {
    if (!this.book.portfolios.some(it => it.id === BROKER_ACCOUNT && isKeptByBroker(it))) {
      return undefined;
    }
    if (this.tableBroker?.waiting !== this.brokerWaiting) {
      this.tableBroker = {account: BROKER_ACCOUNT, waiting: this.brokerWaiting};
    }
    return this.tableBroker;
  }

  private tableBroker?: { account: string, waiting: Waiting[] };

  /** The switch or a limit for orders at Alpaca was changed in the bar: the server keeps it and answers what is in force. */
  changeBrokerSettings(change: Partial<BrokerSettings>): void {
    this.broker.changeSettings(change).subscribe(kept => {
      if (kept) {
        this.brokerSettings = kept;
        return;
      }
      // The change was not taken (the app's server did not answer, or said no). The field kept what was typed and
      // the switch its new position, as if they were in force: they go back to what is, and that is said. The fields
      // are taken away and drawn again, since a field keeps what was typed into it while its value has not changed.
      const inForce = this.brokerSettings;
      this.brokerSettings = undefined;
      this.notice = {text: 'That change to "Orders at Alpaca" was not saved: the app did not take it. The settings are as they were.'};
      setTimeout(() => this.brokerSettings = inForce);
    });
  }

  addPortfolio(name: string): void {
    this.updateBook(addPortfolio(this.book, name));
  }

  renamePortfolio(name: string): void {
    if (isKeptByBroker(activeOf(this.book))) {
      return;                                       // the broker's portfolio keeps its name: the server would put it back
    }
    this.updateBook(renamePortfolio(this.book, this.book.active, name));
  }

  /** Removes the portfolio being shown, with a way back: it may hold positions typed in by hand. */
  removePortfolio(): void {
    if (isKeptByBroker(activeOf(this.book))) {
      if (!this.brokerOff) {
        return;                                     // not while its keys are set: the server would put it back
      }
      this.brokerCopy = undefined;                  // the keys are gone: the owner lets it go, and it stays gone
    }
    const name = activeOf(this.book).name;
    this.updateBook(removePortfolio(this.book, this.book.active), {text: `Removed the portfolio "${name}".`, undo: this.book});
  }

  /** Takes back the last change that offered it. */
  undoChange(): void {
    if (this.notice?.undo) {
      this.updateBook(this.notice.undo);
    }
  }

  /** Saves every portfolio as one file: a backup, or the way to carry them to another browser or computer. */
  exportBook(): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.book, null, 2)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `portfolios-${this.today}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Replaces every portfolio with the ones in an exported file, after checking the whole file is sound. */
  importBook(text: string): void {
    const read = parseBook(text);
    if (!read) {
      this.notice = {text: 'That file is not a portfolios export from this app, so nothing was changed.'};
      return;
    }
    // Where a portfolio here is replaced, the money counted into it goes on from what stood here: the file is a change
    // of the record, not a gain or a loss.
    const here = new Map(this.book.portfolios.map(it => [it.id, it]));
    const imported: PortfolioBook = {
      ...read,
      portfolios: read.portfolios.map(it => here.has(it.id) ? correctedTo(here.get(it.id)!, it, this.priceNow, this.lastPrice) : it),
    };
    const count = imported.portfolios.length;
    this.updateBook(imported, {text: `Imported ${count} portfolio${count === 1 ? '' : 's'}, replacing what was here.`, undo: this.book});
  }

  /** Applies a change to the book and saves it: to this browser at once, and to the database. */
  private updateBook(book: PortfolioBook, notice?: BookNotice): void {
    // Whatever book this is (an Undo's, an imported file's, one made before the last copy), the broker's portfolio in
    // it is the last copy: the server stores it so, and the page must not show an older one meanwhile.
    // The daily worth is kept by a portfolio's id: whatever this book takes away, its ids are not given out again.
    const kept = keepingIds(book, this.book);
    this.book = stamped(this.brokerCopy ? withBrokerCopy(kept, this.brokerCopy) : kept, new Date());
    saveBook(this.book);
    this.notice = notice;
    this.showBook();
    this.writeFile();
  }

  private showBook(): void {
    this.portfolio = activeOf(this.book);
    this.stakes.clear();
    if (this.syncHeldList()) {
      const list = this.heldOutside;
      if (list.dataSource.data.length < list.symbols.length) {
        this.loadList(list);   // the page's totals are refreshed when its quotes arrive
      } else {
        this.refreshSummary();   // a holding left the list: take it out of the counts too
        return;
      }
    }
    this.refreshPositions();
  }

  /**
   * Puts the holdings that are in none of the lists into the extra list. It takes the symbols held in any
   * portfolio, so switching between portfolios loads nothing new. True when that list changed.
   */
  private syncHeldList(): boolean {
    const listed = new Set(this.watchLists.flatMap(list => list.symbols));
    const outside = symbolsHeld(this.book).filter(symbol => !listed.has(symbol));
    const list = this.heldOutside;
    if (outside.join() === list.symbols.join()) {
      return false;
    }
    list.symbols = outside;
    list.dataSource = new MatTableDataSource<Stock>(list.dataSource.data.filter(stock => outside.includes(stock.quote?.symbol)));
    if (outside.length === 0) {
      list.state = undefined;
    }
    this.showLists();
    return true;
  }

  private showLists(): void {
    this.shownLists = this.heldOutside.symbols.length ? [...this.watchLists, this.heldOutside] : this.watchLists;
    // A list that is no longer shown is no longer a failed one. On a day without prices every holding counts as
    // held outside the lists, and that list fails with the others; once the prices are in it is empty and is not
    // loaded again, and it used to keep the bar on "Prices could not be loaded" after everything had loaded.
    const gone = [...this.failedLists].filter(id => !this.shownLists.some(list => list.id === id));
    if (gone.length > 0) {
      gone.forEach(id => this.failedLists.delete(id));
      this.tellBar();
    }
  }

  private writeFile(): void {
    this.portfolioStore.save(this.book).subscribe(saved => {
      this.savedIn = saved ? (this.portfolioStore.lasting ? 'database' : 'memory') : 'browser';
      if (saved) {
        this.bookRead = 'read';
      }
    });
  }

  /**
   * Brings in the copy kept in the database, when the store is answering, and settles which copy is current: the later
   * save wins, and an empty copy never replaces one with positions (see `reconcile`).
   */
  private loadStoredBook(): void {
    this.portfolioStore.load().subscribe(stored => {
      if (!stored.available) {
        this.savedIn = 'browser';
        // A book that was read before is still the one shown.
        this.bookRead = this.bookRead === 'read' ? 'read' : 'unread';
        return;
      }
      this.savedIn = this.portfolioStore.lasting ? 'database' : 'memory';
      this.bookRead = stored.damaged ? 'unread' : 'read';
      if (stored.damaged) {
        this.notice = {
          text: 'The portfolios saved in the database could not be read, so the copy kept in this browser is shown. ' +
            'Your next change replaces them; the unreadable version is kept in the database as the one before.',
        };
      }
      const {book, writeFile, writeBrowser} = reconcile(this.book, stored.book, stored.damaged);
      if (writeBrowser) {
        this.book = book;
        this.notice = undefined;   // an Undo offered for the copy just replaced no longer applies
        saveBook(book);
        this.showBook();
      }
      if (writeFile) {
        this.writeFile();
      }
    });
  }

  /** Which of the stocks held, in all the portfolios together, each stock on the page moved with. */
  private refreshOverlaps(): void {
    const symbols = new Set(this.book.portfolios.flatMap(it => Object.keys(it.positions)));
    const held = [...symbols].flatMap(symbol => this.stocksBySymbol.get(symbol) ?? []);
    this.overlaps = new Map([...this.stocksBySymbol].flatMap(([symbol, stock]) => {
      const found = held.length ? overlapOf(stock, held) : undefined;
      return found ? [[symbol, found] as [string, Overlap]] : [];
    }));
  }

  private overlapCell(stock: Stock): FactCell {
    const found = this.overlaps.get(stock.quote?.symbol ?? '');
    return found ? {text: `${found.count} of ${found.of}`, tip: overlapText(found)}
      : {text: '', tip: 'You hold no other stock it could be compared with.'};
  }

  private againstCellOf(stock: Stock): FactCell {
    const signal = signalFor(stock), against = signal ? againstOf(signal) : [];
    const {tags, more} = againstCell(against);
    return {text: [...tags, ...(more ? [`+${more}`] : [])].join(', '), tip: against.map(it => it.text).join('\n')};
  }

  private badQuarterCell(stock: Stock): FactCell {
    const left = jumpWithin(stock) ? undefined : badQuarterOf(volatilityFor(stock));
    return {text: left === undefined ? '' : `$${left}`, tip: BAD_QUARTER_HELP};
  }

  private checksCell(stock: Stock): FactCell {
    const wheel = wheelOf(stock), total = wheel && wheelTotal(wheel);
    return total ? {text: `${total.passed} of ${total.of}`, tip: `${wheelTotalText(total)}. Not tested as a whole.`} : {text: '', tip: ''};
  }

  /**
   * Works out the plan from today's prices: in full for the portfolio being shown, and for every other portfolio
   * as far as its button needs: what that plan expects.
   */
  private refreshPositions(): void {
    this.askLongHistory();
    this.refreshOverlaps();
    const context = {
      stocks: this.stocksBySymbol, today: this.today, log: this.log,
      indexNow: this.indexNow, indexHistory: this.indexHistory, indexHistoryLong: this.indexHistoryLong, fear: this.fear,
    };
    const shown = planFor(this.portfolio, context);
    this.positions = shown.view;
    this.positionBySymbol = new Map(this.positions.rows.map(row => [row.symbol, row]));
    // How far the stocks of this portfolio are one bet: by what each is worth today, over the year of prices loaded.
    // Not said while a holding has no price (also while the prices are still arriving): it would be about fewer
    // stocks than the headline counts, and NO PRICE says what to do about the one that is missing.
    const valued = this.positions.rows.some(row => row.view.value === undefined) ? undefined
      : this.positions.rows.flatMap(row => {
        const stock = this.stocksBySymbol.get(row.symbol);
        return stock && row.view.value !== undefined ? [{stock, value: row.view.value}] : [];
      });
    this.positionsTogether = valued ? oneBetText(valued, this.indexHistory) : '';
    this.positionsBet = valued ? oneBetFacts(valued, this.indexHistory) : [];
    this.companyNames = Object.fromEntries(this.positions.rows.map(row => {
      const stock = this.stocksBySymbol.get(row.symbol);
      // The company's name with its sector and industry, as the lists say it for the same symbol.
      return [row.symbol, stock ? this.symbolTooltip(stock) : ''];
    }));
    this.plan = shown.steps;
    const shownId = activeOf(this.book).id;
    const plans = this.book.portfolios.map(it => ({portfolio: it, plan: it.id === shownId ? shown : planFor(it, context)}));
    // Kept for a stock's details, which show the holding of the portfolio that holds the stock, whichever is shown.
    this.plansById = new Map(plans.map(it => [it.portfolio.id, it.plan]));
    this.stakes.clear();
    // The plan's own BUY step stands whenever a stock marked DIP is not held, whatever the cash. On a tab it said
    // "to do: BUY" with a green dot for a portfolio that has nothing to spend, and the dot went grey once the tab was
    // opened (the portfolio shown says what "This week's buy" buys). A tab says BUY only where there is cash to use.
    const canBuy = (it: typeof plans[number]) => (it.portfolio.cash ?? 0) - (it.plan.view.reserve?.dollars ?? 0) >= 1;
    this.toDo = Object.fromEntries(plans.map(it => [it.portfolio.id, toDoVerbs(it.plan.steps.filter(step => step.kind !== 'buy' || canBuy(it)))]));
    this.planKinds = Object.fromEntries(plans.map(it => [it.portfolio.id, toDoKinds(it.plan.steps.filter(step => step.kind !== 'buy' || canBuy(it)))]));
    // The marked stocks as recommendations: sized for the portfolio being shown ("Could add"), and for every
    // portfolio where a stock's details say where it fits.
    this.recommendations = shown.recommendations;
    this.sizing = shown.sizing;
    // The owner's other portfolios, valued today, for "Also count what you own in"; the portfolio shown and the ones
    // it counts are what "This week's buy" spends from (each with its own cash, limit and loss budget).
    // The practice account is money that is not real: no portfolio can count it, and it counts none.
    this.moveOthers = isKeptByBroker(activeOf(this.book)) ? []
      : plans.filter(it => it.portfolio.id !== shownId && it.plan.sizing && !isKeptByBroker(it.portfolio)).map(it => ({id: it.portfolio.id, name: it.portfolio.name}));
    const counted = new Set(this.portfolio.countWith ?? []);
    const moving = plans.filter(it => it.portfolio.id === shownId || counted.has(it.portfolio.id))
      .sort((a, b) => (a.portfolio.id === shownId ? 0 : 1) - (b.portfolio.id === shownId ? 0 : 1));
    this.movePortfolios = moving.map(it => ({
      id: it.portfolio.id, name: it.portfolio.name, cash: it.portfolio.cash, keep: it.plan.view.reserve?.dollars ?? null,
      ...(it.portfolio.planBudgetPercent !== undefined ? {budgetPercent: it.portfolio.planBudgetPercent} : {}),
      ...(it.plan.sizing ? {sizing: it.plan.sizing} : {}),
      // Orders at the broker are whole shares, so its portfolio is sized in whole shares.
      ...(isKeptByBroker(it.portfolio) ? {wholeShares: true} : {}),
      ...boughtThisWeekOf(it.portfolio, this.today),
      recommendations: it.plan.recommendations,
    }));
    this.movePositions = Object.fromEntries(moving.map(it => [it.portfolio.id, it.portfolio.positions]));
    const moveSymbols = new Set(moving.flatMap(it => [
      ...it.plan.recommendations.map(r => r.symbol), ...(it.plan.sizing?.holdings ?? []).filter(h => h.cases).map(h => h.symbol),
    ]));
    this.moveCases = Object.fromEntries([...moveSymbols].flatMap(symbol => {
      const found = caseOf(this.stocksBySymbol.get(symbol), {log: this.log, today: this.today});
      return found ? [[symbol, found] as const] : [];
    }));
    this.moveNames = Object.fromEntries([...moveSymbols].map(symbol => [symbol, companyName(this.stocksBySymbol.get(symbol))]));
    this.tableNames = {...this.moveNames, ...Object.fromEntries(this.positions.rows.map(row => [row.symbol, companyName(this.stocksBySymbol.get(row.symbol))]))};
    this.moveUnchecked = shown.unchecked;
    this.newlyMarked = new Set(this.opportunities.filter(it => it.isNew).map(it => it.symbol));
    this.refreshHead();
    this.refreshAsk();
    this.refreshCalendar();
  }

  /**
   * "This week's buy" says what it buys in the shown portfolio: the head draws the portfolio after it. Taken in after
   * this round of the page's own checking, because the head stands above the box that says it.
   */
  onMoveShown(shown: MoveShown): void {
    if (JSON.stringify(shown) === JSON.stringify(this.moveShown)) {
      return;
    }
    Promise.resolve().then(() => {
      this.moveShown = shown;
      this.refreshHead();
      this.refreshAsk();
    });
  }

  /** What the bar's one button asks now: the buy's AI, the AI on the holdings, or both. */
  private refreshAsk(): void {
    const id = activeOf(this.book).id;
    const holds = this.positions.rows.length > 0;
    const stands: AskState = {
      can: holds && this.portfolioAi.canAsk(id), busy: this.standsBusy || !!this.run?.thenMove,
      why: holds ? '' : 'this portfolio holds nothing',
    };
    this.ask = oneAsk(this.moveShown.ask, stands, this.asksItself);
    this.considerAsking();
  }

  /**
   * "Ask the AI": the holdings first (under a minute), then the buy (minutes). One after the other, because the
   * reader on this computer answers one question at a time. `only` and `itself`: the page asking by itself asks what
   * is out of date and no more; a click asks whatever can be asked.
   */
  askTheAi(only?: { stands: boolean, move: boolean }, itself?: AskedItself): void {
    const move = this.ask.move && (only?.move ?? true), stands = this.ask.stands && (only?.stands ?? true);
    const run: AskRun = {portfolio: activeOf(this.book).id, thenMove: stands && move, taken: false, ...(itself ? {itself} : {})};
    if (stands) {
      this.run = run;
      this.standsBusy = true;
      // Not taken: the AI is busy with another question, is not set up here, or the question was refused.
      const notTaken = (step: string) => {
        this.standsBusy = false;
        if (this.run === run) {
          this.run = undefined;
        }
        if (run.thenMove && step === 'failed') {
          this.askMove(run);
        }
        this.refreshAsk();
      };
      this.portfolioAi.askAbout(run.portfolio).subscribe({
        next: step => {
          this.toldItself(run, 'stands', step);
          if (step === 'asking') {
            run.taken = true;   // `onPortfolioAi` follows it from here, and asks about the buy once it has answered
          } else {
            notTaken(step);
          }
        },
        // What is sent could not be put together (the prices of the day failed to load): the button is free again.
        error: () => notTaken('not-asked'),
      });
    } else if (move) {
      this.askMove(run);
    }
    this.refreshAsk();
  }

  /**
   * The buy's AI, about the portfolio the question was started for: another portfolio shown by now is not asked in
   * its place. By a click it is asked at once; by itself the table first looks at what the server keeps for this buy
   * (another window may have asked meanwhile), and asks only when there is no answer and none under way.
   */
  private askMove(run: AskRun): void {
    const shown = activeOf(this.book).id === run.portfolio ? this.buyMove : undefined;
    if (!run.itself) {
      shown?.askAi();
    } else if (shown) {
      shown.askUnlessAnswered(run.itself.fingerprint, step => this.toldItself(run, 'move', step));
    } else {
      this.toldItself(run, 'move', 'gone');
    }
  }

  /** The AI on the holdings started or stopped answering: the button follows, and the buy's AI is asked once it is free. */
  private onPortfolioAi(asking: boolean): void {
    const was = this.standsBusy;
    this.standsBusy = asking;
    const run = this.run;
    if (was && !asking && run?.taken) {
      this.run = undefined;
      if (run.thenMove) {
        this.askMove(run);
      }
    }
    this.refreshHead();
    this.refreshAsk();
  }

  // ---- the page asks by itself ----

  /** Looks, a few seconds after the last change, whether the view's AI should be asked without a click. */
  private considerAsking(): void {
    if (!this.asksItself || this.gone) {
      return;
    }
    clearTimeout(this.askTimer);
    this.askTimer = setTimeout(() => this.askByItself(), SETTLE_MS);
  }

  /** Which reading of what is held, and which buy, the page would ask about now. */
  private wantedNow(): { stands?: string, move?: string } {
    const id = activeOf(this.book).id;
    // The stocks the AI would be told of: the ones with a price whose figures the page has, as many as the server
    // takes. A reading of exactly these is of what is held now (a stock without a price never is in a reading).
    const held = this.positions.rows.filter(row => row.view.value !== undefined && row.view.value > 0 && this.stocksBySymbol.has(row.symbol))
      .map(row => row.symbol).slice(0, MOST_HOLDINGS);
    const plans = holdingPlans(this.plan);
    const reading = newestReading(this.portfolioAi.state$.value, id);
    const stands = standsKeyOf({
      portfolio: id, today: this.today, held, steps: stepsAskedOf(held, symbol => planSent(plans.get(symbol))),
      ...(reading ? {reading, readingDay: localDay(new Date(reading.asked))} : {}),
    });
    const move = moveKeyOf(id, this.moveShown.askKey);
    return {...(stands ? {stands} : {}), ...(move ? {move} : {})};
  }

  /** What `autoAskOf` says of the page as it is now, with the keys of what is wanted. */
  private askableNow(): { now: { stands: boolean, move: boolean }, wanted: { stands?: string, move?: string }, id: string, storage: Storage | undefined } {
    const id = activeOf(this.book).id;
    const wanted = this.wantedNow();
    const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
    const now = autoAskOf({
      on: this.asksItself, inSight: this.shows === 'portfolio' && document.visibilityState === 'visible',
      ready: !this.working && !this.planTrouble && !this.noPrices, ask: this.ask, portfolio: id,
      ...(wanted.stands ? {standsKey: wanted.stands} : {}), ...(wanted.move ? {moveKey: wanted.move} : {}),
      tried: this.askedItself, counts: loadCounts(storage), today: this.today,
    });
    return {now, wanted, id, storage};
  }

  private askByItself(): void {
    if (this.gone) {
      return;
    }
    const first = this.askableNow().now;
    if (!first.stands && !first.move) {
      return;
    }
    // What the server keeps may be newer than what this window knows (another window asked meanwhile): looked at
    // again first, and what is still wanted after that is asked.
    this.portfolioAi.refresh().subscribe(() => {
      if (this.gone) {
        return;
      }
      const {now, wanted, id, storage} = this.askableNow();
      if (!now.stands && !now.move) {
        return;
      }
      if (now.stands) {
        this.askedItself.add(wanted.stands!);
      }
      if (now.move) {
        this.askedItself.add(wanted.move!);
      }
      this.askTheAi(now, {
        ...(now.stands ? {stands: wanted.stands!} : {}),
        ...(now.move ? {move: wanted.move!, fingerprint: this.moveShown.askKey!} : {}),
        storage,
      });
    });
  }

  /**
   * How a question the page asked by itself went. One that went out counts toward the day's few. One the AI was too
   * busy for is asked again once it may be free, a few times at most; one that was never asked (the answer was there
   * already, the buy or the portfolio shown is another by now) is not counted, and may be asked in its turn.
   */
  private toldItself(run: AskRun, kind: AutoKind, step: string): void {
    const itself = run.itself;
    const key = kind === 'stands' ? itself?.stands : itself?.move;
    if (!itself || !key) {
      return;
    }
    // The buy that waited for the holdings' answer is not asked when that question was not taken: it waits with it.
    const waiting = kind === 'stands' && run.thenMove && step !== 'asking' && step !== 'failed' ? itself.move : undefined;
    if (step === 'asking') {
      saveCounts(itself.storage, counted(loadCounts(itself.storage), this.today, kind, run.portfolio));
    } else if (step === 'busy') {
      const looks = (this.busyLooks.get(key) ?? 0) + 1;
      this.busyLooks.set(key, looks);
      if (looks <= MOST_BUSY_RETRIES) {
        setTimeout(() => {
          this.askedItself.delete(key);
          if (waiting) {
            this.askedItself.delete(waiting);
          }
          this.considerAsking();
        }, BUSY_RETRY_MS);
      }
    } else if (step === 'gone') {
      this.askedItself.delete(key);
    } else if (waiting) {
      this.askedItself.delete(waiting);
    }
  }

  /** "Close these details" under a row of the Portfolio view's table. */
  closeInTable(stock: Stock): void {
    this.buyMove?.closeRow(this.symbolOf(stock));
  }

  /** The plan's lines by where the view places them: what the settings lack, the steps about holdings, the notes on buying. */
  readonly barSteps: StepKind[] = ['news', 'setup'];
  /**
   * Over the table, of the steps about holdings: the two no row can say (a stock without a price; the price of a sell
   * order at the level set). SELL SOME, YOUR CALL and YOUR LEVEL are said in each stock's own row of the table.
   */
  readonly ownSteps: StepKind[] = ['missing', 'order'];
  /** The steps about holdings that the head of the box counts when they ask for something. */
  private readonly holdingSteps: StepKind[] = ['missing', 'trim', 'review', 'level', 'order'];
  readonly buySteps: StepKind[] = ['reserve', 'timing', 'spread'];

  /**
   * What there is to do in the box of the portfolio shown, named once at its top: the plan's steps about holdings that
   * ask for something, each with how many stocks, then how many stocks "This week's buy" buys here. The steps
   * themselves are the lines and rows under it. "Nothing to do today" when there is none.
   */
  get toDoParts(): { verb: string, kind: string, count: string, elsewhere?: boolean }[] {
    if (this.working || this.planTrouble) {
      return [];
    }
    const stocks = (n: number) => `${n} ${n === 1 ? 'stock' : 'stocks'}`;
    const parts = this.plan.filter(step => asks(step) && this.holdingSteps.includes(step.kind))
      .map(step => ({verb: step.verb, kind: step.kind as string, count: stocks(step.items.length)}));
    const buys = this.moveShown.buys.length;
    // What the buy buys in the other portfolios counted is in the table too, so it is named here: "Nothing to do
    // today" stood over five stocks to buy in another portfolio.
    const elsewhere = (this.moveShown.elsewhere ?? []).map(it => ({verb: 'BUY', kind: 'buy', count: `${stocks(it.count)} in ${it.name}`, elsewhere: true}));
    return [...parts, ...(buys > 0 ? [{verb: 'BUY', kind: 'buy', count: stocks(buys)}] : []), ...elsewhere];
  }

  /**
   * The heading of the strip: whatever else the plan asks of the portfolio shown (a limit to set, cash to hold
   * back), then `toDoParts`. It is what the tab says, in the tab's order: "Nothing to do today" stood over an amber
   * dot and a line that asked for the limit (an audit, 2026-12-01).
   */
  get leadParts(): { verb: string, kind: string, count: string, elsewhere?: boolean }[] {
    const parts = this.toDoParts;
    if (this.working || this.planTrouble) {
      return parts;
    }
    const lead = parts.filter(part => !part.elsewhere);
    const also = this.plan.filter(step => asks(step) && step.kind !== 'buy' && !lead.some(part => part.kind === step.kind))
      .map(step => ({verb: step.verb, kind: step.kind as string, count: ''}));
    return [...also, ...parts];
  }

  readonly byVerb = (_: number, part: { verb: string, count: string }) => `${part.verb} ${part.count}`;

  /**
   * What each portfolio's tab says: the kinds of what its plan asks for (its dots) and the same in words (at the
   * pointer). For the portfolio shown it is the line "To do" itself, with whatever else its plan asks (a setting,
   * say), so the tab and that line never disagree: the line counts what "This week's buy" buys here, not the plan's
   * own BUY step. Nothing while the plans are being worked out. The same object while nothing changed.
   */
  get tabsToDo(): Record<string, { kinds: string[], says: string }> {
    if (this.working || this.planTrouble) {
      return this.noTabs;
    }
    const says = (words: string[]) => words.length > 0 ? `to do: ${words.join(', ')}` : 'nothing to do today';
    const tabs = Object.fromEntries(Object.keys(this.toDo).map(id => [id, {kinds: this.planKinds[id] ?? [], says: says(this.toDo[id])}]));
    const lead = this.toDoParts.filter(part => !part.elsewhere);
    const also = this.plan.filter(step => asks(step) && step.kind !== 'buy' && !lead.some(part => part.kind === step.kind));
    tabs[this.shownId] = {
      kinds: [...new Set([...also.map(step => step.kind as string), ...lead.map(part => part.kind)])],
      says: says([...also.map(step => step.verb), ...lead.map(part => `${part.verb} ${part.count}`)]),
    };
    const written = JSON.stringify(tabs);
    if (written !== this.tabsWritten) {
      this.tabsWritten = written;
      this.tabsKept = tabs;
    }
    return this.tabsKept;
  }

  private readonly noTabs: Record<string, { kinds: string[], says: string }> = {};
  private tabsWritten = '';
  private tabsKept: Record<string, { kinds: string[], says: string }> = {};

  /** The loss budget for this purchase of the portfolio shown, as the bar's field shows it. */
  get shownBudgetPercent(): number | undefined {
    const shown = this.movePortfolios[0];
    return shown?.sizing ? shown.budgetPercent ?? DEFAULT_BUDGET_PERCENT : undefined;
  }

  /** The head: the shown portfolio as it is and after what the plan says to sell down and the move buys, with its risks. */
  private refreshHead(): void {
    const sizing = this.sizing;
    this.headAi = this.aiConcluded();
    if (!sizing) {
      this.head = undefined;
      return;
    }
    const held = this.positions.rows.map(row => row.symbol);
    const resultsIn: Record<string, number | undefined> = {};
    const beyondTests: string[] = [];
    held.forEach(symbol => {
      const stock = this.stocksBySymbol.get(symbol);
      resultsIn[symbol] = stock ? daysUntilEarnings(stock) : undefined;
      if (caseOf(stock, {log: this.log, today: this.today})?.beyondTests) {
        beyondTests.push(symbol);
      }
    });
    this.head = headOf({
      holdings: sizing.holdings, cash: this.portfolio.cash ?? 0, limitPercent: sizing.limitPercent,
      ...(this.portfolio.broker?.setAside ? {aside: this.portfolio.broker.setAside} : {}),
      buys: this.moveShown.buys, ...(this.moveShown.budget !== undefined ? {budget: this.moveShown.budget} : {}),
      ...(this.moveShown.bad !== undefined ? {bad: this.moveShown.bad} : {}), tied: this.tied,
      ...(this.positions.rows.some(row => row.view.value === undefined) ? {unpriced: true} : {}),
      notes: notesOf({steps: this.plan, held, resultsIn, beyondTests}),
    });
  }

  /**
   * What the view's AI concluded, for the head: of what is held (while that reading is of the stocks held now), then of
   * this week's buy, or where that question stands.
   */
  private aiConcluded(): HeadAi | undefined {
    const reading = newestReading(this.portfolioAi.state$.value, activeOf(this.book).id);
    const stands = reading && !readingIsOld(reading, this.positions.rows.map(row => row.symbol)) ? reading.stands.why : '';
    const move = this.moveShown.ai;
    if (!stands) {
      return move;
    }
    return {
      text: [stands, move?.text].filter(Boolean).join(' '), ...(move?.asked ? {asked: move.asked} : {}),
      sources: [...(move?.sources ?? []), ...reading!.sources].slice(0, 4),
    };
  }

  /** A chip of the head was chosen: its stock's row in the view's table comes into view with the keyboard on it. */
  jumpToStock(symbol: string): void {
    const found = document.querySelector<HTMLElement>(`app-portfolio-table button.toggle[data-symbol="${symbol}"]`);
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    found?.scrollIntoView({behavior: calm ? 'auto' : 'smooth', block: 'center'});
    found?.focus({preventScroll: true});
  }

  /** The name of the portfolio being shown. */
  get shownName(): string {
    return activeOf(this.book).name;
  }

  /** Which portfolio that is: what the user ticked in "Could add" belongs to it, whatever its name. */
  get shownId(): string {
    return activeOf(this.book).id;
  }

  // ("Where it fits", a stock's size in each portfolio, stood in its details until the owner had it taken out of
  // the Watchlist: "remove the where it fits from the app - it should not be in the watchlist". A size is on the
  // Portfolio view, in the stock's row of "Could add".)

  /** Whether a stock is marked DIP now. */
  isMarked(stock: Stock): boolean {
    return signalFor(stock)?.verdict === 'DIP';
  }

  /** Brings "How the plan was tested", at the bottom of the page, into view. */
  showPlanTests(): void {
    this.bringIntoView(document.getElementById('plan-evidence'));
  }

  /** Brings "This week's buy" into view: the plan's BUY line names it beside "Could add". */
  showBuyMove(): void {
    this.bringIntoView(document.getElementById('buy-move'));
  }

  /** Scrolls a box of the page to the top of the window (without the motion, for who asked for none) and puts the keyboard there. */
  private bringIntoView(box: HTMLElement | null): void {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    box?.scrollIntoView({behavior: calm ? 'auto' : 'smooth', block: 'start'});
    box?.focus({preventScroll: true});
  }

  private loadMarket(): void {
    this.microsoftMoneyService.getMarket().subscribe(market => {
      // A reload that brought nothing keeps the market's last figures, as the rows keep their last prices (the bar
      // says of when they are). It used to take the GOOD TIME line, "Market since" and the comparison with the
      // market off the page without a word.
      if (market.spy === undefined && market.vix === undefined && (this.fear || this.indexNow !== undefined)) {
        return;
      }
      this.fear = marketFear(market.vix);
      this.indexLine = indexLineOf(market);
      this.indexNow = market.spy;
      this.refreshPositions();
      if (market.spy !== undefined || market.vix !== undefined) {
        this.recordDay({spy: market.spy, vix: market.vix, s: {}});
        this.refreshSummary();
      }
    });
  }

  /** Adds today's reading of these stocks to the log. */
  private recordSnapshot(stocks: Stock[]): void {
    const entry: DayLog = {s: {}};
    stocks.forEach(stock => {
      const snap = snapshotOf(stock);
      if (stock.quote?.symbol && snap) {
        entry.s[stock.quote.symbol] = snap;
      }
    });
    this.recordDay(keepingMarks(this.log, this.today, entry));
  }

  /**
   * Adds readings to today's entry: in this browser at once, and in the database as a change to
   * merge, so what the recorder or another tab wrote there stays.
   */
  private recordDay(entry: DayLog): void {
    this.log = record(this.log, this.today, entry);
    saveLog(this.log);
    this.store.merge(LOG_KEY, dayChange(this.today, entry)).subscribe();
  }

  /** Reads the daily log, and what the recorder, the last re-run of the backtests and the daily copy of the records reported. */
  private loadStoredLog(): void {
    this.readStoredLog();
    this.store.load(RECORDER_STATUS_KEY).subscribe(stored =>
      this.recorderText = stored.available ? recorderLine(stored.value, this.today) : '');
    this.store.load(EVIDENCE_STATUS_KEY).subscribe(stored => {
      this.evidenceNote = stored.available ? evidenceLine(stored.value) : '';
      this.evidenceText = joinNotes([this.evidenceNote, this.copyNote]);
    });
    this.store.load(COPY_STATUS_KEY).subscribe(stored => {
      this.copyNote = stored.available ? copyLine(stored.value) : '';
      this.evidenceText = joinNotes([this.evidenceNote, this.copyNote]);
    });
  }

  /**
   * Joins the log in the database with the copy in this browser: the days the recorder added appear here, and what
   * this browser recorded while the store was not answering is sent to the database.
   */
  private readStoredLog(): void {
    this.store.load(LOG_KEY).subscribe(stored => {
      const read = stored.available && !stored.damaged, inFile = read ? parseLog(stored.value) : undefined;
      // Something else in that place is left alone, like a record that is damaged.
      if (!read || (stored.value !== undefined && !inFile)) {
        this.logRead = this.logRead === 'read' ? 'read' : 'failed';
        return;
      }
      this.logRead = 'read';
      const unsent = missingIn(inFile, this.log);
      if (inFile) {
        this.log = mergeLogs(inFile, this.log);
        saveLog(this.log);
        this.refreshSummary();
      }
      if (unsent) {
        this.store.merge(LOG_KEY, {v: 1, days: unsent}).subscribe();
      }
      const tooOld = inFile && trimChange(inFile);
      if (tooOld) {
        this.store.merge(LOG_KEY, tooOld).subscribe();
      }
    });
  }

  /** Headlines from the week of the biggest one-day fall, for stocks at least DIP_PERCENT below their high. */
  private loadDropNews(stock: Stock): void {
    const symbol = stock.quote?.symbol;
    const signal = signalFor(stock);
    if (!symbol || !signal || (signal.belowHigh ?? 0) < DIP_PERCENT || this.newsRequested.has(symbol)) {
      return;
    }
    this.newsRequested.add(symbol);
    const drop = biggestDropSinceHigh(stock);
    const query = newsQuery(stock);
    const about = (title: string) => namesCompany(title, stock);
    if (!drop || !query) {
      this.dropNews.set(symbol, {drop, headlines: []});
      return;
    }
    // Ask for articles about the fall first (Google ranks by relevance, not by what moved the price); fall back to any news.
    const from = isoDay(addDays(drop.date, -2)), to = isoDay(addDays(drop.date, 2));
    this.microsoftMoneyService.getNewsRss(`${query} ${DROP_WORDS}`, from, to).pipe(
      map(xml => xml ? parseHeadlines(xml, 3, about) : []),
      switchMap(headlines => headlines.length ? of(headlines) :
        this.microsoftMoneyService.getNewsRss(query, from, to).pipe(map(xml => xml ? parseHeadlines(xml, 3, about) : [])))
    ).subscribe(headlines => this.dropNews.set(symbol, {drop, headlines}));
  }

  private refreshSummary(): void {
    const unique = new Map<string, Stock>();
    this.shownLists.forEach(list => list.dataSource.data.forEach(stock => {
      if (stock.quote?.symbol) {
        unique.set(stock.quote.symbol, stock);
      }
    }));
    const counts = {'DIP': 0, 'WATCH': 0, 'PASS': 0, none: 0};
    const opportunities: Opportunity[] = [];
    const dipBuys: Stock[] = [];
    unique.forEach((stock, symbol) => {
      const signal = signalFor(stock);
      counts[signal?.verdict ?? 'none']++;
      if (signal?.verdict === 'DIP') {
        opportunities.push({
          // A stock is marked DIP because it dropped, so how far is known.
          symbol, name: companyName(stock),
          belowHigh: signal.belowHigh ?? DIP_PERCENT, growthText: growthChipText(growthOutlook(stock)),
          isNew: this.becameDipBuyToday(symbol), earningsSoon: signal.earningsSoon, headline: signal.headline,
        });
        dipBuys.push(stock);
      }
    });
    this.opportunities = opportunities.sort((a, b) => a.symbol.localeCompare(b.symbol));
    this.showDipBuys(dipBuys);
    this.marks = {dipBuy: counts['DIP'], watch: counts['WATCH'], pass: counts['PASS'], none: counts.none};
    this.oneBet = movingTogetherText(dipBuys, 'these', 3);
    this.together = movingTogetherFigures(dipBuys, 3);
    // Which stocks move together, over every stock on the page: one grouping, so that a letter means the same
    // group in the lists, among the candidates, in "Could add" and in "What you own" (the owner: "add the group
    // everywhere so that I can see").
    // A group keeps its letter from the last grouping with every list in: a list that did not load turned "C" into
    // "B", and the AI's "1st of C" with it (a review, 2026-11-28). While a list is missing or still loading, a new
    // group takes none of those letters either.
    const grouped = unique.size > 1 ? tiedGroups([...unique.values()]) : NO_GROUPS;
    const whole = this.failedLists.size === 0 && this.shownLists.every(list => list.state === 'ready' || list.state === 'empty');
    this.tied = keepLetters(grouped, this.lettersFrom, whole ? [] : this.lettersFrom);
    if (whole && this.tied.groups.length > 0) {
      this.lettersFrom = this.tied.groups.map(({index, symbols}) => ({index, symbols}));
      keepGroups(this.lettersFrom);
    }
    this.groupOf = groupBySymbol(this.tied);
    this.tiedCandidates = groupsAmong(this.tied, dipBuys.map(stock => stock.quote?.symbol as string));
    this.stocksBySymbol = unique;
    this.countWaiting();
    this.findable = [...unique.entries()].map(([symbol, stock]) => ({symbol, name: companyName(stock)}))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    this.newest = latestQuoteTime([...unique.values()]);
    this.tellBar();
    this.refreshPositions();
    this.track = trackFigure(this.log, this.today);
    this.loaded = unique.size > 0;
    this.refreshChanges();
  }

  /**
   * "What changed" at the top of the Watchlist, once every list has answered: stocks still on their way would read as
   * ones that could not be checked. While any list loads (again) what was said stays, without the stocks that have
   * left the lists; the last answer works it out anew (`pending`).
   */
  private refreshChanges(): void {
    const symbols = this.shownLists.flatMap(list => list.symbols);
    if (this.stillLoading) {
      const listed = new Set(symbols);
      this.changes = this.changes && {
        ...this.changes, stocks: this.changes.stocks.filter(it => listed.has(it.symbol)), unchecked: this.changes.unchecked.filter(it => listed.has(it)),
      };
      return;
    }
    this.changes = whatChanged({log: this.log, stocks: this.lastRead(), symbols, today: this.today, now: new Date()});
  }

  /** Whether a list is still on its way, for the first time or again. */
  private get stillLoading(): boolean {
    return this.pending > 0 || this.shownLists.some(list => (list.state ?? 'loading') === 'loading');
  }

  /** The stocks of every list by symbol. One of two lists is taken from the one read last: the other may have failed to load again. */
  private lastRead(counts: (stock: Stock) => boolean = () => true): Map<string, ReadStock> {
    const stocks = new Map<string, ReadStock>();
    this.shownLists.forEach(({readAt, dataSource}) => dataSource.data.filter(counts).forEach(stock => {
      const symbol = stock.quote?.symbol, other = symbol && stocks.get(symbol);
      if (symbol && readAt && (!other || other.read < readAt)) {
        stocks.set(symbol, {stock, read: readAt});
      }
    }));
    return stocks;
  }

  /**
   * "Results in the next 4 weeks", under "What changed" and by the same rule: worked out once every list has answered,
   * and while one loads again its stocks and days stay, without those that have left the lists. The shares are those of
   * the portfolios' plans, so this runs whenever they are worked out anew, and they follow a change also while a list loads.
   */
  private refreshCalendar(): void {
    const symbols = this.shownLists.flatMap(list => list.symbols);
    const portfolios = this.book.portfolios.map(it => ({name: it.name, practice: isKeptByBroker(it), rows: this.plansById.get(it.id)?.view.rows ?? []}));
    if (this.stillLoading) {
      this.calendar = this.calendar && withOnly(this.calendar, symbols, portfolios);
      return;
    }
    // Of a stock of two lists, a copy with earnings data comes before a newer one whose earnings call failed.
    const read = [...this.lastRead(), ...this.lastRead(stock => !!stock.forecast)];
    this.calendar = resultsCalendar({
      symbols, stocks: new Map(read.map(([symbol, it]) => [symbol, it.stock])), portfolios, now: new Date(),
    });
  }

  /**
   * The rows of the table at the top: the stocks marked DIP, A to Z (the page ranks nothing; an order is the
   * reader's own, by a click on a heading). The table is handed new rows only when they changed, and the button
   * that asks the AI a new list only when it changed, so that neither is drawn again on every look at the page.
   */
  private showDipBuys(dipBuys: Stock[]): void {
    const same = (a: Stock[], b: Stock[]) => a.length === b.length && a.every((row, at) => row === b[at]);
    const rows = [...dipBuys].sort((a, b) => this.symbolOf(a).localeCompare(this.symbolOf(b)));
    if (!same(rows, this.dipSource.data)) {
      this.dipSource.data = rows;
    }
    const listed = new Set(this.watchLists.flatMap(list => list.symbols));
    const askable = rows.filter(row => listed.has(this.symbolOf(row)));
    if (!same(askable, this.dipAskable)) {
      this.dipAskable = askable;
    }
  }

  /** The columns of the table at the top: the lists' own, and after the last key column one that says the list. */
  private withListColumn(columns: TableDef[]): TableDef[] {
    const list: TableDef = {
      columnName: 'list',
      columnDisplayName: 'List',
      columnTooltip: 'Which of your lists the stock is in.',
      template: this.listCellTemplate,
      templateData: (it: Stock) => this.listsOf(it),
      sortValue: (it: Stock) => this.listsOf(it),
      sortStart: 'asc',
    };
    const after = columns.findIndex(it => it.columnName === 'oneYear');
    return [...columns.slice(0, after + 1), list, ...columns.slice(after + 1)];
  }

  /** The names of the lists a stock is in, in the lists' order: "AI CHIPS", or "BIG TECH, AI CHIPS". */
  listsOf(stock: Stock): string {
    const symbol = this.symbolOf(stock);
    return this.shownLists.filter(list => list.symbols.includes(symbol)).map(list => list.title).join(', ');
  }

  /**
   * The tables of the lists: every table of the page but the one at the top, which holds stocks of all the lists.
   * A stock that is looked for opens in its own list, and the lists are ordered together; the table at the top
   * takes part in neither.
   */
  private get listTables(): SmartTableComponent[] {
    return this.tables?.filter(table => table.dataSource !== this.dipSource) ?? [];
  }

  /** True when the stock's DIP run starts today and the log already knew the stock from an earlier day. */
  private becameDipBuyToday(symbol: string): boolean {
    if (dipBuySince(this.log, symbol, this.today)?.day !== this.today) {
      return false;
    }
    return Object.keys(this.log.days).some(day => day < this.today && !!this.log.days[day].s[symbol]);
  }

  /** "How the AI's views turned out", over the lists: nothing until the views and the daily log were read, and with no view kept. */
  get aiRecord(): RecordBox | undefined {
    const of = this.claudeViews.state$.value, read = this.claudeViews.read$.value, {logRead, log, today, recorded} = this;
    if (recorded?.of !== of || recorded.read !== read || recorded.logRead !== logRead || recorded.log !== log || recorded.today !== today) {
      const known = {read, logRead, kept: Object.keys(of.history).length > 0, logged: Object.keys(log.days).length > 0};
      this.recorded = {of, read, logRead, log, today, box: recordBox(known, viewRecord(of.history, log, today))};
    }
    return this.recorded?.box;
  }

  /** Reads again what "How the AI's views turned out" could not be made from: the views, the daily log, or both. */
  readRecordAgain(): void {
    this.claudeViews.retry();
    if (this.logRead === 'failed') {
      this.logRead = 'retrying';
      this.readStoredLog();
    }
  }

  /** What the heading of "AI · not tested" says: what the column is, then where its past results are, when they are on the page. */
  claudeViewHelp(): string {
    return this.aiRecord ? `${VIEW_HELP}\n\n${RECORD_POINTER}` : VIEW_HELP;
  }

  /**
   * Where a stock goes when the rows are put in order by the AI's column: by its word, and among the stocks with
   * the same word its place in the AI's order of its group, 1st, 2nd, 3rd, before those with none. With "Group"
   * first and this column added, a group's rows then follow that order where its words agree with it (the owner,
   * 2026-11-28: "I need to chose the best ones in order"). A place never takes a stock past another word.
   */
  private viewSortValue(symbol: string): number {
    const state = this.claudeViews.state$.value;
    const word = VIEW_ORDER.get(state.views[symbol]?.view ?? '') ?? VIEW_WORDS.length;
    const place = pickIn(symbol, state, this.today, this.claudeViews.tied())?.place ?? 0;
    return place ? word - (4 - place) / 10 : word;
  }

  private getTableDefinition(): TableDef[] {
    const page = this;
    return [
      {
        columnName: 'symbol',
        // "Stock", as in the page's other three tables of stocks.
        columnDisplayName: 'Stock',
        template: this.symbolCellTemplate,
        templateData: (it: Stock) => it,
        sortValue: (it: Stock) => it.quote?.symbol,
        sortStart: 'asc',
        sticky: true
      },
      {
        // Which stocks move together: a letter a group, the same letter in every table of the page.
        columnName: 'group',
        columnDisplayName: 'Group',
        columnTooltip: GROUP_HELP,
        template: this.groupCellTemplate,
        templateData: (it: Stock) => this.groupCell(it),
        // A to Z by the group's letter, the stocks in no group last: a click puts the rows of a group together.
        sortValue: (it: Stock) => this.groupOf.get(it.quote?.symbol ?? '')?.letter ?? '~',
        sortStart: 'asc',
      },
      {
        columnName: 'signal',
        // "Mark", the word every sentence on the page uses for DIP, WATCH and PASS (this heading said "Signal").
        // The figure beside the mark (how far the price is below its highest of the past year) had no name in sight,
        // and "Past year" stood in the same row: the heading names both, in the word of "Dip candidates" and "Could add".
        columnDisplayName: 'Mark · dropped',
        // Short: it was 184 words, covered five rows and was cut off at the foot in a window of 1100px; and it
        // quoted the pooled tests' average beside a strip that quotes the newest test. What was tested is in the
        // strip of "Dip candidates" and behind its "How to read this". 50 words at most, as every hover (a recount,
        // 2026-11-28, found 64).
        columnTooltip: 'DIP: ' + DIP_PERCENT + '% or more below its high of the past year, and the business is growing. ' +
          'WATCH: growing, no such drop yet. PASS: not growing enough. NO MARK: a fund, or too little history to judge.' +
          '\n\nThe % beside the mark is that drop. Test results: in "Dip candidates".',
        template: this.signalCellTemplate,
        templateData: (it: Stock) => ({signal: signalFor(it), noVerdict: this.noVerdictFor(it), losing: this.losingLine(it)}),
        sortValue: (it: Stock) => signalSortValue(signalFor(it), it.quote?.symbol ?? ''),
        sticky: true,
        stickyWideOnly: true
      },
      {
        // Claude's own view of the stock, asked for by the owner of the page. Not a tested mark, and said so in its
        // name. It stands beside the mark at the owner's word ("as a column next to Mark · dropped"); its word is set
        // small and quiet in its cell, so that it does not read as a second mark. Its heading also says where
        // its past results are.
        columnName: 'claudeView',
        columnDisplayName: VIEW_HEADING,
        get columnTooltip(): string {
          return page.claudeViewHelp();
        },
        template: this.claudeViewCellTemplate,
        // The symbol and nothing else: the AI is never told what the reader holds (the owner: "AI should not know
        // what I own"), and its cell says nothing about holdings.
        templateData: (it: Stock) => ({symbol: it.quote?.symbol ?? ''}),
        // Like every column, it can order the rows: BUY SOME first, then WAIT, AVOID, and the stocks with no view;
        // among the stocks with the same word, the AI's places in their group first (see `viewSortValue`).
        sortValue: (it: Stock) => this.viewSortValue(it.quote?.symbol ?? ''),
        sortStart: 'asc',
      },
      {
        // The investor checks that passed their tests, on DIP rows only (tested-checks.ts). After Claude's view,
        // which the owner put right beside the mark; a tested fact of its own, and with no sortValue: the owner's story says nothing is ranked by them.
        columnName: 'testedChecks',
        columnDisplayName: TESTED_CHECKS_COLUMN,
        columnTooltip: TESTED_CHECKS_HELP,
        template: this.testedChecksCellTemplate,
        templateData: (it: Stock) => ({checks: testedChecksOf(it, signalFor(it))}),
      },
      {
        columnName: 'price',
        columnDisplayName: 'Price',
        columnTooltip: 'The price of one share in US dollars, as of the time the bar at the top of the page says.',
        template: this.priceCellTemplate,
        templateData: (it: Stock) => it.quote?.price,
        sortValue: (it: Stock) => it.quote?.price
      },
      {
        columnName: 'growth',
        // "Growing", the name of this fact in "Dip candidates" and "Could add" (this heading said "Growth").
        columnDisplayName: 'Growing',
        // Short: it covered four rows at about 85 words (a review, 2026-11-28), then 54; how each figure is worked out
        // is in a stock's details ("Growing (enough for the mark)").
        columnTooltip: 'Profit per share (EPS) and sales, each against a year before. A tick is a pass (profit +' +
          GROWTH_EPS_PERCENT + '% or more, sales +' + GROWTH_REVENUE_PERCENT + '% or more); one tick makes the company ' +
          '"growing", which the mark needs. "losing money": a net loss in its latest yearly report.',
        template: this.growthCellTemplate,
        templateData: (it: Stock) => this.growthOf(it),
        sortValue: (it: Stock) => growthStrength(it)
      },
      {
        columnName: 'earnings',
        columnDisplayName: 'Next results',
        // 50 words at most, as every hover (a recount, 2026-11-28, found 79).
        columnTooltip: 'When the company next reports its quarterly results. Orange, "in N days": within 2 weeks; prices often ' +
          'swing on a report and the growth figures change, so check the mark afterwards. Just reported, no next date ' +
          'yet: the day it reported and how profit compared with forecasts ("beat 9%").',
        template: this.earningsDateCellTemplate,
        templateData: (it: Stock) => ({date: nextEarningsDate(it), days: daysUntilEarnings(it), reported: lastEarnings(it)}),
        sortValue: (it: Stock) => daysUntilEarnings(it),
        sortStart: 'asc'
      },
      {
        columnName: '52wRange',
        columnDisplayName: 'Past-year range',
        columnTooltip: 'The lowest and the highest price of the past year. The dot marks today\'s price: left = near the ' +
          'lowest, right = near the highest. Sorts by how far the price is below the highest.',
        template: this.range52wCellTemplate,
        templateData: (it: Stock) => ({
          price: it.quote?.price,
          minPrice: it.quote?.price52wLow,
          maxPrice: it.quote?.price52wHigh,
        }),
        sortValue: (it: Stock) => percentChange(it.quote?.price52wHigh, it.quote?.price)
      },
      {
        columnName: 'volatility',
        // "Swings", the name of this fact in "Could add" and in a stock's details (this heading said "Volatility",
        // a word of the trade).
        columnDisplayName: 'Swings',
        columnTooltip: VOLATILITY_COLUMN_NOTE + ' Worked out from the past year\'s weekly price changes. ' +
          'It measures risk, not which stocks do better.',
        template: this.volatilityCellTemplate,
        // The word and the colour by the figure alone, on every row: they came with the DIP's tested group only,
        // and a stock that swung several times as much as any marked one stood as a plain grey number (a review,
        // 2026-11-28). How often such stocks fell further was tested on marked ones; the hover says so.
        templateData: (it: Stock) => ({volatility: volatilityFor(it), tier: swingTier(volatilityFor(it)), jump: jumpWithin(it)}),
        sortValue: (it: Stock) => volatilityFor(it)
      },
      {
        // How much of it the reader has already, by another name. Never sent to the AI.
        columnName: 'overlap',
        columnDisplayName: OVERLAP_COLUMN,
        columnTooltip: OVERLAP_HELP,
        template: this.factCellTemplate,
        templateData: (it: Stock) => this.overlapCell(it),
        sortValue: (it: Stock) => this.overlaps.get(it.quote?.symbol ?? '')?.count
      },
      {
        columnName: 'against',
        columnDisplayName: CASE_COLUMNS.against,
        columnTooltip: CASE_HELP.against,
        template: this.factCellTemplate,
        templateData: (it: Stock) => this.againstCellOf(it),
      },
      {
        columnName: 'badQuarter',
        columnDisplayName: BAD_QUARTER_COLUMN,
        columnTooltip: BAD_QUARTER_HELP,
        template: this.factCellTemplate,
        templateData: (it: Stock) => this.badQuarterCell(it),
        sortValue: (it: Stock) => jumpWithin(it) ? undefined : badQuarterOf(volatilityFor(it)),
        sortStart: 'asc'
      },
      {
        columnName: 'investorChecks',
        columnDisplayName: CHECKS_COLUMN,
        columnTooltip: CHECKS_HELP,
        template: this.factCellTemplate,
        templateData: (it: Stock) => this.checksCell(it),
        sortValue: (it: Stock) => { const wheel = wheelOf(it); return wheel && wheelTotal(wheel).passed; }
      },
      {
        columnName: 'projection',
        columnDisplayName: 'Analyst target',
        columnTooltip: 'Where analysts expect the price in 12 months. Large number: how far the middle one of their targets is ' +
          'above (or below) today\'s price. Small numbers: the lowest and the highest target. Dot = today\'s price, ' +
          'triangle = the middle target. Sorts by the large number. ' +
          'Context only: targets lag a fast fall, and there is no history yet to test them against (the log is building it).',
        template: this.projectionRangeCellTemplate,
        templateData: (it: Stock) => ({
          price: it.quote?.price,
          minPrice: it.equity?.analysis?.estimate?.lowPriceTarget,
          medianPrice: it.equity?.analysis?.estimate?.medianPriceTarget,
          maxPrice: it.equity?.analysis?.estimate?.highPriceTarget,
          numberOfTargets: it.equity?.analysis?.estimate?.numberOfPriceTargets,
        }),
        sortValue: (it: Stock) => percentChange(it.quote?.price, it.equity?.analysis?.estimate?.medianPriceTarget)
      },
      {
        columnName: 'dayChange',
        columnDisplayName: 'Day %',
        columnTooltip: 'Price change since the previous close.',
        // Context, like every change of price in the lists: its sign, no green or red (colour is for the mark and
        // what it rests on).
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.priceChangePercent, 1),
        sortValue: (it: Stock) => it.quote?.priceChangePercent
      },
      {
        columnName: 'dividend',
        columnDisplayName: 'Div. yield',
        columnTooltip: 'Forward annual dividend as a % of the current price. "—" if the stock pays no dividend.',
        template: this.neutralPercentCellTemplate,
        // The API reports 0 for non-payers; show "—" rather than a misleading "0.00%".
        templateData: (it: Stock) => it.quote?.yieldPercent || undefined,
        sortValue: (it: Stock) => it.quote?.yieldPercent || undefined
      },
      {
        columnName: 'dayRange',
        columnDisplayName: 'Day range',
        columnTooltip: "Today's low and high. The dot marks the current price.",
        template: this.dayRangeCellTemplate,
        templateData: (it: Stock) => ({
          price: it.quote?.price,
          minPrice: it.quote?.priceDayLow,
          maxPrice: it.quote?.priceDayHigh,
        }),
        // By where today's price stands between the day's low and high: the one column that could not be ordered.
        sortValue: (it: Stock) => {
          const low = it.quote?.priceDayLow, high = it.quote?.priceDayHigh, price = it.quote?.price;
          return typeof low === 'number' && typeof high === 'number' && typeof price === 'number' && high > low
            ? (price - low) / (high - low) : undefined;
        }
      },
      {
        columnName: 'trend',
        columnDisplayName: 'vs 200D',
        columnTooltip: 'Price vs its 200-day moving average; the arrow shows whether that average is rising or falling. ' +
          'Context only: in tests on stocks it had not seen before, it did not improve the results of stocks that dropped, ' +
          'so the mark does not use it.',
        template: this.trendCellTemplate,
        templateData: (it: Stock) => trendFor(it),
        sortValue: (it: Stock) => trendFor(it)?.vs200Percent
      },
      {
        columnName: 'holders',
        columnDisplayName: 'Holders in profit',
        columnTooltip: 'An estimate of the prices at which today\'s holders bought over the last year. ' +
          "Teal = bought below today's price (in profit), orange = bought above it. Context only: in the tests it did not " +
          'tell which of the stocks that dropped did well, so the mark does not use it.',
        template: this.costDistributionCellTemplate,
        templateData: (it: Stock) => costDistributionFor(it),
        sortValue: (it: Stock) => costDistributionFor(it)?.profitRatio
      },
      {
        columnName: 'analystRating',
        columnDisplayName: 'Analyst rating',
        columnTooltip: "The stock's analyst consensus, with the split of ratings from Sell (left) to Strong Buy (right). " +
          'A click orders the rows by the average rating, the most favourable first. Context only: there is no history of ' +
          'past ratings to test it on.',
        template: this.analystRecommendationCellTemplate,
        templateData: (it: Stock) => it?.equity?.analysis?.estimate,
        // Provider scale: 1 = Strong Buy … 5 = Sell
        sortValue: (it: Stock) => it?.equity?.analysis?.estimate?.recommendationRate
      },
      // Who holds the stock stands with the two other columns about its holders and its analysts (the owner asked
      // for it right after "Analyst rating"; it used to be the last column, a long scroll to the right).
      {
        columnName: 'ownership',
        columnDisplayName: 'Inst. ownership',
        columnTooltip: '% of shares held by institutions (funds, banks, pensions). Hover a cell for insider ownership.',
        template: this.ownershipCellTemplate,
        templateData: (it: Stock) => it.equity?.ownershipSummary,
        sortValue: (it: Stock) => it.equity?.ownershipSummary?.institutionalOwnershipPercent
      },
      {
        columnName: 'oneWeek',
        columnDisplayName: '1W',
        columnTooltip: 'Price return over the last week.',
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.return1Week, 7),
        sortValue: (it: Stock) => it.quote?.return1Week
      },
      {
        columnName: 'oneMonth',
        columnDisplayName: '1M',
        columnTooltip: 'Price return over the last month.',
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.return1Month, 31),
        sortValue: (it: Stock) => it.quote?.return1Month
      },
      {
        columnName: 'threeMonths',
        columnDisplayName: '3M',
        columnTooltip: 'Price return over the last 3 months.',
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.return3Month, 92),
        sortValue: (it: Stock) => it.quote?.return3Month
      },
      {
        columnName: 'sixMonths',
        columnDisplayName: '6M',
        columnTooltip: 'Price return over the last 6 months.',
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.return6Month, 183),
        sortValue: (it: Stock) => it.quote?.return6Month
      },
      {
        columnName: 'oneYear',
        columnDisplayName: 'Past year',
        columnTooltip: 'How much the price changed over the past year (dividends not included).',
        // Context in the key columns, where the mark and what it rests on are the only things in colour.
        template: this.historyPercentCellTemplate,
        templateData: (it: Stock) => historyCell(it, it.quote?.return1Year),
        sortValue: (it: Stock) => it.quote?.return1Year
      },
      {
        columnName: 'eps-ttm',
        columnDisplayName: 'EPS (TTM)',
        columnTooltip: 'Earnings per share over the trailing twelve months, in dollars. A minus sign means the company lost money. ' +
          'Useful for tracking growth or comparing peers; a bigger EPS alone does not make a stock cheaper.',
        template: this.priceCellTemplate,
        templateData: (it: Stock) => it.equity?.analysis?.keyMetrics?.eps,
        sortValue: (it: Stock) => it.equity?.analysis?.keyMetrics?.eps
      },
      {
        columnName: 'pe-ttm',
        columnDisplayName: 'P/E (TTM)',
        columnTooltip: 'Price ÷ trailing twelve-month EPS: what you pay for each $1 of past earnings. ' +
          'Lower can mean cheaper, but only compare within the same industry. "—" when earnings are negative; ' +
          `"n/m" (not meaningful) above ${MAX_MEANINGFUL_PE}, where earnings are too small for the ratio to say much.`,
        template: this.peCellTemplate,
        templateData: (it: Stock) => nonZero(it.quote?.peRatio),
        sortValue: (it: Stock) => nonZero(it.quote?.peRatio)
      },
      {
        columnName: 'pe-forward',
        columnDisplayName: 'Fwd P/E',
        columnTooltip: "Price ÷ analysts' average EPS estimate. Fwd P/E below P/E (TTM) means earnings are expected " +
          `to grow; above it means they are expected to shrink. "—" when expected earnings are negative; "n/m" above ${MAX_MEANINGFUL_PE}.`,
        template: this.peCellTemplate,
        // Computed here: the API's own forwardPriceToEPS does not match price ÷ its EPS estimate.
        templateData: (it: Stock) => forwardPE(it),
        sortValue: (it: Stock) => forwardPE(it)
      },
      {
        columnName: 'debtToEquity',
        columnDisplayName: 'Debt/equity',
        columnTooltip: 'Debt ÷ shareholder equity. Lower = safer balance sheet. Bold above 2 (banks and utilities often run higher). ' +
          'Hover a cell for the industry average.',
        template: this.debtEquityCellTemplate,
        templateData: (it: Stock) => ({
          value: debtToEquity(it),
          industryValue: industryDebtToEquity(it),
          industry: it.equity?.company?.industry,
        }),
        sortValue: (it: Stock) => debtToEquity(it)
      },
    ];
  }
}

function readView(): ViewMode {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'all' ? 'all' : 'decision';
  } catch {
    return 'decision';
  }
}

/**
 * Whether "Dip candidates" starts with its table put away: only when the reader put it away ("Hide the table", kept
 * in this browser). The box is a table across the top of the Watchlist (the owner: "a table on the top where it
 * becomes a table like the other ones"), so the table is what it starts with, in a window of any width. (While the
 * box was a pane of sentences it started folded wherever it stood above the lists.)
 *
 * @param kept what this browser remembers: 'folded', 'open', or nothing yet
 */
export function startsFolded(kept: string | null): boolean {
  return kept === 'folded';
}

function readFolded(): boolean {
  try {
    return startsFolded(localStorage.getItem(PANE_STORAGE_KEY));
  } catch {
    return false;
  }
}

/**
 * A change of price over the last `days` days (the whole year without), with the price jump it includes, if any, and
 * what that jump is in a sentence. Pre-registered #12 (FLAG ONLY): such a change keeps its figure and sign, in the
 * quiet ink and not in green or red, and says at the pointer what it rests on.
 */
function historyCell(stock: Stock, percent: number | undefined, days?: number): { percent?: number, jump?: PriceJump, tip: string } {
  const jump = jumpWithin(stock, days);
  return {percent, jump, tip: jump ? jumpNote(jump) : ''};
}

/** The local calendar day as YYYY-MM-DD: the snapshot log's key. */
function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Where the S&P 500 stands, as the figure beside its name in "Dip candidates": "6.8% below its high", "at its high". */
function indexLineOf(market: MarketSnapshot): string {
  const price = market.spy, high = market.spyHigh52;
  if (!isNum(price) || !isNum(high) || high <= 0) {
    return '';
  }
  const below = Math.max(0, (high - price) / high * 100);
  return below < 0.5 ? 'at its high' : `${below.toFixed(1)}% below its high`;
}

/** What a portfolio bought this week from "This week's buy", as the box takes it; nothing when it bought nothing. */
function boughtThisWeekOf(portfolio: Portfolio, today: string): { boughtThisWeek?: { symbol: string, dollars: number }[] } {
  const buys = weekBuysOn(portfolio.weekBuys, today);
  return buys.length ? {boughtThisWeek: buys.map(b => ({symbol: b.symbol, dollars: b.dollars}))} : {};
}

/** The live record as "Dip candidates" shows it: a name, its figures, and the sentence at the pointer. */
export type TrackFigure = { label: string, value: string, tip: string };

/**
 * The record as a figure with its name: "Flagged since Nov 26, 2026 · 18 DIPs · first check Dec 24". It was a
 * sentence of 22 words around those figures (a review of the page's words, 2026-11-28); the sentence (`trackText`) is
 * at the pointer. From the first check on, how many are up and the market's move.
 */
export function trackFigure(log: SnapshotLog, today: string): TrackFigure | undefined {
  const record = trackRecord(log, today);
  if (!record.opened || !record.since) {
    return undefined;
  }
  const flagged = `${record.opened} DIP${record.opened === 1 ? '' : 's'}`;
  const since = new Date(`${record.since}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  const tip = trackText(log, today);
  if (record.typicalReturn === undefined) {
    return {label: `Followed since ${since}`, value: flagged, tip};
  }
  const firstCheck = dayAfter(record.since, CHECK_AFTER_DAYS);
  if (today < firstCheck) {
    return {label: `Flagged since ${since}`, value: `${flagged} · first check ${shortDay(firstCheck)}`, tip};
  }
  const market = record.typicalSpyReturn === undefined ? '' : ` · market ${signedPercent(record.typicalSpyReturn)}`;
  return {label: `Flagged since ${since}`, value: `${flagged} · ${record.up} of ${record.counted} up${market}`, tip};
}

export function trackText(log: SnapshotLog, today: string): string {
  const record = trackRecord(log, today);
  if (!record.opened || !record.since) {
    return '';
  }
  const flagged = `${record.opened} DIP${record.opened === 1 ? '' : 's'}`;
  const since = new Date(`${record.since}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  if (record.typicalReturn === undefined) {
    return `Log started ${since}: following ${flagged} from here.`;
  }
  // Under four weeks its figures are days of noise beside tests of 6 months, quoted as a result: the AI's own record
  // waits as long before it says anything (a review, 2026-11-28, found two days quoted beside the tested strip).
  const firstCheck = dayAfter(record.since, CHECK_AFTER_DAYS);
  if (today < firstCheck) {
    const one = record.opened === 1;
    return `Since ${since} this page has flagged ${flagged}. Too early to tell how ${one ? 'it' : 'they'} did: ` +
      `${one ? 'it' : 'the first'} can be checked from ${shortDay(firstCheck)}.`;
  }
  // How many are up: the owner (2026-11-29) found "the typical one" made no sense, and an average of twenty, or its
  // worst and best, is ruled by one stock whose first recorded price was wrong. The market's is its middle move.
  const index = record.typicalSpyReturn === undefined ? ''
    : `; the market moved ${signedPercent(record.typicalSpyReturn)} over the same days`;
  return `Since ${since} this page has flagged ${flagged}: ${record.up} of ${record.counted} ${record.counted === 1 ? 'is' : 'are'} up so ` +
    `far${index}. Recorded day by day, not worked out from past prices.`;
}

/** How far the stronger growth number is past its threshold (1 = exactly at it), for sorting. */
function growthStrength(stock: Stock): number | undefined {
  const growth = growthOutlook(stock);
  if (!growth) {
    return undefined;
  }
  return Math.max((growth.epsOutlook ?? -Infinity) / GROWTH_EPS_PERCENT, (growth.revenueGrowth ?? -Infinity) / GROWTH_REVENUE_PERCENT);
}

function signedPercent(value: number): string {
  const fixed = value.toFixed(1);
  // A change that rounds to nothing is "0.0%", never "-0.0%".
  return Number(fixed) === 0 ? '0.0%' : `${Number(fixed) > 0 ? '+' : ''}${fixed}%`;
}

/** % change going from `from` to `to`; undefined when either value is missing. */
function percentChange(from?: number, to?: number): number | undefined {
  if (!from || to === null || to === undefined || !Number.isFinite(from) || !Number.isFinite(to)) {
    return undefined;
  }
  return ((to - from) / from) * 100;
}

/** The API reports a P/E of exactly 0 when there is none (e.g. ETFs); treat it as missing. */
function nonZero(value?: number): number | undefined {
  return value ? value : undefined;
}

function isNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The company's name as the data source gives it, or nothing: shown under a stock's symbol wherever stocks are listed. */
function companyName(stock?: Stock): string {
  return stock?.quote?.displayName || stock?.quote?.shortName || '';
}

/** One of your lists as the page shows it: its definition plus a place for its quotes. */
function toWatchlist(def: WatchlistDef): Watchlist {
  return {id: def.id, title: def.title, symbols: def.symbols, showSymbolName: true, dataSource: new MatTableDataSource<Stock>([])};
}

export type Watchlist = {
  /** The id of the list in the saved lists; the extra list of holdings has one of its own. */
  id: string
  title: string
  symbols: string[]
  showSymbolName?: boolean
  dataSource: MatTableDataSource<Stock>
  /** Undefined until the first load starts; treated as loading. */
  state?: ListState
  /** When its last load that brought stocks arrived: the moment its rows are from. */
  readAt?: Date
}
