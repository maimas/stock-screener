/**
 * The Buy Plan's model of a mix of stocks (no Angular: the recorder runs it too).
 *
 * A position's tested cases are its 1-in-10 bad case, its typical case and its 1-in-10 good case over half a year
 * (`evidence.generated.ts`, by swing group). The model reads them as a centre half-way between the bad and the good
 * case and a spread that reaches both at the 10th and 90th percentile of a normal curve, so that a single position
 * gives back exactly its tested bad and good case. Positions combine through how their prices moved together over the
 * past year, raised for a fall, when stocks move together more than on an average day.
 *
 * The constants are in docs/superpowers/specs/2026-11-28-buy-plan-design.md with how they were chosen: `FALL_LIFT`
 * makes three same-week DIP BUYs (correlation about 0.2) reproduce pre-registered #8, where three stocks bought
 * together had 0.67 of one stock's bad case.
 */

/** The 90th percentile of a standard normal curve: the bad and good case sit this many spreads from the centre. */
export const Z10 = 1.2815515655446004;
/** How far a pair's correlation is raised toward 1 for a fall. */
export const FALL_LIFT = 0.275;
/** The correlation assumed between stocks when not one pair of a set can be measured. */
export const UNKNOWN_CORRELATION = 0.3;

/** What a figure rests on: a backtest, a model on the past year's prices, a fact no test used, or the AI's view. */
export type Tag = 'Tested' | 'Estimate' | 'Context' | 'AI';

/** A stock's tested cases, in % of the amount: `bad` is the loss (41 means −41%). */
export type Cases = { bad: number, typical: number, good: number };

export type PositionInput = {
  symbol: string
  /** Dollars. */
  amount: number
  /** Tested cases, for a stock marked DIP BUY. */
  cases?: Cases
  /** Yearly swings in %, for a holding without tested cases (a fund, an unmarked stock). */
  volatility?: number
  /** A centre in % for a holding without tested cases that has a tested typical result of its own (the market). */
  centrePercent?: number
};

export type PositionRisk = {
  symbol: string
  amount: number
  /** Dollars: the middle of the position's half-year. */
  centre: number
  /** Dollars: one spread; the bad case is `Z10` spreads under the centre. */
  spread: number
  /** Dollars: the tested typical result; 0 where there is none. */
  typical: number
  /** Dollars, negative: the position's own bad case. */
  plainBad: number
  tag: Tag
};

export type MixRisk = {
  /** Dollars. */
  centre: number
  spread: number
  /** Dollars, negative: 1 in 10 half-years end worse than this. */
  bad: number
  /** Dollars: 1 in 10 half-years end better than this. */
  good: number
  /** Dollars: the sum of the positions' tested typical results. */
  typical: number
  /** Dollars, negative: every position at its own bad case at once, as the page added them up before. */
  plainBad: number
  /** Each position's share of the mix's spread, in the order given; the shares add up to 1. */
  contributions: { symbol: string, share: number }[]
};

export function positionRisk(input: PositionInput): PositionRisk {
  const {symbol, amount, cases} = input;
  if (cases) {
    const centre = amount * (cases.good - cases.bad) / 200;
    const spread = amount * (cases.good + cases.bad) / (200 * Z10);
    return {symbol, amount, centre, spread, typical: amount * cases.typical / 100, plainBad: -amount * cases.bad / 100, tag: 'Tested'};
  }
  const centre = amount * (input.centrePercent ?? 0) / 100;
  const spread = amount * (input.volatility ?? 0) / 100 * Math.SQRT1_2;
  return {symbol, amount, centre, spread, typical: centre, plainBad: centre - Z10 * spread, tag: 'Estimate'};
}

/**
 * The correlations the model uses, from the measured ones (`undefined` where a pair could not be measured): an
 * unknown pair takes the set's average, every pair is shrunk half-way to that average (a year of prices measures a
 * pair loosely), then raised toward 1 by `FALL_LIFT` for a fall. The diagonal is 1.
 */
export function correlationMatrix(raw: (number | undefined)[][]): number[][] {
  const n = raw.length;
  const known: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const r = raw[i][j] ?? raw[j][i];
      if (r !== undefined && Number.isFinite(r)) {
        known.push(r);
      }
    }
  }
  const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : UNKNOWN_CORRELATION;
  const m: number[][] = Array.from({length: n}, () => new Array<number>(n).fill(1));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const measured = raw[i][j] ?? raw[j][i];
      const r = measured !== undefined && Number.isFinite(measured) ? measured : average;
      const shrunk = (r + average) / 2;
      const lifted = Math.min(1, shrunk + FALL_LIFT * (1 - shrunk));
      m[i][j] = lifted;
      m[j][i] = lifted;
    }
  }
  return m;
}

/** The mix of `positions`, with `rho[i][j]` the correlation between position i and j (from `correlationMatrix`). */
export function mixRisk(positions: PositionRisk[], rho: number[][]): MixRisk {
  const s = positions.map(p => p.spread);
  const rs = s.map((_, i) => s.reduce((sum, sj, j) => sum + rho[i][j] * sj, 0));
  const variance = s.reduce((sum, si, i) => sum + si * rs[i], 0);
  const spread = Math.sqrt(Math.max(0, variance));
  const centre = positions.reduce((sum, p) => sum + p.centre, 0);
  return {
    centre,
    spread,
    bad: centre - Z10 * spread,
    good: centre + Z10 * spread,
    typical: positions.reduce((sum, p) => sum + p.typical, 0),
    plainBad: positions.reduce((sum, p) => sum + p.plainBad, 0),
    contributions: positions.map((p, i) => ({symbol: p.symbol, share: variance > 0 ? s[i] * rs[i] / variance : 1 / positions.length})),
  };
}
