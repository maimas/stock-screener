import {Stock} from "../api/microsoft-money.service";
import {FactsContext, factsFor, ViewFacts} from "./claude-view";
import {groupBySymbol, TiedGroups} from "./tied-groups";
import {Fact} from "./recommendations";
import type {HoldingPlan} from "./plan";

/**
 * The Portfolio view's own AI (the owner, 2026-11-26: "for the portfolio part - AI needs to know the portfolio it is
 * analizing against - watchlist and portfolio are completely separate and should not be mixed"). It is told what
 * the portfolio being looked at holds and is asked three things: each stock of "Could add" against this portfolio
 * (Add, Wait or Skip, with a reason), the portfolio as it stands (what it leans on, what it lacks), and the stocks
 * ticked in "Could add" together (which it would add first). The server's recipe is tools/claude/portfolio-ai.js.
 *
 * What goes out about the portfolio is shares of it and figures, never an amount of money and never its name: each
 * holding's share of what the portfolio is worth, its gain since bought in %, the cash as a share, the reader's
 * limit, how many separate bets the holdings moved like. The portfolio is named to the server by its id alone, which
 * only says where the answer is kept.
 *
 * Like the Watchlist's AI it is the AI's own opinion: no test stands behind it, its column says "AI", and it changes
 * no size, no plan line, no mark and no amount. Unlike it, it knows what is held, and its answers are kept apart
 * (store key "portfolio-ai") and shown on the Portfolio view only.
 */

export type AiWord = 'ADD' | 'WAIT' | 'SKIP';
export const AI_WORDS: readonly AiWord[] = ['ADD', 'WAIT', 'SKIP'];
export type AiSource = { title: string, url: string };
/** The portfolio as it stands: what it leans on, what it lacks, in a few words each, and why in one sentence. */
export type Stands = { leans: string, lacks: string, why: string };
/** One stock to add, against this portfolio. */
export type RowAi = { word: AiWord, short: string, why: string };
/**
 * The AI's word on a stock already held (the owner, 2026-11-29: the portfolio section "needs to be AI native"):
 * none of them a word of the tested plan (KEEP, NO OPINION), none an amount.
 */
export type HeldWord = 'FINE' | 'WATCH' | 'RETHINK';
export const HELD_WORDS: readonly HeldWord[] = ['FINE', 'WATCH', 'RETHINK'];
/**
 * What the page's tested plan says of a stock held, as the AI is told it: the plan's own words, never an amount.
 * The AI's word can then speak to the step (the owner, 2026-11-29: "for things that are over the limit but not the
 * right time to sell, we should probably not recomend the sell").
 */
export type PlanSent = 'SELL SOME' | 'YOUR CALL' | 'KEEP' | 'NO OPINION';
export const PLANS_SENT: readonly PlanSent[] = ['SELL SOME', 'YOUR CALL', 'KEEP', 'NO OPINION'];
/**
 * What the AI says of a step that asks for something: of SELL SOME, to sell now or to wait until a day it names; of
 * YOUR CALL, to keep or to sell. Its suggestion beside the plan's step: the step itself stays the plan's.
 */
export function planSent(plan: Pick<HoldingPlan, 'kind'> | undefined): PlanSent | undefined {
  return plan?.kind === 'trim' ? 'SELL SOME' : plan?.kind === 'review' ? 'YOUR CALL' : plan?.kind === 'hold' ? 'KEEP'
    : plan?.kind === 'outside' ? 'NO OPINION' : undefined;
}
export type HeldAct = 'SELL NOW' | 'WAIT' | 'KEEP' | 'SELL';
export const HELD_ACTS: readonly HeldAct[] = ['SELL NOW', 'WAIT', 'KEEP', 'SELL'];
/** One stock held, in this portfolio. `until`: with WAIT, the day the AI would look again (YYYY-MM-DD). */
export type HeldAi = { word: HeldWord, short: string, why: string, act?: HeldAct, until?: string };
/** One run of the first question: the portfolio as it stands and each stock that could be added. */
export type Reading = {
  asked: string
  /** What the portfolio held when it was asked: a reading of other holdings says so. */
  holdings: string[]
  candidates: string[]
  stands: Stands
  rows: Record<string, RowAi>
  /** Its word on each stock held, by symbol: empty in a reading kept before it was asked for (2026-11-29). */
  held?: Record<string, HeldAi>
  /**
   * The plan's steps the AI was asked to speak to (SELL SOME, YOUR CALL), by symbol: what it says of a step is shown
   * only while the plan still says that step, and the page asks again once the steps differ. None in a reading kept
   * before they were sent.
   */
  steps?: Record<string, PlanSent>
  sources: AiSource[]
  model?: string
};
/** One run of the second question: the ticked stocks together, against this portfolio. */
export type MixReading = {
  asked: string
  symbols: string[]
  holdings: string[]
  /** The one of `symbols` the AI would add first. */
  first: string
  short: string
  why: string
  sources: AiSource[]
  model?: string
};
export type AiKind = 'stands' | 'mix';
export type AskingNow = { portfolio: string, kind: AiKind, symbols: string[] };
export type PortfolioAiState = {
  /** By portfolio id, then by the day asked. */
  readings: Record<string, Record<string, Reading>>
  mixes: Record<string, Record<string, MixReading[]>>
  /** What the AI is reading now, if anything. */
  asking?: AskingNow
  /** Why the last question about a portfolio got no answer. */
  failed: Record<string, { kind: AiKind, reason: string }>
};
export const NO_AI_STATE: PortfolioAiState = {readings: {}, mixes: {}, failed: {}};

/** A holding as it is sent: its share of the portfolio and its gain in %, never dollars. */
export type HoldingAsked = {
  symbol: string, name: string, share: number, gain?: number, sector?: string, group?: string, facts: ViewFacts
  /** What the tested plan says of it, the share of the portfolio the plan would keep of a stock to sell down, and the weeks held. */
  plan?: PlanSent, keepShare?: number, weeks?: number
};
/** A stock that could be added, as it is sent: with the holdings its price moved closely with over the past year. */
export type CandidateAsked = { symbol: string, name: string, sector?: string, group?: string, movesWith?: string[], facts: ViewFacts };
export type PortfolioAsked = { portfolio: string, holdings: HoldingAsked[], cashShare: number, limitPercent?: number, bets?: number };
export type StandsRequest = PortfolioAsked & { candidates: CandidateAsked[] };

/** As many as the server takes (tools/claude/portfolio-ai.js). */
export const MOST_HOLDINGS = 30;

export type HeldInput = { symbol: string, value?: number, gainPercent?: number, plan?: string, keepValue?: number, weeks?: number };

const oneDecimal = (value: number): number => Math.round(value * 10) / 10 || 0;
const nameOf = (stock: Stock, symbol: string): string => stock.quote?.displayName || stock.quote?.shortName || symbol;

/**
 * What the AI is told about the portfolio: every holding that has a price and whose stock the page knows, as a share
 * of what the portfolio is worth, with its gain, sector, group letter and figures; the cash as a share; the limit.
 */
export function portfolioAsked(o: {
  portfolio: string, held: HeldInput[], worth?: number, cash?: number, limitPercent?: number, bets?: number,
  stocks: ReadonlyMap<string, Stock>, tied: TiedGroups, now: Date, context: FactsContext,
}): PortfolioAsked {
  const worth = o.worth !== undefined && o.worth > 0 ? o.worth : undefined;
  const letters = groupBySymbol(o.tied);
  const holdings = worth === undefined ? [] : o.held.flatMap((it): HoldingAsked[] => {
    const stock = o.stocks.get(it.symbol);
    if (!stock || it.value === undefined || !(it.value > 0)) {
      return [];
    }
    const sector = stock.equity?.company?.sector || undefined;
    const group = letters.get(it.symbol)?.letter;
    const plan = PLANS_SENT.find(word => word === it.plan);
    const keeps = plan === 'SELL SOME' && it.keepValue !== undefined && it.keepValue >= 0 && it.keepValue <= it.value;
    return [{
      symbol: it.symbol, name: nameOf(stock, it.symbol), share: oneDecimal(it.value / worth * 100),
      ...(it.gainPercent !== undefined && Number.isFinite(it.gainPercent) ? {gain: oneDecimal(it.gainPercent)} : {}),
      ...(sector ? {sector} : {}), ...(group ? {group} : {}),
      ...(plan ? {plan} : {}), ...(keeps ? {keepShare: oneDecimal(it.keepValue! / worth * 100)} : {}),
      ...(it.weeks !== undefined && Number.isInteger(it.weeks) && it.weeks >= 0 ? {weeks: it.weeks} : {}),
      facts: factsFor(stock, o.now, undefined, o.context),
    }];
  }).slice(0, MOST_HOLDINGS);
  return {
    portfolio: o.portfolio, holdings,
    cashShare: worth === undefined || !o.cash ? 0 : oneDecimal(o.cash / worth * 100),
    ...(o.limitPercent !== undefined ? {limitPercent: o.limitPercent} : {}),
    ...(o.bets !== undefined && Number.isFinite(o.bets) ? {bets: oneDecimal(o.bets)} : {}),
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const isObject = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isSymbols = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function sourcesOf(value: unknown): AiSource[] {
  return Array.isArray(value) ? value.filter(it => isObject(it) && isText(it['title']) && isText(it['url']) && /^https?:\/\//.test(it['url']))
    .map(it => ({title: it['title'], url: it['url']})) : [];
}

/**
 * Whether an answer speaks of a typical result. The page shows a bad and a good case only (the owner, 2026-11-29:
 * "worst and best case should be sufficient"), and the AIs, told a typical case until then, wrote about it ("typical
 * +4.3%"): such an answer is not shown, and the reader may ask again. "Typically" is another word and stays.
 */
const TYPICAL = /\btypical\b/i;
const speaksOfTypical = (...parts: unknown[]): boolean => parts.some(part => TYPICAL.test(JSON.stringify(part) ?? ''));

function readingOf(value: unknown): Reading | undefined {
  if (!isObject(value) || !isText(value['asked']) || !isSymbols(value['holdings']) || !isSymbols(value['candidates']) || !isObject(value['stands'])) {
    return undefined;
  }
  const stands = value['stands'];
  if (!isText(stands['leans']) || !isText(stands['lacks']) || !isText(stands['why'])) {
    return undefined;
  }
  if (speaksOfTypical(stands, value['rows'], value['held'])) {
    return undefined;
  }
  const rows: Record<string, RowAi> = {};
  Object.entries(isObject(value['rows']) ? value['rows'] : {}).forEach(([symbol, row]) => {
    if (isObject(row) && AI_WORDS.includes(row['word']) && isText(row['short']) && isText(row['why'])) {
      rows[symbol] = {word: row['word'], short: row['short'], why: row['why']};
    }
  });
  const held: Record<string, HeldAi> = {};
  Object.entries(isObject(value['held']) ? value['held'] : {}).forEach(([symbol, row]) => {
    if (isObject(row) && HELD_WORDS.includes(row['word']) && isText(row['short']) && isText(row['why'])) {
      const act = HELD_ACTS.find(it => it === row['act']);
      const until = act === 'WAIT' && isText(row['until']) && DAY.test(row['until']) ? row['until'] : undefined;
      // A wait without its day is not shown as one: a wait has an end.
      held[symbol] = {
        word: row['word'], short: row['short'], why: row['why'],
        ...(act && (act !== 'WAIT' || until) ? {act} : {}), ...(until ? {until} : {}),
      };
    }
  });
  const steps: Record<string, PlanSent> = {};
  Object.entries(isObject(value['steps']) ? value['steps'] : {}).forEach(([symbol, step]) => {
    const plan = PLANS_SENT.find(it => it === step);
    if (plan) {
      steps[symbol] = plan;
    }
  });
  return {
    asked: value['asked'], holdings: value['holdings'], candidates: value['candidates'],
    stands: {leans: stands['leans'], lacks: stands['lacks'], why: stands['why']}, rows, held,
    ...(isObject(value['steps']) ? {steps} : {}), sources: sourcesOf(value['sources']),
    ...(isText(value['model']) ? {model: value['model']} : {}),
  };
}

function mixOf(value: unknown): MixReading | undefined {
  if (!isObject(value) || !isText(value['asked']) || !isSymbols(value['symbols']) || !isSymbols(value['holdings'])
    || !isText(value['first']) || !value['symbols'].includes(value['first']) || !isText(value['short']) || !isText(value['why'])
    || speaksOfTypical(value['short'], value['why'])) {
    return undefined;
  }
  return {
    asked: value['asked'], symbols: value['symbols'], holdings: value['holdings'], first: value['first'],
    short: value['short'], why: value['why'], sources: sourcesOf(value['sources']),
    ...(isText(value['model']) ? {model: value['model']} : {}),
  };
}

/** What the server keeps and where it stands, read with care: what is not a reading is passed over. */
export function parseAiState(body: unknown): PortfolioAiState {
  const given = isObject(body) ? body : {};
  const readings: PortfolioAiState['readings'] = {};
  Object.entries(isObject(given['readings']) ? given['readings'] : {}).forEach(([portfolio, days]) => {
    if (!isObject(days)) {
      return;
    }
    const kept: Record<string, Reading> = {};
    Object.entries(days).forEach(([day, value]) => {
      const made = DAY.test(day) ? readingOf(value) : undefined;
      if (made) {
        kept[day] = made;
      }
    });
    if (Object.keys(kept).length) {
      readings[portfolio] = kept;
    }
  });
  const mixes: PortfolioAiState['mixes'] = {};
  Object.entries(isObject(given['mixes']) ? given['mixes'] : {}).forEach(([portfolio, days]) => {
    if (!isObject(days)) {
      return;
    }
    const kept: Record<string, MixReading[]> = {};
    Object.entries(days).forEach(([day, list]) => {
      const made = DAY.test(day) && Array.isArray(list) ? list.map(mixOf).filter((it): it is MixReading => !!it) : [];
      if (made.length) {
        kept[day] = made;
      }
    });
    if (Object.keys(kept).length) {
      mixes[portfolio] = kept;
    }
  });
  const asking = given['asking'];
  const failed: PortfolioAiState['failed'] = {};
  Object.entries(isObject(given['failed']) ? given['failed'] : {}).forEach(([portfolio, value]) => {
    if (isObject(value) && (value['kind'] === 'stands' || value['kind'] === 'mix') && isText(value['reason'])) {
      failed[portfolio] = {kind: value['kind'], reason: value['reason']};
    }
  });
  return {
    readings, mixes, failed,
    ...(isObject(asking) && isText(asking['portfolio']) && (asking['kind'] === 'stands' || asking['kind'] === 'mix')
      ? {asking: {portfolio: asking['portfolio'], kind: asking['kind'], symbols: isSymbols(asking['symbols']) ? asking['symbols'] : []}} : {}),
  };
}

/** The newest reading of a portfolio. */
export function newestReading(state: PortfolioAiState, portfolio: string): Reading | undefined {
  const days = state.readings[portfolio];
  const newest = days ? Object.keys(days).sort().pop() : undefined;
  return newest ? days[newest] : undefined;
}

const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every(it => b.includes(it));

/** Whether the reading was asked when the portfolio held other stocks than it holds now. */
export function readingIsOld(reading: Reading, heldNow: string[]): boolean {
  return !sameSet(reading.holdings, heldNow);
}

/**
 * What the plan box says under a reading asked of other holdings, or nothing. A stock it holds that the AI was not
 * told of is named ("asked without AMZN"): it was bought since, or it had no price when the AI was asked (a stock is
 * sent with its share of the worth). A review read "asked when it held other stocks" where only prices had failed.
 */
export function oldReadingNote(reading: Reading, heldNow: string[]): string {
  if (!readingIsOld(reading, heldNow)) {
    return '';
  }
  const missing = heldNow.filter(symbol => !reading.holdings.includes(symbol)).sort();
  const sold = reading.holdings.some(symbol => !heldNow.includes(symbol));
  return sold || reading.holdings.length >= MOST_HOLDINGS ? OLD_READING
    : missing.length <= 3 ? `asked without ${missing.join(', ')}` : `asked without ${missing.length} of its stocks`;
}

/** `short`: the few words the row shows after the word; `said`: the few words as the AI wrote them, for the pointer. */
export type AiCell = { word: string, short: string, said: string, tip: string };

/**
 * The few words without the word in front: the cell shows the word and then them, and the AI at times begins them
 * with it ("Wait  Wait for results" was seen by a review). Only the whole word, in any case, with what follows it
 * (":", ",", a dash); "Waiting on the results" and "Adds a new sector" stay as they are. The Watchlist's column does
 * the same with its own words.
 */
function withoutWord(short: string, word: string): string {
  const said = short.trim();
  const rest = said.slice(word.length);
  return said.slice(0, word.length).toLowerCase() === word.toLowerCase() && !/^[\p{L}\p{N}]/u.test(rest)
    ? rest.replace(/^[\s:;,.\-–—]+/, '')
    : short;
}

/** The AI's word on a stock held, as a row says it: that it is the AI's, in plain case. */
export const HELD_SAID: Record<HeldWord, string> = {FINE: 'AI: fine', WATCH: 'AI: watch', RETHINK: 'AI: rethink'};
const HELD_WRITTEN: Record<HeldWord, string> = {FINE: 'Fine', WATCH: 'Watch', RETHINK: 'Rethink'};
/** The words that ask for attention first: in the tally, and when the column orders the rows. */
const HELD_ORDER: readonly HeldWord[] = ['RETHINK', 'WATCH', 'FINE'];

/** A held stock's cell: the AI's word, its few words and the sentence at the pointer. */
export function heldCellOf(reading: Reading | undefined, symbol: string): AiCell | undefined {
  const row = reading?.held?.[symbol];
  if (!row) {
    return undefined;
  }
  return {word: HELD_SAID[row.word], short: withoutWord(row.short, HELD_WRITTEN[row.word]), said: row.short, tip: row.why};
}

/**
 * What the AI suggests for a stock held, in the row's own few words: what it would do about the plan's step where it
 * answered to one ("wait until Dec 20", "sell now", "keep", "sell"), else its word ("fine", "watch", "rethink").
 * `step`: it speaks to a step of the plan; `differs`: it would not do what the step says today.
 */
export function heldSuggestion(row: HeldAi): { text: string, step: boolean, differs: boolean } {
  switch (row.act) {
    case 'WAIT':
      return {text: `wait until ${shortDayOf(row.until ?? '')}`, step: true, differs: true};
    case 'SELL NOW':
      return {text: 'sell now', step: true, differs: false};
    case 'KEEP':
      return {text: 'keep', step: true, differs: false};
    case 'SELL':
      return {text: 'sell', step: true, differs: false};
    default:
      return {text: HELD_WRITTEN[row.word].toLowerCase(), step: false, differs: false};
  }
}

/** What the AI may say of each step of the plan that asks for something (as the server keeps it). */
const ACTS_OF: Partial<Record<PlanSent, readonly HeldAct[]>> = {'SELL SOME': ['SELL NOW', 'WAIT'], 'YOUR CALL': ['KEEP', 'SELL']};

/**
 * The AI's word on a stock held, with what it said of the plan's step only while that still answers the step: the
 * plan says the same kind of step today (a "keep" given to YOUR CALL says nothing of a SELL SOME that came since),
 * and a wait is still before its day. Otherwise its word alone.
 */
export function heldToday(row: HeldAi, plan: PlanSent | undefined, today: string): HeldAi {
  const answers = !!row.act && !!plan && !!ACTS_OF[plan]?.includes(row.act) && (row.act !== 'WAIT' || (!!row.until && row.until > today));
  return answers ? row : {word: row.word, short: row.short, why: row.why};
}

/** "Dec 20" for 2026-12-20: a day of the calendar, whatever this computer's time zone. */
function shortDayOf(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return month >= 1 && month <= 12 && date ? `${MONTHS[month - 1]} ${date}` : day;
}

/** "1 rethink · 3 watch · 5 fine": the AI's words on the stocks held now, the ones that ask for attention first. */
export function heldTally(reading: Reading | undefined, heldNow: string[]): string {
  const words = heldNow.map(symbol => reading?.held?.[symbol]?.word).filter((word): word is HeldWord => !!word);
  return HELD_ORDER.map(word => [word, words.filter(it => it === word).length] as const)
    .filter(([, count]) => count > 0)
    .map(([word, count]) => `${count} ${HELD_WRITTEN[word].toLowerCase()}`)
    .join(' · ');
}

/** For ordering the rows by the AI's word: the more it asks for attention, the higher; nothing without a word. */
export function heldRank(reading: Reading | undefined, symbol: string): number | undefined {
  const word = reading?.held?.[symbol]?.word;
  return word ? HELD_ORDER.length - HELD_ORDER.indexOf(word) : undefined;
}

/** The portfolio as it stands, as figures with their names; the sentence is at the pointer on each. */
export function standsFacts(reading: Reading): Fact[] {
  return [
    {label: 'Leans on', value: reading.stands.leans, tip: reading.stands.why},
    {label: 'Lacks', value: reading.stands.lacks, tip: reading.stands.why},
  ];
}

/** "Nov 21": the day it was asked, in this computer's time zone. */
export function askedOn(asked: string): string {
  const when = new Date(asked);
  return isNaN(when.getTime()) ? '' : `${MONTHS[when.getMonth()]} ${when.getDate()}`;
}

export const STANDS_TITLE = 'AI on this portfolio';
export const NOT_TESTED = 'not tested';
// "not tested" in sight, at every width: "AI · this portfolio" said it only at the pointer, and a review read the
// column's word as the page's advice. Then "AI · not tested", the Watchlist's own name: a review opened a stock's
// details from a row and found "Wait" there under the same name, beside this column's "skip", and could not tell
// which AI had been told the portfolio. This one is named as in the plan box, everywhere it speaks.
export const AI_COLUMN = `${STANDS_TITLE} · ${NOT_TESTED}`;
/** What the column of the AI's words in "What you own" is, where its heading is pointed at or reached. */
export const HELD_COLUMN_HELP = 'The AI\'s own word on each stock you hold, told what the portfolio holds: fine, watch or rethink, ' +
  'with its reason where you point. Not tested: it changes no step of the plan, no size and no mark.';
export const ASK_STANDS = (portfolio: string): string => `Ask AI about ${portfolio}`;
export const ASK_STANDS_TIP = 'The AI (Claude Code on this computer) is told what this portfolio holds, as shares of it (no amounts, no ' +
  'name). It says what the portfolio leans on and lacks, with a word on each stock you hold. Not tested.';
/**
 * Under an AI button that waits while the AI answers another question (it answers one at a time): what it waits for.
 * Review N found the button in the link's blue for minutes, a click doing nothing. Nothing while the button's own
 * question is being read (its part says so) or while nothing is.
 */
export function aiWaiting(asking: AskingNow | undefined, portfolio: string | undefined, button: AiKind): string {
  if (!asking || (asking.portfolio === portfolio && asking.kind === button)) {
    return '';
  }
  const what = asking.portfolio !== portfolio ? 'answering about another portfolio'
    : asking.kind === 'stands' ? 'reading this portfolio' : 'reading the ticked stocks';
  return `The AI is ${what} now. You can ask this when it is done.`;
}
export const ASKING_STANDS = 'Reading this portfolio, each stock in it and the stocks that could be added: one to three minutes, at most five.';
export const OLD_READING = 'asked when it held other stocks';

export function aiFailureText(reason: string): string {
  switch (reason) {
    case 'busy':
      return 'The AI is busy with another question. Try again in a minute.';
    case 'not-installed':
      return 'The AI is Claude Code on this computer, and it could not be reached.';
    case 'timeout':
      return 'The AI took too long. Try again.';
    default:
      return 'The AI could not answer. Try again.';
  }
}
