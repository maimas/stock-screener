import {Panel, Verdict} from './evaluators';
import {AnyInvestorId} from './evaluators-more';

/**
 * What kind of bet a stock is, read from where the investors disagree. A way to read the panel, not a tested
 * signal: the page says so. (A free look on #10's data, 2026-11-29, agreed with the wording: the growth bets swung
 * the most both ways, the safety bets the least. It was not pre-registered, so no number of it is quoted.)
 *
 * Kept apart from evaluators.ts on purpose: that file is fixed by the pre-registered tests.
 */
export type BetKind = { id: 'growth' | 'safety' | 'quality-growth' | 'cheap' | 'turnaround' | 'leader', label: string, text: string };

export const BET_KINDS: BetKind[] = [
  {
    id: 'growth', label: 'Growth bet',
    text: 'Lynch likes the growth for the price, but Buffett & Munger don\'t see a steady, safe business. Expect bigger swings, both ways.',
  },
  {
    id: 'safety', label: 'Safety bet',
    text: 'Buffett & Munger see a steady business, but Lynch finds it expensive for its growth. Expect smaller swings and slower gains.',
  },
  {
    id: 'quality-growth', label: 'Quality and growth',
    text: 'Buffett & Munger see a steady business, and Lynch likes the growth for the price. Swings in between.',
  },
  {
    id: 'cheap', label: 'Cheap, not great',
    text: 'Graham finds it cheap on the numbers, but Buffett & Munger don\'t see a great business. It can stay cheap.',
  },
  {
    id: 'turnaround', label: 'Turnaround',
    text: 'Piotroski sees the business getting better year on year, but Buffett & Munger don\'t see a steady business yet. '
      + 'If the recovery holds, it can pay well; if it stalls, it is still a weak business.',
  },
  {
    id: 'leader', label: 'Strong leader',
    text: 'O\'Neil sees profits speeding up and the price near its high. Stocks like this can keep running, '
      + 'and they can drop fast when the growth slows.',
  },
];

/** Every kind of bet the panel shows, most telling first; empty when there is no telling disagreement. */
export function betKindsOf(panel: Panel): BetKind[] {
  const v = (id: AnyInvestorId): Verdict | undefined => panel.evaluations.find(e => e.investor === id)?.verdict;
  const quality = v('buffett') === 'likes' || v('munger') === 'likes';
  const notQuality = !quality && (v('buffett') === 'avoids' || v('munger') === 'avoids');
  const kind = (id: BetKind['id']) => BET_KINDS.find(k => k.id === id)!;
  const kinds: BetKind[] = [];
  if (v('lynch') === 'likes' && notQuality) kinds.push(kind('growth'));
  else if (quality && v('lynch') === 'avoids') kinds.push(kind('safety'));
  else if (quality && v('lynch') === 'likes') kinds.push(kind('quality-growth'));
  else if (v('graham') === 'likes' && notQuality) kinds.push(kind('cheap'));
  if (v('piotroski') === 'likes' && notQuality) kinds.push(kind('turnaround'));
  if (v('oneil') === 'likes') kinds.push(kind('leader'));
  return kinds;
}
