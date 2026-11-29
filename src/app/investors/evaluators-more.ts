import {Stock} from '../api/microsoft-money.service';
import {CheckDef, CheckOutcome, Evaluation, evaluate, Evaluator, Facts, factsOf, InvestorId, Theme, THEMES} from './evaluators';

/**
 * Two more checklists, added 2026-11-29 for a fuller picture. They ask what the first five do not:
 *   - William O'Neil (CAN SLIM): is the stock acting strong, with profits accelerating? (momentum)
 *   - Joseph Piotroski (F-score): is the business getting better or worse? (direction of change)
 * Untested: no pre-registered test has been run on them. They live apart from evaluators.ts, which is fixed by the
 * tests #10-#13 (its SHA-256 is checked), and use the same verdict rule (evaluate).
 *
 * Units as in evaluators.ts; also: quote.return1Year is a percent; operating cash is taken as market value ÷
 * price-to-cash-flow, because companyMetrics.operatingCashFlow gave odd values (KO −$3.5B on 2026-11-28).
 */
export type MoreInvestorId = 'oneil' | 'piotroski';
export type AnyInvestorId = InvestorId | MoreInvestorId;
export type MoreTheme = Theme | 'momentum' | 'improving';

export const MORE_THEMES: { id: MoreTheme, label: string }[] = [
  ...THEMES,
  {id: 'momentum', label: 'Price acting strong'},
  {id: 'improving', label: 'Getting better year on year'},
];

type Quarter = { eps?: number, sales?: number };
type Year2 = { netIncome?: number, assets?: number, revenue?: number, operatingIncome?: number, longTermDebt?: number, shares?: number };

export type MoreFacts = Facts & {
  /** Reported quarters, oldest first (only those already released). */
  quarters: Quarter[],
  return1Year?: number,
  roeLatest?: number,
  operatingCash?: number,
  /** The two latest yearly statements, with assets in dollars. */
  last?: Year2, before?: Year2,
};

const num = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : undefined;

export function moreFactsOf(stock: Stock, now: Date = new Date()): MoreFacts {
  const facts = factsOf(stock);
  const quarterly = stock.forecast?.History?.quarterly ?? {};
  const quarters = Object.keys(quarterly).sort().map(k => quarterly[k])
    .filter(q => { const d = q?.EarningReleaseDate ? new Date(q.EarningReleaseDate) : undefined; return !!d && !isNaN(d.getTime()) && d < now; })
    .map(q => ({eps: num(q.EpsActual), sales: num(q.RevenueActual)}));
  const statements = stock.equity?.analysis?.annualStatements ?? {};
  const years: Year2[] = Object.keys(statements).sort().map(y => {
    const r = statements[y] as Record<string, unknown>;
    const assets = num(r['assets']);
    const op = num(r['operatingIncome']);
    return {
      netIncome: num(r['netIncome']), assets: assets !== undefined ? assets * 1e6 : undefined, revenue: num(r['revenue']),
      operatingIncome: op !== undefined ? op * 1e6 : undefined, longTermDebt: num(r['longTermDebt']), shares: num(r['sharesOutstanding']),
    };
  });
  const pcf = facts.priceToCashFlow;
  return {
    ...facts, quarters,
    return1Year: num(stock.quote?.return1Year),
    roeLatest: facts.years.filter(y => y.roe !== undefined).slice(-1)[0]?.roe,
    operatingCash: facts.marketCap !== undefined && pcf !== undefined && pcf > 0 ? facts.marketCap / pcf : undefined,
    last: years[years.length - 1], before: years[years.length - 2],
  };
}

const UNKNOWN: CheckOutcome = {result: 'unknown', value: 'no data'};
const outcome = (pass: boolean, value: string): CheckOutcome => ({result: pass ? 'pass' : 'fail', value});
const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`;

/** Latest reported quarter against the same quarter a year earlier, in %. */
function quarterGrowth(f: MoreFacts, field: keyof Quarter): number | undefined {
  const q = f.quarters;
  if (q.length < 5) return undefined;
  const now = q[q.length - 1][field], then = q[q.length - 5][field];
  return now !== undefined && then !== undefined && then > 0 ? (now / then - 1) * 100 : undefined;
}

type MoreCheck = Omit<CheckDef, 'theme' | 'evaluate'> & { theme: MoreTheme, evaluate: (f: MoreFacts) => CheckOutcome };
type MoreEvaluator = Omit<Evaluator, 'id' | 'checks'> & { id: MoreInvestorId, checks: MoreCheck[] };

// ---------------------------------------------------------------------------------------------------------------
// William O'Neil: CAN SLIM
// ---------------------------------------------------------------------------------------------------------------

const ONEIL: MoreEvaluator = {
  id: 'oneil',
  name: 'William O\'Neil',
  question: 'A leader, with profits speeding up?',
  source: 'How to Make Money in Stocks (CAN SLIM); Investor\'s Business Daily',
  dealbreakers: ['o-quarter'],
  checks: [
    {
      id: 'o-quarter', theme: 'growth', label: 'Profit per share in the latest quarter up at least 25% on the same quarter a year before',
      evaluate: f => { const g = quarterGrowth(f, 'eps'); return g === undefined ? UNKNOWN : outcome(g >= 25, pct(g)); },
    },
    {
      id: 'o-sales', theme: 'growth', label: 'Sales in the latest quarter up at least 25% on a year before',
      evaluate: f => { const g = quarterGrowth(f, 'sales'); return g === undefined ? UNKNOWN : outcome(g >= 25, pct(g)); },
    },
    {
      id: 'o-annual', theme: 'growth', label: 'Profit per share grew at least 25% a year over the last 3 years',
      evaluate: f => f.epsGrowth3y === undefined ? UNKNOWN : outcome(f.epsGrowth3y >= 25, `${pct(f.epsGrowth3y)} a year`),
    },
    {
      id: 'o-roe', theme: 'quality', label: 'Earns at least 17 cents a year on each dollar of the owners\' money',
      evaluate: f => f.roeLatest === undefined ? UNKNOWN : outcome(f.roeLatest >= 17, `${f.roeLatest.toFixed(0)}% last year`),
    },
    {
      id: 'o-high', theme: 'momentum', label: 'Trading near its high: at most 15% below its 52-week high',
      evaluate: f => f.belowHigh === undefined ? UNKNOWN : outcome(f.belowHigh <= 15, `${f.belowHigh.toFixed(0)}% below the high`),
    },
    {
      id: 'o-leader', theme: 'momentum', label: 'A leader: price up at least 20% over the past year',
      evaluate: f => f.return1Year === undefined ? UNKNOWN : outcome(f.return1Year >= 20, `${pct(f.return1Year)} in a year`),
    },
    {
      id: 'o-funds', theme: 'owners', label: 'Backed by big funds: they own at least 20%',
      evaluate: f => f.institutionPercent === undefined ? UNKNOWN : outcome(f.institutionPercent >= 20, `funds own ${f.institutionPercent.toFixed(0)}%`),
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Joseph Piotroski: the F-score (latest year against the year before)
// ---------------------------------------------------------------------------------------------------------------

function both<T>(f: MoreFacts, read: (y: Year2) => T | undefined): [T, T] | undefined {
  const a = f.last && read(f.last), b = f.before && read(f.before);
  return a !== undefined && b !== undefined ? [a, b] : undefined;
}
const per = (a?: number, b?: number) => a !== undefined && b !== undefined && b > 0 ? a / b : undefined;

const PIOTROSKI: MoreEvaluator = {
  id: 'piotroski',
  name: 'Joseph Piotroski',
  question: 'Is the business getting better or worse?',
  source: 'Value Investing: The Use of Historical Financial Statement Information (2000), the F-score',
  dealbreakers: [],
  checks: [
    {
      id: 'p-profit', theme: 'quality', label: 'Made a profit last year',
      evaluate: f => f.last?.netIncome === undefined ? UNKNOWN : outcome(f.last.netIncome > 0, f.last.netIncome > 0 ? 'profit' : 'loss'),
    },
    {
      id: 'p-cash', theme: 'quality', label: 'Brings in cash from its business',
      evaluate: f => f.priceToCashFlow === undefined ? UNKNOWN : outcome(f.priceToCashFlow > 0, f.priceToCashFlow > 0 ? 'cash coming in' : 'cash going out'),
    },
    {
      id: 'p-roa', theme: 'improving', label: 'Earns more on its assets than the year before',
      evaluate: f => {
        const r = both(f, y => per(y.netIncome, y.assets));
        return r ? outcome(r[0] > r[1], `${(r[0] * 100).toFixed(1)}% vs ${(r[1] * 100).toFixed(1)}%`) : UNKNOWN;
      },
    },
    {
      id: 'p-accrual', theme: 'quality', label: 'Profit backed by cash: more cash came in than the profit says',
      evaluate: f => f.operatingCash === undefined || f.last?.netIncome === undefined ? UNKNOWN
        : outcome(f.operatingCash > f.last.netIncome, f.operatingCash > f.last.netIncome ? 'cash above profit' : 'cash below profit'),
    },
    {
      id: 'p-debt', theme: 'improving', label: 'Less long-term debt for its size than the year before',
      evaluate: f => {
        const r = both(f, y => per(y.longTermDebt, y.assets));
        return r ? outcome(r[0] <= r[1], `${(r[0] * 100).toFixed(0)}% of assets vs ${(r[1] * 100).toFixed(0)}%`) : UNKNOWN;
      },
    },
    {
      id: 'p-liquidity', theme: 'improving', label: 'Better able to pay its bills than the year before',
      evaluate: () => ({result: 'unknown', value: 'last year\'s current ratio is not in the data'}),
    },
    {
      id: 'p-shares', theme: 'owners', label: 'Issued no new shares last year',
      evaluate: f => {
        const r = both(f, y => y.shares);
        return r ? outcome(r[0] <= r[1] * 1.005, `shares ${pct((r[0] / r[1] - 1) * 100)}`) : UNKNOWN;
      },
    },
    {
      id: 'p-margin', theme: 'improving', label: 'Keeps more of each sales dollar than the year before (operating margin, in place of gross margin)',
      evaluate: f => {
        const r = both(f, y => per(y.operatingIncome, y.revenue));
        return r ? outcome(r[0] > r[1], `${(r[0] * 100).toFixed(1)}% vs ${(r[1] * 100).toFixed(1)}%`) : UNKNOWN;
      },
    },
    {
      id: 'p-turnover', theme: 'improving', label: 'Sells more for each dollar of assets than the year before',
      evaluate: f => {
        const r = both(f, y => per(y.revenue, y.assets));
        return r ? outcome(r[0] > r[1], `${r[0].toFixed(2)} vs ${r[1].toFixed(2)}`) : UNKNOWN;
      },
    },
  ],
};

export const MORE_EVALUATORS: MoreEvaluator[] = [ONEIL, PIOTROSKI];

/** The two checklists on a stock, with the same verdict rule as the first five. */
export function moreEvaluationsOf(stock: Stock, now: Date = new Date()): Evaluation[] {
  const facts = moreFactsOf(stock, now);
  return MORE_EVALUATORS.map(e => evaluate(e as unknown as Evaluator, facts as Facts));
}

/** Where all seven checklists overlap: for each theme, how many checks each gives it. */
export function overlapAll(all: { id: AnyInvestorId, checks: { theme: MoreTheme }[] }[]) {
  return MORE_THEMES.map(theme => {
    const counts = Object.fromEntries(all.map(e => [e.id, e.checks.filter(c => c.theme === theme.id).length])) as Record<AnyInvestorId, number>;
    return {theme, counts, investors: Object.values(counts).filter(n => n > 0).length};
  });
}
