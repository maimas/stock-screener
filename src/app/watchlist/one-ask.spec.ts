import {ASK_BOTH, ASK_HOLDINGS, AskState, oneAsk} from './one-ask';

describe('oneAsk: one "Ask the AI" for the buy and the holdings', () => {
  const yes: AskState = {can: true, busy: false, why: ''};
  const no = (why: string): AskState => ({can: false, busy: false, why});

  it('asks both when both can be asked', () => {
    expect(oneAsk(yes, yes)).toEqual(jasmine.objectContaining({can: true, busy: false, move: true, stands: true, label: ASK_BOTH}));
  });

  it('asks only about the holdings once the buy is answered, and its label says so', () => {
    const ask = oneAsk(no('already answered for this buy'), yes);
    expect(ask).toEqual(jasmine.objectContaining({can: true, move: false, stands: true, label: ASK_HOLDINGS}));
    expect(ask.tip).toContain('The buy: already answered for this buy.');
  });

  it('asks only the buy for a portfolio that holds nothing', () => {
    expect(oneAsk(yes, no('this portfolio holds nothing'))).toEqual(jasmine.objectContaining({can: true, move: true, stands: false, label: ASK_BOTH}));
  });

  it('cannot be asked, with both reasons at the pointer, when neither can', () => {
    const ask = oneAsk(no('already answered for this buy'), no('this portfolio holds nothing'));
    expect(ask.can).toBeFalse();
    expect(ask.move || ask.stands).toBeFalse();
    expect(ask.tip).toContain('already answered for this buy');
    expect(ask.tip).toContain('this portfolio holds nothing');
  });

  it('is busy while either answers, and a click then asks neither again', () => {
    const ask = oneAsk({...yes, busy: true}, yes);
    expect(ask.busy).toBeTrue();
    expect(ask.move || ask.stands).toBeFalse();
  });

  it('says what a click costs, and that the answer is not tested', () => {
    const tip = oneAsk(yes, yes).tip;
    expect(tip).toContain('$3');
    expect(tip).toContain('20 cents');
    expect(tip).toContain('Not tested');
    expect(oneAsk(no(''), yes).tip).not.toContain('$3');
  });
});
