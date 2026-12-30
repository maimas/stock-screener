import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {Sale, SaleRow, saleRows, salesTotal} from "../sales";
import {priceText, shareCount, signedMoney, signedPercent} from "../format";

/**
 * "What you sold": the recorded sales of the portfolio shown, with what each one made or lost. Closed it is one line
 * (how many, and the result of all of them); opened, a row a sale. It says what happened and judges nothing. Without
 * a sale there is no box.
 */
@Component({
  selector: "app-sold-list",
  standalone: true,
  imports: [NgForOf, NgIf],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./sold-list.component.html",
  styleUrls: ["./sold-list.component.scss"]
})
export class SoldListComponent {
  rows: SaleRow[] = [];
  /** "3 sales, 2 of them at a gain": what stands beside the result of all of them. */
  counted = '';
  result = '';
  total = 0;

  @Input() set sales(sales: readonly Sale[] | undefined) {
    this.rows = saleRows(sales ?? []);
    const all = salesTotal(sales ?? []);
    this.total = all?.result ?? 0;
    this.result = all ? `${signedMoney(all.result)} (${signedPercent(all.resultPercent)})` : '';
    this.counted = !all ? '' : all.count === 1 ? '1 sale' : `${all.count} sales, ${all.up} of them at a gain`;
  }

  /** The company behind each symbol, for the pointer. */
  @Input() names: Record<string, string> = {};
  /** The place of the record to take out, in the portfolio's list. */
  @Output() remove = new EventEmitter<number>();

  readonly price = priceText;
  readonly dollars = signedMoney;
  readonly percent = signedPercent;

  shares(row: SaleRow): string {
    return `${shareCount(row.sale.shares)} share${row.sale.shares === 1 ? '' : 's'}`;
  }

  held(row: SaleRow): string {
    return row.daysHeld === undefined ? '—' : `${row.daysHeld} day${row.daysHeld === 1 ? '' : 's'}`;
  }

  day(day: string): string {
    return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  }

  trackByIndex(_: number, row: SaleRow): number {
    return row.index;
  }
}
