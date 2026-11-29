/**
 * What the Buy plan box prints, from the engine's plan: the figures with their names and what they rest on, the
 * picks as rows, the stocks left out, the other ways to split the same money. Every number carries its reason, for
 * the pointer and the keyboard. The words are the page's own ("Bad case / Typical / Good case", "Swings").
 */
import type {Tag} from './mix-model';
import {BuyPlan, money, PlanFigure, PlanMix, signedMoney} from './buy-plan';
import type {Score} from './scorecard';
import {afterPurchase, LookThrough} from './look-through';

export type FigureView = { key: string, label: string, value: string, tag: Tag, tip: string, tone?: 'loss' | 'gain' };

export type PickRow = {
  symbol: string
  amount: number
  amountText: string
  /** Share of the plan's dollars. */
  share: string
  /** Share of the plan's risk. */
  riskShare: string
  /** The bar of that share, in % of its track: the largest share of the rows fills it. */
  riskBar: number
  /** Why the share is what it is, for the pointer and the keyboard. */
  riskTip: string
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

/** A line of the box's headline, with what it rests on and its reason. */
export type HeadLine = { key: 'buy' | 'risk' | 'ai', text: string, tag: Tag, tip: string };

export type BuyPlanView = {
  /** What to buy and how much, then the bad case against the loss budget. The AI's line is aiLineOf's. */
  lines: HeadLine[]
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
    return {lines: [], figures: [], rows: [], leftOut: [], alternatives: [], assumptions: plan.assumptions, empty: plan.empty};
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
  // With amounts typed over, a row's share of the risk and its cases in dollars are those of the typed amount: a
  // pick's cases scale with its amount, and its share of the risk comes from the same model as the plan's.
  const shown = plan.picks.map(p => {
    const amount = own ? Math.max(0, own.amounts[p.symbol] ?? 0) : p.amount;
    const scale = p.amount > 0 ? amount / p.amount : 0;
    return {p, amount, scale, risk: own ? own.mix.riskShares[p.symbol] ?? 0 : p.riskShare};
  });
  const largestRisk = Math.max(0, ...shown.map(s => s.risk));
  const rows: PickRow[] = shown.map(({p, amount, scale, risk}) => ({
    symbol: p.symbol,
    amount: p.amount,
    amountText: money(p.amount),
    share: `${Math.round((invested > 0 ? amount / invested : 0) * 100)}%`,
    riskShare: `${Math.round(risk * 100)}%`,
    riskBar: largestRisk > 0 ? risk / largestRisk * 100 : 0,
    riskTip: own
      ? `${Math.round(risk * 100)}% of a bad half-year rests on it at your amounts; the plan gives it ` +
        `${Math.round(p.riskShare * 100)}% at ${money(p.amount)}, the same share as every pick.`
      : p.amountWhy,
    score: String(Math.round(p.score.total)),
    scoreTip: `Fit ${Math.round(p.score.fit)} · Tested ${Math.round(p.score.tested)} · Context ${Math.round(p.score.context)}, ` +
      'weighed 45, 35 and 20 (not tested).\n' + p.why,
    bad: signedMoney(p.bad * scale),
    typical: signedMoney(p.typical * scale),
    good: signedMoney(p.good * scale),
    why: p.why,
    amountWhy: p.amountWhy,
    brief: briefOf(p.score),
    more: `${briefOf(p.score)}. ${p.why} ${p.amountWhy}`,
    ...(p.tied ? {group: p.tied} : {}),
    n: {symbol: 0, amount, risk, score: p.score.total, bad: p.bad * scale, typical: p.typical * scale, good: p.good * scale},
  }));
  const bought = (own ? Object.entries(own.amounts) : plan.picks.map(p => [p.symbol, p.amount] as [string, number]))
    .filter(([, a]) => a > 0)
    .sort(([s1, a1], [s2, a2]) => a2 - a1 || (s1 < s2 ? -1 : 1));
  const within = -mix.bad.value <= -mix.budget.value + 1;
  const lines: HeadLine[] = [
    {
      key: 'buy',
      text: `Buy ${bought.map(([s, a]) => `${s} ${money(a)}`).join(', ')}${own ? ' (your amounts)' : ''}: ` +
        `${money(invested)} of your ${money(plan.invested + plan.kept.value)}`,
      tag: own ? 'Context' : plan.kept.tag,
      tip: own ? 'The amounts you typed, worked out by the same model as the plan.' : plan.kept.why,
    },
    {
      key: 'risk',
      text: `Bad case ${signedMoney(mix.bad.value)}, ${within ? 'within' : 'over'} your loss budget of ${signedMoney(mix.budget.value)}`,
      tag: mix.bad.tag,
      tip: `${mix.bad.why} ${mix.budget.why}`,
    },
  ];
  return {
    lines,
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

/** A row of "What you really own": a stock's share of the portfolio now and after the plan, funds opened up. */
export type ExposureRow = { symbol: string, now: string, after: string, through: string, bought: boolean };

/**
 * The largest exposures once the plan is bought, with what they are now: shares held directly, what the funds hold of
 * them (their ten largest holdings), and the purchase. A fund that was opened up is not a row of its own.
 */
export function exposuresOf(seen: LookThrough, amounts: Record<string, number>, portfolioValue: number, top = 6): ExposureRow[] {
  const opened = new Set(seen.funds.map(f => f.symbol));
  const before = new Map(seen.exposures.map(e => [e.symbol, e.share]));
  return afterPurchase(seen, amounts, portfolioValue)
    .filter(e => !opened.has(e.symbol))
    .slice(0, top)
    .map(e => ({
      symbol: e.symbol,
      now: share(before.get(e.symbol) ?? 0),
      after: share(e.share),
      through: e.viaFunds.map(v => `${money(v.dollars)} through ${v.fund}`).join(', '),
      bought: (amounts[e.symbol] ?? 0) > 0,
    }));
}

/** A share of the portfolio to one decimal, without a trailing ".0": "17.5%", "15%". */
function share(x: number): string {
  return `${Math.round(x * 1000) / 10}%`;
}
