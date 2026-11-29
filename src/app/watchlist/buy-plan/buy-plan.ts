/**
 * The Buy Plan engine: from a portfolio, its cash and the stocks it could add, which to buy, how much of each, how
 * much to keep as cash, how risky the mix is, and the why of every number. Deterministic and free of Angular, so the
 * recorder can run it for the shadow books. The design and its constants: docs/buy-plan.md.
 *
 * Steps: score every candidate (scorecard.ts), pick the best while counting against a stock each pick already in
 * its tied group, size the picks so each carries the same share of the mix's risk (erc.ts, mix-model.ts), invest
 * as much as keeps the plan's bad case within the owner's loss budget (never more than the cash to use), keep every
 * pick within the owner's limit for one stock, drop a pick too small to matter while more than three remain.
 */
import {Cases, correlationMatrix, FALL_LIFT, MixRisk, mixRisk, positionRisk, PositionRisk, Tag} from './mix-model';
import {equalRiskWeights} from './erc';
import {CandidateContext, Score, scoreOf, WEIGHTS, Weights} from './scorecard';

export type PlanCandidate = {
  symbol: string
  /** Tested cases for stocks that swing like it, with the bad case ×1.15 when the company is losing money. */
  cases: Cases
  /** Yearly swings in %. */
  volatility?: number
  /** The letter of its tied group, when it has one. */
  tied?: string
  /** Dollars already held of it directly (counted against the owner's limit for one stock). */
  held?: number
  beyondTests?: boolean
  losingMoney?: boolean
  context: CandidateContext
};

/** What is held, in dollars (funds included): what a candidate's fit is measured against. */
export type PlanHolding = { symbol: string, value: number };

/** The market fund as a yardstick: its yearly swings and its tested typical half-year, in %. */
export type MarketYardstick = { symbol: string, volatility: number, centrePercent: number };

export type PlanConfig = {
  weights: Weights
  maxPositions: number
  minPositions: number
  /** A pick under this share of the plan is dropped while more than `minPositions` remain. */
  minShare: number
  /** Score points taken off a candidate for each pick already in its tied group. */
  sameGroupPenalty: number
};

export const DEFAULT_CONFIG: PlanConfig = {weights: WEIGHTS, maxPositions: 8, minPositions: 3, minShare: 0.05, sameGroupPenalty: 15};

export type BuyPlanInput = {
  /** Dollars: positions at today's prices plus cash. */
  portfolioValue: number
  /** Dollars the plan may spend: the cash above what the owner keeps outside stocks. */
  cashToUse: number
  /** Dollars the owner keeps outside stocks, for the why. */
  keep?: number
  /** Dollars: the most the owner accepts losing on this purchase in a bad half-year. */
  lossBudget: number
  /** The owner's limit for one stock: its bad case may cost at most this % of the portfolio. */
  limitPercent: number
  candidates: PlanCandidate[]
  holdings: PlanHolding[]
  /** The measured correlation of two symbols' daily returns over the past year; undefined when it cannot be measured. */
  correlation: (a: string, b: string) => number | undefined
  /** Dollars of a symbol already owned, directly and through funds (look-through.ts). */
  owned: (symbol: string) => number
  /** What `owned` is a share of: the portfolio's value unless the owner counts other portfolios too. */
  ownedBase?: number
  /** Where `owned` was counted, for the reasons: "the portfolio" unless other portfolios count too. */
  ownedWhere?: string
  /** Symbols the owner asked to leave out. */
  leaveOut?: string[]
  market?: MarketYardstick
  config?: Partial<PlanConfig>
};

/** A figure with what it rests on and its reason. */
export type PlanFigure = { value: number, tag: Tag, why: string };

/** The plan card's field for the limit for one stock, as it is labelled there (sizing.ts LIMIT_LABEL). */
export const LIMIT_NAME = 'Most I can lose on one stock';

export type Pick = {
  symbol: string
  /** Dollars to buy. */
  amount: number
  /** Share of the plan's dollars (0 to 1). */
  share: number
  /** Share of the plan's risk (0 to 1). */
  riskShare: number
  score: Score
  /** The score it was picked on: its score less the deduction for each pick before it in its tied group. */
  adjusted: number
  tag: Tag
  /** Dollars: this pick's own tested bad (negative), typical and good case. */
  bad: number
  typical: number
  good: number
  /** Why this stock: its score and the facts behind it. */
  why: string
  /** Why this amount. */
  amountWhy: string
  /** Held down by the owner's limit for one stock. */
  capped: boolean
  /** The letter of its tied group, when it has one. */
  tied?: string
};

/** Why a stock is not in the plan, as a code for the AI's review: the owner left it out, its tied group, its score, too small. */
export type LeftOutReason = 'owner' | 'group' | 'score' | 'small';
export type LeftOut = { symbol: string, why: string, reason: LeftOutReason, score?: Score };

export type Alternative = {
  name: string
  /** The rule in words. */
  rule: string
  amounts: Record<string, number>
  bad: number
  typical: number
  good: number
  plainBad: number
};

export type PlanMix = {
  bad: PlanFigure
  typical: PlanFigure
  good: PlanFigure
  plainBad: PlanFigure
  budget: PlanFigure
  /** What carries the most of the risk: a tied group ("Group A") or a stock on its own. */
  topGroup?: PlanFigure & { name: string }
  /** Each stock's share of the mix's risk (0 to 1), by symbol: the bar in each row of the picks. */
  riskShares: Record<string, number>
};

export type BuyPlan = {
  picks: Pick[]
  leftOut: LeftOut[]
  /** Dollars. */
  invested: number
  kept: PlanFigure
  mix: PlanMix
  alternatives: Alternative[]
  /** What the model assumes, in words. */
  assumptions: string[]
  /** Why there is no plan, when there is none. */
  empty?: string
};

export const ASSUMPTIONS: string[] = [
  'Bad and good case: each pick\'s tested 1-in-10 cases for stocks that swing like it, over half a year.',
  `How the picks move together: a year of daily prices, each pair shrunk half-way to the average pair and raised ` +
  `${Math.round(FALL_LIFT * 100)}% of the way to moving as one, for a fall; set so that three stocks reproduce the tested ` +
  `"three beat one" (bad case 22% against 33%).`,
  'Typical: the tested middle result of stocks that swing like each pick, added up.',
  'The score\'s weights (fit 45, tested 35, context 20) were not tested; the shadow books record how the plan does.',
];

type Scored = { c: PlanCandidate, score: Score, adjusted: number, ownCorrelation?: number };

export function buildBuyPlan(input: BuyPlanInput): BuyPlan {
  const config: PlanConfig = {...DEFAULT_CONFIG, ...input.config};
  if (input.candidates.length === 0) {
    return emptyPlan(input, 'No stock is marked DIP BUY that this portfolio could add: the plan has nothing to pick from.');
  }
  if (!(input.cashToUse > 0)) {
    return emptyPlan(input, input.keep
      ? `No cash to use: your cash is within the ${money(input.keep)} you keep outside stocks.`
      : 'No cash to use: enter the portfolio\'s cash to get a plan.');
  }

  const leaveOut = new Set((input.leaveOut ?? []).map(s => s.toUpperCase()));
  const leftOut: LeftOut[] = [];
  const pool: Scored[] = [];
  const ownedBase = input.ownedBase ?? input.portfolioValue;
  for (const c of input.candidates) {
    const ownCorrelation = withOwned(c.symbol, input);
    const score = scoreOf({
      symbol: c.symbol, cases: c.cases, volatility: c.volatility, beyondTests: c.beyondTests, losingMoney: c.losingMoney,
      context: c.context, correlationWithOwned: ownCorrelation,
      ownedShare: ownedBase > 0 ? input.owned(c.symbol) / ownedBase : 0,
      ...(input.ownedWhere ? {ownedWhere: input.ownedWhere} : {}),
    }, config.weights);
    if (leaveOut.has(c.symbol.toUpperCase())) {
      leftOut.push({symbol: c.symbol, why: 'You left it out.', reason: 'owner', score});
    } else {
      pool.push({c, score, adjusted: score.total, ownCorrelation});
    }
  }

  // Pick the best, counting against a stock each pick already in its tied group.
  const picked: Scored[] = [];
  const inGroup = new Map<string, number>();
  const adjusted = (s: Scored) => s.score.total - config.sameGroupPenalty * (s.c.tied ? inGroup.get(s.c.tied) ?? 0 : 0);
  const order = (a: Scored, b: Scored) => adjusted(b) - adjusted(a) || a.c.symbol.localeCompare(b.c.symbol);
  while (picked.length < config.maxPositions && pool.length > 0) {
    pool.sort(order);
    const best = pool.shift()!;
    best.adjusted = adjusted(best);
    picked.push(best);
    if (best.c.tied) {
      inGroup.set(best.c.tied, (inGroup.get(best.c.tied) ?? 0) + 1);
    }
  }
  pool.sort(order);
  const last = picked[picked.length - 1];
  for (const s of pool) {
    s.adjusted = adjusted(s);
    const mates = s.c.tied ? inGroup.get(s.c.tied) ?? 0 : 0;
    leftOut.push({symbol: s.c.symbol, why: notPickedWhy(s, last, inGroup, config), reason: mates > 0 ? 'group' : 'score', score: s.score});
  }

  // Size, invest within the budget, keep within the limit, drop what is too small.
  let sized = sizePicks(picked, input);
  while (sized.picks.length > config.minPositions) {
    const total = sized.amounts.reduce((a, b) => a + b, 0);
    let smallest = 0;
    sized.amounts.forEach((a, i) => { if (a < sized.amounts[smallest]) smallest = i; });
    if (sized.amounts[smallest] >= config.minShare * total) {
      break;
    }
    const dropped = sized.picks[smallest];
    leftOut.push({
      symbol: dropped.c.symbol, score: dropped.score, reason: 'small',
      why: `Left out as too small to matter: it would get ${money(sized.amounts[smallest])}, under ` +
        `${Math.round(config.minShare * 100)}% of the plan (${money(config.minShare * total)}).`,
    });
    sized = sizePicks(sized.picks.filter((_, i) => i !== smallest), input);
  }

  const amounts = sized.amounts.map(a => Math.floor(a));
  const symbols = sized.picks.map(s => s.c.symbol);
  const rho = correlationMatrix(rawMatrix(symbols, input.correlation));
  const positions = sized.picks.map((s, i) => positionRisk({symbol: s.c.symbol, amount: amounts[i], cases: s.c.cases}));
  const mix = mixRisk(positions, rho);
  const invested = amounts.reduce((a, b) => a + b, 0);
  const avgVol = average(sized.picks.map(s => s.c.volatility).filter(isNum));

  const picks: Pick[] = sized.picks.map((s, i) => {
    const amount = amounts[i];
    const riskShare = mix.contributions[i].share;
    return {
      symbol: s.c.symbol, amount, share: invested > 0 ? amount / invested : 0, riskShare, score: s.score, adjusted: s.adjusted, tag: 'Tested',
      bad: -amount * s.c.cases.bad / 100, typical: amount * s.c.cases.typical / 100, good: amount * s.c.cases.good / 100,
      why: pickWhy(s, config), amountWhy: amountWhy(s, amount, riskShare, sized.capped[i], sized.picks, input, avgVol),
      capped: sized.capped[i],
      ...(s.c.tied ? {tied: s.c.tied} : {}),
    };
  });

  return {
    picks,
    leftOut,
    invested,
    kept: keptFigure(input, invested, mix, sized.limitedBy),
    mix: mixFigures(mix, input, groupsOf(sized.picks.map(s => s.c), mix), 'the plan'),
    alternatives: alternativesFor(sized.picks.map(s => s.c), invested, rho, input.market),
    assumptions: ASSUMPTIONS,
  };
}

/** The mix figures of the owner's own amounts (symbols of candidates, or the market yardstick), with their reasons. */
export function evaluateAmounts(input: BuyPlanInput, amounts: Record<string, number>): PlanMix {
  const chosen = Object.entries(amounts).filter(([, a]) => a > 0);
  const positions: PositionRisk[] = [];
  const candidates: PlanCandidate[] = [];
  for (const [symbol, amount] of chosen) {
    const c = input.candidates.find(it => it.symbol === symbol);
    if (c) {
      positions.push(positionRisk({symbol, amount, cases: c.cases}));
      candidates.push(c);
    } else if (input.market?.symbol === symbol) {
      positions.push(positionRisk({symbol, amount, volatility: input.market.volatility, centrePercent: input.market.centrePercent}));
    }
  }
  const rho = correlationMatrix(rawMatrix(positions.map(p => p.symbol), input.correlation));
  const mix = mixRisk(positions, rho);
  return mixFigures(mix, input, groupsOf(candidates, mix), 'your amounts');
}

type Sized = { picks: Scored[], amounts: number[], capped: boolean[], limitedBy: 'budget' | 'cash' | 'limit' };

function sizePicks(picks: Scored[], input: BuyPlanInput): Sized {
  const symbols = picks.map(s => s.c.symbol);
  const rho = correlationMatrix(rawMatrix(symbols, input.correlation));
  const perDollar = picks.map(s => positionRisk({symbol: s.c.symbol, amount: 1, cases: s.c.cases}).spread);
  const w = equalRiskWeights(perDollar, rho);
  const atWeights = mixRisk(picks.map((s, i) => positionRisk({symbol: s.c.symbol, amount: w[i], cases: s.c.cases})), rho);
  const lossPerDollar = -atWeights.bad;
  const byBudget = lossPerDollar > 0 ? input.lossBudget / lossPerDollar : Infinity;
  let limitedBy: Sized['limitedBy'] = byBudget < input.cashToUse ? 'budget' : 'cash';
  const total = Math.min(input.cashToUse, byBudget);

  // The owner's limit for one stock: its bad case, with what is held of it, at most limitPercent of the portfolio.
  const atStake = input.limitPercent / 100 * input.portfolioValue;
  const caps = picks.map(s => Math.max(0, atStake / (s.c.cases.bad / 100) - (s.c.held ?? 0)));
  const amounts = w.map(wi => wi * total);
  const capped = picks.map(() => false);
  for (let round = 0; round < picks.length; round++) {
    let over = false;
    amounts.forEach((a, i) => {
      if (!capped[i] && a > caps[i] + 1e-9) {
        capped[i] = true;
        over = true;
      }
    });
    if (!over) {
      break;
    }
    const fixed = caps.reduce((sum, cap, i) => sum + (capped[i] ? cap : 0), 0);
    const freeWeight = w.reduce((sum, wi, i) => sum + (capped[i] ? 0 : wi), 0);
    const rest = Math.max(0, total - fixed);
    amounts.forEach((_, i) => amounts[i] = capped[i] ? caps[i] : freeWeight > 0 ? w[i] / freeWeight * rest : 0);
    if (freeWeight === 0) {
      limitedBy = 'limit';
    }
  }
  // Moving money to the picks not at their limit can raise the risk: bring the plan back within the budget.
  const mix = mixRisk(picks.map((s, i) => positionRisk({symbol: s.c.symbol, amount: amounts[i], cases: s.c.cases})), rho);
  if (-mix.bad > input.lossBudget && mix.bad < 0) {
    const factor = input.lossBudget / -mix.bad;
    amounts.forEach((_, i) => amounts[i] *= factor);
    limitedBy = 'budget';
  }
  return {picks, amounts, capped, limitedBy};
}

/** Value-weighted correlation of a candidate with what is held; undefined when none can be measured. */
function withOwned(symbol: string, input: BuyPlanInput): number | undefined {
  let weighted = 0, weight = 0;
  for (const h of input.holdings) {
    if (h.symbol === symbol || !(h.value > 0)) {
      continue;
    }
    const r = input.correlation(symbol, h.symbol);
    if (r !== undefined && Number.isFinite(r)) {
      weighted += r * h.value;
      weight += h.value;
    }
  }
  return weight > 0 ? weighted / weight : undefined;
}

function rawMatrix(symbols: string[], correlation: BuyPlanInput['correlation']): (number | undefined)[][] {
  return symbols.map((a, i) => symbols.map((b, j) => i === j ? 1 : correlation(a, b)));
}

function groupsOf(candidates: PlanCandidate[], mix: MixRisk): { letter: string, symbols: string[], share: number }[] {
  const byLetter = new Map<string, { letter: string, symbols: string[], share: number }>();
  candidates.forEach(c => {
    if (!c.tied) {
      return;
    }
    const share = mix.contributions.find(it => it.symbol === c.symbol)?.share ?? 0;
    const g = byLetter.get(c.tied) ?? {letter: c.tied, symbols: [], share: 0};
    g.symbols.push(c.symbol);
    g.share += share;
    byLetter.set(c.tied, g);
  });
  return [...byLetter.values()].filter(g => g.symbols.length >= 2).sort((a, b) => b.share - a.share);
}

function mixFigures(mix: MixRisk, input: BuyPlanInput, groups: ReturnType<typeof groupsOf>, whose: string): PlanMix {
  const budgetPercent = input.portfolioValue > 0 ? input.lossBudget / input.portfolioValue * 100 : 0;
  const top = groups[0];
  const limit = input.limitPercent / 100 * input.portfolioValue;
  return {
    bad: {
      value: mix.bad, tag: 'Estimate',
      why: `1 in 10 half-years would end below ${signedMoney(mix.bad)} for ${whose}: each stock's tested bad case, ` +
        'combined by how the stocks moved together over the past year and raised for a fall.',
    },
    typical: {
      value: mix.typical, tag: 'Tested',
      why: `The tested middle half-year of stocks that swing like these, added up: ${signedMoney(mix.typical)}. ` +
        'Half did better, half worse.',
    },
    good: {
      value: mix.good, tag: 'Estimate',
      why: `1 in 10 half-years would end above ${signedMoney(mix.good)} for ${whose}, by the same model as the bad case.`,
    },
    plainBad: {
      value: mix.plainBad, tag: 'Tested',
      why: `If every stock hit its own tested bad case at once: ${signedMoney(mix.plainBad)}. They rarely all do, ` +
        'which is why the bad case above is milder.',
    },
    budget: {
      value: -input.lossBudget, tag: 'Context',
      why: `Your loss budget for this purchase: the most you accept losing on it in a bad half-year, ` +
        `${money(input.lossBudget)} (${round1(budgetPercent)}% of the portfolio). Yours to change. Not your limit for ` +
        `one stock ("${LIMIT_NAME}" in "Your plan today", ${money(limit)}), which holds down each pick on its own.`,
    },
    ...topRisk(mix, groups, whose),
    riskShares: Object.fromEntries(mix.contributions.map(c => [c.symbol, c.share])),
  };
}

/**
 * What carries the most of the risk: the tied group that carries the most, unless a stock on its own carries more
 * (a review typed one stock's amount 16 times the cash and read "Group A, 0%"). With no group in the mix, a stock is
 * named only when it carries more than half again its even share.
 */
function topRisk(mix: MixRisk, groups: ReturnType<typeof groupsOf>, whose: string): { topGroup?: PlanMix['topGroup'] } {
  const top = groups[0];
  const grouped = new Set(groups.flatMap(g => g.symbols));
  const lone = mix.contributions.filter(c => !grouped.has(c.symbol)).sort((a, b) => b.share - a.share)[0];
  const n = mix.contributions.length;
  if (lone && (top ? lone.share > top.share : n > 1 && lone.share > 1.5 / n)) {
    return {
      topGroup: {
        value: lone.share, tag: 'Estimate', name: lone.symbol,
        why: `${Math.round(lone.share * 100)}% of ${whose}'s risk is in ${lone.symbol} alone: ` +
          (top ? `more than in any group of stocks that moved together.` : `more than its even share, ${Math.round(100 / n)}%.`),
      },
    };
  }
  return top ? {
    topGroup: {
      value: top.share, tag: 'Estimate', name: `Group ${top.letter}`,
      why: `${Math.round(top.share * 100)}% of ${whose}'s risk is in group ${top.letter} ` +
        `(${top.symbols.join(', ')}), which moved together over the past year: closer to one bet than ${top.symbols.length}.`,
    },
  } : {};
}

function keptFigure(input: BuyPlanInput, invested: number, mix: MixRisk, limitedBy: Sized['limitedBy']): PlanFigure {
  const kept = Math.max(0, input.cashToUse - invested);
  const outside = input.keep ? ` The ${money(input.keep)} you keep outside stocks is not part of it.` : '';
  let why: string;
  if (limitedBy === 'budget') {
    why = `Investing ${money(invested)} of your ${money(input.cashToUse)} keeps a bad half-year of the plan near your ` +
      `${money(input.lossBudget)} budget; the other ${money(kept)} stays as cash.`;
  } else if (limitedBy === 'limit') {
    why = `${money(kept)} stays as cash: every pick is at your limit for one stock.`;
  } else {
    why = `All ${money(input.cashToUse)} invested: a bad half-year of the plan, ${signedMoney(mix.bad)}, stays within your ` +
      `${money(input.lossBudget)} budget.`;
  }
  return {value: kept, tag: 'Context', why: why + outside};
}

function pickWhy(s: Scored, config: PlanConfig): string {
  const parts = [s.score.notes.tested.join(', '), s.score.notes.fit.join(', '), s.score.notes.context.join(', ')]
    .filter(p => p.length > 0);
  const deducted = s.score.total - s.adjusted;
  const mates = config.sameGroupPenalty > 0 ? Math.round(deducted / config.sameGroupPenalty) : 0;
  const after = deducted > 0 && s.c.tied
    ? `, ${Math.round(s.adjusted)} after −${Math.round(deducted)} as stock ${mates + 1} of group ${s.c.tied}, which moved together`
    : '';
  return `${s.c.symbol} scores ${Math.round(s.score.total)} of 100 (tested ${Math.round(s.score.tested)}, ` +
    `fit ${Math.round(s.score.fit)}, context ${Math.round(s.score.context)})${after}: ${parts.join('; ')}.`;
}

function amountWhy(s: Scored, amount: number, riskShare: number, capped: boolean, picks: Scored[], input: BuyPlanInput, avgVol: number): string {
  if (capped) {
    const atStake = input.limitPercent / 100 * input.portfolioValue;
    const held = s.c.held ? `, with the ${money(s.c.held)} you hold of it,` : '';
    return `${money(amount)}: held down by your ${input.limitPercent}% limit for one stock: more would put its bad case${held} ` +
      `over ${money(atStake)}.`;
  }
  const mates = s.c.tied ? picks.filter(p => p !== s && p.c.tied === s.c.tied).map(p => p.c.symbol) : [];
  let reason: string;
  if (mates.length > 0) {
    reason = `It moved with ${mates.join(' and ')} (group ${s.c.tied}) over the past year, so they share their part.`;
  } else if (s.c.volatility !== undefined && avgVol > 0) {
    const more = s.c.volatility > avgVol;
    reason = `It swings ${Math.round(s.c.volatility)}% a year, ${more ? 'more' : 'less'} than the picks' average of ` +
      `${Math.round(avgVol)}%, so it gets ${more ? 'less' : 'more'} money.`;
  } else {
    reason = `Its tested bad case is −${s.c.cases.bad}%.`;
  }
  return `${money(amount)}: sized so that it carries the same share of the plan's risk as every pick ` +
    `(${Math.round(riskShare * 100)}%). ${reason}`;
}

function notPickedWhy(s: Scored, last: Scored | undefined, inGroup: Map<string, number>, config: PlanConfig): string {
  if (!last) {
    return 'Not picked.';
  }
  const mates = s.c.tied ? inGroup.get(s.c.tied) ?? 0 : 0;
  let reason: string;
  if (mates > 0) {
    reason = `it would be stock ${mates + 1} from group ${s.c.tied}, which moved together (−${config.sameGroupPenalty * mates} points)`;
  } else {
    const parts: [number, string[]][] = [
      [s.score.tested, s.score.notes.tested], [s.score.fit, s.score.notes.fit], [s.score.context, s.score.notes.context],
    ];
    parts.sort((a, b) => a[0] - b[0]);
    reason = parts[0][1].join(', ') || 'a lower score';
  }
  return `Scored ${Math.round(s.adjusted)} against ${Math.round(last.adjusted)} for ${last.c.symbol}, the last pick ` +
    `(the plan holds at most ${config.maxPositions}): ${reason}.`;
}

function alternativesFor(picks: PlanCandidate[], total: number, rho: number[][], market?: MarketYardstick): Alternative[] {
  const make = (name: string, rule: string, weights: number[]): Alternative => {
    const sum = weights.reduce((a, b) => a + b, 0);
    const amounts: Record<string, number> = {};
    const positions = picks.map((c, i) => {
      const amount = Math.floor(sum > 0 ? weights[i] / sum * total : 0);
      amounts[c.symbol] = amount;
      return positionRisk({symbol: c.symbol, amount, cases: c.cases});
    });
    const mix = mixRisk(positions, rho);
    return {name, rule, amounts, bad: mix.bad, typical: mix.typical, good: mix.good, plainBad: mix.plainBad};
  };
  const groupSize = (c: PlanCandidate) => c.tied ? picks.filter(p => p.tied === c.tied).length : 1;
  const out = [
    make('App\'s split', 'Each stock sized so that its own bad case costs the same: the rule of "Could add".',
      picks.map(c => 1 / c.cases.bad)),
    make('Equal dollars', 'The same amount in every stock.', picks.map(() => 1)),
    make('By own swings', 'Less money in what swings more: in inverse proportion to each stock\'s yearly swings.',
      picks.map(c => 1 / (c.volatility ?? c.cases.bad))),
    make('One bet per group', 'Stocks that moved together count as one bet; every bet carries the same bad case, split evenly inside a group.',
      picks.map(c => 1 / c.cases.bad / groupSize(c))),
  ];
  if (market) {
    const fund = positionRisk({symbol: market.symbol, amount: Math.floor(total), volatility: market.volatility, centrePercent: market.centrePercent});
    out.push({
      name: 'The market fund', rule: `Everything in the market fund (${market.symbol}), as a yardstick.`,
      amounts: {[market.symbol]: Math.floor(total)}, bad: fund.plainBad, typical: fund.typical,
      good: fund.centre + (fund.centre - fund.plainBad), plainBad: fund.plainBad,
    });
  }
  return out;
}

function emptyPlan(input: BuyPlanInput, why: string): BuyPlan {
  const zero = (tag: Tag, text: string): PlanFigure => ({value: 0, tag, why: text});
  return {
    picks: [], leftOut: [], invested: 0, empty: why,
    kept: zero('Context', why),
    mix: {
      bad: zero('Estimate', why), typical: zero('Tested', why), good: zero('Estimate', why), plainBad: zero('Tested', why),
      budget: {value: -input.lossBudget, tag: 'Context', why: `Your loss budget: ${money(input.lossBudget)}.`},
      riskShares: {},
    },
    alternatives: [], assumptions: ASSUMPTIONS,
  };
}

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function average(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** "$1,234". */
export function money(x: number): string {
  return '$' + Math.round(Math.abs(x)).toLocaleString('en-US');
}

/** "+$1,234" or "−$1,234". */
export function signedMoney(x: number): string {
  return (Math.round(x) < 0 ? '−' : '+') + money(x);
}
