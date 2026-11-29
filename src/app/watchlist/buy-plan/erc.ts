/**
 * Equal risk contribution: the weights (adding up to 1) at which every position carries the same share of the
 * mix's spread. With stocks that move independently that is "in inverse proportion to the swings"; a group that
 * moves together gets less than its members would alone, as if it were nearer to one bet.
 *
 * Solved by cyclical coordinate descent: for each position in turn, the weight that gives it the target
 * contribution with the others fixed is the positive root of a quadratic. It converges for correlations that are
 * not negative definite, as `correlationMatrix` gives, and gives the same answer every time.
 */
const TOLERANCE = 1e-12;
const MAX_ROUNDS = 500;

/**
 * @param spreadPerDollar each position's spread per dollar invested (`positionRisk(...).spread / amount`)
 * @param rho the correlation between each pair of positions
 */
export function equalRiskWeights(spreadPerDollar: number[], rho: number[][]): number[] {
  const n = spreadPerDollar.length;
  if (n === 0) {
    return [];
  }
  const sigma = spreadPerDollar.map(s => Math.max(s, 1e-9));
  const x = sigma.map(s => 1 / s);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let others = 0;
      for (let j = 0; j < n; j++) {
        if (j !== i) {
          others += rho[i][j] * sigma[j] * x[j];
        }
      }
      const c = sigma[i] * others;
      const a = sigma[i] * sigma[i];
      const next = (-c + Math.sqrt(c * c + 4 * a)) / (2 * a);
      moved = Math.max(moved, Math.abs(next - x[i]) / Math.max(next, 1e-12));
      x[i] = next;
    }
    if (moved < TOLERANCE) {
      break;
    }
  }
  const total = x.reduce((sum, v) => sum + v, 0);
  return x.map(v => v / total);
}
