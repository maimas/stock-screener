import {Component, Input, OnDestroy, OnInit} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {Subscription} from "rxjs";
import {cellOf, NOT_ASKED_TIP, pickIn, ViewCell, ViewsState} from "../../claude-view";
import {TiedGroups} from "../../tied-groups";
import {ClaudeViewService} from "../../claude-view.service";

/**
 * Claude's view of a stock, in its row: one of three words (BUY SOME, WAIT, AVOID) and a few words of why; the
 * sentence shows where the pointer rests. It is no stop of the Tab key (a review: with it, every row took two, 36 for
 * 18 rows): the row's button is, and the details it opens say the same ("AI view": why, the order, a failed ask).
 *
 * It is Claude's opinion, not a tested mark, and it is not dressed as one, nor louder than one: a quiet word in small
 * letters ("Buy some"), the size of the table's other secondary text, no filled shape, no green or red. The short
 * view of the table ("Key columns") shows the word alone, so its rows stay one line tall.
 *
 * A stock the AI put in its order among those of its group that it compared (the stocks that move together, up to
 * three, best first) says its place and its group, "1st of A", at every width (review 21: "1st" alone read as "the AI's
 * number one"); every compared stock
 * says under the pointer what the order is and why it stands where it does (the owner, 2026-11-28: "I need the AI
 * analisys to grade 3 best ones from a group in order").
 *
 * In the table at the top of the Watchlist ("Dip candidates") the cell has the room of a wide window: there it shows
 * the few words of why under "Key columns" too (the owner: "I want it"), by the class "when-wide" (see the styles).
 */
@Component({
  selector: "app-claude-view-cell",
  standalone: true,
  imports: [NgIf, MatTooltipModule],
  template: `
    <span class="view" *ngIf="cell.word; else none" [class.stale]="cell.stale" [class.failed]="cell.word === 'no answer'"
          [matTooltip]="cell.tip" matTooltipClass="multiline-tooltip">
      <span class="said"><span class="word">{{ word }}</span>
      <!-- The space before each is for what reads the row aloud or copies it: the gap on the screen is the layout's. -->
      <!-- Its place in Claude's order of its group, after a middot ("Wait 1st" was read as "wait first"). Read aloud whole
           ("1st of A"), also where it shows "1st" alone. -->
      <span class="place" *ngIf="cell.place as place" role="img" [attr.aria-label]="place.at + ' ' + place.of"> · {{ place.at }}<span class="place-of"> {{ place.of }}</span></span></span>
      <span class="short" *ngIf="!compact && cell.short"> {{ cell.short }}</span>
      <span class="from" *ngIf="!compact && cell.from"> {{ cell.from }}</span>
    </span>
    <ng-template #none><span class="ai-dots" *ngIf="waiting; else notYet" role="img" aria-label="asking"></span></ng-template>
    <ng-template #notYet><span class="none" [matTooltip]="notAsked">—</span></ng-template>`,
  styles: [`
    /* The word, then its few words of why beside it: one line a cell. */
    .view { display: inline-flex; align-items: baseline; gap: 2px; white-space: pre; }
    /* Quiet, in small letters: capitals, weight and size are the tested mark's, and this is not one. */
    .view { color: var(--ink-2); }
    /* Regular weight (it was 500): a review (2026-11-28) read it as heavy as the tested mark beside it. */
    .word { font-size: var(--text-meta); font-weight: 400; }
    .place { font-size: var(--text-meta); }
    .short, .from { font-size: var(--text-meta); color: var(--ink-3); }
    .view.stale .word, .view.failed .word { font-weight: 400; color: var(--ink-3); }
    /* A word wide, not a letter: a pointer resting on the cell for over a second got nothing (review 24, 2026-11-28). */
    .none { display: inline-block; min-width: 4.6em; color: var(--ink-3); }
    /* In the table at the top of the Watchlist (the page gives its cells the class "when-wide"): the word and the
       place alone until the table's box is 1780px wide, the least at which the page gives this column the room for
       the few words of why (the same figure stands in the page's style sheet, at the column's share). The box
       decides, not a flag, so a window made narrower needs nothing worked out again. */
    :host(.when-wide) { display: block; min-width: 0; }
    :host(.when-wide) .view { display: flex; max-width: 100%; }
    :host(.when-wide) .said, :host(.when-wide) .from { flex: none; }
    /* A reason longer than its column is cut with "…": the sentence is under the pointer. */
    :host(.when-wide) .short { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    @container (max-width: 1779px) {
      :host(.when-wide) .short, :host(.when-wide) .from { display: none; }
    }
    /* Where the reason follows the word, the word has a slot as wide as "Buy some", so the reasons start in one line
       down the column and the words can be read down it (a review, 2026-11-28). The slot holds the word and its place
       together: review 22 found "Wait", a gap, then "· 1st of C" at the start of the reason, its middot hanging. */
    @container (min-width: 1780px) {
      :host(.when-wide) .said { min-width: 4.6em; }
    }
  `]
})
export class ClaudeViewCellComponent implements OnInit, OnDestroy {
  @Input() symbol = '';
  readonly notAsked = NOT_ASKED_TIP;
  /**
   * No longer used: the AI's view says nothing about what is held (the owner: "watchilist and portfolio should not be
   * tied together"). Still taken, because the table's template hands it in; it goes with that binding.
   */
  @Input() held = false;
  /** YYYY-MM-DD */
  @Input() today = '';
  /** The short view of the table: the word alone. */
  @Input() compact = false;

  private state: ViewsState = {views: {}, history: {}, failed: {}};
  private watching?: Subscription;
  private made?: { state: ViewsState, symbol: string, today: string, held: boolean, tied: TiedGroups, cell: ViewCell };

  constructor(private views: ClaudeViewService) {
  }

  ngOnInit(): void {
    this.views.start();
    this.watching = this.views.state$.subscribe(state => this.state = state);
  }

  ngOnDestroy(): void {
    this.watching?.unsubscribe();
  }

  /** Claude's word as the row says it: "Buy some", "Wait", "Avoid", "No answer". */
  get word(): string {
    const said = this.cell.word;
    return said.charAt(0).toUpperCase() + said.slice(1).toLowerCase();
  }

  /**
   * What the row shows. Worked out once for what is known (what the server said, the stock, the day, the page's
   * groups today), not on every look: the template reads it some ten times a pass, in every row of every list.
   */
  get cell(): ViewCell {
    const tied = this.views.tied();
    const made = this.made;
    if (!made || made.state !== this.state || made.symbol !== this.symbol || made.today !== this.today || made.held !== this.held
      || made.tied !== tied) {
      const cell = cellOf(this.state.views[this.symbol], this.today, this.held, this.state.failed[this.symbol],
        pickIn(this.symbol, this.state, this.today, tied));
      this.made = {state: this.state, symbol: this.symbol, today: this.today, held: this.held, tied, cell};
    }
    return this.made!.cell;
  }

  /** The stock is in the list being asked about and its answer is not there yet. */
  get waiting(): boolean {
    const queue = this.state.queue;
    return !!queue && queue.symbols.includes(this.symbol) && !queue.done.includes(this.symbol) && !(this.symbol in queue.failed);
  }
}
