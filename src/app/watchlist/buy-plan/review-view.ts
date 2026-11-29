/**
 * The AI's review of the Buy plan, on the page's side (tools/claude/buy-plan-review.js is the question and its
 * checks). The page asks with the portfolio's id, never its name, and the plan's picks, amounts and figures; the AI
 * answers KEEP, MORE, LESS or DROP for each pick with a reason, and may name stocks for a second look. Its amounts are
 * proposals: the engine works out their figures before they are shown (tagged AI), and proposals that spend more than
 * the cash or break the loss budget are shown with a flag, never hidden and never fixed. No Angular.
 */
import {BuyPlan, BuyPlanInput, evaluateAmounts, money, PlanMix, signedMoney, WatchWord} from './buy-plan';
import type {HeadLine} from './buy-plan-view';
import type {ReviewStep} from './buy-plan-review.service';

export type ReviewAction = 'KEEP' | 'MORE' | 'LESS' | 'DROP';

/** A review as the server keeps it (`buy-plan-reviews`) and answers it. */
export type PlanReview = {
  asked: string
  /** The fingerprint of the plan it reviewed. */
  plan: string
  verdict: 'AGREE' | 'ADJUST'
  summary: string
  picks: { symbol: string, action: ReviewAction, changePercent: number, why: string }[]
  add: { symbol: string, why: string }[]
  watch: string[]
  sources: { title: string, url: string }[]
};

export type ReviewRow = { symbol: string, action: string, planAmount: string, aiAmount: string, why: string };

export type ReviewView = {
  verdict: string
  summary: string
  /** The day it was asked, YYYY-MM-DD. */
  asked: string
  rows: ReviewRow[]
  /** The AI's amounts, whole dollars: "Use the AI's amounts" types them in. */
  amounts: Record<string, number>
  mix: PlanMix
  figures: { key: string, label: string, value: string }[]
  /** What the AI's amounts break, in a sentence each; none when they keep to the cash and the budget. */
  flags: string[]
  add: { symbol: string, why: string }[]
  watch: string[]
  sources: { title: string, url: string }[]
};

/** The same order as the server's: plain character codes, not the locale's. */
function byCharacter(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Which plan a review is of: each pick as SYMBOL:DOLLARS (whole), in plain character order. As the server's. */
export function fingerprintOf(plan: BuyPlan): string {
  return [...plan.picks].sort((a, b) => byCharacter(a.symbol, b.symbol)).map(p => `${p.symbol}:${Math.round(p.amount)}`).join('|');
}

/** A score part as the question takes it: a whole number from 0 to 100. */
function part(x: number): number {
  return Math.max(0, Math.min(100, Math.round(x)));
}

/** What the page asks the AI about a plan; nothing for a plan with no picks. */
export function reviewRequestOf(portfolio: string, plan: BuyPlan, input: BuyPlanInput,
                                names: ReadonlyMap<string, string> = new Map()): Record<string, unknown> | undefined {
  if (!plan.picks.length) {
    return undefined;
  }
  const named = (symbol: string) => names.get(symbol) ? {name: names.get(symbol)} : {};
  const base = input.ownedBase ?? input.portfolioValue;
  const candidate = new Map(input.candidates.map(c => [c.symbol, c]));
  return {
    portfolio,
    portfolioValue: input.portfolioValue,
    cashToUse: input.cashToUse,
    lossBudget: input.lossBudget,
    invested: plan.invested,
    ...(input.limitPercent > 0 && input.limitPercent <= 100 ? {limitPercent: input.limitPercent} : {}),
    holdings: [...input.holdings].filter(h => h.value > 0).sort((a, b) => b.value - a.value).slice(0, 30)
      .map(h => ({symbol: h.symbol, ...named(h.symbol), share: base > 0 ? h.value / base * 100 : 0})),
    picks: plan.picks.map(p => {
      const c = candidate.get(p.symbol);
      return {
        symbol: p.symbol, ...named(p.symbol), amount: p.amount, riskShare: p.riskShare,
        score: {total: part(p.score.total), fit: part(p.score.fit), tested: part(p.score.tested), context: part(p.score.context)},
        cases: c ? {...c.cases} : {bad: 0, typical: 0, good: 0},
        ...(c?.volatility !== undefined ? {swings: c.volatility} : {}),
        ...(p.tied ? {group: p.tied} : {}),
        ...(p.capped ? {capped: true} : {}),
        ...watchOf(p.watch, p.putBack),
      };
    }),
    leftOut: plan.leftOut.slice(0, 20).map(l => ({
      symbol: l.symbol, ...named(l.symbol), ...(l.score ? {score: part(l.score.total)} : {}), reason: l.reason, ...watchOf(l.watch),
    })),
    mix: {bad: plan.mix.bad.value, typical: plan.mix.typical.value, good: plan.mix.good.value, plainBad: plan.mix.plainBad.value},
  };
}

/**
 * What the Watchlist's AI said of a stock, as the question takes it: its fixed word, its place in its group's order (1
 * to 3) and whether the owner put it back. Only fixed words and numbers: the server adds that AI's few words of why
 * from what it keeps itself (buy-plan-routes.js), so the page sends no text of its own.
 */
function watchOf(w: WatchWord | undefined, putBack?: boolean): Record<string, unknown> {
  if (!w) {
    return putBack ? {putBack: true} : {};
  }
  return {watch: {word: w.word, ...(w.place && w.place > 0 ? {place: w.place} : {})}, ...(putBack ? {putBack: true} : {})};
}

/** The plan's amounts with the AI's changes: MORE and LESS by their percent, DROP to nothing; a pick it skipped stays. */
export function aiAmountsOf(plan: BuyPlan, review: PlanReview): Record<string, number> {
  const said = new Map(review.picks.map(p => [p.symbol, p]));
  return Object.fromEntries(plan.picks.map(p => {
    const s = said.get(p.symbol);
    if (!s || s.action === 'KEEP') {
      return [p.symbol, p.amount];
    }
    return [p.symbol, s.action === 'DROP' ? 0 : Math.max(0, Math.round(p.amount * (1 + s.changePercent / 100)))];
  }));
}

function actionText(action: ReviewAction | undefined, change: number): string {
  if (action === 'DROP') {
    return 'Drop';
  }
  if (action === 'MORE' || action === 'LESS') {
    return `${action === 'MORE' ? 'More' : 'Less'} ${change < 0 ? '−' : '+'}${Math.abs(Math.round(change))}%`;
  }
  return 'Keep';
}

/** The review as the box shows it, its amounts worked out by the engine; none for a plan with no picks. */
export function reviewViewOf(review: PlanReview, plan: BuyPlan, input: BuyPlanInput): ReviewView | undefined {
  if (!plan.picks.length) {
    return undefined;
  }
  const amounts = aiAmountsOf(plan, review);
  const mix = evaluateAmounts(input, amounts);
  const said = new Map(review.picks.map(p => [p.symbol, p]));
  const total = Object.values(amounts).reduce((a, b) => a + b, 0);
  const flags: string[] = [];
  if (total > input.cashToUse + 1) {
    flags.push(`The AI's amounts add up to ${money(total)}, more than the ${money(input.cashToUse)} of cash to use.`);
  }
  if (-mix.bad.value > input.lossBudget + 1) {
    flags.push(`Their bad case, ${signedMoney(mix.bad.value)}, is over your loss budget of ${money(input.lossBudget)}.`);
  }
  return {
    verdict: review.verdict === 'AGREE' ? 'The AI agrees with the plan' : 'The AI would change it',
    summary: review.summary,
    asked: review.asked.slice(0, 10),
    rows: plan.picks.map(p => {
      const s = said.get(p.symbol);
      return {
        symbol: p.symbol, action: actionText(s?.action, s?.changePercent ?? 0), planAmount: money(p.amount),
        aiAmount: money(amounts[p.symbol]), why: s?.why ?? '',
      };
    }),
    amounts,
    mix,
    figures: [
      {key: 'invest', label: 'Invest', value: money(total)},
      {key: 'bad', label: 'Bad case', value: signedMoney(mix.bad.value)},
      {key: 'typical', label: 'Typical', value: signedMoney(mix.typical.value)},
      {key: 'good', label: 'Good case', value: signedMoney(mix.good.value)},
    ],
    flags,
    add: review.add,
    watch: review.watch,
    sources: review.sources,
  };
}

/** The Watchlist's AI view of a pick: its word and its reason in a few words. */
export type WatchView = { symbol: string, view: 'BUY SOME' | 'WAIT' | 'AVOID', short: string };

/**
 * The third line of the box's headline: where the AI differs from the plan, or where its review stands. Until the
 * plan has a review of its own, the picks the Watchlist's AI would wait on or avoid are named after it (a review found
 * it saying Wait on four picks while the line said only "Not reviewed by the AI yet").
 */
export function aiLineOf(view: ReviewView | undefined, step?: ReviewStep, watch: WatchView[] = []): HeadLine {
  if (!view) {
    const [text, tip] = WAITING[step ?? 'none'];
    const said = watchSaid(watch);
    return said
      ? {key: 'ai', text: `${text}; the Watchlist's AI says ${said.text}`, tag: 'AI', tip: `${tip}\n${said.tip}`}
      : {key: 'ai', text, tag: 'AI', tip};
  }
  const differs = view.rows.filter(r => r.action !== 'Keep');
  const text = (differs.length
    ? `Where the AI differs: ${differs.map(r => `${r.symbol} ${r.action.charAt(0).toLowerCase()}${r.action.slice(1)}`).join(', ')}`
    : view.verdict) + (view.flags.length ? '; its amounts are flagged' : '');
  return {key: 'ai', text, tag: 'AI', tip: view.summary || view.verdict};
}

/** "wait on RIVN, ORCL, avoid GEV", with each one's reason for the tip; nothing when it would buy them all. */
function watchSaid(watch: WatchView[]): { text: string, tip: string } | undefined {
  const wait = watch.filter(w => w.view === 'WAIT'), avoid = watch.filter(w => w.view === 'AVOID');
  if (!wait.length && !avoid.length) {
    return undefined;
  }
  const names = (ws: WatchView[]) => ws.map(w => w.symbol).join(', ');
  const text = [...(wait.length ? [`wait on ${names(wait)}`] : []), ...(avoid.length ? [`avoid ${names(avoid)}`] : [])].join(', ');
  const each = [...wait, ...avoid].map(w => `${w.symbol}: ${w.view === 'WAIT' ? 'wait' : 'avoid'}` +
    (w.short ? `, ${w.short.charAt(0).toLowerCase()}${w.short.slice(1)}` : ''));
  return {text, tip: `The Watchlist's AI, asked of each stock on its own, not of this plan (not tested): ${each.join('; ')}.`};
}

/** The AI's line while there is no review of the plan shown: the line, then its reason. */
const WAITING: Record<ReviewStep | 'none', [string, string]> = {
  'none': ['Not reviewed by the AI yet',
    '"Ask AI to review" in this box gets the AI’s view of each pick: keep, more, less or drop, with its reason. Not tested.'],
  'asking': ['The AI is reviewing the plan', 'It can take five minutes. The plan stays as it is until you use the AI’s amounts.'],
  'busy': ['The AI is answering another question', 'The AI takes one question at a time: ask again in a minute.'],
  'not-installed': ['No AI review: Claude Code is not set up', 'The AI review runs through Claude Code on this computer, which is not set up.'],
  'failed': ['The AI could not review the plan this time', 'Nothing was changed. "Ask again" tries once more.'],
};
