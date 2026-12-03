import {Component, ElementRef, EventEmitter, inject, Input, OnDestroy, OnInit, Output, TemplateRef} from "@angular/core";
import {Subscription} from "rxjs";
import {NgForOf, NgIf, NgTemplateOutlet} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {AboutComponent} from "../more/about.component";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {PurchaseFormComponent} from "../purchase-form/purchase-form.component";
import {PurchasesFormComponent} from "../purchases-form/purchases-form.component";
import {ClaudeViewService} from "../claude-view.service";
import {StoreService} from "../store.service";
import {ariaSortOf, directionIn, inOrders, ordersAfterClick, RowOrder} from "../row-order";
import {holdingPlans} from "../plan";
import {PortfolioView} from "../portfolio-view";
import {SnapshotLog} from "../snapshot-log";
import {CASES_LIMIT} from "../evidence";
import {GROUP_HELP} from "../tied-groups";
import {FACT_HELP} from "../stock-facts";
import {AI_COLUMN, newestReading, NO_AI_STATE, oldReadingNote, PortfolioAiState, Reading} from "../portfolio-ai";
import {PortfolioAiService} from "../portfolio-ai.service";
import {BrokerService, Waiting} from "../broker/broker.service";
import {BrokerOrderComponent} from "../broker/broker-order.component";
import {BuyMoveComponent, NOT_SIZED} from "../buy-move/buy-move.component";
import {money} from "../format";
import {MoveAiService} from "../buy-move/move-ai.service";
import {AiStep, aiWhysOf} from "../buy-move/move-ai";
import {AccountView} from "../buy-move/move-view";
import {holdingNotesOf} from "../buy-move/plan-meets-move";
import {AngleGroup} from "../buy-move/angles";
import {AiBuys, DASH, FilterKey, FROM_THE_TOP, TableColumn, tableOf, TableRow, TableSection, TableView} from "./table-view";
import {Trade} from "../position-panel/position-panel.component";

/** What the table says of itself, behind its one "How to read this". */
export const TABLE_ABOUT = 'One table for the portfolio shown: what it holds, then what this week\'s buy adds to it, then the stocks marked ' +
  'DIP BUY it leaves out. "The plan" is the tested plan\'s step for a stock you hold (sell some, your call, keep), and for a stock ' +
  'to add the engine\'s split of your cash, which is an estimate: the split itself was not tested. "Portfolio AI" is the AI\'s own ' +
  'suggestion beside it, told what you hold; "Watchlist AI" judged the stock alone. Neither AI is tested, and neither changes the ' +
  'plan: "use it" types the AI\'s amount in, and the engine checks it. Nothing here is bought or sold, and it is not advice. ' +
  'A click on a row opens the stock\'s details; a click on a heading orders the rows by it.';

const THOUSANDS = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});

/** Where the two AIs of the view stand, for the line over the table. */
export type AiStatus = { text: string, busy: boolean };

/**
 * The one table of the Portfolio view (prototype 4, layout U; the owner, 2026-11-29: "the portfolio needs to clearly
 * show positions plus sugestion and new additions if any"). It is "This week's buy" grown into the whole table: the
 * buy's own logic (the engine's split, the AI's move, the owner's amounts, what is left out, recording a purchase) is
 * the one of buy-move.component.ts, which this extends; the rows of what is held come from what "What you own"
 * showed. table-view.ts lays the two side by side.
 */
@Component({
  selector: "app-portfolio-table",
  standalone: true,
  imports: [NgIf, NgForOf, NgTemplateOutlet, MatCardModule, MatTooltipModule, AboutComponent, OrderPlaceComponent, TipOnFocusDirective,
    PurchasesFormComponent, PurchaseFormComponent, BrokerOrderComponent],
  templateUrl: "./portfolio-table.component.html",
  styleUrls: ["./portfolio-table.component.scss"],
})
export class PortfolioTableComponent extends BuyMoveComponent implements OnInit, OnDestroy {
  /** What the portfolio shown holds, a stock a row with today's figures (portfolio-view.ts). */
  @Input() ownView?: PortfolioView;
  /** The cash of the portfolio shown after the steps, as the head of the view draws it. */
  @Input() cashAfter?: number;
  /** The daily log: when a stock was marked DIP BUY, for its result since. */
  @Input() log?: SnapshotLog;
  /** The S&P 500 now. */
  @Input() indexNow?: number;
  /** A stock's details, as the Watchlist shows them: drawn under a row that is opened. */
  @Input() detail?: TemplateRef<{ row: Stock }>;
  /** Not one price arrived: the holdings are listed from what is recorded, with no figure worked out from a price. */
  @Input() unvalued = false;
  /** The portfolios are still being looked for on this computer. */
  @Input() checking = false;
  /** A row was opened: the page loads what its details need (the news of its fall). */
  @Output() rowOpened = new EventEmitter<string>();
  /**
   * The portfolio a broker keeps (the owner's practice account at Alpaca), by its id, with the orders still waiting
   * there. Its rows are not recorded by hand: where one asks for a buy or a sale it can be ordered at the broker.
   */
  @Input() broker?: { account: string, waiting: Waiting[] };
  /** An order was placed or cancelled: the page asks for a fresh copy of the account. */
  @Output() ordered = new EventEmitter<void>();
  /** The rows whose order panel is open, by their keys. */
  readonly ordering = new Set<string>();
  private readonly brokerService = inject(BrokerService);

  override readonly about: string = TABLE_ABOUT;
  readonly casesLimit = CASES_LIMIT;
  readonly groupHelp = GROUP_HELP;
  readonly holdersHelp = FACT_HELP.holders;
  readonly aiColumn = AI_COLUMN;
  readonly fromTheTop = FROM_THE_TOP;

  table?: TableView;
  /** The columns the rows of each part follow; none: the plan's own order. */
  tableOrders: RowOrder<TableColumn>[] = [];
  /** What "Point out" keeps in sight; none: every row. */
  filter?: FilterKey;
  /** The rows whose details are open, by their key. */
  readonly openRows = new Set<string>();

  /** The use of the AI's move is the reader's choice here: the plan's amounts stand until they take the AI's. */
  override use: 'ai' | 'engine' = 'engine';

  private aiState: PortfolioAiState = NO_AI_STATE;
  private aiSub?: Subscription;

  constructor(store: StoreService, views: ClaudeViewService, moveAi: MoveAiService, private readonly box: ElementRef<HTMLElement>,
              private readonly portfolioAi: PortfolioAiService) {
    super(store, views, moveAi, box);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    this.portfolioAi.start();
    this.aiSub = this.portfolioAi.state$.subscribe(state => {
      this.aiState = state;
      this.build();
    });
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.aiSub?.unsubscribe();
  }

  /** The buy is worked out by the box this extends; then the table is laid out from it and from what is held. */
  protected override work(): void {
    super.work();
    this.build();
  }

  /** What the portfolio's AI said last of the portfolio shown. */
  get reading(): Reading | undefined {
    return this.shownId ? newestReading(this.aiState, this.shownId) : undefined;
  }

  /** The AI is reading the holdings of the portfolio shown now. */
  get standsAsking(): boolean {
    return this.aiState.asking?.portfolio === this.shownId && this.aiState.asking?.kind === 'stands';
  }

  /** The AI is deciding this week's buy now: the buy of the portfolio shown (none while it has nothing to buy with). */
  get moveAsking(): boolean {
    return this.aiStep === 'asking' && !!this.input;
  }

  /**
   * What the view's AI is doing now, in one line over the table, while it is being asked. Nothing once it is done:
   * when it last answered, and that a question got no answer, are said in the head of the view (the owner,
   * 2026-11-30, of "The AI answered: your holdings Nov 30. Its last question about the buy got no answer": "the AI
   * sentence seems to be unnecessary there").
   */
  get aiStatus(): AiStatus | undefined {
    if (this.standsAsking) {
      return {text: 'The AI is reading what you hold: about a minute.', busy: true};
    }
    if (this.moveAsking) {
      return {text: 'The AI is deciding this week\'s buy: it can take seven minutes.' + (this.reading ? ' Its word on what you hold is in.' : ''), busy: true};
    }
    return undefined;
  }

  /** The AI's whole move in one sentence and the engine's, for the choice between them over the additions. */
  get aiMoveSays(): string {
    return this.other?.text ?? '';
  }

  private build(): void {
    const shown = this.portfolios[0];
    if (this.loading || !shown) {
      this.table = undefined;
      return;
    }
    const plans = holdingPlans(this.planSteps);
    const held = this.ownView?.rows.map(row => row.symbol) ?? [];
    const reading = this.reading;
    const answer = this.answered;
    const ai: AiBuys | undefined = answer ? {
      amounts: Object.fromEntries(answer.decision === 'NOTHING' ? [] : answer.buys.map(b => [`${b.portfolio}:${b.symbol}`, b.amount])),
      whys: aiWhysOf(answer), nothing: answer.decision === 'NOTHING', idea: answer.idea,
    } : undefined;
    const engine: Record<string, number> = Object.fromEntries((this.engineMove?.accounts ?? []).flatMap(a => a.lines.map(l => [`${a.id}:${l.symbol}`, l.amount])));
    this.table = tableOf({
      shown: {id: shown.id, name: shown.name},
      ...(this.ownView ? {own: this.ownView} : {}),
      cash: shown.cash ?? 0, ...(this.cashAfter !== undefined ? {cashAfter: this.cashAfter} : {}),
      plans, stocks: this.stocks, names: this.names, tied: this.tied, views: this.viewsState,
      ...(reading ? {reading, readingOld: oldReadingNote(reading, held)} : {}),
      ...(this.view ? {moveView: this.view} : {}),
      worths: Object.fromEntries((this.input?.accounts ?? []).map(a => [a.id, a.value])),
      heldBy: Object.fromEntries((this.input?.accounts ?? []).map(a => [a.id, a.held])),
      engine,
      ...(ai ? {ai} : {}),
      left: this.left.map(l => ({symbol: l.symbol, why: this.leftWhy(l.symbol, l.why, engine), putBack: l.putBack})),
      notes: holdingNotesOf(this.move, plans, {id: shown.id, name: shown.name}),
      fresh: this.fresh, ...(this.log ? {log: this.log} : {}), today: this.today,
      ...(this.indexNow !== undefined ? {indexNow: this.indexNow} : {}),
      ...(this.broker ? {broker: this.broker} : {}),
    });
    // A row that is gone takes its open details with it.
    const keys = new Set(this.table.sections.flatMap(section => section.rows.map(row => row.key)));
    [...this.openRows].filter(key => !keys.has(key)).forEach(key => this.openRows.delete(key));
    if (this.filter && !this.table.filters.some(f => f.key === this.filter && f.count > 0)) {
      this.filter = undefined;
    }
  }

  /**
   * Why a stock is left out, where the buy gave no reason of its own: the amounts in use (the AI's, the owner's) buy
   * none of a stock the engine's split buys. "Nothing is bought this week" was said of it beside rows being bought.
   */
  private leftWhy(symbol: string, why: string, engine: Record<string, number>): string {
    const split = Object.entries(engine).filter(([key]) => key.endsWith(`:${symbol}`)).reduce((sum, [, amount]) => sum + amount, 0);
    return why === NOT_SIZED && split > 0 && this.view?.accounts.some(a => a.rows.length > 0)
      ? `The amounts in use buy none of it; the engine's split buys ${money(split)}.` : why;
  }

  // ---- the portfolio a broker keeps: an order from a row, an order still waiting ----

  /** The rows whose order is on its way to the broker: their panel stays until the answer came. */
  private readonly placing = new Set<string>();

  setPlacing(row: TableRow, sending: boolean): void {
    if (sending) {
      this.placing.add(row.key);
    } else {
      this.placing.delete(row.key);
    }
  }

  /** Opens or closes the order panel under a row. The panel prepares the order; only its "Confirm order" places it. */
  toggleOrder(row: TableRow): void {
    if (this.placing.has(row.key)) {
      return;                                       // closing it now would leave the order's answer nowhere to arrive
    }
    if (!this.ordering.delete(row.key)) {
      this.ordering.add(row.key);
    }
  }

  /** Cancels the order of a row that is still waiting at the broker, then has the page copy the account again. */
  cancelOrder(row: TableRow): void {
    if (row.waiting) {
      this.cancelWaiting(row.waiting);
    }
  }

  cancelWaiting(order: Waiting): void {
    this.brokerService.cancel(order.id).subscribe(answer => {
      // A cancel that did not go through is said beside the order: the row stayed as it was without a word, and the
      // order may have filled meanwhile. The page looks at the account again either way.
      this.cancelSaid = answer.canceled ? undefined
        : {id: order.id, text: `Not cancelled${answer.reason ? ': ' + answer.reason.replace(/\.$/, '') : ''}. It may have filled: the page is looking again.`};
      this.ordered.emit();
    });
  }

  /** What became of the last "Cancel order" that did not go through, and for which order. */
  cancelSaid?: { id: string, text: string };

  /** The order of a row was placed: its panel closes, and the page asks for a fresh copy of the account. */
  orderDone(row: TableRow): void {
    this.ordering.delete(row.key);
    // Until the page has copied the account again the row still looks as if nothing was ordered: "Order…" stays off
    // for it meanwhile, so that a second click does not place the same order twice.
    this.placedAt.set(row.key, this.broker);
    this.ordered.emit();
  }

  /** The row's order was placed and no fresh copy of the account has come since. */
  justPlaced(row: TableRow): boolean {
    return this.placedAt.has(row.key) && this.placedAt.get(row.key) === this.broker;
  }

  private readonly placedAt = new Map<string, unknown>();

  /**
   * "waiting: buy 2 at $300.00": an order of the row's stock that the broker has not filled yet. Of an order partly
   * filled, what is left of it, with how much has filled ("waiting: buy 6 at $50.00 · 4 of 10 filled"): it said the
   * whole order was waiting beside the shares already held.
   */
  waitingText(waiting: Waiting): string {
    const filled = waiting.filledQty > 0 ? Math.min(waiting.filledQty, waiting.qty) : 0;
    return `waiting: ${waiting.side} ${waiting.qty - filled} at $${waiting.limitPrice.toFixed(2)}` + (filled > 0 ? ` · ${filled} of ${waiting.qty} filled` : '');
  }

  // ---- the rows: their order, what is pointed out, what is open ----

  /** The rows of one part in the order chosen; the plan's own order while no heading was clicked. */
  rowsIn(section: TableSection): TableRow[] {
    if (!this.tableOrders.length) {
      return section.rows;
    }
    return inOrders(section.rows, this.tableOrders.map(order => ({keyOf: (row: TableRow) => row.n[order.column], direction: order.direction})),
      row => row.symbol);
  }

  orderBy(column: TableColumn, event?: { shiftKey?: boolean }): void {
    this.tableOrders = ordersAfterClick(this.tableOrders, column, FROM_THE_TOP.has(column), !!event?.shiftKey);
  }

  planOrder(): void {
    this.tableOrders = [];
  }

  ariaOf(column: TableColumn): 'ascending' | 'descending' | null {
    return ariaSortOf(this.tableOrders, column);
  }

  wayIn(column: TableColumn): 'asc' | 'desc' | null {
    return directionIn(this.tableOrders, column) ?? null;
  }

  pointOut(key: FilterKey | undefined): void {
    this.filter = this.filter === key ? undefined : key;
    // A row pointed out is a row in sight: the part that is folded opens when one of them is in it (the count on
    // the chip is of every row).
    const pointed = this.filter;
    if (pointed && !this.leftOpen && this.table?.sections.some(section => section.part === 'later' && section.rows.some(row => row.is[pointed]))) {
      this.leftChosen = true;
    }
  }

  /** The row whose button the keyboard is on: its pointer then says what each cell's own says under the mouse. */
  keyOn?: string;

  keyFocus(row: TableRow, event: Event): void {
    const on = event.target as HTMLElement | null;
    this.keyOn = on?.matches?.(':focus-visible') ? row.key : undefined;
  }

  /** What the cells of a row explain at the pointer, in one text for the keyboard: a cell is no stop of the Tab key. */
  keyTip(row: TableRow): string {
    const said = (label: string, cell: string | undefined, tip: string | undefined) => tip && cell && cell !== DASH ? `${label} ${cell}: ${tip}` : '';
    return [
      row.name,
      row.group ? row.groupTip : '',
      said('Value', row.value, row.valueTip), said('Gain $', row.gain, row.gainTip), said('Gain %', row.result, row.resultTip),
      said('Bad case', row.bad, row.badTip), said('Good case', row.good, row.goodTip),
      row.mark ? `${row.mark.verdict}: ${row.mark.tip}` : '', row.holders ? `Holders in profit ${row.holders.text}: ${row.holders.tip}` : '',
      `The plan: ${row.plan.tip}`,
    ].filter(Boolean).join('\n');
  }

  /**
   * What an empty table says: why nothing is bought where there is cash to buy with, else what to enter first.
   * "Enter its cash" was said to a portfolio that had cash and nothing marked to buy.
   */
  get emptyText(): string {
    const then = 'a stock marked DIP BUY on the Watchlist shows here, with "Bought…" to record a purchase.';
    const why = this.view?.nothing;
    return why ? `Nothing in this portfolio yet. ${why} Once there is something to buy, ${then}`
      : (this.portfolios[0]?.cash ?? 0) > 0 ? `Nothing in this portfolio yet. Once there is something to buy, ${then}`
        : `Nothing in this portfolio yet. Enter its cash in the bar at the top: then ${then}`;
  }

  /** How a row stands to what is pointed out: one of them, not one of them, or nothing is pointed out. */
  filterClass(row: TableRow): string {
    return !this.filter ? '' : row.is[this.filter] ? 'hit' : 'off';
  }

  isRowOpen(row: TableRow): boolean {
    return this.openRows.has(row.key);
  }

  /** A row opens to its stock's details, and closes again; the keyboard stays on its button. */
  toggleRow(row: TableRow): void {
    if (this.openRows.has(row.key)) {
      this.openRows.delete(row.key);
    } else {
      this.openRows.add(row.key);
      this.rowOpened.emit(row.symbol);
    }
  }

  /** A click anywhere on a row opens or closes it; a click on something of its own (a button, a field) does that thing alone. */
  rowClicked(row: TableRow, event: Event): void {
    const on = event.target as HTMLElement | null;
    if (on?.closest?.('button, input, select, a, label')) {
      return;
    }
    // A click that ends a selection of text (a figure being copied) is not a click on the row.
    if ((typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '') !== '') {
      return;
    }
    this.toggleRow(row);
  }

  /** "Sold…": the row opens, where "What you own of it" has the form that records a sale; the keyboard goes there. */
  openRow(row: TableRow): void {
    if (!this.openRows.has(row.key)) {
      this.toggleRow(row);
    }
    setTimeout(() => {
      const details = this.box.nativeElement.querySelector<HTMLElement>(`[id="details-${row.key}"]`);
      const inPanel = Array.from(details?.querySelectorAll<HTMLElement>('app-position-panel button') ?? []);
      const first = inPanel.find(button => /sold/i.test(button.textContent ?? '')) ?? inPanel[0] ?? details?.querySelector<HTMLElement>('button, a, [tabindex="0"]');
      details?.scrollIntoView?.({block: 'nearest'});
      first?.focus({preventScroll: true});
    });
  }

  /** The details of a row are closed from inside them: the keyboard goes back to the row's button. */
  closeRow(symbol: string): void {
    const open = [...this.openRows].filter(key => key.endsWith(`:${symbol}`));
    open.forEach(key => this.openRows.delete(key));
    setTimeout(() => this.box.nativeElement.querySelector<HTMLElement>(`button.toggle[data-symbol="${symbol}"]`)?.focus());
  }

  stockOf(row: TableRow): Stock | undefined {
    return this.stocks.get(row.symbol);
  }

  /** What a stock to add rests on, as "This week's buy" works it out: the tested figures, the estimates and the AI's reason. */
  anglesOfRow(row: TableRow): AngleGroup[] {
    // Without the facts no test used: the stock's own details, under these, say each of them.
    return row.part === 'held' || row.part === 'ordered' ? []
      : this.anglesFor(row.part === 'later' ? this.leftPart : row.account, {symbol: row.symbol, amount: row.amount ?? 0}).filter(group => group.tag !== 'Context');
  }

  /** How many columns the table has: a row under a stock (its details, a form) spans them all. */
  get columns(): number {
    return 13 + (this.table?.hasGroups ? 1 : 0) + (this.table?.hasAi || this.aiPending ? 1 : 0);
  }

  /** The column of the portfolio's AI is there once it said something, and while it is being asked. */
  get showAi(): boolean {
    return !!this.table?.hasAi || this.aiPending;
  }

  get aiPending(): boolean {
    return this.standsAsking || this.moveAsking;
  }

  /** An empty cell of the AI's column shows the three dots while the AI is asked about its row, else "—". */
  aiAsking(row: TableRow): boolean {
    // A waiting order at Alpaca: the AI is asked nothing about it.
    return row.part === 'held' ? this.standsAsking : row.part === 'ordered' ? false : this.moveAsking;
  }

  /** The width of a holders bar, in pixels of its 28. */
  barOf(percent: number): number {
    return Math.max(2, Math.round(Math.min(100, Math.max(0, percent)) * 0.28));
  }

  // ---- this week's buy: the AI's amount in a row, the whole move, the forms ----

  /** "use it": the AI's amount for one stock is typed in; every other row keeps the amount it shows. */
  useAiAmount(row: TableRow): void {
    const use = row.ai?.use;
    if (use) {
      this.typed(use.account, use.symbol, use.amount);
      this.focusOnceShown(box => box.querySelector<HTMLElement>(`input.amount-field[data-key="${use.account}:${use.symbol}"]`));
    }
  }

  /** The dollars to buy as the field shows them: "1,868", as every other amount of the table is written. */
  amountText(row: TableRow): string {
    return THOUSANDS.format(row.amount ?? 0);
  }

  /**
   * An amount typed over in a row: taken as the box this extends takes it (dollars above 0; anything else stays as it
   * was, and a line says why). "1,900" and "$1900" are 1900. The field then shows the amount in use, written as before.
   */
  typeAmount(row: TableRow, event: Event): void {
    const field = event.target as HTMLInputElement;
    field.value = field.value.replace(/[$,\s]/g, '');
    this.setAmount(row.account, row.symbol, event);
    const now = this.table?.sections.flatMap(section => section.rows).find(it => it.key === row.key)?.amount ?? row.amount ?? 0;
    field.value = THOUSANDS.format(now);
  }

  /**
   * Enter in a field takes what was typed, as leaving the field does, and the keyboard stays in the field (leaving it
   * dropped the keyboard to the top of the page). Nothing typed over: nothing is taken, and the amounts stay whose
   * they were.
   */
  enterAmount(row: TableRow, event: Event): void {
    const field = event.target as HTMLInputElement;
    if (field.value.replace(/[$,\s]/g, '') !== String(row.amount ?? 0)) {
      this.typeAmount(row, event);
    }
    field.select?.();
  }

  // ---- where the keyboard goes after a form or a row is gone (the box this extends looks for its own markup) ----

  private focusFirst(...selectors: string[]): void {
    this.focusOnceShown(box => selectors.map(selector => box.querySelector<HTMLElement>(selector)).find(it => !!it) ?? null);
  }

  override cancelRecording(): void {
    const id = this.recording?.id;
    this.recording = undefined;
    this.focusFirst(`tbody[data-part="add:${id}"] button.add-these`, `tbody[data-part="add:${id}"] .sep-title`, '.sep-title');
  }

  /** The purchases are recorded: the stocks are among the positions now, and the keyboard goes to that part's name. */
  override recorded(trades: Trade[]): void {
    const id = this.recording?.id;
    this.recording = undefined;
    if (id) {
      this.trades.emit({id, trades});
      this.focusFirst(`tbody[data-part="add:${id}"] .sep-title`, 'tbody[data-part="held"] .sep-title', '.sep-title');
    }
  }

  /** A purchase recorded from a row: the row may be gone with it, and the keyboard goes to the stock among the positions. */
  override bought(account: string, trade: Trade): void {
    super.bought(account, trade);
    this.focusFirst(`tbody[data-part="held"] button.toggle[data-symbol="${trade.symbol}"]`, `button.toggle[data-symbol="${trade.symbol}"]`, '.sep-title');
  }

  /** "×": where the box this extends finds no "Put back" for the keyboard, the stock's row among the ones left out has one. */
  override leave(symbol: string): void {
    super.leave(symbol);
    this.focusOnceShown(box => box.querySelector<HTMLElement>(`.left-by-you button[data-symbol="${symbol}"]`) ? null
      : box.querySelector<HTMLElement>(`tr.srow.later[data-symbol="${symbol}"] button.put-back`)
        ?? box.querySelector<HTMLElement>('tbody[data-part="later"] button.fold') ?? box.querySelector<HTMLElement>('.sep-title'));
  }

  /**
   * The page asking about the buy by itself: first what the server keeps for this buy now (another window may have
   * asked since this one looked), and only when there is neither an answer nor a question under way is it asked.
   * `fingerprint`: the buy the page means to ask about; another buy shown by now is not asked in its place. `told`
   * hears how it went: how the server took the question, "answered" when none was needed, "gone" when the buy shown
   * is another one.
   */
  askUnlessAnswered(fingerprint?: string, told?: (step: AiStep | 'answered' | 'gone') => void): void {
    const request = this.aiRequestNow, shown = this.shownId;
    if (!request || !shown || (fingerprint !== undefined && request.fingerprint !== fingerprint)) {
      told?.('gone');
      return;
    }
    this.moveAi.look(shown, request.fingerprint).subscribe(state => {
      if (this.aiRequestNow?.fingerprint !== request.fingerprint || this.shownId !== shown) {
        told?.('gone');   // another buy is shown by now: its own turn comes
      } else if (state && (state.state === 'done' || state.state === 'asking')) {
        this.takeAi(state, shown, request.fingerprint);
        told?.('answered');
      } else {
        this.askAi(told);
      }
    });
  }

  /** The account a part of the additions is about. */
  accountOf(section: TableSection): AccountView | undefined {
    return this.view?.accounts.find(a => a.id === section.account);
  }

  /** How a purchase or a sale is told to the page, under the table. */
  readonly howToRecord = 'Bought or sold? Open the row of the stock: "What you own of it" records it. A stock you do not hold yet: "Bought…" in its row. ' +
    'Nothing is bought or sold here.';

  /** A stock whose quote did not load is left out of the totals: said in sight. */
  get unpricedText(): string {
    const symbols = this.ownView?.summary.unpriced ?? [];
    if (this.unvalued && symbols.length > 1) {
      return `No price for any of your ${symbols.length} stocks, so nothing here is valued.`;
    }
    return symbols.length ? `No price for ${symbols.join(', ')}: the quote did not load, so it is left out of the totals.` : '';
  }

  /** "Skip the table": the keyboard goes on to the notes under it. */
  override skipRows(event: Event): void {
    event.preventDefault();
    const after = this.box.nativeElement.querySelector<HTMLElement>('.note.how');
    after?.focus({preventScroll: true});
    after?.scrollIntoView?.({block: 'nearest'});
  }

  readonly bySection = (_: number, section: TableSection) => section.key;
  readonly byRow = (_: number, row: TableRow) => row.key;
  readonly byKey = (_: number, it: { key: string }) => it.key;
}
