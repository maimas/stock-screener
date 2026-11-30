import {makeStock, NOW} from "./testing/fixtures";
import {
  newestReading, oldReadingNote, parseAiState, portfolioAsked, readingIsOld,
  standsFacts, Reading, MixReading, aiFailureText, askedOn, ASK_STANDS_TIP, heldCellOf, heldRank,
  heldTally, HELD_COLUMN_HELP,
} from "./portfolio-ai";
import {NO_GROUPS, TiedGroups} from "./tied-groups";
import {Stock} from "../api/microsoft-money.service";

/** Daily closes that follow a repeating cycle of returns: two stocks on the same cycle move as one. */
function path(cycle: number[], start = 100, returns = 252): number[] {
  const closes = [start];
  for (let i = 0; i < returns; i++) {
    closes.push(closes[closes.length - 1] * (1 + cycle[i % cycle.length]));
  }
  return closes;
}
const A = [0.02, 0.02, -0.02, -0.02], B = [0.02, -0.02, 0.02, -0.02];

const reading = (o: Partial<Reading> = {}): Reading => ({
  asked: '2026-11-21T10:00:00.000Z', holdings: ['AAA', 'BBB'], candidates: ['CCC', 'DDD'],
  stands: {leans: 'Chip makers', lacks: 'Anything defensive', why: 'Two of three holdings move with chips.'},
  rows: {
    CCC: {word: 'ADD', short: 'Fills the gap', why: 'A utility that moves on its own.'},
    DDD: {word: 'SKIP', short: 'Same bet as AAA', why: 'It moves with AAA almost day for day.'},
  },
  sources: [], ...o,
});
const mix = (o: Partial<MixReading> = {}): MixReading => ({
  asked: '2026-11-21T11:00:00.000Z', symbols: ['CCC', 'DDD'], holdings: ['AAA', 'BBB'], first: 'CCC',
  short: 'Adds what you lack', why: 'CCC moves apart from what you hold; DDD repeats AAA.', sources: [], ...o,
});

describe('portfolio-ai', () => {
  describe('what the AI is told about the portfolio', () => {
    const stocks = new Map<string, Stock>([
      ['AAA', makeStock({symbol: 'AAA', sector: 'Technology', closes: path(A)})],
      ['BBB', makeStock({symbol: 'BBB', sector: 'Utilities', closes: path(B)})],
    ]);
    const tied: TiedGroups = {groups: [{letter: 'A', index: 0, symbols: ['AAA', 'ZZZ'], level: 0.8, sector: ''} as any], alone: [], unknown: []};

    it('says each holding as a share of what the portfolio is worth, never in dollars, and the cash as a share', () => {
      const asked = portfolioAsked({
        portfolio: 'p1', held: [{symbol: 'AAA', value: 6000, gainPercent: 12.345}, {symbol: 'BBB', value: 2000, gainPercent: -3}],
        worth: 10000, cash: 2000, limitPercent: 10, bets: 1.84, stocks, tied, now: NOW, context: {},
      });
      expect(asked.portfolio).toBe('p1');
      expect(asked.cashShare).toBe(20);
      expect(asked.limitPercent).toBe(10);
      expect(asked.bets).toBe(1.8);
      expect(asked.holdings.map(it => [it.symbol, it.share, it.gain])).toEqual([['AAA', 60, 12.3], ['BBB', 20, -3]]);
      expect(asked.holdings[0].sector).toBe('Technology');
      expect(asked.holdings[0].group).toBe('A');
      expect(asked.holdings[1].group).toBeUndefined();
      expect(asked.holdings[0].facts).toEqual(jasmine.any(Object));
      // Nothing in it is a dollar amount: no value, no cost, no cash in dollars.
      expect(JSON.stringify(asked)).not.toMatch(/6000|2000|10000/);
    });

    it('leaves out a holding without a price or a Stock, and says no cash share while the worth is unknown', () => {
      const asked = portfolioAsked({
        portfolio: 'p1', held: [{symbol: 'AAA', value: undefined}, {symbol: 'NOPE', value: 500}],
        worth: undefined, cash: 100, stocks, tied: NO_GROUPS, now: NOW, context: {},
      });
      expect(asked.holdings).toEqual([]);
      expect(asked.cashShare).toBe(0);
    });

  });

  describe('what the server keeps', () => {
    it('reads the readings and mixes kept by portfolio and day, and passes over what is not one', () => {
      const state = parseAiState({
        readings: {p1: {'2026-11-20': reading({asked: '2026-11-20T10:00:00.000Z'}), '2026-11-21': reading(), bad: {x: 1}}, p2: 'nonsense'},
        mixes: {p1: {'2026-11-21': [mix(), {first: 'X'}]}},
        asking: {portfolio: 'p1', kind: 'mix', symbols: ['CCC', 'DDD']},
        failed: {p2: {kind: 'stands', reason: 'not-installed'}},
      });
      expect(Object.keys(state.readings['p1'])).toEqual(['2026-11-20', '2026-11-21']);
      expect(state.readings['p2']).toBeUndefined();
      expect(state.mixes['p1']['2026-11-21'].length).toBe(1);
      expect(state.asking).toEqual({portfolio: 'p1', kind: 'mix', symbols: ['CCC', 'DDD']});
      expect(state.failed['p2']).toEqual({kind: 'stands', reason: 'not-installed'});
      expect(newestReading(state, 'p1')!.asked).toBe('2026-11-21T10:00:00.000Z');
      expect(newestReading(state, 'p3')).toBeUndefined();
    });

    it('drops a reading whose row word is not one of the three', () => {
      const state = parseAiState({readings: {p1: {'2026-11-21': reading({rows: {CCC: {word: 'BUY', short: 'x', why: 'y'}} as any})}}});
      expect(newestReading(state, 'p1')!.rows).toEqual({});
    });

    // The owner (2026-11-29) found "the typical one" made no sense, and then met it again in an AI's answer: the AIs
    // were told a typical case and wrote about it. A kept answer that speaks of one is not shown; "typically" is a
    // different word and stays.
    it('passes over a reading that speaks of a typical result, which the page no longer shows', () => {
      const typical = 'Bad case -23%, typical +4.3%.';
      const state = parseAiState({
        readings: {
          p1: {
            '2026-11-19': reading({asked: '2026-11-19T10:00:00.000Z', stands: {leans: 'Chips', lacks: 'Utilities', why: 'It typically moves with chips.'}}),
            '2026-11-21': reading({stands: {leans: 'Chip makers', lacks: 'Anything defensive', why: `The TYPICAL case: ${typical}`}}),
          },
          p2: {'2026-11-21': reading({held: {AAA: {word: 'FINE', short: 'Does its part', why: typical}}})},
        },
      });
      expect(newestReading(state, 'p1')!.asked).withContext('the newest reading that does not').toBe('2026-11-19T10:00:00.000Z');
      expect(newestReading(state, 'p2')).withContext('its word on a stock held').toBeUndefined();
    });
  });

  describe('what the page shows', () => {

    it('the portfolio as it stands: what it leans on and what it lacks, each with the sentence', () => {
      expect(standsFacts(reading())).toEqual([
        {label: 'Leans on', value: 'Chip makers', tip: 'Two of three holdings move with chips.'},
        {label: 'Lacks', value: 'Anything defensive', tip: 'Two of three holdings move with chips.'},
      ]);
    });

    it('a reading asked when the portfolio held other stocks says so', () => {
      expect(readingIsOld(reading(), ['BBB', 'AAA'])).toBeFalse();
      expect(readingIsOld(reading(), ['AAA'])).toBeTrue();
      expect(readingIsOld(reading(), ['AAA', 'BBB', 'NEW'])).toBeTrue();
    });

    // A review read "asked when it held other stocks" where only prices had failed: a stock without a price is not
    // sent, and the reading had been asked without it.
    it('names a stock held that the AI was not told of, and says "other stocks" when one it was told of is gone', () => {
      expect(oldReadingNote(reading(), ['BBB', 'AAA'])).toBe('');
      expect(oldReadingNote(reading(), ['AAA', 'BBB', 'NEW'])).toBe('asked without NEW');
      expect(oldReadingNote(reading(), ['AAA', 'BBB', 'ZZZ', 'NEW'])).toBe('asked without NEW, ZZZ');
      expect(oldReadingNote(reading(), ['AAA', 'BBB', 'C1', 'C2', 'C3', 'C4'])).toBe('asked without 4 of its stocks');
      expect(oldReadingNote(reading(), ['AAA'])).toBe('asked when it held other stocks');
      expect(oldReadingNote(reading(), ['AAA', 'NEW'])).withContext('one sold, one new').toBe('asked when it held other stocks');
    });

    // The owner, 2026-11-29: the portfolio section "needs to be AI native". The same run says a word on each stock
    // held, in the table of "What you own"; never a word of the tested plan (KEEP, NO OPINION) and never "sell".
    describe('its word on each stock held', () => {
      const withHeld = reading({held: {
        AAA: {word: 'WATCH', short: 'Watch: results in two days', why: 'Its results are due Dec 1.'},
        BBB: {word: 'FINE', short: 'Moves apart from AAA', why: 'It balances the chip makers.'},
        GONE: {word: 'RETHINK', short: 'Sold since', why: 'Not held now.'},
      }});

      it('is read from what the server keeps; a word that is not one of the three is passed over', () => {
        const state = parseAiState({readings: {p1: {'2026-11-21': {...withHeld, held: {...withHeld.held, BBB: {word: 'KEEP', short: 'x', why: 'y'}}}}}});
        const kept = newestReading(state, 'p1')!;
        expect(Object.keys(kept.held!)).toEqual(['AAA', 'GONE']);
        expect(kept.held!['AAA']).toEqual({word: 'WATCH', short: 'Watch: results in two days', why: 'Its results are due Dec 1.'});
      });

      it('a reading kept before it was asked for has none', () => {
        const kept = newestReading(parseAiState({readings: {p1: {'2026-11-21': reading()}}}), 'p1')!;
        expect(kept.held).toEqual({});
        expect(heldCellOf(kept, 'AAA')).toBeUndefined();
        expect(heldTally(kept, ['AAA', 'BBB'])).toBe('');
      });

      it('a row: the AI\'s word in plain case, its few words without the word, the sentence at the pointer', () => {
        expect(heldCellOf(withHeld, 'AAA')).toEqual({word: 'AI: watch', short: 'results in two days', said: 'Watch: results in two days', tip: 'Its results are due Dec 1.'});
        expect(heldCellOf(withHeld, 'BBB')!.word).toBe('AI: fine');
        expect(heldCellOf(withHeld, 'CCC')).toBeUndefined();
        expect(heldCellOf(undefined, 'AAA')).toBeUndefined();
        const words = (['FINE', 'WATCH', 'RETHINK'] as const).map(word => heldCellOf(reading({held: {AAA: {word, short: 'x', why: 'y'}}}), 'AAA')!.word);
        expect(words).toEqual(['AI: fine', 'AI: watch', 'AI: rethink']);
        expect(words.some(word => /keep|sell|opinion|buy/i.test(word))).withContext('no word of the tested plan').toBeFalse();
      });

      it('counts its words on the stocks held now, the ones that ask for attention first', () => {
        expect(heldTally(withHeld, ['AAA', 'BBB'])).toBe('1 watch · 1 fine');
        expect(heldTally(withHeld, ['AAA', 'BBB', 'GONE'])).toBe('1 rethink · 1 watch · 1 fine');
        expect(heldTally(reading({held: {AAA: {word: 'FINE', short: 'x', why: 'y'}, BBB: {word: 'FINE', short: 'x', why: 'y'}}}), ['AAA', 'BBB'])).toBe('2 fine');
        expect(heldRank(withHeld, 'GONE')).toBeGreaterThan(heldRank(withHeld, 'AAA')!);
        expect(heldRank(withHeld, 'AAA')).toBeGreaterThan(heldRank(withHeld, 'BBB')!);
        expect(heldRank(withHeld, 'CCC')).toBeUndefined();
      });

      it('its column says it is the AI\'s and not tested, and what the words are', () => {
        expect(HELD_COLUMN_HELP).toContain('fine, watch or rethink');
        expect(HELD_COLUMN_HELP).toContain('Not tested');
        expect(HELD_COLUMN_HELP.split(/\s+/).length).toBeLessThanOrEqual(50);
        expect(ASK_STANDS_TIP).toContain('each stock you hold');
        expect(ASK_STANDS_TIP.split(/\s+/).length).toBeLessThanOrEqual(50);
      });
    });

    it('says the day it was asked', () => {
      expect(askedOn('2026-11-21T10:00:00.000Z')).toBe('Nov 21');
    });

    it('says why the AI could not be asked, in words', () => {
      expect(aiFailureText('busy')).toContain('busy');
      expect(aiFailureText('not-installed')).toContain('Claude Code');
      expect(aiFailureText('anything else')).toBe('The AI could not answer. Try again.');
    });
  });
});
