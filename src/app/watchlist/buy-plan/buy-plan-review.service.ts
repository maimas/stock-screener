import {Injectable} from "@angular/core";
import {HttpClient, HttpErrorResponse} from "@angular/common/http";
import {catchError, concatMap, filter, map, Observable, of, take, takeWhile, timer} from "rxjs";
import type {PlanReview, ReviewAction} from "./review-view";
import {POLL_MS} from "../reading.service";
import {MAX_AI_POLLS} from "../portfolio-ai.service";

/** What asking for a review came to: started, another run is going, no Claude Code here, or refused. */
export type ReviewStep = 'asking' | 'busy' | 'not-installed' | 'failed';
/** Where the review of a plan stands, as the server says it. */
export type ReviewState = { state: 'none' | 'asking' | 'done' | 'failed', reason?: string, review?: PlanReview };

export const REVIEW_ROUTE = '/claude/buy-plan-review';
const STORE = 'watchlist';
const STATES = ['none', 'asking', 'done', 'failed'];
const ACTIONS: ReviewAction[] = ['KEEP', 'MORE', 'LESS', 'DROP'];

/**
 * The AI's review of the Buy plan (tools/claude/buy-plan-routes.js): asked with the plan, answered in the background
 * (it may take five minutes), and looked up by the portfolio's id and the plan's fingerprint.
 */
@Injectable({providedIn: 'root'})
export class BuyPlanReviewService {
  constructor(private readonly http: HttpClient) {
  }

  ask(body: Record<string, unknown>): Observable<ReviewStep> {
    return this.http.post<unknown>(REVIEW_ROUTE, body).pipe(
      map((said): ReviewStep => (said as any)?.store === STORE && (said as any).state === 'asking' ? 'asking' : 'failed'),
      catchError((error: HttpErrorResponse) => {
        const said = error.error as any;
        return of<ReviewStep>(said?.state === 'busy' ? 'busy' : said?.reason === 'not-installed' ? 'not-installed' : 'failed');
      }),
    );
  }

  /** The review of this plan, or nothing when the server does not answer or something else answers in its place. */
  look(portfolio: string, plan: string): Observable<ReviewState | undefined> {
    return this.http.get<unknown>(`${REVIEW_ROUTE}/${encodeURIComponent(portfolio)}?plan=${encodeURIComponent(plan)}`).pipe(
      map(body => stateOf(body)),
      catchError(() => of(undefined)),
    );
  }

  /** Where the review stands every two seconds, until it is no longer being asked; it gives up after twelve minutes. */
  follow(portfolio: string, plan: string): Observable<ReviewState> {
    return timer(POLL_MS, POLL_MS).pipe(
      take(MAX_AI_POLLS),
      concatMap(() => this.look(portfolio, plan)),
      filter((state): state is ReviewState => !!state),
      takeWhile(state => state.state === 'asking', true),
    );
  }
}

function stateOf(body: unknown): ReviewState | undefined {
  const it = body as any;
  if (it?.store !== STORE || !STATES.includes(it.state)) {
    return undefined;
  }
  const review = it.state === 'done' ? reviewOf(it.review) : undefined;
  if (it.state === 'done' && !review) {
    return {state: 'failed', reason: 'damaged'};
  }
  return {state: it.state, ...(typeof it.reason === 'string' ? {reason: it.reason} : {}), ...(review ? {review} : {})};
}

function reviewOf(x: any): PlanReview | undefined {
  if (!x || (x.verdict !== 'AGREE' && x.verdict !== 'ADJUST') || typeof x.summary !== 'string' || !Array.isArray(x.picks)) {
    return undefined;
  }
  const text = (s: unknown) => typeof s === 'string' ? s : '';
  return {
    asked: text(x.asked), plan: text(x.plan), verdict: x.verdict, summary: x.summary,
    picks: x.picks.filter((p: any) => typeof p?.symbol === 'string' && ACTIONS.includes(p.action))
      .map((p: any) => ({symbol: p.symbol, action: p.action, changePercent: Number.isFinite(p.changePercent) ? p.changePercent : 0, why: text(p.why)})),
    add: (Array.isArray(x.add) ? x.add : []).filter((a: any) => typeof a?.symbol === 'string').map((a: any) => ({symbol: a.symbol, why: text(a.why)})),
    watch: (Array.isArray(x.watch) ? x.watch : []).filter((w: unknown) => typeof w === 'string'),
    sources: (Array.isArray(x.sources) ? x.sources : []).filter((s: any) => typeof s?.url === 'string' && /^https:\/\//.test(s.url))
      .map((s: any) => ({title: text(s.title) || s.url, url: s.url})),
  };
}
