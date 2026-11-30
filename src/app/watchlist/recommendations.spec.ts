import {
  additions, addLabel, equalRiskShare, fitOf, toSell, fitBrief, ORDER_NOTE, recommend, shareText, sizeLabel, sizeOfNew, SizingInput} from "./recommendations";
import {TestedCases} from "./sizing";
import {FIGURES_2026_11_21 as F} from "./testing/figures";
import {makeStock} from "./testing/fixtures";

/** What the tests found for the three kinds of stock, as recorded on 2026-11-21. */
const VOLATILE: TestedCases = {group: 'volatile', lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
const MIDDLE: TestedCases = {group: 'middle', lossPercent: 31, typicalPercent: -0.1, gainPercent: 56};
const CALM: TestedCases = {group: 'calm', lossPercent: 24, typicalPercent: 4.1, gainPercent: 41};

/** The tested plan held three or more stocks; one whose bad case is not known counts as one in between (31%). */
const SPLIT = {atLeast: 3, standIn: 31};

/** A made-up portfolio worth $10,000 with a limit of 20%: it may lose $2,000 on one stock. */
function worth10000(holdings: SizingInput['holdings'], limitPercent = 20): SizingInput {
  return {portfolioValue: 10_000, limitPercent, holdings};
}

describe('equalRiskShare (the share of a portfolio one stock takes when every stock in it carries the same risk)', () => {
  it('gives stocks of one kind equal shares: one of four alike takes a quarter', () => {
    expect(equalRiskShare(41, [41, 41, 41], SPLIT)).toBeCloseTo(0.25, 10);
  });

  it('gives a stock whose bad case is twice as bad half as much, so that the bad case costs the same for both', () => {
    const jumpy = equalRiskShare(40, [20], {atLeast: 2, standIn: 31}), steady = equalRiskShare(20, [40], {atLeast: 2, standIn: 31});
    expect(jumpy).toBeCloseTo(1 / 3, 10);
    expect(steady).toBeCloseTo(2 / 3, 10);
    expect(jumpy * 40).withContext('what the bad case costs, as a share of the portfolio').toBeCloseTo(steady * 20, 10);
  });

  it('counts as if there were three stocks while there are fewer: the tested plan held three or more', () => {
    expect(equalRiskShare(31, [], SPLIT)).toBeCloseTo(1 / 3, 10);
    expect(equalRiskShare(31, [31], SPLIT)).toBeCloseTo(1 / 3, 10);
    expect(equalRiskShare(31, [31, 31, 31], SPLIT)).withContext('four stocks: no padding').toBeCloseTo(1 / 4, 10);
  });

  it('gives the first stock of a portfolio more than a third when it is calm and less when its price swings a lot', () => {
    expect(equalRiskShare(24, [], SPLIT)).toBeCloseTo(31 / 79, 10);     // 39%
    expect(equalRiskShare(41, [], SPLIT)).toBeCloseTo(31 / 113, 10);    // 27%
  });
});

describe('sizeOfNew (the size the plan gives a stock the portfolio does not hold)', () => {
  const threeInBetween = worth10000([
    {symbol: 'AAA', value: 3000, cases: MIDDLE}, {symbol: 'BBB', value: 3000, cases: MIDDLE}, {symbol: 'CCC', value: 3000, cases: MIDDLE},
  ]);

  it('is an equal share for a stock like the ones held: a quarter beside three', () => {
    expect(sizeOfNew(MIDDLE, threeInBetween, F)).toEqual({sharePercent: 25, dollars: 2500, loss: 775, gain: 1400, capped: false});
  });

  it('is smaller for a stock whose price swings more, so that its bad half-year costs the same', () => {
    // 1/41 against three of 1/31: 31 / 154 of the portfolio.
    const size = sizeOfNew(VOLATILE, threeInBetween, F);
    expect(size.sharePercent).toBeCloseTo(20.13, 2);
    expect(size.dollars).toBeCloseTo(2012.99, 2);
    expect(size.loss).withContext('41% of that').toBeCloseTo(825.32, 2);
    expect(size.gain).withContext('85% of that').toBeCloseTo(1711.04, 2);
    expect(size.capped).toBeFalse();
    // The three held would each take 41 / 154 of it, and lose the same in their bad case.
    expect(10_000 * 41 / 154 * 0.31).toBeCloseTo(size.loss, 2);
  });

  it('is never more than fits the limit: the bad case then costs exactly the limit', () => {
    // Nothing held and a limit of 5% ($500): an equal share of the risk would be 27%, but only 12% fits.
    const size = sizeOfNew(VOLATILE, worth10000([], 5), F);
    expect(size.dollars).toBeCloseTo(1219.51, 2);
    expect(size.loss).toBeCloseTo(500, 6);
    expect(size.capped).toBeTrue();
  });

  it('counts a stock held whose bad case is not known as one in between', () => {
    // The stock held, the new one and one more to make three: a third each.
    expect(sizeOfNew(MIDDLE, worth10000([{symbol: 'XXX', value: 5000}]), F).dollars).toBeCloseTo(3333.33, 2);
  });

  it('does not depend on how much of the portfolio is cash', () => {
    const allCash = worth10000([]);
    expect(sizeOfNew(MIDDLE, allCash, F).dollars).toBeCloseTo(3333.33, 2);
  });
});

describe('additions (what can still be added to the stocks held that are marked DIP BUY)', () => {
  /** AAA beside two stocks in between that are above their share. `cases: 'none'`: AAA is not marked DIP BUY now. */
  const held = (aaa: number, o: { cases?: TestedCases | 'none', limitPercent?: number } = {}) => worth10000([
    {symbol: 'AAA', value: aaa, cases: o.cases === 'none' ? undefined : o.cases ?? CALM},
    {symbol: 'BBB', value: 4500, cases: MIDDLE}, {symbol: 'CCC', value: 4500, cases: MIDDLE},
  ], o.limitPercent);

  it('is what a stock is short of its equal share of the risk, and nothing for one that is at or above it', () => {
    // AAA is calm: its share is 31 / 79 of the portfolio, $3,924. It holds $1,000 of that.
    const result = additions(held(1000), F);
    expect(result.map(it => it.symbol)).toEqual(['AAA']);
    expect(result[0].dollars).toBeCloseTo(2924.05, 2);
    expect(result[0].sharePercent).toBeCloseTo(29.24, 2);
    expect(result[0].loss).withContext('24% of what is added').toBeCloseTo(701.77, 2);
    expect(result[0].gain).withContext('41% of what is added').toBeCloseTo(1198.86, 2);
  });

  it('offers nothing while less than a tenth of the stock\'s share is still free', () => {
    expect(additions(held(3600), F)).toEqual([]);
    expect(additions(held(3500), F).map(it => it.symbol)).toEqual(['AAA']);
  });

  it('offers nothing for a stock that is not marked DIP BUY now: the tests say nothing about its bad case', () => {
    expect(additions(held(1000, {cases: 'none'}), F)).toEqual([]);
  });

  it('stops at what fits the limit', () => {
    // A limit of 5% ($500): of a calm stock $2,083 fits, less than its equal share of the risk.
    const result = additions(held(1000, {limitPercent: 5}), F);
    expect(result[0].dollars).toBeCloseTo(1083.33, 2);
    expect(result[0].capped).toBeTrue();
  });
});

describe('recommend (every stock marked DIP BUY that the portfolio does not hold, each with its size)', () => {
  it('lists them from A to Z, which is no order of merit', () => {
    const result = recommend([{symbol: 'ZED', cases: MIDDLE}, {symbol: 'ACME', cases: VOLATILE}], worth10000([]), F);
    expect(result.map(it => it.symbol)).toEqual(['ACME', 'ZED']);
    expect(result[1].size!.dollars).toBeCloseTo(3333.33, 2);
    expect(result[0].cases).toEqual(VOLATILE);
  });

  it('lists them without a size while the portfolio is worth nothing: there is nothing to take a share of', () => {
    expect(recommend([{symbol: 'ACME', cases: VOLATILE}], undefined, F)).toEqual([{symbol: 'ACME', cases: VOLATILE}]);
  });
});

describe('shareText, sizeLabel and addLabel (a size in words)', () => {
  // A whole percent did not seem to agree with the dollars beside it: "9% $3,400" in a portfolio worth $40,000,
  // where the share is 8.5%. One decimal, as in the "% of total" column of what you own.
  // (Made-up amounts: the repository is shared, so no figure of a real account is written into it.)
  it('says a share to one decimal, so that it agrees with the dollars beside it', () => {
    expect([20.13, 20.5, 0.6, 99.6, 8.5, 11.02, 25].map(shareText)).toEqual(['20.1%', '20.5%', '0.6%', '99.6%', '8.5%', '11.0%', '25.0%']);
    expect(3400 / 40_000 * 100).withContext('the share behind "9% $3,400"').toBeCloseTo(8.5, 3);
  });

  it('says "under 0.1%" for a share too small to show', () => {
    expect([0.05, 0.049, 0.01].map(shareText)).toEqual(['0.1%', 'under 0.1%', 'under 0.1%']);
  });

  it('says the share first and the dollars second', () => {
    const size = {sharePercent: 20.13, dollars: 2012.99, loss: 825.32, gain: 1711.04, capped: false};
    expect(sizeLabel(size)).toBe('20.1% ($2,013)');
    expect(addLabel(size)).toBe('add 20.1% ($2,013)');
  });
});

/** 80 daily closes from a repeating cycle of daily returns. */
function closesFrom(cycle: number[], start = 100): number[] {
  const closes = [start];
  for (let i = 0; i < 79; i++) {
    closes.push(closes[closes.length - 1] * (1 + cycle[i % cycle.length]));
  }
  return closes;
}

const CYCLE = [0.01, -0.02, 0.03, 0, -0.01];
const OTHER_CYCLE = [0.02, 0.01, -0.01, -0.02, 0];

describe('fitOf (what the portfolio already holds that is like the stock: facts, not a reason to pick it)', () => {
  const held = [
    makeStock({symbol: 'AAA', sector: 'Technology', closes: closesFrom(CYCLE)}),
    makeStock({symbol: 'BBB', sector: 'Technology', closes: closesFrom(CYCLE, 40)}),
    makeStock({symbol: 'CCC', sector: 'Utilities', closes: closesFrom(CYCLE, 15)}),
  ];

  it('counts the stocks held in its sector and says how closely its price has moved with theirs', () => {
    const fit = fitOf(makeStock({symbol: 'NEW', sector: 'Technology', closes: closesFrom(CYCLE, 70)}), held)!;
    expect(fit.holdings).toBe(3);
    expect(fit.sector).toBe('Technology');
    expect(fit.sameSector).toBe(2);
    expect(fit.tied).toBeCloseTo(1, 6);
    expect(fit.recent).toBeCloseTo(1, 6);
    expect(fit.close).toBeTrue();
    expect(fit.with!.map(it => it.symbol)).withContext('each held stock it moved closely with').toEqual(['AAA', 'BBB', 'CCC']);
    expect(fitBrief(fit)).toEqual({
      sector: 'Technology (2)', moves: 'AAA +2',
      tip: 'Its price moved closely with AAA (1.00), BBB (1.00) and CCC (1.00) over the past year, as the stocks of one group do. ' +
        'With your stocks on average: 1.00 over the past year, 1.00 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).',
    });
  });

  it('says so when nothing held is in its sector, and says "none" when it moved closely with none of them', () => {
    const fit = fitOf(makeStock({symbol: 'NEW', sector: 'Energy', closes: closesFrom(OTHER_CYCLE)}), held)!;
    expect(fit.sameSector).toBe(0);
    expect(fit.close).toBeFalse();
    expect(fitBrief(fit).sector).toBe('Energy (none)');
    expect(fitBrief(fit).moves).toBe('none');
    expect(fitBrief(fit).tip).toMatch(
      /^Its price moved closely with none of your stocks over the past year\. With your stocks on average: -?0\.\d\d over the past year, -?0\.\d\d over the last month \(0 = not at all, 1 = exactly together; closely is 0\.5 or more\)\.$/);
  });

  it('says one stock in the singular', () => {
    const fit = fitOf(makeStock({symbol: 'NEW', sector: 'Utilities'}), held)!;
    expect(fitBrief(fit).sector).toBe('Utilities (1)');
  });

  it('has nothing to say for an empty portfolio, or about a stock the page knows too little of', () => {
    expect(fitOf(makeStock({symbol: 'NEW', sector: 'Energy'}), [])).toBeUndefined();
    expect(fitBrief(undefined)).toEqual({sector: '', moves: '', tip: ''});
    // No sector on record and no price history in common with what is held.
    expect(fitBrief(fitOf(makeStock({symbol: 'NEW', sector: ''}), [makeStock({symbol: 'AAA'})]))).toEqual({sector: '', moves: '', tip: ''});
  });
});

/**
 * The sell side of a rebalance. The plan has one reason to sell, and the box no other: a stock whose tested bad
 * half-year would cost more than the user's own limit (SELL SOME). The money that selling it down to the limit
 * would free can be counted in the split of the cash, if the user says so.
 */
describe('toSell (what the plan says to sell some of, and what that would free)', () => {
  // Worth $10,000 with a limit of 5%: $500 may be lost on one stock. $3,000 of a volatile stock could lose $1,230.
  const tooBig = worth10000([
    {symbol: 'ACME', value: 3000, cases: VOLATILE}, {symbol: 'BBB', value: 1000, cases: MIDDLE}, {symbol: 'FUND', value: 2000},
  ], 5);

  it('finds the stock that could lose more than the limit: what fits it, and what selling down to that frees', () => {
    const [acme, ...rest] = toSell(tooBig);
    expect(rest).withContext('the others are within the limit, or have no tested bad case').toEqual([]);
    expect(acme.symbol).toBe('ACME');
    expect(acme.keep).withContext('$500 is 41% of it').toBeCloseTo(1219.51, 2);
    expect(acme.free).toBeCloseTo(1780.49, 2);
  });

  it('leaves alone a stock that is over the limit by a tenth or less, as the plan does', () => {
    // 41% of $1,300 is $533: over $500, but by less than a tenth of it.
    expect(toSell(worth10000([{symbol: 'ACME', value: 1300, cases: VOLATILE}], 5))).toEqual([]);
    expect(toSell(worth10000([{symbol: 'ACME', value: 1400, cases: VOLATILE}], 5)).map(it => it.symbol)).toEqual(['ACME']);
  });

  it('has nothing to sell for a portfolio that is worth nothing, or within its limit', () => {
    expect(toSell(undefined)).toEqual([]);
    expect(toSell(worth10000([{symbol: 'ACME', value: 3000, cases: VOLATILE}]))).withContext('a limit of 20%').toEqual([]);
  });

});

describe('fitBrief (a stock\'s fit with what is held, in two short cells)', () => {

  // Two short cells in place of a sentence a row: the sectors stand one under the other, and so do the stocks held
  // it moved with. A review found "not closely" beside the letter of a group a held stock was in: the cell names the
  // holding, by the measure the groups are made by.
  it('says a stock\'s fit in two short cells: its sector with how many are owned in it, and the held stocks it moved closely with', () => {
    const base = {holdings: 3, sector: 'Technology', sameSector: 2};
    expect(fitBrief({...base, tied: 0.61, recent: 0.7, with: [{symbol: 'AAA', correlation: 0.66}], close: true})).toEqual({
      sector: 'Technology (2)', moves: 'AAA',
      tip: 'Its price moved closely with AAA (0.66) over the past year, as the stocks of one group do. With your stocks on average: ' +
        '0.61 over the past year, 0.70 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).',
    });
    expect(fitBrief({holdings: 3, sector: 'Energy', sameSector: 0, tied: 0.31, recent: 0.2, with: [], close: false})).withContext('known, and none')
      .toEqual({
        sector: 'Energy (none)', moves: 'none',
        tip: 'Its price moved closely with none of your stocks over the past year. With your stocks on average: 0.31 over the past year, ' +
          '0.20 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).',
      });
    expect(fitBrief({...base, tied: 0.55, with: [], close: false}).tip).withContext('too few days for the last month')
      .toBe('Its price moved closely with none of your stocks over the past year. With your stocks on average: 0.55 over the past year ' +
        '(0 = not at all, 1 = exactly together; closely is 0.5 or more).');
    // A held stock of its group a little under 0.5 with it: named too, so that the cell and the letter agree.
    expect(fitBrief({...base, tied: 0.4, with: [{symbol: 'AAA', correlation: 0.52}], close: true}, ['BBB', 'AAA']).moves).toBe('AAA +1');
    expect(fitBrief({...base, tied: 0.4, with: [], close: false}, ['BBB']).tip).toContain('closely with BBB over the past year, as the stocks of one group do');
  });

  it('has nothing to say about fit for an empty portfolio, or about a stock the page knows too little of', () => {
    expect(fitBrief(undefined)).toEqual({sector: '', moves: '', tip: ''});
    // Blank means "not known" (no prices to compare), never "not closely": a reader could not tell the two apart.
    expect(fitBrief({holdings: 1, sameSector: 0, close: false})).toEqual({sector: '', moves: '', tip: ''});
    const noSector = fitBrief({holdings: 3, sameSector: 0, tied: 0.7, with: [{symbol: 'AAA', correlation: 0.7}], close: true});
    expect([noSector.sector, noSector.moves]).withContext('no sector on record').toEqual(['', 'AAA']);
  });

});

// The owner asked for every table to be sortable (2026-11-26). The page still ranks nothing: an order by a column
// is the reader's own view, and a sentence with the notes of a table says so.
describe('ORDER_NOTE (whose an order of the rows is)', () => {
  it('says that an order by a column is the reader\'s own view, not a ranking by the page', () => {
    expect(ORDER_NOTE).toBe(
      'A click on a heading orders the rows by its column, and a second click turns the order round. ' +
      'With the Shift key held, a click adds the column to the order. That is your own view of them: the page ranks nothing.');
  });
});
