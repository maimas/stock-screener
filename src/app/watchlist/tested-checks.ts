import {Stock} from '../api/microsoft-money.service';
import {EVALUATORS, evaluate, Facts, factsOf, InvestorId, Verdict} from '../investors/evaluators';
import {INVESTOR_EVIDENCE} from '../investors/investor-evidence.generated';
import {Signal} from './signal';

/**
 * Two investor-style checks that passed their pre-registered tests, shown on a row marked DIP BUY (issue #1 of the
 * backlog). The owner: "reduce the risk and not lose money". Until now they stood only as context on /investors, out
 * of sight of the reader choosing among the dips.
 *
 * - Quality: Buffett's or Munger's checklist likes the dip. In the test, such dips fell another 30% or more within a
 *   year less often than the other dips, and they also earned less.
 * - Expensive for its growth: Lynch's checklist avoids the stock. In the test, such stocks trailed the others.
 *
 * The rules are the page's own (evaluators.ts, the file the tests were registered with), run on the numbers the tests
 * could rebuild from a stock's history: the checks on the other numbers said "can't check" there, so they are left out
 * here too, and a tag means what was tested. The figures come from the generated file, never typed by hand. A check
 * that no longer passes in the generated figures gives no tag.
 *
 * Nothing is ranked, ticked, hidden or sized by it: the column cannot order the rows, and no size reads it.
 * The tests are named by what they checked, not by their numbers: two sets of tests in
 * tools/signal-backtest/README.md share the numbers #10 to #12.
 */

export type TestedCheckId = 'quality' | 'lynch-avoids';

/** One check a stock passes: the words the cell prints, and the sentence under the pointer. */
export type TestedCheck = { id: TestedCheckId, tag: string, text: string };

/** What a DIP BUY row shows: its checks (often none), and their sentences, a paragraph each. */
export type TestedChecks = { checks: TestedCheck[], tip: string };

type Evidence = {
  qualityDips: { stocks: number, pass: boolean, likedFellHard: number, otherFellHard: number, likedMean: number, otherMean: number },
  lynchAvoids: { stocks: number, pass: boolean, gap: number },
};

/** The heading of the column, in both tables. */
export const TESTED_CHECKS_COLUMN = 'Tested checks';

/** The words in the cell, as the backlog's story wrote them. */
export const TESTED_TAGS: Record<TestedCheckId, string> = {
  'quality': 'Quality: fewer deep falls in tests',
  'lynch-avoids': 'Expensive for its growth: trailed in tests',
};

/** What the column is, at its heading. */
export const TESTED_CHECKS_HELP = 'On DIP BUY rows, two checklists that passed their tests: a dip Buffett\'s or Munger\'s '
  + 'checklist likes fell another 30% less often, but earned less; stocks Lynch\'s checklist avoids trailed. '
  + 'Judged on the numbers the tests had. Nothing is ranked or sized by them. More on /investors.';

/** The numbers the tests did not have: the checks on them said "can't check" there, and do here. */
const NOT_TESTED: (keyof Facts)[] = [
  'currentRatio', 'grossMargin5y', 'dividendYield', 'insiderPercent', 'institutionPercent', 'inventoryTurnover',
  'industryInventoryTurnover',
];

/** A stock's facts as the tests saw them: without the numbers they could not rebuild from its history. */
export function asTested(facts: Facts): Facts {
  const out: Facts = {...facts};
  NOT_TESTED.forEach(key => delete out[key]);
  return out;
}

/** Each of the three checklists the tests used, on the stock as the tests saw it. */
export function testedVerdicts(stock: Stock): TestedVerdicts {
  const known = verdictCache.get(stock);
  if (known) {
    return known;
  }
  const facts = asTested(factsOf(stock));
  const of = (id: InvestorId) => evaluate(EVALUATORS.find(e => e.id === id)!, facts).verdict;
  const verdicts = {buffett: of('buffett'), munger: of('munger'), lynch: of('lynch')};
  verdictCache.set(stock, verdicts);
  return verdicts;
}

type TestedVerdicts = Record<'buffett' | 'munger' | 'lynch', Verdict>;
/** By the stock object: a table asks for a row's cell on every check of the page, and a fresh quote is a new object. */
const verdictCache = new WeakMap<Stock, TestedVerdicts>();

const oneDecimal = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;
const whole = (fraction: number) => `${Math.round(fraction * 100)}%`;

export function qualityText(e: Evidence = INVESTOR_EVIDENCE): string {
  const q = e.qualityDips;
  return `Buffett's or Munger's checklist likes this dip. In tests on ${q.stocks} stocks, ${oneDecimal(q.likedFellHard)} of such `
    + `dips fell another 30% or more within a year, against ${oneDecimal(q.otherFellHard)} of other dips. The cost: they also `
    + `earned less, ${whole(q.likedMean)} a year against ${whole(q.otherMean)}.`;
}

export function lynchText(e: Evidence = INVESTOR_EVIDENCE): string {
  const l = e.lynchAvoids;
  return `Lynch's checklist avoids it: expensive for its growth. In tests on ${l.stocks} stocks, the stocks it avoided did `
    + `${Math.abs(l.gap * 100).toFixed(1)} points a year worse than the others. They were also calmer, which explains part of it.`;
}

/**
 * The tested checks of a row, or nothing for a row not marked DIP BUY (the cell stays empty there).
 * @param signal the stock's mark, as the row has it
 * @param evidence the tests' figures; made-up ones in the tests of the wording
 */
export function testedChecksOf(stock: Stock | undefined, signal: Signal, evidence: Evidence = INVESTOR_EVIDENCE): TestedChecks | undefined {
  if (!stock || signal?.verdict !== 'DIP BUY') {
    return undefined;
  }
  const cached = evidence === INVESTOR_EVIDENCE ? checksCache.get(stock) : undefined;
  if (cached) {
    return cached;
  }
  const v = testedVerdicts(stock);
  const checks: TestedCheck[] = [];
  if (evidence.qualityDips.pass && (v.buffett === 'likes' || v.munger === 'likes')) {
    checks.push({id: 'quality', tag: TESTED_TAGS['quality'], text: qualityText(evidence)});
  }
  if (evidence.lynchAvoids.pass && v.lynch === 'avoids') {
    checks.push({id: 'lynch-avoids', tag: TESTED_TAGS['lynch-avoids'], text: lynchText(evidence)});
  }
  const none = 'Neither tested check applies: Buffett\'s and Munger\'s checklists do not like this dip, and Lynch\'s does not avoid it.';
  const result = {checks, tip: checks.length ? checks.map(it => it.text).join('\n\n') : none};
  if (evidence === INVESTOR_EVIDENCE) {
    checksCache.set(stock, result);
  }
  return result;
}

/** The same object for the same stock, so that a cell's input does not change on every check of the page. */
const checksCache = new WeakMap<Stock, TestedChecks>();
