import {AnnualStatements, Stock} from "../api/microsoft-money.service";
import {FIGURES} from "./evidence.generated";
import {LOSING_TIP, LOSS_RISK_RATIO, losingMoney, losingMoneyFact} from "./loss-risk";
import {computeSignal} from "./signal";
import {flatCloses, makeStock, NOW, reportedQuarters, weeklyPattern} from "./testing/fixtures";
import {FIGURES_2026_11_21} from "./testing/figures";

type Report = { netIncome?: number, endDate: string, sourceDate: string };

/** A yearly report for the year ending `end`, filed on `filed`. */
function report(netIncome: number | undefined, end: string, filed: string): Report {
  return {netIncome, endDate: `${end}T00:00:00Z`, sourceDate: `${filed}T00:00:00Z`};
}

/** The reports in the order given: keys that are not numbers keep it (the data source keys them by year). */
function withReports<T extends Stock>(stock: T, ...reports: Report[]): T {
  const listed: Record<string, Report> = {};
  reports.forEach((it, i) => listed[`report${i}`] = it);
  stock.equity.analysis.annualStatements = listed as unknown as AnnualStatements;
  return stock;
}

const company = (...reports: Report[]) => withReports(makeStock(), ...reports);

/** A DIP BUY: 20% below its high, sales up 20%; volatile with the weekly returns given, calm without. */
function growing(below: number, weeklyReturns?: number[]) {
  return makeStock({
    price: 100 - below, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
    closes: weeklyReturns ? weeklyPattern(250, weeklyReturns) : flatCloses(250, 100 - below),
  });
}

describe('losingMoney (a net loss in the latest yearly report filed, as pre-registered #10 measured it)', () => {
  it('is true when the latest report filed shows a net loss', () => {
    expect(losingMoney(company(report(5e6, '2024-12-31', '2025-02-20'), report(-3e6, '2025-12-31', '2026-02-20')), NOW)).toBe(true);
  });

  it('is false when the latest report filed shows a profit, whatever the year before', () => {
    expect(losingMoney(company(report(-3e6, '2024-12-31', '2025-02-20'), report(5e6, '2025-12-31', '2026-02-20')), NOW)).toBe(false);
  });

  it('goes by the year a report covers, not by the order the data source lists them in', () => {
    expect(losingMoney(company(report(-3e6, '2025-12-31', '2026-02-20'), report(5e6, '2024-12-31', '2025-02-20')), NOW)).toBe(true);
  });

  it('does not use a report filed after the day it is asked on', () => {
    const stock = company(report(5e6, '2024-12-31', '2025-02-20'), report(-3e6, '2025-12-31', '2026-02-20'));
    expect(losingMoney(stock, new Date('2026-02-10T12:00:00Z'))).toBe(false);
  });

  it('is unknown when the latest year reported ended more than 18 months ago', () => {
    const stock = company(report(-3e6, '2024-12-31', '2025-02-20'));
    expect(losingMoney(stock, new Date('2026-06-15T12:00:00Z'))).toBe(true);      // 18 months after the year's end
    expect(losingMoney(stock, new Date('2026-07-15T12:00:00Z'))).toBeUndefined(); // 19
  });

  it('does not use a report filed more than 400 days after its year ended', () => {
    const asked = new Date('2027-02-20T12:00:00Z');
    expect(losingMoney(company(report(-3e6, '2025-12-31', '2027-02-10')), asked)).toBeUndefined(); // 406 days
    expect(losingMoney(company(report(-3e6, '2025-12-31', '2026-10-27')), asked)).toBe(true);      // 300 days
  });

  it('is unknown without reports, or when the latest one has no net income or exactly none', () => {
    expect(losingMoney(makeStock(), NOW)).toBeUndefined();
    expect(losingMoney(undefined, NOW)).toBeUndefined();
    expect(losingMoney(company(report(undefined, '2025-12-31', '2026-02-20')), NOW)).toBeUndefined();
    expect(losingMoney(company(report(0, '2025-12-31', '2026-02-20')), NOW)).toBeUndefined();
  });
});

describe('LOSS_RISK_RATIO', () => {
  it('is the ratio pre-registered #10 recorded, since it passed, and makes a bad case worse, not milder', () => {
    expect(FIGURES.lossRisk.passed).toBe(true);
    expect(LOSS_RISK_RATIO).toBe(FIGURES.lossRisk.ratio);
    expect(LOSS_RISK_RATIO).toBeGreaterThan(1);
  });
});

describe('computeSignal and losing money', () => {
  const loss = report(-3e6, '2025-12-31', '2026-02-20'), profit = report(5e6, '2025-12-31', '2026-02-20');

  it('says whether a DIP BUY is losing money', () => {
    expect(computeSignal(withReports(growing(20), loss), NOW)!.losingMoney).toBe(true);
    expect(computeSignal(withReports(growing(20), profit), NOW)!.losingMoney).toBe(false);
  });

  it('leaves it unset when there is no report to go by', () => {
    expect('losingMoney' in computeSignal(growing(20), NOW)!).toBe(false);
  });

  it('leaves it unset for a stock that is not a DIP BUY: only DIP BUYs are sized', () => {
    const watch = computeSignal(withReports(growing(5), loss), NOW)!;
    expect(watch.verdict).toBe('WATCH');
    expect('losingMoney' in watch).toBe(false);
  });
});

describe('losingMoneyFact (the line under "Risk of this stock")', () => {
  const cases = FIGURES_2026_11_21.cases;

  it('names the bad case it is counted at beside its group\'s', () => {
    expect(losingMoneyFact({group: 'volatile', lossPercent: 47, typicalPercent: 2.4, gainPercent: 85, losingMoney: true}, cases))
      .toEqual({label: 'Losing money', value: 'Bad case −47% (volatile DIP BUYs: −41%)', needs: 'a net loss in its latest yearly report', tip: LOSING_TIP});
    // A review (2026-11-28): "Bad case −NN%" read as a forecast, with nothing to say what it is.
    expect(LOSING_TIP).toMatch(/^Bad case: in the tests, 1 in 10 DIP BUYs .+ in the 6 months after the mark\. .+ not a forecast for this one\.$/);
    expect(losingMoneyFact({group: 'middle', lossPercent: 40, typicalPercent: 2, gainPercent: 60, losingMoney: true}, cases)?.value)
      .toMatch(/^Bad case −40% \(DIP BUYs between calm and volatile: −\d+%\)$/);
  });

  it('is not there for a stock whose bad case is its group\'s', () => {
    expect(losingMoneyFact({group: 'volatile', lossPercent: 41, typicalPercent: 2.4, gainPercent: 85}, cases)).toBeUndefined();
    expect(losingMoneyFact(undefined, cases)).toBeUndefined();
  });
});
