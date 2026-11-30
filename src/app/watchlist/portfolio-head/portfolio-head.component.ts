import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatCardModule} from "@angular/material/card";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {MoreComponent} from "../more/more.component";
import {TAG_HELP} from "../buy-plan/buy-plan-view";
import {money} from "../buy-plan/buy-plan";
import {Chip, Figure, HeadView, NOT_KNOWN, Segment, Side} from "./head-view";

/** What the AIs concluded, for the head: the buy's idea, and the reading of the portfolio as it stands. */
export type HeadAi = { text: string, asked?: string, sources?: { title: string, url: string }[] };

export const HEAD_AI_TIP = 'AI · not tested. Its conclusion from what you hold, the tested plan and the Watchlist. ' +
  'The engine re-checks every amount it gives; a figure\'s own tag says what that figure rests on.';
export const HEAD_NOT_ASKED = 'Not asked yet: "Ask the AI" gives its conclusion on what to buy and on what you hold.';

/**
 * The head of the Portfolio view (the owner, 2026-11-29: "clear portfolio visualization, risk highlights, buy and
 * rebalance opportunities - AI native"): what the AI concluded, the risks as chips, and the portfolio drawn as it is
 * today and as it would be after the steps in the box under it, with the figures that say what acting changes.
 * It shows; the steps themselves are in the rows of the box under it. head-view.ts works everything out.
 */
@Component({
  selector: "app-portfolio-head",
  standalone: true,
  imports: [NgIf, NgForOf, MatCardModule, MatTooltipModule, TipOnFocusDirective, MoreComponent],
  templateUrl: "./portfolio-head.component.html",
  styleUrls: ["./portfolio-head.component.scss"],
})
export class PortfolioHeadComponent {
  @Input() view?: HeadView;
  @Input() ai?: HeadAi;
  /** Whether an AI can be asked at all: without one the head does not invite to ask. */
  @Input() canAsk = false;
  @Input() loading = false;
  /** The companies' names, by symbol: where the pointer rests on a part of a bar. */
  @Input() names: Record<string, string> = {};
  /** A chip was chosen: the stock it is about, for a jump to its row. */
  @Output() jump = new EventEmitter<string>();

  readonly tagHelp = TAG_HELP;
  readonly aiTip = HEAD_AI_TIP;
  readonly notAsked = HEAD_NOT_ASKED;
  readonly notKnown = NOT_KNOWN;

  readonly byKey = (_: number, it: { key: string }) => it.key;
  readonly bySymbol = (_: number, it: Segment) => it.symbol;

  get sides(): { name: string, side: Side }[] {
    const v = this.view;
    return !v ? [] : v.changes ? [{name: 'Now', side: v.now}, {name: 'After', side: v.after}] : [{name: 'Now', side: v.now}];
  }

  /** The letters in the bars, once each, with their colour: the key under them. */
  get groups(): { letter: string, index: number }[] {
    const seen = new Map<string, { letter: string, index: number }>();
    [...(this.view?.now.segments ?? []), ...(this.view?.after.segments ?? [])].forEach(s => s.group && seen.set(s.group.letter, s.group));
    return [...seen.values()].sort((a, b) => a.index - b.index);
  }

  segmentClass(s: Segment): string {
    return s.cash ? 'cash' : s.group ? `g${s.group.index}` : 'alone';
  }

  segmentTip(s: Segment): string {
    const name = s.cash ? '' : this.names[s.symbol] ? `${this.names[s.symbol]}\n` : '';
    return `${name}${s.symbol} ${money(s.value)} · ${s.percent.toFixed(1)}% of the portfolio` + (s.group ? ` · group ${s.group.letter}` : '');
  }

  /** A part is named inside the bar only where it has the room. */
  named(s: Segment): boolean {
    return s.percent >= 6;
  }

  barLabel(name: string, side: Side): string {
    return `${name}: ` + side.segments.map(s => `${s.symbol} ${Math.round(s.percent)}%`).join(', ');
  }

  moved(f: Figure): boolean {
    return !!f.now && f.after !== f.now && !!this.view?.changes;
  }

  figureLabel(f: Figure): string {
    return this.moved(f) ? `${f.label}: ${f.now} today, ${f.after} after` : `${f.label}: ${f.now || f.after}`;
  }

  choose(chip: Chip): void {
    if (chip.symbols.length) {
      this.jump.emit(chip.symbols[0]);
    }
  }
}
