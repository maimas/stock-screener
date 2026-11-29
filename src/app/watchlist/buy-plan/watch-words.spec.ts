import {View, ViewsState} from '../claude-view';
import {TiedGroups} from '../tied-groups';
import {WATCH_DAYS, watchWordsOf} from './watch-words';

// What the Watchlist's AI said, as the Buy plan reads it. Made-up symbols.
describe('watchWordsOf', () => {
  const view = (word: View['view'], short: string, day = '2026-11-28'): View =>
    ({view: word, short, why: `${short}.`, sources: [], asked: `${day}T10:00:00.000Z`, day});
  const tied: TiedGroups = {groups: [{letter: 'A', index: 0, symbols: ['AAA', 'BBB', 'CCC'], level: 0.7, sector: ''}], alone: ['DDD'], unknown: []};
  const state: ViewsState = {
    views: {
      AAA: view('BUY SOME', 'Strong orders'), BBB: view('BUY SOME', 'Growing fast'), CCC: view('WAIT', 'Wait for results first'),
      DDD: view('AVOID', 'Losing money'), OLD: view('BUY SOME', 'Cheap', '2026-11-10'),
    },
    history: {}, failed: {},
    picks: [{
      day: '2026-11-28', letter: 'A', first: 'BBB', why: 'Best orders', ordered: true, members: ['AAA', 'BBB', 'CCC'],
      order: [{symbol: 'BBB', why: 'Best orders'}, {symbol: 'AAA', why: 'Cheaper'}], asked: '2026-11-28T11:00:00.000Z',
    }],
  };

  it('gives each candidate the Watchlist AI asked about in the past week its word, its few words and its day', () => {
    const words = watchWordsOf(state, '2026-11-29', tied, ['AAA', 'DDD', 'OLD', 'NEW']);
    expect(Object.keys(words).sort()).toEqual(['AAA', 'DDD']);
    expect(words['DDD']).toEqual({word: 'AVOID', short: 'Losing money', day: '2026-11-28'});
    // A view older than a week does not count, as the Watchlist shows it "from" its day.
    expect(WATCH_DAYS).toBe(7);
    expect(watchWordsOf(state, '2026-11-17', tied, ['OLD'])['OLD']).toBeDefined();
    expect(watchWordsOf(state, '2026-11-18', tied, ['OLD'])['OLD']).toBeUndefined();
  });

  it('says the few words as the Watchlist\'s column does, without the word in front', () => {
    expect(watchWordsOf(state, '2026-11-29', tied, ['CCC'])['CCC'].short).toBe('for results first');
  });

  it('gives a stock its place in the AI\'s order within its group today, 0 when compared and left out', () => {
    const words = watchWordsOf(state, '2026-11-29', tied, ['AAA', 'BBB', 'CCC']);
    expect(words['BBB']).toEqual(jasmine.objectContaining({place: 1, of: 'A'}));
    expect(words['AAA']).toEqual(jasmine.objectContaining({place: 2, of: 'A'}));
    expect(words['CCC']).toEqual(jasmine.objectContaining({place: 0, of: 'A'}));
    // In no group today: no place.
    expect(watchWordsOf(state, '2026-11-29', {groups: [], alone: [], unknown: []}, ['BBB'])['BBB'].place).toBeUndefined();
  });
});
