import {Stock} from '../api/microsoft-money.service';
import {factsOf} from '../investors/evaluators';
import {INVESTOR_EVIDENCE} from '../investors/investor-evidence.generated';
import {Signal} from './signal';
import {asTested, lynchText, qualityText, TESTED_CHECKS_HELP, TESTED_TAGS, testedChecksOf, testedVerdicts} from './tested-checks';

/** Made-up figures, so the wording is checked whatever the real tests found. */
const made = {
  qualityDips: {stocks: 50, pass: true, likedFellHard: 0.2, otherFellHard: 0.3, likedMean: 0.15, otherMean: 0.2},
  lynchAvoids: {stocks: 60, pass: true, gap: -0.05},
};

const DIP: Signal = {verdict: 'DIP BUY'} as unknown as Signal;
const WATCH: Signal = {verdict: 'WATCH'} as unknown as Signal;

type Row = { eps: number, roe?: number, margin?: number, pe?: number, debt?: number };

/** A made-up company, as in the evaluators' tests; every number is invented. `years` are oldest first, ending in 2025. */
function company(o: { price?: number, pe?: number, high?: number, de?: number, roc?: number, sales5y?: number, eps3y?: number, pcf?: number, years: Row[] }): Stock {
  const statements = Object.fromEntries(o.years.map((r, i) => [String(2025 - o.years.length + 1 + i), {
    eps: r.eps, netIncome: r.eps * 1e9, revenue: 10e9 * (1 + i * 0.08), returnOnEquity: (r.roe ?? 25) / 100,
    netProfitMargin: r.margin ?? 22, averagePE: r.pe ?? 20, longTermDebt: r.debt ?? 1e9, assets: 20_000, liabilities: 8_000,
    sharesOutstanding: 1e9,
  }]));
  return {
    quote: {price: o.price ?? 80, peRatio: o.pe ?? 16, marketCap: 80e9, yieldPercent: 2, price52wHigh: o.high ?? 100},
    equity: {
      ownershipSummary: {insiderOwnershipPercent: 2, institutionalOwnershipPercent: 50},
      analysis: {
        keyMetrics: {eps: 5, bookValuePerShare: 12},
        companyMetrics: {
          currentRatio: 2.5, debtEquityRatio: o.de ?? 0.3, averageGrossMargin5Year: 55, operatingMargin: 28,
          returnOnCapital5YearAverage: o.roc ?? 22, revenue5YearAverageGrowthRate: o.sales5y ?? 9,
          dilutedEPS3YearGrowth: o.eps3y ?? 12, priceCashFlowRatio: o.pcf ?? 12,
        },
        annualStatements: statements,
      },
    },
  } as unknown as Stock;
}

const steady = (n = 10): Row[] => Array.from({length: n}, (_, i) => ({eps: 2 + i * 0.35}));

describe('tested investor checks: the words', () => {
  it('prints the tags the story wrote', () => {
    expect(TESTED_TAGS['quality']).toBe('Quality: fewer deep falls in tests');
    expect(TESTED_TAGS['lynch-avoids']).toBe('Expensive for its growth: trailed in tests');
  });

  it('quotes the quality figures, and what they cost', () => {
    expect(qualityText(made)).toBe("Buffett's or Munger's checklist likes this dip. In tests on 50 stocks, 20.0% of such dips fell "
      + 'another 30% or more within a year, against 30.0% of other dips. The cost: they also earned less, 15% a year against 20%.');
  });

  it('quotes how far the avoided stocks trailed, and that they were calmer', () => {
    expect(lynchText(made)).toBe("Lynch's checklist avoids it: expensive for its growth. In tests on 60 stocks, the stocks it avoided "
      + 'did 5.0 points a year worse than the others. They were also calmer, which explains part of it.');
  });

  it('quotes the generated figures, none typed by hand', () => {
    const q = INVESTOR_EVIDENCE.qualityDips, l = INVESTOR_EVIDENCE.lynchAvoids;
    expect(qualityText()).toContain(`${(q.likedFellHard * 100).toFixed(1)}% of such dips`);
    expect(qualityText()).toContain(`against ${(q.otherFellHard * 100).toFixed(1)}% of other dips`);
    expect(qualityText()).toContain(`${Math.round(q.likedMean * 100)}% a year against ${Math.round(q.otherMean * 100)}%`);
    expect(lynchText()).toContain(`${Math.abs(l.gap * 100).toFixed(1)} points a year worse`);
    // The figures of the story (docs/investor-research.md, section 4), as the generated file has them today.
    expect(qualityText()).toContain('20.5% of such dips');
    expect(qualityText()).toContain('17% a year against 24%');
    expect(lynchText()).toContain('6.7 points a year worse');
  });

  // Every hover on the page is 50 words at most.
  it('keeps each hover to 50 words', () => {
    const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
    [qualityText(), lynchText(), TESTED_CHECKS_HELP].forEach(text => expect(words(text)).toBeLessThanOrEqual(50));
  });

  it('says that nothing is ranked or sized by them, and names no test by its number', () => {
    expect(TESTED_CHECKS_HELP).toContain('Nothing is ranked or sized by them.');
    [qualityText(), lynchText(), TESTED_CHECKS_HELP].forEach(text => expect(text).not.toMatch(/#\d/));
  });
});

describe('tested investor checks: which rows get them', () => {
  // A dip Buffett's and Munger's checklists like: steady, profitable, little debt, fairly priced.
  const quality = () => company({years: steady()});
  // Lynch avoids a stock expensive for its growth: P/E far above its growth.
  const pricey = () => company({pe: 60, price: 80, eps3y: 3, sales5y: 2, years: steady().map(r => ({...r, pe: 60}))});

  it('shows nothing on a row not marked DIP BUY', () => {
    expect(testedChecksOf(quality(), WATCH, made)).toBeUndefined();
    expect(testedChecksOf(quality(), null, made)).toBeUndefined();
    expect(testedChecksOf(undefined, DIP, made)).toBeUndefined();
  });

  it('tags a quality dip, with its sentence under the pointer', () => {
    const stock = quality();
    const v = testedVerdicts(stock);
    expect(v.buffett === 'likes' || v.munger === 'likes').withContext(JSON.stringify(v)).toBeTrue();
    const shown = testedChecksOf(stock, DIP, made)!;
    expect(shown.checks.map(it => it.id)).toContain('quality');
    expect(shown.tip).toContain(qualityText(made));
  });

  it('tags a stock Lynch avoids as expensive for its growth', () => {
    const stock = pricey();
    expect(testedVerdicts(stock).lynch).toBe('avoids');
    const shown = testedChecksOf(stock, DIP, made)!;
    expect(shown.checks.map(it => it.id)).toContain('lynch-avoids');
    expect(shown.tip).toContain(lynchText(made));
  });

  it('gives no tag for a check that no longer passes in the generated figures', () => {
    const failed = {qualityDips: {...made.qualityDips, pass: false}, lynchAvoids: {...made.lynchAvoids, pass: false}};
    const shown = testedChecksOf(quality(), DIP, failed)!;
    expect(shown.checks).toEqual([]);
    expect(shown.tip).toBe("Neither tested check applies: Buffett's and Munger's checklists do not like this dip, and Lynch's does not avoid it.");
  });

  it('judges the stock on the numbers the tests had, not the ones they could not rebuild', () => {
    const facts = asTested(factsOf(quality()));
    expect(facts.currentRatio).toBeUndefined();
    expect(facts.grossMargin5y).toBeUndefined();
    expect(facts.dividendYield).toBeUndefined();
    expect(facts.insiderPercent).toBeUndefined();
    expect(facts.institutionPercent).toBeUndefined();
    // The numbers the tests did have are kept.
    expect(facts.pe).toBe(16);
    expect(facts.debtToEquity).toBe(0.3);
    expect(facts.years.length).toBe(10);
  });
});
