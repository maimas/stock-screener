import {Component, Input} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatIconModule} from "@angular/material/icon";
import {MatTooltipModule} from "@angular/material/tooltip";
import {GROWTH_EPS_PERCENT, GROWTH_REVENUE_PERCENT, GrowthOutlook, MIN_REPORTED_QUARTERS, salesOnly} from "../../signal";

/** "Growing" as the cell shows it: the two figures, and whether the company is losing money. */
export type GrowthCell = GrowthOutlook & { losing?: boolean };

/** Said in the hover of a company losing money (a net loss in its latest yearly report). */
const LOSS_LINE = 'Losing money: a net loss in its latest yearly report. In a test, DIPs losing money had a worse bad case; ' +
  'their details count it so.';

/**
 * The two numbers the Signal's "growing" test uses. The one that passes its threshold gets a tick,
 * so the verdict can be read without hovering. For a company too young for the tested rule the numbers
 * are shown plain: they are context, not a verdict input. A company losing money says so after the two, in red.
 */
@Component({
  selector: "app-growth-cell",
  standalone: true,
  imports: [NgIf, MatIconModule, MatTooltipModule],
  template: `
    <div class="container" [class.untested]="growth && !growth.tested" [matTooltip]="tooltip" matTooltipClass="multiline-tooltip">
      <ng-container *ngIf="growth; else noData">
        <div class="line" [class.pass]="epsPass">
          <span class="key">Profit</span>{{ show(growth.epsOutlook, epsBar) }}<mat-icon *ngIf="epsPass" class="check" aria-hidden="false" aria-label="passes">check</mat-icon>
        </div>
        <div class="line" [class.pass]="revPass">
          <span class="key">Sales</span>{{ show(growth.revenueGrowth, salesBar) }}<mat-icon *ngIf="revPass" class="check" aria-hidden="false" aria-label="passes">check</mat-icon>
        </div>
        <span class="losing" *ngIf="losing">losing money</span>
      </ng-container>
      <ng-template #noData><span class="no-data">—</span></ng-template>
    </div>`,
  styles: [`
    /* The two figures stand side by side: one line a cell, so a row of a list is one line tall. */
    .container { display: flex; gap: 12px; min-width: 100px; white-space: nowrap; font-size: var(--text-meta); color: var(--ink-2); line-height: 1.5; }
    .key { margin-right: 6px; font-size: var(--text-meta); font-weight: 400; color: var(--ink-3); }
    .line { display: flex; align-items: center; }
    .line.pass { color: var(--gain); font-weight: 600; }
    .check { width: 14px; height: 14px; margin-left: 3px; font-size: 14px; }
    .untested { color: var(--ink-3); }
    .no-data { color: var(--ink-3); }
    /* A company losing money, in the words of its details and in the colour of a loss: after the two figures, as a
       fact of its own. Reviews (2026-11-28) found "+NN%" with a tick on loss-makers and nothing else, then
       "Profit +NN% loss" read as a riddle. */
    .losing { color: var(--loss); font-weight: 500; }
  `]
})
export class GrowthCellComponent {
  @Input() growth?: GrowthCell;

  /** A net loss in its latest yearly report: "losing money" after the two figures. */
  get losing(): boolean {
    return !!this.growth?.losing;
  }

  get epsPass(): boolean {
    return !!this.growth?.tested && (this.growth.epsOutlook ?? -Infinity) >= GROWTH_EPS_PERCENT;
  }

  get revPass(): boolean {
    return !!this.growth?.tested && (this.growth.revenueGrowth ?? -Infinity) >= GROWTH_REVENUE_PERCENT;
  }

  readonly epsBar = GROWTH_EPS_PERCENT;
  readonly salesBar = GROWTH_REVENUE_PERCENT;

  /**
   * A figure in whole percent, as "Could add" writes it (the owner asked for less in the tables' cells: "+379.3%"
   * said no more than "+379%"). With a tenth only where the whole number would reach the bar the figure is under
   * ("+9.6%", not a "+10%" without the tick that +10% gets).
   */
  show(value: number | undefined, bar: number): string {
    if (value === undefined) {
      return '—';
    }
    const whole = Math.round(value);
    const text = whole >= bar && value < bar ? value.toFixed(1) : String(whole === 0 ? 0 : whole);
    return `${Number(text) > 0 ? '+' : ''}${text.replace('-', '−')}%`;
  }

  get tooltip(): string {
    if (!this.growth) {
      return 'No history of results to work the growth out from.';
    }
    if (!this.growth.tested) {
      return `Context only. The tested rule needs ${MIN_REPORTED_QUARTERS} reported quarters and a year of prices, and this ` +
        'company has less, so these growth figures give no verdict.';
    }
    // The row's own figures, each with its bar, and what they make of the company. How each is worked out is said
    // once, at the column's heading and in a stock's details: it stood here in every row, 59 words (a review of the
    // page's words, 2026-11-28).
    const figure = (value?: number) => typeof value === 'number' && Number.isFinite(value)
      ? `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(1)}%` : 'not known';
    const verdict = salesOnly(this.growth) ? 'its sales grow and its profit falls; one of the two is enough for DIP and WATCH'
      : this.growth.growing ? 'growing, as DIP and WATCH need' : 'not growing, so the mark is PASS';
    return [
      `Profit per share ${figure(this.growth.epsOutlook)} (passes at ${GROWTH_EPS_PERCENT}%), ` +
      `sales ${figure(this.growth.revenueGrowth)} (passes at ${GROWTH_REVENUE_PERCENT}%): ${verdict}.`,
      ...(this.growth.losing ? ['', LOSS_LINE] : []),
    ].join('\n');
  }
}
