/**
 * What the Buy plan box prints, from the engine's plan: the figures with their names and what they rest on, the
 * picks as rows, the stocks left out, the other ways to split the same money. Every number carries its reason, for
 * the pointer and the keyboard. The words are the page's own ("Bad case / Typical / Good case", "Swings").
 */
import type {Tag} from './mix-model';
import {BuyPlan, money, PlanFigure, PlanMix, signedMoney} from './buy-plan';
import type {Score} from './scorecard';

export type FigureView = { key: string, label: string, value: string, tag: Tag, tip: string, tone?: 'loss' | 'gain' };

export type PickRow = {
  symbol: string
  amount: number
  amountText: string
  /** Share of the plan's dollars. */
  share: string
  /** Share of the plan's risk. */
  riskShare: string
  score: string
  scoreTip: string
  bad: string
  typical: string
  good: string
  why: string
  amountWhy: string
  /** The row's short reason: the part of the score it did best on, with its first fact. */
  brief: string
  /** The short reason, then why this stock and why this amount: what "more" opens. */
  more: string
  group?: string
  /** The figures of the row, for an order by a column. */
  n: Record<'symbol' | 'amount' | 'risk' | 'score' | 'bad' | 'typical' | 'good', number>
};

export type AlternativeRow = {
  name: string, rule: string, bad: string, typical: string, good: string, plainBad: string, mine?: boolean, plan?: boolean
};

export type BuyPlanView = {
  headline: string
  figures: FigureView[]
  rows: PickRow[]
  leftOut: { symbol: string, why: string }[]
  alternatives: AlternativeRow[]
  assumptions: string[]
  empty?: string
};

export const FIGURE_LABELS = {
  invest: 'Invest', kept: 'Keep as cash', bad: 'Bad case', typical: 'Typical', good: 'Good case',
  plainBad: 'All at their bad case', budget: 'Loss budget', group: 'Most risk in',
} as const;

/** What each tag means, for the pointer on a tag. */
export const TAG_HELP: Record<Tag, string> = {
  Tested: 'Tested: from the backtests of stocks marked DIP BUY.',
  Estimate: 'Estimate: the tested cases combined by a model of how the stocks moved together over the past year; the model itself was not tested.',
  Context: 'Context: your own settings, or facts no test used.',
  AI: 'AI: the view of the AI, not tested.',
};

/**
 * @param own the owner's own amounts and their figures, when they typed any: the figures of the box are theirs then,
 *            and the plan's stay in the table of other ways to split
 */
export function viewOf(plan: BuyPlan, own?: { amounts: Record<string, number>, mix: PlanMix }): BuyPlanView {
  const alternatives: AlternativeRow[] = [
    {...altRow('This plan', 'Each pick carries the same share of the plan\'s risk, counting how the picks moved together.', plan.mix), plan: true},
    ...plan.alternatives.map(a => ({
      name: a.name, rule: a.rule, bad: signedMoney(a.bad), typical: signedMoney(a.typical), good: signedMoney(a.good), plainBad: signedMoney(a.plainBad),
    })),
  ];
  if (plan.empty) {
    return {headline: '', figures: [], rows: [], leftOut: [], alternatives: [], assumptions: plan.assumptions, empty: plan.empty};
  }
  if (own) {
    alternatives.splice(1, 0, {...altRow('Your amounts', 'The amounts you typed, worked out by the same model.', own.mix), mine: true});
  }
  const mix = own?.mix ?? plan.mix;
  const invested = own ? Object.values(own.amounts).reduce((a, b) => a + Math.max(0, b), 0) : plan.invested;
  const figures: FigureView[] = [
    {key: 'invest', label: FIGURE_LABELS.invest, value: money(invested), tag: own ? 'Context' : plan.kept.tag,
      tip: own ? 'The amounts you typed, added up.' : plan.kept.why},
    {key: 'kept', label: FIGURE_LABELS.kept, value: money(Math.max(0, plan.invested + plan.kept.value - invested)), tag: 'Context',
      tip: own ? 'The cash to use that your amounts leave.' : plan.kept.why},
    figure('bad', FIGURE_LABELS.bad, mix.bad, 'loss'),
    figure('typical', FIGURE_LABELS.typical, mix.typical, mix.typical.value < 0 ? 'loss' : 'gain'),
    figure('good', FIGURE_LABELS.good, mix.good, 'gain'),
    figure('plainBad', FIGURE_LABELS.plainBad, mix.plainBad, 'loss'),
    {key: 'budget', label: FIGURE_LABELS.budget, value: money(-mix.budget.value), tag: mix.budget.tag, tip: mix.budget.why},
    ...(mix.topGroup ? [{
      key: 'group', label: FIGURE_LABELS.group, value: `Group ${groupLetter(mix.topGroup.why)}, ${Math.round(mix.topGroup.value * 100)}%`,
      tag: mix.topGroup.tag, tip: mix.topGroup.why,
    }] : []),
  ];
  const rows: PickRow[] = plan.picks.map(p => ({
    symbol: p.symbol,
    amount: p.amount,
    amountText: money(p.amount),
    share: `${Math.round(p.share * 100)}%`,
    riskShare: `${Math.round(p.riskShare * 100)}%`,
    score: String(Math.round(p.score.total)),
    scoreTip: `Fit ${Math.round(p.score.fit)} · Tested ${Math.round(p.score.tested)} · Context ${Math.round(p.score.context)}, ` +
      'weighed 45, 35 and 20 (not tested).\n' + p.why,
    bad: signedMoney(p.bad),
    typical: signedMoney(p.typical),
    good: signedMoney(p.good),
    why: p.why,
    amountWhy: p.amountWhy,
    brief: briefOf(p.score),
    more: `${briefOf(p.score)}. ${p.why} ${p.amountWhy}`,
    ...(p.tied ? {group: p.tied} : {}),
    n: {symbol: 0, amount: p.amount, risk: p.riskShare, score: p.score.total, bad: p.bad, typical: p.typical, good: p.good},
  }));
  const count = plan.picks.length;
  return {
    headline: `${count} stock${count === 1 ? '' : 's'}, ${money(plan.invested)} of your ${money(plan.invested + plan.kept.value)}`,
    figures,
    rows,
    leftOut: plan.leftOut.map(l => ({symbol: l.symbol, why: l.why})),
    alternatives,
    assumptions: plan.assumptions,
  };
}

function briefOf(score: Score): string {
  const parts: ['fit' | 'tested' | 'context', number][] = [['fit', score.fit], ['tested', score.tested], ['context', score.context]];
  const [name, value] = parts.reduce((best, part) => part[1] > best[1] ? part : best);
  const fact = score.notes[name][0];
  return `Best on ${name} ${Math.round(value)}${fact ? `: ${fact}` : ''}`;
}

function figure(key: string, label: string, f: PlanFigure, tone: 'loss' | 'gain'): FigureView {
  return {key, label, value: signedMoney(f.value), tag: f.tag, tip: f.why, tone};
}

function altRow(name: string, rule: string, mix: PlanMix): AlternativeRow {
  return {name, rule, bad: signedMoney(mix.bad.value), typical: signedMoney(mix.typical.value), good: signedMoney(mix.good.value), plainBad: signedMoney(mix.plainBad.value)};
}

function groupLetter(why: string): string {
  return /group ([A-Z]+)/.exec(why)?.[1] ?? '';
}
