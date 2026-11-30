/**
 * The "Rule scoreboard" of the Buy plan box: how each way of buying did in the shadow books (tools/shadow/), as the
 * recorder last scored them for the made-up $10,000 reference. The recorder keeps the rows with its status under
 * `shadow-status`; the page only shows them. Each week's purchase is judged 26 weeks later, and a rule's figures
 * count once 8 weeks are judged: until then they read "too early". Pre-registered as #13.
 */
export const SHADOW_STATUS_KEY = 'shadow-status';

export type ScoreboardRow = {
  rule: string
  name: string
  /** Weeks recorded. */
  weeks: string
  /** Weeks judged at 26 weeks. */
  scored: string
  average: string
  typical: string
  oneInTen: string
  /** Share of judged weeks that lost money. */
  lost: string
  /** Average gap to the market fund's week, in points. */
  market: string
  tooEarly: boolean
};

export type ScoreboardView = { rows: ScoreboardRow[], note: string, since?: string };

const NAMES: Record<string, string> = {
  'buy-plan': 'Buy plan', 'watch-ai': 'From the Watchlist AI\'s picks', 'ai': 'The AI\'s amounts', 'ai-move': 'The AI\'s move', 'app-split': 'App\'s split', 'equal': 'Equal dollars',
  'by-swings': 'By own swings', 'one-bet': 'One bet per group', 'market': 'The market fund',
};

const TOO_EARLY = 'too early';
export const SCOREBOARD_EARLY_NOTE = 'Too early: a week is judged 26 weeks after it was bought, and a rule\'s figures count from 8 judged weeks.';
export const SCOREBOARD_NOTE = 'Each week the recorder buys, on paper, what each rule would buy with a made-up $10,000; ' +
  'a week is judged 26 weeks later on all its money, cash kept included.';

type Raw = {
  rule?: unknown, batches?: unknown, scored?: unknown, tooEarly?: unknown, averagePercent?: unknown, typicalPercent?: unknown,
  oneInTenPercent?: unknown, lostShare?: unknown, gapToMarketPercent?: unknown
};

export function scoreboardOf(status: unknown): ScoreboardView | undefined {
  const s = status as { ok?: unknown, day?: unknown, scoreboard?: unknown } | undefined;
  if (!s || s.ok !== true || !Array.isArray(s.scoreboard)) {
    return undefined;
  }
  const rows = (s.scoreboard as Raw[]).filter(r => typeof r?.rule === 'string' && NAMES[r.rule as string]).map(r => {
    const tooEarly = r.tooEarly !== false;
    const fig = (x: unknown, f: (n: number) => string) => tooEarly ? TOO_EARLY : typeof x === 'number' && Number.isFinite(x) ? f(x) : '—';
    return {
      rule: r.rule as string,
      name: NAMES[r.rule as string],
      weeks: String(count(r.batches)),
      scored: String(count(r.scored)),
      average: fig(r.averagePercent, percent),
      typical: fig(r.typicalPercent, percent),
      oneInTen: fig(r.oneInTenPercent, percent),
      lost: fig(r.lostShare, x => `${Math.round(x * 100)}%`),
      market: fig(r.gapToMarketPercent, x => `${sign(x)}${Math.abs(x).toFixed(1)} pts`),
      tooEarly,
    };
  });
  const anyEarly = rows.some(r => r.tooEarly);
  return {rows, note: anyEarly ? SCOREBOARD_EARLY_NOTE : SCOREBOARD_NOTE, ...(typeof s.day === 'string' ? {since: s.day} : {})};
}

function count(x: unknown): number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : 0;
}

function sign(x: number): string {
  return Math.round(x * 10) === 0 ? '' : x < 0 ? '−' : '+';
}

function percent(x: number): string {
  return `${sign(x)}${Math.abs(x).toFixed(1)}%`;
}
