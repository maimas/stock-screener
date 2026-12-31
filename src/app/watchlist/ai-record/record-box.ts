import {shortDay, VIEW_WORDS, ViewWord, wordSaid} from "../claude-view";
import {ENOUGH_PERIODS, ENOUGH_VIEWS, ViewRecord, WordRecord} from "../claude-view-record";
import {ViewsRead} from "../claude-view.service";
import {signedPercent} from "../format";

/** Words in sight, and what is said of them at the pointer and the keyboard; '' for nothing. */
export type Said = { text: string, tip: string };

/** One of the AI's words: its result, or why there is none yet. */
export type RecordRow = {
  word: string, judged: string, early?: string,
  result?: { rose: string, ahead: string, middle: string, market: string },
};

/** "How the AI's views turned out" in words: one line, or the table once a word has a result. */
export type RecordBox = {
  /** The views or the daily log could not be read, or are being read again after that. */
  unread?: { text: string, trying: boolean },
  state?: Said,
  table?: { rows: RecordRow[], notes: string[], about: string[] },
  leftOut?: Said,
};

const NEEDED = `A word needs ${ENOUGH_VIEWS} judged views, from ${ENOUGH_PERIODS} separate four-week periods, before its result is shown.`;
export const EARLY_TIP = `Each view is judged once, 4 weeks after it was given, beside the S&P 500 over the same days. ${NEEDED}`;
const UNREAD = {
  views: {failed: 'The AI\'s past views could not be read.', retrying: 'Reading the AI\'s past views again…'},
  log: {failed: 'The daily price log could not be read, so no view can be judged.', retrying: 'Reading the daily price log again…'},
};
const LOG_EMPTY = 'The daily price log is empty, so no view can be judged.';
const LOOK_BACK = 'A look back, not a test: only stocks from your lists, about 4 weeks each.';
const AVOID_NOTE = 'For Avoid, few beating the market is what the word expects.';
const LEFT_OUT = 'No price: the daily log lacks one near the day of the view or 4 weeks later. Price jump: a share split, or a real move of that size.';

const repeatsText = (count: number): string =>
  count ? `${count} more ${count === 1 ? 'was' : 'were'} not counted: the same word on the same stock again within 4 weeks.` : '';

/** What a word still lacks. `short` leaves out "views" where the words before it said it. */
function lacks({calls, periods}: WordRecord, short = false): string {
  return calls < ENOUGH_VIEWS ? `${calls} of ${ENOUGH_VIEWS}${short ? '' : ' views'}` :
    `${calls} views from ${periods} of ${ENOUGH_PERIODS} four-week periods`;
}

/** "Too early: Buy some 3 of 10 views, Wait 5 of 10, Avoid 1 of 10". */
function earlyText(byWord: ViewRecord['byWord']): string {
  return 'Too early: ' + VIEW_WORDS.map((word, i) => {
    const before = i > 0 && byWord[VIEW_WORDS[i - 1]].calls < ENOUGH_VIEWS;
    return `${wordSaid(word)} ${lacks(byWord[word], before)}`;
  }).join(', ');
}

function rowOf(word: ViewWord, it: WordRecord): RecordRow {
  const row = {word: wordSaid(word), judged: String(it.calls)};
  return !it.enough ? {...row, early: `too early: ${lacks(it)}`} : {
    ...row, result: {
      rose: `${it.up} of ${it.calls}`, ahead: `${it.ahead} of ${it.calls}`, middle: signedPercent(it.typical), market: signedPercent(it.sp500),
    },
  };
}

function leftOut({byWord, repeats}: ViewRecord): Said | undefined {
  const count = VIEW_WORDS.reduce((sum, word) => sum + byWord[word].noPrice + byWord[word].jump, 0);
  if (!count) {
    return undefined;
  }
  const words = VIEW_WORDS.filter(word => byWord[word].noPrice + byWord[word].jump > 0).map(word => {
    const {noPrice, jump} = byWord[word];
    return `${wordSaid(word)}: ${[noPrice ? `${noPrice} had no price` : '', jump ? `${jump} had a price jump` : ''].filter(it => !!it).join(', ')}.`;
  });
  return {text: `${count} could not be judged`, tip: lines(...words, LEFT_OUT, repeatsText(repeats))};
}

const lines = (...said: string[]): string => said.filter(it => !!it).join('\n');

/** What is behind "How to read this". */
const aboutOf = (repeats: number): string[] => [
  'Judged: views are judged once, 4 weeks after they were given, by the prices of the daily log: the first one from the day of the view or the 3 days after it, ' +
    `and the last one from 25 to 28 days after it. Later prices change nothing. ${NEEDED} ` +
    (repeatsText(repeats) || 'The same word on the same stock again within 4 weeks is not counted.'),
  'Stock rose: how many of those stocks stood higher at the end than at the start.',
  'Beat the market: how many did better than the S&P 500 over the same days. A stock can beat it and still have fallen.',
  'Middle change: half the stocks did better than this, half worse. Market\'s: the same for the S&P 500 over the same days. ' +
    'Each is a middle of its own, so one less the other says nothing; "Beat the market" compares them view by view.',
  'Dividends are left out on both sides.',
  'Views given close together share the same market days, so 12 views are fewer than 12 separate tries.',
  'The views are judged over 4 weeks, while the plan looks months ahead. Nothing on the page acts on these results.',
];

/**
 * What the box says, or nothing while the views or the daily log are not read and when no view is kept.
 * @param known whether the views and the daily log were read, whether any view is kept, and whether the log has any day
 */
export function recordBox(known: { read: ViewsRead, logRead: ViewsRead, kept: boolean, logged: boolean }, record: ViewRecord): RecordBox | undefined {
  const {read, logRead} = known;
  if (read === 'failed' || read === 'retrying') {
    return {unread: {text: UNREAD.views[read], trying: read === 'retrying'}};
  }
  if (read !== 'read' || !known.kept || logRead === 'reading') {
    return undefined;
  }
  if (logRead !== 'read') {
    return {unread: {text: UNREAD.log[logRead], trying: logRead === 'retrying'}};
  }
  if (record.firstCheck) {
    return {state: {text: `Too early: the first view can be judged from ${shortDay(record.firstCheck)}`, tip: EARLY_TIP}};
  }
  if (!known.logged) {
    return {state: {text: LOG_EMPTY, tip: ''}};
  }
  const {byWord, repeats} = record, left = leftOut(record), apart = left ? {leftOut: left} : {};
  if (!VIEW_WORDS.some(word => byWord[word].enough)) {
    return {state: {text: earlyText(byWord), tip: left ? EARLY_TIP : lines(EARLY_TIP, repeatsText(repeats))}, ...apart};
  }
  return {
    table: {
      rows: VIEW_WORDS.map(word => rowOf(word, byWord[word])),
      notes: [LOOK_BACK, ...(byWord['AVOID'].enough ? [AVOID_NOTE] : [])],
      about: aboutOf(repeats),
    },
    ...apart,
  };
}
