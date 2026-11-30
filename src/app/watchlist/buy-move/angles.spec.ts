import {againstOf, anglesOf, AngleSources} from './angles';
import type {StockCase} from '../case-against';

// Every angle on one pick of the move, each figure with what it rests on and its why. Made-up stock and figures.
describe('anglesOf', () => {
  const stockCase: StockCase = {
    swings: '85%', group: 'volatile', beyondTests: false, swingsTip: 'Volatile: swings 85% a year.', volatility: 85,
    against: [{tag: 'high debt', text: 'High debt: 2.4 times what belongs to the owners.'}],
    againstTip: 'High debt: 2.4 times what belongs to the owners.',
    facts: {
      dropped: {value: '−42%', tip: 'Below its high.'}, growing: {value: 'profit +21%'}, swings: {value: '85% a year · volatile'},
      bad: {value: '−41%'}, typical: {value: '+2.4%'}, good: {value: '+85%'},
      debt: {value: '2.4 times · high', against: true}, pe: {value: '32 · within its range'}, target: {value: '+53%'},
      rating: {value: '1.80'}, owners: {value: '16%'}, trend: {value: '−20% · average falling'}, results: {value: 'in 18 days'},
      keeps: {value: '61% · industry 48%'}, earns: {value: '22% · industry 15%'}, bigDay: {value: '−8.1% on Oct 30'},
    },
  };
  const stock = {
    quote: {symbol: 'AAA', price: 160, price52wLow: 120, price52wHigh: 275, peRatio: 32},
    equity: {analysis: {estimate: {meanEpsTarget: 8}}},
  } as any;
  const sources = (over: Partial<AngleSources> = {}): AngleSources => ({
    symbol: 'AAA', stock, stockCase, amount: 1_000, marked: true,
    fit: ['moved little with what you own (0.21)'], riskShare: 0.2,
    group: {letter: 'A', tip: 'Group A: over the past year it moved closely with BBB and CCC.'},
    watch: {word: 'BUY SOME', short: 'growing fast', day: '2026-11-27'},
    through: '$1,200 through FND', resultsInDays: 18, now: new Date('2026-11-29T12:00:00'),
    ...over,
  });

  it('puts each figure under what it rests on: Tested, Estimate, Context, AI', () => {
    const groups = anglesOf(sources());
    expect(groups.map(g => g.tag)).toEqual(['Tested', 'Estimate', 'Context', 'AI']);
    const labels = (tag: string) => groups.find(g => g.tag === tag)!.angles.map(a => a.label);
    // No "Typical" (the owner, 2026-11-29: "worst and best case should be sufficient").
    expect(labels('Tested')).toEqual(['Mark', 'Bad case', 'Good case', 'Swing class']);
    expect(labels('Estimate')).toEqual(['Moves with what you own', 'Group', 'Share of the risk']);
    expect(labels('Context')).toEqual([
      'Swings', 'Dropped', 'Growing', 'vs 200D', 'Past-year range', 'Analyst rating', 'Analyst target', 'Holders in profit',
      'P/E', 'Fwd P/E', 'Debt/equity', 'Next results', 'Why it dropped', 'Keeps of each sale', 'Earns on what it owns',
      'What you really own',
    ].filter(l => labels('Context').includes(l)));
    expect(labels('Context')).toContain('Fwd P/E');
    expect(labels('Context')).toContain('What you really own');
    expect(labels('AI')).toEqual(['Watchlist AI']);
  });

  it('gives every figure its why, and the tested cases in dollars at the amount bought', () => {
    const groups = anglesOf(sources());
    groups.forEach(g => g.angles.forEach(a => expect(a.why.length).withContext(a.label).toBeGreaterThan(10)));
    const bad = groups[0].angles.find(a => a.label === 'Bad case')!;
    expect(bad.value).toBe('−41% · −$410');
    expect(groups[2].angles.find(a => a.label === 'Past-year range')!.value).toBe('$120 – $275 · today $160');
    expect(groups[2].angles.find(a => a.label === 'Fwd P/E')!.value).toBe('20');
    expect(groups[3].angles[0].value).toBe('Buy some: growing fast (Nov 27)');
  });

  it('marks what speaks against the pick: the case\'s own facts, and results within three weeks as an event risk', () => {
    const context = anglesOf(sources())[2].angles;
    expect(context.find(a => a.label === 'Debt/equity')!.against).toBe(true);
    const results = context.find(a => a.label === 'Next results')!;
    expect(results.against).toBe(true);
    expect(results.why).toBe('Within 3 weeks, an event risk. Reports its results in 18 days: the price may swing, and the report will change the growth numbers this mark rests on.');
    expect(anglesOf(sources({resultsInDays: 30}))[2].angles.find(a => a.label === 'Next results')!.against).toBeFalsy();
  });

  it('adds the AI\'s reason for the pick in its move, when it gave one', () => {
    const ai = anglesOf(sources({ai: 'Keeps the move small while results are due.'})).find(g => g.tag === 'AI')!;
    expect(ai.angles.map(a => a.label)).toEqual(['Watchlist AI', 'The AI\'s move']);
  });
});

describe('againstOf', () => {
  it('names what speaks against a pick in a few words, with every sentence for the pointer', () => {
    const said = againstOf({
      stockCase: {against: [{tag: 'no profit', text: 'Not profitable.'}], beyondTests: true} as any, resultsInDays: 18,
    });
    expect(said.tags).toEqual(['no profit', 'beyond the tests', 'results in 18d']);
    expect(said.tip).toContain('Not profitable.');
    expect(said.tip).toContain('Reports its results in 18 days');
  });

  it('does not say results twice when the case already names them', () => {
    const said = againstOf({stockCase: {against: [{tag: 'results in 5d', text: 'Reports its results in 5 days.'}], beyondTests: false} as any, resultsInDays: 5});
    expect(said.tags).toEqual(['results in 5d']);
  });

  it('says nothing when nothing speaks against it', () => {
    expect(againstOf({stockCase: undefined, resultsInDays: undefined})).toEqual({tags: [], tip: ''});
  });
});
