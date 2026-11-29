import {Component, Input} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Signal, SignalVerdict} from "../../signal";

/** Why a row has no verdict: a fund, a company too young for the tested rule, or no earnings data. */
export type NoVerdict = 'fund' | 'too-new' | 'no-data';

export const VERDICT_CLASS: Record<SignalVerdict, string> = {
  'DIP BUY': 'dip',
  'WATCH': 'watch',
  'PASS': 'pass',
};

/**
 * A stock without a mark carries the name the legend and its own details give it, "NO MARK", and beside it, quieter,
 * why (as the drop stands beside a mark). The pill used to say the reason alone ("FUND", "TOO NEW"): a review
 * counted that as a second and a third name for what the legend calls "no mark".
 */
export const NO_MARK = 'NO MARK';

const NO_VERDICT: Record<NoVerdict, { label: string, text: string }> = {
  'fund': {label: 'fund', text: "Funds have no profit of their own, so the mark, which rests on a company's growth, does not apply."},
  'too-new': {
    label: 'too new',
    text: 'Too young for the tested rule, which needs 8 reported quarters and a year of prices. No mark rather than an untested one.',
  },
  'no-data': {label: 'no data', text: "The history of the company's results is missing or incomplete at the data source, so there is no mark."},
};

/** The verdict pill. The full reasoning opens under the row; the hover text is only the one-line answer. */
@Component({
  selector: "app-signal-cell",
  standalone: true,
  imports: [NgIf, MatTooltipModule],
  templateUrl: "./signal-cell.component.html",
  styleUrls: ["./signal-cell.component.scss"]
})
export class SignalCellComponent {
  @Input() signal: Signal = null;
  @Input() noVerdict: NoVerdict = 'no-data';
  /** For a DIP BUY that is losing money, its own bad case as its details count it; empty otherwise. */
  @Input() losing = '';

  get verdictClass(): string {
    return this.signal ? VERDICT_CLASS[this.signal.verdict] : 'none';
  }

  readonly noMark = NO_MARK;

  /** Why the stock has no mark, in a word or two beside "NO MARK". */
  get noVerdictLabel(): string {
    return NO_VERDICT[this.noVerdict].label;
  }

  get dipText(): string {
    const below = this.signal?.belowHigh;
    return below === undefined || below < 1 ? '' : `−${below.toFixed(0)}%`;
  }

  get tooltip(): string {
    if (!this.signal) {
      return NO_VERDICT[this.noVerdict].text;
    }
    return [
      `${this.signal.verdict}: ${this.signal.headline}`,
      this.losing,
      // "The company reports its results within 2 weeks: the price may swing and the growth numbers will change." stood
      // here: the row's own "Next results" cell says it in orange with how soon, and its heading what it means for the
      // price (a review of the page's words, 2026-11-28: 68 words under such a DIP BUY).
      // "Open the row for the evidence, the risks and the context." stood here in every row, where the row's arrow
      // says as much (a review of the page's words, 2026-11-28, counted 65 to 83 words under every DIP BUY).
    ].filter(it => !!it).join('\n\n');
  }
}
