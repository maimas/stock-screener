import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TipOnFocusDirective} from "../tip-on-focus.directive";
import {MoreService} from "../more/more.service";
import {TAG_HELP} from "../buy-plan/buy-plan-view";
import {money, signedMoney} from "../buy-plan/buy-plan";
import {Chip, Figure, HeadView, NOT_KNOWN, Segment, Share, ShareKey, shareKeys, sharesOf, Side} from "./head-view";

/** What the AIs concluded, for the head: the buy's idea, and the reading of the portfolio as it stands. */
export type HeadAi = { text: string, asked?: string, sources?: { title: string, url: string }[] };

export const HEAD_AI_TIP = 'AI · not tested. Its conclusion from what you hold, the tested plan and the Watchlist. ' +
  'The engine re-checks every amount it gives; a figure\'s own tag says what that figure rests on.';
export const HEAD_NOT_ASKED = 'Not asked yet: "Ask the AI" gives its conclusion on what to buy and on what you hold.';
/** Under this key the page remembers that the reader opened the AI's sentence, as it does for the explanations. */
export const HEAD_AI_MORE = 'head-ai';

/**
 * The body of the strip at the top of the Portfolio view, under "To do" (the owner, 2026-11-30, of the prototype's
 * layout 1: "I like this one"): what the steps change, as one row of figures; what the AI concluded, on one row; the
 * risks as chips, in a row of their own; and the portfolio drawn as it is today and as it would be after the steps,
 * every stock named, with each group's share beside it.
 * It shows; the steps themselves are in the rows of the box under it. head-view.ts works everything out.
 */
@Component({
  selector: "app-portfolio-head",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule, TipOnFocusDirective],
  templateUrl: "./portfolio-head.component.html",
  styleUrls: ["./portfolio-head.component.scss"],
})
export class PortfolioHeadComponent implements OnDestroy {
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

  /** The AI's sentence is longer than its one row: "more" opens it. */
  aiClipped = false;
  private idea?: HTMLElement;
  private gone = false;
  private readonly watcher = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => this.measure());

  /** The sentence's own element, watched for its width: whether it is cut depends on the window. */
  @ViewChild('idea') set ideaRef(ref: ElementRef<HTMLElement> | undefined) {
    this.watcher?.disconnect();
    this.idea = ref?.nativeElement;
    if (this.idea) {
      this.watcher?.observe(this.idea);
    }
  }

  constructor(private readonly more: MoreService, private readonly changes: ChangeDetectorRef) {
  }

  ngOnDestroy(): void {
    this.gone = true;
    this.watcher?.disconnect();
  }

  get aiOpen(): boolean {
    return this.more.isOpen(HEAD_AI_MORE);
  }

  toggleAi(): void {
    this.more.toggle(HEAD_AI_MORE);
  }

  private measure(): void {
    const clipped = !!this.idea && this.idea.scrollWidth > this.idea.clientWidth + 1;
    if (clipped !== this.aiClipped && !this.gone) {
      this.aiClipped = clipped;
      this.changes.detectChanges();
    }
  }

  get sides(): { name: string, side: Side }[] {
    const v = this.view;
    return !v ? [] : v.changes ? [{name: 'Now', side: v.now}, {name: 'After', side: v.after}] : [{name: 'Now', side: v.now}];
  }

  /** The groups of the two bars, in the bars' order: each side says its share of every one, so they stand in columns. */
  get keys(): ShareKey[] {
    return this.view ? shareKeys(this.view) : [];
  }

  sharesOf(side: Side): Share[] {
    return sharesOf(side, this.keys);
  }

  /** The drawing's columns: the side's name, its bar, then a column a group. */
  get drawColumns(): string {
    return `auto minmax(0, 1fr) repeat(${this.keys.length}, auto)`;
  }

  shareSaid(share: Share): string {
    return `${Math.round(share.percent)}%`;
  }

  shareTip(share: Share): string {
    const what = share.key === 'cash' ? 'Cash' : share.key === 'aside' ? 'Set aside for the buys that wait at Alpaca: not cash, not a stock yet'
      : share.key === 'alone' ? 'Stocks in no group, or with too little price history to tell' : `Group ${share.name}: stocks that moved closely together`;
    const stocks = share.key === 'cash' || share.key === 'aside' || !share.symbols.length ? '' : `\n${share.symbols.join(', ')}`;
    return `${what}${stocks}\n${money(share.value)} · ${share.percent.toFixed(1)}% of the portfolio`;
  }

  segmentClass(s: Segment): string {
    return (s.cash ? 'cash' : s.aside ? 'aside' : s.group ? `g${s.group.index}` : 'alone') + (s.fresh ? ' fresh' : '') + (s.over ? ' over' : '');
  }

  segmentTip(s: Segment): string {
    const name = s.cash || s.aside ? '' : this.names[s.symbol] ? `${this.names[s.symbol]}\n` : '';
    const said = s.aside ? '\nSet aside for the buys that wait at Alpaca: not cash, and not a stock yet.'
      : s.over ? '\nOver your limit: the plan says SELL SOME.'
      : s.fresh ? '\nNot held today: the steps buy it.'
        : s.change !== undefined ? `\nThe steps: ${signedMoney(s.change)}.` : '';
    return `${name}${s.symbol} ${money(s.value)} · ${s.percent.toFixed(1)}% of the portfolio` + (s.group ? ` · group ${s.group.letter}` : '') + said;
  }

  /** A part is named inside the bar only where it has the room: a longer name needs a wider part. */
  named(s: Segment): boolean {
    return s.percent >= 1 + 0.75 * s.symbol.length;
  }

  /** What a part says inside the bar: its name; cash also in dollars; and what a step does to it, where that fits. */
  segmentText(s: Segment): string {
    if (s.cash || s.aside) {
      return s.percent >= (s.aside ? 9 : 6) ? `${s.symbol} ${money(s.value)}` : s.symbol;
    }
    const note = s.over && s.percent >= 12 ? ' · over your limit' : s.change !== undefined && s.percent >= 9 ? ` · ${signedMoney(s.change)}` : '';
    return `${s.symbol}${note}`;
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
