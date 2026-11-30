/**
 * The Portfolio view asks its AI by itself (the owner, 2026-11-29: "AI needs to trigger automatically so that I don't
 * have to click the button"). When: the view is in sight, today's prices are in, and what the AI last answered is no
 * longer about what the page shows: no reading of what is held today, another stock held, a step of the plan it did
 * not speak to, or a buy it was not asked about.
 *
 * A question costs minutes and money (through Claude Code on this computer), so the page never asks the same thing
 * twice by itself and never more than a few times a day: a failed question waits for the button, and so does anything
 * past the day's count. No Angular.
 */
import {InjectionToken} from '@angular/core';
import type {OneAsk} from './one-ask';
import {PlanSent, Reading, readingIsOld} from './portfolio-ai';

/**
 * Whether the page asks by itself. Off unless the app turns it on: a test of the page does not start a question by
 * waiting a few seconds.
 */
export const AUTO_ASK = new InjectionToken<boolean>('ask the AI by itself', {providedIn: 'root', factory: () => false});

/** The page waits this long after the last change before it asks: a setting being typed is not asked about halfway. */
export const SETTLE_MS = 4000;
/** While the AI is busy with another question, the page looks again after this long, and gives up after this many looks. */
export const BUSY_RETRY_MS = 45_000;
export const MOST_BUSY_RETRIES = 10;
/** As many questions of a kind as the page asks by itself about one portfolio in a day; more is the button's. */
export const MOST_A_DAY = 3;

export type AutoKind = 'stands' | 'move';
/** How many questions the page asked by itself today, by "kind:portfolio". */
export type AutoCounts = { day: string, counts: Record<string, number> };
export type CountStorage = { getItem(key: string): string | null, setItem(key: string, value: string): void };
export const AUTO_COUNTS_KEY = 'ai.auto-asked';

/** The steps of the plan that ask for something (SELL SOME, YOUR CALL), by symbol: the AI is asked what it would do about each. */
export type StepsAsked = Record<string, PlanSent>;
const ASKING_STEPS: readonly PlanSent[] = ['SELL SOME', 'YOUR CALL'];

export function stepsAskedOf(held: string[], planOf: (symbol: string) => PlanSent | undefined): StepsAsked {
  return Object.fromEntries(held.flatMap(symbol => {
    const plan = planOf(symbol);
    return plan && ASKING_STEPS.includes(plan) ? [[symbol, plan] as const] : [];
  }));
}

const written = (steps: StepsAsked): string => Object.keys(steps).sort().map(symbol => `${symbol}=${steps[symbol]}`).join(',');

/**
 * Which reading of the holdings the page wants; nothing while the one kept is of today, of the stocks the AI would be
 * told of now, and was asked with the plan's steps as they stand. What the AI answered does not matter here: a step
 * it said nothing of was still asked, and asking again would likely say nothing again.
 */
export function standsKeyOf(o: {
  portfolio: string, today: string,
  /** The stocks the AI would be told of now: the ones held that have a price. */
  held: string[],
  /** The plan's steps on them that ask for something, as they stand now. */
  steps: StepsAsked,
  reading?: Reading,
  /** The day of the reading, in this computer's time zone. */
  readingDay?: string,
}): string | undefined {
  if (!o.held.length) {
    return undefined;
  }
  const now = written(o.steps);
  const current = !!o.reading && o.readingDay === o.today && !readingIsOld(o.reading, o.held) && written(o.reading.steps ?? {}) === now;
  return current ? undefined : `stands:${o.portfolio}:${o.today}:${[...o.held].sort().join(',')}:${now}`;
}

/** Which buy the page wants the AI's move for; nothing while there is none to ask about. */
export function moveKeyOf(portfolio: string, fingerprint: string | undefined): string | undefined {
  return fingerprint ? `move:${portfolio}:${fingerprint}` : undefined;
}

export type AutoAskInput = {
  /** The app's switch. */
  on: boolean
  /** The Portfolio view is the one shown, in a window that is in sight. */
  inSight: boolean
  /** Today's prices are in and the plan is worked out. */
  ready: boolean
  /** What the view's one button would ask now. */
  ask: OneAsk
  portfolio: string
  standsKey?: string
  moveKey?: string
  /** What the page already asked by itself since it was opened. */
  tried: ReadonlySet<string>
  counts: AutoCounts
  today: string
};

/** What the page asks by itself now: the reading of what is held, this week's buy, both (one after the other) or neither. */
export function autoAskOf(i: AutoAskInput): { stands: boolean, move: boolean } {
  if (!i.on || !i.inSight || !i.ready || i.ask.busy || !i.portfolio) {
    return {stands: false, move: false};
  }
  const room = (kind: AutoKind) => askedToday(i.counts, i.today, kind, i.portfolio) < MOST_A_DAY;
  return {
    stands: i.ask.stands && !!i.standsKey && !i.tried.has(i.standsKey) && room('stands'),
    move: i.ask.move && !!i.moveKey && !i.tried.has(i.moveKey) && room('move'),
  };
}

export function askedToday(counts: AutoCounts, today: string, kind: AutoKind, portfolio: string): number {
  return counts.day === today ? counts.counts[`${kind}:${portfolio}`] ?? 0 : 0;
}

/** The counts with one more question of a kind about a portfolio; a new day starts from nothing. */
export function counted(counts: AutoCounts, today: string, kind: AutoKind, portfolio: string, by = 1): AutoCounts {
  const base = counts.day === today ? counts.counts : {};
  const key = `${kind}:${portfolio}`;
  return {day: today, counts: {...base, [key]: Math.max(0, (base[key] ?? 0) + by)}};
}

export function loadCounts(storage: CountStorage | undefined): AutoCounts {
  try {
    const kept = JSON.parse(storage?.getItem(AUTO_COUNTS_KEY) ?? 'null');
    if (kept && typeof kept.day === 'string' && kept.counts && typeof kept.counts === 'object') {
      const counts = Object.fromEntries(Object.entries(kept.counts).filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n >= 0));
      return {day: kept.day, counts: counts as Record<string, number>};
    }
  } catch {
    // not kept, or not readable: nothing was asked
  }
  return {day: '', counts: {}};
}

export function saveCounts(storage: CountStorage | undefined, counts: AutoCounts): void {
  try {
    storage?.setItem(AUTO_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // a browser that keeps nothing: the count lasts as long as the page
  }
}
