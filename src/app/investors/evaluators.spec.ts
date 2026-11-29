import {Stock} from '../api/microsoft-money.service';
import {EVALUATORS, evaluate, factsOf, lynchKind, overlap, panelOf} from './evaluators';

type Row = { eps: number, netIncome?: number, revenue?: number, roe?: number, margin?: number, pe?: number, debt?: number, shares?: number };

/** A made-up company; every number is invented. `years` are oldest first, ending in 2025. */
function company(o: {
  price?: number, pe?: number, cap?: number, eps?: number, book?: number, current?: number, de?: number,
  gross?: number, opMargin?: number, roc?: number, sales5y?: number, eps3y?: number, pcf?: number,
  insiders?: number, funds?: number, high?: number, dividend?: number, years?: Row[],
}): Stock {
  const years = o.years ?? [];
  const statements = Object.fromEntries(years.map((r, i) => [String(2025 - years.length + 1 + i), {
    eps: r.eps, netIncome: r.netIncome ?? r.eps * 1e9, revenue: r.revenue ?? 10e9 * (1 + i * 0.05),
    returnOnEquity: (r.roe ?? 20) / 100, netProfitMargin: r.margin ?? 20, averagePE: r.pe ?? 20,
    longTermDebt: r.debt ?? 1e9, assets: 20_000, liabilities: 8_000, sharesOutstanding: r.shares ?? 1e9,
  }]));
  return {
    quote: {
      price: o.price ?? 100, peRatio: o.pe ?? 20, marketCap: o.cap ?? 50e9, yieldPercent: o.dividend ?? 1,
      price52wHigh: o.high ?? 110,
    },
    equity: {
      ownershipSummary: {insiderOwnershipPercent: o.insiders ?? 2, institutionalOwnershipPercent: o.funds ?? 50},
      analysis: {
        keyMetrics: {eps: o.eps ?? 5, bookValuePerShare: o.book ?? 12},
        companyMetrics: {
          currentRatio: o.current ?? 2.5, debtEquityRatio: o.de ?? 0.3, averageGrossMargin5Year: o.gross ?? 50,
          operatingMargin: o.opMargin ?? 25, returnOnCapital5YearAverage: o.roc ?? 20, revenue5YearAverageGrowthRate: o.sales5y ?? 8,
          dilutedEPS3YearGrowth: o.eps3y ?? 25, priceCashFlowRatio: o.pcf ?? 15,
        },
        annualStatements: statements,
      },
    },
  } as unknown as Stock;
}

const steady = (n = 10): Row[] => Array.from({length: n}, (_, i) => ({eps: 2 + i * 0.3}));

describe('investor evaluators', () => {
  it('reads the yearly figures in the units the source uses', () => {
    const facts = factsOf(company({years: [{eps: 1, roe: 41}]}));
    expect(facts.years[0].roe).toBeCloseTo(41);                 // given as 0.41
    expect(facts.years[0].bookValue).toBe(12_000 * 1e6);        // assets and liabilities are in millions
    expect(facts.belowHigh).toBeCloseTo(9.09, 1);
  });

  it('says "can\'t check" instead of failing when a number is missing', () => {
    const graham = evaluate(EVALUATORS[0], factsOf(company({})));
    const losses = graham.outcomes.find(o => o.check.id === 'g-losses')!;
    expect(losses.outcome.result).toBe('unknown');
  });

  it('lets a failed dealbreaker decide, whatever else passes', () => {
    const years = steady();
    years[6] = {eps: -1, netIncome: -1e9};
    const graham = evaluate(EVALUATORS[0], factsOf(company({pe: 10, price: 30, years})));
    expect(graham.verdict).toBe('avoids');
    expect(graham.brokenBy?.id).toBe('g-losses');
  });

  it('has no view when fewer than 4 checks can be made', () => {
    const bare = {quote: {}, equity: {analysis: {}}} as unknown as Stock;
    expect(panelOf(bare).evaluations.every(e => e.verdict === 'no-view')).toBeTrue();
    expect(panelOf(bare).agreement).toBe('no-view');
  });

  it('agrees to buy a cheap, steady, growing, debt-free company that has dropped', () => {
    const panel = panelOf(company({
      price: 30, pe: 10, eps: 3, book: 20, cap: 50e9, eps3y: 20, insiders: 5, funds: 40, high: 45,
      years: steady().map(r => ({...r, pe: 18, roe: 25})),
    }));
    expect(panel.likes).toBeGreaterThanOrEqual(4);
    expect(panel.agreement).toBe('agree-buy');
  });

  it('agrees to stay away from a company that loses money and is deep in debt', () => {
    const years = steady().map(r => ({...r, eps: -1, netIncome: -1e9, roe: -5, debt: 50e9}));
    const panel = panelOf(company({pe: -5, eps: -1, de: 4, current: 0.6, gross: 20, opMargin: -5, roc: -3, sales5y: -4, eps3y: -10, years}));
    expect(panel.avoids).toBeGreaterThanOrEqual(4);
    expect(panel.agreement).toBe('agree-avoid');
  });

  it('sorts a company into Lynch\'s kinds', () => {
    expect(lynchKind(factsOf(company({eps: 5, eps3y: 3, years: steady()})))).toBe('slow grower');
    expect(lynchKind(factsOf(company({eps: 5, eps3y: 10, years: steady()})))).toBe('stalwart');
    expect(lynchKind(factsOf(company({eps: 5, eps3y: 25, years: steady()})))).toBe('fast grower');
    expect(lynchKind(factsOf(company({eps: -1})))).toBe('losing money');
    const back = steady();
    back[8] = {eps: -0.5};
    expect(lynchKind(factsOf(company({eps: 2, years: back})))).toBe('turnaround');
  });

  it('shows which ideas the checklists share', () => {
    const debt = overlap().find(o => o.theme.id === 'debt')!;
    expect(debt.investors).toBe(5);
    expect(EVALUATORS.every(e => e.checks.every(c => !!c.label && !!c.theme))).toBeTrue();
  });
});
