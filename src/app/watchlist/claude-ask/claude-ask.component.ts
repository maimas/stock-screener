import {Component, Input, OnChanges, OnDestroy, OnInit} from "@angular/core";
import {NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {finalize, forkJoin, Observable, of, Subscription} from "rxjs";
import {Stock} from "../../api/microsoft-money.service";
import {
  ASK_BUSY, ASK_BUTTON, ASK_FAILED, ASK_TIP, ASKING, compareFailureText, RESTART_TIP, COMPARING, shortDay, viewFailureText, ViewRequest, ViewsState,
} from "../claude-view";
import {groupsFor, requestFor} from "../claude-groups";
import {ClaudeViewService, isRefusal, ViewRefusal} from "../claude-view.service";
import {biggestDropSinceHigh, isoDay} from "../drop-news";
import {ReadingAbout, ReadingState} from "../reading";
import {ReadingService} from "../reading.service";
import {NO_GROUPS, TiedGroups} from "../tied-groups";
import {TipOnFocusDirective} from "../tip-on-focus.directive";

/** As many stocks as the server takes in one list (tools/claude/claude-view.js). */
export const MOST_AT_ONCE = 10;

const REFUSED: Record<ViewRefusal['refused'], string> = {
  'busy': ASK_BUSY,
  'not-installed': viewFailureText('not-installed'),
  'failed': ASK_FAILED,
};

/**
 * The one button above a list of the Watchlist: "Ask AI about these 5". It has the Claude Code on this computer
 * give its view of every stock of the list (the column "AI · not tested"), one stock after the other, and says
 * how far it is while the rows fill in.
 *
 * What is sent about a stock is its figures as its details show them, and what kind of news a reading of its biggest
 * fall found if one is kept. Nothing about what is owned. A list of more than ten stocks is asked about ten at a
 * time: those never asked about first, then those asked longest ago, so a second press does the rest.
 *
 * With the list go the groups its stocks are in (the letters of the "Group" column: stocks that moved closely
 * together), each with its stocks that are in any of the reader's own lists. After the stocks, Claude compares each
 * such group and puts up to three of its stocks in the order it would buy them; the button then says "Comparing group A" after the three dots.
 *
 * Without Claude Code this adds nothing and the page is as it was.
 */
@Component({
  selector: "app-claude-ask",
  standalone: true,
  imports: [NgIf, MatTooltipModule, TipOnFocusDirective],
  template: `
    <ng-container *ngIf="available && stocks.length">
      <button type="button" class="link-button ask-claude" [disabled]="mine || sending" appTipOnFocus [matTooltip]="tip"
              matTooltipClass="multiline-tooltip" (click)="ask()"><span class="ai-dots" *ngIf="mine" aria-hidden="true"></span>{{ label }}</button>
      <span class="asked" *ngIf="asked">{{ asked }}</span>
      <span class="ask-note" role="status" [class.failed]="!!note && noteIsTrouble" [matTooltip]="noteTip" matTooltipClass="multiline-tooltip"
            [attr.tabindex]="noteTip ? 0 : null">{{ note || groupNote }}</span>
    </ng-container>`,
  styles: [`
    :host { display: inline-flex; align-items: baseline; gap: 8px; white-space: nowrap; }
    /* A link like "Edit list" beside it (the page styles its link-buttons in each part's own stylesheet). */
    .link-button.ask-claude {
      min-height: 28px; margin: 0; padding: 0; border: 0; background: none; font: inherit; font-size: var(--text-data);
      color: var(--link); text-decoration: underline; text-underline-offset: 2px; cursor: pointer;
    }
    .link-button.ask-claude:disabled { color: var(--ink-3); text-decoration: none; cursor: default; }
    /* While this list is asked about: the three dots that take turns, as everywhere the AI is asked. */
    .ask-claude .ai-dots { margin-right: 6px; }
    .asked, .ask-note { font-size: var(--text-meta); color: var(--ink-3); }
    .ask-note:empty { display: none; }
    /* Not in the grey of "asked Nov 20" beside it: a review (2026-11-28) took the failure for a date. */
    .ask-note.failed { color: var(--warn); }
  `]
})
export class ClaudeAskComponent implements OnChanges, OnInit, OnDestroy {
  /** The stocks of the list, as the table shows them. */
  @Input() stocks: Stock[] = [];
  /** Which stocks of the page move together (the lettered groups of the "Group" column). */
  @Input() tied: TiedGroups = NO_GROUPS;

  /**
   * What the button does; with more stocks than it asks about at once, which ones it takes ("the next 10 (of 18)"):
   * "10 of these 18" read like ten the reader had picked (a review, 2026-11-28).
   */
  get tip(): string {
    return this.symbols.length > MOST_AT_ONCE
      ? `${ASK_TIP} Ten at a time, the least recently asked first.` : ASK_TIP;
  }
  available = false;
  /** Why the list was not taken, said beside the button until it is pressed again. */
  note = '';
  /** How to restart the app, at the note that says the app did not answer. */
  get noteTip(): string {
    return this.note === ASK_FAILED ? RESTART_TIP : '';
  }
  /** The note says that the list could not be asked about, not that the AI is busy with another. */
  noteIsTrouble = false;
  /** The list is on its way to the server: a second press before the answer would send it again. */
  sending = false;

  private state: ViewsState = {views: {}, history: {}, failed: {}};
  private watching = new Subscription();
  private work?: Subscription;

  constructor(private views: ClaudeViewService, private readings: ReadingService) {
  }

  ngOnChanges(): void {
    this.views.setTied(this.tied);
  }

  ngOnInit(): void {
    this.views.register(this, () => this.stocks);
    this.views.start();
    this.watching.add(this.views.available().subscribe(available => this.available = available));
    this.watching.add(this.views.state$.subscribe(state => this.state = state));
  }

  ngOnDestroy(): void {
    this.views.unregister(this);
    this.watching.unsubscribe();
    this.work?.unsubscribe();
  }

  private get symbols(): string[] {
    return this.stocks.map(it => it.quote?.symbol ?? '').filter(Boolean);
  }

  /** The list being asked about is this one. */
  get mine(): boolean {
    const queue = this.state.queue, symbols = this.symbols;
    return !!queue && queue.symbols.length > 0 && queue.symbols.every(it => symbols.includes(it));
  }

  get label(): string {
    const queue = this.state.queue;
    if (queue && this.mine) {
      const through = queue.done.length + Object.keys(queue.failed).length;
      return through >= queue.symbols.length && queue.comparing?.length ? COMPARING(queue.comparing[0]) : ASKING(through, queue.symbols.length);
    }
    const count = this.symbols.length;
    return count > MOST_AT_ONCE ? `Ask AI about the next ${MOST_AT_ONCE} (of ${count})` : ASK_BUTTON(count);
  }

  /** Which group of this list's stocks could not be compared the last time, and why; nothing while the list is asked about again. */
  get groupNote(): string {
    const failed = this.state.failedGroups;
    if (!failed || this.mine) {
      return '';
    }
    const letter = this.tied.groups.map(group => group.letter)
      .find(it => it in failed && this.tied.groups.some(group => group.letter === it && group.symbols.some(symbol => this.symbols.includes(symbol))));
    return letter ? compareFailureText(letter, failed[letter]) : '';
  }

/**
   * "asked Nov 20": the newest view among the stocks of this list; "asked about 2 of 3, Nov 20" when not all of them
   * were (review 22, 2026-11-28: "asked Nov 28" stood over a list whose rows were 4 times in 5 "—").
   */
  get asked(): string {
    const days = this.symbols.map(it => this.state.views[it]?.day).filter((day): day is string => !!day).sort();
    if (!days.length) {
      return '';
    }
    const day = shortDay(days[days.length - 1]);
    return days.length < this.symbols.length ? `asked about ${days.length} of ${this.symbols.length}, ${day}` : `asked ${day}`;
  }

  /** The stocks to ask about: all of a list of up to ten; of a longer one, those never asked about, then those asked longest ago. */
  private chosen(): Stock[] {
    const known = this.stocks.filter(it => !!it.quote?.symbol);
    if (known.length <= MOST_AT_ONCE) {
      return known;
    }
    const dayOf = (it: Stock): string => this.state.views[it.quote!.symbol!]?.day ?? '';
    return known.map((stock, at) => ({stock, at})).sort((a, b) => dayOf(a.stock).localeCompare(dayOf(b.stock)) || a.at - b.at)
      .slice(0, MOST_AT_ONCE).map(it => it.stock);
  }

  ask(): void {
    if (this.sending) {
      return;
    }
    this.note = '';
    if (this.state.queue) {
      this.note = this.mine ? '' : ASK_BUSY;
      return;
    }
    const stocks = this.chosen(), now = new Date();
    if (!stocks.length) {
      return;
    }
    // What a reading of the stock's biggest fall found is looked up first: only for a stock that had such a day.
    const kept: Observable<ReadingState>[] = stocks.map(it =>
      biggestDropSinceHigh(it) ? this.readings.state(it.quote!.symbol!) : of<ReadingState>({state: 'none'}));
    this.sending = true;
    this.work?.unsubscribe();
    // and with it what the page knows beside a stock: the state of the market and the daily log.
    this.work = forkJoin([forkJoin(kept), this.views.context()]).subscribe(([states, context]) => {
      const list: ViewRequest[] = stocks.map((stock, at) => requestFor(stock, now, aboutOf(states[at], stock), context));
      // The service follows the list from here; this button only says why a list was not taken.
      this.work = this.views.askAbout(list, groupsFor(list, this.tied, this.views.listed(), now, context)).pipe(finalize(() => this.sending = false)).subscribe(step => {
        this.sending = false;
        if (isRefusal(step)) {
          this.note = REFUSED[step.refused];
          this.noteIsTrouble = step.refused !== 'busy';
        }
      });
    });
  }
}

/** What kind of news the kept reading found, when it is about the very day of the stock's biggest fall. */
function aboutOf(state: ReadingState, stock: Stock): ReadingAbout | undefined {
  const reading = state.state === 'done' ? state.reading : undefined, drop = biggestDropSinceHigh(stock);
  return reading && drop && reading.day === isoDay(drop.date) ? reading.about : undefined;
}
