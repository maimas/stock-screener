import {Stock} from "../../api/microsoft-money.service";
import {CheckResult, EVALUATORS, evaluate, Evaluation, factsOf} from "../../investors/evaluators";
import {MORE_EVALUATORS, MORE_THEMES, MoreTheme, moreEvaluationsOf} from "../../investors/evaluators-more";

/**
 * The check wheel: every check of the seven investor checklists on /investors, on one round chart for one stock.
 *
 * The owner asked for a polar chart of what the page knows of a stock, "at individual stock level so can make a
 * test decisions" (2026-11-29; the ideas are in docs/polar-chart-ideas.html). A wedge is a theme the checklists
 * share (THEMES in evaluators.ts and the two of evaluators-more.ts), cut into its checks: a cell a check, which
 * passed, failed or could not be made for want of data.
 *
 * Radar charts mislead in two known ways, and the wheel is drawn so that neither can happen:
 * - a filled area grows with the square of the values and reads as a score: here nothing is filled but the cells,
 *   each one check. How many pass is said once, as a count in words (`wheelTotal`; the owner, 2026-12-28), never drawn;
 * - moving the axes round changes the shape without changing the data: the order of the wedges is MORE_THEMES's,
 *   and inside a wedge the checks keep the order of the checklists, the same for every stock, so that a cell is the
 *   same check on every wheel.
 *
 * None of these checks was tested as a whole (the two that passed are shown apart, by tested-checks.ts). The wheel
 * changes no mark, no size and no order. No Angular: the geometry is checked here, without a page.
 */

/** One check on the wheel: whose checklist it is, what passing means, and what the stock's numbers said. */
export type WheelCell = { investor: string, check: string, result: CheckResult, value: string };

/** One theme: its name, its checks in their fixed order, and the sentence the wedge says at the pointer. */
export type Wedge = {
  theme: MoreTheme
  /** The theme's name as /investors writes it. */
  label: string
  /** A shorter name, for around the wheel. */
  short: string
  cells: WheelCell[]
  passed: number
  failed: number
  unknown: number
  /** The wedge in words: its name, how its checks came out, then each check a line. For the pointer and a screen reader. */
  says: string
};

export type Wheel = { wedges: Wedge[] };

/** The names around the wheel: the themes' own are a sentence each ("Getting better year on year"). */
export const SHORT_NAMES: Record<MoreTheme, string> = {
  quality: 'Earns well', record: 'Steady record', debt: 'Little debt', price: 'Fair price', growth: 'Growing',
  owners: 'Fair to owners', size: 'Big company', drop: 'Out of favour', momentum: 'Price strong', improving: 'Getting better',
};

/** How a check came out, in words: the wheel's colours and patterns say the same, and must not be all there is. */
export const RESULT_WORDS: Record<CheckResult, string> = {pass: 'passes', fail: 'fails', unknown: 'no data'};

const MARK: Record<CheckResult, string> = {pass: '✓', fail: '✗', unknown: '?'};

/** The heading of the wheel in a stock's details, and what stands beside it. */
export const WHEEL_TITLE = 'The investor checklists, by theme';
export const WHEEL_NOTE = 'not tested, not part of the mark';

/** How to read it, behind the details' one control for sentences. */
export const WHEEL_HOW_TO_READ = 'Each cell is one check from the seven investor checklists on the Investors page, grouped ' +
  'by what it looks at. Green passes, red with stripes fails, an empty cell could not be checked for want of data. ' +
  'The cells keep the same place for every stock, so two wheels can be held side by side. The total is a count, not a ' +
  'grade: the checklists as a whole were not tested, and their agreement did not pick better stocks in the tests.';

const NAMES: Record<string, string> = Object.fromEntries([...EVALUATORS, ...MORE_EVALUATORS].map(e => [e.id, e.name]));

/**
 * The wheel of a stock, or nothing where no check could be made at all (a fund; a stock whose figures did not load).
 * @param now the day the quarters are counted from; a test fixes it
 */
export function wheelOf(stock: Stock | undefined, now?: Date): Wheel | undefined {
  if (!stock) {
    return undefined;
  }
  const cached = now ? undefined : cache.get(stock);
  if (cached !== undefined) {
    return cached ?? undefined;
  }
  const evaluations: Evaluation[] = [
    ...EVALUATORS.map(e => evaluate(e, factsOf(stock))),
    ...moreEvaluationsOf(stock, now ?? new Date()),
  ];
  const wedges = MORE_THEMES.map(({id, label}) => {
    const cells: WheelCell[] = evaluations.flatMap(e => e.outcomes
      .filter(o => o.check.theme === id)
      .map(o => ({investor: NAMES[e.investor] ?? e.investor, check: o.check.label, result: o.outcome.result, value: o.outcome.value})));
    const count = (r: CheckResult) => cells.filter(c => c.result === r).length;
    const wedge = {theme: id, label, short: SHORT_NAMES[id], cells, passed: count('pass'), failed: count('fail'), unknown: count('unknown')};
    return {...wedge, says: wedgeSays(wedge)};
  });
  const wheel = wedges.every(w => w.unknown === w.cells.length) ? undefined : {wedges};
  if (!now) {
    cache.set(stock, wheel ?? null);
  }
  return wheel;
}

/** How many of all the checks pass, and how many could not be made for want of data. */
export type WheelTotal = { passed: number, of: number, unknown: number };

export const CHECKS_COLUMN = 'Investor checks';
export const CHECKS_HELP = 'How many of the 50 checks of the seven investor checklists the stock passes (the Investors page has them). ' +
  'A check that could not be made for want of data does not pass. Not tested as a whole: a count, not a grade.';

/** One total for the investor checks, "34 of 50" (the owner, 2026-12-28). A count: it changes no mark and no order. */
export function wheelTotal(wheel: Wheel): WheelTotal {
  const sum = (of: (wedge: Wedge) => number) => wheel.wedges.reduce((all, wedge) => all + of(wedge), 0);
  return {passed: sum(w => w.passed), of: sum(w => w.cells.length), unknown: sum(w => w.unknown)};
}

export function wheelTotalText(total: WheelTotal): string {
  return `${total.passed} of ${total.of} pass${total.unknown ? `, ${total.unknown} could not be checked` : ''}`;
}

/** By the stock object: a page asks on every check of its view, and a fresh quote is a new object. */
const cache = new WeakMap<Stock, Wheel | null>();

/** "Little debt: 4 of 6 checks pass, 1 fails, 1 no data", then a line a check: "✓ passes · Graham: … (0.4×)". */
export function wedgeSays(wedge: Omit<Wedge, 'says'>): string {
  const n = wedge.cells.length;
  const parts = [`${wedge.passed} of ${n} check${n === 1 ? '' : 's'} pass${wedge.passed === 1 && n === 1 ? 'es' : ''}`];
  if (wedge.failed) parts.push(`${wedge.failed} fail${wedge.failed === 1 ? 's' : ''}`);
  if (wedge.unknown) parts.push(`${wedge.unknown} no data`);
  const lines = wedge.cells.map(c => `${MARK[c.result]} ${RESULT_WORDS[c.result]} · ${c.investor}: ${c.check} (${c.value})`);
  return [`${wedge.label}: ${parts.join(', ')}`, ...lines].join('\n');
}

/** The whole wheel in one line, for a small wheel that takes a single stop of the keyboard. */
export function wheelSummary(symbol: string, wheel: Wheel): string {
  return `${symbol}, investor checklists by theme: ` +
    wheel.wedges.map(w => `${w.short} ${w.passed} of ${w.cells.length}`).join(', ') + '.';
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry. The centre is at (0, 0); angles start at 12 o'clock and go clockwise.
// ---------------------------------------------------------------------------------------------------------------

/** The rings and the gaps, in the units of the drawing. */
export const RING = {inner: 30, outer: 100, wedgeGap: 0.035, cellGap: 1.2} as const;

/** The angles a wedge spans, without the gap on either side. */
export function wedgeAngles(index: number, count: number, gap: number = RING.wedgeGap): [number, number] {
  const step = 2 * Math.PI / count;
  return [index * step + gap, (index + 1) * step - gap];
}

/** A point at `radius` and `angle`, rounded to a tenth (the drawing needs no more and the tests read it). */
export function polar(radius: number, angle: number): [number, number] {
  const r = (v: number) => Math.round(v * 10) / 10 + 0;
  return [r(radius * Math.sin(angle)), r(-radius * Math.cos(angle))];
}

/**
 * The outline of cell `cell` of `cells` in wedge `wedge` of `wedges`: a ring sector, the first cell nearest the
 * centre. Each cell is as thick as the wedge's ring divided by its number of checks, so a wedge of two checks and
 * one of eight reach the same rim and none looks bigger for having more checks.
 */
export function cellPath(wedge: number, wedges: number, cell: number, cells: number, ring: { inner: number, outer: number } = RING): string {
  const [a0, a1] = wedgeAngles(wedge, wedges);
  const step = (ring.outer - ring.inner) / cells;
  const r0 = ring.inner + cell * step + RING.cellGap / 2;
  const r1 = ring.inner + (cell + 1) * step - RING.cellGap / 2;
  const [x0, y0] = polar(r1, a0), [x1, y1] = polar(r1, a1), [x2, y2] = polar(r0, a1), [x3, y3] = polar(r0, a0);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`;
}

/** Where a wedge's name stands outside the rim, and which way its text runs from there. */
export function labelOf(wedge: number, wedges: number, radius: number = RING.outer + 9): { x: number, y: number, anchor: 'start' | 'middle' | 'end' } {
  const [a0, a1] = wedgeAngles(wedge, wedges);
  const angle = (a0 + a1) / 2;
  const [x, y] = polar(radius, angle);
  const side = Math.sin(angle);
  // A little lower than the point: text stands on its baseline, and the name should be centred on the wedge.
  return {x, y: Math.round((y + 4) * 10) / 10, anchor: Math.abs(side) < 0.2 ? 'middle' : side > 0 ? 'start' : 'end'};
}
