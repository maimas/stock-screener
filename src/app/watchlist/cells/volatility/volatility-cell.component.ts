import {Component, Input} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {VOLATILITY_GROUPS_NOTE, volatilityNote} from "../../evidence";
import {JUMP_NOTE, jumpNote, PriceJump} from "../../price-jump";

/**
 * How widely the price swings (annualised, from the last year's weekly returns), with the word of its group,
 * "volatile" or "calm", by the figure alone on every row (`swingTier`). The two groups differed in the tests in how
 * often a stock marked DIP BUY fell another 20%; the hover says that. A year that holds a price jump (a share split
 * the data does not adjust for, or a real move of that size) says so in place of the word.
 */
@Component({
  selector: "app-volatility-cell",
  standalone: true,
  imports: [NgIf, MatTooltipModule],
  template: `
    <div class="container" [matTooltip]="tooltip" matTooltipClass="multiline-tooltip">
      <ng-container *ngIf="hasValue; else noData">
        <div class="value" [class.high]="tier === 'high' && !jump">{{ volatility!.toFixed(0) }}%</div>
        <div class="label" *ngIf="jump || tier">{{ jump ? jumpWord : tier === 'high' ? 'volatile' : 'calm' }}</div>
      </ng-container>
      <ng-template #noData><span class="no-data">—</span></ng-template>
    </div>`,
  styles: [`
    /* The figure, then its word ("volatile", "calm") beside it: one line a cell. */
    .container { display: flex; align-items: baseline; gap: 6px; min-width: 56px; white-space: nowrap; }
    .value.high { color: var(--warn); font-weight: 600; }
    .label { font-size: var(--text-meta); color: var(--ink-3); }
    .no-data { color: var(--ink-3); }
  `]
})
export class VolatilityCellComponent {
  @Input() volatility?: number | null;
  /** The group of its figure, when it is in one of the two. */
  @Input() tier?: 'high' | 'low';
  /**
   * A day of its year of prices that moved by a share split's ratio, or beyond any real day: the figure includes it.
   * Pre-registered #12 (FLAG ONLY): the figure stays, without the colour of "volatile", and says "jump".
   */
  @Input() jump?: PriceJump;
  readonly jumpWord = JUMP_NOTE;

  get hasValue(): boolean {
    return typeof this.volatility === 'number' && Number.isFinite(this.volatility);
  }

  get tooltip(): string {
    if (!this.hasValue) {
      return 'Needs about 40 weeks of prices';
    }
    if (this.jump) {
      return jumpNote(this.jump);
    }
    if (this.tier) {
      return volatilityNote(this.tier, this.volatility!);
    }
    return `Swings of about ${this.volatility!.toFixed(0)}% a year (from weekly returns over the past year). ${VOLATILITY_GROUPS_NOTE}`;
  }
}
