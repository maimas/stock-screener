import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {shortDate, uncheckedSentence} from "../whats-new";
import {pricesWords, tipOf, WhatChanged, wordsOf} from "./changes";

/** A stock as the block shows it: one button. */
type Chip = { symbol: string, words: string, tip: string };

/** How many stocks stand before "Show all"; one more than that is shown rather than hidden behind a button. */
const SHOWN = 6;

/**
 * "What changed": the stocks that changed since the last logged day, one button each, at the top of the Watchlist.
 * On a day without a change there is nothing at all: no heading, no gap. What counts is worked out in `changes.ts`.
 */
@Component({
  selector: "app-what-changed",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule],
  templateUrl: "./what-changed.component.html",
  styleUrls: ["./what-changed.component.scss"]
})
export class WhatChangedComponent {
  /** The stock whose details were asked for. */
  @Output() open = new EventEmitter<string>();

  @Input() set changes(changes: WhatChanged | undefined) {
    this.chips = (changes?.stocks ?? []).map(it => ({symbol: it.symbol, words: wordsOf(it), tip: tipOf(it)}));
    this.days = changes ? [`since ${shortDate(changes.since)}`, pricesWords(changes)].filter(Boolean).join(', ') : '';
    this.unchecked = uncheckedSentence(changes?.unchecked ?? []);
  }

  chips: Chip[] = [];
  days = '';
  unchecked = '';
  /** "Show all" was chosen: for as long as the page is open. */
  all = false;

  readonly daysTip = 'Compared with the daily log this app keeps, as logged that day. Facts, not a tested signal.';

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
