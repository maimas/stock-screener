import {AfterViewChecked, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges} from "@angular/core";
import {map, Observable, Subscription} from "rxjs";
import {Stock} from "../../api/microsoft-money.service";
import {NgForOf, NgIf, NgTemplateOutlet} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatIconModule} from "@angular/material/icon";
import {MatTooltipModule} from "@angular/material/tooltip";
import {CashSplit, cashSplit} from "../cash-split";
import {money, signedWholeMoney} from "../format";
import {ADD_TEXT} from "../plan";
import {Trade} from "../position-panel/position-panel.component";
import {Position} from "../positions";
import {ADD_TIP, PurchaseDraft, PurchaseFormComponent} from "../purchase-form/purchase-form.component";
import {PurchaseLine, PurchasesFormComponent} from "../purchases-form/purchases-form.component";
import {
  Addition, afterSelling, badCaseTip, badHalfYearLine, COLUMN_HELP, COLUMNS, COULD_ADD, couldAddHeadline, couldAddLead, COUNT_SOLD, Fact, FIT_NOTE, fitBrief, movesWith,
  goodCaseTip, NO_SIZE_NOTE, nothingToAdd, ORDER_NOTE, ownedFit, OWNED_ROWS, readingTitleOf, Recommendation, RowReading, sellFact, sellNote, shareText,
  SIZE_RULES, sizeTip, SizingInput, splitCell, splitFacts, splitLines, tickHint, tiedFact, toSell, ToSell, typicalCaseTip, CENT
} from "../recommendations";
import {TestedCases} from "../sizing";
import {SaysComponent} from "../says/says.component";
import {byGroup, GROUP_HELP, groupBySymbol, groupTip, NO_GROUPS, tickedTogether, TIED_NOTE, TiedGroup, TiedGroups} from "../tied-groups";
import {ariaSortOf, directionIn, inOrders, numberIn, ordersAfterClick, RowOrder} from "../row-order";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {AboutComponent} from "../more/about.component";
import {FACT_COLUMNS, FACT_HELP, FACTS_NOTE, StockFacts} from "../stock-facts";
import {CASES_LIMIT, SEVERAL_FACTS} from "../evidence";
import {againstCell, CASE_COLUMNS, CASE_HELP, COMPARE_NOTE, Comparison, sideBySide, StockCase} from "../case-against";
import {CompareTickedComponent} from "../compare-ticked/compare-ticked.component";
import {TestedChecksCellComponent} from "../cells/tested-checks/tested-checks-cell.component";
import {TESTED_CHECKS_COLUMN, TESTED_CHECKS_HELP, TestedChecks, testedChecksOf} from "../tested-checks";
import {signalFor} from "../signal";
import {AiStep, PortfolioAiService} from "../portfolio-ai.service";
import {
  AI_COLUMN, AI_COLUMN_HELP, AiCell, aiCellOf, aiFailureText, aiWaiting, AiWord, ASK_MIX, ASK_MIX_TIP, ASKING_MIX, candidateAsked, CandidateAsked,
  LEAST_TICKED, mixFor, MixReading, MixRequest, MOST_CANDIDATES, MOST_TICKED, newestReading, NO_AI_STATE, NOT_TESTED,
  oldReadingNote, portfolioAsked, PortfolioAiState, PortfolioAsked, Reading, STANDS_TITLE, StandsRequest,
} from "../portfolio-ai";
import {FactsContext} from "../claude-view";
import {mixFacts} from "../mix-facts";
import {oneBetOf, Weighted} from "../concentration";

/** One row, as it is shown: every cell worked out once, when what the box is given changes. */
type Row = {
  symbol: string
  isNew: boolean
  /** Already in the portfolio: the row says what could be added to it. */
  owned: boolean
  /** What the tests found for stocks of its kind: the split of the cash is worked out from it. */
  cases: TestedCases
  /** "20.1%" and "$2,013", or "add 4.0%" and "$400" for a stock that is owned; nothing while the portfolio is worth nothing. */
  share: string
  dollars: string
  /** Those dollars as a number: the lines under the table compare what the split gives a stock with them. */
  alone?: number
  capped: boolean
  sizeTip: string
  bad: string
  badTip: string
  /** What the size would have made in the typical half-year: between the two cases. */
  typical: string
  typicalTip: string
  good: string
  goodTip: string
  /**
   * What the portfolio holds that is like it, as two short cells: its sector with how many are owned in it, and
   * the held stocks its price moved closely with ("AAA +1", "none"). The figures show where the pointer rests.
   */
  sector: string
  moves: string
  movesTip: string
  /** How many held stocks it moved closely with: what "Moves with yours" sorts by. */
  movesCount: number
  /** For a stock that is owned: what is held of it, said across those two cells. */
  ownedNote: string
  /** What the page knows of the stock itself (how far it dropped, how it grows, two pieces of context). */
  facts?: StockFacts
  /** The case against the stock: how much its price swings, and what speaks against it among the context. */
  stockCase?: StockCase
  /** That context as the cell prints it: two tags at most and how many more there are, or a dash. */
  against: string
  /** How many such things there are, for a box too narrow for the tags; a dash for none. */
  againstCount: string
  /** The investor checks that passed their tests (tested-checks.ts); nothing while the stock's numbers are not at hand. */
  checks?: TestedChecks
};

/**
 * A ticked row's cell under "With your cash": what the money would buy of the stock, two words beside it only for
 * a stock that gets nothing, and what the amount is measured against where the pointer rests.
 */
type CashCell = { amount: string, note: string, tip: string };

/** Why the cases of a stock beyond the tests fit it less well, when the stock's own sentence is not at hand. */
const BEYOND_SAID = 'Beyond what the tests saw: the averages say less about this stock.';

/** Before the AI's words at the pointer on its cell: whose they are. Review P read them as the tested columns' help. */
const AI_TIP_HEAD = 'AI · not tested. ';

/** Beside the title in place of "not ranked", while the rows follow the AI's word. */
export const IN_AI_ORDER = ' · in the AI\'s order, not tested';

/**
 * The three cases a row shows, each with what it says at the pointer: for the row's size, or (`forCash`) in a ticked
 * row that gets an amount, for that amount.
 */
type ShownCases = { bad: string, badTip: string, typical: string, typicalTip: string, good: string, goodTip: string, forCash: boolean };

/**
 * "Could add", on the portfolio's view: the stocks the Watchlist marks DIP BUY that the portfolio being shown does
 * not hold, a row each, with the size it would take in this portfolio (a share of it first, dollars second), what
 * a bad and a good half-year could mean at that size, and what the portfolio already holds that is like it. The
 * stocks it does hold that are marked and under their share come after them, as rows of the same table: what
 * could be added to each.
 *
 * It lists every such stock in the order it is given (A to Z): the tests found no way to tell which will do
 * best, so nothing here ranks, hides or picks. Nothing opens or expands; a click on a row leads to the stock.
 *
 * A row also says four things about the stock itself, which the owner of the page asked to see here instead of
 * looking each stock up on the Watchlist: how far it dropped and how it grows (what its mark rests on), and, set
 * quieter and after the plan's numbers, analysts' price target and how many of its owners are in profit (context
 * no test could use; the note under the table says so). The columns cannot be sorted: an order by any of them
 * would be a ranking, and none passed a test.
 *
 * Which stocks to buy is the user's choice, and the box helps with how much: each row has a tick box, none ticked
 * to begin with, and the portfolio's cash is split between the ticked ones (cash-split.ts). A ticked row shows what
 * the cash gives it, and lines under the table say what the purchase would do. The ticks are for looking, not kept:
 * they are gone when another portfolio is shown or the page is loaded again, and nothing else on the page depends
 * on them.
 *
 * The other side of a rebalance is selling, and the plan has one reason for it: a stock that could lose more than
 * the user's limit (SELL SOME). The box says which stocks that names and what selling them down to the limit
 * would free, with one more box to tick: that money is then split together with the cash, as if those sales were
 * made. When the plan asks to sell nothing the box says so, quietly, among the sentences about the table. No other
 * reason to sell is offered here: selling early tested worse than keeping, and the app does not pick.
 *
 * Under the table the first row is worked out in words, a line under the name of each of its three columns, so
 * that what the numbers are can be read without a pointer; then what holds for every row.
 *
 * A purchase that was made is recorded here too, which the owner of the page asked for: "Add" at the end of a row
 * opens a form under that row, filled in with the row's amount at today's price (purchase-form). One form at a
 * time; it records what the reader did and picks nothing. With two or more rows ticked, the foot of the table
 * offers to record them all in one form (purchases-form): the ticked stocks are the ones the reader said they
 * were thinking of buying, so they are the ones bought together.
 */
/** The columns of the table that its rows can be ordered by. */
export type AddColumn = 'symbol' | 'group' | 'ai' | 'dropped' | 'growing' | 'swings' | 'size' | 'bad' | 'typical' | 'good' | 'cash' | 'target' | 'holders'
  | 'against' | 'sector' | 'moves';
/** The columns that read from the top on the first click (A first, group A first). */
// "Moves with yours" is a count now (the held stocks a stock moved closely with): the most first, as the figures.
const FROM_THE_TOP = new Set<AddColumn>(['symbol', 'group', 'ai', 'sector']);
/** The AI's words in the order a click on its heading gives: Add first, then Wait, then Skip. */
const AI_ORDER: Record<AiWord, number> = {ADD: 0, WAIT: 1, SKIP: 2};

/** The answer to a tick, by kind: what was tested, and facts about the mix. */
type FactGroup = { title: string, facts: (Fact & { parts: string[] })[] };
const TESTED_KIND = 'Tested';
const MIX_KIND = 'Facts about the mix';
/** The figures of the answer that are facts about the mix, not tested: how many stocks, how they moved, where the money is. */
// The cash and what of it stays are the user's own figures, split by a rule no test compared with others: with the
// facts, not under "Tested" (a review found "Cash to split" there while the help says the split was not tested).
const MIX_LABELS = new Set(['Cash to split', 'Cash and sale money to split', 'Sale money to split', 'Stays cash', 'Would be left as cash',
  'Stocks you own', 'Moved like', 'Most money in', 'Moved together']);

// The button at the top reads "Reload prices", or "Try again" once a reload failed: named by what it does.
const RELOAD_ONE = 'Reload it with the button at the top of the page.';
const RELOAD_MANY = 'Reload them with the button at the top of the page.';

@Component({
  selector: "app-could-add",
  standalone: true,
  imports: [NgIf, NgForOf, NgTemplateOutlet, MatCardModule, MatTooltipModule, SaysComponent, PurchaseFormComponent, TestedChecksCellComponent,
    PurchasesFormComponent, AboutComponent, MatIconModule, CompareTickedComponent, OrderPlaceComponent],
  templateUrl: "./could-add.component.html",
  styleUrls: ["./could-add.component.scss"]
})
export class CouldAddComponent implements OnChanges, OnInit, OnDestroy, AfterViewChecked {
  /** The stocks marked DIP BUY that the portfolio does not hold, sized for it. */
  @Input() recommendations: Recommendation[] = [];
  /** The name of the portfolio being shown. */
  @Input() portfolio = '';
  /**
   * Which portfolio that is. The ticks belong to it: they are forgotten when another one is shown, and kept when
   * this one is only given a new name. (Two portfolios may have the same name.)
   */
  @Input() portfolioId = '';
  /** How many of its holdings have no price today: they are not among the sizes' holdings, but they are held. */
  @Input() unpriced = 0;
  /** How many stocks on the page are marked DIP BUY, held or not: an empty box says from it why it is empty. */
  @Input() marked = 0;
  /** The stocks that got their mark today. */
  @Input() fresh: ReadonlySet<string> = new Set<string>();
  /** The first row worked out in words, shown under the table; none while there is no size to work out. */
  @Input() reading?: RowReading;
  /** The stocks the portfolio holds that are marked DIP BUY and are under their share: what could be added to each. */
  @Input() additions: Addition[] = [];
  /** What the sizes were worked out from: the cash is split between the ticked stocks from the same figures. */
  @Input() sizing?: SizingInput;
  /** The portfolio's cash, which is what a split has to work with. */
  @Input() cash?: number;
  /**
   * The dollars the user keeps outside stocks: a share of the portfolio they set themself ("Keep outside stocks").
   * Only the money above it is split. None unless they set a share (the page's template hands in null then).
   */
  @Input() keep?: number | null;
  /**
   * The companies' names by symbol: a symbol alone says nothing to who does not know it. A name shows when the
   * pointer rests on its symbol or the keyboard reaches it, as in the page's other tables; the rows stay one line tall.
   */
  @Input() names: Record<string, string> = {};
  /** What the page knows of each stock itself, by symbol: the row's four cells about the stock. */
  @Input() facts: Record<string, StockFacts> = {};
  /** The page's stocks by symbol: what the Portfolio view's own AI is told about each row and each holding. */
  @Input() stocks: ReadonlyMap<string, Stock> = new Map();
  /**
   * The case against each stock, by symbol (case-against.ts): how much its price swings, which the tests could use,
   * and what speaks against it among the facts they could not. The owner asked for a stock's risk to stand in this
   * table and for a way to hold the ticked stocks against each other. Two columns and the block under the table
   * come from it; the box ranks nothing by them and names no pick.
   */
  @Input() cases: Record<string, StockCase> = {};
  /** Today's price of each stock, by symbol: a row can record a purchase once its price is known. */
  @Input() prices: Record<string, number> = {};
  /** What the portfolio being shown holds, by symbol: a purchase of a stock that is held is added to it. */
  @Input() positions: Record<string, Position> = {};
  /** Today, as YYYY-MM-DD: the day a purchase starts from. */
  @Input() today = '';
  /** Prices are still arriving. Until every list has loaded nothing is shown: half the prices give wrong sizes. */
  @Input() loading = false;
  /**
   * Which of the stocks marked DIP BUY moved together over the past year, as groups under a letter (the same
   * letters as in "Dip candidates"). The owner asked for them here, where the stocks to buy are ticked.
   */
  @Input() set tied(tied: TiedGroups) {
    this.groups = tied;
    this.groupOf = groupBySymbol(tied);
  }

  groups: TiedGroups = NO_GROUPS;
  private groupOf = new Map<string, TiedGroup>();
  readonly groupHelp = GROUP_HELP;

  /** The column of the groups is there when a stock of the table is in one. */
  get hasGroups(): boolean {
    return this.rows.some(row => this.groupOf.has(row.symbol));
  }

  group(symbol: string): TiedGroup | undefined {
    return this.groupOf.get(symbol);
  }

  groupTipOf(symbol: string): string {
    return groupTip(symbol, this.groups);
  }

  /**
   * The column the rows follow, once the reader clicked a heading; until then they stand as given, A to Z. The
   * page orders nothing by itself and ranks no stock: an order is the reader's own view (the note under the table
   * says so).
   */
  get order(): RowOrder<AddColumn> | undefined {
    return this.orders[0];
  }

  /**
   * The columns the rows follow, the first deciding first. One after a plain click on a heading; a click with the
   * Shift key held adds a column as the next key (the owner: "I need tables to support sorting by multiple
   * coluns"). Empty until a heading is clicked.
   */
  orders: RowOrder<AddColumn>[] = [];
  private orderedRows?: { from: Row[], tied: TiedGroups, orders: RowOrder<AddColumn>[], cells: unknown, rows: Row[] }[];
  /** Under the table: what the "Group" letters are, and that an order by a column is the reader's own view. */
  readonly groupNote = TIED_NOTE;
  readonly orderNote = ORDER_NOTE;

  /**
   * The title of the worked example. It says "the first row" while its stock stands first; once the reader's own
   * order puts another stock there, it names the row and no place.
   */
  get exampleTitle(): string {
    const example = this.reading;
    if (!example) {
      return '';
    }
    const first = this.ordered(this.newRows)[0]?.symbol;
    return !this.order || !example.symbol || first === example.symbol ? example.title : readingTitleOf(example.symbol);
  }

  /**
   * A click on a heading: the rows follow that column, and a second click turns them round. With the Shift key
   * held the column is added to the order instead: rows level in the columns before it follow this one.
   */
  sortBy(column: AddColumn, event?: { shiftKey?: boolean }): void {
    this.orders = ordersAfterClick(this.orders, column, FROM_THE_TOP.has(column), !!event?.shiftKey);
    // The ticked stocks stand side by side in the order of the rows.
    this.compare();
  }

  /** For a screen reader: the way of the first column the rows follow, on its heading alone. */
  sortedAs(column: AddColumn): 'ascending' | 'descending' | null {
    return ariaSortOf(this.orders, column);
  }

  /** For the heading's arrow: which way the column goes in the order, the first key or a later one; null for no key. */
  wayOf(column: AddColumn): 'asc' | 'desc' | null {
    return directionIn(this.orders, column) ?? null;
  }

  /** A part of the table in the order it is shown: as given (A to Z), or by the column that was clicked. */
  ordered(rows: Row[]): Row[] {
    const orders = this.orders;
    if (orders.length === 0) {
      return rows;
    }
    const kept = (this.orderedRows ?? []).find(it => it.from === rows && it.tied === this.groups && it.orders === orders && it.cells === this.cells);
    if (kept) {
      return kept.rows;
    }
    // "Group" alone keeps its own order (the stocks in no group go to the top when it is turned round). As one key
    // among several, a stock in no group has nothing in that column and comes last in it, as in every other column.
    const groups = orders.length > 1 && orders.some(it => it.column === 'group') ? groupBySymbol(this.groups) : undefined;
    const made = {
      from: rows, tied: this.groups, orders, cells: this.cells as unknown,
      rows: orders.length === 1 && orders[0].column === 'group' ? byGroup(rows, row => row.symbol, this.groups, orders[0].direction)
        : inOrders(rows, orders.map(order => ({
          keyOf: order.column === 'group' ? (row: Row) => groups?.get(row.symbol)?.index : (row: Row) => this.keyOf(row, order.column),
          direction: order.direction,
        })), row => row.symbol),
    };
    this.orderedRows = [...(this.orderedRows ?? []).filter(it => it.from !== rows).slice(-1), made];
    return made.rows;
  }

  /**
   * What a row is ordered by in a column, as its cell shows it. A drop and a bad case are ordered by how big they
   * are (the furthest drop, the biggest loss first), not by their minus sign.
   */
  private keyOf(row: Row, column: AddColumn): number | string | undefined {
    const size = (value: number | undefined) => value === undefined ? undefined : Math.abs(value);
    switch (column) {
      case 'symbol':
        return row.symbol;
      // The AI's word: Add first, then Wait, then Skip; a row it did not answer has nothing in this column.
      case 'ai': {
        const said = this.aiReading?.rows[row.symbol];
        return said ? AI_ORDER[said.word] : undefined;
      }
      case 'dropped':
        return size(numberIn(row.facts?.dropped));
      case 'growing':
        return numberIn(row.facts?.growing);
      // How much the price swings, and how many things speak against the stock: the most first.
      case 'swings':
        return row.stockCase?.volatility;
      case 'against':
        return row.stockCase?.against.length;
      case 'size':
        return numberIn(row.share);
      // By what the cells show: in a ticked row the cases of the amount the money would buy.
      case 'bad':
        return size(numberIn(this.casesOf(row).bad));
      case 'typical':
        return numberIn(this.casesOf(row).typical);
      case 'good':
        return numberIn(this.casesOf(row).good);
      case 'cash':
        return numberIn(this.cashOf(row.symbol)?.amount);
      case 'target':
        return numberIn(row.facts?.target);
      case 'holders':
        return numberIn(row.facts?.holders);
      case 'sector':
        return row.sector || row.ownedNote || undefined;
      case 'moves':
        return row.moves ? row.movesCount : undefined;
      default:
        return undefined;
    }
  }

  /**
   * What the ticked stocks have to do with one another, in a sentence, once two or more are ticked: which of them
   * are in one group, or that none moved closely with another. A fact about the past year; it picks nothing.
   */
  get tiedSays(): string {
    return tickedTogether(this.rows.map(row => row.symbol).filter(symbol => this.isTicked(symbol)), this.groups);
  }

  /** What is said in place of "working" when no price arrived at all. Empty otherwise. */
  @Input() instead = '';

  /**
   * Above the table while a holding has no price: it adds nothing to the worth the sizes and the facts about the mix
   * are worked out from (a review saw a failed quote shrink every size, with "Most money in Industrials 100% today").
   */
  /**
   * The stocks marked DIP BUY when last checked that this portfolio does not hold and that could not be checked
   * today (portfolio-plan.ts): they are not in the table, and the note above it says so.
   */
  @Input() unchecked: string[] = [];

  get uncheckedSays(): string {
    const n = this.unchecked.length;
    if (n === 0) {
      return '';
    }
    // Six names at most: the list under "What's new" names each of them.
    const names = n < 2 ? this.unchecked.join('') : n > 6 ? `${this.unchecked.slice(0, 5).join(', ')} and ${n - 5} more`
      : `${this.unchecked.slice(0, -1).join(', ')} and ${this.unchecked[n - 1]}`;
    const why = n === 1 ? `Its figures did not load today, so it cannot be sized. ${RELOAD_ONE}`
      : `Their figures did not load today, so they cannot be sized. ${RELOAD_MANY}`;
    // Without a table (none of the stocks could be sized) there is no "this table" to be missing from.
    return this.rows.length === 0
      ? `Nothing can be shown here: ${names} ${n === 1 ? 'was' : 'were'} marked DIP BUY when last checked. ${why}`
      : `Not in this table: ${names}, marked DIP BUY when last checked. ${why}`;
  }

  get unpricedSays(): string {
    const n = this.unpriced;
    if (!(n > 0)) {
      return '';
    }
    return `${n === 1 ? 'One of your stocks has' : `${n} of your stocks have`} no price, so the sizes wait: each is a share of what ` +
      `the portfolio is worth. ${n === 1 ? RELOAD_ONE : RELOAD_MANY}`;
  }
  /** Open a stock's details. */
  @Output() open = new EventEmitter<string>();
  /** A purchase recorded in a row: the holding that results and what it does to the cash. */
  @Output() trade = new EventEmitter<Trade>();
  /** The purchases of the ticked stocks, recorded together: saved in one step and taken back in one step. */
  @Output() trades = new EventEmitter<Trade[]>();

  readonly title = COULD_ADD;
  readonly fitNote = FIT_NOTE;
  /** The headings of the columns of numbers: the example under the table names its lines after the first three. */
  readonly columns = COLUMNS;
  /** What "Size", the two cases and the amount of a ticked row are, for their headings. */
  readonly columnHelp = COLUMN_HELP;
  /** Over the rows of the stocks that are owned, when new stocks stand above them. */
  readonly ownedTitle = OWNED_ROWS;
  /** Beside the box that counts what selling would free. */
  readonly countSoldLabel = COUNT_SOLD;
  /** The four columns about the stock itself: their headings, what each is, and the note under the table. */
  readonly factColumns = FACT_COLUMNS;
  readonly factHelp = FACT_HELP;
  readonly factsNote = FACTS_NOTE;
  /** Under the table, in sight: when the three cases were tested, and that it can be worse. */
  readonly casesLimit = CASES_LIMIT;
  /** The two columns of the case against a stock: their headings, what each is, and the note among the explanations. */
  readonly caseColumns = CASE_COLUMNS;
  readonly caseHelp = CASE_HELP;
  readonly stockCasesNote = `"${CASE_COLUMNS.swings}" and "${CASE_COLUMNS.against}": ${CASE_HELP.swings} ${CASE_HELP.against}`;
  /** What green and red are in the block of ticked stocks: said once, among the explanations (case-against.ts). */
  readonly compareNote = COMPARE_NOTE;
  /** The page handed in the case of at least one row: the table then has those two columns. */
  hasStockCases = false;
  /** The column of the tested investor checks, shown once a row's stock is at hand to work them out from. */
  hasChecks = false;
  readonly checksColumn = TESTED_CHECKS_COLUMN;
  readonly checksHelp = TESTED_CHECKS_HELP;
  /** The ticked stocks side by side, in the order of the rows; none while nothing is ticked. Kept until the ticks, the order or the cases change. */
  comparison?: Comparison;
  /** Under the lines about what is ticked: that ticks are not kept. */
  readonly ticksNote = 'Ticks are not saved: a reload of the page clears them.';
  /** Where the pointer rests on "Add": that it records a purchase and buys nothing. */
  readonly addTip = ADD_TIP;

  /** Every row: the new stocks, then the ones that are owned and could be added to. The table shows the two apart. */
  rows: Row[] = [];
  newRows: Row[] = [];
  ownedRows: Row[] = [];
  /** Which stocks these are, that the page ranks none and that each size stands alone: the first of the explanations. */
  lead = '';
  /** Beside the title: the same in a count and a few words. */
  headline = '';

  /**
   * The headline as shown. While the rows follow the AI's word, they are in an order of the AI's, which no test stands
   * behind: a review sorted by its column and read "not ranked" over rows in the AI's order.
   */
  get headlineShown(): string {
    return this.orders.some(order => order.column === 'ai') ? this.headline.replace(/ · not ranked$/, IN_AI_ORDER) : this.headline;
  }
  /** The one sentence in sight: that ticking is the way to a split of the cash. Nothing while there are no sizes to split by. */
  hint = '';
  /** "Several rather than one" (pre-registered #8) in figures, under the instruction until something is ticked. */
  readonly several = SEVERAL_FACTS;
  /** Under the example: what holds for every row, or how to get sizes while there are none. */
  sizeNote = SIZE_RULES;
  /** The portfolio is worth something, so the rows have sizes: their columns and the tick boxes are shown. */
  hasSizes = false;
  /** The portfolio holds something to be like: the table then has the two columns that say so. */
  hasFit = false;
  /** The page knows the stocks themselves (their prices have loaded): the table then has the four columns about them. */
  hasFacts = false;
  /** The prices are known, so a purchase can be recorded: each row then ends in "Add". */
  canRecord = false;
  /** The stock whose purchase is being entered: its form stands under its row. One at a time. */
  buying?: string;
  /**
   * The ticked stocks a purchase can be recorded for, as the form for several is handed them. Two or more: the foot
   * of the table then offers that form. Worked out again whenever the ticks or the split change.
   */
  batchLines: PurchaseLine[] = [];
  /** The form for the ticked stocks is open, at the foot of the table. Not together with a row's own form. */
  batching = false;

  constructor(private readonly host: ElementRef<HTMLElement>, private readonly ai: PortfolioAiService,
              private readonly changes: ChangeDetectorRef) {
  }

  // ---- The Portfolio view's own AI (portfolio-ai.ts): told what this portfolio holds; not tested ----

  readonly aiColumn = AI_COLUMN;
  /** Its heading, "not tested" kept on one line: the table gives it about 55px, and it took four lines there. */
  readonly aiHeading = AI_COLUMN.replace('not tested', 'not\u00a0tested');
  readonly aiName = STANDS_TITLE;
  readonly aiColumnHelp = AI_COLUMN_HELP;
  readonly notTested = NOT_TESTED;
  readonly askMixTip = ASK_MIX_TIP;
  readonly askingMix = ASKING_MIX;
  private aiState: PortfolioAiState = NO_AI_STATE;
  private aiWatch?: Subscription;
  /** What the AI said of this portfolio last, and of exactly the stocks ticked now; none until it is asked. */
  aiReading?: Reading;
  mixNow?: MixReading;
  /** Why the last question about the ticked stocks got no answer, in words; empty when it did. */
  mixNote = '';
  private offered?: { portfolio: string, build: () => Observable<StandsRequest | undefined> };
  private aiCells = new Map<string, AiCell | undefined>();
  private answerWatch?: ResizeObserver;
  private watchedAnswer?: HTMLElement;

  /** The answer to the ticks comes and goes with the sizes: its height is watched wherever it stands now. */
  ngAfterViewChecked(): void {
    const answer = this.host.nativeElement.querySelector<HTMLElement>('.tick-answer') ?? undefined;
    if (answer === this.watchedAnswer) {
      return;
    }
    this.answerWatch?.disconnect();
    this.watchedAnswer = answer;
    if (answer && typeof ResizeObserver !== 'undefined') {
      this.answerWatch = new ResizeObserver(() => this.markAnswerStuck());
      this.answerWatch.observe(answer);
    }
    this.markAnswerStuck();
  }

  /**
   * How far the answer to the ticks reaches down the window where it sticks over the table: the column names stick
   * under it (`--answer-stuck`). Nothing where it does not stick, before a tick or in a narrow box. (Beside the table,
   * in a wide box, the stylesheet sets the names under the page's bar alone.)
   */
  private markAnswerStuck(): void {
    const answer = this.watchedAnswer;
    // Over the table it stays in sight only while it takes a fifth of the window or less: two reviews found it
    // covering a quarter to two fifths of a short window (1100 by 800, 1280 by 800, 1707 by 860), with the rows they
    // had ticked under it. Taller, it stays above the table. (The panel at the right is held to the window instead.)
    answer?.classList.toggle('too-tall', answer.offsetHeight > window.innerHeight / 5);
    const sticks = !!answer && answer.classList.contains('answering') && getComputedStyle(answer).position === 'sticky';
    this.host.nativeElement.style.setProperty('--answer-stuck', `${sticks ? answer!.offsetHeight : 0}px`);
  }

  ngOnInit(): void {
    this.ai.start();
    this.aiWatch = this.ai.state$.subscribe(state => {
      this.aiState = state;
      this.aiUpdate();
    });
  }

  /** A window made shorter or taller changes how much of it the answer would cover. */
  @HostListener('window:resize')
  onWindowResize(): void {
    this.markAnswerStuck();
  }

  ngOnDestroy(): void {
    this.answerWatch?.disconnect();
    this.aiWatch?.unsubscribe();
    if (this.offered) {
      this.ai.withdraw(this.offered.portfolio, this.offered.build);
    }
  }

  /** The column is there once the AI has said something of this portfolio: until then it would be a dash in every row. */
  get hasAi(): boolean {
    return !!this.aiReading;
  }

  /** The AI is reading the ticked stocks of this portfolio now. */
  get mixAsking(): boolean {
    return this.aiState.asking?.portfolio === this.portfolioId && this.aiState.asking.kind === 'mix';
  }

  /** The AI is busy with a question (one at a time; a run takes up to five minutes). */
  get aiBusy(): boolean {
    return !!this.aiState.asking;
  }

  /** While the AI answers another question: what the button of "Your mix" waits for (it is grey then). */
  get mixWaiting(): string {
    return aiWaiting(this.aiState.asking, this.portfolioId, 'mix');
  }

  get tickedSymbols(): string[] {
    return this.rows.map(row => row.symbol).filter(symbol => this.ticked.has(symbol));
  }

  /**
   * The ticked stocks by name in the panel, each with what it gets of the cash and, when that is a part, of what: its
   * size bought with the others ("ACME $1,333 of $2,632 · ZED at its size"), the amounts of the rows' "With your cash".
   * Two reviews found the size of each bought together nowhere, and the amount to buy only in the rows' column.
   * Without money to split, the names alone.
   */
  get tickedNames(): string[] {
    const symbols = this.tickedSymbols;
    const parts = new Map((this.split?.parts ?? []).map(part => [part.symbol, part] as const));
    const cells = symbols.map(symbol => this.cells.get(symbol));
    if (!cells.some(cell => cell && cell.amount !== '—')) {
      return symbols;
    }
    return symbols.map((symbol, i) => {
      const cell = cells[i], part = parts.get(symbol);
      if (!cell) {
        return symbol;
      }
      if (cell.amount === '—') {
        return `${symbol} ${cell.note}`;
      }
      const of = part && part.bound === 'cash' && money(part.gap) !== cell.amount ? ` of ${money(part.gap)}` : '';
      return `${symbol} ${cell.amount}${of}`;
    });
  }

  /** Two to ten ticked, and the page has handed in what it knows of the stocks (the question would be empty without). */
  get canAskMix(): boolean {
    const count = this.tickedSymbols.length;
    return count >= LEAST_TICKED && count <= MOST_TICKED && this.stocks.size > 0;
  }

  get askMixLabel(): string {
    return this.mixNow ? 'Ask again' : ASK_MIX(this.tickedSymbols.length);
  }

  /** A row's word from the AI, with a star on the ticked stock it would add first. */
  aiCell(symbol: string): AiCell | undefined {
    return this.aiCells.get(symbol);
  }

  /**
   * At the pointer on a row's AI cell: its few words, which the cell does not draw (cut short at 1707 and the loudest
   * text of a row at 2560, two reviews found), and its sentence; first, when the reading was asked of other holdings.
   */
  aiTip(symbol: string): string {
    const said = this.aiCells.get(symbol);
    return !said ? '' : `${AI_TIP_HEAD}${this.aiOld ? `${this.aiOldSaid} ` : ''}${said.said}. ${said.tip}`;
  }

  /**
   * "asked when it held other stocks", or "asked without AMZN": the reading the rows' words come from was asked of
   * other holdings than the portfolio has now; else nothing. A review removed a holding and every row still said
   * "AI: fits" with no mark (the plan box had the note, in grey, under the answer).
   */
  get aiOld(): string {
    const reading = this.aiReading;
    if (!reading) {
      return '';
    }
    if (this.oldMemo?.reading !== reading || this.oldMemo.positions !== this.positions) {
      this.oldMemo = {reading, positions: this.positions, note: oldReadingNote(reading, Object.keys(this.positions))};
    }
    return this.oldMemo.note;
  }

  /** The same as a sentence that says what to do: "Asked when it held other stocks: ask again in the plan box." */
  get aiOldSaid(): string {
    const note = this.aiOld;
    return note ? `${note[0].toUpperCase()}${note.slice(1)}: ask again in the plan box.` : '';
  }

  private oldMemo?: { reading: Reading, positions: Record<string, Position>, note: string };

  /**
   * Of what the AI's pick is the first: "First of the 3 ticked". It is said in "Your mix" alone, not by a star in a
   * row: three reviews read "★ AI: skip" as one answer saying two things, and the Watchlist's AI stars the first of
   * a group in a stock's details.
   */
  firstOf(said: MixReading): string {
    return `First of the ${said.symbols.length} ticked`;
  }

  private aiUpdate(): void {
    this.aiReading = newestReading(this.aiState, this.portfolioId);
    this.mixNow = mixFor(this.aiState, this.portfolioId, this.tickedSymbols);
    const failed = this.aiState.failed[this.portfolioId];
    if (failed?.kind === 'mix' && !this.mixAsking && !this.mixNow && !this.mixNote) {
      this.mixNote = aiFailureText(failed.reason);
    }
    this.aiCells = new Map(this.rows.map(row => [row.symbol, aiCellOf(this.aiReading, row.symbol)] as const));
  }

  /**
   * Offers the plan's box the question about this portfolio, for the portfolio shown now: once there are stocks to
   * ask about and the page has handed in what it knows of them (before that the question would be empty).
   */
  private offerQuestion(): void {
    const can = !!this.portfolioId && this.stocks.size > 0 && this.rows.length > 0;
    if (can && this.offered?.portfolio === this.portfolioId) {
      return;
    }
    if (this.offered) {
      this.ai.withdraw(this.offered.portfolio, this.offered.build);
      this.offered = undefined;
    }
    if (!can) {
      return;
    }
    const build = () => this.standsRequest();
    this.offered = {portfolio: this.portfolioId, build};
    this.ai.offer(this.portfolioId, build);
  }

  /** The stocks this portfolio holds that are in a stock's group: "Moves with yours" names them as the letter does. */
  private heldInGroup(symbol: string): string[] {
    const group = this.groupOf.get(symbol);
    return (group?.all ?? group?.symbols ?? []).filter(other => other !== symbol && !!this.positions[other]);
  }

  /** The holdings with what each is worth today, from the figures the sizes are worked out from. */
  private heldWeighted(): Weighted[] {
    return (this.sizing?.holdings ?? []).flatMap(it => {
      const stock = this.stocks.get(it.symbol);
      return stock && it.value > 0 ? [{stock, value: it.value}] : [];
    });
  }

  /** What the AI is told about this portfolio: shares of it, gains in %, the cash as a share, the limit. Never dollars. */
  private portfolioPart(now: Date, context: FactsContext): PortfolioAsked {
    return portfolioAsked({
      portfolio: this.portfolioId,
      held: (this.sizing?.holdings ?? []).map(it => {
        const position = this.positions[it.symbol];
        const paid = position ? position.shares * position.price : 0;
        return {symbol: it.symbol, value: it.value, gainPercent: paid > 0 ? (it.value / paid - 1) * 100 : undefined};
      }),
      worth: this.sizing?.portfolioValue, cash: this.cash, limitPercent: this.sizing?.limitPercent,
      bets: oneBetOf(this.heldWeighted()).bets, stocks: this.stocks, tied: this.groups, now, context,
    });
  }

  private candidates(symbols: string[], now: Date, context: FactsContext): CandidateAsked[] {
    const held = this.heldWeighted().map(it => it.stock);
    return symbols.flatMap(symbol => {
      const asked = candidateAsked(symbol, {stocks: this.stocks, held, tied: this.groups, now, context});
      return asked ? [asked] : [];
    });
  }

  /** The question about this portfolio: its holdings, and the rows of the table (the new stocks first). */
  private standsRequest(): Observable<StandsRequest | undefined> {
    const symbols = [...this.newRows, ...this.ownedRows].map(row => row.symbol).slice(0, MOST_CANDIDATES);
    return this.ai.context().pipe(map(context => {
      const now = new Date();
      const candidates = this.candidates(symbols, now, context);
      return candidates.length ? {...this.portfolioPart(now, context), candidates} : undefined;
    }));
  }

  /** Asks the AI which of the ticked stocks it would add first to this portfolio. */
  /** "3 ticked stocks, side by side ↓" in the answer to the ticks: the comparison under the table, in view. */
  toCompare(): void {
    const heading = this.host.nativeElement.querySelector<HTMLElement>('.compare-block .compare-title');
    heading?.scrollIntoView({block: 'center'});
    heading?.focus({preventScroll: true});
  }

  askAboutTicked(): void {
    if (!this.canAskMix || this.aiBusy) {
      return;
    }
    this.mixNote = '';
    // The button says "asking" now and is gone: the keyboard stays in this part, on its heading.
    this.host.nativeElement.querySelector<HTMLElement>('.ai-mix .ai-mix-title')?.focus();
    const symbols = this.tickedSymbols;
    this.ai.context().subscribe(context => {
      const now = new Date();
      const ticked = this.candidates(symbols, now, context);
      if (ticked.length < LEAST_TICKED) {
        this.mixNote = aiFailureText('failed');
        return;
      }
      const asked: MixRequest = {...this.portfolioPart(now, context), ticked};
      this.ai.askMix(asked).subscribe((step: AiStep) => {
        this.mixNote = step === 'asking' ? '' : aiFailureText(step);
      });
    });
  }
  /**
   * A new stock's row says something in those two columns, so the note about them is shown. Not when they only say
   * what is held of the stocks that are owned: the note would describe what the table does not show.
   */
  showFitNote = false;
  emptyText = '';

  /**
   * The stocks the user ticked, by symbol. Looked at, not saved: the owner chose that when the ticks were designed
   * (nothing is ticked when the page opens, so that it never looks as if the page had picked stocks).
   */
  private readonly ticked = new Set<string>();
  /** The cash split between them; none while nothing is ticked. */
  split?: CashSplit;
  /** What that gives each ticked row, by symbol, and what it means for the portfolio, a line a thought. */
  private cells = new Map<string, CashCell>();
  /**
   * The three cases of a ticked row that gets an amount, worked out for that amount: a row said "With your cash
   * $1,000" beside a bad and a good case still worked out for its whole size (a review; the owner's word).
   */
  private cashCases = new Map<string, ShownCases>();
  /** With two or more ticked: each ticked row's size bought together with the others, as its "Size" shows it. */
  togetherSizes = new Map<string, { share: string, dollars: string, capped: boolean }>();

  /** A row's size at the pointer; in a ticked row whose size is bought together, its size alone too. */
  sizeTipOf(row: Row): string {
    const together = this.togetherSizes.get(row.symbol);
    if (!together) {
      return row.sizeTip;
    }
    const said = (share: string, dollars: string) => [share, dollars].filter(it => !!it).join(', ');
    return `Bought together with the others ticked: ${said(together.share, together.dollars)}. Alone: ${said(row.share, row.dollars)}.\n${row.sizeTip}`;
  }

  /** The three cases a row shows: for its size, or, once it is ticked and gets an amount, for that amount. */
  casesOf(row: Row): ShownCases {
    return this.cashCases.get(row.symbol) ?? this.sizeCases(row);
  }

  /** A row's cases are beyond what the tests saw: the key to their amber stands beside the title. */
  get hasBeyond(): boolean {
    return this.rows.some(row => !!row.stockCase?.beyondTests);
  }

  /** Before a case's sentence at the pointer, for a stock beyond what the tests saw: why its cases fit it less well. */
  beyondSaid(row: Row): string {
    // The caveat in one line: the whole sentence, with its figures, is the Swings cell's beside them (a review of the
    // page's words, 2026-11-28, counted 71 words at a case's pointer).
    return row.stockCase?.beyondTests ? `${BEYOND_SAID}\n` : '';
  }

  private sizeCasesKept = new WeakMap<Row, ShownCases>();

  private sizeCases(row: Row): ShownCases {
    let cases = this.sizeCasesKept.get(row);
    if (!cases) {
      cases = {bad: row.bad, badTip: row.badTip, typical: row.typical, typicalTip: row.typicalTip, good: row.good, goodTip: row.goodTip, forCash: false};
      this.sizeCasesKept.set(row, cases);
    }
    return cases;
  }
  splitSays: string[] = [];
  /**
   * The line about a bad half-year, of those lines, by itself. Empty while nothing is ticked or nothing would be
   * bought.
   */
  badCaseSays = '';
  /**
   * The answer to a tick as it stands beside the instruction: figures with their names, each with the sentence it
   * comes from, or the one sentence that says why nothing is split.
   */
  splitFigures: Fact[] = [];
  splitInstead = '';

  /** Those figures and, with two or more ticked, which of the ticked stocks moved together over the past year. */
  get answerFacts(): Fact[] {
    const tied = tiedFact(this.rows.map(row => row.symbol).filter(symbol => this.isTicked(symbol)), this.groups, Object.keys(this.positions));
    if (!tied) {
      return this.splitFigures;
    }
    const kept = this.answerKept;
    if (kept && kept.figures === this.splitFigures && kept.tied.value === tied.value) {
      return kept.facts;
    }
    this.answerKept = {figures: this.splitFigures, tied, facts: [...this.splitFigures, tied]};
    return this.answerKept.facts;
  }

  private answerKept?: { figures: Fact[], tied: Fact, facts: Fact[] };

  /**
   * Those figures in two kinds, each under its name: what the tested sizes and cases say, and facts about the mix
   * (a review found them run together, against the page's rule that the kinds of guidance stay apart). Each figure
   * in its parts ("−$2,032 today", "−$3,672 after"), which do not break inside.
   */
  get answerGroups(): FactGroup[] {
    const facts = this.answerFacts;
    if (this.groupsKept?.from !== facts) {
      const shown = (list: Fact[]) => list.map(fact => ({...fact, parts: fact.value.split(', ')}));
      const groups = [
        {title: TESTED_KIND, facts: shown(facts.filter(fact => !MIX_LABELS.has(fact.label)))},
        {title: MIX_KIND, facts: shown(facts.filter(fact => MIX_LABELS.has(fact.label)))},
      ].filter(group => group.facts.length > 0);
      this.groupsKept = {from: facts, groups};
    }
    return this.groupsKept.groups;
  }

  private groupsKept?: { from: Fact[], groups: FactGroup[] };

  trackByTitle(_: number, group: FactGroup): string {
    return group.title;
  }

  trackByLabel(_: number, fact: Fact): string {
    return fact.label;
  }

  /** The stocks the plan says to sell some of (SELL SOME), each with what that would free. */
  private sell: ToSell[] = [];
  /** The sell side in a sentence, with the explanations; nothing while the portfolio is worth nothing. */
  sellSays = '';
  /** The plan asks to sell something: what that would free then stands above the table, with a box to count the money. */
  hasSale = false;
  /** What those sales would free, as a figure with its name; none while the plan asks to sell nothing. */
  saleFact?: Fact;
  /** The user asked for what those sales would free to be split with the cash. Looked at, not saved, like the ticks. */
  countSold = false;
  /** The stocks the plan named when that was ticked: the tick is for that sale, and does not count another. */
  private countedFor = '';
  /**
   * The name of the column of the second amount and of the heading over the lines: by the cash, or by the money
   * once what selling would free is counted (it is not the cash alone then, and there may be no cash at all).
   */
  cashTitle: string = COLUMNS.cash;

  ngOnChanges(changes: SimpleChanges): void {
    // By which portfolio it is, not by its name: two may have one name, and a portfolio may be given another.
    if (changes['portfolioId'] && !changes['portfolioId'].firstChange) {
      this.mixNote = '';
      this.ticked.clear();   // they were ticked among another portfolio's rows
      this.countSold = false;
      this.buying = undefined;   // a purchase being entered was for the other portfolio
      this.drafts.clear();
      this.batching = false;
    }
    const fresh = this.recommendations.map((it): Row => ({
      symbol: it.symbol, isNew: this.fresh.has(it.symbol), owned: false, cases: it.cases, facts: this.facts[it.symbol],
      stockCase: this.cases[it.symbol], against: againstSaid(this.cases[it.symbol]), againstCount: againstCounted(this.cases[it.symbol]), checks: this.checksOf(it.symbol),
      share: it.size ? shareText(it.size.sharePercent) : '', dollars: it.size ? money(it.size.dollars) : '', alone: it.size?.dollars,
      capped: !!it.size?.capped, sizeTip: it.size ? sizeTip(it.size, !!it.cases.losingMoney) : '',
      bad: it.size ? signedWholeMoney(-it.size.loss) : '', badTip: it.size ? badCaseTip(it.cases) : '',
      typical: it.size ? signedWholeMoney(it.size.dollars * it.cases.typicalPercent / 100) : '', typicalTip: it.size ? typicalCaseTip(it.cases) : '',
      good: it.size ? signedWholeMoney(it.size.gain) : '', goodTip: it.size ? goodCaseTip(it.cases) : '',
      sector: fitBrief(it.fit).sector, moves: fitBrief(it.fit, this.heldInGroup(it.symbol)).moves,
      movesTip: fitBrief(it.fit, this.heldInGroup(it.symbol)).tip, movesCount: movesWith(it.fit, this.heldInGroup(it.symbol)).length, ownedNote: '',
    }));
    // While a holding has no price there are no sizes (nor ticks, nor a sale): each is a share of what the portfolio
    // is worth, which lacks it. A review saw a failed quote grow every size and offer "SELL SOME would free $317"
    // while the plan asked to sell nothing. The note above the table says why, and how to reload.
    const sizesWait = this.unpriced > 0;
    // The stocks that are owned and could be added to. Each is among the holdings the sizes were worked out from,
    // which is where its tested cases and what is held of it are read.
    const more = sizesWait ? [] : this.additions.flatMap((it): Row[] => {
      const held = this.sizing?.holdings.find(holding => holding.symbol === it.symbol);
      return !held?.cases ? [] : [{
        symbol: it.symbol, isNew: this.fresh.has(it.symbol), owned: true, cases: held.cases, facts: this.facts[it.symbol],
        stockCase: this.cases[it.symbol], against: againstSaid(this.cases[it.symbol]), againstCount: againstCounted(this.cases[it.symbol]), checks: this.checksOf(it.symbol),
        share: `add ${shareText(it.sharePercent)}`, dollars: money(it.dollars), alone: it.dollars, capped: it.capped, sizeTip: ADD_TEXT,
        bad: signedWholeMoney(-it.loss), badTip: badCaseTip(held.cases), good: signedWholeMoney(it.gain), goodTip: goodCaseTip(held.cases),
        typical: signedWholeMoney(it.dollars * held.cases.typicalPercent / 100), typicalTip: typicalCaseTip(held.cases),
        sector: '', moves: '', movesTip: '', movesCount: 0, ownedNote: ownedFit(held.value),
      }];
    });
    this.rows = [...fresh, ...more];
    this.newRows = fresh;
    this.ownedRows = more;
    this.hasSizes = !!this.sizing && !sizesWait && this.rows.some(row => row.dollars !== '');
    this.hasFit = this.rows.some(row => row.sector !== '' || row.moves !== '' || row.ownedNote !== '');
    this.showFitNote = fresh.some(row => row.sector !== '' || row.moves !== '');
    this.hasFacts = this.rows.some(row => !!row.facts);
    this.hasStockCases = this.rows.some(row => !!row.stockCase);
    this.hasChecks = this.rows.some(row => !!row.checks);
    this.canRecord = this.rows.some(row => this.prices[row.symbol] > 0);
    this.sizeNote = this.hasSizes ? SIZE_RULES : sizesWait ? '' : NO_SIZE_NOTE;
    this.lead = couldAddLead(fresh.length, this.portfolio, more.length);
    this.headline = couldAddHeadline(fresh.length, this.portfolio, more.length);
    // "Already holds every stock marked DIP BUY" was said while none could be checked: the note says why instead.
    this.emptyText = this.unchecked.length > 0 ? '' : nothingToAdd(this.marked);
    this.offerQuestion();

    // The sell side, from the same figures as the sizes. Once the plan asks to sell nothing there is no freed
    // money left to count, and when it names other stocks than the box was ticked for, the tick was not for them:
    // either way the box is unticked, and it never comes back ticked by itself.
    this.sell = this.hasSizes ? toSell(this.sizing) : [];
    this.sellSays = this.hasSizes ? sellNote(this.sell) : '';
    this.hasSale = this.sell.length > 0;
    this.saleFact = sellFact(this.sell);
    this.countSold = this.countSold && this.hasSale && this.namedToSell() === this.countedFor;

    // A stock that left the table (its mark changed, or all of its share was bought) takes its tick with it. One
    // that was bought in part comes back as a row of what is owned, and stays ticked.
    const listed = new Set(this.rows.map(row => row.symbol));
    [...this.ticked].filter(symbol => !listed.has(symbol) || !this.hasSizes).forEach(symbol => this.ticked.delete(symbol));
    if (this.buying && !listed.has(this.buying)) {
      this.buying = undefined;
    }
    this.splitTheCash();
  }

  /** A row's tested investor checks, from the page's stock; every row of the box is marked DIP BUY. */
  private checksOf(symbol: string): TestedChecks | undefined {
    const stock = this.stocks.get(symbol);
    return stock ? testedChecksOf(stock, signalFor(stock)) : undefined;
  }

  /** How many columns the table has now: the heading over the owned rows spans them all. */
  get columnCount(): number {
    // With sizes: the tick box, "Size", and the bad, the typical and the good case.
    return 1 + (this.hasGroups ? 1 : 0) + (this.hasAi ? 1 : 0) + (this.hasFacts ? 4 : 0) + (this.hasStockCases ? 2 : 0) + (this.hasChecks ? 1 : 0) + (this.hasSizes ? 5 : 0) + (this.cashColumn ? 1 : 0)
      + (this.hasFit ? 2 : 0) + (this.canRecord ? 1 : 0);
  }

  /** The reader typed in the form for the ticked stocks since it was opened. */
  batchTyped = false;

  /**
   * What was typed into a row's purchase form, by symbol, while that form is closed because another row's was
   * opened: it comes back with the row. Forgotten once the purchase is recorded or the form is cancelled.
   */
  readonly drafts = new Map<string, PurchaseDraft>();

  /**
   * Whether the table has the column of the second amount. From the start wherever there is something to split
   * (cash, or a sale the plan names), empty until a row is ticked: it used to appear with the first tick, in the
   * middle of the table, and every column after it jumped up to 53px sideways under the pointer.
   */
  get cashColumn(): boolean {
    return this.hasSizes && (!!this.split || (this.cash ?? 0) > 0 || this.hasSale);
  }

  isTicked(symbol: string): boolean {
    return this.ticked.has(symbol);
  }

  /**
   * A click on a row's tick box: the stock is counted in the split of the cash, or taken out of it again. The answer
   * above the table grows or shrinks with it, and a review saw the table move 28 to 120px under the pointer: the
   * window scrolls by as much, so that the row stays where it was clicked, and so does the next box to tick.
   */
  toggle(symbol: string): void {
    const row = () => this.host.nativeElement.querySelector<HTMLElement>(`tr[data-row="${CSS.escape(symbol)}"]`);
    const before = row()?.getBoundingClientRect().top;
    if (!this.ticked.delete(symbol)) {
      this.ticked.add(symbol);
    }
    this.splitTheCash();
    if (before === undefined) {
      return;
    }
    this.changes.detectChanges();
    this.markAnswerStuck();
    const after = row()?.getBoundingClientRect().top;
    if (after !== undefined && Math.abs(after - before) >= 1) {
      window.scrollBy({top: after - before, left: 0, behavior: 'auto'});
    }
  }

  /** "Untick all", beside the answer to the ticks: every tick off at once, and the keyboard stays in the box. */
  untickAll(): void {
    this.ticked.clear();
    this.batching = false;
    this.splitTheCash();
    this.host.nativeElement.focus({preventScroll: true});
  }

  /** A click on the box under the sell side: what selling would free is split with the cash, or left out again. */
  toggleSold(): void {
    this.countSold = !this.countSold;
    this.countedFor = this.namedToSell();
    this.splitTheCash();
  }

  /** The stocks the plan says to sell some of, as one string: what a tick of that box was given for. */
  private namedToSell(): string {
    return this.sell.map(it => it.symbol).join(' ');
  }

  /** What the cash gives the stock of a row; nothing for a row that is not ticked. */
  cashOf(symbol: string): CashCell | undefined {
    return this.cells.get(symbol);
  }

  trackBySymbol(_: number, row: Row): string {
    return row.symbol;
  }

  /** The row whose stock has the keyboard (not a click of the pointer). */
  private keyboardOn?: string;

  onStockFocus(symbol: string, event: FocusEvent): void {
    const button = event.target as HTMLElement | null;
    this.keyboardOn = button?.matches?.(':focus-visible') ? symbol : undefined;
  }

  onStockBlur(): void {
    this.keyboardOn = undefined;
  }

  /**
   * What shows on a row's stock. Under the pointer: the company's name. With the keyboard on it: the name, then
   * what the cells of the row say to a pointer, under the name of each column, for the cells that differ from row
   * to row. A cell cannot take the keyboard, and without this its explanation could only be pointed at.
   *
   * How a size, a bad case and a good case are worked out reads the same in every row and is said in words under
   * the table (the worked example), so it is left out here: with it the box was nine lines tall and covered the
   * next eight rows. It opens above the row, where it covers what was read already.
   */
  stockTip(row: Row): string {
    const name = this.names[row.symbol] || '';
    if (this.keyboardOn !== row.symbol) {
      return name;
    }
    const said = (label: string, text: string | undefined) => text ? [`${label}: ${text}`] : [];
    return [
      ...(name ? [name] : []),
      ...said(this.factColumns.dropped, row.facts?.droppedTip),
      ...said(this.factColumns.growing, row.facts?.growingTip),
      ...said(this.caseColumns.swings, oneLine(row.stockCase?.swingsTip)),
      // A ticked row: what its amount is measured against. In the order of the columns, like the rest.
      ...said(this.cashTitle, this.cashOf(row.symbol)?.tip),
      ...said(this.factColumns.target, row.facts?.targetTip),
      ...said(this.factColumns.holders, row.facts?.holdersTip),
      ...said(this.caseColumns.against, oneLine(row.stockCase?.againstTip)),
      ...said(this.columns.moves, row.movesTip),
      // The AI's reason was at the pointer only, and a review found it out of reach of the keyboard. Last, after the
      // tested lines: a review read it, right under the company's name, before any of them.
      ...said(this.aiColumn, this.aiTip(row.symbol)),
    ].join('\n');
  }

  /** The link in front of the table that takes the keyboard past it, to what stands under it. */
  skipTable(event: Event): void {
    event.preventDefault();
    const after = this.host.nativeElement.querySelector<HTMLElement>('.about');
    if (after) {
      after.tabIndex = -1;
      after.focus({preventScroll: true});
      after.scrollIntoView({block: 'nearest'});
    }
  }

  /** "Add" in a row: opens the form for that stock, or closes it when it is the one that is open. */
  startBuying(symbol: string): void {
    this.buying = this.buying === symbol ? undefined : symbol;
    this.batching = false;
  }

  /** "Add the N ticked", at the foot of the table and beside the answer above it: opens the form for all of them, or closes it. */
  startBatch(): void {
    this.batching = !this.batching;
    this.batchTyped = false;
    this.buying = undefined;
    if (this.batching) {
      // The form opens at the foot of the table, which may be below the window: it is brought into view.
      setTimeout(() => this.host.nativeElement.querySelector('tfoot')?.scrollIntoView({block: 'nearest'}));
    }
  }

  /**
   * A row's form was cancelled (its button, or Esc): the keyboard goes back to the "Add" it was opened with, and
   * is not left on nothing.
   */
  cancelBuying(symbol: string): void {
    this.buying = undefined;
    this.drafts.delete(symbol);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`tr[data-row="${symbol}"] button.add`)?.focus());
  }

  /** The form for the ticked stocks was cancelled: the keyboard goes back to the button that opened it. */
  cancelBatch(): void {
    this.batching = false;
    // Back to the button the form was opened with, which stands with the answer to a tick. With one row left
    // ticked there is no such button: the keyboard then goes to that row's tick, and failing that to the box
    // itself. It is never left on nothing.
    setTimeout(() => {
      const box = this.host.nativeElement;
      const to = Array.from(box.querySelectorAll<HTMLElement>('button.batch')).find(button => button.offsetParent !== null)
        ?? box.querySelector<HTMLElement>('tbody input[type="checkbox"]:checked') ?? box;
      to.focus({preventScroll: to === box});
    });
  }

  /** The form for the ticked stocks was saved: the purchases go to the page together. */
  recordAll(trades: Trade[]): void {
    this.batching = false;
    this.trades.emit(trades);
    this.host.nativeElement.focus({preventScroll: true});
  }

  /**
   * The amount a row's form starts from: what the cash gives the stock once it is ticked (the amount the reader is
   * looking at beside it), otherwise the size the row gives it. Nothing while the row has no size.
   */
  startDollars(row: Row): number | undefined {
    const part = this.split?.parts.find(it => it.symbol === row.symbol);
    return part && part.dollars > 0 ? part.dollars : row.alone;
  }

  /** The form was saved: the purchase goes to the page, and the keyboard stays in this box. */
  record(trade: Trade): void {
    if (this.buying) {
      this.drafts.delete(this.buying);
    }
    this.buying = undefined;
    this.trade.emit(trade);
    this.host.nativeElement.focus({preventScroll: true});
  }

  /**
   * Works the split out again for what is ticked now: the hint, the amounts for the rows and the lines under the
   * table.
   *
   * With what selling would free counted, the split is worked out as if those sales were made: on the portfolio
   * with each such stock at what is kept, and with the freed money as cash beside the cash entered. The
   * calculation is the same one (cash-split.ts); only what it is handed differs.
   */
  private splitTheCash(): void {
    const sold = this.countSold ? this.sell : [];
    const freed = sold.reduce((sum, it) => sum + it.free, 0);
    const cash = this.cash !== undefined && this.cash > 0 ? this.cash : 0;
    // The money of a sale that is on offer and not counted: where there is no cash, the hint and the lines name it.
    const offered = this.hasSale && !this.countSold;
    // What the user keeps outside stocks is not split: only the money above it is.
    const keep = typeof this.keep === 'number' && this.keep > 0 ? this.keep : 0;
    // While a holding has no price the portfolio is worth more than could be counted, so the amount to keep is the
    // least it can be: nothing is split then, and the hint and the lines say why.
    const keepUnknown = keep > 0 && this.unpriced > 0;
    this.hint = this.hasSizes ? tickHint(cash, freed, offered, keep, keepUnknown) : '';
    this.cashTitle = freed > 0 ? COLUMNS.money : COLUMNS.cash;

    const ticked = this.rows.filter(row => this.ticked.has(row.symbol));
    const picked = ticked.map(row => ({symbol: row.symbol, cases: row.cases}));
    if (!this.sizing || picked.length === 0) {
      this.split = undefined;
      this.cells = new Map();
      this.cashCases = new Map();
      this.togetherSizes = new Map();
      this.splitSays = [];
      this.badCaseSays = '';
      this.splitFigures = [];
      this.splitInstead = '';
      this.batchLines = [];
      this.batching = false;
      this.compare();
      this.aiUpdate();
      return;
    }
    // Under half a cent above what is kept is nothing to split, here as in the hint.
    const above = keepUnknown ? 0 : cash + freed - keep;
    const split = cashSplit(afterSelling(this.sizing, sold), above >= CENT ? above : 0, picked);
    this.split = {
      ...split,
      // "Today" is the portfolio as it is, before anything is sold.
      togetherLossBefore: sold.length > 0 ? cashSplit(this.sizing, cash, []).togetherLossBefore : split.togetherLossBefore,
      // A holding whose price did not load is not among the holdings the sizes are worked out from, and is held
      // all the same: "you would hold 5 stocks instead of 4" counts it.
      stocksBefore: split.stocksBefore + this.unpriced,
      stocksAfter: split.stocksAfter + this.unpriced,
    };
    this.cells = new Map(this.split.parts.map(part => [part.symbol, splitCell(part)] as const));
    this.togetherSizes = new Map(this.split.parts.length < 2 ? [] : this.split.parts.flatMap(part => part.sharePercent === undefined ? [] : [[part.symbol, {
      share: part.gap === 0 ? 'at its size' : `${part.owned ? 'add ' : ''}${shareText(part.sharePercent)}`,
      dollars: part.gap === 0 ? '' : money(part.gap),
      capped: part.gap > 0 && !!part.capped,
    }] as const]));
    // A ticked row that gets an amount shows its three cases for that amount (under half a cent it gets nothing).
    this.cashCases = new Map(this.split.parts.flatMap(part => {
      const row = ticked.find(it => it.symbol === part.symbol);
      if (!row || part.dollars < CENT) {
        return [];
      }
      const bought = money(part.dollars);
      return [[part.symbol, {
        bad: signedWholeMoney(-part.loss), badTip: badCaseTip(row.cases, bought),
        typical: signedWholeMoney(part.dollars * row.cases.typicalPercent / 100), typicalTip: typicalCaseTip(row.cases, bought),
        good: signedWholeMoney(part.gain), goodTip: goodCaseTip(row.cases, bought), forCash: true,
      }] as const];
    }));
    this.batchLines = ticked.filter(row => this.prices[row.symbol] > 0).map(row => ({
      symbol: row.symbol, held: this.positions[row.symbol], price: this.prices[row.symbol], dollars: this.startDollars(row),
    }));
    // With fewer than two ticked the form for several goes away, unless the reader typed in it: it then stays
    // while one line is left, with what it holds. Unticking down to one used to drop what was typed.
    this.batching = this.batching && (this.batchLines.length > 1 || (this.batchTyped && this.batchLines.length > 0));
    this.batchTyped = this.batchTyped && this.batching;
    // What each ticked row shows under "Size": the lines say why an amount is measured against less, where one is.
    const alone = Object.fromEntries(ticked.flatMap(row => row.alone === undefined ? [] : [[row.symbol, row.alone] as const]));
    this.splitSays = splitLines(this.split, {freed, offered, alone, keep, cash, keepUnknown});
    this.badCaseSays = badHalfYearLine(this.split, {freed, keep, keepUnknown});
    const answer = splitFacts(this.split, {freed, offered, alone, keep, cash, keepUnknown});
    // How many separate bets, and where most of the money is, today and after the ticked stocks get what the money gives them.
    const added = this.split.parts.flatMap(part => {
      const stock = this.stocks.get(part.symbol);
      return stock && part.dollars >= CENT ? [{stock, value: part.dollars}] : [];
    });
    this.splitFigures = [...answer.facts, ...mixFacts(this.heldWeighted(), added)];
    this.splitInstead = answer.instead;
    this.compare();
    this.aiUpdate();
  }

  /**
   * Sets the ticked stocks side by side, in the order their rows stand in (the reader's own order, when they chose
   * one). Worked out here, when the ticks, the order or the cases change, and kept until then: the block loops over
   * it, and a comparison made anew on every look would be built anew on every key press.
   */
  private compare(): void {
    const ticked = [...this.ordered(this.newRows), ...this.ordered(this.ownedRows)].filter(row => this.ticked.has(row.symbol));
    this.comparison = sideBySide(ticked.map(row => ({symbol: row.symbol, case: row.stockCase})));
  }
}

/** What the "Against" cell prints: two tags at most with how many more there are, or a dash when nothing speaks against the stock. */
function againstSaid(found: StockCase | undefined): string {
  if (!found || found.against.length === 0) {
    return '—';
  }
  const {tags, more} = againstCell(found.against);
  return tags.join(' · ') + (more > 0 ? ` +${more}` : '');
}

/**
 * What a narrow box shows in place of the tags: the first one, and how many more ("no profit +2"); a dash for none.
 * It showed how many there were, and a review found a bare red "1" said that something was wrong but not what.
 */
function againstCounted(found: StockCase | undefined): string {
  if (!found || found.against.length === 0) {
    return '—';
  }
  const {tags, more} = againstCell(found.against, 1);
  return tags[0] + (more > 0 ? ` +${more}` : '');
}

/** A tip of several lines as one line, for the list the keyboard hears on a stock's name (a line a column there). */
function oneLine(text: string | undefined): string | undefined {
  return text ? text.replace(/\n/g, ' ') : text;
}
