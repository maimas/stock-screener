'use strict';
/**
 * The buy move's own AI: one job the page may hand to Claude Code about "This week's buy", the one purchase the page's
 * engine works out across the owner's portfolios (src/app/watchlist/buy-move/move.ts; buy-move-routes.js serves it).
 *
 * The owner, 2026-11-29: the Portfolio view decides the next buy move, "the AI concludes and sizes across portfolios".
 * So this AI is given every angle the page has on each stock marked DIP BUY (the tested cases and mark, the swings,
 * the group, the score, the Watchlist AI's word, every figure of the stock), every portfolio counted (by its id, never
 * its name: what it is worth, its cash to use, its loss budget for this purchase, its limit for one stock, whether it
 * buys whole shares only, what it holds) and the engine's own move. It concludes: the idea in a few sentences, then an
 * amount per portfolio per stock with one reason each, or "buy nothing". It may buy fewer stocks and keep more cash.
 *
 * The page re-checks every amount with its engine (checkMove: the portfolio's cash, its limit for one stock, its loss
 * budget, one share) and shows what breaks a rule flagged beside the amount, never changed; the engine's move stands
 * beside the AI's, and one click uses either. Nothing here is tested: the answer is tagged "AI · not tested" on the
 * page, and the weekly shadow books record it forward as a rule of its own.
 *
 * As with every AI part of the page, the page cannot send a question of its own: every figure is a number or a fixed
 * word, checked here; the names of companies are cleaned; a portfolio is an id.
 */
const {factsFrom} = require('./claude-view');
const {returnedSources} = require('./why-it-dropped');
const {standsRecipe, MAX_QUESTION} = require('./portfolio-ai');
const {
  SAFE, SOURCES_RULE, LEGEND, FIGURES, LEAST_FIGURES, GROUP, MAX_DOLLARS, SCORE_PARTS, KEEP_WHY_WORDS, PORTFOLIO,
  REASONS: REVIEW_REASONS, marketLine, watchFrom, watchLine, namedFrom, holdingFrom, listFrom, sentence,
} = require('./buy-plan-review');

const DECISIONS = ['BUY', 'NOTHING'];
/**
 * Why the engine left a stock out: the Buy plan's own reasons (buy-plan-review.js), and two of the move's: every
 * portfolio already holds as much of it as its limit allows ('limit'), or its amount is less than one share in a
 * portfolio set to whole shares only ('share').
 */
const REASONS = [...REVIEW_REASONS, 'limit', 'share'];
const MAX_ACCOUNTS = 6;
const MAX_STOCKS = 25;
const MAX_HOLDINGS = 30;
const MAX_LINES = 16;
const MAX_BUYS = 16;
const MAX_WATCH = 3;
/** "A few sentences": 60 words are asked for; an idea is cut, at a sentence's end, only past this. */
const KEEP_IDEA_WORDS = 80;
/**
 * The recipe an answer was made under, kept with it. 2 since 2026-11-29: the AI is told the bad and good case only
 * (the owner: "worst and best case should be sufficient", then, of an answer naming "typical +4.3%", "it's still
 * there"). The page is shown only answers of this recipe; earlier ones stay kept, for the shadow books.
 */
const MOVE_RECIPE = 2;
/** The move's mix the AI is told, in dollars: no typical case (above). One the page still sends is dropped. */
const MOVE_MIX_PARTS = ['bad', 'good', 'plainBad'];

const buyMoveRecipe = {
  name: 'buy-move',
  /** Searching the web is all this job can do: no files, no commands, no fetching of a page by its address. */
  tools: ['WebSearch'],
  effort: 'high',
  maxUsd: 3,
  timeoutMs: 420_000,
  system: [
    'You decide, for someone new to investing, this week\'s purchase of stocks across the portfolios they count: which ' +
    'stocks, in which portfolio, and how many dollars in each. You may search the web for recent news about the companies and ' +
    'do nothing else.',
    ...SAFE,
    'The portfolios are named by their ids (p1, p2, ...) and never by name. Each has its own cash to use, its own loss budget ' +
    'for this purchase (the most the owner accepts to lose on it in a bad half-year), its own limit for one stock, and may be ' +
    'set to whole shares only.',
    'You are given every figure the page has on every stock marked DIP BUY, and the move the page\'s engine made: it picks from ' +
    'the stocks the Watchlist\'s AI says BUY SOME of (asked about each stock on its own, never about these portfolios; not ' +
    'tested), sizes them so that each carries the same share of the risk, and shares them out by each portfolio\'s room. Weigh ' +
    'every figure, the tested ones (T) above opinion, yours included; search the recent news for the companies you would buy; ' +
    'then conclude. You may follow the engine, change its amounts, buy other stocks from the list, buy fewer stocks and more ' +
    'cash, or buy nothing this week.',
    'The page re-checks each amount against that portfolio\'s cash, its limit for one stock, its loss budget and one share (whole ' +
    'shares only where set): an amount that breaks one is shown flagged, never changed, so keep within them.',
    'Buy a stock in one portfolio only, unless your why says why. Never name a stock that is not in the list, never buy one the ' +
    'owner left out, and never name an account, a broker or a person.',
    'Of the tested cases, name only the bad and the good case, of a stock or of the move: never a typical, middle or median ' +
    'case, which the owner finds meaningless.',
    'Answer in the required format:',
    '- idea: a few sentences, at most 60 words in all, in plain words a beginner knows: what to do this week and why.',
    '- decision: "BUY" when you would buy something this week, "NOTHING" when you would buy nothing.',
    '- buys: for "BUY", one entry for each stock in each portfolio you would buy, with the portfolio\'s id and the symbol exactly ' +
    'as given, the amount in whole dollars, and why: one sentence of at most 25 words that names the figure or the news it rests ' +
    'on. Empty for "NOTHING".',
    '- watch: at most 3 sentences of at most 25 words each: risks to this purchase that the figures miss. Leave it empty when ' +
    'you see none.',
    SOURCES_RULE,
  ].join('\n'),
  schema: {
    type: 'object', additionalProperties: false, required: ['idea', 'decision', 'buys', 'watch', 'sources'],
    properties: {
      idea: {type: 'string'},
      decision: {type: 'string', enum: DECISIONS},
      buys: {
        type: 'array', maxItems: MAX_BUYS,
        items: {
          type: 'object', additionalProperties: false, required: ['portfolio', 'symbol', 'amount', 'why'],
          properties: {portfolio: {type: 'string'}, symbol: {type: 'string'}, amount: {type: 'integer', minimum: 0}, why: {type: 'string'}},
        },
      },
      watch: {type: 'array', maxItems: MAX_WATCH, items: {type: 'string'}},
      sources: standsRecipe.schema.properties.sources,
    },
  },
};

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const given = value => value !== undefined && value !== null;
const tenth = value => Number(value.toFixed(1)) || 0;
const thousandth = value => Number(value.toFixed(3)) || 0;
const dollars = value => Math.round(value) || 0;
const byCharacter = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The fingerprint of a move, by which the AI's answer is kept and found again: each portfolio's cash to use in whole
 * hundreds of dollars ("p1=60" for $6,000), by id, then each of the engine's picks as "id:SYMBOL", by id then symbol
 * (JavaScript's default order), all joined by "|"; "none" when the engine buys nothing. Amounts that move a little with
 * the day's prices keep the answer; cash spent, or other picks, ask anew. The page makes the same (move-ai.ts).
 */
function moveFingerprint(accounts, lines) {
  const cash = [...accounts].sort((a, b) => byCharacter(a.id, b.id)).map(a => `${a.id}=${Math.floor(a.cashToUse / 100)}`).join(',');
  const picks = [...lines].sort((a, b) => byCharacter(a.account, b.account) || byCharacter(a.symbol, b.symbol))
    .map(l => `${l.account}:${l.symbol}`).join('|');
  return `${cash}|${picks || 'none'}`;
}

/** One portfolio, checked: its id (never a name, which is dropped), its dollars, its limit, whole shares, its holdings. */
function accountFrom(item) {
  if (!isObject(item) || typeof item.id !== 'string' || !PORTFOLIO.test(item.id)) {
    return {error: 'Name each portfolio by its id.'};
  }
  const {id} = item;
  if (!isNumber(item.value, 0, MAX_DOLLARS) || item.value === 0) {
    return {error: `Send what ${id} is worth, in dollars.`};
  }
  if (!isNumber(item.cashToUse, 0, item.value)) {
    return {error: `Send the cash to use of ${id}, in dollars: at most what it is worth.`};
  }
  if (!isNumber(item.lossBudget, 0, item.value)) {
    return {error: `Send the loss budget of ${id}, in dollars: at most what it is worth.`};
  }
  const account = {id, value: dollars(item.value), cashToUse: dollars(item.cashToUse), lossBudget: dollars(item.lossBudget)};
  if (given(item.limitPercent)) {
    if (!isNumber(item.limitPercent, 0, 100) || item.limitPercent === 0) {
      return {error: `The limit of ${id} is not a part of it.`};
    }
    account.limitPercent = tenth(item.limitPercent);
  }
  if (item.wholeShares === true) {
    account.wholeShares = true;
  }
  const holdings = listFrom(item.holdings ?? [], 0, MAX_HOLDINGS, holdingFrom, `Send at most ${MAX_HOLDINGS} holdings of ${id}.`);
  if (holdings.error) {
    return {error: holdings.error};
  }
  return {account: {...account, holdings: holdings.list}};
}

/** One stock marked DIP BUY, checked: its price, tested cases, swings, group, score, the Watchlist AI's word, why left out, figures. */
function stockFrom(item) {
  const made = namedFrom(item);
  if (made.error) {
    return made;
  }
  const {symbol} = made.stock;
  const stock = {...made.stock};
  if (given(item.price)) {
    if (!isNumber(item.price, 0, 1e7) || item.price === 0) {
      return {error: `The price of ${symbol} is not dollars.`};
    }
    stock.price = Math.round(item.price * 100) / 100;
  }
  const cases = item.cases;
  // A typical case a page sends (one loaded before 2026-11-29) is let through and dropped: the AI is not told it.
  if (!isObject(cases) || !isNumber(cases.bad, 0, 100) || !isNumber(cases.good, -100, 1000)
    || (given(cases.typical) && !isNumber(cases.typical, -100, 1000))) {
    return {error: `The tested cases of ${symbol} are not percentages.`};
  }
  stock.cases = {bad: tenth(cases.bad), good: tenth(cases.good)};
  if (given(item.swings)) {
    if (!isNumber(item.swings, 0, 500)) {
      return {error: `The swings of ${symbol} are not a percentage.`};
    }
    stock.swings = tenth(item.swings);
  }
  if (typeof item.group === 'string' && GROUP.test(item.group)) {
    stock.group = item.group;
  }
  if (given(item.score)) {
    if (!isObject(item.score) || !SCORE_PARTS.every(part => isNumber(item.score[part], 0, 100))) {
      return {error: `The score of ${symbol} is not four figures from 0 to 100.`};
    }
    stock.score = Object.fromEntries(SCORE_PARTS.map(part => [part, tenth(item.score[part])]));
  }
  if (given(item.riskShare)) {
    if (!isNumber(item.riskShare, 0, 1)) {
      return {error: `The share of the risk of ${symbol} is not a part of it.`};
    }
    stock.riskShare = thousandth(item.riskShare);
  }
  const watch = watchFrom(item.watch);
  if (watch) {
    stock.watch = watch;
  }
  if (item.putBack === true) {
    stock.putBack = true;
  }
  if (given(item.reason)) {
    if (!REASONS.includes(item.reason)) {
      return {error: `Why ${symbol} was left out is not one this page sends.`};
    }
    stock.reason = item.reason;
  }
  const facts = factsFrom(item.facts);
  if (!facts) {
    return {error: `The figures of ${symbol} are not ones this page sends.`};
  }
  stock.facts = facts;
  return {stock};
}

/**
 * A request for the AI's move, checked: the id of the portfolio shown (where the answer is kept); 1 to 6 portfolios,
 * each by its id with its dollars; 1 to 25 stocks marked DIP BUY with every figure; the engine's move (each line a
 * portfolio sent and a stock sent, at most each portfolio's cash to use) and its mix in dollars when it buys something.
 * The request carries the move's fingerprint (`move`) besides.
 */
function moveRequestFrom(body) {
  if (!isObject(body) || typeof body.portfolio !== 'string' || !PORTFOLIO.test(body.portfolio)) {
    return {ok: false, error: 'Name the portfolio shown by its id.'};
  }
  if (!Array.isArray(body.accounts) || body.accounts.length < 1 || body.accounts.length > MAX_ACCOUNTS) {
    return {ok: false, error: `Send 1 to ${MAX_ACCOUNTS} portfolios.`};
  }
  const accounts = [];
  for (const item of body.accounts) {
    const made = accountFrom(item);
    if (made.error) {
      return {ok: false, error: made.error};
    }
    if (accounts.some(it => it.id === made.account.id)) {
      return {ok: false, error: `${made.account.id} is there twice.`};
    }
    accounts.push(made.account);
  }
  const stocks = listFrom(body.stocks, 1, MAX_STOCKS, stockFrom, `Send 1 to ${MAX_STOCKS} stocks.`);
  if (stocks.error) {
    return {ok: false, error: stocks.error};
  }
  if (!Array.isArray(body.lines) || body.lines.length > MAX_LINES) {
    return {ok: false, error: `Send the engine's move: at most ${MAX_LINES} lines.`};
  }
  const lines = [];
  for (const line of body.lines) {
    if (!isObject(line) || !accounts.some(a => a.id === line.account)) {
      return {ok: false, error: 'A line of the move is not one of the portfolios sent.'};
    }
    if (!stocks.list.some(s => s.symbol === line.symbol)) {
      return {ok: false, error: 'A line of the move is not one of the stocks sent.'};
    }
    if (!isNumber(line.amount, 0, MAX_DOLLARS)) {
      return {ok: false, error: `The amount of ${line.symbol} in ${line.account} is not dollars.`};
    }
    if (lines.some(l => l.account === line.account && l.symbol === line.symbol)) {
      return {ok: false, error: `${line.symbol} in ${line.account} is there twice.`};
    }
    lines.push({account: line.account, symbol: line.symbol, amount: dollars(line.amount)});
  }
  for (const a of accounts) {
    // A dollar more is let through: the page may round what it sends.
    if (lines.filter(l => l.account === a.id).reduce((sum, l) => sum + l.amount, 0) > a.cashToUse + 1) {
      return {ok: false, error: `The engine's move spends more than the cash to use of ${a.id}.`};
    }
  }
  const request = {portfolio: body.portfolio, accounts, stocks: stocks.list, lines};
  if (given(body.mix) || lines.length) {
    if (!isObject(body.mix) || !MOVE_MIX_PARTS.every(part => isNumber(body.mix[part], -MAX_DOLLARS, MAX_DOLLARS))) {
      return {ok: false, error: 'Send the move\'s mix in dollars: its bad and good case, and every pick at its bad case.'};
    }
    request.mix = Object.fromEntries(MOVE_MIX_PARTS.map(part => [part, dollars(body.mix[part])]));
  }
  return {ok: true, request: {...request, move: moveFingerprint(accounts, lines)}};
}

const pct = value => `${value}%`;
const signed = value => `${value > 0 ? '+' : ''}${value}%`;
const usd = value => `$${String(Math.round(Math.abs(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
const signedUsd = value => `${Math.round(value) < 0 ? '-' : '+'}${usd(value)}`;
const whole = value => String(Math.round(value));
const T = ' (T)';

/** Why the engine left a stock out, in the words the question uses. */
const REASON_WORDS = {
  score: 'scored below the last pick',
  group: 'would be one more stock of a group already picked (they moved closely together)',
  small: 'too small a part of the move to matter',
  owner: 'the owner left it out, so never buy it',
  ai: 'the Watchlist\'s AI does not say buy some',
  unasked: 'the Watchlist\'s AI was not asked about it in the past week',
  limit: 'every portfolio already holds as much of it as its limit for one stock allows',
  share: 'its amount was less than one share in a portfolio set to whole shares only',
};

const named = (it, withName) => withName ? `${it.name} (${it.symbol})` : it.symbol;
const figuresOf = (facts, upTo) => FIGURES.slice(0, upTo).map(say => say(facts)).filter(Boolean);

function accountLine(a, withNames) {
  const parts = [
    `worth ${usd(a.value)}`, `cash to use ${usd(a.cashToUse)}`, `loss budget for this purchase ${usd(a.lossBudget)}`,
    ...(a.limitPercent !== undefined ? [`most to lose on one stock ${pct(a.limitPercent)} of it`] : []),
    ...(a.wholeShares ? ['whole shares only'] : []),
  ];
  const holds = a.holdings.length
    ? `Holds: ${a.holdings.map(h => `${named(h, withNames)} ${pct(h.share)}`).join(', ')}.`
    : 'Holds no stocks yet.';
  return `- ${a.id}: ${parts.join('; ')}. ${holds}`;
}

function stockLine(s, lines, upTo, withName) {
  const swings = s.swings ?? s.facts.swings;
  const among = s.facts.swingGroup;
  const bought = lines.filter(l => l.symbol === s.symbol);
  const parts = [
    ...(s.price !== undefined ? [`price ${usd(s.price)}`] : []),
    `6-month cases bad ${signed(-s.cases.bad)}, good ${signed(s.cases.good)}${T}`,
    ...(swings !== undefined ? [`swings ${pct(swings)} a year${among ? `, ${among} among marked stocks${T}` : ''}`]
      : among ? [`swings ${among} among marked stocks${T}`] : []),
    ...(s.group ? [`group ${s.group}`] : []),
    ...(s.score ? [`score ${whole(s.score.total)} of 100 (fit ${whole(s.score.fit)}, tested ${whole(s.score.tested)}, context ${whole(s.score.context)})`] : []),
    ...(s.watch ? [watchLine(s)] : []),
    ...(s.putBack ? ['the owner put it back'] : []),
    ...bought.map(l => `the engine buys ${usd(l.amount)} in ${l.account}`),
    ...(s.reason ? [`left out: ${REASON_WORDS[s.reason]}`] : []),
    ...figuresOf(s.facts, upTo),
  ];
  return `- ${named(s, withName)}: ${parts.join('; ')}`;
}

const ASK = 'Conclude the move: weigh every figure, search the recent news for the companies you would buy, then say what to ' +
  'buy this week, in which portfolio and how much, each amount with its reason; or buy nothing.';

/**
 * The question about this week's buy, made as long as it may be: fewer figures for every stock alike, then the names of
 * the holdings left out, then those of the stocks left out of the engine's move, then every stock's, until it fits.
 */
function movePrompt(request, headline) {
  const {mix, lines} = request;
  const mixLine = mix && lines.length
    ? `The engine's move over half a year: bad case ${signedUsd(mix.bad)} (1 in 10 half-years would end worse; an estimate from each ` +
      `pick's tested bad case and how the picks moved together over the past year), good case ` +
      `${signedUsd(mix.good)} (1 in 10 would end better, by the same estimate), and ${signedUsd(mix.plainBad)}${T} if every pick hit ` +
      'its own tested bad case at once.'
    : 'The engine buys nothing this week.';
  const market = marketLine(request.stocks);
  const inMove = new Set(lines.map(l => l.symbol));
  const build = (upTo, holdingNames, leftOutNames, pickNames) => [
    LEGEND,
    ...(market ? [market] : []),
    ...(headline ? [`Tested, for every stock marked DIP BUY: ${headline}`] : []),
    'The portfolios counted, by their ids:',
    ...request.accounts.map(a => accountLine(a, holdingNames)),
    'The stocks marked DIP BUY by the page\'s tested rule, with every figure the page has:',
    ...request.stocks.map(s => stockLine(s, lines, upTo, inMove.has(s.symbol) ? pickNames : leftOutNames)),
    mixLine,
    ASK,
  ].join('\n');
  const tries = [];
  for (let upTo = FIGURES.length; upTo >= LEAST_FIGURES; upTo--) {
    tries.push([upTo, true, true, true]);
  }
  tries.push([LEAST_FIGURES, false, true, true], [LEAST_FIGURES, false, false, true], [LEAST_FIGURES, false, false, false]);
  let question = '';
  for (const [upTo, holdingNames, leftOutNames, pickNames] of tries) {
    question = build(upTo, holdingNames, leftOutNames, pickNames);
    if (question.length <= MAX_QUESTION) {
      break;
    }
  }
  return question;
}

/**
 * The move the page shows, from Claude's answer and the pages its searches returned: the idea; "BUY" or "NOTHING";
 * for "BUY", each amount the answer gave for a portfolio sent and a stock sent (never one the owner left out), once
 * each, in whole dollars, with its reason; at most 3 risks; the sources the searches returned. Amounts are not checked
 * here against the cash, the limit or the budget: the page's engine re-checks each and flags one that breaks a rule.
 * `no-answer` when the idea is missing, the decision is not one of the two, or "BUY" comes with no usable amount.
 */
function moveFrom(output, links, request, now) {
  if (!isObject(output)) {
    return {ok: false, reason: 'no-answer'};
  }
  const idea = sentence(output.idea, KEEP_IDEA_WORDS);
  if (!idea || !DECISIONS.includes(output.decision)) {
    return {ok: false, reason: 'no-answer'};
  }
  const portfolios = request.accounts.map(a => a.id);
  const buyable = request.stocks.filter(s => s.reason !== 'owner').map(s => s.symbol);
  const buys = [];
  if (output.decision === 'BUY') {
    for (const entry of Array.isArray(output.buys) ? output.buys : []) {
      if (buys.length >= MAX_BUYS) {
        break;
      }
      if (!isObject(entry) || !portfolios.includes(entry.portfolio) || !buyable.includes(entry.symbol) ||
        buys.some(b => b.portfolio === entry.portfolio && b.symbol === entry.symbol) || !isNumber(entry.amount, 1, MAX_DOLLARS)) {
        continue;
      }
      const why = sentence(entry.why, KEEP_WHY_WORDS);
      if (why) {
        buys.push({portfolio: entry.portfolio, symbol: entry.symbol, amount: dollars(entry.amount), why});
      }
    }
    if (!buys.length) {
      return {ok: false, reason: 'no-answer'};
    }
  }
  const watch = [];
  for (const text of Array.isArray(output.watch) ? output.watch : []) {
    if (watch.length >= MAX_WATCH) {
      break;
    }
    const risk = sentence(text, KEEP_WHY_WORDS);
    if (risk && !watch.includes(risk)) {
      watch.push(risk);
    }
  }
  return {
    ok: true,
    move: {
      asked: now.toISOString(), move: request.move, recipe: MOVE_RECIPE, decision: output.decision, idea, buys, watch,
      sources: returnedSources(output.sources, links),
    },
  };
}

module.exports = {
  buyMoveRecipe, DECISIONS, REASONS, MAX_QUESTION, MAX_ACCOUNTS, MAX_STOCKS, MAX_HOLDINGS, MAX_LINES, MAX_BUYS, MAX_WATCH,
  PORTFOLIO, MOVE_RECIPE, moveRequestFrom, movePrompt, moveFrom, moveFingerprint,
};
