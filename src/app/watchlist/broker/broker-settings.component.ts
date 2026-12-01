import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {BrokerSettings} from "./broker.service";

/**
 * The owner's switch and limits for orders at Alpaca, among the settings of the portfolio "Alpaca (practice)": trading
 * on or off, the most one buy may cost and the most the buys of one day may cost. The limits are on what is spent:
 * a sale is not held to them. Turning trading on also names Alpaca's practice account as the broker.
 * It shows and hands on; the server keeps the settings and checks every order against them (tools/broker/rails.js).
 */
@Component({
  selector: "app-broker-settings",
  standalone: true,
  imports: [NgIf, MatTooltipModule, TipOnFocusDirective],
  templateUrl: "./broker-settings.component.html",
  styleUrls: ["./broker-settings.component.scss"],
})
export class BrokerSettingsComponent {
  @Input() settings?: BrokerSettings;
  /** Named `changed`, not `change`: the fields' own DOM "change" events bubble up to this element and would arrive as well. */
  @Output() changed = new EventEmitter<Partial<BrokerSettings>>();

  readonly tradingTip = 'While this is off, no order can be placed. Turned on, an order is still placed only by your "Confirm order".';
  readonly orderTip = 'The most one buy may cost. A sale is not held to it.';
  readonly dayTip = 'The most all the buys of one day may cost together. Sales do not count.';

  setTrading(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.changed.emit(on ? {enabled: true, mode: 'alpaca-paper'} : {enabled: false});
  }

  /** A limit typed: sent when it is an amount above zero; otherwise the field goes back to the limit in force. */
  setLimit(key: 'maxOrderDollars' | 'maxDayDollars', field: HTMLInputElement): void {
    const dollars = Number(field.value);
    if (field.value.trim() !== '' && Number.isFinite(dollars) && dollars > 0) {
      this.changed.emit({[key]: dollars});
    } else {
      field.value = String(this.settings?.[key] ?? '');
    }
  }
}
