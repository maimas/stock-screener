/**
 * What the Buy plan box prints, from the engine's plan: the figures with their names and what they rest on, the
 * picks as rows, the stocks left out, the other ways to split the same money. Every number carries its reason, for
 * the pointer and the keyboard. The words are the page's own ("Bad case / Typical / Good case", "Swings").
 */
import type {Tag} from './mix-model';
import {BuyPlan, LeftOut, money, Pick, PlanFigure, PlanMix, signedMoney, watchInWhy, WatchWord} from './buy-plan';
import {Score, WEIGHTS} from './scorecard';
import {afterPurchase, LookThrough} from './look-through';

/** The box's name. Kept here, with no Angular, so a pure module (the plan card's steps) can name the box. */
export const BUY_PLAN = 'Buy plan';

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
  /** The colour of the typical case, by the whole dollars it shows: none for "$0". */
  typicalTone?: 'loss' | 'gain'
  score: string
  scoreTip: string
  bad: string
  typical: string
  good: string
  why: string
  amountWhy: string
  /** The row's short reason: the fact of the part of the score that set it apart most from the other picks. */
  brief: string
  /** The short reason, then why this stock and why this amount: what "more" opens. */
  more: string
  group?: string
  /**
   * What the Watchlist's AI said of it, once the plan picks from that AI's picks: its word ("Buy some"), its place in
   * its group ("1st of A") or "put back" for a stock the owner put back, and the sentence for the pointer.
   */
  watch?: { word: string, place: string, tip: string }
  /** The figures of the row, for an order by a column. */
  n: Record<'symbol' | 'amount' | 'risk' | 'score' | 'bad' | 'typical' | 'good' | 'watch', number>
};

export type AlternativeRow = {
  name: string, rule: string, bad: string, typical: string, good: string, plainBad: string, mine?: boolean, plan?: boolean
};

/** A line of the box's headline, with what it rests on and its reason. */
export type HeadLine = {
  key: 'from' | 'buy' | 'risk' | 'ai', text: string, tag: Tag, tip: string
  /** A second figure on the same line, with its own tag: what the line says rests on two kinds of figure. */
  also?: { text: string, tag: Tag, tip: string }
};

export type BuyPlanView = {
  /** What to buy and how much, then the bad case against the loss budget. The AI's line is aiLineOf's. */
  lines: HeadLine[]
  /** What is wrong with amounts typed over, said in sight: more than the cash to use. */
  flags: string[]
  /** Whether the bars of the risk shares say something: only when the shares differ. */
  riskBars: boolean
  figures: FigureView[]
  rows: PickRow[]
  /** The stocks not in the plan, with their reason; `putBack` when the owner can bring one back into the plan. */
  leftOut: { symbol: string, why: string, putBack: boolean }[]
  alternatives: AlternativeRow[]
  assumptions: string[]
  empty?: string
};

export const FIGURE_LABELS = {
  invest: 'Invest', kept: 'Keep as cash', bad: 'Bad case', typical: 'Typical', good: 'Good case',
  plainBad: 'All at their bad case', budget: 'Loss budget for this purchase', group: 'Most risk in',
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
    // With nothing the Watchlist's AI says buy some of, the stocks it left out stay in sight, each with "Put back".
    return {
      lines: [], flags: [], riskBars: false, figures: [], rows: [], leftOut: plan.leftOut.map(leftOutRow), alternatives: [],
      assumptions: plan.assumptions, empty: plan.empty,
    };
  }
  if (own) {
    alternatives.splice(1, 0, {...altRow('Your amounts', 'The amounts you typed, worked out by the same model.', own.mix), mine: true});
  }
  const mix = own?.mix ?? plan.mix;
  const invested = own ? Object.values(own.amounts).reduce((a, b) => a + Math.max(0, b), 0) : plan.invested;
  // "Invest", the bad case and "All at their bad case" are the headline's: reviews found the strip repeating them
  // (the bad case last, 2026-11-29: "Bad case -$594" stood twice, one line apart).
  // Amounts typed over that spend more than the cash leave less than none: said as such, not as "$0".
  const left = plan.invested + plan.kept.value - invested;
  const over = left < -0.5;
  const figures: FigureView[] = [
    {key: 'kept', label: FIGURE_LABELS.kept, value: over ? signedMoney(left) : money(Math.max(0, left)), tag: 'Context',
      ...(over ? {tone: 'loss' as const} : {}),
      tip: !own ? plan.kept.why : over ? `Your amounts spend ${money(-left)} more than the cash to use.` : 'The cash to use that your amounts leave.'},
    figure('typical', FIGURE_LABELS.typical, mix.typical, toneOf(mix.typical.value)),
    figure('good', FIGURE_LABELS.good, mix.good, 'gain'),
    {key: 'budget', label: FIGURE_LABELS.budget, value: money(-mix.budget.value), tag: mix.budget.tag, tip: mix.budget.why},
    ...(mix.topGroup ? [{
      key: 'group', label: FIGURE_LABELS.group, value: `${mix.topGroup.name}, ${Math.round(mix.topGroup.value * 100)}%`,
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
  const mean = meanParts(plan.picks.map(p => p.score));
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
    score: points(p.adjusted),
    scoreTip: `Fit ${Math.round(p.score.fit)} · Tested ${Math.round(p.score.tested)} · Context ${Math.round(p.score.context)}, ` +
      'weighed 45, 35 and 20 (not tested)' + deductionOf(p) + '.\n' + p.why,
    bad: signedMoney(p.bad * scale),
    typical: signedMoney(p.typical * scale),
    ...(toneOf(p.typical * scale) ? {typicalTone: toneOf(p.typical * scale)} : {}),
    good: signedMoney(p.good * scale),
    why: p.why,
    amountWhy: p.amountWhy,
    brief: briefOf(p.score, mean),
    more: `${briefOf(p.score, mean)}. ${p.why} ${p.amountWhy}`,
    ...(p.tied ? {group: p.tied} : {}),
    ...(plan.shortlist ? {watch: watchCell(p)} : {}),
    n: {symbol: 0, amount, risk, score: p.adjusted, bad: p.bad * scale, typical: p.typical * scale, good: p.good * scale, watch: watchRank(p)},
  }));
  // In the table's own order, the plan's (a review, 2026-11-29: the line listed the picks by amount and the table by
  // score, so the eye matched the two by hand).
  const place = new Map(plan.picks.map((p, i) => [p.symbol, i]));
  const bought = (own ? Object.entries(own.amounts) : plan.picks.map(p => [p.symbol, p.amount] as [string, number]))
    .filter(([, a]) => a > 0)
    .sort(([s1], [s2]) => (place.get(s1) ?? place.size) - (place.get(s2) ?? place.size) || (s1 < s2 ? -1 : 1));
  const within = -mix.bad.value <= -mix.budget.value + 1;
  const lines: HeadLine[] = [
    fromLine(plan),
    {
      key: 'buy',
      text: `Buy ${bought.map(([s, a]) => `${s} ${money(a)}`).join(', ')}${own ? ' (your amounts)' : ''}: ` +
        `${money(invested)} of your ${money(plan.invested + plan.kept.value)}`,
      tag: own ? 'Context' : plan.kept.tag,
      tip: own ? 'The amounts you typed, worked out by the same model as the plan.' : plan.kept.why,
    },
    {
      key: 'risk',
      // One verdict on the budget, the plan's own (a review, 2026-11-29: "within" and "over the budget" stood on one
      // line). The plain sum beside it is a figure, its reason at the pointer; the budget an amount, as in the strip.
      // The budget's full name is the figure's label just under it ("Loss budget for this purchase").
      text: `Bad case ${signedMoney(mix.bad.value)}, ${within ? 'within' : 'over'} your ${money(-mix.budget.value)} loss budget`,
      tag: mix.bad.tag,
      tip: `${mix.bad.why} ${mix.budget.why}`,
      also: {
        text: `All at their bad case ${signedMoney(mix.plainBad.value)}`,
        tag: mix.plainBad.tag,
        tip: mix.plainBad.why,
      },
    },
  ];
  const cash = plan.invested + plan.kept.value;
  const flags = own && invested > cash + 1
    ? [`Your amounts add up to ${money(invested)}, ${money(invested - cash)} more than the ${money(cash)} of cash to use.`]
    : [];
  const shares = rows.map(r => r.n.risk);
  const riskBars = shares.length > 1 && Math.max(...shares) > 1.2 * Math.min(...shares);
  return {
    lines,
    flags,
    riskBars,
    figures,
    rows,
    leftOut: plan.leftOut.map(leftOutRow),
    alternatives,
    assumptions: plan.assumptions,
  };
}

/** A stock not in the plan: the owner can put back one they left out, or one the Watchlist's AI did not say buy some of. */
function leftOutRow(l: LeftOut): BuyPlanView['leftOut'][number] {
  return {symbol: l.symbol, why: l.why, putBack: l.reason === 'owner' || l.reason === 'ai' || l.reason === 'unasked'};
}

const WORDS: Record<WatchWord['word'], string> = {'BUY SOME': 'Buy some', 'WAIT': 'Wait', 'AVOID': 'Avoid'};
const PLACES = ['1st', '2nd', '3rd'];

/** "Buy some" and "1st of A" in a row, the sentence for the pointer; "put back" for a stock the owner put back. */
function watchCell(p: Pick): NonNullable<PickRow['watch']> {
  const w = p.watch;
  const place = p.putBack ? 'put back' : w?.place && w.place > 0 && w.of ? `${PLACES[w.place - 1]} of ${w.of}` : '';
  return {word: w ? WORDS[w.word] : 'Not asked', place, tip: watchInWhy(w, !!p.putBack)};
}

/** The order of the column: buy some first, the AI's first of a group before its second, then wait, avoid, not asked. */
function watchRank(p: Pick): number {
  const word = p.watch ? ['BUY SOME', 'WAIT', 'AVOID'].indexOf(p.watch.word) : 3;
  return word * 10 + (p.watch?.place && p.watch.place > 0 ? p.watch.place : 5);
}

/** "18 DIP BUYs", "1 DIP BUY". */
function dipBuys(count: number): string {
  return `${count} DIP BUY${count === 1 ? '' : 's'}`;
}

/**
 * The headline's first line: where the picks came from. The owner, 2026-11-29: "the intent for the portfolio is to show
 * the watchlist best picks and then reason on the selections".
 */
function fromLine(plan: BuyPlan): HeadLine {
  const s = plan.shortlist;
  const all = plan.picks.length + plan.leftOut.length;
  if (!s) {
    return {
      key: 'from', tag: 'Context',
      text: `Picked from all ${dipBuys(all)}: the Watchlist AI was not asked about them in the past week`,
      tip: '"Ask AI about these" on the Watchlist asks it about a list\'s stocks; the plan then picks from the ones it says ' +
        'buy some of, keeping its order within a group of stocks that moved together.',
    };
  }
  // The owner, 2026-11-29, found "From the Watchlist's AI: the 5 of 18 marked DIP BUY it says buy some of" hard to
  // read: the source first, then the count; "DIP BUYs" and "Watchlist AI" as the strip and the column say them.
  const back = s.putBack ? `${s.putBack} you put back` : '';
  const text = s.buySome
    ? `Picked from the Watchlist AI's "buy some": ${s.buySome} of ${dipBuys(s.candidates)}${back ? `, plus ${back}` : ''}`
    : `Picked from the ${back}: the Watchlist AI says "buy some" of none of the ${dipBuys(s.candidates)}`;
  const out = [
    ...(s.wait ? [`wait ${s.wait}`] : []), ...(s.avoid ? [`avoid ${s.avoid}`] : []), ...(s.unasked ? [`not asked lately ${s.unasked}`] : []),
  ];
  return {
    key: 'from', tag: 'AI', text,
    tip: 'The Watchlist\'s AI is asked about each stock on its own, never about this portfolio, and it was not tested. The ' +
      'plan picks only from the stocks it says buy some of, keeping its order within a group of stocks that moved together, ' +
      'then scores and sizes them for this portfolio.' +
      (out.length ? ` Not in the plan: ${out.join(', ')}; each with its reason under "Not in the plan", where it can be put back.` : ''),
  };
}

type Part = 'fit' | 'tested' | 'context';
const PARTS: Part[] = ['fit', 'tested', 'context'];

/** The average of each part of the score over the picks. */
function meanParts(scores: Score[]): Record<Part, number> {
  const n = Math.max(1, scores.length);
  return Object.fromEntries(PARTS.map(part => [part, scores.reduce((sum, s) => sum + s[part], 0) / n])) as Record<Part, number>;
}

/**
 * The row's short reason, in plain words: the fact of the part that set the stock apart most from the other picks,
 * weighed as the score weighs it (a review read "Best on context 81" as jargon; the parts and their points are in the
 * score's tip). The part it scored highest on was mostly the analysts' target, the lightest part and a view no test
 * used, while what decided the pick stood behind "more" (a review, 2026-11-29). A view no test used says so.
 */
function briefOf(score: Score, mean: Record<Part, number>): string {
  const ahead = PARTS.map(part => ({part, by: WEIGHTS[part] * (score[part] - mean[part])}))
    .reduce((best, it) => it.by > best.by ? it : best);
  const part = ahead.by > 0.5 ? ahead.part
    : PARTS.map(it => ({part: it, by: WEIGHTS[it] * score[it]})).reduce((best, it) => it.by > best.by ? it : best).part;
  const notes = score.notes[part];
  const fact = part === 'tested' ? notes.find(it => it.startsWith('tested bad case')) ?? notes[0]
    : part === 'context' && notes[0] ? `${notes[0]} (not tested)`
      : notes[0];
  const said = fact ?? 'scored best of the stocks marked DIP BUY';
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** A score in whole points, with a minus sign below 0 (a group's deduction can take it there). */
function points(x: number): string {
  const whole = Math.round(x);
  return whole < 0 ? `−${-whole}` : String(whole);
}

/** What the group took off a pick's score, for the score's tip: "71 −15 = 56". */
function deductionOf(p: { score: Score, adjusted: number, tied?: string }): string {
  const less = p.score.total - p.adjusted;
  return less > 0 && p.tied
    ? `; ${Math.round(p.score.total)} −${Math.round(less)} = ${Math.round(p.adjusted)}, for the picks before it in group ${p.tied}`
    : '';
}

/** The colour of a figure by the whole dollars it prints: "$0" has none. */
function toneOf(value: number): 'loss' | 'gain' | undefined {
  const whole = Math.round(value);
  return whole < 0 ? 'loss' : whole > 0 ? 'gain' : undefined;
}

function figure(key: string, label: string, f: PlanFigure, tone: 'loss' | 'gain' | undefined): FigureView {
  return {key, label, value: signedMoney(f.value), tag: f.tag, tip: f.why, ...(tone ? {tone} : {})};
}

function altRow(name: string, rule: string, mix: PlanMix): AlternativeRow {
  return {name, rule, bad: signedMoney(mix.bad.value), typical: signedMoney(mix.typical.value), good: signedMoney(mix.good.value), plainBad: signedMoney(mix.plainBad.value)};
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

/** The amounts that buy less than one share, and what that takes; none when every amount buys a whole share. */
export function lessThanAShare(amounts: Record<string, number>, prices: Record<string, number>): string | undefined {
  const small = Object.entries(amounts).filter(([s, a]) => a > 0 && prices[s] > 0 && a < prices[s]);
  if (!small.length) {
    return undefined;
  }
  const list = small.map(([s, a]) => `${s} ${money(a)} (a share is ${money(prices[s])})`).join(', ');
  return `Less than one share: ${list}. Buying ${small.length === 1 ? 'it' : 'them'} takes a broker that sells parts of a share.`;
}
