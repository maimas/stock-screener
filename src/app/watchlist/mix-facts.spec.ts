import {makeStock} from "./testing/fixtures";
import {mixFacts} from "./mix-facts";

function path(cycle: number[], start = 100, returns = 252): number[] {
  const closes = [start];
  for (let i = 0; i < returns; i++) {
    closes.push(closes[closes.length - 1] * (1 + cycle[i % cycle.length]));
  }
  return closes;
}
const A = [0.02, 0.02, -0.02, -0.02], B = [0.02, -0.02, 0.02, -0.02], C = [0.02, -0.02, -0.02, 0.02];

describe('mixFacts', () => {
  const chipOne = makeStock({symbol: 'AAA', sector: 'Technology', closes: path(A)});
  const chipTwo = makeStock({symbol: 'BBB', sector: 'Technology', closes: path(A, 50)});
  const power = makeStock({symbol: 'CCC', sector: 'Utilities', closes: path(B)});
  const other = makeStock({symbol: 'DDD', sector: 'Industrials', closes: path(C)});

  // The same names as beside "What you own" (the owner, 2026-11-29, found "about 2 separate bets" and "Most money in"
  // unclear there): "Moved like 1 stock today, 3 after", "Biggest sector".
  it('says how many separate stocks they moved like and the biggest sector, today and after the ticked stocks are bought', () => {
    const facts = mixFacts([{stock: chipOne, value: 5000}, {stock: chipTwo, value: 5000}],
      [{stock: power, value: 5000}, {stock: other, value: 5000}]);
    expect(facts.map(it => it.label)).toEqual(['Moved like', 'Biggest sector']);
    expect(facts[0].value).toBe('1 stock today, 3 after');
    const spread = mixFacts([{stock: chipOne, value: 5000}, {stock: power, value: 5000}], [{stock: other, value: 5000}]);
    expect(spread[0].value).withContext('the first figure says what it counts').toBe('2 stocks today, 3 after');
    expect(facts[1].value).toBe('Technology 100% today, 50% after');
    expect(facts[0].tip).toContain('past year');
  });

  it('names the new sector when the money would be mostly elsewhere after', () => {
    const facts = mixFacts([{stock: chipOne, value: 1000}], [{stock: power, value: 9000}]);
    expect(facts.find(it => it.label === 'Biggest sector')!.value).toBe('Technology 100% today; Utilities 90% after');
  });

  it('adds money to a stock already held instead of counting it twice', () => {
    const facts = mixFacts([{stock: chipOne, value: 5000}, {stock: power, value: 5000}], [{stock: chipOne, value: 10000}]);
    expect(facts.find(it => it.label === 'Biggest sector')!.value).toBe('Technology 75% after');
  });

  it('says nothing when nothing would be bought', () => {
    expect(mixFacts([{stock: chipOne, value: 5000}], [])).toEqual([]);
    expect(mixFacts([{stock: chipOne, value: 5000}], [{stock: power, value: 0}])).toEqual([]);
  });
});
