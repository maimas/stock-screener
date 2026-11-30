import {buildMove, MoveAccount, MoveInput} from './move';
import {PlanCandidate} from '../buy-plan/buy-plan';
import {Stock} from '../../api/microsoft-money.service';
import {aiAmountsOf, aiLineOf, AiMove, aiMoveRequestOf, moveFingerprintOf, otherMoveText} from './move-ai';

// The AI's buy move, on the page's side. Made-up portfolios, symbols, prices and amounts.
describe('the AI\'s buy move', () => {
  const volatile = {bad: 41, typical: 2.4, good: 85};
  const calm = {bad: 23, typical: 4.3, good: 41};
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: calm, volatility: 30, context: {}, watch: {word: 'BUY SOME', short: '', day: '2026-11-28', place: 1}},
    {symbol: 'BBB', cases: volatile, volatility: 61, tied: 'A', context: {}, watch: {word: 'BUY SOME', short: '', day: '2026-11-28'}},
    {symbol: 'CCC', cases: volatile, volatility: 70, tied: 'A', context: {}, watch: {word: 'WAIT', short: '', day: '2026-11-28'}},
  ];
  const one: MoveAccount = {id: 'p1', name: 'First', value: 60_000, cashToUse: 14_049.6, budgetPercent: 5, limitPercent: 10, held: {FND: 40_000}};
  const two: MoveAccount = {id: 'p2', name: 'Second', value: 30_000, cashToUse: 9_000, budgetPercent: 5, limitPercent: 10, wholeShares: true, held: {}};
  const input = (over: Partial<MoveInput> = {}): MoveInput => ({
    accounts: [one, two], candidates, holdings: [{symbol: 'FND', value: 40_000}], correlation: () => 0.3, owned: () => 0,
    prices: {AAA: 50, BBB: 120, CCC: 30}, ...over,
  });
  const stock = (symbol: string): Stock => ({symbol, quote: {price: 50, displayName: `${symbol} Corp`}} as unknown as Stock);
  const stocks = new Map(['AAA', 'BBB', 'CCC'].map(s => [s, stock(s)]));
  const names = {FND: 'FND Index Fund', AAA: 'AAA Holdings'};
  const NOW = new Date(2026, 10, 29, 12);
  const answer = (over: Partial<AiMove> = {}): AiMove => ({
    asked: '2026-11-29T15:10:00.000Z', move: 'x', decision: 'BUY',
    idea: 'Buy the calm one now. Keep cash for the rest after results.',
    buys: [{portfolio: 'p1', symbol: 'AAA', amount: 3000, why: 'Its tested bad case is the smallest.'}],
    watch: ['BBB reports in nine days.'], sources: [{title: 'Example news', url: 'https://news.example.com/a'}], ...over,
  });

  it('asks with every portfolio by its id, never its name, with its cash, loss budget, limit, whole shares and holdings', () => {
    const it = input();
    const move = buildMove(it);
    const made = aiMoveRequestOf(move, it, {shown: 'p1', stocks, names, now: NOW})!;
    expect(JSON.stringify(made.body)).not.toMatch(/First|Second/);
    const accounts = made.body['accounts'] as any[];
    expect(accounts).toEqual([
      {id: 'p1', value: 60_000, cashToUse: 14_050, lossBudget: 3_000, limitPercent: 10, holdings: [{symbol: 'FND', name: 'FND Index Fund', share: 66.7}]},
      {id: 'p2', value: 30_000, cashToUse: 9_000, lossBudget: 1_500, limitPercent: 10, wholeShares: true, holdings: []},
    ]);
    expect(made.body['portfolio']).toBe('p1');
  });

  // What a portfolio bought this week takes its bad case from the loss budget: the AI is told what is left.
  it('tells the AI the loss budget left after the buys of this week', () => {
    const base = input();
    const it = {...base, accounts: [base.accounts[0], {...base.accounts[1], bought: [{symbol: 'ZZZ', amount: 1_000, badPercent: 41}]}]};
    const made = aiMoveRequestOf(buildMove(it), it, {shown: 'p1', stocks, names, now: NOW})!;
    expect((made.body['accounts'] as any[])[1].lossBudget).toBe(1_500 - 410);
  });

  it('asks with every stock marked DIP BUY and every figure, the engine\'s lines and its mix', () => {
    const it = input({leaveOut: ['CCC']});
    const move = buildMove(it);
    const made = aiMoveRequestOf(move, it, {shown: 'p1', stocks, names, now: NOW})!;
    const sent = made.body['stocks'] as any[];
    expect(sent.map(s => s.symbol).sort()).toEqual(['AAA', 'BBB', 'CCC']);
    const aaa = sent.find(s => s.symbol === 'AAA');
    expect(aaa.name).toBe('AAA Holdings');
    expect(aaa.cases).toEqual({bad: calm.bad, good: calm.good});
    expect(aaa.swings).toBe(30);
    expect(aaa.price).toBe(50);
    expect(aaa.watch).toEqual({word: 'BUY SOME', place: 1});
    expect(aaa.facts.mark).toBeDefined('the figures of its details, as the Watchlist\'s AI is given them');
    expect(Object.keys(aaa.score).sort()).toEqual(['context', 'fit', 'tested', 'total']);
    expect(sent.find(s => s.symbol === 'CCC').reason).toBe('owner');
    const lines = made.body['lines'] as any[];
    const engine = move.accounts.flatMap(a => a.lines.map(l => ({account: a.id, symbol: l.symbol, amount: Math.round(l.amount)})));
    expect(lines).toEqual(engine);
    // The bad and good case only, of each stock and of the move (the owner, 2026-11-29: "worst and best case should be
    // sufficient"): the AI cannot write about a typical case it is not told.
    expect(Object.keys(made.body['mix'] as object).sort()).toEqual(['bad', 'good', 'plainBad']);
    sent.forEach(s => expect(Object.keys(s.cases).sort()).toEqual(['bad', 'good']));
    expect(made.fingerprint).toBe(moveFingerprintOf(accounts(made.body), lines));
  });

  const accounts = (body: Record<string, unknown>) => body['accounts'] as { id: string, cashToUse: number }[];

  it('names a move as the server does: each portfolio\'s cash in hundreds, then the engine\'s picks by portfolio and symbol', () => {
    const cash = [{id: 'p2', cashToUse: 1549}, {id: 'p1', cashToUse: 6000}];
    expect(moveFingerprintOf(cash, [{account: 'p2', symbol: 'DDD'}, {account: 'p1', symbol: 'CCC'}, {account: 'p1', symbol: 'AB.C'}]))
      .toBe('p1=60,p2=15|p1:AB.C|p1:CCC|p2:DDD');
    expect(moveFingerprintOf(cash, [])).toBe('p1=60,p2=15|none');
  });

  it('asks nothing while no portfolio has cash to use', () => {
    const it = input({accounts: [{...one, cashToUse: 0}, {...two, cashToUse: 0}]});
    expect(aiMoveRequestOf(buildMove(it), it, {shown: 'p1', stocks, names, now: NOW})).toBeUndefined();
  });

  it('the AI\'s amounts are its buys; "buy nothing" is none', () => {
    expect(aiAmountsOf(answer())).toEqual([{account: 'p1', symbol: 'AAA', amount: 3000}]);
    expect(aiAmountsOf(answer({decision: 'NOTHING', buys: []}))).toEqual([]);
  });

  it('the AI\'s line: its idea with what could go wrong, or where its answer stands', () => {
    const done = aiLineOf(answer(), undefined);
    expect(done.text).toBe('Buy the calm one now. Keep cash for the rest after results. What could go wrong: BBB reports in nine days.');
    expect(done.asked).toBe('Asked Nov 29');
    expect(done.sources).toEqual([{title: 'Example news', url: 'https://news.example.com/a'}]);
    expect(done.canAsk).toBe(false);
    expect(aiLineOf(undefined, undefined)).toEqual(jasmine.objectContaining({text: 'The AI has not decided this week\'s buy yet.', canAsk: true}));
    expect(aiLineOf(undefined, 'asking').text).toBe('The AI is deciding this week\'s buy: it can take seven minutes.');
    expect(aiLineOf(undefined, 'asking').canAsk).toBe(false);
    expect(aiLineOf(undefined, 'busy').text).toMatch(/one question at a time/);
    expect(aiLineOf(undefined, 'not-installed').canAsk).toBe(false);
    expect(aiLineOf(undefined, 'failed', 'timeout').text).toBe('The AI took too long and was stopped. Ask again.');
  });

  it('the other move, in a line: what the engine or the AI would buy instead', () => {
    const it = input();
    const engine = buildMove(it);
    expect(otherMoveText(engine, 'The engine\'s split')).toMatch(/^The engine's split: buy \$[\d,]+ in First( and Second)? · keep \$[\d,]+ as cash$/);
    expect(otherMoveText({...engine, nothing: 'These amounts buy nothing.'}, 'The AI\'s move')).toBe('The AI\'s move: buy nothing this week');
  });
});
