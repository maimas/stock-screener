import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {Recommendation, SizingInput} from "../recommendations";
import {caseOf, StockCase} from "../case-against";
import {NO_GROUPS, TiedGroups} from "../tied-groups";
import {MoreComponent} from "../more/more.component";
import {OrderPlaceComponent} from "../order-place/order-place.component";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {ariaSortOf, directionIn, inOrders, ordersAfterClick, RowOrder} from "../row-order";
import {buildBuyPlan, BuyPlan, BuyPlanInput, evaluateAmounts} from "./buy-plan";
import {BuyPlanView, PickRow, TAG_HELP, viewOf} from "./buy-plan-view";
import {DEFAULT_BUDGET_PERCENT, planInputFor} from "./plan-input";

type Column = 'symbol' | 'group' | 'amount' | 'risk' | 'score' | 'bad' | 'typical' | 'good';
/** The columns a first click orders from the top (A first, or the smallest first). */
const FROM_THE_TOP = new Set<Column>(['symbol', 'group']);

export const BUY_PLAN = 'Buy plan';

/** What the box says about itself, behind its one "How to read this". */
export const BUY_PLAN_ABOUT = 'The plan picks among the stocks marked DIP BUY and sizes them for this portfolio. ' +
  'It scores each stock on how little it moved with what you own (fit), on what the tests found for stocks that swing ' +
  'like it (tested) and on facts no test used (context); it picks the best, counting against a stock each pick already ' +
  'from its tied group, sizes the picks so that each carries the same share of the plan\'s risk, and invests as much ' +
  'as keeps a bad half-year of the plan within your loss budget. Every figure says what it rests on: Tested, Estimate ' +
  '(the tested cases combined by a model), Context (your settings, facts no test used) or AI. Type your own amounts ' +
  'in "Buy" to see their figures; "Back to the plan" undoes them. Nothing here is saved, and the plan is not advice.';

/**
 * The Buy plan: which of the stocks marked DIP BUY to buy for the portfolio shown, how much of each, how much to
 * keep as cash, how a bad half-year of the whole plan looks, and why, for every number (the owner, 2026-11-28:
 * "any result needs to explain the why"). The engine is buy-plan.ts; this box only shows it and lets the owner
 * change the budget, leave a stock out or type their own amounts. Nothing is saved.
 */
@Component({
  selector: "app-buy-plan",
  standalone: true,
  imports: [NgIf, NgForOf, MatCardModule, MatTooltipModule, MoreComponent, OrderPlaceComponent, TipOnFocusDirective],
  templateUrl: "./buy-plan.component.html",
  styleUrls: ["./buy-plan.component.scss"],
})
export class BuyPlanComponent implements OnChanges {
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
  /** A symbol was clicked: its details. */
  @Output() open = new EventEmitter<string>();

  readonly title = BUY_PLAN;
  readonly about = BUY_PLAN_ABOUT;
  readonly tagHelp = TAG_HELP;
  readonly defaultBudget = DEFAULT_BUDGET_PERCENT;

  budgetPercent = DEFAULT_BUDGET_PERCENT;
  leaveOut: string[] = [];
  /** The amounts the owner typed, by symbol; none while they typed nothing. */
  own?: Record<string, number>;
  orders: RowOrder<Column>[] = [];

  plan?: BuyPlan;
  view?: BuyPlanView;
  private input?: BuyPlanInput;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['portfolioId'] && !changes['portfolioId'].firstChange) {
      this.budgetPercent = DEFAULT_BUDGET_PERCENT;
      this.leaveOut = [];
      this.own = undefined;
    }
    this.work();
  }

  /** The rows in the order shown: the plan's (best score first), or by the column clicked. */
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

  get hasGroups(): boolean {
    return (this.view?.rows ?? []).some(row => !!row.group);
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

  setBudget(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.budgetPercent = Number.isFinite(value) && value > 0 ? Math.min(50, value) : DEFAULT_BUDGET_PERCENT;
    this.own = undefined;
    this.work();
  }

  /** One of the plan's amounts typed over: every other pick keeps the amount it shows. */
  setAmount(symbol: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    const amounts = this.own ?? Object.fromEntries((this.plan?.picks ?? []).map(p => [p.symbol, p.amount]));
    this.own = {...amounts, [symbol]: Number.isFinite(value) && value >= 0 ? Math.round(value) : 0};
    this.work();
  }

  backToPlan(): void {
    this.own = undefined;
    this.work();
  }

  leave(symbol: string): void {
    this.leaveOut = [...this.leaveOut, symbol];
    this.own = undefined;
    this.work();
  }

  putBack(symbol: string): void {
    this.leaveOut = this.leaveOut.filter(it => it !== symbol);
    this.work();
  }

  isLeftByOwner(symbol: string): boolean {
    return this.leaveOut.includes(symbol);
  }

  private work(): void {
    if (this.loading || !this.sizing) {
      this.plan = this.view = this.input = undefined;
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
    this.input = planInputFor({
      sizing: this.sizing, cash: this.cash, keep: this.keep, recommendations: this.recommendations,
      stocks: this.stocks, cases, tied: this.tied, budgetPercent: this.budgetPercent, leaveOut: this.leaveOut,
    });
    this.plan = buildBuyPlan(this.input);
    const own = this.own ? {amounts: this.own, mix: evaluateAmounts(this.input, this.own)} : undefined;
    this.view = viewOf(this.plan, own);
  }
}
