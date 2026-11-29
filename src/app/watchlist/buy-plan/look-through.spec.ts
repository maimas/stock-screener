import {afterPurchase, fundHoldingsOf, lookThrough} from './look-through';

// What a portfolio really owns: a fund is opened up into its largest holdings (MSN gives the top 10 with their
// weights), so a stock held through funds counts beside the shares held directly. Made-up symbols and amounts.
describe('look-through', () => {
  describe('fundHoldingsOf', () => {
    it('reads the holdings MSN gives with a fund\'s quote', () => {
      const stock = {fund: {holdings: [
        {entity: {symbol: 'AAA', displayName: 'Aaa Corp'}, percentage: 20.19},
        {entity: {symbol: 'BBB'}, percentage: 9.5},
        {entity: {displayName: 'no symbol'}, percentage: 3},
        {entity: {symbol: 'CCC'}},
      ]}};
      expect(fundHoldingsOf(stock)).toEqual([{symbol: 'AAA', percentage: 20.19}, {symbol: 'BBB', percentage: 9.5}]);
    });

    it('gives nothing for a stock, or for a fund without holdings', () => {
      expect(fundHoldingsOf({})).toEqual([]);
      expect(fundHoldingsOf(undefined)).toEqual([]);
      expect(fundHoldingsOf({fund: {}})).toEqual([]);
    });
  });

  describe('lookThrough', () => {
    const funds = {
      FND1: [{symbol: 'AAA', percentage: 20}, {symbol: 'BBB', percentage: 10}],
      FND2: [{symbol: 'AAA', percentage: 5}],
    };

    it('adds what funds hold of a stock to what is held of it directly, largest first', () => {
      const seen = lookThrough([
        {symbol: 'FND1', value: 10_000}, {symbol: 'FND2', value: 4_000}, {symbol: 'AAA', value: 1_000}, {symbol: 'DDD', value: 500},
      ], funds, 20_000);
      expect(seen.exposures.map(e => e.symbol)).toEqual(['AAA', 'BBB', 'DDD']);
      const aaa = seen.exposures[0];
      expect(aaa.direct).toBe(1_000);
      expect(aaa.viaFunds).toEqual([{fund: 'FND1', dollars: 2_000}, {fund: 'FND2', dollars: 200}]);
      expect(aaa.total).toBe(3_200);
      expect(aaa.share).toBeCloseTo(0.16, 9);
      expect(seen.exposures[1]).toEqual({symbol: 'BBB', direct: 0, viaFunds: [{fund: 'FND1', dollars: 1_000}], total: 1_000, share: 0.05});
    });

    it('says how much of each fund it could see into', () => {
      const seen = lookThrough([{symbol: 'FND1', value: 10_000}, {symbol: 'FND2', value: 4_000}], funds, 14_000);
      expect(seen.funds).toEqual([{symbol: 'FND1', value: 10_000, seenPercent: 30}, {symbol: 'FND2', value: 4_000, seenPercent: 5}]);
    });

    it('counts a fund that is not opened up as itself', () => {
      const seen = lookThrough([{symbol: 'FND9', value: 2_000}], funds, 2_000);
      expect(seen.exposures).toEqual([{symbol: 'FND9', direct: 2_000, viaFunds: [], total: 2_000, share: 1}]);
      expect(seen.funds).toEqual([]);
    });
  });

  describe('afterPurchase', () => {
    it('adds what a purchase buys directly, from cash, so the portfolio is worth the same', () => {
      const funds = {FND1: [{symbol: 'AAA', percentage: 20}]};
      const seen = lookThrough([{symbol: 'FND1', value: 10_000}], funds, 20_000);
      const after = afterPurchase(seen, {AAA: 1_000, NEW: 4_000}, 20_000);
      expect(after.map(e => e.symbol)).toEqual(['NEW', 'AAA']);
      expect(after[1]).toEqual({symbol: 'AAA', direct: 1_000, viaFunds: [{fund: 'FND1', dollars: 2_000}], total: 3_000, share: 0.15});
      expect(after[0].share).toBeCloseTo(0.2, 9);
      expect(seen.exposures[0].total).toBe(2_000);
    });
  });
});
