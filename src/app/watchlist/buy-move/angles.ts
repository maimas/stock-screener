/**
 * Every angle on one pick of the move, in one place (the owner, 2026-11-29: "a comprehensive analysis so that the buy
 * plan is considered from all the angles"). Each figure says what it rests on (Tested, Estimate, Context, AI) and why,
 * in the names the Watchlist and a stock's details use for the same fact. No Angular.
 */
import type {Stock} from '../../api/microsoft-money.service';
import type {Tag} from '../buy-plan/mix-model';
import type {WatchWord} from '../buy-plan/buy-plan';
import {dayName, signedMoney} from '../buy-plan/buy-plan';
import {factName, FactKey, StockCase} from '../case-against';
import {resultsSoonLine} from '../results-soon';
import {forwardPE} from '../signal';

/** Results this many days away or fewer speak against a pick: the price may swing on the report. */
export const EVENT_DAYS = 21;

export type Angle = { label: string, value: string, tag: Tag, why: string, against?: boolean };
export type AngleGroup = { tag: Tag, title: string, angles: Angle[] };

export type AngleSources = {
  symbol: string
  stock?: Stock
  stockCase?: StockCase
  /** Dollars bought of it in the move: its tested cases are said in dollars of this. */
  amount: number
  /** Marked DIP BUY now. */
  marked: boolean
  /** What its fit with what is owned rests on, as the score says it ("moved little with what you own (0.21)"). */
  fit?: string[]
  /** Its share of the move's bad case (0 to 1). */
  riskShare?: number
  group?: { letter: string, tip: string }
  watch?: WatchWord
  /** The AI's reason for it in the AI's move. */
  ai?: string
  /** What the funds held hold of it: "$1,200 through FND". */
  through?: string
  resultsInDays?: number
  /** The investor checks that passed their tests (tested-checks.ts): each is an angle of its own. */
  checks?: { tag: string, text: string }[]
  now: Date
};

export function anglesOf(s: AngleSources): AngleGroup[] {
  const facts = s.stockCase?.facts ?? {};
  const fact = (key: FactKey, label: string, tag: Tag, extra?: { value?: string, why?: string, whyOnly?: string, against?: boolean }): Angle[] => {
    const cell = facts[key];
    const value = extra?.value ?? cell?.value;
    if (!value) {
      return [];
    }
    const why = extra?.whyOnly ?? [factName(key).help, cell?.tip, extra?.why].filter(it => !!it && it.trim()).join(' ');
    const against = extra?.against ?? cell?.against;
    return [{label, value, tag, why, ...(against ? {against: true} : {})}];
  };
  const inDollars = (key: 'bad' | 'good', percent: string | undefined) => {
    const n = Number((percent ?? '').replace('−', '-').replace(/[^\d.+-].*$/, '').replace('%', ''));
    // A stock the buy leaves out has no amount: its case is said in percent alone, not as "+$0".
    const first = (percent ?? '').split(' · ')[0];
    return percent && Number.isFinite(n) ? (s.amount > 0 ? `${first} · ${signedMoney(s.amount * n / 100)}` : first) : undefined;
  };

  const tested: Angle[] = [
    ...(s.marked ? [{
      label: 'Mark', value: 'DIP BUY', tag: 'Tested' as Tag,
      why: 'The tested mark: well below its high of the past year while the business keeps growing. What the tests found ' +
        'for it is in "How the plan was tested" at the foot of the page.',
    }] : []),
    ...fact('bad', 'Bad case', 'Tested', {value: inDollars('bad', facts.bad?.value)}),
    // No typical case: the owner, 2026-11-29, "worst and best case should be sufficient".
    ...fact('good', 'Good case', 'Tested', {value: inDollars('good', facts.good?.value)}),
    ...(s.stockCase?.group ? [{
      label: 'Swing class', value: s.stockCase.group === 'middle' ? 'between' : s.stockCase.group, tag: 'Tested' as Tag,
      why: `The tests measured stocks marked DIP BUY by how much they swing: calm, between or volatile. ${s.stockCase.swingsTip}`,
      ...(s.stockCase.beyondTests ? {against: true} : {}),
    }] : []),
    ...(s.checks ?? []).map(check => ({label: 'Tested check', value: check.tag, tag: 'Tested' as Tag, why: check.text})),
  ];

  const estimate: Angle[] = [
    ...(s.fit?.length ? [{
      label: 'Moves with what you own', value: s.fit.join('; '), tag: 'Estimate' as Tag,
      why: 'How closely its price moved with what you own over the past year, funds by their own prices, and how much of it ' +
        'you already own. An estimate from one year of prices; no test used it.',
    }] : []),
    {
      label: 'Group', value: s.group ? `Group ${s.group.letter}` : 'In no group', tag: 'Estimate',
      why: s.group?.tip ?? 'It moved closely with no other stock marked DIP BUY over the past year.',
    },
    ...(s.riskShare !== undefined ? [{
      label: 'Share of the risk', value: `${Math.round(s.riskShare * 100)}%`, tag: 'Estimate' as Tag,
      why: 'Its share of a bad half-year of the whole move: the tested cases combined by how the picks moved together over the ' +
        'past year. The model itself was not tested.',
    }] : []),
  ];

  const quote = s.stock?.quote;
  const low = quote?.price52wLow, high = quote?.price52wHigh, price = quote?.price;
  const fpe = s.stock ? forwardPE(s.stock) : undefined;
  const soon = s.resultsInDays !== undefined && s.resultsInDays <= EVENT_DAYS;
  const context: Angle[] = [
    ...fact('swings', 'Swings', 'Context'),
    ...fact('dropped', 'Dropped', 'Context'),
    ...fact('growing', 'Growing', 'Context'),
    ...fact('trend', 'vs 200D', 'Context'),
    ...(isNum(low) && isNum(high) && isNum(price) ? [{
      label: 'Past-year range', value: `${dollars(low)} – ${dollars(high)} · today ${dollars(price)}`, tag: 'Context' as Tag,
      why: 'The lowest and the highest price of the past year, and today\'s.',
    }] : []),
    ...fact('rating', 'Analyst rating', 'Context'),
    ...fact('target', 'Analyst target', 'Context'),
    ...fact('owners', 'Holders in profit', 'Context'),
    ...fact('pe', 'P/E', 'Context'),
    ...(isNum(fpe) && fpe > 0 ? [{
      label: 'Fwd P/E', value: fpe.toFixed(0), tag: 'Context' as Tag,
      why: 'Price ÷ analysts\' average estimate of the next year\'s profit per share. Below the P/E means profit is ' +
        'expected to grow. It made no difference in tests.',
    }] : []),
    ...fact('debt', 'Debt/equity', 'Context'),
    ...fact('results', 'Next results', 'Context', {
      ...(soon ? {against: true, whyOnly: `Within 3 weeks, an event risk. ${resultsSoonLine(s.resultsInDays!)}`}
        : {against: false, whyOnly: factName('results').help}),
    }),
    ...fact('bigDay', 'Why it dropped', 'Context'),
    ...fact('keeps', 'Keeps of each sale', 'Context'),
    ...fact('earns', 'Earns on what it owns', 'Context'),
    ...(s.through ? [{
      label: 'What you really own', value: s.through, tag: 'Context' as Tag,
      why: 'What the funds you hold hold of it (their ten largest holdings, from MSN): you own it already through them.',
    }] : []),
  ];

  const ai: Angle[] = [
    ...(s.watch ? [{
      label: 'Watchlist AI', value: watchSaid(s.watch), tag: 'AI' as Tag,
      why: 'What the Watchlist\'s AI said of the stock, asked about it on its own, never about what you own. Not tested.',
    }] : []),
    ...(s.ai ? [{
      label: 'The AI\'s move', value: s.ai, tag: 'AI' as Tag,
      why: 'The reason the AI gave for this stock in its move, told every angle here and every portfolio\'s cash, limit and ' +
        'loss budget. Not tested.',
    }] : []),
  ];

  return [
    {tag: 'Tested' as Tag, title: 'Tested', angles: tested},
    {tag: 'Estimate' as Tag, title: 'Estimate', angles: estimate},
    {tag: 'Context' as Tag, title: 'Context', angles: context},
    {tag: 'AI' as Tag, title: 'AI · not tested', angles: ai},
  ].filter(g => g.angles.length > 0);
}

/**
 * What speaks against a pick, in a few words for its row (the risk columns of "Could add" are the model): the case's
 * own tags, "beyond the tests", and results within three weeks; every sentence for the pointer.
 */
export function againstOf(s: { stockCase?: StockCase, resultsInDays?: number }): { tags: string[], tip: string } {
  const own = s.stockCase?.against ?? [];
  const tags = own.map(it => it.tag);
  const lines = own.map(it => it.text);
  if (s.stockCase?.beyondTests) {
    tags.push('beyond the tests');
    lines.push('Beyond the tests: it dropped further or swings more than 19 in 20 of the tested stocks, so the tested cases fit it less well.');
  }
  const days = s.resultsInDays;
  if (days !== undefined && days <= EVENT_DAYS && !tags.some(t => t.startsWith('results'))) {
    tags.push(days === 0 ? 'results today' : days === 1 ? 'results tomorrow' : `results in ${days}d`);
    lines.push(resultsSoonLine(days));
  }
  return {tags, tip: lines.join('\n')};
}

const WORDS: Record<WatchWord['word'], string> = {'BUY SOME': 'Buy some', 'WAIT': 'Wait', 'AVOID': 'Avoid'};

function watchSaid(w: WatchWord): string {
  const short = w.short.trim();
  return `${WORDS[w.word]}${short ? `: ${short.charAt(0).toLowerCase()}${short.slice(1)}` : ''} (${dayName(w.day)})`;
}

function dollars(x: number): string {
  return '$' + (x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(2));
}

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
