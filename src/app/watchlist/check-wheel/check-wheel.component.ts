import {ChangeDetectionStrategy, Component, Input, OnChanges} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Stock} from "../../api/microsoft-money.service";
import {cellPath, labelOf, RESULT_WORDS, RING, Wheel, wheelOf, wheelSummary} from "./wheel";

/** A different id for the stripes of each wheel on the page: an id names one element of the document. */
let nextId = 0;

/**
 * A stock's check wheel (wheel.ts): the investor checklists' checks, a cell each, in wedges by theme.
 *
 *     <app-check-wheel [stock]="stock"></app-check-wheel>                      in a stock's details, named wedges
 *     <app-check-wheel [stock]="stock" [symbol]="'ACME'" small></app-check-wheel>   side by side, one keyboard stop
 *
 * Full size, each wedge is a stop of the keyboard and says its checks at the pointer and to a screen reader. Small,
 * the wheel is one stop that says the count of each wedge; the wedges still say their checks at the pointer. Nothing
 * is drawn for a stock no check could be made for.
 */
@Component({
  selector: "app-check-wheel",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIf, NgForOf, MatTooltipModule],
  templateUrl: "./check-wheel.component.html",
  styleUrls: ["./check-wheel.component.scss"],
})
export class CheckWheelComponent implements OnChanges {
  @Input() stock?: Stock;
  /** The stock's symbol: in the middle of a small wheel, and in what it says to a screen reader. */
  @Input() symbol = '';
  /** Side by side with others: no names around it, one stop of the keyboard. */
  @Input() set small(value: boolean | '') {
    this.isSmall = value === '' || value;
  }

  isSmall = false;
  wheel?: Wheel;
  readonly stripes = `wheel-stripes-${nextId++}`;
  readonly words = RESULT_WORDS;
  readonly ring = RING;

  ngOnChanges(): void {
    this.wheel = wheelOf(this.stock);
  }

  /** Room for the names around a full wheel; a small one is the rings alone. */
  get viewBox(): string {
    return this.isSmall ? '-102 -102 204 204' : '-172 -118 344 236';
  }

  get summary(): string {
    return this.wheel ? wheelSummary(this.symbol || this.stock?.quote?.symbol || 'This stock', this.wheel) : '';
  }

  path(wedge: number, cell: number, cells: number): string {
    return cellPath(wedge, this.wheel!.wedges.length, cell, cells);
  }

  label(wedge: number) {
    return labelOf(wedge, this.wheel!.wedges.length);
  }

  trackByIndex(index: number): number {
    return index;
  }
}
