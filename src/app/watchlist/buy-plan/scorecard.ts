/**
 * The Buy Plan's scorecard. Three parts from 0 to 100, each with the facts behind it in plain words:
 * - Tested: what the backtests found for stocks that swing like it (its bad and typical case, ×1.15 on the bad case
 *   when the company is losing money), less when it is beyond what the tests saw.
 * - Fit: how little it moved with what is already owned over the past year (funds by their own prices), less when
 *   the portfolio already holds a lot of it through funds or directly.
 * - Context: analysts' target and rating, results within a week, debt, profit, margins: facts no test used.
 * No weighting was ever tested; the weights are the owner's to change and the shadow books judge them.
 * No Angular: the recorder runs it too.
 */
import type {Cases} from './mix-model';

export type CandidateContext = {
  /** Analysts' middle target against today's price, in %. */
  targetPercent?: number
  /** Analysts' average rating, 1 (strong buy) to 5 (sell). */
  rating?: number
  /** Days until the next results. */
  resultsInDays?: number
  highDebt?: boolean
  marginsAboveIndustry?: boolean
};

export type ScoreInput = {
  symbol: string
  cases: Cases
  volatility?: number
  beyondTests?: boolean
  losingMoney?: boolean
  context: CandidateContext
  /** Value-weighted correlation with what is owned over the past year; none when nothing could be compared. */
  correlationWithOwned?: number
  /** What the portfolio already holds of it, directly and through funds, as a share of its value (0 to 1). */
  ownedShare: number
  /** What `ownedShare` is a share of, for the note: "the portfolio" unless other portfolios count too. */
  ownedWhere?: string
};

export type Score = {
  tested: number
  fit: number
  context: number
  total: number
  /** The facts behind each part, for the why. */
  notes: { tested: string[], fit: string[], context: string[] }
};

export type Weights = { fit: number, tested: number, context: number };

export const WEIGHTS: Weights = {fit: 45, tested: 35, context: 20};

/** Points of the portfolio already in a stock before the fit part takes off for it. */
const OWNED_FREE_PERCENT = 5;

export function scoreOf(input: ScoreInput, weights: Weights = WEIGHTS): Score {
  const notes: Score['notes'] = {tested: [], fit: [], context: []};

  let tested = 100 - 1.2 * input.cases.bad + 2 * input.cases.typical;
  // The typical case counts here but is not named: the owner, 2026-11-29, "worst and best case should be sufficient".
  notes.tested.push(`tested bad case −${round(input.cases.bad)}%`);
  if (input.volatility !== undefined) {
    notes.tested.unshift(`swings ${Math.round(input.volatility)}% a year`);
  }
  if (input.beyondTests) {
    tested -= 25;
    notes.tested.push('beyond what the tests saw');
  }

  let fit = 50;
  if (input.correlationWithOwned !== undefined && Number.isFinite(input.correlationWithOwned)) {
    const r = Math.max(0, Math.min(1, input.correlationWithOwned));
    fit = 100 * (1 - r);
    notes.fit.push(`moved ${togetherness(input.correlationWithOwned)} what you own`);
  } else {
    notes.fit.push('nothing owned to compare it with');
  }
  const ownedPercent = input.ownedShare * 100;
  if (ownedPercent > OWNED_FREE_PERCENT) {
    fit -= 10 * (ownedPercent - OWNED_FREE_PERCENT);
    notes.fit.push(`${Math.round(ownedPercent)}% of ${input.ownedWhere ?? 'the portfolio'} already in it`);
  }

  let context = 50;
  const c = input.context;
  if (c.targetPercent !== undefined) {
    context += Math.max(0, Math.min(60, c.targetPercent)) / 60 * 20;
    notes.context.push(`analysts' target ${signed(Math.round(c.targetPercent))}%`);
  }
  if (c.rating !== undefined) {
    context += (3 - c.rating) / 2 * 15;
    // Which end is good, said (a blind review, 2026-11-29: "rating 1.4" alone did not say).
    notes.context.push(`analysts rate it ${c.rating.toFixed(1)} (1 best, 5 worst)`);
  }
  if (c.resultsInDays !== undefined && c.resultsInDays <= 7) {
    context -= 15;
    notes.context.push(`results in ${c.resultsInDays} day${c.resultsInDays === 1 ? '' : 's'}`);
  }
  if (c.highDebt) {
    context -= 10;
    notes.context.push('high debt');
  }
  if (input.losingMoney) {
    context -= 10;
    notes.context.push('losing money');
  }
  if (c.marginsAboveIndustry) {
    context += 5;
    notes.context.push('margins above its industry');
  }

  const parts = {tested: clamp(tested), fit: clamp(fit), context: clamp(context)};
  const sum = weights.fit + weights.tested + weights.context;
  const total = (weights.fit * parts.fit + weights.tested * parts.tested + weights.context * parts.context) / sum;
  return {...parts, total, notes};
}

function clamp(x: number): number {
  return Math.max(0, Math.min(100, x));
}

function round(x: number): number {
  return Math.round(x * 10) / 10;
}

function signed(x: number): string {
  return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(round(x));
}

/** How closely two stocks moved together over the past year, in words: the correlation said without the number. */
function togetherness(r: number): string {
  if (r < 0) {
    return 'apart from';
  }
  return `${r < 0.3 ? 'little' : r < 0.6 ? 'partly' : 'closely'} with`;
}
