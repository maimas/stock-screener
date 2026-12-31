import {MarketSnapshot, Stock} from "../api/microsoft-money.service";
import {biggestDropSinceHigh, isoDay} from "./drop-news";
import {EVIDENCE} from "./evidence";
import {costDistributionFor, trendFor, volatilityFor} from "./market-math";
import {CUT_SHORT_NOTE, cutShort, ReadingAbout} from "./reading";
import {dipBuySince, SnapshotLog, valueBefore} from "./snapshot-log";
import {
  computeSignal, daysUntilEarnings, debtToEquity, forwardPE, growthOutlook, lastEarnings, peFiveYearRange, percentBelow52wHigh,
  revenueGrowthPercent, VIX_HIGH,
} from "./signal";
import {casesFor} from "./sizing";
import {TiedGroups} from "./tied-groups";

/**
 * Claude's view of a stock: one of three words and a short reason, given by the Claude Code on this computer when
 * the reader presses "Ask AI about these" above a list (the job itself is tools/claude/claude-view.js).
 *
 * The owner of the page asked for it: the details of a stock "summarized by AI and added to a column as an AI
 * suggestion to act on the stock", to save reading the details and to hear something the mark does not say. It is
 * Claude's own opinion and no test stands behind it, so the column says "not tested", it changes neither the mark
 * nor the plan nor any amount, and the stocks of a list are not put in an order by it. What speaks for or against
 * it is its own record: how the stocks did after each view, worked out in claude-view-record.ts.
 *
 * What the page sends about a stock is figures only (numbers and fixed words), and nothing about what is owned.
 */

export type ViewWord = 'BUY SOME' | 'WAIT' | 'AVOID';
export const VIEW_WORDS: readonly ViewWord[] = ['BUY SOME', 'WAIT', 'AVOID'];

export type ViewSource = { title: string, url: string };

/** Something ahead that could move the stock beyond its results: a law, a tariff, a ruling. Kept only with its page. */
export type ViewEvent = {
  what: string,
  /** When, in the AI's few words ("January", "early 2027"). */
  when: string,
  /** The day itself (YYYY-MM-DD) where one is set; else ''. */
  day: string,
  source: ViewSource,
};

export type View = {
  view: ViewWord,
  /** The main reason in a few words, for the row. */
  short: string,
  /** The reason as one sentence, for where the pointer rests. */
  why: string,
  /** Pages the search returned and the view rests on; none when it rests on the figures alone. */
  sources: ViewSource[],
  /** The main thing that could go wrong, as one sentence; not in views kept before 2026-12-29. */
  risk?: string,
  /** What is ahead beyond its results; [] when the AI looked and found none, left out when it was not asked to look. */
  ahead?: ViewEvent[],
  asked: string,
  /** The day the view was given (YYYY-MM-DD), as the daily log names its days. */
  day: string,
};

/** The list being asked about: its stocks, those answered so far, and those that got no answer (with the reason). */
export type ViewQueue = {
  symbols: string[], done: string[], failed: Record<string, string>,
  /** The groups of stocks still to be compared, by letter, once the stocks are through. */
  comparing?: string[],
};

/** One place of the AI's order among stocks that move together: the stock, and why it stands there. */
export type OrderPlace = { symbol: string, why: string };

/**
 * Claude's order among stocks that move together: the ones of a group it would buy, best first, up to three, each
 * with its reason, from one question that set the group's stocks side by side (tools/claude/claude-compare.js). The
 * owner, 2026-11-28: "I need the AI analisys to grade 3 best ones from a group in order"; until then it named one.
 * Its own opinion, like a view: not tested, and the page's marks still rank nothing.
 */
export type GroupPick = {
  /** The day of the comparison (YYYY-MM-DD). */
  day: string,
  /** The group's letter that day. */
  letter: string,
  /** The stock the AI would take first: the first of the order; '' when it would buy none of them. */
  first: string,
  /** Why it would take that one first; '' when it would buy none of them. */
  why: string,
  /** Up to three of the stocks compared, best first; none when it would buy none of them now. */
  order: OrderPlace[],
  /**
   * The order is the one the AI gave. Not so for a comparison kept before there was an order, which named one stock and
   * left none out, nor for an order the page cannot read: either is read as its first stock alone and says nothing of
   * the others (a review, 2026-11-28: they were said to be "left out").
   */
  ordered: boolean,
  /** The stocks that were compared. */
  members: string[],
  /** When it was made (a time), to tell whether a stock of it was asked about again since; '' when not known. */
  asked: string,
};

/**
 * A comparison as one of its stocks sees it: its place in the order (1, 2 or 3; 0 for a stock compared and left
 * out), with which others it was compared, and the letter the stock's group has on the page today ('' when it is in
 * none): groups are lettered anew by their size, so the letter of the day of the comparison may be another group's.
 */
export type PickFor = GroupPick & { place: number, letterNow: string };

/** The places of the order as the page says them in a row and in the details, and in a sentence. */
const PLACES = ['1st', '2nd', '3rd'];
const ORDINALS = ['first', 'second', 'third'];

export type ViewsState = {
  /** The newest view of each stock. */
  views: Record<string, View>,
  /** Every view kept, by stock and by day: what the record is worked out from. */
  history: Record<string, Record<string, View>>,
  queue?: ViewQueue,
  /** Stocks that got no answer the last time they were asked about, with the reason. */
  failed: Record<string, string>,
  /** Every comparison kept, the oldest first; not there when there is none. */
  picks?: GroupPick[],
  /** Groups that could not be compared the last time, by letter, with the reason; not there when there is none. */
  failedGroups?: Record<string, string>,
};

/** What the page sends about a stock. Each is left out when the stock does not have it. */
export type ViewFacts = {
  mark?: 'DIP' | 'WATCH' | 'PASS' | 'none',
  growing?: 'yes' | 'no',
  belowHigh?: number,
  swings?: number,
  swingGroup?: 'high' | 'low' | 'middle',
  fellFurther?: number,
  salesGrowth?: number,
  profitGrowth?: number,
  eps?: number,
  debtToEquity?: number,
  pe?: number,
  peLow?: number,
  peHigh?: number,
  targetPercent?: number,
  rating?: number,
  analysts?: number,
  from200?: number,
  rising200?: 'yes' | 'no',
  ownersInProfit?: number,
  ownersPaid?: number,
  resultsInDays?: number,
  reportedDaysAgo?: number,
  beat?: number,
  keepsOfSales?: number,
  industryKeepsOfSales?: number,
  earnsOnMoney?: number,
  industryEarnsOnMoney?: number,
  bigDropDay?: string,
  bigDropPercent?: number,
  dropAbout?: ReadingAbout,
  badCase?: number,
  typicalCase?: number,
  goodCase?: number,
  beyondTests?: 'yes' | 'no',
  forwardPe?: number,
  dividendYield?: number,
  institutions?: number,
  change1W?: number,
  change1M?: number,
  change3M?: number,
  change6M?: number,
  change1Y?: number,
  markedDaysAgo?: number,
  sinceMarked?: number,
  targetChange?: number,
  vix?: number,
  fearHigh?: 'yes' | 'no',
  marketBelowHigh?: number,
};

/**
 * What the page knows beside the stock itself, for the figures that need it: the daily log (since when the stock is
 * marked, how the price moved since, whether analysts moved their target), the day, and the state of the market.
 * Nothing in it is about what is held.
 */
export type FactsContext = { log?: SnapshotLog, today?: string, market?: MarketSnapshot };

/** YYYY-MM-DD in this computer's time zone, as the page names its days. */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type ViewRequest = { symbol: string, name: string, facts: ViewFacts };

/** A group of stocks that move together, as it is sent to be compared: its letter and its stocks, each as a list's stock is. */
export type GroupRequest = { letter: string, members: ViewRequest[] };

/**
 * The least and the most each number may be, and how many decimals it is sent with. The server refuses a request
 * with a figure outside these (tools/claude/claude-view.js, FACT_FIELDS), so a figure that does not fit is left out
 * here. A test of the tools reads this table and fails when the two disagree.
 */
export const FACT_LIMITS = {
  belowHigh: [0, 100, 1],
  swings: [0, 500, 1],
  fellFurther: [0, 10, 1],
  salesGrowth: [-100, 10000, 1],
  profitGrowth: [-1000, 10000, 1],
  eps: [-1000, 1000, 2],
  debtToEquity: [0, 1000, 2],
  pe: [-1000, 10000, 1],
  peLow: [-1000, 10000, 1],
  peHigh: [-1000, 10000, 1],
  targetPercent: [-100, 1000, 1],
  rating: [1, 5, 2],
  analysts: [0, 200, 1],
  from200: [-100, 1000, 1],
  ownersInProfit: [0, 100, 1],
  ownersPaid: [-100, 10000, 1],
  resultsInDays: [0, 400, 1],
  reportedDaysAgo: [0, 400, 1],
  beat: [-1000, 10000, 1],
  keepsOfSales: [-1000, 1000, 1],
  industryKeepsOfSales: [-1000, 1000, 1],
  earnsOnMoney: [-1000, 1000, 1],
  industryEarnsOnMoney: [-1000, 1000, 1],
  bigDropPercent: [-100, 0, 1],
  badCase: [-100, 1000, 1],
  typicalCase: [-100, 1000, 1],
  goodCase: [-100, 1000, 1],
  forwardPe: [-1000, 10000, 1],
  dividendYield: [0, 100, 1],
  institutions: [0, 100, 1],
  change1W: [-100, 100000, 1],
  change1M: [-100, 100000, 1],
  change3M: [-100, 100000, 1],
  change6M: [-100, 100000, 1],
  change1Y: [-100, 100000, 1],
  markedDaysAgo: [0, 4000, 1],
  sinceMarked: [-100, 100000, 1],
  targetChange: [-100, 1000, 1],
  vix: [0, 200, 1],
  marketBelowHigh: [0, 100, 1],
} as const;

type NumberFact = keyof typeof FACT_LIMITS;

/** As few analysts as the details ask for before they quote a target or a rating. */
const MIN_ANALYSTS = 3;
const STALE_AFTER_DAYS = 7;
/** Analysts' target of today is set against the one of at least this many days ago. */
const TARGET_CHANGE_DAYS = 28;

export const VIEW_HEADING = 'AI · not tested';
/** What a place is, in the words the page has for a group ("Group": stocks with the same letter moved closely together). */
export const PICK_HELP = '"1st of A": its first buy of group A\'s stocks it compared (they moved closely together ' +
  'over the past year), not tested: the page\'s marks rank no stock.';
/**
 * Under the pointer on the column's heading: at most 50 words with the line on its past results under it (review 22, 2026-11-28,
 * found some 95, a wall; a review of the page's words the same day counted 69 with that line).
 */
export const VIEW_HELP = 'The AI\'s view; it changes nothing else. ' + PICK_HELP;
/** The table of how the AI's past views turned out (ai-record), and the line of the column's heading that leads to it. */
export const RECORD_TITLE = 'How the AI\'s views turned out';
export const RECORD_POINTER = `Its past results: "${RECORD_TITLE}", above "Your lists".`;
export const COMPARING = (letter: string): string => `Comparing group ${letter}`;
/** "Group A could not be compared: The AI took too long and was stopped. Ask again." */
export function compareFailureText(letter: string, reason: string): string {
  return `Group ${letter} could not be compared: ${viewFailureText(reason)}`;
}
export const ASK_BUTTON = (stocks: number): string => stocks === 1 ? 'Ask AI about this one' : `Ask AI about these ${stocks}`;
export const ASKING = (done: number, stocks: number): string => `Asking AI: ${done} of ${stocks}`;
/** Where the pointer rests on the button, or the keyboard reaches it: who is asked what, what it costs in time. */
/** Under the pointer on "Ask AI": at most 50 words (review 22, 2026-11-28, found some 80). */
export const ASK_TIP = 'The AI (Claude Code on this computer) reads each stock\'s figures and news and says buy some, wait or avoid, with a ' +
  'short reason; then orders up to three of each group. Only the stock\'s own figures are sent.';
/** In a stock's details: the title of the part, and its one button, which asks about that stock alone. */
export const DETAIL_TITLE = 'AI view';
export const ASK_ONE = 'Ask AI about this stock';
export const ASK_ONE_AGAIN = 'Ask again';
/** At most 50 words: a review of the page's words (2026-11-28) counted 54. */
export const ASK_ONE_TIP = 'The AI (Claude Code on this computer) reads this stock\'s figures and recent news, says buy some, wait or avoid ' +
  'with its reason, then compares it with its group (the same letter under "Group"). Usually about half a minute. Only the stock\'s own ' +
  'figures are sent.';
/**
 * The app did not answer: said in plain words, with the way on. The shell command that restarts the app is at the
 * pointer and the keyboard (review 24, 2026-11-28: a command in sight is the trade's, not the reader's).
 */
export const ASK_FAILED = 'The AI is not answering, so nothing was asked. Try again in a minute; if it keeps failing, restart the app.';
export const RESTART_TIP = 'To restart the app: in the project folder, run "docker compose up -d".';
export const ASKING_ONE = 'The AI is reading this stock\'s figures and the news about it. Usually about half a minute, at most three.';
export const NOT_IN_A_LIST = 'Add this stock to one of your lists to ask the AI about it.';
/** "EFGH", "EFGH and IJKL", "ABCD, EFGH and IJKL". */
function listed(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The order in a stock's details: its row's name, a place a line, and what follows it. */
export type OrderRow = {
  /** "Group A". */
  label: string,
  /** "1st", "EFGH" or "this one", and its reason. */
  places: { at: string, name: string, why: string }[],
  /** "Left out: this one and IJKL. Compared Nov 18.": the stocks compared that have no place, and the day. */
  after: string,
};

/**
 * The order in a stock's details, as a named row: "Group A", then "1st: EFGH" with its reason, a place a line, then
 * the stocks compared that it left out and the day. `symbol` is the stock whose details these are: it is "this
 * one". More than three left out are counted.
 */
export function orderRow(pick: PickFor, symbol: string): OrderRow {
  const name = (it: string): string => it === symbol ? 'this one' : it;
  const label = pick.letterNow ? `Group ${pick.letterNow}` : 'Its group';
  if (!pick.order.length) {
    return {label, places: [], after: `None to buy now, of the ${pick.members.length} it compared on ${shortDay(pick.day)}.`};
  }
  const placed = pick.order.map(it => it.symbol);
  const left = pick.members.filter(it => !placed.includes(it));
  const said = left.length <= 3 ? listed(left.map(name)) : left.includes(symbol) ? `this one and ${left.length - 1} others` : `${left.length} others`;
  // A comparison kept before there was an order named one stock ahead of the others: it left none out.
  const others = !left.length ? '' : pick.ordered ? `Left out: ${said}. ` : `Ahead of ${said}. `;
  return {
    label,
    places: pick.order.map((it, at) => ({at: PLACES[at], name: name(it.symbol), why: it.why})),
    after: `${others}Compared ${shortDay(pick.day)}.`,
  };
}

/** "Asked Nov 18 · 2 sources": the line under the AI's word in a stock's details (its title says "not tested"). */
export function askedLine(view: View): string {
  const count = view.sources.length;
  return `Asked ${shortDay(view.day)}` + (count ? ` · ${count} source${count === 1 ? '' : 's'}` : '');
}
/** The AI's word as the page says it, quietly: "Buy some", "Wait", "Avoid". */
export function wordSaid(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}
export const ASK_BUSY = 'The AI is busy with another list. Try again in a minute.';

const FAILURE_TEXT: Record<string, string> = {
  'busy': 'The AI was busy with something else. Ask again.',
  'timeout': 'The AI took too long and was stopped. Ask again.',
  'failed': 'The AI did not answer. Ask again.',
  'no-answer': 'The AI did not give a usable answer. Ask again.',
  'not-saved': 'The answer could not be saved. Ask again.',
  'signed-out': 'Claude Code is not signed in. In the project folder, run "docker compose exec reader claude" and type /login.',
  'not-installed': 'Claude Code is not running. Start the app again with "docker compose up -d".',
  'wrong-start': 'This version of Claude Code did not start the way this page expects, so nothing was asked.',
};

/** Why a stock got no answer, in a sentence. A reason the page does not know reads as "did not answer". */
export function viewFailureText(reason: string): string {
  return FAILURE_TEXT[reason] ?? FAILURE_TEXT['failed'];
}

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * The figures of a stock, as its details show them. `dropAbout` is what kind of news a kept reading of its biggest
 * fall found (the kind only, never the sentence).
 */
export function factsFor(stock: Stock, now: Date = new Date(), dropAbout?: ReadingAbout, context: FactsContext = {}): ViewFacts {
  const facts: ViewFacts = {};
  const put = (field: NumberFact, value: unknown): void => {
    const [low, high, decimals] = FACT_LIMITS[field];
    if (!isNum(value)) {
      return;
    }
    const rounded = Number(value.toFixed(decimals)) || 0;
    if (rounded >= low && rounded <= high) {
      facts[field] = rounded;
    }
  };

  const signal = computeSignal(stock, now);
  facts.mark = signal?.verdict ?? 'none';
  if (signal) {
    facts.growing = signal.growing ? 'yes' : 'no';
  }
  put('belowHigh', percentBelow52wHigh(stock));
  const swings = volatilityFor(stock);
  put('swings', swings);
  if (signal?.verdict === 'DIP' && isNum(swings)) {
    facts.swingGroup = signal.volatilityTier ?? 'middle';
    const fell = EVIDENCE.fresh.fellPercent;
    if (signal.volatilityTier) {
      put('fellFurther', Math.round((signal.volatilityTier === 'high' ? fell.volatile : fell.calm) / 10));
    }
  }
  const growth = growthOutlook(stock, now);
  put('salesGrowth', growth?.revenueGrowth ?? revenueGrowthPercent(stock));
  put('profitGrowth', growth?.epsOutlook);
  put('eps', stock.equity?.analysis?.keyMetrics?.eps);
  put('debtToEquity', debtToEquity(stock));
  // The P/E the details show beside its range of five years: the price for the profit of the past year.
  put('pe', stock.quote?.peRatio);
  const range = peFiveYearRange(stock);
  put('peLow', range?.low);
  put('peHigh', range?.high);

  const estimate = stock.equity?.analysis?.estimate, price = stock.quote?.price;
  if (isNum(estimate?.medianPriceTarget) && estimate!.medianPriceTarget > 0 && isNum(price) && price > 0
    && (estimate?.numberOfPriceTargets ?? 0) >= MIN_ANALYSTS) {
    put('targetPercent', (estimate!.medianPriceTarget / price - 1) * 100);
  }
  if (isNum(estimate?.recommendationRate) && estimate!.recommendationRate > 0 && (estimate?.numberOfAnalysts ?? 0) >= MIN_ANALYSTS) {
    put('rating', estimate!.recommendationRate);
    put('analysts', estimate!.numberOfAnalysts);
  }

  const trend = trendFor(stock);
  if (trend) {
    put('from200', trend.vs200Percent);
    if (isNum(trend.ma200SlopePercent)) {
      facts.rising200 = trend.ma200SlopePercent > 0 ? 'yes' : 'no';
    }
  }
  const cost = costDistributionFor(stock);
  put('ownersInProfit', cost?.profitRatio);
  if (cost && isNum(price) && price > 0) {
    put('ownersPaid', (cost.averageCost / price - 1) * 100);
  }

  // Both dates of results, as the details have them: when the next ones are due, and when the last ones came.
  const last = lastEarnings(stock, now);
  put('resultsInDays', daysUntilEarnings(stock, now));
  put('reportedDaysAgo', last?.daysAgo);
  put('beat', last?.surprisePercent);

  // "The business" of the details: what it keeps of its sales and earns on the money invested, beside its industry.
  const own = stock.equity?.analysis?.companyMetrics, industry = stock.equity?.analysis?.industryMetrics;
  put('keepsOfSales', own?.averageGrossMargin5Year);
  put('earnsOnMoney', own?.returnOnCapital5YearAverage);
  if (facts.keepsOfSales !== undefined) {
    put('industryKeepsOfSales', industry?.averageGrossMargin5Year);
  }
  if (facts.earnsOnMoney !== undefined) {
    put('industryEarnsOnMoney', industry?.returnOnCapital5YearAverage);
  }

  // Every other indicator the page shows. The tested cases of the plan, for a stock with the mark:
  const cases = casesFor(signal);
  if (cases) {
    put('badCase', -cases.lossPercent);
    put('typicalCase', cases.typicalPercent);
    put('goodCase', cases.gainPercent);
  }
  if (signal?.verdict === 'DIP') {
    facts.beyondTests = signal.rareInTests ? 'yes' : 'no';
  }
  // the rest of the table:
  put('forwardPe', forwardPE(stock));
  put('dividendYield', stock.quote?.yieldPercent || undefined);
  put('institutions', stock.equity?.ownershipSummary?.institutionalOwnershipPercent);
  put('change1W', stock.quote?.return1Week);
  put('change1M', stock.quote?.return1Month);
  put('change3M', stock.quote?.return3Month);
  put('change6M', stock.quote?.return6Month);
  put('change1Y', stock.quote?.return1Year);
  // what the daily log knows of it:
  const symbol = stock.quote?.symbol, {log, today, market} = context;
  if (symbol && log && today) {
    const since = signal?.verdict === 'DIP' ? dipBuySince(log, symbol, today) : undefined;
    // Only when the log knew the stock before that day: the log also records what is held, so a stock's first day
    // in it can be the day it was bought, and "marked since" would then be the age of a holding, untrue of the mark.
    if (since && Object.keys(log.days).some(day => day < since.day && !!log.days[day].s[symbol])) {
      put('markedDaysAgo', daysBetween(since.day, today));
      if (isNum(price) && since.price > 0) {
        put('sinceMarked', (price / since.price - 1) * 100);
      }
    }
    const before = valueBefore(log, symbol, 't', today, TARGET_CHANGE_DAYS), target = estimate?.medianPriceTarget;
    if (before && before.value > 0 && isNum(target) && target > 0) {
      put('targetChange', (target / before.value - 1) * 100);
    }
  }
  // and the state of the market:
  if (isNum(market?.vix)) {
    put('vix', market!.vix);
    // Of the figure as it is sent: "25" beside "not high" would contradict itself.
    if (facts.vix !== undefined) {
      facts.fearHigh = facts.vix >= VIX_HIGH ? 'yes' : 'no';
    }
  }
  if (isNum(market?.spy) && isNum(market?.spyHigh52) && market!.spyHigh52! > 0) {
    put('marketBelowHigh', Math.max(0, (1 - market!.spy! / market!.spyHigh52!) * 100));
  }

  const drop = biggestDropSinceHigh(stock);
  if (drop && !Number.isNaN(drop.date.getTime())) {
    facts.bigDropDay = isoDay(drop.date);
    put('bigDropPercent', drop.changePercent);
    if (dropAbout) {
      facts.dropAbout = dropAbout;
    }
  }
  return facts;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseView(value: unknown, day: string): View | undefined {
  const it = value as any;
  if (!it || typeof it !== 'object' || !VIEW_WORDS.includes(it.view) || typeof it.short !== 'string' || !it.short.trim()
    || typeof it.why !== 'string' || !it.why.trim()) {
    return undefined;
  }
  const sources: ViewSource[] = (Array.isArray(it.sources) ? it.sources : [])
    .filter((source: any) => !!source && typeof source.title === 'string' && typeof source.url === 'string' && /^https?:\/\//i.test(source.url))
    .map((source: any) => ({title: source.title, url: source.url}));
  return {
    view: it.view, short: it.short, why: it.why, sources, asked: typeof it.asked === 'string' ? it.asked : '', day,
    ...(typeof it.risk === 'string' && it.risk.trim() ? {risk: it.risk} : {}),
    ...(Array.isArray(it.ahead) ? {ahead: it.ahead.filter(isEvent).map(({what, when, day: on, source}: ViewEvent) =>
      ({what, when, day: DAY.test(on) ? on : '', source: {title: source.title, url: source.url}}))} : {}),
  };
}

function isEvent(it: any): it is ViewEvent {
  return !!it && [it.what, it.when, it.source?.title, it.source?.url].every(text => typeof text === 'string' && !!text)
    && /^https?:\/\//i.test(it.source.url);
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.every(it => typeof it === 'string') ? value as string[] : undefined;
const reasons = (value: unknown): Record<string, string> => Object.fromEntries(
  Object.entries(isRecord(value) ? value : {}).filter(([symbol, reason]) => /^[A-Z0-9]/.test(symbol) && typeof reason === 'string')) as Record<string, string>;

/** A kept order, read with care: one to three of the stocks compared, each once, each with a reason, `first` first. */
function orderFrom(value: unknown, members: string[], first: string): OrderPlace[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > PLACES.length) {
    return undefined;
  }
  const order: OrderPlace[] = [];
  for (const it of value) {
    const symbol = isRecord(it) ? it['symbol'] : undefined, why = isRecord(it) ? it['why'] : undefined;
    if (typeof symbol !== 'string' || !members.includes(symbol) || order.some(place => place.symbol === symbol)
      || typeof why !== 'string' || !why.trim()) {
      return undefined;
    }
    order.push({symbol, why});
  }
  return order[0].symbol === first ? order : undefined;
}

/** What the server answered, read with care: nothing unknown is passed on, and anything else reads as "no views". */
export function parseViews(body: unknown): ViewsState {
  const state: ViewsState = {views: {}, history: {}, failed: {}};
  if (!isRecord(body)) {
    return state;
  }
  Object.entries(isRecord(body['views']) ? body['views'] : {}).forEach(([symbol, days]) => {
    const kept: Record<string, View> = {};
    Object.keys(isRecord(days) ? days : {}).filter(day => DAY.test(day)).sort().forEach(day => {
      const view = parseView((days as Record<string, unknown>)[day], day);
      if (view) {
        kept[day] = view;
      }
    });
    const newest = Object.keys(kept).pop();
    if (newest) {
      state.history[symbol] = kept;
      state.views[symbol] = kept[newest];
    }
  });
  const queue = body['queue'];
  if (isRecord(queue)) {
    const symbols = strings(queue['symbols']), done = strings(queue['done']);
    if (symbols && done) {
      const comparing = strings(queue['comparing']);
      state.queue = {symbols, done, failed: reasons(queue['failed']), ...(comparing ? {comparing} : {})};
    }
  }
  state.failed = reasons(body['failed']);
  const picks: GroupPick[] = [];
  Object.keys(isRecord(body['picks']) ? body['picks'] : {}).filter(day => DAY.test(day)).sort().forEach(day => {
    const ofDay = (body['picks'] as Record<string, unknown>)[day];
    Object.entries(isRecord(ofDay) ? ofDay : {}).forEach(([letter, value]) => {
      const it = value as any, members = strings(it?.members);
      if (!/^[A-Z]{1,2}$/.test(letter) || !members || members.length < 2) {
        return;
      }
      const asked = typeof it.asked === 'string' ? it.asked : '';
      if (Array.isArray(it.order) && !it.order.length && it.first == null) {
        // It would buy none of them now: the server keeps no first stock beside an empty order.
        picks.push({day, letter, first: '', why: '', order: [], ordered: true, members, asked});
      } else if (typeof it.first === 'string' && members.includes(it.first) && typeof it.why === 'string' && it.why.trim()) {
        // An order that is not one the server keeps is read as its first stock alone, as is a pick kept before there
        // was an order: the first stock and its reason are kept beside the order for that.
        const order = orderFrom(it.order, members, it.first);
        picks.push({day, letter, first: it.first, why: it.why, order: order ?? [{symbol: it.first, why: it.why}], ordered: !!order, members, asked});
      }
    });
  });
  // Within a day, the one asked last is the newest, whatever order the letters were kept in (a review, 2026-11-28).
  picks.sort((a, b) => a.day.localeCompare(b.day) || a.asked.localeCompare(b.asked));
  if (picks.length) {
    state.picks = picks;
  }
  const failedGroups = Object.fromEntries(Object.entries(isRecord(body['failedGroups']) ? body['failedGroups'] : {})
    .filter(([letter, reason]) => /^[A-Z]{1,2}$/.test(letter) && typeof reason === 'string')) as Record<string, string>;
  if (Object.keys(failedGroups).length) {
    state.failedGroups = failedGroups;
  }
  return state;
}

/** "Nov 14", for a day of the log. */
export function shortDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export type ViewCell = {
  /** One of the three words; "no answer" when the stock was asked about and nothing is kept; nothing when never asked. */
  word: string,
  short: string,
  /** What shows where the pointer rests, or the keyboard stops. */
  tip: string,
  /** The view is more than a week old: shown quieter, with its day. */
  stale: boolean,
  /** "from Nov 14", for a view that old. */
  from: string,
  /**
   * "1st" and "of A", on a stock the AI put in its order among those of its group that it compared; not there
   * otherwise. The short view of the table shows the place alone.
   */
  place?: { at: string, of: string },
};

/**
 * The newest comparison of the past week that the stock was part of, as that stock sees it. Nothing when it was
 * never compared, or longer ago than the page shows a view without calling it old.
 *
 * `groupNow`: the stocks of its group on the page today. Groups are worked out anew from prices and lists, so the
 * stocks compared under a letter can be in other groups today, or in one group with stocks compared apart (a review,
 * 2026-11-28: each such comparison then said "1st of B"). The newest comparison of two or more of the group's stocks
 * speaks for the group; a stock it does not hold has no place. A stock in no group today keeps its own newest one.
 */
export function pickOf(
  symbol: string, picks: GroupPick[] | undefined, today: string, views: Record<string, View> = {}, letterNow = '',
  groupNow: readonly string[] = [],
): PickFor | undefined {
  // No "not after today": the server names the day, and its day can be ahead of this page's (a page left open
  // overnight, a server in another time zone).
  const recent = (picks ?? []).filter(pick => daysBetween(pick.day, today) <= STALE_AFTER_DAYS);
  const about = groupNow.length
    ? recent.filter(pick => pick.members.filter(member => groupNow.includes(member)).length >= 2)
    : recent.filter(pick => pick.members.includes(symbol));
  const newest = about[about.length - 1];
  if (!newest || !newest.members.includes(symbol)) {
    return undefined;
  }
  // A stock of it was asked about again since: the views it compared are not the ones on the page any more.
  const askedSince = newest.members.some(member => {
    const view = views[member];
    return !!view && (view.day > newest.day || (!!view.asked && !!newest.asked && view.asked > newest.asked));
  });
  return askedSince ? undefined : {...newest, place: newest.order.findIndex(it => it.symbol === symbol) + 1, letterNow};
}

/** The comparison a stock's row, its details and the sort by the AI's column go by: with its group on the page today. */
export function pickIn(symbol: string, state: ViewsState, today: string, tied: TiedGroups): PickFor | undefined {
  const group = tied.groups.find(it => it.symbols.includes(symbol));
  return pickOf(symbol, state.picks, today, state.views, group?.letter ?? '', group?.symbols ?? []);
}

/**
 * The comparison under the pointer: "Of the 4 stocks of group A that the AI compared (…), it would buy EFGH first,
 * this one second and IJKL third. Why this one second: … Compared Nov 26." A comparison kept before there was an order
 * keeps the words it had then: "it would take this one first: …"; an empty order says "it would buy none of them now".
 */
export function pickSentence(pick: PickFor): string {
  const which = pick.letterNow ? `of group ${pick.letterNow}` : 'that moved together';
  const lead = `Of the ${pick.members.length} stocks ${which} that the AI compared (${pick.members.join(', ')}), it would`;
  const name = (at: number): string => at === pick.place - 1 ? 'this one' : pick.order[at].symbol;
  const day = `Compared ${shortDay(pick.day)}.`;
  if (!pick.ordered) {
    return `${lead} take ${name(0)} first: ${pick.why} ${day}`;
  }
  if (!pick.order.length) {
    return `${lead} buy none of them now. ${day}`;
  }
  const mine = pick.place ? `Why this one ${ORDINALS[pick.place - 1]}: ${pick.order[pick.place - 1].why}` : 'This one is left out.';
  return `${lead} buy ${listed(pick.order.map((_, at) => `${name(at)} ${ORDINALS[at]}`))}. ${mine} ${day}`;
}

/**
 * The few words of why without the view's own word in front: the cell shows the word and then them, and the AI at
 * times began them with it ("Wait  Wait for December results first" was seen). Only the whole word, in any case,
 * with what follows it (":", ",", a dash); "Waiting on the results" and "Buy the dip" stay as they are.
 */
function withoutWord(short: string, word: string): string {
  const said = short.trim();
  const lead = said.slice(0, word.length);
  const rest = said.slice(word.length);
  return lead.toLowerCase() === word.toLowerCase() && !/^[\p{L}\p{N}]/u.test(rest) ? rest.replace(/^[\s:;,.\-–—]+/, '') : short;
}

/** Words no phrase of a few words ends on: few words that end on one were cut short by the server's cap. */
const NO_PHRASE_ENDS_ON = new Set(['a', 'an', 'the', 'to', 'of', 'for', 'and', 'or', 'but', 'with', 'at', 'by', 'from', 'as',
  'than', 'into', 'its', 'their', 'our', 'your', 'is', 'are', 'was', 'were', 'be', 'until', 'while', 'if']);

/**
 * The few words of why, with "…" when they were cut short. The server keeps the AI's first 6 words, and the AI at
 * times wrote more: "Wait for the wild swings to" stood in a row as if it were whole, and read as the opposite of
 * what was meant (a review, 2026-11-27). The sentence under the pointer is whole; a cut one there ends with "…" too.
 */
function markedIfCut(short: string): string {
  const last = short.trim().split(/\s+/).pop()?.toLowerCase() ?? '';
  return NO_PHRASE_ENDS_ON.has(last) ? `${short.trim()}…` : short;
}

/** A view's few words of why as its row shows them: without its own word in front, with "…" when they were cut short. */
export function shortSaid(view: View): string {
  return markedIfCut(withoutWord(view.short, view.view));
}

/**
 * Under the pointer of a stock the AI was not asked about yet (a review, 2026-11-28: the dash said nothing, even in a
 * list asked on a day). "Ask AI" asks about up to 10 stocks a time (tools/claude/claude-view.js, MAX_STOCKS).
 */
export const NOT_ASKED_TIP = 'Not asked yet: "Ask AI" asks about up to 10 stocks of a table at a time.';

/**
 * What a row shows of Claude's view. `held`: the stock is in one of the reader's portfolios, which Claude was not
 * told. `failed`: why the stock got no answer the last time it was asked about; an earlier view then stays.
 */
export function cellOf(view: View | undefined, today: string, _held: boolean, failed?: string, pick?: PickFor): ViewCell {
  if (!view) {
    return failed
      ? {word: 'no answer', short: '', tip: viewFailureText(failed), stale: false, from: ''}
      : {word: '', short: '', tip: '', stale: false, from: ''};
  }
  const stale = daysBetween(view.day, today) > STALE_AFTER_DAYS;
  const tip = [
    view.why, ...(cutShort(view.why) ? [CUT_SHORT_NOTE] : []), `Asked ${shortDay(view.day)}.`,
    ...(failed ? [`Asked again since, without an answer: ${viewFailureText(failed)}`] : []),
    ...(pick ? [pickSentence(pick)] : []),
  ].join(' ');
  return {
    word: view.view, short: shortSaid(view), tip, stale, from: stale ? `from ${shortDay(view.day)}` : '',
    // A place only where the stock is in a group today: "1st of its group" named a group the page no longer shows
    // (review 23, 2026-11-28). The pointer still says what was compared, and the order.
    ...(pick?.place && pick.letterNow ? {place: {at: PLACES[pick.place - 1], of: `of ${pick.letterNow}`}} : {}),
  };
}
