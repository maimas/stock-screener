/**
 * The head of the Portfolio view: the portfolio shown as it is today and as it would be after the steps the page
 * proposes (what the plan says to sell down, what "This week's buy" buys), with the figures that say what acting
 * changes, and the risks as short chips. The owner, 2026-11-29: "a clear portfolio visualization, risk highlights,
 * buy and rebalance opportunities".
 *
 * Nothing here is a new reason to buy or to sell. The one sale is the plan's SELL SOME (`toSell`); the buys are the
 * move's own. The figures are facts about the two portfolios, each tagged with what it rests on. No Angular.
 */
import type {Tag} from '../buy-plan/mix-model';
import {money, signedMoney} from '../buy-plan/buy-plan';
import type {PlanStep} from '../plan';
import {Held, toSell, ToSell} from '../recommendations';
import {LIMIT_LABEL} from '../sizing';
import type {TestedCases} from '../sizing';
import {groupBySymbol, TiedGroups} from '../tied-groups';

/** What "This week's buy" buys in the portfolio shown: the dollars, and the stock's tested bad case in % of them. */
export type HeadBuy = { symbol: string, amount: number, badPercent?: number };

export type Chip = {
  key: string
  text: string
  /** `hot`: it asks for something; `amber`: worth knowing before acting. */
  level: 'hot' | 'amber'
  tag: Tag
  tip: string
  /** The stocks it is about, for a jump to their rows. */
  symbols: string[]
};

export type HeadSources = {
  /** The stocks the portfolio holds that have a price, with their tested cases where they are marked DIP BUY. */
  holdings: Held[]
  /** The cash entered for the portfolio; 0 when none. */
  cash: number
  /**
   * On the portfolio a broker keeps: the dollars set aside for buys that wait there. They are not in `cash` (the buy
   * spends only money not promised) and not in a stock yet, and they are part of what the account is worth: the
   * limit, every share and the bars are taken of stocks + cash + this, as the plan takes them (portfolio-view.ts).
   */
  aside?: number
  /** "Most I can lose on one stock", in % of the portfolio. */
  limitPercent: number
  buys: HeadBuy[]
  /** "Loss budget for this purchase", in dollars; none while not known. */
  budget?: number
  /**
   * What 1 in 10 half-years would end below for what the buy buys here, in dollars (negative), as the buy itself holds
   * it against that budget (an estimate: the stocks do not all fall together). None: every stock at its own tested bad
   * case at once is held against the budget.
   */
  bad?: number
  /**
   * A stock held has no price today: what the portfolio is worth is not known, so the plan says no SELL SOME (NO
   * PRICE stands in its place) and the head counts no sale either.
   */
  unpriced?: boolean
  tied: TiedGroups
  /** Chips worked out elsewhere (`notesOf`): they follow this module's own. */
  notes?: Chip[]
};

export type Segment = {
  symbol: string, value: number, percent: number, group?: { letter: string, index: number }, cash?: true
  /** The money set aside for buys that wait at the broker: neither cash nor a stock yet. */
  aside?: true
  /** After the steps: the dollars a step adds to this part or takes from it. */
  change?: number
  /** After the steps: a stock that is not held today. */
  fresh?: true
  /** Today: a stock the plan says to sell down, its tested bad case being over the limit. */
  over?: true
};
export type Side = { worth: number, cash: number, segments: Segment[] };

export type Figure = {
  key: 'worth' | 'cash' | 'aside' | 'group' | 'limit' | 'bad' | 'budget'
  label: string
  now: string
  after: string
  /** Whether the steps make it better or worse; `same` also for a figure that is neither (cash). */
  change: 'better' | 'worse' | 'same'
  /** 0 to 100, for a thin bar of the figure after the steps. */
  meter?: number
  /** The purchase is over its loss budget. */
  over?: boolean
  tag: Tag
  tip: string
};

export type HeadView = {
  now: Side
  after: Side
  figures: Figure[]
  chips: Chip[]
  /** The steps counted in "after". */
  steps: { sell: ToSell[], buys: HeadBuy[] }
  /** Whether any step changes the portfolio: without one, "after" is the same picture and is not drawn. */
  changes: boolean
};

export const CASH = 'Cash';
/** The part of a bar that is the money set aside for buys waiting at the broker. */
export const IN_ORDERS = 'In orders';
/** In place of the stocks over the limit while a price is missing. */
export const NOT_KNOWN = 'not known';
/** Cash after the steps: with its minus when the buys cost more than there is. */
export const cashText = (cash: number): string => cash < -0.5 ? `−${money(-cash)}` : money(Math.max(0, cash));
/** From this share of the portfolio in one group the head says so; from the second, in the warning's colour. */
export const GROUP_SAID = 40;
export const GROUP_HOT = 50;

const GROUP_TIP = 'Stocks under one letter moved closely together over the past year, on average (not every two of them as closely), so they are close to one bet. ' +
  'The share is of the whole portfolio, cash counted. A fact about the past year, not a tested reason to sell.';

type Part = { symbol: string, value: number, bad?: number };

export function headOf(s: HeadSources): HeadView | undefined {
  const held: Part[] = s.holdings.filter(h => h.value > 0).map(h => ({symbol: h.symbol, value: h.value, ...(h.cases ? {bad: h.cases.lossPercent} : {})}));
  const cash = Math.max(0, s.cash);
  // Money set aside for buys that wait at the broker is part of what the account is worth. It was left out of the
  // limit, the shares and the bars at first, while "Worth" counted it: a holding at its limit was then told to SELL
  // SOME only because a buy was waiting, and the bar said "cash 100%" beside "In waiting orders" (an audit, 2026-12-01).
  const aside = Math.max(0, s.aside ?? 0);
  const worth = held.reduce((sum, p) => sum + p.value, 0) + cash + aside;
  if (!(worth > 0)) {
    return undefined;
  }
  const limit = worth * s.limitPercent / 100;
  const sell = s.unpriced ? [] : toSell({portfolioValue: worth, limitPercent: s.limitPercent, holdings: s.holdings});
  const buys = s.buys.filter(b => b.amount > 0);

  const kept = new Map(sell.map(it => [it.symbol, it.keep] as const));
  const then = new Map<string, Part>(held.map(p => [p.symbol, {...p, value: kept.get(p.symbol) ?? p.value}]));
  buys.forEach(b => {
    const was = then.get(b.symbol);
    const bad = was?.bad ?? b.badPercent;
    then.set(b.symbol, {symbol: b.symbol, value: (was?.value ?? 0) + b.amount, ...(bad !== undefined ? {bad} : {})});
  });
  const after = [...then.values()];
  const cashAfter = cash + sell.reduce((sum, it) => sum + it.free, 0) - buys.reduce((sum, b) => sum + b.amount, 0);

  const groups = groupBySymbol(s.tied);
  // Buys that cost more than the cash (typed amounts, the AI's) leave more in stocks than the portfolio is worth
  // today: the shares after are then of what there would be, so that they still add up to 100%.
  const worthAfter = cashAfter < -0.5 ? worth - cashAfter : worth;
  const side = (parts: Part[], cashThere: number, of: number): Side => ({worth, cash: cashThere, segments: segmentsOf(parts, cashThere, of, groups, aside)});
  const topNow = topGroup(held, worth, groups), topAfter = topGroup(after, worthAfter, groups);
  // After the steps the plan's own sale has brought its stock to the limit; a buy typed over the limit has not.
  const overAfter = s.unpriced ? [] : toSell({
    portfolioValue: worth, limitPercent: s.limitPercent,
    holdings: after.map(p => ({symbol: p.symbol, value: p.value, ...(p.bad !== undefined ? {cases: {lossPercent: p.bad} as TestedCases} : {})})),
  });
  const badNow = badOf(held), badAfter = badOf(after);
  // Each stock's bad case in whole dollars, as its row of the table shows it: the sum is the sum of that column.
  const bought = buys.reduce((sum, b) => sum + Math.round(Math.abs(b.amount * (b.badPercent ?? 0) / 100)), 0);
  const changes = sell.length > 0 || buys.length > 0;

  // What it is all worth leads: every share in the head is a share of it. Selling and buying move money inside it.
  // A stock held without a price today is not in it: the figure is then the least it is worth, and says so (the limit
  // beside it already said "not known").
  const worthSaid = (s.unpriced ? 'at least ' : '') + money(worth);
  const figures: Figure[] = [{
    key: 'worth', label: 'Worth', now: worthSaid, after: worthSaid, change: 'same', tag: 'Context',
    tip: (aside > 0
      ? `What the account is worth today: its stocks at today's prices, its cash, and ${money(aside)} set aside for buys waiting at Alpaca. `
      : 'What the portfolio is worth today: its stocks at today\'s prices plus its cash. ') +
      'The shares here are shares of it. Selling and buying move money inside it; they do not change it.' +
      (s.unpriced ? ' One of your stocks has no price today and is not counted, so it is worth more than this.' : ''),
  }];
  if (aside > 0) {
    figures.push({
      key: 'aside', label: 'In waiting orders', now: money(aside), after: money(aside), change: 'same', tag: 'Context',
      tip: 'Set aside for the buys Alpaca has taken and not filled yet, each at its price limit. It is not in the cash here, ' +
        'and it is part of what the account is worth. An order that fills turns it into a holding; one that is cancelled ' +
        'or lapses makes it cash again.',
    });
  }
  if (topNow || topAfter) {
    figures.push({
      key: 'group', label: 'Biggest group', now: groupSaid(topNow), after: groupSaid(topAfter),
      change: better((topAfter?.percent ?? 0) - (topNow?.percent ?? 0)), meter: topAfter?.percent ?? 0, tag: 'Estimate', tip: GROUP_TIP,
    });
  }
  figures.push(s.unpriced ? {
    key: 'limit', label: 'Over your limit', now: NOT_KNOWN, after: NOT_KNOWN, change: 'same', tag: 'Tested',
    tip: `A stock whose tested bad half-year would cost more than "${LIMIT_LABEL}". One of your stocks has no price today, ` +
      'so what the portfolio is worth, and with it the limit in dollars, is not known: the plan says NO PRICE first.',
  } : {
    key: 'limit', label: 'Over your limit', now: sell.length ? sell.map(it => it.symbol).join(', ') : 'none',
    after: overAfter.length ? overAfter.map(it => it.symbol).join(', ') : 'none',
    change: overAfter.length < sell.length ? 'better' : overAfter.length > sell.length ? 'worse' : 'same', tag: 'Tested',
    tip: `A stock whose tested bad half-year would cost more than "${LIMIT_LABEL}" (${money(limit)}) by more than a tenth: ` +
      'the plan lets up to a tenth over pass. It says to sell such a stock down to the limit: SELL SOME in its row.',
  });
  if (badNow > 0 || badAfter > 0) {
    figures.push({
      key: 'bad', label: 'All at their bad case', now: signedMoney(-badNow), after: signedMoney(-badAfter),
      change: better(badAfter - badNow), tag: 'Tested',
      tip: 'What it would cost if every stock with a tested bad case had its bad half-year at once. Only a stock marked DIP BUY ' +
        'has one. Buying with cash makes this larger: cash cannot fall.',
    });
  }
  if (buys.length > 0 && s.budget !== undefined && s.budget > 0) {
    // The figure the buy's own rows hold against the budget (the table's "together about −$719 of your $2,620 loss
    // budget"): the head said every stock at its tested bad case at once, a larger figure, and could flag a purchase
    // "over" that the buy itself called within.
    const against = s.bad !== undefined ? -s.bad : bought;
    figures.push({
      key: 'budget', label: 'Loss budget', now: '', after: `${signedMoney(-against)} of ${money(s.budget)}`,
      change: 'same', meter: Math.min(100, against / s.budget * 100), over: against > s.budget + 1, tag: s.bad !== undefined ? 'Estimate' : 'Tested',
      tip: s.bad !== undefined
        ? 'What 1 in 10 half-years would end below for what this week\'s buy buys here (each stock\'s tested bad case, combined by how ' +
          `they moved together), against the loss budget for this purchase. Every one at its bad case at once: ${signedMoney(-bought)}.`
        : 'The tested bad cases of what "This week\'s buy" buys here, against the loss budget for this purchase.',
    });
  }
  const short = cashAfter < -0.5;
  figures.push({
    key: 'cash', label: CASH, now: money(cash), after: cashText(cashAfter), change: short ? 'worse' : 'same', ...(short ? {over: true} : {}), tag: 'Context',
    tip: 'The cash today, and after the steps: what selling down frees, less what the buys cost.' +
      (short ? ` The buys cost ${money(-cashAfter)} more than there is cash.` : ''),
  });

  const chips: Chip[] = sell.map(it => {
    const part = held.find(p => p.symbol === it.symbol)!;
    return {
      key: `limit-${it.symbol}`, text: `${it.symbol} over your limit`, level: 'hot' as const, tag: 'Tested' as const, symbols: [it.symbol],
      tip: `Its tested bad half-year would cost ${money(part.value * (part.bad ?? 0) / 100)}; "${LIMIT_LABEL}" is ${money(limit)}. ` +
        `Selling ${money(it.free)} of it brings it to the limit.`,
    };
  });
  if (topNow && topNow.percent >= GROUP_SAID) {
    chips.push({
      key: 'group', text: `Group ${topNow.letter} is ${Math.round(topNow.percent)}% of the portfolio`,
      level: topNow.percent >= GROUP_HOT ? 'hot' : 'amber', tag: 'Estimate', symbols: topNow.symbols,
      tip: `${topNow.symbols.join(', ')}. ${GROUP_TIP}`,
    });
  }
  chips.push(...(s.notes ?? []));

  // The figures in the order they are read: what there is, its cash, how it is spread, then what can go wrong.
  figures.sort((a, b) => FIGURE_ORDER.indexOf(a.key) - FIGURE_ORDER.indexOf(b.key));

  // What a part of the drawing can say of itself: today, that the plan says to sell it down; after the steps, what
  // they add to it or take from it, and that it is a stock not held today.
  const now = side(held, cash, worth), then2 = side(after, cashAfter, worthAfter);
  const worthNow = new Map(held.map(p => [p.symbol, p.value] as const));
  const over = new Set(sell.map(it => it.symbol));
  now.segments.forEach(part => {
    if (over.has(part.symbol)) {
      part.over = true;
    }
  });
  then2.segments.forEach(part => {
    const was = part.cash ? cash : part.aside ? aside : worthNow.get(part.symbol);
    if (was === undefined) {
      part.fresh = true;
    } else if (Math.abs(part.value - was) >= 0.5) {
      part.change = part.value - was;
    }
  });

  return {now, after: then2, figures, chips, steps: {sell, buys}, changes};
}

const FIGURE_ORDER: Figure['key'][] = ['worth', 'cash', 'aside', 'group', 'limit', 'bad', 'budget'];

/** A side's money by group: a letter's stocks together, the stocks in no group, the cash. */
export type ShareKey = { key: string, name: string, cls: string };
export type Share = ShareKey & { value: number, percent: number, symbols: string[] };

/**
 * The groups the two sides have between them, in the order the bars draw them: the letters, then the stocks in no
 * group, then cash. Both sides are said with the same list, so their figures stand one under the other.
 */
export function shareKeys(view: Pick<HeadView, 'now' | 'after'>): ShareKey[] {
  const parts = [...view.now.segments, ...view.after.segments];
  const letters = new Map<string, number>();
  parts.forEach(part => part.group && !letters.has(part.group.letter) && letters.set(part.group.letter, part.group.index));
  return [
    ...[...letters].map(([letter, index]) => ({key: letter, name: letter, cls: `g${index}`})),
    ...(parts.some(part => !part.group && !part.cash && !part.aside) ? [{key: 'alone', name: 'no group', cls: 'alone'}] : []),
    ...(parts.some(part => part.cash) ? [{key: 'cash', name: 'cash', cls: 'cash'}] : []),
    ...(parts.some(part => part.aside) ? [{key: 'aside', name: 'in orders', cls: 'aside'}] : []),
  ];
}

/** What each of those comes to on one side: its dollars, its share of the portfolio, its stocks. */
export function sharesOf(side: Side, keys: ShareKey[]): Share[] {
  return keys.map(key => {
    const parts = side.segments.filter(part => key.key === 'cash' ? !!part.cash : key.key === 'aside' ? !!part.aside
      : key.key === 'alone' ? !part.group && !part.cash && !part.aside : part.group?.letter === key.key);
    return {
      ...key, value: parts.reduce((sum, part) => sum + part.value, 0), percent: parts.reduce((sum, part) => sum + part.percent, 0),
      symbols: parts.map(part => part.symbol),
    };
  });
}

/**
 * The parts of a bar: the groups first, the largest first, each group's stocks by size; then the others; then cash; and
 * last, on the portfolio a broker keeps, the money set aside for the buys that wait there.
 */
function segmentsOf(parts: Part[], cash: number, worth: number, groups: ReturnType<typeof groupBySymbol>, aside = 0): Segment[] {
  const total = new Map<string, number>();
  parts.forEach(p => {
    const g = groups.get(p.symbol);
    if (g) {
      total.set(g.letter, (total.get(g.letter) ?? 0) + p.value);
    }
  });
  const rank = (p: Part): number => {
    const g = groups.get(p.symbol);
    return g ? total.get(g.letter)! : -1;
  };
  const ordered = parts.filter(p => p.value > 0).sort((a, b) => rank(b) - rank(a) || b.value - a.value || a.symbol.localeCompare(b.symbol));
  const segments: Segment[] = ordered.map(p => {
    const g = groups.get(p.symbol);
    return {symbol: p.symbol, value: p.value, percent: p.value / worth * 100, ...(g ? {group: {letter: g.letter, index: g.index}} : {})};
  });
  if (cash > 0) {
    segments.push({symbol: CASH, value: cash, percent: cash / worth * 100, cash: true});
  }
  if (aside > 0) {
    segments.push({symbol: IN_ORDERS, value: aside, percent: aside / worth * 100, aside: true});
  }
  return segments;
}

export type Top = { letter: string, percent: number, symbols: string[] };

/** The group with most of the portfolio's money in it: its letter, its share of everything, its stocks held. */
export function topGroup(parts: { symbol: string, value: number }[], worth: number, groups: ReturnType<typeof groupBySymbol>): Top | undefined {
  const sums = new Map<string, { value: number, symbols: string[] }>();
  parts.filter(p => p.value > 0).forEach(p => {
    const g = groups.get(p.symbol);
    if (g) {
      const sum = sums.get(g.letter) ?? {value: 0, symbols: []};
      sums.set(g.letter, {value: sum.value + p.value, symbols: [...sum.symbols, p.symbol]});
    }
  });
  let top: Top | undefined;
  sums.forEach((sum, letter) => {
    // A group is stocks that move together: one stock held of a letter is not a group here. (A single holding at half
    // the portfolio was called "Group A is 50% of the portfolio … close to one bet".)
    if (sum.symbols.length < 2) {
      return;
    }
    const percent = sum.value / worth * 100;
    if (!top || percent > top.percent) {
      top = {letter, percent, symbols: sum.symbols.sort()};
    }
  });
  return top;
}

const groupSaid = (top: Top | undefined): string => top ? `${top.letter} ${Math.round(top.percent)}%` : 'none';
/** Each stock's bad case in whole dollars, added: what the rows of the table under the head show, and their sum. */
const badOf = (parts: Part[]): number => parts.reduce((sum, p) => sum + Math.round(p.value * (p.bad ?? 0) / 100), 0);
/** A figure that is better when it is smaller: by more than a rounding. */
const better = (change: number): Figure['change'] => change < -0.5 ? 'better' : change > 0.5 ? 'worse' : 'same';

/** Results this close are an event risk: the same three weeks "This week's buy" uses (angles.ts). */
export const RESULTS_DAYS = 21;

export type NoteSources = {
  /** The plan of the portfolio shown. */
  steps: PlanStep[]
  /** The symbols it holds: a note is only ever about one of them. */
  held: string[]
  /** Days until each stock's next results. */
  resultsIn?: Record<string, number | undefined>
  /** The stocks that swing or dropped beyond what the tests saw. */
  beyondTests?: string[]
};

/**
 * What the plan and the calendar say of the stocks held, as chips: a holding without a price, one at the level set
 * for taking a profit, results within three weeks, swings beyond the tests. Reports, in the plan's own words where
 * it has them; none asks for a sale.
 */
export function notesOf(s: NoteSources): Chip[] {
  const held = new Set(s.held);
  const notes: Chip[] = [];
  const itemsOf = (kind: PlanStep['kind']) => s.steps.filter(step => step.kind === kind)
    .flatMap(step => step.items.filter(item => held.has(item.symbol)).map(item => ({step, item})));
  itemsOf('missing').forEach(({step, item}) => notes.push({
    key: `price-${item.symbol}`, text: `${item.symbol}: no price today`, level: 'amber', tag: 'Context', tip: step.text, symbols: [item.symbol],
  }));
  itemsOf('level').forEach(({step, item}) => notes.push({
    key: `level-${item.symbol}`, text: `${item.symbol} ${item.label ?? 'up'}: at your level`, level: 'amber', tag: 'Tested', tip: step.text, symbols: [item.symbol],
  }));
  // One chip a kind, its stocks named in it: a chip a stock was seven chips for one portfolio (a look, 2026-11-29).
  const soon = s.held.flatMap(symbol => {
    const days = s.resultsIn?.[symbol];
    return days !== undefined && days >= 0 && days <= RESULTS_DAYS ? [{symbol, days}] : [];
  }).sort((a, b) => a.days - b.days || a.symbol.localeCompare(b.symbol));
  if (soon.length) {
    notes.push({
      key: 'results', text: `Results soon: ${soon.map(it => `${it.symbol} ${it.days}d`).join(', ')}`, level: 'amber', tag: 'Context',
      symbols: soon.map(it => it.symbol),
      tip: 'Results within 3 weeks: the price often jumps on the day, either way. An event risk, not a tested signal.',
    });
  }
  const beyond = (s.beyondTests ?? []).filter(symbol => held.has(symbol)).sort();
  if (beyond.length) {
    notes.push({
      key: 'beyond', text: `Beyond the tests: ${beyond.join(', ')}`, level: 'amber', tag: 'Tested', symbols: beyond,
      tip: `${beyond.length === 1 ? 'It' : 'Each'} dropped further or swings more than 19 in 20 of the tested stocks: the tested cases fit ` +
        `${beyond.length === 1 ? 'it' : 'them'} less well.`,
    });
  }
  return notes;
}
