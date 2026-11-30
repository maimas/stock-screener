import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {asks, PlanItem, PlanStep, saidInRows, StepKind, toDoVerbs} from "../plan";
import {testedStrip} from "../tested-strip";
import {COULD_ADD} from "../recommendations";
import {MOVE_TITLE} from "../buy-move/move-view";

/** How the line about what changed starts on a day nothing did (whats-new.ts writes it). */
const NOTHING_CHANGED = 'Nothing changed';

/** The boxes a sentence can name, as the plan's sentences write them (in quotes), and where each name leads. */
type Box = 'could-add' | 'buy-move';
const BOX_NAMES: [string, Box][] = [[`"${COULD_ADD}"`, 'could-add'], [`"${MOVE_TITLE}"`, 'buy-move']];

/** A piece of a step's sentence: plain words, or a box's name that leads to that box. */
export type SentencePart = { text: string, box?: Box };

/**
 * The lines of "Your plan today": the tested plan applied to the portfolio being shown. They are not a box of
 * their own: the page puts them inside that portfolio's box (positions-card), under its cash and limit and above
 * the table of what it holds. Deliberately the plainest thing on the page: what there is to do today, by name,
 * then a verb, the stocks with their amounts and one short line a step. Nothing opens or expands.
 *
 * A step that only says where a stock you own stands (keep, no opinion) is not a line here: the table under these
 * lines says it once, in that stock's own row.
 *
 * The evidence behind the steps is in one place, "How the plan was tested" at the bottom of the page, which the
 * last line leads to.
 */
@Component({
  selector: "app-plan-card",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule],
  templateUrl: "./plan-card.component.html",
  styleUrls: ["./plan-card.component.scss"]
})
export class PlanCardComponent {
  /** The whole plan for the portfolio being shown. */
  @Input() steps: PlanStep[] = [];
  /** Prices are still arriving. Until every list has loaded the steps are not shown: half the prices give a wrong plan. */
  @Input() loading = false;
  /**
   * Which of the plan's lines this placement shows, by the kind of their step; every line when not given. The
   * Portfolio view places the lines three times, each beside what it is about (the owner, 2026-11-29: "a clean view
   * of the portfolio - no noise"): what the settings lack in the bar, the steps about holdings over "What you own",
   * the notes on buying under "This week's buy". A placement with `only` has no lead of its own, says nothing while
   * it has no line, and leaves out the line about what changed on a day nothing did.
   */
  @Input() only?: StepKind[];
  /** Whether this placement ends with what the plan did in its test (the strip of tested figures). */
  @Input() record = true;
  /**
   * What stands in place of the plan when it cannot be worked out (no price arrived; the saved portfolios could
   * not be read): a sentence, with "Try again" under it. Empty otherwise.
   */
  @Input() instead = '';
  /** "Try again" under that sentence. */
  @Output() retry = new EventEmitter<void>();
  /** Open a stock's row details. */
  @Output() open = new EventEmitter<string>();
  /** Show how the plan was tested (the box at the bottom of the page). */
  @Output() tests = new EventEmitter<void>();
  /** Show the "Could add" box, which the BUY line points to: on a laptop it is two screens down. */
  @Output() couldAdd = new EventEmitter<void>();
  /** Show "This week's buy", which the BUY line names beside "Could add" (a review, 2026-11-29: only one was a way there). */
  @Output() buyMove = new EventEmitter<void>();

  /**
   * What the plan did in its test, as figures with their names: the same strip as the Watchlist shows (the newest
   * test, by the owner's choice), with the loss among the figures. It took the place of one sentence, which gave
   * the average and the market's and no loss.
   */
  readonly tested = testedStrip();
  /** With the limits of those figures, on the same quiet line. */
  readonly disclaimer = 'Not advice; no guarantee.';

  trackByLabel(_: number, figure: { label: string }): string {
    return figure.label;
  }

  /** The lines to show: none while prices are still arriving, and never the steps the table says row by row. */
  get shownSteps(): PlanStep[] {
    const only = this.only;
    return this.loading ? [] : this.steps.filter(step => !saidInRows(step)
      && (!only || (only.includes(step.kind) && this.newsOf(step) !== 'unchanged')));
  }

  /** A placement of some of the lines: no lead, no "working", no sentence for an empty plan; the page says those once. */
  get partial(): boolean {
    return !!this.only;
  }

  /**
   * "To do today: SELL SOME, BUY." / "Nothing to do today." What the plan expects is named with the words its
   * filled marks carry, so each can be found in the lines under it; a count would say only that something is.
   */
  get headline(): string {
    const verbs = toDoVerbs(this.steps);
    return verbs.length === 0 ? 'Nothing to do today.' : `To do today: ${verbs.join(', ')}.`;
  }

  /**
   * The verbs the lead names, each with the kind of its step: the page sets each in the colour of its own mark in
   * the lines under the lead. The same steps, in the same order, as `headline` names.
   */
  get leadVerbs(): { verb: string, kind: StepKind }[] {
    return this.steps.filter(asks).map(({verb, kind}) => ({verb, kind}));
  }

  /**
   * The plan has no step at all: nothing is owned and nothing on the page is worth buying. One sentence then says
   * so, in place of the count. A plan whose steps are all in the table is not empty.
   */
  get empty(): boolean {
    return !this.loading && this.steps.length === 0;
  }

  /** Whether a step asks for something. Those wear a filled mark, so what the line above names can be found at a glance. */
  asks(step: PlanStep): boolean {
    return asks(step);
  }

  showTests(): void {
    this.tests.emit();
  }

  /**
   * For the line that says what changed since the last day in the log: whether anything did. The lead can read
   * the same for weeks; this is the line that differs from day to day, so it is set firmer on a day something
   * changed (it names a stock, or says the market turned) and quieter on a day nothing did. Nothing for any
   * other line.
   */
  newsOf(step: PlanStep): 'changed' | 'unchanged' | undefined {
    if (step.kind !== 'news') {
      return undefined;
    }
    return step.items.length > 0 || !step.text.startsWith(NOTHING_CHANGED) ? 'changed' : 'unchanged';
  }

  /**
   * A step's sentence in parts when it names a box in quotes ("Could add", "This week's buy"): the words between, and each
   * name as written. The page shows a name as a jump to its box; the sentence reads the same. The parts of a sentence
   * are kept, so the page keeps the nodes it drew for them (built anew, nothing in them could be clicked).
   */
  boxesNamedIn(step: PlanStep): SentencePart[] | null {
    const kept = this.parts.get(step.text);
    if (kept !== undefined) {
      return kept;
    }
    const parts: SentencePart[] = [];
    let rest = step.text;
    for (;;) {
      const next = BOX_NAMES.map(([name, box]) => ({name, box, at: rest.indexOf(name)})).filter(it => it.at >= 0)
        .sort((a, b) => a.at - b.at)[0];
      if (!next) {
        break;
      }
      if (next.at > 0) {
        parts.push({text: rest.slice(0, next.at)});
      }
      parts.push({text: next.name, box: next.box});
      rest = rest.slice(next.at + next.name.length);
    }
    if (rest) {
      parts.push({text: rest});
    }
    const found = parts.some(it => it.box) ? parts : null;
    this.parts.set(step.text, found);
    return found;
  }

  /** A box's name pressed: the page brings that box into view. */
  goTo(box: Box): void {
    (box === 'buy-move' ? this.buyMove : this.couldAdd).emit();
  }

  trackByPart(index: number, part: SentencePart): string {
    return `${index} ${part.text}`;
  }

  private readonly parts = new Map<string, SentencePart[] | null>();

  trackByKind(_: number, step: PlanStep): string {
    return step.kind;
  }

  /**
   * The verbs of the lead are worked out on every look: each is known again by its step, so that the page keeps
   * the node it drew. Without it they were built anew on every key press.
   */
  trackByVerb(_: number, verb: { verb: string, kind: StepKind }): string {
    return `${verb.kind} ${verb.verb}`;
  }

  trackBySymbol(_: number, item: PlanItem): string {
    return item.symbol;
  }
}
