import {Stock} from '../api/microsoft-money.service';
import {Agreement, Evaluation, Panel, panelOf, Verdict} from './evaluators';
import {AnyInvestorId, moreEvaluationsOf} from './evaluators-more';

/**
 * The page's six voices: Graham, Buffett & Munger as one, Lynch, Ackman, and (added 2026-11-29, untested)
 * O'Neil and Piotroski from evaluators-more.ts.
 *
 * Buffett and Munger were partners and their checklists mostly measure the same thing (a steady, high-return
 * business), so counting them apart gave that one idea two votes. Together they "like" a stock when EITHER of them
 * does: the definition pre-registered #11 tested ("Buffett or Munger likes"), so the tested finding about dips
 * applies to this voice as it stands. They "avoid" it when neither likes it and at least one avoids it.
 *
 * The five checklists themselves are unchanged (evaluators.ts is fixed by the tests #10-#13); this only regroups
 * their verdicts. Agreement among the voices is untested in this form: #10 tested the five apart. A free look on
 * #10's data (2026-11-29) found the same as #10 for four voices: agreement to buy did not beat the other stocks.
 */
export type VoiceId = 'graham' | 'buffett-munger' | 'lynch' | 'ackman' | 'oneil' | 'piotroski';
export type VoiceDef = { id: VoiceId, name: string, members: AnyInvestorId[] };

export const VOICES: VoiceDef[] = [
  {id: 'graham', name: 'Graham', members: ['graham']},
  {id: 'buffett-munger', name: 'Buffett & Munger', members: ['buffett', 'munger']},
  {id: 'lynch', name: 'Lynch', members: ['lynch']},
  {id: 'ackman', name: 'Ackman', members: ['ackman']},
  {id: 'oneil', name: 'O\'Neil', members: ['oneil']},
  {id: 'piotroski', name: 'Piotroski', members: ['piotroski']},
];

export type Voice = { def: VoiceDef, verdict: Verdict, parts: Evaluation[] };

/** All the checklists' evaluations, plus the voices and their agreement. */
export type VoicePanel = Omit<Panel, 'agreement'> & { voices: Voice[], agreement: Agreement };

export function together(parts: Evaluation[]): Verdict {
  const verdicts = parts.map(p => p.verdict);
  if (verdicts.includes('likes')) return 'likes';
  if (verdicts.includes('avoids')) return 'avoids';
  if (verdicts.every(v => v === 'no-view')) return 'no-view';
  return 'unsure';
}

/** How many voices on one side make agreement: 3 of 4, 4 of 6 (60%, rounded up). A lean is one fewer. */
export const agreeAt = (voices: number) => Math.ceil(voices * 0.6);

/**
 * Agreement among the voices: at least `agreeAt` on one side and none on the other is agreement; one fewer and none
 * on the other is a lean; anything else is a split. With fewer than 3 voices holding a view, there is no view.
 */
export function agreementOf(verdicts: Verdict[]): Agreement {
  const likes = verdicts.filter(v => v === 'likes').length, avoids = verdicts.filter(v => v === 'avoids').length;
  const agree = agreeAt(verdicts.length);
  if (verdicts.filter(v => v !== 'no-view').length < 3) return 'no-view';
  if (likes >= agree && avoids === 0) return 'agree-buy';
  if (avoids >= agree && likes === 0) return 'agree-avoid';
  if (likes >= agree - 1 && avoids === 0) return 'lean-buy';
  if (avoids >= agree - 1 && likes === 0) return 'lean-avoid';
  return 'split';
}

/** The voices of the given checklists' evaluations; a voice none of whose checklists was evaluated is left out. */
export function voicesOf(panel: Panel, defs: VoiceDef[] = VOICES): VoicePanel {
  const voices = defs.filter(def => def.members.some(id => panel.evaluations.some(e => e.investor === id))).map(def => {
    const parts = def.members.map(id => panel.evaluations.find(e => e.investor === id)).filter((e): e is Evaluation => !!e);
    return {def, verdict: together(parts), parts};
  });
  const count = (v: Verdict) => voices.filter(x => x.verdict === v).length;
  return {
    evaluations: panel.evaluations, voices,
    likes: count('likes'), avoids: count('avoids'), unsure: count('unsure'), noView: count('no-view'),
    agreement: agreementOf(voices.map(v => v.verdict)),
  };
}

export function voicePanelOf(stock: Stock, now: Date = new Date()): VoicePanel {
  const panel = panelOf(stock);
  return voicesOf({...panel, evaluations: [...panel.evaluations, ...moreEvaluationsOf(stock, now)]});
}
