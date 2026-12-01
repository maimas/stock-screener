import {Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {FormsModule} from "@angular/forms";
import {MatButtonModule} from "@angular/material/button";
import {FocusWhenShownDirective} from "../focus-when-shown.directive";
import {money} from "../format";
import {BrokerService, Preview} from "./broker.service";

/**
 * An order at Alpaca, prepared under a row of the Portfolio table for the owner's confirmation: how many whole shares
 * the row's amount comes to at the latest price, the price limit, what it costs, and whether the owner's limits allow
 * it. Both numbers can be changed; every change asks the server again. Nothing is placed until "Confirm order" is
 * pressed, and that sends the token of the last answer once: the server takes a token only once.
 */
@Component({
  selector: "app-broker-order",
  standalone: true,
  // FormsModule: it is what makes the form's (ngSubmit) fire and keeps the browser from sending the form itself.
  imports: [NgIf, NgForOf, FormsModule, MatButtonModule, FocusWhenShownDirective],
  templateUrl: "./broker-order.component.html",
  styleUrls: ["./broker-order.component.scss"],
})
export class BrokerOrderComponent implements OnInit, OnChanges {
  @Input() symbol = '';
  @Input() side: 'buy' | 'sell' = 'buy';
  /** The amount in force for the row: the dollars in use for a buy, what the plan frees for a sale. */
  @Input() dollars = 0;
  /** The latest price: what the shares are worked out from, and where the price limit starts. */
  @Input() price = 0;
  /** For a sale: the shares held. A sale never asks for more. */
  @Input() held?: number;
  @Input() account = 'Alpaca (practice)';
  /** The order was placed (true). */
  @Output() done = new EventEmitter<boolean>();
  @Output() cancel = new EventEmitter<void>();
  /** No answer came for an order that was sent: it may be at Alpaca. The page should copy the account and look. */
  @Output() unsure = new EventEmitter<void>();
  /** The order is on its way (true) or its answer came (false): the panel must not be closed in between. */
  @Output() sendingChange = new EventEmitter<boolean>();

  /** What stands in the two fields, as typed. */
  sharesText = '';
  limitText = '';
  /** The answer to the last question asked; none while it is on its way or nothing could be asked. */
  preview?: Preview;
  /** A preview is on its way. */
  pending = false;
  /** The order was sent and Alpaca has not answered yet. */
  sending = false;
  /** What became of the order. */
  said = '';
  /** The last order sent got no answer: nothing more is offered until the owner changes a number. */
  private unknown = false;
  private asked = 0;
  /** The owner changed a number: the fields are theirs from then on. */
  private touched = false;

  constructor(private readonly broker: BrokerService) {
  }

  ngOnInit(): void {
    this.fill();
  }

  /**
   * The row's amount or the price changed while the panel is open (another amount typed in the row, "use it", a reload
   * of the prices): the two fields follow, unless the owner has changed one or an order is on its way. They kept what
   * the panel opened with, under a line that worked the shares out from the new numbers (an audit, 2026-12-01).
   */
  ngOnChanges(changes: SimpleChanges): void {
    const moved = ['dollars', 'price', 'held'].some(name => changes[name] && !changes[name].firstChange);
    if (moved && !this.touched && !this.sending) {
      this.said = '';
      this.fill();
    }
  }

  private fill(): void {
    this.sharesText = String(this.startShares);
    this.limitText = this.price > 0 ? this.price.toFixed(2) : '';
    this.ask();
  }

  /**
   * The whole shares the amount comes to at the latest price; for a sale, never more than are held. The row's amount
   * is in whole dollars: a portfolio sized in whole shares shows 19 shares at $152.55 as "$2,898" ($2,898.45), and
   * those are 19 shares, not the 18 that $2,898.00 buys. So an amount within half a dollar of a share is that share.
   */
  private get wholeShares(): number {
    return this.price > 0 ? Math.max(0, Math.floor((this.dollars + 0.5) / this.price + 1e-9)) : 0;
  }

  private get mostHeld(): number | undefined {
    return this.side === 'sell' ? Math.max(0, Math.floor((this.held ?? 0) + 1e-9)) : undefined;
  }

  private get startShares(): number {
    return this.mostHeld === undefined ? this.wholeShares : Math.min(this.wholeShares, this.mostHeld);
  }

  get shares(): number {
    return Number(this.sharesText);
  }

  get limit(): number {
    return Number(this.limitText);
  }

  get what(): string {
    return `${this.side === 'buy' ? 'Buy' : 'Sell'} ${this.symbol} at ${this.account}`;
  }

  /** Where the shares come from: "$700 in use ÷ $300.00 = 2 whole shares; $100 left over". */
  get sharesLine(): string {
    const whole = this.wholeShares, source = this.side === 'buy' ? 'in use' : 'the plan frees';
    const sum = `${money(this.dollars)} ${source} ÷ $${this.price.toFixed(2)} = ${whole} whole ${whole === 1 ? 'share' : 'shares'}`;
    if (this.mostHeld !== undefined && whole > this.mostHeld) {
      return `${sum}; you hold ${this.mostHeld}`;
    }
    const over = Math.round(this.dollars - whole * this.price);
    return over >= 1 ? `${sum}; ${money(over)} left over` : sum;
  }

  /** What is wrong with what is typed, or that the amount buys no share; nothing when a preview can be asked for. */
  get problem(): string {
    if (this.startShares === 0 && this.sharesText === '0') {
      return this.mostHeld === 0 ? `You hold no whole share of ${this.symbol}.` : `${money(this.dollars)} is less than one share at $${this.price.toFixed(2)}.`;
    }
    if (!Number.isInteger(this.shares) || this.shares <= 0) {
      return 'Enter a whole number of shares above 0.';
    }
    if (this.mostHeld !== undefined && this.shares > this.mostHeld) {
      return `You hold ${this.mostHeld} ${this.mostHeld === 1 ? 'share' : 'shares'}: enter ${this.mostHeld} or fewer.`;
    }
    return Number.isFinite(this.limit) && this.limit > 0 ? '' : 'Enter a price above 0.';
  }

  get costText(): string {
    // At the price as it is sent: to the cent. (A limit typed as 300.004 showed "$600.01" for an order of $600.00.)
    const dollars = (this.shares * Math.round(this.limit * 100) / 100).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    return this.problem ? '' : `${this.side === 'buy' ? 'Cost' : 'Sale'} $${dollars}`;
  }

  /** Beside the cost: what is wrong, or that the limits allow the order. The limits' own reasons stand under it. */
  get limitsLine(): string {
    return this.problem || (this.preview?.allowed ? 'within your limits' : '');
  }

  get reasons(): string[] {
    return this.problem || !this.preview || this.preview.allowed ? [] : this.preview.reasons;
  }

  /** "Confirm order" is there while an order can be placed or its preview is on its way; never for a refused one. */
  get showConfirm(): boolean {
    return !this.problem && !this.unknown && (this.pending || this.sending || !!this.preview?.allowed);
  }

  get canConfirm(): boolean {
    return !this.problem && !this.pending && !this.sending && !!this.preview?.allowed && !!this.preview.token;
  }

  typed(field: 'shares' | 'limit', value: string): void {
    this.touched = true;
    if (field === 'shares') {
      this.sharesText = value.trim();
    } else {
      this.limitText = value.trim();
    }
    this.said = '';
    this.unknown = false;
    this.ask();
  }

  /** Escape closes the panel, but not while an order is on its way: its answer would have nowhere to arrive. */
  escape(): void {
    if (!this.sending) {
      this.cancel.emit();
    }
  }

  /** Asks whether the limits allow the order as it stands. Only the answer to the last question counts. */
  private ask(): void {
    const mine = ++this.asked;
    this.preview = undefined;
    this.pending = false;
    if (this.problem) {
      return;
    }
    this.pending = true;
    this.broker.preview({symbol: this.symbol, side: this.side, qty: this.shares, limitPrice: this.limit}).subscribe(answer => {
      if (mine === this.asked) {
        this.preview = answer;
        this.pending = false;
      }
    });
  }

  /** The owner's "Confirm order": the one place an order is sent from. Its token is used once. */
  confirm(): void {
    const token = this.preview?.token;
    if (!this.canConfirm || !token) {
      return;
    }
    this.sending = true;
    this.sendingChange.emit(true);
    this.broker.place(token).subscribe(answer => {
      this.sending = false;
      this.sendingChange.emit(false);
      if (answer.placed) {
        this.said = 'Sent to Alpaca.';
        this.done.emit(true);
      } else if (answer.unknown) {
        // Not a refusal: the order may be at Alpaca. Nothing is offered again by itself; the page looks at the account.
        this.preview = undefined;
        this.unknown = true;
        this.said = 'The app does not know whether Alpaca took the order. Look at what is waiting before you order again.';
        this.unsure.emit();
      } else {
        this.ask();                                  // refused for certain, and the token is used up
        this.said = answer.byApp ? `The order was not sent: ${answer.reason ?? 'no reason given'}`
          : `Alpaca did not take the order: ${answer.reason ?? 'no reason given'}`;
      }
    });
  }
}
