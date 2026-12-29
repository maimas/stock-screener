import {Stock} from "../api/microsoft-money.service";

/**
 * "Why did it drop?" context for a dipped stock: its biggest one-day fall since the 52-week high, plus a few
 * headlines from that week (Google News search). Display only, never part of the verdict: news tone showed no
 * reliable 6-month edge in research and has no clean free history to test. It helps you judge whether the fall
 * was a one-off scare or a real change in the business.
 */

/** A one-day fall smaller than this is treated as part of a gradual slide rather than a news event. */
export const BIG_DROP_PERCENT = 4;

/** Added to the search so articles explaining the fall rank first. */
export const DROP_WORDS = '(falls OR drops OR plunges OR sinks OR slides OR tumbles OR slumps OR down)';

export type Headline = { title: string, source?: string, date?: Date, link?: string };

/** Phrases of "should you buy it?" pieces, which crowd a search about a falling stock but explain nothing. */
const PROMOTIONAL = [
  /\bis (it|this|now) (a|the) buy\b/i, /\bbuy (right )?now\b/i, /\bshould you (buy|sell)\b/i, /\btime to buy\b/i,
  /\bstocks? to (buy|own|watch)\b/i, /\bbuy the dip\b/i, /\bbetter buy\b/i, /\b(no-brainer|screaming) buy\b/i,
  /\bhistory (suggests|says)\b/i, /\bworth (this|that) much\b/i, /\$[\d,]+ investment\b/i, /\bmillionaire\b/i,
  /^prediction\b/i, /\bcould (soar|skyrocket|double|triple)\b/i, /\bwhere will .* be in \d+ years?\b/i,
];

/** True for stock-tip articles rather than news about why the price moved. */
export function isPromotional(title: string): boolean {
  return PROMOTIONAL.some(pattern => pattern.test(title));
}

export type BiggestDrop = { date: Date, changePercent: number };

export type DropNews = {
  /** Undefined when the decline had no single big day (a gradual slide). */
  drop?: BiggestDrop,
  headlines: Headline[],
};

/** The largest close-to-close one-day fall since the 52-week high (within the loaded 1-year daily chart). */
export function biggestDropSinceHigh(stock: Stock): BiggestDrop | undefined {
  const s = stock.chart;
  if (!s?.prices?.length || !s.timeStamps?.length) {
    return undefined;
  }
  const n = Math.min(s.prices.length, s.timeStamps.length);
  let highIdx = 0;
  for (let i = 0; i < n; i++) {
    const h = s.pricesHigh?.[i] ?? s.prices[i];
    if (isNum(h) && h > ((s.pricesHigh?.[highIdx] ?? s.prices[highIdx]) || 0)) {
      highIdx = i;
    }
  }
  let best: BiggestDrop | undefined;
  for (let i = Math.max(1, highIdx + 1); i < n; i++) {
    const prev = s.prices[i - 1], cur = s.prices[i];
    if (!isNum(prev) || !isNum(cur) || prev <= 0) {
      continue;
    }
    const change = (cur / prev - 1) * 100;
    if (!best || change < best.changePercent) {
      best = {date: new Date(s.timeStamps[i]), changePercent: change};
    }
  }
  return best && best.changePercent <= -BIG_DROP_PERCENT ? best : undefined;
}

/** A company's name without legal suffixes, e.g. "Microsoft Corp" -> "Microsoft". */
function companyName(stock: Stock): string {
  const raw = stock.quote?.displayName || stock.quote?.shortName;   // shortName is abbreviated ("CrowdStrike Hldg")
  return (raw ?? '')
    .replace(/\b(inc|corp|corporation|co|company|ltd|plc|holdings?|group|n\.?v|s\.?a|lp|class [a-c]|ordinary shares?|adr)\b\.?/gi, '')
    .replace(/[,.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Search text for a company: its name, or its symbol where the name is not known. */
export function newsQuery(stock: Stock): string | undefined {
  const name = companyName(stock), symbol = stock.quote?.symbol;
  return name ? `"${name}" stock` : symbol ? `${symbol} stock` : undefined;
}

/** First words of company names that many companies share, or that say nothing alone ("Applied", "Analog"). */
const GENERAL_WORDS = new Set(('advanced allied american analog applied atlantic bank best british canadian capital central china ' +
  'consolidated data digital dollar eastern electronic energy european federal first general global golden great home ' +
  'industrial integrated international liberty micro national natural northern open pacific power premier public pure ' +
  'royal simply smart solar southern standard super taiwan texas trade union united universal western world').split(' '));
/** Companies the news calls by another name than their own. */
const OTHER_NAMES: Record<string, string[]> = {
  GOOG: ['Google'], GOOGL: ['Google'], META: ['Facebook'], TSM: ['TSMC'], BABA: ['Alibaba'], BRKB: ['Buffett'], 'BRK.B': ['Buffett'],
};
/** A symbol shorter than this is a word or an abbreviation of something else too often to count on its own. */
const PLAIN_SYMBOL = 3;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether a headline names the company: by its name, by the first word of that name where it is the company's own
 * ("Freeport"), by the name the news uses ("Google"), or by its symbol. The search returns articles that only mention
 * the company somewhere: under "Why it dropped" for MP Materials stood headlines about USA Rare Earth and Marvell
 * (the owner, 2026-12-28). A headline turned down in error costs a line; one about another company misleads.
 */
export function namesCompany(title: string, stock: Stock): boolean {
  const name = companyName(stock), symbol = stock.quote?.symbol ?? '';
  const first = name.split(/[\s-]/)[0];
  const names = [name, ...(first.length > 3 && !GENERAL_WORDS.has(first.toLowerCase()) ? [first] : []), ...(OTHER_NAMES[symbol] ?? [])];
  // In any capitals ("NVIDIA", "Nvidia"), but written as a name: "miss the target" is not Target.
  const named = names.filter(it => it.length > 1).some(it =>
    Array.from(title.matchAll(new RegExp(`(?<![\\w-])${escaped(it)}(?!\\w)`, 'gi'))).some(found => /[A-Z0-9]/.test(found[0][0])));
  if (named || !symbol) {
    return named;
  }
  const mark = escaped(symbol);
  return new RegExp(`\\(\\s*(?:[A-Za-z]+\\s*:\\s*)?${mark}\\s*\\)|\\$${mark}(?!\\w)|(?<![\\w-])${mark} (?:[Ss]tock|[Ss]hares)\\b`).test(title)
    || symbol.length >= PLAIN_SYMBOL && new RegExp(`(?<![\\w-])${mark}(?!\\w)`).test(title);
}

/**
 * Parses a Google News RSS document into headlines ("Title - Source" titles are split), leaving out stock-tip
 * pieces so the few shown are the ones that explain the fall.
 *
 * @param about whether a title is about the company: judged before the limit, so that others do not use up its places
 */
export function parseHeadlines(xml: string, limit = 3, about: (title: string) => boolean = () => true): Headline[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return Array.from(doc.querySelectorAll('item')).map(item => {
    const full = item.querySelector('title')?.textContent?.trim() ?? '';
    const source = item.querySelector('source')?.textContent?.trim() || undefined;
    const title = source && full.endsWith(` - ${source}`) ? full.slice(0, -(source.length + 3)) : full;
    const pub = item.querySelector('pubDate')?.textContent;
    const date = pub ? new Date(pub) : undefined;
    const link = item.querySelector('link')?.textContent?.trim() || undefined;
    return {title, source, date: date && !isNaN(date.getTime()) ? date : undefined, link};
  }).filter(it => !!it.title && !isPromotional(it.title) && about(it.title)).slice(0, limit);
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function isNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
