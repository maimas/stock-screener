import {correlationMatrix, FALL_LIFT, mixRisk, positionRisk, Z10} from './mix-model';

// The Buy Plan's model of a mix of stocks: each position's tested cases give its centre and spread, and the spreads
// combine through how the stocks move together, raised for a fall. Made-up amounts only.
describe('mix-model', () => {
  const volatile = {bad: 41, typical: 2.4, good: 85};

  describe('positionRisk', () => {
    it('reads a tested position as a centre between its bad and good case and a spread that reaches both', () => {
      const p = positionRisk({symbol: 'AAA', amount: 1000, cases: volatile});
      expect(p.centre).toBeCloseTo(220, 6);
      expect(p.spread).toBeCloseTo(1260 / (2 * Z10), 6);
      expect(p.centre - Z10 * p.spread).toBeCloseTo(-410, 6);
      expect(p.centre + Z10 * p.spread).toBeCloseTo(850, 6);
      expect(p.typical).toBeCloseTo(24, 6);
      expect(p.tag).toBe('Tested');
    });

    it('reads a holding without tested cases from its own yearly swings over half a year, centred on nothing', () => {
      const p = positionRisk({symbol: 'FUND', amount: 1000, volatility: 40});
      expect(p.centre).toBe(0);
      expect(p.spread).toBeCloseTo(1000 * 0.40 * Math.SQRT1_2, 6);
      expect(p.typical).toBe(0);
      expect(p.tag).toBe('Estimate');
    });
  });

  describe('correlationMatrix', () => {
    it('puts the set average where a pair is unknown, shrinks halfway to it and raises every pair for a fall', () => {
      const m = correlationMatrix([[1, 0.2, undefined], [0.2, 1, 0.6], [undefined, 0.6, 1]]);
      // average of the known pairs: 0.4; the unknown pair takes it.
      const lifted = (r: number) => r + FALL_LIFT * (1 - r);
      expect(m[0][1]).toBeCloseTo(lifted((0.2 + 0.4) / 2), 9);
      expect(m[1][2]).toBeCloseTo(lifted((0.6 + 0.4) / 2), 9);
      expect(m[0][2]).toBeCloseTo(lifted(0.4), 9);
      expect(m[2][0]).toBe(m[0][2]);
      expect(m[1][1]).toBe(1);
    });

    it('assumes 0.3 between stocks when nothing is known of any pair', () => {
      const m = correlationMatrix([[1, undefined], [undefined, 1]]);
      expect(m[0][1]).toBeCloseTo(0.3 + FALL_LIFT * 0.7, 9);
    });
  });

  describe('mixRisk', () => {
    it('adds the spreads in full for stocks that move as one, and as squares for stocks that do not', () => {
      const a = positionRisk({symbol: 'AAA', amount: 1000, cases: volatile});
      const b = positionRisk({symbol: 'BBB', amount: 1000, cases: volatile});
      expect(mixRisk([a, b], [[1, 1], [1, 1]]).spread).toBeCloseTo(2 * a.spread, 6);
      expect(mixRisk([a, b], [[1, 0], [0, 1]]).spread).toBeCloseTo(Math.SQRT2 * a.spread, 6);
    });

    it('gives the mix bad, typical and good case, and the plain sum the page showed until now', () => {
      const a = positionRisk({symbol: 'AAA', amount: 1000, cases: volatile});
      const b = positionRisk({symbol: 'BBB', amount: 2000, cases: {bad: 23, typical: 4.3, good: 41}});
      const mix = mixRisk([a, b], [[1, 0.5], [0.5, 1]]);
      expect(mix.centre).toBeCloseTo(220 + 180, 6);
      expect(mix.bad).toBeCloseTo(mix.centre - Z10 * mix.spread, 6);
      expect(mix.good).toBeCloseTo(mix.centre + Z10 * mix.spread, 6);
      expect(mix.typical).toBeCloseTo(24 + 86, 6);
      expect(mix.plainBad).toBeCloseTo(-(410 + 460), 6);
      expect(mix.bad).toBeGreaterThan(mix.plainBad);
    });

    it('splits the risk between the positions so that the shares add up to one', () => {
      const a = positionRisk({symbol: 'AAA', amount: 1000, cases: volatile});
      const b = positionRisk({symbol: 'BBB', amount: 1000, cases: volatile});
      const c = positionRisk({symbol: 'CCC', amount: 3000, cases: {bad: 23, typical: 4.3, good: 41}});
      const mix = mixRisk([a, b, c], correlationMatrix([[1, 0.7, 0.1], [0.7, 1, 0.1], [0.1, 0.1, 1]]));
      const total = mix.contributions.reduce((sum, it) => sum + it.share, 0);
      expect(total).toBeCloseTo(1, 9);
      expect(mix.contributions[0].share).toBeCloseTo(mix.contributions[1].share, 9);
      expect(mix.contributions.map(it => it.symbol)).toEqual(['AAA', 'BBB', 'CCC']);
    });

    // Pre-registered #8: three stocks bought together, 1 in 10 did worse than -21.7%, against -32.5% for one (0.67).
    it('reproduces #8: three volatile stocks at a fall correlation near 0.42 have 0.67 of one stock\'s bad case', () => {
      const three = ['AAA', 'BBB', 'CCC'].map(symbol => positionRisk({symbol, amount: 1000, cases: volatile}));
      const at = (rho: number) => mixRisk(three, [[1, rho, rho], [rho, 1, rho], [rho, rho, 1]]).bad / 3000;
      const alone = mixRisk([positionRisk({symbol: 'AAA', amount: 3000, cases: volatile})], [[1]]).bad / 3000;
      expect(at(0.4225) / alone).toBeCloseTo(21.7 / 32.5, 2);
    });

    it('lifts the same-week DIP BUYs\' correlation of about 0.2 to that 0.42 for a fall', () => {
      expect(correlationMatrix([[1, 0.2], [0.2, 1]])[0][1]).toBeCloseTo(0.42, 2);
    });
  });
});
