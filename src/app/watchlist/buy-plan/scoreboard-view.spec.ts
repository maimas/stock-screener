import {scoreboardOf, SHADOW_STATUS_KEY} from './scoreboard-view';

// The "Rule scoreboard": how each way of buying did in the shadow books, as the recorder last scored them (its
// status under `shadow-status`). Too early until 8 weeks are scored at 26 weeks. Made-up figures.
describe('scoreboardOf', () => {
  const early = {
    ranAt: '2026-12-07T21:40:00.000Z', ok: true, day: '2026-12-07', added: 6, batches: 12,
    scoreboard: [
      {rule: 'buy-plan', batches: 2, scored: 0, tooEarly: true, interim: 1},
      {rule: 'ai', batches: 0, scored: 0, tooEarly: true, interim: 0},
      {rule: 'ai-move', batches: 1, scored: 0, tooEarly: true, interim: 0},
      {rule: 'app-split', batches: 2, scored: 0, tooEarly: true, interim: 1},
      {rule: 'equal', batches: 2, scored: 0, tooEarly: true, interim: 1},
      {rule: 'by-swings', batches: 2, scored: 0, tooEarly: true, interim: 1},
      {rule: 'one-bet', batches: 2, scored: 0, tooEarly: true, interim: 1},
      {rule: 'market', batches: 2, scored: 0, tooEarly: true, interim: 1},
    ],
  };

  it('reads the recorder\'s status key', () => {
    expect(SHADOW_STATUS_KEY).toBe('shadow-status');
  });

  it('names each rule as the box does, and says "too early" in place of figures', () => {
    const view = scoreboardOf(early)!;
    expect(view.rows.map(r => r.name)).toEqual(['Buy plan', 'The AI\'s amounts', 'The AI\'s move', 'App\'s split', 'Equal dollars', 'By own swings', 'One bet per group', 'The market fund']);
    const plan = view.rows[0];
    expect(plan.weeks).toBe('2');
    expect(plan.scored).toBe('0');
    expect(plan.average).toBe('too early');
    expect(plan.tooEarly).toBeTrue();
    expect(view.note).toBe('Too early: a week is judged 26 weeks after it was bought, and a rule\'s figures count from 8 judged weeks.');
    expect(view.since).toBe('2026-12-07');
  });

  it('gives the figures once a rule has 8 weeks scored', () => {
    const later = {...early, scoreboard: [{
      rule: 'buy-plan', batches: 30, scored: 9, tooEarly: false, interim: 0,
      averagePercent: 6.24, typicalPercent: 5.5, oneInTenPercent: -8.04, worstFallPercent: -14, lostShare: 0.2222, gapToMarketPercent: -1.36,
    }]};
    const row = scoreboardOf(later)!.rows[0];
    expect(row).toEqual(jasmine.objectContaining({
      average: '+6.2%', oneInTen: '−8.0%', lost: '22%', market: '−1.4 pts', tooEarly: false,
    }));
    // No "Typical" column (the owner, 2026-11-29: "worst and best case should be sufficient").
    expect(Object.keys(row)).not.toContain('typical');
  });

  it('shows nothing until the recorder has kept a scoreboard', () => {
    expect(scoreboardOf(undefined)).toBeUndefined();
    expect(scoreboardOf({ok: false, message: 'x'})).toBeUndefined();
    expect(scoreboardOf({ok: true, scoreboard: 'not a list'})).toBeUndefined();
  });
});
