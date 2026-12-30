import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TAG_HELP} from "../buy-plan/buy-plan-view";
import {uncheckedSentence} from "../whats-new";
import {countText, Holdings, NAMED, namesNote, ResultsCalendar, shareText, tipOf, whenOf} from "./calendar";

/** A stock as the block shows it: one button. */
type Chip = { symbol: string, when: string, tip: string, shares: { text: string, known: boolean }[] };
/** A sentence about stocks that are not among the buttons; `tip` names them all when the sentence does not. */
type Note = { text: string, tip: string };

/** How many stocks stand before "Show all"; one more than that is shown rather than hidden behind a button. */
const SHOWN = 6;

/**
 * "Results in the next 4 weeks": the stocks that report soon, one button each, under "What changed" on the
 * Watchlist. Without a stock to check there is nothing at all. What is due is worked out in `calendar.ts`.
 */
@Component({
  selector: "app-results-calendar",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule],
  templateUrl: "./results-calendar.component.html",
  styleUrls: ["./results-calendar.component.scss"]
})
export class ResultsCalendarComponent {
  /** The stock whose details were asked for. */
  @Output() open = new EventEmitter<string>();
  /** Until the saved portfolios are read, a stock nobody seems to hold may well be held. */
  @Input() holdings: Holdings = 'read';

  /** None until every list has answered once: "Checking your stocks…". */
  @Input() set calendar(calendar: ResultsCalendar | undefined) {
    const {due, later, undated, unchecked} = calendar ?? {due: [], later: [], undated: [], unchecked: []};
    this.checking = !calendar;
    this.chips = due.map(it => ({
      symbol: it.symbol, when: whenOf(it), tip: tipOf(it), shares: it.shares.map(share => ({text: shareText(share), known: !('unknown' in share)})),
    }));
    this.count = countText(due);
    const read = due.length + later.length + undated.length;
    this.some = !calendar || read + unchecked.length > 0;
    this.anyRead = read > 0;
    this.none = read === 0 || due.length > 0 ? '' : undated.length + unchecked.length > 0 ? 'None found among the stocks checked.' : 'None expected.';
    this.notes = [
      {text: uncheckedSentence(unchecked), tip: unchecked.length > NAMED ? `Could not be checked today: ${unchecked.join(', ')}.` : ''},
      {text: namesNote(undated), tip: undated.length > NAMED ? `No next date known: ${undated.join(', ')}.` : ''},
    ].filter(it => !!it.text);
  }

  checking = true;
  /** There is a stock to check, or may be. */
  some = true;
  /** At least one stock has earnings data. */
  anyRead = false;
  chips: Chip[] = [];
  count = '';
  none = '';
  notes: Note[] = [];
  /** "Show all" was chosen: for as long as the page is open. */
  all = false;

  /** What is said of a stock in none of the portfolios. */
  readonly notHeld: Record<Holdings, string> = {read: 'not held', checking: 'checking your holdings…', unread: 'your holdings could not be read'};
  readonly tagTip = TAG_HELP.Context;
  readonly datesTip = 'The day each company is expected to report its quarterly results. The source does not say which dates are confirmed. ' +
    'A share is how much of that portfolio is in the stock, not what you could lose. Funds are not included; companies inside them report too.';

  get canFold(): boolean {
    return this.chips.length > SHOWN + 1;
  }

  get shown(): Chip[] {
    return this.canFold && !this.all ? this.chips.slice(0, SHOWN) : this.chips;
  }

  /** A stock keeps its button, and the keyboard on it, when the prices arrive again. */
  trackBySymbol(_: number, chip: Chip): string {
    return chip.symbol;
  }
}
