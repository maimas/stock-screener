/**
 * The AI's reviews of the Buy plan, as the server kept them (`buy-plan-reviews`, tools/claude/buy-plan-review.js).
 * The page no longer asks for them: "This week's buy" (buy-move/) replaced the Buy plan box on 2026-11-29, with an AI
 * move of its own. The shadow books still apply the reviews kept from before to each week's plan, as the rule "ai"
 * (tools/shadow/record-week.js loads this file). No Angular.
 */
import {BuyPlan} from './buy-plan';

export type ReviewAction = 'KEEP' | 'MORE' | 'LESS' | 'DROP';

/** A review as the server keeps it (`buy-plan-reviews`). */
export type PlanReview = {
  asked: string
  /** The fingerprint of the plan it reviewed. */
  plan: string
  verdict: 'AGREE' | 'ADJUST'
  summary: string
  picks: { symbol: string, action: ReviewAction, changePercent: number, why: string }[]
  add: { symbol: string, why: string }[]
  watch: string[]
  sources: { title: string, url: string }[]
};

/** The plan's amounts with the AI's changes: MORE and LESS by their percent, DROP to nothing; a pick it skipped stays. */
export function aiAmountsOf(plan: BuyPlan, review: PlanReview): Record<string, number> {
  const said = new Map(review.picks.map(p => [p.symbol, p]));
  return Object.fromEntries(plan.picks.map(p => {
    const s = said.get(p.symbol);
    if (!s || s.action === 'KEEP') {
      return [p.symbol, p.amount];
    }
    return [p.symbol, s.action === 'DROP' ? 0 : Math.max(0, Math.round(p.amount * (1 + s.changePercent / 100)))];
  }));
}
