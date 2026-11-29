import {Stock} from '../api/microsoft-money.service';
import {moreEvaluationsOf, moreFactsOf} from './evaluators-more';

const NOW = new Date('2026-11-21T12:00:00Z');

/** A made-up company; every number is invented. Quarters are released 91 days apart, the last 30 days before NOW. */
function company(o: {
  qEps?: number[], qSales?: number[], return1Year?: number, high?: number, eps3y?: number, funds?: number, pcf?: number,
  years?: { netIncome: number, assets: number, revenue: number, operatingIncome: number, longTermDebt: number, shares: number, roe?: number }[],
}): Stock {
  const qEps = o.qEps ?? [], last = NOW.getTime() - 30 * 86_400_000;
  const quarterly = Object.fromEntries(qEps.map((eps, i) => [`q${i}`, {
    EpsActual: eps, RevenueActual: o.qSales?.[i] ?? 100,
    EarningReleaseDate: new Date(last - (qEps.length - 1 - i) * 91 * 86_400_000).toISOString(),
  }]));
  const years = o.years ?? [];
  const statements = Object.fromEntries(years.map((y, i) => [String(2024 + i), {
    netIncome: y.netIncome, assets: y.assets, revenue: y.revenue, operatingIncome: y.operatingIncome,
    longTermDebt: y.longTermDebt, sharesOutstanding: y.shares, returnOnEquity: (y.roe ?? 20) / 100, eps: 1,
  }]));
  return {
    quote: {price: 100, price52wHigh: o.high ?? 105, return1Year: o.return1Year ?? 30, marketCap: 10e9},
    forecast: {History: {quarterly}},
    equity: {
      ownershipSummary: {institutionalOwnershipPercent: o.funds ?? 50},
      analysis: {companyMetrics: {dilutedEPS3YearGrowth: o.eps3y ?? 30, priceCashFlowRatio: o.pcf ?? 10}, annualStatements: statements},
    },
  } as unknown as Stock;
}

const improving = [
  {netIncome: 0.5e9, assets: 10_000, revenue: 8e9, operatingIncome: 800, longTermDebt: 3e9, shares: 1e9},
  {netIncome: 0.8e9, assets: 10_000, revenue: 9e9, operatingIncome: 1_100, longTermDebt: 2e9, shares: 1e9},
];
const worsening = [...improving].reverse().map((y, i) => i === 1 ? {...y, netIncome: -0.2e9, shares: 1.2e9} : y);

describe('O\'Neil and Piotroski', () => {
  it('reads quarters already reported, and operating cash as market value ÷ price-to-cash-flow', () => {
    const f = moreFactsOf(company({qEps: [1, 1, 1, 1, 1.5], pcf: 10}), NOW);
    expect(f.quarters.length).toBe(5);
    expect(f.operatingCash).toBe(1e9);
  });

  it('O\'Neil likes a leader near its high with profits speeding up', () => {
    const [oneil] = moreEvaluationsOf(company({qEps: [1, 1, 1, 1, 1.5], qSales: [100, 100, 100, 100, 130], years: improving}), NOW);
    expect(oneil.verdict).toBe('likes');
  });

  it('O\'Neil avoids a stock whose latest quarter did not grow 25%, whatever else passes', () => {
    const [oneil] = moreEvaluationsOf(company({qEps: [1, 1, 1, 1, 1.1], qSales: [100, 100, 100, 100, 130], years: improving}), NOW);
    expect(oneil.verdict).toBe('avoids');
    expect(oneil.brokenBy?.id).toBe('o-quarter');
  });

  it('Piotroski likes a business getting better and avoids one getting worse', () => {
    const [, better] = moreEvaluationsOf(company({years: improving}), NOW);
    const [, worse] = moreEvaluationsOf(company({years: worsening, pcf: -5}), NOW);
    expect(better.verdict).toBe('likes');
    expect(worse.verdict).toBe('avoids');
  });

  it('says it cannot check last year\'s current ratio rather than guessing', () => {
    const [, p] = moreEvaluationsOf(company({years: improving}), NOW);
    expect(p.outcomes.find(o => o.check.id === 'p-liquidity')!.outcome.result).toBe('unknown');
  });
});
