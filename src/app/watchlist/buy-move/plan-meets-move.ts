/**
 * Where "This week's buy" and the tested plan of "What you own" say different things about one stock (a review,
 * 2026-11-29: "What you own" said "add $1,281" of three stocks the Buy plan left out). Each says so in that stock's
 * row, with the move's reason. No Angular.
 */
import type {HoldingPlan, StepKind} from '../plan';
import {money} from '../buy-plan/buy-plan';
import type {Move} from './move';

export type MoveNote = { text: string, tip: string };

/** The plan's steps that speak against buying more of a stock: over the limit, past the tests. */
const AGAINST = new Set<StepKind>(['trim', 'review']);

/**
 * For each stock the shown portfolio holds: what the move buys of it (and where, when not here), or "not this week"
 * where the plan would add to it and the move leaves it out. Nothing where they agree, nor while there is no move.
 */
export function holdingNotesOf(move: Move | undefined, plans: ReadonlyMap<string, HoldingPlan>,
                               shown: { id: string, name: string }): Record<string, MoveNote> {
  if (!move) {
    return {};
  }
  const notes: Record<string, MoveNote> = {};
  plans.forEach((plan, symbol) => {
    const bought = move.accounts.flatMap(a => a.lines.filter(l => l.symbol === symbol && l.amount >= 1).map(l => ({a, l})));
    if (bought.length) {
      const {a, l} = bought[0];
      const where = a.id === shown.id ? '' : ` in ${a.name}`;
      const vs = plan.add
        ? `"${plan.add.label}" is its size alone; this week's buy shares the cash of the portfolios counted.`
        : `Here the plan says ${plan.verb}: ${plan.text}`;
      notes[symbol] = {text: `this week ${money(l.amount)}${where}`, tip: `This week's buy: ${money(l.amount)} of ${symbol}${where}. ${vs}`};
    } else if (plan.add) {
      const why = move.plan.leftOut.find(it => it.symbol === symbol)?.why
        ?? move.unplaced.find(it => it.symbol === symbol)?.why
        ?? move.nothing
        ?? 'It is not among the picks.';
      notes[symbol] = {text: 'not this week', tip: `This week's buy leaves ${symbol} out. ${sentence(why)}`};
    }
  });
  return notes;
}

/** In the move's row of a stock the shown portfolio holds: the plan's step against buying more of it, if any. */
export function planAgainstOf(plan: HoldingPlan | undefined, portfolio: string): { tag: string, text: string } | undefined {
  if (!plan || !AGAINST.has(plan.kind)) {
    return undefined;
  }
  return {tag: `plan: ${plan.verb.toLowerCase()}`, text: `${portfolio}'s plan says ${plan.verb}: ${plan.text}`};
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}
