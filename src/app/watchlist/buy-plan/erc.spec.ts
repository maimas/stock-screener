import {equalRiskWeights} from './erc';
import {mixRisk, PositionRisk} from './mix-model';

// Equal risk contribution: each pick carries the same share of the mix's spread. With stocks that move
// independently that is "less money in what swings more"; with a tied pair, the pair gets less than a loner.
describe('equalRiskWeights', () => {
  const shares = (sigma: number[], rho: number[][], w: number[]) => {
    const positions: PositionRisk[] = w.map((wi, i) => ({
      symbol: 'S' + i, amount: wi, centre: 0, spread: wi * sigma[i], typical: 0, plainBad: 0, tag: 'Tested',
    }));
    return mixRisk(positions, rho).contributions.map(it => it.share);
  };
  const identity = (n: number) => Array.from({length: n}, (_, i) => Array.from({length: n}, (_, j) => i === j ? 1 : 0));

  it('puts money in inverse proportion to the swings when the stocks move independently', () => {
    const w = equalRiskWeights([0.2, 0.4, 0.5], identity(3));
    const raw = [1 / 0.2, 1 / 0.4, 1 / 0.5];
    const sum = raw.reduce((a, b) => a + b, 0);
    raw.forEach((r, i) => expect(w[i]).toBeCloseTo(r / sum, 6));
  });

  it('gives a pair that moves together less than a stock that moves on its own, at equal swings', () => {
    const rho = [[1, 0.8, 0.2], [0.8, 1, 0.2], [0.2, 0.2, 1]];
    const w = equalRiskWeights([0.4, 0.4, 0.4], rho);
    expect(w[0]).toBeCloseTo(w[1], 9);
    expect(w[2]).toBeGreaterThan(w[0] * 1.2);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    shares([0.4, 0.4, 0.4], rho, w).forEach(s => expect(s).toBeCloseTo(1 / 3, 6));
  });

  it('balances the risk for any mix of swings and correlations', () => {
    const sigma = [0.18, 0.24, 0.49, 0.49, 0.6];
    const rho = [
      [1, 0.5, 0.4, 0.4, 0.3],
      [0.5, 1, 0.5, 0.5, 0.4],
      [0.4, 0.5, 1, 0.8, 0.7],
      [0.4, 0.5, 0.8, 1, 0.75],
      [0.3, 0.4, 0.7, 0.75, 1],
    ];
    const w = equalRiskWeights(sigma, rho);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    shares(sigma, rho, w).forEach(s => expect(s).toBeCloseTo(1 / 5, 6));
  });

  it('gives the same answer every time and one weight for one stock', () => {
    const rho = [[1, 0.6], [0.6, 1]];
    expect(equalRiskWeights([0.3, 0.5], rho)).toEqual(equalRiskWeights([0.3, 0.5], rho));
    expect(equalRiskWeights([0.3], [[1]])).toEqual([1]);
    expect(equalRiskWeights([], [])).toEqual([]);
  });
});
