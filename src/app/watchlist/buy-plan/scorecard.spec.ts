import {scoreOf, ScoreInput, WEIGHTS} from './scorecard';

// The Buy Plan's scorecard: three parts from 0 to 100, each with the figures behind it, weighted Fit 45 / Tested 35 /
// Context 20 (no weighting was ever tested: the shadow books judge it). Made-up symbols.
describe('scoreOf', () => {
  const base: ScoreInput = {
    symbol: 'AAA', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 60, context: {}, ownedShare: 0,
  };

  describe('tested part', () => {
    it('rewards a milder tested bad case and a better typical one', () => {
      expect(scoreOf({...base, cases: {bad: 23, typical: 4.3, good: 41}}).tested).toBeCloseTo(100 - 27.6 + 8.6, 6);
      expect(scoreOf(base).tested).toBeCloseTo(100 - 49.2 + 4.8, 6);
    });

    it('takes 25 off a stock beyond what the tests saw, and says why', () => {
      const s = scoreOf({...base, beyondTests: true});
      expect(s.tested).toBeCloseTo(100 - 49.2 + 4.8 - 25, 6);
      expect(s.notes.tested).toContain('beyond what the tests saw');
      // The reason names the bad case; the typical one still counts in the score but is not shown (the owner, 2026-11-29: "worst and best case should be sufficient").
      expect(s.notes.tested.join(' ')).not.toMatch(/typical/i);
    });
  });

  describe('fit part', () => {
    it('is higher the less the stock moved with what is owned', () => {
      expect(scoreOf({...base, correlationWithOwned: 0.2}).fit).toBeCloseTo(80, 6);
      expect(scoreOf({...base, correlationWithOwned: 0.7}).fit).toBeCloseTo(30, 6);
      expect(scoreOf({...base, correlationWithOwned: -0.3}).fit).toBe(100);
    });

    // A review found "moved with what you own at 0.22" to be jargon: the note says it in words.
    it('says in words how closely the stock moved with what is owned', () => {
      const note = (r: number) => scoreOf({...base, correlationWithOwned: r}).notes.fit[0];
      expect(note(-0.3)).toBe('moved apart from what you own');
      expect(note(0.22)).toBe('moved little with what you own');
      expect(note(0.45)).toBe('moved partly with what you own');
      expect(note(0.7)).toBe('moved closely with what you own');
    });

    it('counts a stock with nothing owned to compare as half-way', () => {
      expect(scoreOf(base).fit).toBe(50);
    });

    it('takes 10 for every point of the portfolio over 5% already in the stock, through funds or directly', () => {
      const s = scoreOf({...base, correlationWithOwned: 0.2, ownedShare: 0.08});
      expect(s.fit).toBeCloseTo(80 - 30, 6);
      expect(s.notes.fit.join(' ')).toContain('8% of the portfolio already');
    });

    it('names where the share already owned was counted, when other portfolios count too', () => {
      const s = scoreOf({...base, ownedShare: 0.08, ownedWhere: 'the 3 portfolios counted'});
      expect(s.notes.fit.join(' ')).toContain('8% of the 3 portfolios counted already in it');
    });
  });

  describe('context part', () => {
    // "rating 1.4" alone did not say which end is good (a blind review, 2026-11-29).
    it('says which end of the analysts\' rating is the good one', () => {
      expect(scoreOf({...base, context: {rating: 1.4}}).notes.context).toContain('analysts rate it 1.4 (1 best, 5 worst)');
    });

    it('starts at 50 and adds analysts\' target and rating', () => {
      expect(scoreOf(base).context).toBe(50);
      expect(scoreOf({...base, context: {targetPercent: 60, rating: 1}}).context).toBeCloseTo(85, 6);
      expect(scoreOf({...base, context: {targetPercent: 30, rating: 3}}).context).toBeCloseTo(60, 6);
      expect(scoreOf({...base, context: {targetPercent: 200, rating: 5}}).context).toBeCloseTo(55, 6);
    });

    it('takes off for results within a week, high debt and losing money, and adds for margins above the industry', () => {
      const s = scoreOf({...base, losingMoney: true, context: {resultsInDays: 3, highDebt: true, marginsAboveIndustry: true}});
      expect(s.context).toBeCloseTo(50 - 15 - 10 - 10 + 5, 6);
      expect(s.notes.context).toEqual(jasmine.arrayContaining(['results in 3 days', 'high debt', 'losing money', 'margins above its industry']));
    });

    it('stays between 0 and 100', () => {
      const s = scoreOf({...base, losingMoney: true, context: {targetPercent: -50, rating: 5, resultsInDays: 1, highDebt: true}});
      expect(s.context).toBeGreaterThanOrEqual(0);
    });
  });

  it('weighs the parts Fit 45, Tested 35, Context 20 by default', () => {
    expect(WEIGHTS).toEqual({fit: 45, tested: 35, context: 20});
    const s = scoreOf({...base, correlationWithOwned: 0.4, context: {targetPercent: 30}});
    expect(s.total).toBeCloseTo((45 * s.fit + 35 * s.tested + 20 * s.context) / 100, 9);
  });
});
