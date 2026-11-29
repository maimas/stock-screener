import {Evaluation, InvestorId, Panel, Verdict} from './evaluators';
import {agreementOf, together, voicesOf} from './voices';

const e = (investor: InvestorId, verdict: Verdict) => ({investor, verdict}) as Evaluation;

function panel(v: Record<InvestorId, Verdict>): Panel {
  const evaluations = (Object.keys(v) as InvestorId[]).map(id => e(id, v[id]));
  return {evaluations, likes: 0, avoids: 0, unsure: 0, noView: 0, agreement: 'split'};
}

describe('Buffett & Munger as one voice', () => {
  it('likes a stock when either of them does, as test #11 defined it', () => {
    expect(together([e('buffett', 'likes'), e('munger', 'avoids')])).toBe('likes');
    expect(together([e('buffett', 'unsure'), e('munger', 'likes')])).toBe('likes');
  });

  it('avoids it when neither likes it and one avoids it', () => {
    expect(together([e('buffett', 'avoids'), e('munger', 'unsure')])).toBe('avoids');
  });

  it('has no view only when neither has one', () => {
    expect(together([e('buffett', 'no-view'), e('munger', 'no-view')])).toBe('no-view');
    expect(together([e('buffett', 'no-view'), e('munger', 'unsure')])).toBe('unsure');
  });

  it('makes four voices of the first five checklists', () => {
    const p = voicesOf(panel({graham: 'likes', buffett: 'likes', munger: 'likes', lynch: 'likes', ackman: 'avoids'}));
    expect(p.voices.map(v => v.def.name)).toEqual(['Graham', 'Buffett & Munger', 'Lynch', 'Ackman']);
    expect(p.likes).toBe(3);
    expect(p.avoids).toBe(1);
    expect(p.evaluations.length).toBe(5);
  });
});

describe('agreement among the voices', () => {
  it('needs 4 of 6 on one side and none on the other, and leans with 3', () => {
    expect(agreementOf(['likes', 'likes', 'likes', 'likes', 'unsure', 'no-view'])).toBe('agree-buy');
    expect(agreementOf(['likes', 'likes', 'likes', 'unsure', 'unsure', 'unsure'])).toBe('lean-buy');
    expect(agreementOf(['likes', 'likes', 'likes', 'likes', 'avoids', 'unsure'])).toBe('split');
  });

  it('needs 3 on one side and none on the other to agree', () => {
    expect(agreementOf(['likes', 'likes', 'likes', 'unsure'])).toBe('agree-buy');
    expect(agreementOf(['likes', 'likes', 'likes', 'avoids'])).toBe('split');
    expect(agreementOf(['avoids', 'avoids', 'avoids', 'avoids'])).toBe('agree-avoid');
  });

  it('leans with 2 on one side and none on the other', () => {
    expect(agreementOf(['likes', 'likes', 'unsure', 'unsure'])).toBe('lean-buy');
    expect(agreementOf(['avoids', 'avoids', 'unsure', 'no-view'])).toBe('lean-avoid');
  });

  it('has no view with fewer than 3 voices holding one', () => {
    expect(agreementOf(['likes', 'likes', 'no-view', 'no-view'])).toBe('no-view');
  });
});
