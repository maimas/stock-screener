/**
 * The buy move: one purchase across the owner's portfolios (the owner, 2026-11-29: "position sizing for the
 * buckets", and asked what the buckets are, "My portfolios"). Which stock, in which portfolio, how much, and why.
 * No Angular: the recorder and the AI's check run it too. The design: docs/buy-plan.md, "The move".
 *
 * 1. Pick once for every portfolio counted: the Buy plan's engine (buy-plan.ts) scores each stock against everything
 *    counted and picks the best, counting against a stock each pick already in its tied group.
 * 2. Share the picks out between the portfolios that have cash, in proportion to the room each has (its cash, or
 *    what keeps a bad half-year within its own loss budget, whichever is less): the best pick goes to the portfolio
 *    with the most room, each next one to the portfolio with the most room per stock it would then buy (the
 *    highest-averages way of sharing seats). A stock goes to one portfolio only; one that cannot take it under its
 *    own limit for one stock is passed over.
 * 3. Each portfolio sizes its own picks with the Buy plan's rule: the same share of its risk for each, as much as
 *    keeps a bad half-year within its loss budget for this purchase, never above its cash or its limit for one stock.
 * 4. Where the broker sells whole shares only, amounts are rounded down to whole shares; a pick under one share is
 *    not bought there, and says so.
 * With one portfolio the move is exactly the Buy plan.
 *
 * `checkMove` re-checks any amounts (the AI's): cash, limit, loss budget, one share. It flags, it never fixes.
 */
import {
  Alternative, alternativesOf, BoughtAlready, BuyPlan, BuyPlanInput, buildBuyPlan, evaluateAmounts, LIMIT_NAME, money, PlanCandidate,
  PlanConfig, PlanHolding, PlanMix, signedMoney,
} from '../buy-plan/buy-plan';
import {correlationMatrix, mixRisk, positionRisk} from '../buy-plan/mix-model';
import type {Cases} from '../buy-plan/mix-model';

/** One of the owner's portfolios, as the move sizes it. */
export type MoveAccount = {
  id: string
  /** For the page's words only: the AI is never told it. */
  name: string
  /** Dollars: positions at today's prices plus cash. */
  value: number
  /** Dollars the move may spend here: the cash above what is kept outside stocks. */
  cashToUse: number
  /** Dollars kept outside stocks ("Keep outside stocks"), for the why. */
  keep?: number
  /** "Loss budget for this purchase", in % of the portfolio. */
  budgetPercent: number
  /** "Most I can lose on one stock", in % of the portfolio. */
  limitPercent: number
  /** The broker sells whole shares only: amounts are rounded down to whole shares. */
  wholeShares?: boolean
  /** Dollars held of each symbol directly in this portfolio (counted against its limit for one stock). */
  held: Record<string, number>
  /**
   * What it bought this week from the move, recorded: their tested bad case is taken from its loss budget for this
   * week, so that a second purchase in the same week does not get the whole budget again (a review, 2026-11-29).
   */
  bought?: MoveBuy[]
};

/**
 * A purchase of this week: its dollars, its tested bad case in %, and the tested cases of its swings, with which it is
 * counted in the week's mix.
 */
export type MoveBuy = { symbol: string, amount: number, badPercent?: number, cases?: Cases };

export type MoveInput = {
  /** The portfolios counted, the one shown first. */
  accounts: MoveAccount[]
  /** The stocks marked DIP BUY that any of them could buy; `held` is ignored (each portfolio's own is in `held`). */
  candidates: PlanCandidate[]
  /** What every portfolio counted holds, a symbol once, in dollars. */
  holdings: PlanHolding[]
  correlation: (a: string, b: string) => number | undefined
  /** Dollars of a symbol owned in all the portfolios counted, directly and through funds. */
  owned: (symbol: string) => number
  /** Today's price of each stock, for shares. */
  prices: Record<string, number>
  leaveOut?: string[]
  putBack?: string[]
  config?: Partial<PlanConfig>
};

export type MoveLine = {
  symbol: string
  /** Dollars. */
  amount: number
  /** Whole shares where the broker sells only those, else to two decimals. */
  shares: number
  price?: number
  /** Why this portfolio; '' when only one portfolio has cash to use. */
  placeWhy: string
  /** Why this amount. */
  amountWhy: string
  /** Under one share, in a portfolio whose broker sells parts of a share. */
  partShare?: boolean
  /** Dollars: this line's own tested cases (bad negative). */
  bad: number
  typical: number
  good: number
};

export type AccountMove = {
  id: string
  name: string
  cashToUse: number
  keep?: number
  lines: MoveLine[]
  /** Dollars bought here. */
  invested: number
  /** Dollars of the cash to use that stay cash. */
  kept: number
  /** Why that much stays cash. */
  keptWhy: string
  /**
   * Dollars, negative: 1 in 10 half-years end worse than this for this portfolio's lines together with what it bought
   * this week (Estimate).
   */
  bad: number
  /** Dollars: "Loss budget for this purchase", the week's whole: what `bad` is held against. */
  budget: number
  /** What it bought this week, recorded. */
  bought: MoveBuy[]
  /** Dollars, negative: this week's buys all at their tested bad case (0 for none). */
  boughtBad: number
  budgetPercent: number
  limitPercent: number
  wholeShares: boolean
  /** Stocks the move gave this portfolio and could not buy here, with the reason (under one share). */
  notBought: { symbol: string, why: string }[]
  /** Why this portfolio buys nothing, when it buys nothing. */
  none?: string
};

export type Move = {
  /** The plan for every portfolio counted together: the picks, the stocks left out, the other ways to split. */
  plan: BuyPlan
  /** What the plan was worked out from (every portfolio together): for the AI's check and the owner's amounts. */
  input: BuyPlanInput
  accounts: AccountMove[]
  invested: number
  kept: number
  /** The whole move's figures (bad, typical, good, risk shares), across the portfolios. */
  mix: PlanMix
  /** The same money over the same stocks, split by other rules (none when it buys nothing). */
  alternatives: Alternative[]
  /** Picks no portfolio could take under its own limit for one stock. */
  unplaced: { symbol: string, why: string }[]
  /** "Buy nothing this week": why, when the move buys nothing. */
  nothing?: string
};

/** One amount for one stock in one portfolio, as the AI or the owner gives it. */
export type MoveAmount = { account: string, symbol: string, amount: number };

export type MoveFlag = {
  /** The portfolio's id; '' for a flag about the whole move. */
  account: string
  symbol?: string
  rule: 'cash' | 'limit' | 'budget' | 'share' | 'unknown' | 'twice'
  text: string
};

export function buildMove(input: MoveInput): Move {
  const buyers = input.accounts.filter(a => a.cashToUse > 0);
  const householdInput = householdOf(input, buyers);
  const plan = buildBuyPlan(householdInput);
  const nothingWith = (nothing: string, accounts?: AccountMove[], unplaced: Move['unplaced'] = []): Move => ({
    plan, input: householdInput, invested: 0, kept: sum(input.accounts.map(a => Math.max(0, a.cashToUse))), nothing,
    mix: plan.mix, unplaced, alternatives: [],
    accounts: accounts ?? input.accounts.map(a => accountOf(a, [], [], noneWhy(a) || nothing, input)),
  });
  if (!buyers.length) {
    return nothingWith(input.accounts.some(a => a.keep && a.keep > 0)
      ? 'No cash to use in any portfolio counted: what there is stays within what you keep outside stocks.'
      : 'No cash to use in any portfolio counted: enter a portfolio\'s cash to get a move.');
  }
  if (plan.empty || !plan.picks.length) {
    return nothingWith(plan.empty ?? 'No stock to buy.');
  }

  // The room of each portfolio: its cash, or what keeps a bad half-year within its loss budget at the move's own loss
  // per dollar, whichever is less.
  const lossPerDollar = plan.invested > 0 ? Math.max(0, -plan.mix.bad.value) / plan.invested : 0;
  const roomOf = (a: MoveAccount) => Math.min(a.cashToUse, lossPerDollar > 0 ? budgetOf(a) / lossPerDollar : Infinity);
  const given = new Map<string, string[]>(buyers.map(a => [a.id, []]));
  const unplaced: Move['unplaced'] = [];
  // A stock a portfolio already holds is added to there while that portfolio has room, so it stays in one portfolio;
  // bought in another, its reason names the one that holds it and why that one could not take more.
  const heldWhy = new Map<string, string>();
  for (const p of plan.picks) {
    const open = buyers.filter(a => capOf(a, p.symbol, input) > 1);
    if (!open.length) {
      unplaced.push({symbol: p.symbol, why: `Every portfolio already holds as much of ${p.symbol} as its "${LIMIT_NAME}" allows.`});
      continue;
    }
    const holders = open.filter(a => (a.held[p.symbol] ?? 0) > 0);
    const a = holders.length
      ? holders.reduce((best, it) => it.held[p.symbol] > best.held[p.symbol] ? it : best)
      : open.reduce((best, it) =>
        roomOf(it) / (given.get(it.id)!.length + 1) > roomOf(best) / (given.get(best.id)!.length + 1) ? it : best);
    given.get(a.id)!.push(p.symbol);
    if (holders.length) {
      heldWhy.set(p.symbol, `In ${a.name}: it already holds ${p.symbol}, so ${p.symbol} stays in one portfolio.`);
    } else {
      const elsewhere = input.accounts.filter(b => b.id !== a.id && (b.held[p.symbol] ?? 0) > 0);
      if (elsewhere.length) {
        const full = buyers.includes(elsewhere[0]) ? `no room for more under its "${LIMIT_NAME}"` : 'no cash to use for more';
        heldWhy.set(p.symbol, `In ${a.name}: ${listed(elsewhere.map(b => b.name))} ${elsewhere.length > 1 ? 'hold' : 'holds'} ` +
          `${p.symbol} too, but ${elsewhere.length > 1 ? 'have' : 'has'} ${full}.`);
      }
    }
  }

  const placeOrder = new Map(plan.picks.map((p, i) => [p.symbol, i]));
  const accounts = input.accounts.map(a => {
    const mine = given.get(a.id) ?? [];
    if (!mine.length) {
      return accountOf(a, [], [], noneWhy(a) || elsewhereWhy(a, given, input.accounts), input);
    }
    const own = buildBuyPlan(accountInput(a, mine, input, householdInput));
    const lines: MoveLine[] = [];
    const notBought: AccountMove['notBought'] = [];
    [...own.picks].sort((x, y) => placeOrder.get(x.symbol)! - placeOrder.get(y.symbol)!).forEach(p => {
      const price = input.prices[p.symbol];
      let amount = p.amount;
      let shares = price > 0 ? Math.floor(amount / price * 100) / 100 : 0;
      if (a.wholeShares && price > 0) {
        shares = Math.floor(amount / price);
        if (shares < 1) {
          notBought.push({symbol: p.symbol, why: `Not bought in ${a.name}: its ${money(amount)} is less than one share ` +
            `(${money(price)}), and ${a.name} buys whole shares only.`});
          return;
        }
        amount = Math.round(shares * price * 100) / 100;
      }
      if (amount < 1) {
        return;
      }
      const cases = candidateOf(input, p.symbol)!.cases;
      lines.push({
        symbol: p.symbol, amount, shares, ...(price > 0 ? {price} : {}),
        placeWhy: heldWhy.get(p.symbol) ?? (buyers.length > 1 ? placeWhyOf(a, buyers, given) : ''),
        amountWhy: buyers.length > 1 ? p.amountWhy.replace(/the plan's risk/g, `the risk ${a.name} buys`) : p.amountWhy,
        ...(!a.wholeShares && price > 0 && amount < price ? {partShare: true} : {}),
        bad: -amount * cases.bad / 100, typical: amount * cases.typical / 100, good: amount * cases.good / 100,
      });
    });
    const whole = notBought.length || lines.some(l => a.wholeShares && Math.abs(l.amount - Math.floor(l.amount)) > 0)
      ? ' Whole shares leave the rest over.' : '';
    return accountOf(a, lines, notBought, '', input, own.kept.why.replace(/^All \$[\d,]+ invested: /, '') + whole);
  });

  const invested = sum(accounts.map(a => a.invested));
  const totals: Record<string, number> = {};
  accounts.forEach(a => a.lines.forEach(l => totals[l.symbol] = (totals[l.symbol] ?? 0) + l.amount));
  if (invested < 1) {
    const why = accounts.flatMap(a => a.notBought.map(n => n.why))[0] ?? unplaced[0]?.why
      ?? 'Nothing fits a portfolio\'s cash, limit and loss budget.';
    return nothingWith(why, accounts, unplaced);
  }
  return {
    plan, input: householdInput, accounts, invested, unplaced,
    kept: sum(accounts.map(a => a.kept)),
    mix: evaluateAmounts(householdInput, totals),
    alternatives: alternativesOf(householdInput, totals),
  };
}

/**
 * The move with other amounts, the owner's or the AI's: each stock in the portfolio given, with its shares and the
 * cash it leaves, the engine's reasons kept where the engine bought the same stock there. An amount that breaks a
 * rule stays as it is (`checkMove` says what it breaks); shares are worked out, never rounded into the amount.
 */
export function moveWith(input: MoveInput, base: Move, amounts: MoveAmount[]): Move {
  const accounts = input.accounts.map(a => {
    const engine = base.accounts.find(it => it.id === a.id);
    const lines: MoveLine[] = amounts.filter(it => it.account === a.id && it.amount > 0).map(it => {
      const price = input.prices[it.symbol];
      const cases = candidateOf(input, it.symbol)?.cases;
      const was = engine?.lines.find(l => l.symbol === it.symbol);
      const shares = price > 0 ? (a.wholeShares ? Math.floor(it.amount / price) : Math.floor(it.amount / price * 100) / 100) : 0;
      return {
        symbol: it.symbol, amount: it.amount, shares, ...(price > 0 ? {price} : {}),
        // The engine's reason is for the engine's amount: beside another amount it said, of $3,000, that "$1,237" was
        // sized to carry the same share of the risk as every pick.
        placeWhy: was?.placeWhy ?? '',
        amountWhy: !was ? '' : Math.abs(was.amount - it.amount) < 1 ? was.amountWhy : `Not the engine's amount: its split buys ${money(was.amount)} here.`,
        ...(!a.wholeShares && price > 0 && it.amount < price ? {partShare: true} : {}),
        bad: cases ? -it.amount * cases.bad / 100 : 0, typical: cases ? it.amount * cases.typical / 100 : 0,
        good: cases ? it.amount * cases.good / 100 : 0,
      };
    });
    return accountOf(a, lines, [], noneWhy(a) || 'These amounts buy nothing here.', input, 'The cash these amounts leave.');
  });
  const invested = sum(accounts.map(a => a.invested));
  const totals: Record<string, number> = {};
  accounts.forEach(a => a.lines.forEach(l => totals[l.symbol] = (totals[l.symbol] ?? 0) + l.amount));
  return {
    ...base, accounts, invested, kept: sum(accounts.map(a => a.kept)),
    mix: evaluateAmounts(base.input, totals),
    alternatives: invested < 1 ? [] : alternativesOf(base.input, totals),
    ...(invested < 1 ? {nothing: 'These amounts buy nothing.'} : {nothing: undefined}),
  };
}

/**
 * Re-checks amounts against each portfolio's rules, the way the move keeps them: its cash to use, its limit for one
 * stock (with what it holds of it), its loss budget for this purchase, and one share where the broker sells whole
 * shares only; and says when a stock is bought in two portfolios. Never changes an amount.
 */
export function checkMove(input: MoveInput, amounts: MoveAmount[]): MoveFlag[] {
  const flags: MoveFlag[] = [];
  const known = new Set(input.candidates.map(c => c.symbol));
  const where = new Map<string, string[]>();
  for (const a of input.accounts) {
    const own = amounts.filter(it => it.account === a.id && it.amount > 0);
    if (!own.length) {
      continue;
    }
    const spent = sum(own.map(it => it.amount));
    if (spent > a.cashToUse + 1) {
      flags.push({account: a.id, rule: 'cash', text: `${a.name}: ${money(spent)} is ${money(spent - Math.max(0, a.cashToUse))} more ` +
        `than its ${money(Math.max(0, a.cashToUse))} of cash to use.`});
    }
    for (const it of own) {
      where.set(it.symbol, [...(where.get(it.symbol) ?? []), a.name]);
      if (!known.has(it.symbol)) {
        flags.push({account: a.id, symbol: it.symbol, rule: 'unknown', text: `${a.name}: ${it.symbol} is not among the stocks marked DIP BUY.`});
        continue;
      }
      const cap = capOf(a, it.symbol, input);
      if (it.amount > cap + 1) {
        flags.push({account: a.id, symbol: it.symbol, rule: 'limit', text: `${a.name}: ${it.symbol} ${money(it.amount)} is over its ` +
          `"${LIMIT_NAME}" (${a.limitPercent}%): at most ${money(cap)}${a.held[it.symbol] ? `, with the ${money(a.held[it.symbol])} it holds` : ''}.`});
      }
      const price = input.prices[it.symbol];
      if (a.wholeShares && price > 0 && it.amount < price) {
        flags.push({account: a.id, symbol: it.symbol, rule: 'share', text: `${a.name}: ${it.symbol} ${money(it.amount)} is less than one ` +
          `share (${money(price)}), and it buys whole shares only.`});
      }
    }
    const bad = badOf(own.filter(it => known.has(it.symbol)), input, a.bought);
    if (-bad > fullBudgetOf(a) + 1) {
      flags.push({account: a.id, rule: 'budget', text: `${a.name}: a bad half-year of these${a.bought?.length ? ', with what it bought this week' : ''}, ` +
        `${signedMoney(bad)}, is over its loss budget for this purchase, ${money(fullBudgetOf(a))}.`});
    }
  }
  where.forEach((names, symbol) => {
    if (names.length > 1) {
      flags.push({account: '', symbol, rule: 'twice', text: `${symbol} is bought in ${names.join(' and ')}.`});
    }
  });
  return flags;
}

/** The Buy plan's input for every portfolio that can buy, together: what the picks are chosen on. */
function householdOf(input: MoveInput, buyers: MoveAccount[]): BuyPlanInput {
  const value = sum(buyers.map(a => a.value));
  const keep = sum(buyers.map(a => a.keep ?? 0));
  const heldIn = (symbol: string) => sum(buyers.map(a => a.held[symbol] ?? 0));
  return {
    portfolioValue: value,
    cashToUse: sum(buyers.map(a => a.cashToUse)),
    ...(keep > 0 ? {keep} : {}),
    lossBudget: sum(buyers.map(fullBudgetOf)),
    ...boughtIn(buyers),
    // Each portfolio's limit is its own (it holds down each pick where it is bought); together they allow the sum.
    limitPercent: value > 0 ? sum(buyers.map(a => a.limitPercent * a.value)) / value : 0,
    candidates: input.candidates.map(c => {
      const held = heldIn(c.symbol);
      const rest: PlanCandidate = {...c};
      delete rest.held;
      return held > 0 ? {...rest, held} : rest;
    }),
    holdings: input.holdings,
    correlation: input.correlation,
    owned: input.owned,
    ...countedOf(input),
    ...(input.leaveOut?.length ? {leaveOut: input.leaveOut} : {}),
    ...(input.putBack?.length ? {putBack: input.putBack} : {}),
    ...(input.config ? {config: input.config} : {}),
  };
}

/** What `owned` is a share of: every portfolio counted, once there is more than one. */
function countedOf(input: MoveInput): Pick<BuyPlanInput, 'ownedBase' | 'ownedWhere'> {
  return input.accounts.length > 1
    ? {ownedBase: sum(input.accounts.map(a => a.value)), ownedWhere: `the ${input.accounts.length} portfolios counted`}
    : {};
}

/** One portfolio's own sizing of the picks it was given: every one of them, sized by the Buy plan's rule. */
function accountInput(a: MoveAccount, symbols: string[], input: MoveInput, household: BuyPlanInput): BuyPlanInput {
  return {
    portfolioValue: a.value,
    cashToUse: a.cashToUse,
    ...(a.keep ? {keep: a.keep} : {}),
    lossBudget: fullBudgetOf(a),
    ...boughtIn([a]),
    limitPercent: a.limitPercent,
    candidates: symbols.map(symbol => {
      const c: PlanCandidate = {...candidateOf(input, symbol)!};
      // Chosen already: the Watchlist AI's word chose among all the stocks, not among these.
      delete c.watch;
      delete c.held;
      return a.held[symbol] ? {...c, held: a.held[symbol]} : c;
    }),
    holdings: household.holdings,
    correlation: input.correlation,
    owned: input.owned,
    ...countedOf(input),
    config: {...input.config, maxPositions: symbols.length, minPositions: symbols.length, minShare: 0},
  };
}

/**
 * The loss budget left for this week by the plainest count: the portfolio's, less what this week's buys lose each at
 * its own bad case. A lower bound of the room there is (the buy itself is sized on the mix, see `boughtIn`): it says
 * which portfolio has more room, what the AI is told, and when nothing more can be bought.
 */
export function budgetOf(a: MoveAccount): number {
  return Math.max(0, fullBudgetOf(a) - spentOf(a));
}

/** The portfolio's loss budget for the week, whole. */
export function fullBudgetOf(a: MoveAccount): number {
  return Math.max(0, a.value) * a.budgetPercent / 100;
}

/** The cases a purchase is counted with: its own; else its bad case in % both ways, so that it never counts as no risk. */
function casesOfBuy(b: MoveBuy): Cases {
  return b.cases ?? {bad: b.badPercent ?? 0, typical: 0, good: b.badPercent ?? 0};
}

/**
 * What these portfolios bought this week, as positions of the mix their loss budget is for, a stock once. The week's
 * buys and the new picks are held to the budget together: a bad half-year of all of it. (Each purchase used to be
 * taken off the budget at its own bad case, which is far more than the same stock took while it was planned in the
 * mix, so the rest of the plan shrank after every purchase.)
 */
function boughtIn(accounts: MoveAccount[]): { bought?: BoughtAlready[] } {
  const bySymbol = new Map<string, BoughtAlready>();
  accounts.forEach(a => (a.bought ?? []).filter(b => b.amount > 0).forEach(b => {
    const was = bySymbol.get(b.symbol);
    bySymbol.set(b.symbol, {symbol: b.symbol, amount: (was?.amount ?? 0) + b.amount, cases: was?.cases ?? casesOfBuy(b)});
  }));
  return bySymbol.size > 0 ? {bought: [...bySymbol.values()]} : {};
}

/** Dollars this week's buys lose all at their tested bad case. */
function spentOf(a: MoveAccount): number {
  return sum((a.bought ?? []).map(b => b.amount * (b.badPercent ?? 0) / 100));
}

function candidateOf(input: MoveInput, symbol: string): PlanCandidate | undefined {
  return input.candidates.find(c => c.symbol === symbol);
}

/** The most a portfolio may buy of a stock: its bad case, with what it holds of it, at most its limit. */
function capOf(a: MoveAccount, symbol: string, input: MoveInput): number {
  const c = candidateOf(input, symbol);
  if (!c || !(c.cases.bad > 0)) {
    return 0;
  }
  return Math.max(0, a.limitPercent / 100 * a.value / (c.cases.bad / 100) - (a.held[symbol] ?? 0));
}

/** Dollars, negative: a bad half-year of these amounts together, with what the portfolio bought this week when given. */
function badOf(lines: { symbol: string, amount: number }[], input: MoveInput, bought: MoveBuy[] = []): number {
  const mine = new Set(lines.map(l => l.symbol));
  const positions = [
    ...lines.flatMap(l => {
      const c = candidateOf(input, l.symbol);
      return c && l.amount > 0 ? [positionRisk({symbol: l.symbol, amount: l.amount, cases: c.cases})] : [];
    }),
    ...(boughtIn([{bought} as MoveAccount]).bought ?? []).filter(b => !mine.has(b.symbol))
      .map(b => positionRisk({symbol: b.symbol, amount: b.amount, cases: b.cases})),
  ];
  if (!positions.length) {
    return 0;
  }
  const symbols = positions.map(p => p.symbol);
  const rho = correlationMatrix(symbols.map((x, i) => symbols.map((y, j) => i === j ? 1 : input.correlation(x, y))));
  return mixRisk(positions, rho).bad;
}

/** Why a stock is in this portfolio: it had the most room per stock it buys, said with the others' share. */
function placeWhyOf(a: MoveAccount, buyers: MoveAccount[], given: Map<string, string[]>): string {
  const others = buyers.filter(b => b.id !== a.id && (given.get(b.id)?.length ?? 0) > 0);
  const count = (b: MoveAccount) => given.get(b.id)!.length;
  const rest = others.map(b => `${b.name} ${count(b)}`).join(', ');
  return `In ${a.name}: its cash and loss budget have room for ${count(a)} of the ${sum(buyers.map(b => given.get(b.id)?.length ?? 0))} ` +
    `picks${rest ? ` (${rest})` : ''}; each stock is bought in one portfolio.`;
}

function elsewhereWhy(a: MoveAccount, given: Map<string, string[]>, accounts: MoveAccount[]): string {
  const where = accounts.filter(b => (given.get(b.id)?.length ?? 0) > 0).map(b => b.name);
  return `The picks went to ${where.join(' and ')}, which had more room; buying one of them in ${a.name} too would put more on ` +
    'one stock.';
}

function listed(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function noneWhy(a: MoveAccount): string {
  if (!(a.cashToUse > 0)) {
    return a.keep ? `No cash to use: its cash is within the ${money(a.keep)} kept outside stocks.` : 'No cash to use.';
  }
  if (a.bought?.length && budgetOf(a) < 1) {
    return 'Nothing more this week: its loss budget is used.';
  }
  return '';
}

function accountOf(a: MoveAccount, lines: MoveLine[], notBought: AccountMove['notBought'], none: string, input: MoveInput,
                   keptWhy?: string): AccountMove {
  const invested = Math.round(sum(lines.map(l => l.amount)) * 100) / 100;
  const cash = Math.max(0, a.cashToUse);
  const kept = Math.round(Math.max(0, cash - invested) * 100) / 100;
  return {
    id: a.id, name: a.name, cashToUse: cash, ...(a.keep ? {keep: a.keep} : {}), lines, invested, kept,
    keptWhy: lines.length ? (kept < 1 ? 'All its cash to use is bought.' : keptWhy ?? '') : none || 'Nothing to buy here.',
    // The bad case and the budget it is held against are the week's: what was bought this week is in both.
    bad: badOf(lines, input, a.bought), budget: fullBudgetOf(a), budgetPercent: a.budgetPercent, limitPercent: a.limitPercent,
    bought: a.bought ?? [], boughtBad: -spentOf(a),
    wholeShares: !!a.wholeShares, notBought, ...(lines.length ? {} : {none: none || 'Nothing to buy here.'}),
  };
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
