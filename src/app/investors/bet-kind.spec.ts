import {Evaluation, Panel, Verdict} from './evaluators';
import {AnyInvestorId} from './evaluators-more';
import {betKindsOf} from './bet-kind';

const betKindOf = (p: Panel) => betKindsOf(p)[0];

function panel(verdicts: Partial<Record<AnyInvestorId, Verdict>>): Panel {
  const ids: AnyInvestorId[] = ['graham', 'buffett', 'munger', 'lynch', 'ackman', 'oneil', 'piotroski'];
  const evaluations = ids.map(investor => ({investor, verdict: verdicts[investor] ?? 'unsure'}) as Evaluation);
  return {evaluations, likes: 0, avoids: 0, unsure: 0, noView: 0, agreement: 'split'};
}

describe('what kind of bet their disagreement shows', () => {
  it('reads Lynch liking what Buffett and Munger avoid as a growth bet', () => {
    expect(betKindOf(panel({lynch: 'likes', buffett: 'avoids', munger: 'avoids'}))?.id).toBe('growth');
  });

  it('reads Buffett or Munger liking what Lynch avoids as a safety bet', () => {
    expect(betKindOf(panel({munger: 'likes', lynch: 'avoids'}))?.id).toBe('safety');
  });

  it('reads both liking it as quality and growth', () => {
    expect(betKindOf(panel({buffett: 'likes', lynch: 'likes'}))?.id).toBe('quality-growth');
  });

  it('reads Graham liking what Buffett and Munger avoid as cheap, not great', () => {
    expect(betKindOf(panel({graham: 'likes', buffett: 'avoids'}))?.id).toBe('cheap');
  });

  it('reads Piotroski liking what Buffett and Munger avoid as a turnaround', () => {
    expect(betKindsOf(panel({piotroski: 'likes', buffett: 'avoids', munger: 'avoids'})).map(k => k.id)).toEqual(['turnaround']);
    expect(betKindsOf(panel({piotroski: 'likes', buffett: 'likes'})).map(k => k.id)).toEqual([]);
  });

  it('reads O\'Neil liking it as a strong leader, next to any other reading', () => {
    expect(betKindsOf(panel({oneil: 'likes'})).map(k => k.id)).toEqual(['leader']);
    expect(betKindsOf(panel({oneil: 'likes', buffett: 'likes', lynch: 'likes'})).map(k => k.id)).toEqual(['quality-growth', 'leader']);
  });

  it('says nothing when there is no telling disagreement', () => {
    expect(betKindsOf(panel({}))).toEqual([]);
    expect(betKindsOf(panel({lynch: 'likes'}))).toEqual([]);
  });
});
