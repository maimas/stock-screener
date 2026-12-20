import {ChartSeries, Stock} from '../api/microsoft-money.service';
import {FredSeries, fredOnOrBefore, monthsBefore, parseFredCsv} from '../api/fred';
import {
  buildRows, distressRanks, ewmaVolatility, liquidityProblem, macroBetas, ols, pctRanks, quantile, readRegime, scoreAll,
  shareIssuance, splitFactor, StockFacts, toDollars, winsorize,
} from './research-signals';

// Expected figures below were computed with the Python reference (screener_score.py, pandas/numpy), not by hand.
const FIXTURE_ROWS: {sector: string, inputs: Record<string, number>}[] = [{"sector": "Tech", "inputs": {"mom": 0.001, "high52": 0.157, "gpa": -0.641, "cfoa": -0.463, "lowLeverage": -1.291, "ebitdaEv": 0.089, "ep": -0.626, "bm": -0.023, "negNsi": 0.966, "negAssetGrowth": -0.246}}, {"sector": "Tech", "inputs": {"mom": 0.299, "high52": -0.187, "gpa": 2.0, "cfoa": -0.097, "lowLeverage": 0.347, "ebitdaEv": -0.591, "ep": -1.278, "bm": 0.071, "negNsi": -0.141, "negAssetGrowth": 0.039}}, {"sector": "Tech", "inputs": {"mom": -0.274, "high52": -2.517, "gpa": 0.762, "cfoa": 1.257, "lowLeverage": -1.688, "ebitdaEv": -0.119, "ep": 1.257, "bm": -0.752, "negNsi": 0.542, "negAssetGrowth": -0.861}}, {"sector": "Tech", "inputs": {"mom": -0.891, "high52": -0.539, "ebitdaEv": -1.998, "ep": -0.154, "bm": 0.455, "negNsi": 0.781, "negAssetGrowth": -1.513}}, {"sector": "Tech", "inputs": {"mom": -0.455, "high52": -0.049, "gpa": 0.075, "cfoa": -0.327, "lowLeverage": -0.304, "ebitdaEv": -1.131, "ep": 0.966, "bm": -0.539, "negNsi": 0.831, "negAssetGrowth": -0.167}}, {"sector": "Tech", "inputs": {"mom": -0.992, "high52": 0.113, "gpa": 0.577, "cfoa": -0.369, "lowLeverage": -0.9}}, {"sector": "Tech", "inputs": {"mom": 0.06, "high52": -1.53, "gpa": -0.189, "cfoa": -0.25, "lowLeverage": 0.164, "ebitdaEv": -2.129, "ep": -0.694, "bm": -1.108, "negNsi": -0.456, "negAssetGrowth": -1.643}}, {"sector": "Tech", "inputs": {"mom": 1.34, "high52": -0.478, "gpa": 0.683, "cfoa": 1.524, "lowLeverage": 2.245, "ebitdaEv": 0.847, "ep": -0.327, "bm": -1.216, "negNsi": 1.515, "negAssetGrowth": 0.506}}, {"sector": "Tech", "inputs": {"mom": -0.492, "high52": -0.979, "gpa": -0.067, "cfoa": -0.428, "lowLeverage": -0.832, "ebitdaEv": -1.746, "ep": -0.56, "bm": 1.336, "negNsi": -1.247, "negAssetGrowth": -0.061}}, {"sector": "Tech", "inputs": {"mom": -0.62, "high52": -0.809, "gpa": 0.667, "cfoa": -0.304, "lowLeverage": -0.624, "ebitdaEv": 0.757, "ep": 0.008, "bm": -0.507, "negNsi": 0.862, "negAssetGrowth": 0.407}}, {"sector": "Tech", "inputs": {"mom": 0.49, "high52": 1.061, "gpa": 1.439, "cfoa": 0.353, "lowLeverage": 0.205, "ebitdaEv": -0.845, "ep": -0.375, "bm": 0.292, "negNsi": 0.494, "negAssetGrowth": -0.989}}, {"sector": "Tech", "inputs": {"mom": 0.357, "high52": -0.808, "gpa": -0.676, "cfoa": -0.121, "lowLeverage": 0.493, "ebitdaEv": 0.779, "ep": -0.3, "bm": -0.034, "negNsi": 0.874, "negAssetGrowth": -0.658}}, {"sector": "Health", "inputs": {"mom": 0.105, "high52": -0.033, "gpa": 0.203, "cfoa": -0.197, "lowLeverage": -0.176, "ebitdaEv": 0.131, "ep": -1.379, "bm": -0.441, "negNsi": 1.879, "negAssetGrowth": -0.999}}, {"sector": "Health", "inputs": {"mom": -0.93, "high52": 0.884, "gpa": -0.463, "cfoa": -1.114, "lowLeverage": -0.206, "ebitdaEv": -1.537, "ep": -0.807, "bm": -0.508, "negNsi": 1.484, "negAssetGrowth": -0.887}}, {"sector": "Health", "inputs": {"mom": -0.029, "high52": -0.584, "gpa": 0.127, "cfoa": -0.012, "lowLeverage": 0.702, "ebitdaEv": 1.249, "ep": 1.654, "bm": 0.63, "negNsi": -1.145, "negAssetGrowth": 0.195}}, {"sector": "Health", "inputs": {"mom": 0.695, "high52": -0.112, "gpa": -1.187, "cfoa": -0.444, "lowLeverage": 0.52, "ebitdaEv": 1.442, "ep": -0.671, "bm": -0.302, "negNsi": -1.689, "negAssetGrowth": -0.783}}, {"sector": "Health", "inputs": {"mom": -1.344, "high52": 0.11, "gpa": -0.579, "cfoa": 1.166, "lowLeverage": -1.034, "ebitdaEv": -0.066, "ep": -1.054, "bm": -0.151, "negNsi": 0.817, "negAssetGrowth": 0.356}}, {"sector": "Health", "inputs": {"mom": -0.458, "high52": 0.064, "gpa": -0.196, "cfoa": 0.653, "lowLeverage": -0.079, "ebitdaEv": -0.274, "ep": 0.337, "bm": 0.022, "negNsi": -1.015, "negAssetGrowth": 0.34}}, {"sector": "Health", "inputs": {"mom": -1.901, "high52": -1.225, "gpa": 0.899, "cfoa": -0.024, "lowLeverage": 0.035, "ebitdaEv": -0.16, "ep": 1.407, "bm": 1.177, "negNsi": -0.012, "negAssetGrowth": 2.025}}, {"sector": "Energy", "inputs": {"mom": -1.29, "high52": 0.076, "gpa": 1.145, "cfoa": 0.668, "lowLeverage": -1.054, "ebitdaEv": -0.975, "ep": -1.454, "bm": 0.681, "negNsi": 0.84, "negAssetGrowth": -1.393}}, {"sector": "Energy", "inputs": {"mom": -1.842, "high52": 1.359, "gpa": -1.324, "cfoa": -0.34, "lowLeverage": 0.26, "ebitdaEv": 1.099, "ep": -0.209, "bm": 0.383, "negNsi": -1.644, "negAssetGrowth": 0.888}}, {"sector": "Energy", "inputs": {"mom": -0.235, "high52": -1.547, "gpa": -0.795, "cfoa": 1.052, "lowLeverage": -0.858, "ebitdaEv": -0.543, "ep": -0.632, "bm": -0.564, "negNsi": -2.11, "negAssetGrowth": -0.089}}, {"sector": "Energy", "inputs": {"mom": -1.267, "high52": 0.859, "gpa": 0.647, "cfoa": -0.005, "lowLeverage": 0.972, "ebitdaEv": -0.051, "ep": -1.761, "bm": -1.382, "negNsi": 0.259, "negAssetGrowth": -0.014}}, {"sector": "Energy", "inputs": {"mom": 0.271, "high52": 0.119, "gpa": -1.992, "cfoa": 0.583, "lowLeverage": 0.193, "ebitdaEv": -0.793, "ep": 0.735, "bm": 0.95, "negNsi": 0.044, "negAssetGrowth": -1.45}}];
const FIXTURE_EXPECTED: {score: number | null, momentum: number | null}[] = [{"score": 43.478261, "momentum": 75.0}, {"score": 91.304348, "momentum": 70.833333}, {"score": 26.086957, "momentum": 29.166667}, {"score": 17.391304, "momentum": 33.333333}, {"score": 60.869565, "momentum": 58.333333}, {"score": null, "momentum": 45.833333}, {"score": 4.347826, "momentum": 41.666667}, {"score": 100.0, "momentum": 79.166667}, {"score": 8.695652, "momentum": 29.166667}, {"score": 56.521739, "momentum": 29.166667}, {"score": 95.652174, "momentum": 95.833333}, {"score": 82.608696, "momentum": 62.5}, {"score": 65.217391, "momentum": 66.666667}, {"score": 21.73913, "momentum": 60.416667}, {"score": 86.956522, "momentum": 47.916667}, {"score": 34.782609, "momentum": 72.916667}, {"score": 30.434783, "momentum": 41.666667}, {"score": 69.565217, "momentum": 54.166667}, {"score": 52.173913, "momentum": 10.416667}, {"score": 39.130435, "momentum": 41.666667}, {"score": 47.826087, "momentum": 54.166667}, {"score": 13.043478, "momentum": 33.333333}, {"score": 73.913043, "momentum": 54.166667}, {"score": 78.26087, "momentum": 79.166667}];

function facts(sector: string, inputs: Record<string, number>, extra: Partial<StockFacts> = {}): StockFacts {
  return {symbol: 'X', name: 'X', sector, inputs, piotroski: {passed: 0, known: 0}, ...extra} as StockFacts;
}

function series(id: string, start: string, values: number[], stepDays = 1): FredSeries {
  const d0 = new Date(`${start}T00:00:00Z`).getTime();
  return {id, dates: values.map((_, i) => new Date(d0 + i * stepDays * 86400000).toISOString().slice(0, 10)), values};
}

function chart(start: string, closes: number[], stepDays: number, volume = 1e6): ChartSeries {
  const d0 = new Date(`${start}T00:00:00Z`).getTime();
  return {
    timeStamps: closes.map((_, i) => new Date(d0 + i * stepDays * 86400000).toISOString()),
    prices: closes, openPrices: closes, pricesHigh: closes, pricesLow: closes, volumes: closes.map(() => volume),
    startTime: '', endTime: '',
  };
}

describe('research signals: helpers', () => {
  it('ranks like pandas rank(pct=True): ties share their average rank, missing stays missing', () => {
    expect(pctRanks([3, 1, 2, 2, undefined])).toEqual([100, 25, 62.5, 62.5, undefined]);
  });

  it('takes quantiles by linear interpolation and clips at the 1st and 99th percentiles', () => {
    expect(quantile([1, 2, 3, 4], 0.8)).toBeCloseTo(3.4, 10);
    const w = winsorize([0, 1, 2, 3, 100, undefined]);
    expect(w[4]).toBeCloseTo(quantile([0, 1, 2, 3, 100], 0.99), 10);
    expect(w[5]).toBeUndefined();
  });

  it('reads a figure of unknown unit against a dollar figure of the same kind', () => {
    expect(toDollars(12_000, 60_000_000_000)).toBe(12_000_000_000);       // EBIT given in millions
    expect(toDollars(12e9, 60e9)).toBe(12e9);                              // already dollars
    expect(toDollars(0, 60e9)).toBe(0);
    expect(toDollars(5, undefined)).toBeUndefined();
  });

  it('reads split factors and takes a split out of the share count change', () => {
    expect(splitFactor('4:1')).toBe(4);
    expect(splitFactor('10-for-1')).toBe(10);
    expect(splitFactor('')).toBeUndefined();
    const before = {shares: 100, endDate: '2025-09-30'}, last = {shares: 396, endDate: '2026-09-30'};
    expect(shareIssuance(before, last, {day: '2026-03-01', factor: 4})).toBeCloseTo(Math.log(0.99), 10);
    expect(shareIssuance(before, last)).toBeUndefined();                  // an unexplained 4x is not trusted
    expect(shareIssuance({shares: 100}, {shares: 97})).toBeCloseTo(Math.log(0.97), 10);
  });

  it('computes RiskMetrics volatility (lambda 0.94) and the year\'s volatility, annualised in %', () => {
    // 100 * exp(cumsum(sin(k / 3) * 0.01)), k = 0..119, as in the reference
    let sum = 0;
    const path = Array.from({length: 120}, (_, k) => 100 * Math.exp(sum += Math.sin(k / 3) * 0.01));
    const v = ewmaVolatility(path)!;
    expect(v.now).toBeCloseTo(11.71050415685444, 6);
    expect(v.year).toBeCloseTo(11.344536653536538, 6);
    expect(ewmaVolatility(path.slice(0, 30))).toBeUndefined();
  });

  it('fits ordinary least squares with classic t-statistics', () => {
    const n = 150;
    const x1 = Array.from({length: n}, (_, i) => Math.sin(i));
    const x2 = Array.from({length: n}, (_, i) => Math.cos(i * 0.7));
    const y = x1.map((a, i) => 1 + 2 * a - 3 * x2[i] + Math.sin(i * 1.3) * 0.1);
    const fit = ols(y, x1.map((a, i) => [a, x2[i]]))!;
    expect(fit.beta[0]).toBeCloseTo(0.9999372971706779, 8);
    expect(fit.beta[1]).toBeCloseTo(2.0020394067188523, 8);
    expect(fit.beta[2]).toBeCloseTo(-2.9982306858937253, 8);
    expect(fit.t[1]).toBeCloseTo(242.72699709395704, 4);
    expect(fit.t[2]).toBeCloseTo(-365.2097451251356, 4);
  });
});

describe('research signals: FRED', () => {
  it('reads FRED\'s CSV, leaving out empty days', () => {
    const s = parseFredCsv('BAA10Y', 'observation_date,BAA10Y\n2026-11-25,1.63\n2026-11-26,\n2026-11-27,1.56\n2026-11-28,.\n');
    expect(s.dates).toEqual(['2026-11-25', '2026-11-27']);
    expect(s.values).toEqual([1.63, 1.56]);
    expect(parseFredCsv('X', '<html>error</html>').values).toEqual([]);
  });

  it('finds the value on or before a day', () => {
    const s: FredSeries = {id: 'X', dates: ['2026-01-02', '2026-01-05', '2026-01-09'], values: [1, 2, 3]};
    expect(fredOnOrBefore(s, '2026-01-01')).toBeUndefined();
    expect(fredOnOrBefore(s, '2026-01-05')).toBe(2);
    expect(fredOnOrBefore(s, '2026-01-08')).toBe(2);
    expect(fredOnOrBefore(s, '2027-01-01')).toBe(3);
  });

  it('counts months back, keeping the day where the month allows', () => {
    expect(monthsBefore('2026-12-19', 3)).toBe('2026-09-19');
    expect(monthsBefore('2026-05-31', 3)).toBe('2026-02-28');
    expect(monthsBefore('2026-12-19', 120)).toBe('2016-12-19');
  });
});

describe('research signals: the composite score', () => {
  it('matches the Python reference (sector-neutral ranks, half-the-metrics rule, 3 of 5 sleeves, caution weights)', () => {
    const scored = scoreAll(FIXTURE_ROWS.map(r => facts(r.sector, r.inputs)), 'caution');
    FIXTURE_EXPECTED.forEach((want, i) => {
      if (want.score === null) {
        expect(scored[i].score).withContext(`row ${i}`).toBeUndefined();
      } else {
        expect(scored[i].score!).withContext(`row ${i}`).toBeCloseTo(want.score, 4);
      }
      if (want.momentum !== null) {
        expect(scored[i].sleeves.momentum!).withContext(`row ${i}`).toBeCloseTo(want.momentum, 4);
      }
    });
    // Expectations has no data from this source, so it never counts.
    expect(scored.every(s => s.sleeves.expectations === undefined)).toBeTrue();
  });

  it('averages the two parts of safety into one rank', () => {
    const rows = [1, 2, 3, 4].map(k => facts('A', {lowLeverage: k, steadyEarnings: 5 - k}));
    expect(scoreAll(rows, 'calm').map(s => s.ranks.safety)).toEqual([62.5, 62.5, 62.5, 62.5]);
  });
});

describe('research signals: filters', () => {
  it('leaves out cheap, small and thinly traded stocks, and passes what it cannot judge', () => {
    expect(liquidityProblem(facts('A', {}, {price: 4}))).toContain('$5');
    expect(liquidityProblem(facts('A', {}, {price: 50, marketCap: 2e8}))).toContain('$300M');
    expect(liquidityProblem(facts('A', {}, {price: 50, marketCap: 2e9, dollarVolume: 1e6}))).toContain('$2M');
    expect(liquidityProblem(facts('A', {}, {price: 50, marketCap: 2e9, dollarVolume: 5e6}))).toBeUndefined();
    expect(liquidityProblem(facts('A', {}))).toBeUndefined();
  });

  it('ranks distress worst for high debt, losses, a weak year, big swings, small size', () => {
    const strong = facts('A', {}, {leverage: 0.1, profitability: 0.1, return12m: 0.3, ewma: {now: 20, year: 20}, marketCap: 1e11, marketToBook: 3, price: 100});
    const weak = facts('A', {}, {leverage: 0.9, profitability: -0.2, return12m: -0.5, ewma: {now: 90, year: 90}, marketCap: 5e8, marketToBook: 9, price: 3});
    const mid = facts('A', {}, {leverage: 0.5, profitability: 0.02, return12m: 0, ewma: {now: 40, year: 40}, marketCap: 5e9, marketToBook: 5, price: 20});
    const [s, w, m] = distressRanks([strong, weak, mid], 0.1);
    expect(w!).toBeGreaterThan(m!);
    expect(m!).toBeGreaterThan(s!);
    expect(distressRanks([facts('A', {}, {price: 10})])).toEqual([undefined]);
  });
});

describe('research signals: the market backdrop', () => {
  const quiet = (id: string, value: number) => series(id, '2016-01-01', Array.from({length: 3900}, () => value));

  it('is calm with no trigger on, caution with one, stress with two or a panic', () => {
    const fred = {credit: quiet('BAA10Y', 2), curve: quiet('T10Y3M', 1), sahm: series('S', '2026-01-01', [0.2], 30), vix: quiet('VIXCLS', 15)};
    expect(readRegime(fred, 0.1).regime).toBe('calm');
    expect(readRegime({...fred, curve: quiet('T10Y3M', -0.5)}, 0.1).regime).toBe('caution');
    expect(readRegime({...fred, curve: quiet('T10Y3M', -0.5), sahm: series('S', '2026-01-01', [0.6], 30)}, 0.1).regime).toBe('stress');
    const vix = series('VIXCLS', '2016-01-01', Array.from({length: 3900}, (_, i) => i < 3890 ? 15 : 40));
    expect(readRegime({...fred, vix}, -0.1).regime).toBe('stress');
    expect(readRegime({...fred, vix}, 0.1).regime).toBe('calm');
  });

  it('turns credit on for a rise of more than a point in three months', () => {
    const values = Array.from({length: 3900}, (_, i) => i < 3850 ? 2 : 3.5);
    const r = readRegime({credit: series('BAA10Y', '2016-01-01', values)}, 0.1);
    expect(r.triggers.find(t => t.id === 'credit')!.on).toBeTrue();
    expect(r.known).toBe(1);
  });

  it('says it does not know when no series came, rather than calling it calm', () => {
    const r = readRegime({}, undefined);
    expect(r.regime).toBeUndefined();
    expect(r.triggers.every(t => t.on === undefined)).toBeTrue();
  });
});

describe('research signals: macro sensitivity', () => {
  it('recovers a stock that moves 1.5x the market and falls when rates rise', () => {
    const weeks = 170;
    const mkt: number[] = [100], stock: number[] = [50];
    const y10: number[] = [4];
    for (let i = 1; i < weeks; i++) {
      const m = Math.sin(i * 0.9) * 0.02, dy = Math.cos(i * 1.7) * 0.05;
      mkt.push(mkt[i - 1] * (1 + m));
      y10.push(y10[i - 1] + dy);
      stock.push(stock[i - 1] * (1 + 1.5 * m - 0.2 * dy + Math.sin(i * 2.3) * 0.002));
    }
    const fred = {y10: series('DGS10', '2023-01-02', y10, 7)};
    const b = macroBetas(chart('2023-01-02', stock, 7), chart('2023-01-02', mkt, 7), fred)!;
    expect(b.weeks).toBe(156);
    const market = b.factors.find(f => f.factor === 'market')!;
    const rates = b.factors.find(f => f.factor === 'y10')!;
    expect(market.beta).toBeCloseTo(1.5, 1);
    expect(rates.beta).toBeCloseTo(-0.2, 1);
    expect(rates.label).toBe('Falls when rates rise');
    expect(b.factors.map(f => f.factor)).toEqual(['market', 'y10']);    // oil, dollar did not come: left out
  });

  it('needs two years of weeks', () => {
    expect(macroBetas(chart('2026-01-02', [1, 2, 3], 7), chart('2026-01-02', [1, 2, 3], 7), {})).toBeUndefined();
  });
});

describe('research signals: a whole list', () => {
  function stock(symbol: string, price: number, marketCap: number): Stock {
    const closes = Array.from({length: 252}, (_, i) => price * (0.8 + 0.2 * i / 251));
    return {
      instrumentId: symbol, quote: {symbol, shortName: symbol, price, marketCap} as any,
      equity: {
        company: {sector: 'Tech'},
        analysis: {
          companyMetrics: {grossMargin: 40, priceCashFlowRatio: 20},
          keyMetrics: {eps: price / 20},
          shareStatistics: {enterpriseValue: marketCap * 1.1},
          annualStatements: {
            '2025': {revenue: 1e10, netIncome: 1e9, assets: 20000, liabilities: 8000, longTermDebt: 3e9, sharesOutstanding: 100, ebit: 1500, depreciation: 300, endDate: '2025-12-31'},
            '2026': {revenue: 1.2e10, netIncome: 1.3e9, assets: 22000, liabilities: 8500, longTermDebt: 2.8e9, sharesOutstanding: 99, ebit: 1900, depreciation: 320, endDate: '2026-12-31'},
          },
        },
      } as any,
      forecast: undefined as any, keyRatios: undefined, chart: chart('2025-12-19', closes, 1, 1e6),
    };
  }

  it('scores what passes, keeps what is left out with the reason, and reads the statements in dollars', () => {
    const rows = buildRows([stock('AAA', 100, 5e10), stock('BBB', 3, 5e10), stock('CCC', 80, 4e10), stock('DDD', 60, 3e10)], 'calm', 0.1);
    expect(rows.find(r => r.facts.symbol === 'BBB')!.leftOut).toContain('$5');
    const a = rows.find(r => r.facts.symbol === 'AAA')!;
    expect(a.leftOut).toBeUndefined();
    expect(a.facts.inputs.gpa).toBeCloseTo(0.4 * 1.2e10 / 22e9, 10);
    expect(a.facts.inputs.ebitdaEv).toBeCloseTo((1.9e9 + 0.32e9) / 5.5e10, 10);
    expect(a.facts.inputs.negNsi).toBeCloseTo(-Math.log(0.99), 10);
    expect(a.facts.inputs.mom).toBeCloseTo(closeAt(230) / closeAt(0) - 1, 10);
    expect(a.facts.piotroski.known).toBe(7);
    expect(a.scored?.score).toBeDefined();

    function closeAt(i: number): number { return 100 * (0.8 + 0.2 * i / 251); }
  });
});
