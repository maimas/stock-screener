import {againstMarket, againstMarketFacts, againstMarketLines} from "./market-compare";
import {PositionView, viewOf} from "./positions";

const TODAY = '2026-11-21';
/** Where the market stands today. */
const MARKET_NOW = 520;

/** A holding: the shares, what was paid for one, today's price, the day it was bought and where the market stood then. */
function held(symbol: string, o: { shares: number, paid: number, price?: number, day?: string, marketThen?: number }): PositionView {
  const position = {symbol, shares: o.shares, price: o.paid, ...(o.day ? {day: o.day} : {})};
  return viewOf(position, {price: o.price, today: TODAY, indexThen: o.marketThen, indexNow: MARKET_NOW});
}

// AAA: $3,000 paid 100 days ago, worth $3,300 now (+$300). The market went from 500 to 520: +4%, +$120 on that money.
const AAA = held('AAA', {shares: 30, paid: 100, price: 110, day: '2026-08-13', marketThen: 500});
// BBB: $1,000 paid 20 days ago, worth $960 now (−$40). The market went from 650 to 520: −20%, −$200 on that money.
const BBB = held('BBB', {shares: 20, paid: 50, price: 48, day: '2026-11-01', marketThen: 650});
// Three that cannot be compared: no purchase day, no price today, bought before the market's prices on the page begin.
const UNDATED = held('CCC', {shares: 10, paid: 100, price: 150, marketThen: 500});
const UNPRICED = held('DDD', {shares: 10, paid: 100, day: '2026-08-13', marketThen: 500});
const TOO_OLD = held('EEE', {shares: 10, paid: 100, price: 150, day: '2024-08-13'});

/** One stock: $1,000 paid on that day at 100 a share, at `price` now; the market was at 500 then (+4% since). */
const one = (price: number, day = '2026-08-13') => held('AAA', {shares: 10, paid: 100, price, day, marketThen: 500});

describe('againstMarket (the same money in the market on the same days)', () => {
  it('adds up what each purchase would have made in the market, counted from its own day', () => {
    const it = againstMarket([AAA, BBB])!;
    expect([it.compared, it.held]).toEqual([2, 2]);
    expect(it.cost).toBe(4000);
    expect(it.gain).toBeCloseTo(260, 6);
    expect(it.gainPercent).toBeCloseTo(6.5, 6);
    expect(it.marketGain).toBeCloseTo(-80, 6);          // +120 and −200
    expect(it.marketPercent).toBeCloseTo(-2, 6);
    expect(it.ahead).toBeCloseTo(340, 6);
  });

  it('says how long the money has been in: the days of each purchase, weighted by what was paid', () => {
    expect(againstMarket([AAA, BBB])!.days).toBeCloseTo(80, 6);     // (3,000 x 100 + 1,000 x 20) / 4,000
  });

  it('leaves out a stock that cannot be compared, and counts like with like for the others', () => {
    const it = againstMarket([AAA, UNDATED, UNPRICED, BBB, TOO_OLD])!;
    expect([it.compared, it.held]).toEqual([2, 5]);
    expect(it.cost).toBe(4000);
    expect(it.gain).withContext('the result of the two that are compared, not of all five').toBeCloseTo(260, 6);
    expect(it.marketGain).toBeCloseTo(-80, 6);
  });

  it('has nothing to say while no stock can be compared', () => {
    expect(againstMarket([])).toBeUndefined();
    expect(againstMarket([UNDATED, UNPRICED, TOO_OLD])).toBeUndefined();
  });
});

describe('againstMarketLines (the line under the "What you own" headline)', () => {
  const lines = (...views: PositionView[]) => againstMarketLines(againstMarket(views));

  it('gives the market\'s result for the same money, in the headline\'s own format, and how far ahead the stocks are', () => {
    expect(lines(AAA, BBB)[0]).toBe('The same money in the market on the same days: −$80 (−2.0%). Your stocks are $340 ahead of it.');
  });

  it('says behind, or level, as plainly, and "your stock" for one', () => {
    expect(lines(one(100))[0]).toBe('The same money in the market on the same days: +$40 (+4.0%). Your stock is $40 behind it.');
    expect(lines(one(104))[0]).toBe('The same money in the market on the same days: +$40 (+4.0%). Your stock is level with it.');
    expect(lines(one(110))[0]).toBe('The same money in the market on the same days: +$40 (+4.0%). Your stock is $60 ahead of it.');
  });

  it('says that it is too early to mean much until the money has been in for the 6 months the tests looked at', () => {
    expect(lines(AAA, BBB)[1]).toBe('Too early to tell: on average this money has been in for 11 weeks. The tests looked at 6 months.');
    expect(lines(one(110, '2026-05-24')).length).withContext('181 days').toBe(2);
    expect(lines(one(110, '2026-05-23'))).withContext('182 days: 26 weeks')
      .toEqual(['The same money in the market on the same days: +$40 (+4.0%). Your stock is $60 ahead of it.']);
  });

  it('counts that time in days for the first two weeks and in whole weeks after', () => {
    const time = (day: string) => /for (.*)\. The tests/.exec(lines(one(110, day))[1])![1];
    expect(time('2026-11-21')).toBe('less than a day');
    expect(time('2026-11-20')).toBe('1 day');
    expect(time('2026-11-08')).toBe('13 days');
    expect(time('2026-11-07')).toBe('2 weeks');
    expect(time('2026-05-24')).toBe('25 weeks');
  });

  // The headline's "since bought" counts every stock with a price. When the market can be counted for fewer, the
  // line gives the result of those same stocks beside the market's: two figures that can be compared.
  it('gives the result of the stocks it counts when it cannot count them all, and says what the others lack', () => {
    expect(lines(AAA, UNDATED, UNPRICED, BBB, TOO_OLD)).toEqual([
      'For 2 of your 5 stocks: +$260 (+6.5%) since bought. The same money in the market on the same days: −$80 (−2.0%). ' +
      'Those 2 are $340 ahead of it.',
      'Left out: 3 with no price today, no purchase date, or bought over a year ago.',
      'Too early to tell: on average this money has been in for 11 weeks. The tests looked at 6 months.',
    ]);
    expect(lines(one(110), UNDATED).slice(0, 2)).toEqual([
      'For 1 of your 2 stocks: +$100 (+10.0%) since bought. The same money in the market on the same days: +$40 (+4.0%). ' +
      'That one is $60 ahead of it.',
      'Left out: 1 with no price today, no purchase date, or bought over a year ago.',
    ]);
  });

  it('says nothing while there is nothing to compare', () => {
    expect(againstMarketLines(undefined)).toEqual([]);
    expect(lines(UNDATED)).toEqual([]);
  });

  // The owner, of a box where these sentences stood as three paragraphs under the headline: "too much text and not
  // much signal". Beside the headline the comparison is figures with their names; a figure's sentence is where the
  // pointer rests on it, and the sentences stand with the explanations of the box.
  describe('againstMarketFacts (the same, as figures with their names)', () => {
    const facts = (...views: PositionView[]) => againstMarketFacts(againstMarket(views));

    it('gives how far the stocks are from the market, and how long the money has been in while that is under 6 months', () => {
      // The owner, 2026-11-29, of "Against the market $99.43 ahead" and "Money in for 5 days: too early to mean much":
      // "it's not clear what that is". The label says what the amount is; the time reuses the table's "Held".
      expect(facts(AAA, BBB)).toEqual([
        {
          label: 'Ahead of the market', value: '$340',
          tip: 'The same money in the market on the same days: −$80 (−2.0%). Your stocks are $340 ahead of it.',
        },
        {
          label: 'Held', value: '11 weeks: too early to tell',
          tip: 'Too early to tell: on average this money has been in for 11 weeks. The tests looked at 6 months.',
        },
      ]);
    });

    it('says behind, or level, as plainly, in whole dollars', () => {
      expect(facts(one(100)).map(it => [it.label, it.value])[0]).toEqual(['Behind the market', '$40']);
      expect(facts(one(104)).map(it => [it.label, it.value])[0]).toEqual(['Level with the market', 'so far']);
      expect(facts(one(110)).map(it => [it.label, it.value])[0]).toEqual(['Ahead of the market', '$60']);
      // Cents are noise beside a headline in dollars ("$99.43 ahead"); the sentence under the pointer keeps them.
      const cents = facts(one(109.4321))[0];
      expect([cents.label, cents.value]).toEqual(['Ahead of the market', '$54']);
      expect(cents.tip).toContain('$54.32 ahead of it');
    });

    it('names how many stocks the figure is about when it cannot count them all, and keeps who is left out in its sentence', () => {
      const [against] = facts(AAA, UNDATED, UNPRICED, BBB, TOO_OLD);
      expect([against.label, against.value]).toEqual(['Ahead of the market, 2 of 5 stocks', '$340']);
      expect(against.tip).toBe(
        'For 2 of your 5 stocks: +$260 (+6.5%) since bought. The same money in the market on the same days: −$80 (−2.0%). ' +
        'Those 2 are $340 ahead of it. Left out: 3 with no price today, no purchase date, or bought over a year ago.');
    });

    it('has no figure about the time once the money has been in for the 6 months the tests looked at', () => {
      expect(facts(one(110, '2026-05-23')).map(it => it.label)).toEqual(['Ahead of the market']);
    });

    it('has nothing while there is nothing to compare', () => {
      expect(againstMarketFacts(undefined)).toEqual([]);
      expect(facts(UNDATED)).toEqual([]);
    });
  });

  // Dividends on both sides once the market's are known: the issue nicus90/stock-screener#4. Made-up amounts.
  describe('with dividends', () => {
    /** AAA again, with 1.00 a share in dividends (+$30) and the market's 5.00 a share (+1% of 500, +$30 on that money). */
    const paid = (symbol = 'AAA', how: 'paid' | 'estimated' = 'paid', marketHow: 'paid' | 'estimated' = 'paid') => {
      const position = {symbol, shares: 30, price: 100, day: '2026-08-13'};
      return viewOf(position, {
        price: 110, today: TODAY, indexThen: 500, indexNow: MARKET_NOW,
        dividends: {perShare: 1, how}, indexDividends: {perShare: 5, how: marketHow},
      });
    };

    it('adds each side\'s dividends to its result, and says so', () => {
      const it = againstMarket([paid()])!;
      expect(it.withDividends).toBeTrue();
      expect(it.dividends).toBeCloseTo(30, 6);
      expect(it.gain).toBeCloseTo(330, 6);                // +$300 in price, +$30 in dividends
      expect(it.marketGain).toBeCloseTo(150, 6);          // +4% and +1% of $3,000
      expect(it.ahead).toBeCloseTo(180, 6);
      expect(lines(paid())[0]).toBe('The same money in the market on the same days, with dividends: +$150 (+5.0%). Your stock is $180 ahead of it.');
    });

    it('says the result of the stocks it counts with their dividends, when it cannot count them all', () => {
      expect(lines(paid(), UNDATED)[0]).toBe('For 1 of your 2 stocks: +$330 (+11.0%) since bought, with dividends. ' +
        'The same money in the market on the same days, with dividends: +$150 (+5.0%). That one is $180 ahead of it.');
    });

    it('names the stocks whose dividends were estimated from the yield, and says when the market\'s were', () => {
      expect(lines(paid('AAA', 'estimated'), paid('BBB', 'estimated'))[1]).toBe('Dividends estimated from the yield for AAA and BBB: their payments did not load.');
      expect(lines(paid('AAA', 'paid', 'estimated'))[1]).toBe('The market\'s dividends are estimated from its yield: they did not load.');
      expect(lines(paid()).length).withContext('nothing estimated: only the time').toBe(2);
    });

    it('says in the figure\'s tip how dividends were counted', () => {
      expect(againstMarketFacts(againstMarket([paid()]))[0].tip).toBe('The same money in the market on the same days, with dividends: +$150 (+5.0%). ' +
        'Your stock is $180 ahead of it. Dividends count on both sides, as cash on the day each was paid.');
    });

    it('counts them on neither side while one holding has no figure of the market\'s', () => {
      const it = againstMarket([paid(), BBB])!;
      expect(it.withDividends).toBeFalse();
      expect(it.gain).toBeCloseTo(260, 6);
      expect(lines(paid(), BBB)[0]).not.toContain('dividends');
    });
  });

  it('keeps to everyday words and short sentences, and states the difference without judging it', () => {
    const withDividends = (symbol: string) => viewOf({symbol, shares: 30, price: 100, day: '2026-08-13'}, {
      price: 110, today: TODAY, indexThen: 500, indexNow: MARKET_NOW, dividends: {perShare: 1, how: 'estimated'}, indexDividends: {perShare: 5, how: 'estimated'},
    });
    [...lines(AAA, BBB), ...lines(AAA, UNDATED, UNPRICED, BBB, TOO_OLD), ...lines(one(100)), ...lines(one(110), UNDATED),
      ...lines(withDividends('AAA'), withDividends('BBB'), UNDATED)].forEach(line => {
      expect(line).withContext(line).not.toMatch(/S&P|index|benchmark|position|beat|underperform|outperform|return/i);
      line.split(/(?<=\.) /).forEach(sentence => expect(sentence.length).withContext(sentence).toBeLessThanOrEqual(80));
    });
  });
});
