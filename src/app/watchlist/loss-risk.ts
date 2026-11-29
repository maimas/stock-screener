import type {Stock} from "../api/microsoft-money.service";
import {EVIDENCE, Figures} from "./evidence";
import {FIGURES} from "./evidence.generated";
import {signedWholePercent} from "./format";
import type {TestedCases} from "./sizing";

/*
 * Losing money as a risk of its own: pre-registered #10 (tools/signal-backtest/backtest_loss_risk.py), PASS on the
 * eighth list's month-ends of 1994-2019, which no earlier test had looked at. Among stocks that had dropped 15%+ and
 * swung as much as each other, those whose latest filed yearly report showed a net loss had a bad half-year
 * (1 in 10 did worse) several points worse than the profitable ones. So the page counts such a DIP BUY's tested bad
 * case LOSS_RISK_RATIO times its volatility group's (sizing.ts), and a smaller size follows from the sizing rule as
 * it stands. Nothing else changes: not the mark, not the order, not when to sell.
 */

/** As in the test: a yearly report filed more than this many days after its year's end is not used. */
export const LATE_FILING_DAYS = 400;
/** As in the test: a latest yearly report whose year ended more than this many months ago counts as none. */
export const STALE_MONTHS = 18;

/**
 * How many times its group's bad case a loss-making DIP BUY's bad case is counted: the loss-makers' bad case against
 * their whole volatility fifth's, on all eight lists' drops of 1994-2019 together. 1 unless the test passed.
 */
export const LOSS_RISK_RATIO: number = FIGURES.lossRisk.passed ? FIGURES.lossRisk.ratio : 1;

const DAY_MS = 86_400_000;

/**
 * Whether the company is losing money, as the test measured it: net income below 0 in the latest yearly report filed
 * by `now` (latest by the year it covers). true: a net loss; false: a profit; undefined: nothing to go by (no report
 * filed, the latest one filed more than 400 days after its year's end, its year ended more than 18 months ago, or no
 * net income in it).
 */
export function losingMoney(stock: Stock | undefined, now: Date = new Date()): boolean | undefined {
  const today = now.toISOString().slice(0, 10);
  const filed: { end: string, net: number | undefined }[] = [];
  for (const report of Object.values(stock?.equity?.analysis?.annualStatements ?? {})) {
    const end = dayOf(report?.endDate), on = dayOf(report?.sourceDate);
    if (!end || !on || on > today) {
      continue;
    }
    const lag = (Date.parse(on) - Date.parse(end)) / DAY_MS;
    if (lag >= 0 && lag <= LATE_FILING_DAYS) {
      filed.push({end, net: report?.netIncome});
    }
  }
  filed.sort((a, b) => a.end.localeCompare(b.end));
  const latest = filed[filed.length - 1];
  if (!latest || monthsBetween(latest.end, today) > STALE_MONTHS || typeof latest.net !== 'number' || !Number.isFinite(latest.net) || latest.net === 0) {
    return undefined;
  }
  return latest.net < 0;
}

/**
 * The line under "Risk of this stock" for a DIP BUY whose bad case is counted worse because the company is losing
 * money: a name and a figure. Undefined for any other stock.
 *
 * @param counted what `casesFor` gives for the stock
 * @param cases the tested results by group; the app's own figures unless a test fixes them
 */
/** The DIP BUYs of the tests a group's figures are of, in the words of "Swings". */
const TESTED_SET: Record<TestedCases['group'], string> = {
  calm: 'calm DIP BUYs',
  middle: 'DIP BUYs between calm and volatile',
  volatile: 'volatile DIP BUYs',
};

/** What "Bad case" is on the line of a company losing money, at the pointer (a review, 2026-11-28: it read as a forecast). */
export const LOSING_TIP = 'Bad case: in the tests, 1 in 10 DIP BUYs that swing as this one does lost this much or more ' +
  `in the 6 months after the mark. A company losing money counts ${LOSS_RISK_RATIO.toFixed(2)} times its group's, as a ` +
  'test made for it found: among stocks that had dropped, those losing money did worse in their bad half-year. A ' +
  'tested figure for stocks like it, not a forecast for this one.';

export function losingMoneyFact(counted: TestedCases | undefined, cases: Figures['cases'] = EVIDENCE.cases): { label: string, value: string, needs: string, tip: string } | undefined {
  if (!counted?.losingMoney) {
    return undefined;
  }
  return {
    label: 'Losing money',
    // The stocks the second figure is of, named: "its group" read as the lettered groups that move together, and
    // stood unexplained in a hover (a review, 2026-11-28). It includes loss-makers, so not "if it made money".
    value: `Bad case ${signedWholePercent(-counted.lossPercent)} (${TESTED_SET[counted.group]}: ${signedWholePercent(-cases[counted.group].bad)})`,
    needs: 'a net loss in its latest yearly report',
    tip: LOSING_TIP,
  };
}

function dayOf(value: string | undefined): string | undefined {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined;
}

function monthsBetween(from: string, to: string): number {
  return (Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7))) - (Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)));
}
