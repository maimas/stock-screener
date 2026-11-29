import {findings} from './investor-evidence';

/** Made-up figures, so the wording is checked whatever the real tests found. */
const made = {
  agreement: {stocks: 100, from: '1995', to: '2025', buyPass: false, buyGap: -0.02, avoidPass: false, avoidGap: 0.1},
  qualityDips: {stocks: 50, pass: true, likedFellHard: 0.2, otherFellHard: 0.3, likedMean: 0.15, otherMean: 0.2},
  lynchAvoids: {stocks: 50, pass: false, gap: -0.01},
  copyFilings: {pass: false, buys: 40, meanExcess: -0.03, medianExcess: -0.05},
};

describe('what the investor tests found', () => {
  it('says what failed as failed, and what held as held', () => {
    const [agree, quality, lynch, copy] = findings(made);
    expect(agree.worked).toBeFalse();
    expect(agree.text).toContain('2 points a year worse');
    expect(agree.text).toContain('10 points a year better');
    expect(quality.worked).toBeTrue();
    expect(quality.text).toContain('20% of those');
    expect(quality.text).toContain('against 30% of the others');
    expect(quality.text).toContain('Safer, not richer');
    expect(lynch.title).toContain('no difference');
    expect(copy.text).toContain('5 points worse than the market');
  });

  it('reads the figures the tests recorded', () => {
    expect(findings().length).toBe(4);
  });
});
