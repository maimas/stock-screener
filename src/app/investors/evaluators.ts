import {Stock} from '../api/microsoft-money.service';

/**
 * Five checklists, each in the style of a well-known investor, built from what they published or said in public.
 * They are not these investors' own scores and none of them endorsed this. Nothing here has been tested on past
 * prices yet: the page shows them as untested (PRODUCT.md, "Tested, or said to be untested"). The reasoning behind
 * each check is in docs/investor-evaluators.md.
 *
 * Units, as the data source gives them (checked on live data 2026-11-28):
 *   - quote.peRatio, quote.marketCap (dollars), quote.yieldPercent (%)
 *   - companyMetrics.* margins, returns and growth rates are percents (31.2 = 31.2%); ratios are plain (0.98)
 *   - annualStatements[year]: returnOnEquity is a FRACTION (0.41 = 41%), netProfitMargin a percent,
 *     assets and liabilities are in MILLIONS of dollars, longTermDebt / netIncome / revenue in dollars,
 *     eps adjusted for later splits, averagePE the year's average P/E. Coverage goes back decades.
 *   - companyMetrics.interestCoverage is empty for every stock tried, so debt is measured against profit instead.
 */

export type CheckResult = 'pass' | 'fail' | 'unknown';

/** What a stock's numbers say on one check: the result, and the number it was decided on, in plain words. */
export type CheckOutcome = { result: CheckResult, value: string };

/** The ideas the checklists share. One check belongs to one theme; the page shows who looks at what. */
export type Theme = 'price' | 'debt' | 'quality' | 'record' | 'growth' | 'size' | 'owners' | 'drop';

export const THEMES: { id: Theme, label: string }[] = [
  {id: 'quality', label: 'Earns a lot on its money'},
  {id: 'record', label: 'Steady track record'},
  {id: 'debt', label: 'Little debt'},
  {id: 'price', label: 'Price is reasonable'},
  {id: 'growth', label: 'Keeps growing'},
  {id: 'owners', label: 'Fair to shareholders'},
  {id: 'size', label: 'Big, established company'},
  {id: 'drop', label: 'Out of favour right now'},
];

export type CheckDef = {
  id: string,
  theme: Theme,
  /** One plain sentence: what passing means. */
  label: string,
  evaluate: (facts: Facts) => CheckOutcome,
};

export type InvestorId = 'graham' | 'buffett' | 'munger' | 'lynch' | 'ackman';

export type Evaluator = {
  id: InvestorId,
  name: string,
  /** The question the checklist asks, in a few words. */
  question: string,
  /** Where the checks come from. */
  source: string,
  checks: CheckDef[],
  /** Checks that, failed, make the investor avoid the stock whatever the rest says. */
  dealbreakers: string[],
};

export type Verdict = 'likes' | 'unsure' | 'avoids' | 'no-view';

export type Evaluation = {
  investor: InvestorId,
  verdict: Verdict,
  passed: number,
  /** Checks that could be made (passed + failed). */
  known: number,
  total: number,
  outcomes: { check: CheckDef, outcome: CheckOutcome }[],
  /** A dealbreaker that failed, when one did. */
  brokenBy?: CheckDef,
  /** Lynch only: the kind of company, which decides one of his checks. */
  kind?: LynchKind,
};

// ---------------------------------------------------------------------------------------------------------------
// The numbers, read once from a stock
// ---------------------------------------------------------------------------------------------------------------

export type Year = {
  year: string,
  eps?: number,
  netIncome?: number,
  revenue?: number,
  /** Return on equity, in %. */
  roe?: number,
  /** Net profit margin, in %. */
  margin?: number,
  averagePE?: number,
  longTermDebt?: number,
  /** Assets minus liabilities (book value), in dollars. */
  bookValue?: number,
  shares?: number,
};

export type Facts = {
  price?: number,
  pe?: number,
  marketCap?: number,
  dividendYield?: number,
  eps?: number,
  bookPerShare?: number,
  currentRatio?: number,
  debtToEquity?: number,
  grossMargin5y?: number,
  operatingMargin?: number,
  returnOnCapital5y?: number,
  revenueGrowth5y?: number,
  epsGrowth3y?: number,
  priceToCashFlow?: number,
  inventoryTurnover?: number,
  industryInventoryTurnover?: number,
  insiderPercent?: number,
  institutionPercent?: number,
  /** How far the price is below its 52-week high, in % (0 = at the high). */
  belowHigh?: number,
  /** Fiscal years, oldest first. */
  years: Year[],
};

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** The source writes e.g. -1000 for an unknown ratio. */
function ratio(value: unknown): number | undefined {
  const n = num(value);
  return n !== undefined && n >= 0 && n < 100 ? n : undefined;
}

function times(value: number | undefined, factor: number): number | undefined {
  return value === undefined ? undefined : value * factor;
}

export function factsOf(stock: Stock): Facts {
  const quote = stock.quote;
  const analysis = stock.equity?.analysis;
  const metrics = analysis?.companyMetrics;
  const key = analysis?.keyMetrics;
  const owners = stock.equity?.ownershipSummary ?? analysis?.ownershipSummary;
  const price = num(quote?.price);
  const high = num(quote?.price52wHigh);
  const statements = analysis?.annualStatements ?? {};
  const years: Year[] = Object.keys(statements).sort().map(year => {
    const row = statements[year] as Record<string, unknown>;
    const assets = num(row['assets']), liabilities = num(row['liabilities']);
    return {
      year,
      eps: num(row['eps']),
      netIncome: num(row['netIncome']),
      revenue: num(row['revenue']),
      roe: times(num(row['returnOnEquity']), 100),
      margin: num(row['netProfitMargin']),
      averagePE: num(row['averagePE']),
      longTermDebt: num(row['longTermDebt']),
      bookValue: assets !== undefined && liabilities !== undefined ? (assets - liabilities) * 1e6 : undefined,
      shares: num(row['sharesOutstanding']),
    };
  });
  return {
    price,
    pe: num(quote?.peRatio),
    marketCap: num(quote?.marketCap),
    dividendYield: num(quote?.yieldPercent),
    eps: num(key?.eps),
    bookPerShare: num(key?.bookValuePerShare),
    currentRatio: ratio(metrics?.currentRatio ?? key?.currentRatio),
    debtToEquity: ratio(metrics?.debtEquityRatio ?? key?.debtToEquityRatio),
    grossMargin5y: num(metrics?.averageGrossMargin5Year),
    operatingMargin: num(metrics?.operatingMargin),
    returnOnCapital5y: num(metrics?.returnOnCapital5YearAverage),
    revenueGrowth5y: num(metrics?.revenue5YearAverageGrowthRate),
    epsGrowth3y: num(metrics?.dilutedEPS3YearGrowth),
    priceToCashFlow: ratio(metrics?.priceCashFlowRatio),
    inventoryTurnover: ratio(metrics?.inventoryTurnover),
    industryInventoryTurnover: ratio(analysis?.industryMetrics?.inventoryTurnover),
    insiderPercent: num(owners?.insiderOwnershipPercent),
    institutionPercent: num(owners?.institutionalOwnershipPercent),
    belowHigh: price !== undefined && high !== undefined && high > 0 ? Math.max(0, (high - price) / high * 100) : undefined,
    years,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Small helpers for the checks
// ---------------------------------------------------------------------------------------------------------------

const UNKNOWN: CheckOutcome = {result: 'unknown', value: 'no data'};

function outcome(pass: boolean, value: string): CheckOutcome {
  return {result: pass ? 'pass' : 'fail', value};
}

/** The last `n` years that have the field, oldest first; undefined when fewer than `least` have it. */
function lastYears<K extends keyof Year>(facts: Facts, field: K, n: number, least: number): (Year & Required<Pick<Year, K>>)[] | undefined {
  const rows = facts.years.filter(y => y[field] !== undefined).slice(-n) as (Year & Required<Pick<Year, K>>)[];
  return rows.length >= least ? rows : undefined;
}

function pct(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

function x(value: number, digits = 1): string {
  return value.toFixed(digits);
}

function money(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(0)}M`;
  return `$${value.toFixed(0)}`;
}

function average(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Shared by several checklists. */
function noLosses(years: number): (f: Facts) => CheckOutcome {
  return f => {
    const rows = lastYears(f, 'netIncome', years, 5);
    if (!rows) return UNKNOWN;
    const losses = rows.filter(r => r.netIncome <= 0).length;
    return outcome(losses === 0, losses === 0 ? `profit in all ${rows.length} years` : `${losses} loss ${losses === 1 ? 'year' : 'years'} of ${rows.length}`);
  };
}

/** Change in the number of shares over the last `years` years, in %. */
function shareChange(f: Facts, years: number): { change: number, span: number } | undefined {
  const rows = lastYears(f, 'shares', years + 1, 3);
  if (!rows) return undefined;
  const first = rows[0].shares, last = rows[rows.length - 1].shares;
  return first > 0 ? {change: (last / first - 1) * 100, span: rows.length - 1} : undefined;
}

/** Average of the yearly average P/E over the last `years` years (positive years only). */
function historicPE(f: Facts, years: number): number | undefined {
  const rows = lastYears(f, 'averagePE', years, 3)?.filter(r => r.averagePE > 0 && r.averagePE < 500);
  return rows && rows.length >= 3 ? average(rows.map(r => r.averagePE)) : undefined;
}

function belowOwnHistory(years: number): (f: Facts) => CheckOutcome {
  return f => {
    const usual = historicPE(f, years);
    if (f.pe === undefined || f.pe <= 0 || usual === undefined) return UNKNOWN;
    return outcome(f.pe <= usual, `P/E ${x(f.pe)} vs its ${years}-year average ${x(usual)}`);
  };
}

/** Long-term debt in years of the latest profit. */
function debtYears(f: Facts): CheckOutcome & { years?: number } {
  const last = f.years.filter(y => y.longTermDebt !== undefined && y.netIncome !== undefined).slice(-1)[0];
  if (!last) return UNKNOWN;
  if (last.netIncome! <= 0) return {result: 'fail', value: 'no profit to pay debt from'};
  const years = last.longTermDebt! / last.netIncome!;
  return {result: 'pass', value: `debt = ${x(years)} years of profit`, years};
}

function debtWithin(limit: number): (f: Facts) => CheckOutcome {
  return f => {
    const d = debtYears(f);
    return d.years === undefined ? d : outcome(d.years <= limit, d.value);
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Benjamin Graham: is it cheap and safe?
// ---------------------------------------------------------------------------------------------------------------

const GRAHAM: Evaluator = {
  id: 'graham',
  name: 'Benjamin Graham',
  question: 'Is it cheap and safe?',
  source: 'The Intelligent Investor: the defensive investor\'s seven tests',
  dealbreakers: ['g-losses'],
  checks: [
    {
      id: 'g-size', theme: 'size', label: 'Not a small company (worth at least $2 billion)',
      evaluate: f => f.marketCap === undefined ? UNKNOWN : outcome(f.marketCap >= 2e9, `worth ${money(f.marketCap)}`),
    },
    {
      id: 'g-current', theme: 'debt', label: 'Can easily pay its bills: twice as much coming in within a year as going out',
      evaluate: f => f.currentRatio === undefined ? UNKNOWN : outcome(f.currentRatio >= 2, `current ratio ${x(f.currentRatio)}`),
    },
    {
      id: 'g-debt', theme: 'debt', label: 'Long-term debt is less than what the company is worth on its books',
      evaluate: f => {
        const last = f.years.filter(y => y.longTermDebt !== undefined && y.bookValue !== undefined).slice(-1)[0];
        if (!last) return UNKNOWN;
        return outcome(last.bookValue! > 0 && last.longTermDebt! <= last.bookValue!,
          `debt ${money(last.longTermDebt!)} vs book ${money(last.bookValue!)}`);
      },
    },
    {id: 'g-losses', theme: 'record', label: 'Made a profit in each of the last 10 years', evaluate: noLosses(10)},
    {
      id: 'g-growth', theme: 'growth', label: 'Profit per share grew at least a third over 10 years (3-year averages)',
      evaluate: f => {
        const rows = lastYears(f, 'eps', 10, 8);
        if (!rows) return UNKNOWN;
        const start = average(rows.slice(0, 3).map(r => r.eps)), end = average(rows.slice(-3).map(r => r.eps));
        if (start <= 0) return outcome(false, 'no profit at the start');
        const growth = (end / start - 1) * 100;
        return outcome(growth >= 33, `grew ${pct(growth)}`);
      },
    },
    {
      id: 'g-pe', theme: 'price', label: 'Price is at most 15 times the average profit of the last 3 years',
      evaluate: f => {
        const rows = lastYears(f, 'eps', 3, 3);
        if (!rows || f.price === undefined) return UNKNOWN;
        const eps = average(rows.map(r => r.eps));
        if (eps <= 0) return outcome(false, 'no average profit');
        const pe = f.price / eps;
        return outcome(pe <= 15, `${x(pe)} times`);
      },
    },
    {
      id: 'g-number', theme: 'price', label: 'Price at or below the "Graham number" (P/E × price-to-book at most 22.5)',
      evaluate: f => {
        if (f.price === undefined || f.eps === undefined || f.bookPerShare === undefined) return UNKNOWN;
        if (f.eps <= 0 || f.bookPerShare <= 0) return outcome(false, 'no profit or no book value');
        const graham = Math.sqrt(22.5 * f.eps * f.bookPerShare);
        return outcome(f.price <= graham, `Graham number $${x(graham, 2)}, price $${x(f.price, 2)}`);
      },
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Warren Buffett: a wonderful business at a fair price
// ---------------------------------------------------------------------------------------------------------------

const BUFFETT: Evaluator = {
  id: 'buffett',
  name: 'Warren Buffett',
  question: 'A wonderful business at a fair price?',
  source: 'Berkshire Hathaway shareholder letters',
  dealbreakers: [],
  checks: [
    {
      id: 'b-roe', theme: 'quality', label: 'Earned at least 15 cents a year on each dollar of the owners\' money, every year for 10 years',
      evaluate: f => {
        const rows = lastYears(f, 'roe', 10, 5);
        if (!rows) return UNKNOWN;
        const low = Math.min(...rows.map(r => r.roe));
        return outcome(low >= 15, `lowest year ${pct(low)}`);
      },
    },
    {
      id: 'b-gross', theme: 'quality', label: 'Keeps at least 40 cents of each sales dollar after the cost of the goods (pricing power)',
      evaluate: f => f.grossMargin5y === undefined ? UNKNOWN : outcome(f.grossMargin5y >= 40, `${pct(f.grossMargin5y)} on 5-year average`),
    },
    {id: 'b-debt', theme: 'debt', label: 'Could pay off its long-term debt with 4 years of profit', evaluate: debtWithin(4)},
    {
      id: 'b-eps', theme: 'record', label: 'Profit per share is higher than 10 years ago, with at most 2 down years',
      evaluate: f => {
        const rows = lastYears(f, 'eps', 10, 5);
        if (!rows) return UNKNOWN;
        const down = rows.slice(1).filter((r, i) => r.eps < rows[i].eps).length;
        const higher = rows[rows.length - 1].eps > rows[0].eps;
        return outcome(higher && down <= 2, `${higher ? 'higher' : 'not higher'}, ${down} down ${down === 1 ? 'year' : 'years'}`);
      },
    },
    {
      id: 'b-shares', theme: 'owners', label: 'Doesn\'t keep issuing new shares (count flat or falling over 5 years)',
      evaluate: f => {
        const c = shareChange(f, 5);
        return c === undefined ? UNKNOWN : outcome(c.change <= 2, `shares ${c.change >= 0 ? '+' : ''}${pct(c.change, 1)}`);
      },
    },
    {id: 'b-price', theme: 'price', label: 'Price is no higher than usual: P/E at or below its own 10-year average', evaluate: belowOwnHistory(10)},
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Charlie Munger: invert, what could ruin this?
// ---------------------------------------------------------------------------------------------------------------

const MUNGER: Evaluator = {
  id: 'munger',
  name: 'Charlie Munger',
  question: 'What could ruin this? (and is it great?)',
  source: 'Poor Charlie\'s Almanack; Daily Journal and Berkshire meetings',
  dealbreakers: ['m-losses'],
  checks: [
    {
      id: 'm-roc', theme: 'quality', label: 'Earns at least 15% a year on all the money in the business (5-year average)',
      evaluate: f => f.returnOnCapital5y === undefined ? UNKNOWN : outcome(f.returnOnCapital5y >= 15, pct(f.returnOnCapital5y)),
    },
    {
      id: 'm-margin', theme: 'record', label: 'Profit margin never fell sharply (more than 3 points in one year) in the last 5 years',
      evaluate: f => {
        const rows = lastYears(f, 'margin', 6, 4);
        if (!rows) return UNKNOWN;
        const worst = Math.min(...rows.slice(1).map((r, i) => r.margin - rows[i].margin));
        return outcome(worst >= -3, worst >= 0 ? 'never fell' : `worst year ${x(worst)} points`);
      },
    },
    {id: 'm-losses', theme: 'record', label: 'No loss year in the last 10 years', evaluate: noLosses(10)},
    {
      id: 'm-debt', theme: 'debt', label: 'Debt no bigger than the owners\' money (debt/equity at most 1)',
      evaluate: f => f.debtToEquity === undefined ? UNKNOWN : outcome(f.debtToEquity <= 1, `debt/equity ${x(f.debtToEquity, 2)}`),
    },
    {
      id: 'm-dilution', theme: 'owners', label: 'Doesn\'t shrink your share of it: shares up at most 5% over 5 years',
      evaluate: f => {
        const c = shareChange(f, 5);
        return c === undefined ? UNKNOWN : outcome(c.change <= 5, `shares ${c.change >= 0 ? '+' : ''}${pct(c.change, 1)}`);
      },
    },
    {
      id: 'm-sales', theme: 'growth', label: 'Sales are not shrinking (5-year average growth above zero)',
      evaluate: f => f.revenueGrowth5y === undefined ? UNKNOWN : outcome(f.revenueGrowth5y > 0, `${pct(f.revenueGrowth5y, 1)} a year`),
    },
    {
      id: 'm-price', theme: 'price', label: 'Not absurdly priced: P/E at most 30, or below its own 10-year average',
      evaluate: f => {
        if (f.pe === undefined || f.pe <= 0) return f.pe === undefined ? UNKNOWN : outcome(false, 'no profit');
        const usual = historicPE(f, 10);
        return outcome(f.pe <= 30 || (usual !== undefined && f.pe <= usual),
          `P/E ${x(f.pe)}${usual !== undefined ? `, usual ${x(usual)}` : ''}`);
      },
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Peter Lynch: growth you can pay for
// ---------------------------------------------------------------------------------------------------------------

/** Lynch sorts companies into kinds before judging them, because each kind needs a different test. */
export type LynchKind = 'slow grower' | 'stalwart' | 'fast grower' | 'cyclical' | 'turnaround' | 'losing money' | 'unknown';

/** Yearly profit growth Lynch would use: the 3-year profit growth, or sales growth when that is missing. */
function lynchGrowth(f: Facts): number | undefined {
  return f.epsGrowth3y ?? f.revenueGrowth5y;
}

export function lynchKind(f: Facts): LynchKind {
  const eps = lastYears(f, 'eps', 10, 3);
  const latest = f.eps ?? eps?.[eps.length - 1]?.eps;
  if (latest === undefined) return 'unknown';
  if (latest <= 0) return 'losing money';
  if (eps && eps.slice(-4, -1).some(r => r.eps <= 0)) return 'turnaround';
  // Profit falling by more than a quarter in two or more of the last 10 years: it moves with the economy.
  const slumps = eps ? eps.slice(1).filter((r, i) => eps[i].eps > 0 && r.eps < eps[i].eps * 0.75).length : 0;
  if (slumps >= 2) return 'cyclical';
  const growth = lynchGrowth(f);
  if (growth === undefined) return 'unknown';
  return growth < 5 ? 'slow grower' : growth <= 15 ? 'stalwart' : 'fast grower';
}

const LYNCH: Evaluator = {
  id: 'lynch',
  name: 'Peter Lynch',
  question: 'Growth you can pay for?',
  source: 'One Up on Wall Street; Beating the Street',
  dealbreakers: [],
  checks: [
    {
      id: 'l-peg', theme: 'price', label: 'P/E no higher than its yearly profit growth (PEG at most 1)',
      evaluate: f => {
        const g = lynchGrowth(f);
        if (f.pe === undefined || g === undefined) return UNKNOWN;
        if (f.pe <= 0 || g <= 0) return outcome(false, g <= 0 ? 'not growing' : 'no profit');
        const peg = f.pe / g;
        return outcome(peg <= 1, `PEG ${x(peg, 2)}`);
      },
    },
    {
      id: 'l-dividend', theme: 'price', label: 'Growth plus dividend at least 1.5 times the P/E',
      evaluate: f => {
        const g = lynchGrowth(f);
        if (f.pe === undefined || g === undefined) return UNKNOWN;
        if (f.pe <= 0) return outcome(false, 'no profit');
        const score = (g + (f.dividendYield ?? 0)) / f.pe;
        return outcome(score >= 1.5, `${x(score, 2)} times`);
      },
    },
    {
      id: 'l-debt', theme: 'debt', label: 'Little debt (debt/equity at most 0.5)',
      evaluate: f => f.debtToEquity === undefined ? UNKNOWN : outcome(f.debtToEquity <= 0.5, `debt/equity ${x(f.debtToEquity, 2)}`),
    },
    {
      id: 'l-insiders', theme: 'owners', label: 'The people running it own a real stake (at least 1%)',
      evaluate: f => f.insiderPercent === undefined ? UNKNOWN : outcome(f.insiderPercent >= 1, `insiders own ${pct(f.insiderPercent, 1)}`),
    },
    {
      id: 'l-crowd', theme: 'owners', label: 'Not yet crowded: big funds own at most 60%',
      evaluate: f => f.institutionPercent === undefined ? UNKNOWN : outcome(f.institutionPercent <= 60, `funds own ${pct(f.institutionPercent)}`),
    },
    {
      id: 'l-kind', theme: 'growth', label: 'Passes the test for its kind of company',
      evaluate: f => {
        const kind = lynchKind(f);
        const g = lynchGrowth(f);
        switch (kind) {
          case 'fast grower':
            return outcome(g! <= 30, `fast grower, ${pct(g!)} a year (over 30% rarely lasts)`);
          case 'stalwart':
            return f.pe === undefined ? UNKNOWN : outcome(f.pe > 0 && f.pe <= 20, `stalwart, P/E ${x(f.pe)} (at most 20)`);
          case 'slow grower':
            return outcome((f.dividendYield ?? 0) >= 3, `slow grower, dividend ${pct(f.dividendYield ?? 0, 1)} (at least 3%)`);
          case 'turnaround':
            return f.currentRatio === undefined ? UNKNOWN : outcome(f.currentRatio >= 1.5, `turnaround, current ratio ${x(f.currentRatio)} (at least 1.5 to survive)`);
          case 'cyclical':
            return {result: 'unknown', value: 'cyclical: Lynch times these by the cycle, which this can\'t judge'};
          case 'losing money':
            return outcome(false, 'losing money');
          default:
            return UNKNOWN;
        }
      },
    },
    {
      id: 'l-stock', theme: 'record', label: 'Goods not piling up: sells its stock at least as fast as its industry',
      evaluate: f => f.inventoryTurnover === undefined || f.industryInventoryTurnover === undefined || f.inventoryTurnover === 0
        ? {result: 'unknown', value: 'no stock of goods to judge'}
        : outcome(f.inventoryTurnover >= f.industryInventoryTurnover, `${x(f.inventoryTurnover)}× a year vs industry ${x(f.industryInventoryTurnover)}×`),
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Bill Ackman: a great, simple business, temporarily out of favour
// ---------------------------------------------------------------------------------------------------------------

const ACKMAN: Evaluator = {
  id: 'ackman',
  name: 'Bill Ackman',
  question: 'A great, simple business that is out of favour?',
  source: 'Pershing Square investor presentations and letters',
  dealbreakers: [],
  checks: [
    {
      id: 'a-size', theme: 'size', label: 'Large and dominant (worth at least $20 billion)',
      evaluate: f => f.marketCap === undefined ? UNKNOWN : outcome(f.marketCap >= 20e9, `worth ${money(f.marketCap)}`),
    },
    {
      id: 'a-predictable', theme: 'record', label: 'Predictable: sales grew in at least 4 of the last 5 years',
      evaluate: f => {
        const rows = lastYears(f, 'revenue', 6, 4);
        if (!rows) return UNKNOWN;
        const up = rows.slice(1).filter((r, i) => r.revenue > rows[i].revenue).length;
        const of = rows.length - 1;
        return outcome(up >= Math.min(4, of), `up in ${up} of ${of} years`);
      },
    },
    {
      id: 'a-margin', theme: 'quality', label: 'Keeps at least 20 cents of each sales dollar as operating profit',
      evaluate: f => f.operatingMargin === undefined ? UNKNOWN : outcome(f.operatingMargin >= 20, pct(f.operatingMargin)),
    },
    {
      id: 'a-cash', theme: 'price', label: 'Throws off cash: price at most 20 times its yearly cash from operations',
      evaluate: f => f.priceToCashFlow === undefined ? UNKNOWN : outcome(f.priceToCashFlow > 0 && f.priceToCashFlow <= 20, `${x(f.priceToCashFlow)} times`),
    },
    {id: 'a-debt', theme: 'debt', label: 'Strong balance sheet: long-term debt at most 3 years of profit', evaluate: debtWithin(3)},
    {id: 'a-cheaper', theme: 'drop', label: 'Cheaper than usual: P/E below its own 5-year average', evaluate: belowOwnHistory(5)},
    {
      id: 'a-drop', theme: 'drop', label: 'Out of favour: at least 15% below its 52-week high',
      evaluate: f => f.belowHigh === undefined ? UNKNOWN : outcome(f.belowHigh >= 15, `${pct(f.belowHigh)} below the high`),
    },
  ],
};

export const EVALUATORS: Evaluator[] = [GRAHAM, BUFFETT, MUNGER, LYNCH, ACKMAN];

// ---------------------------------------------------------------------------------------------------------------
// Verdicts and agreement
// ---------------------------------------------------------------------------------------------------------------

/** Fewer checks than this that could be made, and the investor has no view. */
export const MIN_KNOWN = 4;
/** Share of the checks that could be made: at least this passed → likes; below AVOID_BELOW → avoids. */
export const LIKE_AT = 0.7;
export const AVOID_BELOW = 0.4;

export function evaluate(evaluator: Evaluator, facts: Facts): Evaluation {
  const outcomes = evaluator.checks.map(check => ({check, outcome: check.evaluate(facts)}));
  const passed = outcomes.filter(o => o.outcome.result === 'pass').length;
  const known = outcomes.filter(o => o.outcome.result !== 'unknown').length;
  const brokenBy = outcomes.find(o => evaluator.dealbreakers.includes(o.check.id) && o.outcome.result === 'fail')?.check;
  let verdict: Verdict;
  if (brokenBy) verdict = 'avoids';
  else if (known < MIN_KNOWN) verdict = 'no-view';
  else if (passed / known >= LIKE_AT) verdict = 'likes';
  else if (passed / known < AVOID_BELOW) verdict = 'avoids';
  else verdict = 'unsure';
  return {
    investor: evaluator.id, verdict, passed, known, total: evaluator.checks.length, outcomes, brokenBy,
    kind: evaluator.id === 'lynch' ? lynchKind(facts) : undefined,
  };
}

export type Agreement = 'agree-buy' | 'lean-buy' | 'split' | 'lean-avoid' | 'agree-avoid' | 'no-view';

export type Panel = {
  evaluations: Evaluation[],
  likes: number,
  avoids: number,
  unsure: number,
  noView: number,
  agreement: Agreement,
};

/**
 * Agreement among the five: at least 4 on the same side is agreement; 3 on one side and none on the other is a
 * lean; anything else is a split. With fewer than 3 investors holding a view, there is no view.
 */
export function panelOf(stock: Stock): Panel {
  const facts = factsOf(stock);
  const evaluations = EVALUATORS.map(e => evaluate(e, facts));
  const count = (v: Verdict) => evaluations.filter(e => e.verdict === v).length;
  const likes = count('likes'), avoids = count('avoids'), unsure = count('unsure'), noView = count('no-view');
  let agreement: Agreement;
  if (evaluations.length - noView < 3) agreement = 'no-view';
  else if (likes >= 4) agreement = 'agree-buy';
  else if (avoids >= 4) agreement = 'agree-avoid';
  else if (likes >= 3 && avoids === 0) agreement = 'lean-buy';
  else if (avoids >= 3 && likes === 0) agreement = 'lean-avoid';
  else agreement = 'split';
  return {evaluations, likes, avoids, unsure, noView, agreement};
}

export const AGREEMENT_WORDS: Record<Agreement, string> = {
  'agree-buy': 'They agree: worth buying',
  'lean-buy': 'Leaning to buy',
  'split': 'Split',
  'lean-avoid': 'Leaning to avoid',
  'agree-avoid': 'They agree: stay away',
  'no-view': 'Too little data',
};

export const VERDICT_WORDS: Record<Verdict, string> = {
  likes: 'Likes',
  unsure: 'Unsure',
  avoids: 'Avoids',
  'no-view': 'No view',
};

/** Where the checklists overlap: for each theme, how many checks each investor gives it. */
export function overlap(): { theme: typeof THEMES[number], counts: Record<InvestorId, number>, investors: number }[] {
  return THEMES.map(theme => {
    const counts = Object.fromEntries(EVALUATORS.map(e => [e.id, e.checks.filter(c => c.theme === theme.id).length])) as Record<InvestorId, number>;
    return {theme, counts, investors: Object.values(counts).filter(n => n > 0).length};
  });
}

/** Order for the table: most agreement to buy first, most agreement to avoid last. */
export function byAgreement(a: Panel, b: Panel): number {
  return (b.likes - b.avoids) - (a.likes - a.avoids) || b.likes - a.likes;
}
