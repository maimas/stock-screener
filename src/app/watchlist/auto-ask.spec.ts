import {
  askedToday, AUTO_COUNTS_KEY, AutoAskInput, autoAskOf, AutoCounts, counted, loadCounts, MOST_A_DAY, moveKeyOf, saveCounts, standsKeyOf, StepsAsked,
  stepsAskedOf,
} from "./auto-ask";
import {OneAsk} from "./one-ask";
import {Reading} from "./portfolio-ai";

/** Made-up stocks and figures only: this repository is public. */
const reading = (more: Partial<Reading> = {}): Reading => ({
  asked: '2026-11-29T17:12:00.000Z', holdings: ['AAA', 'BBB'], candidates: [],
  stands: {leans: 'One bet', lacks: 'Defence', why: 'It leans on one bet.'}, rows: {},
  held: {AAA: {word: 'WATCH', short: 'Over the limit', why: 'It is over the limit.'}, BBB: {word: 'FINE', short: 'Steady', why: 'It is steady.'}},
  sources: [], ...more,
});
const ask = (more: Partial<OneAsk> = {}): OneAsk => ({can: true, busy: false, label: 'Ask the AI', tip: '', move: true, stands: true, ...more});
const NONE: AutoCounts = {day: '', counts: {}};
const input = (more: Partial<AutoAskInput> = {}): AutoAskInput => ({
  on: true, inSight: true, ready: true, ask: ask(), portfolio: 'p1', standsKey: 'stands:p1:x', moveKey: 'move:p1:y',
  tried: new Set<string>(), counts: NONE, today: '2026-11-29', ...more,
});

describe('the page asks the AI by itself', () => {
  it('wants a reading of what is held when there is none, when it is of another day, or of other stocks', () => {
    const base = {portfolio: 'p1', today: '2026-11-29', held: ['BBB', 'AAA'], steps: {} as StepsAsked};
    expect(standsKeyOf(base)).toBe('stands:p1:2026-11-29:AAA,BBB:');
    expect(standsKeyOf({...base, reading: reading(), readingDay: '2026-11-29'})).toBeUndefined();
    expect(standsKeyOf({...base, reading: reading(), readingDay: '2026-11-28'})).toBe('stands:p1:2026-11-29:AAA,BBB:');
    expect(standsKeyOf({...base, held: ['AAA', 'BBB', 'CCC'], reading: reading(), readingDay: '2026-11-29'}))
      .toBe('stands:p1:2026-11-29:AAA,BBB,CCC:');
    expect(standsKeyOf({...base, held: []})).toBeUndefined();
  });

  it('wants a reading again once the plan\'s steps are not the ones the AI was asked with', () => {
    const steps: StepsAsked = {AAA: 'SELL SOME'};
    const base = {portfolio: 'p1', today: '2026-11-29', held: ['AAA', 'BBB'], steps, readingDay: '2026-11-29'};
    // Kept before the steps were sent, or asked while the plan said nothing of AAA: not the question of today.
    expect(standsKeyOf({...base, reading: reading()})).toBe('stands:p1:2026-11-29:AAA,BBB:AAA=SELL SOME');
    expect(standsKeyOf({...base, reading: reading({steps: {}})})).toBe('stands:p1:2026-11-29:AAA,BBB:AAA=SELL SOME');
    // Asked with the same step: current, whether or not the AI said anything of the step. Asking again would cost
    // another question and likely say nothing again (a review, 2026-11-30: it was asked on every change of the page).
    expect(standsKeyOf({...base, reading: reading({steps})})).toBeUndefined();
    // The step is another one by now (26 weeks have passed, and the stock is no longer over the limit).
    expect(standsKeyOf({...base, steps: {AAA: 'YOUR CALL'}, reading: reading({steps})})).toBe('stands:p1:2026-11-29:AAA,BBB:AAA=YOUR CALL');
    expect(standsKeyOf({...base, steps: {}, reading: reading({steps})})).toBe('stands:p1:2026-11-29:AAA,BBB:');
  });

  it('takes as the steps asked only the ones that ask for something', () => {
    const plans: Record<string, 'SELL SOME' | 'YOUR CALL' | 'KEEP' | 'NO OPINION'> = {AAA: 'SELL SOME', BBB: 'KEEP', CCC: 'YOUR CALL', DDD: 'NO OPINION'};
    expect(stepsAskedOf(['AAA', 'BBB', 'CCC', 'DDD', 'EEE'], symbol => plans[symbol])).toEqual({AAA: 'SELL SOME', CCC: 'YOUR CALL'});
  });

  it('names a buy by the portfolio shown and the buy\'s fingerprint', () => {
    expect(moveKeyOf('p1', 'p1=60|p1:AAA')).toBe('move:p1:p1=60|p1:AAA');
    expect(moveKeyOf('p1', undefined)).toBeUndefined();
  });

  it('asks what is wanted and can be asked, once', () => {
    expect(autoAskOf(input())).toEqual({stands: true, move: true});
    expect(autoAskOf(input({standsKey: undefined}))).toEqual({stands: false, move: true});
    expect(autoAskOf(input({moveKey: undefined}))).toEqual({stands: true, move: false});
    expect(autoAskOf(input({ask: ask({stands: false})}))).toEqual({stands: false, move: true});
    expect(autoAskOf(input({tried: new Set(['stands:p1:x', 'move:p1:y'])}))).toEqual({stands: false, move: false});
    expect(autoAskOf(input({tried: new Set(['move:p1:y'])}))).toEqual({stands: true, move: false});
  });

  it('asks nothing while it is off, the view is out of sight, prices are arriving or the AI is answering', () => {
    for (const off of [{on: false}, {inSight: false}, {ready: false}, {ask: ask({busy: true})}, {portfolio: ''}]) {
      expect(autoAskOf(input(off))).toEqual({stands: false, move: false});
    }
  });

  it('asks each question about a portfolio at most three times a day by itself', () => {
    expect(MOST_A_DAY).toBe(3);
    let counts = NONE;
    for (let n = 0; n < MOST_A_DAY; n++) {
      expect(autoAskOf(input({counts})).move).toBeTrue();
      counts = counted(counts, '2026-11-29', 'move', 'p1');
    }
    expect(autoAskOf(input({counts}))).toEqual({stands: true, move: false});
    expect(askedToday(counts, '2026-11-29', 'move', 'p1')).toBe(3);
    // Another portfolio, and another day, start from nothing.
    expect(autoAskOf(input({counts, portfolio: 'p2'})).move).toBeTrue();
    expect(autoAskOf(input({counts, today: '2026-11-30'})).move).toBeTrue();
    expect(counted(counts, '2026-11-30', 'stands', 'p1')).toEqual({day: '2026-11-30', counts: {'stands:p1': 1}});
    // A question that was not taken (the AI was busy) is taken off again, never under nothing.
    expect(counted(counted(NONE, '2026-11-29', 'move', 'p1'), '2026-11-29', 'move', 'p1', -1).counts['move:p1']).toBe(0);
    expect(counted(NONE, '2026-11-29', 'move', 'p1', -1).counts['move:p1']).toBe(0);
  });

  it('keeps the day\'s counts in the browser, and starts from nothing where they cannot be read', () => {
    const kept = new Map<string, string>();
    const storage = {getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value)};
    expect(loadCounts(storage)).toEqual(NONE);
    saveCounts(storage, counted(NONE, '2026-11-29', 'stands', 'p1'));
    expect(loadCounts(storage)).toEqual({day: '2026-11-29', counts: {'stands:p1': 1}});
    kept.set(AUTO_COUNTS_KEY, '{"day": 7, "counts": []}');
    expect(loadCounts(storage)).toEqual(NONE);
    kept.set(AUTO_COUNTS_KEY, 'not json');
    expect(loadCounts(storage)).toEqual(NONE);
    kept.set(AUTO_COUNTS_KEY, '{"day": "2026-11-29", "counts": {"move:p1": 2, "odd": "x", "low": -1}}');
    expect(loadCounts(storage)).toEqual({day: '2026-11-29', counts: {'move:p1': 2}});
    expect(loadCounts(undefined)).toEqual(NONE);
    expect(() => saveCounts({getItem: () => null, setItem: () => { throw new Error('full'); }}, NONE)).not.toThrow();
  });
});
