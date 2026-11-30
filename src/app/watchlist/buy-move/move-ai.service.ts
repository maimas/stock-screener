import {Injectable} from "@angular/core";
import {HttpClient, HttpErrorResponse} from "@angular/common/http";
import {catchError, concatMap, filter, map, Observable, of, take, takeWhile, timer} from "rxjs";
import type {AiMove, AiStep} from "./move-ai";
import {POLL_MS} from "../reading.service";
import {MAX_AI_POLLS} from "../portfolio-ai.service";

/** Where the AI's move stands, as the server says it. */
export type AiMoveState = { state: 'none' | 'asking' | 'done' | 'failed', reason?: string, answer?: AiMove };

export const MOVE_AI_ROUTE = '/claude/buy-move';
const STORE = 'watchlist';
const STATES = ['none', 'asking', 'done', 'failed'];

/**
 * The AI's buy move (tools/claude/buy-move-routes.js): asked with every portfolio counted and the engine's move,
 * answered in the background (it may take seven minutes), and looked up by the portfolio shown and the move's
 * fingerprint.
 */
@Injectable({providedIn: 'root'})
export class MoveAiService {
  constructor(private readonly http: HttpClient) {
  }

  ask(body: Record<string, unknown>): Observable<AiStep> {
    return this.http.post<unknown>(MOVE_AI_ROUTE, body).pipe(
      map((said): AiStep => (said as any)?.store === STORE && (said as any).state === 'asking' ? 'asking' : 'failed'),
      catchError((error: HttpErrorResponse) => {
        const said = error.error as any;
        return of<AiStep>(said?.state === 'busy' ? 'busy' : said?.reason === 'not-installed' ? 'not-installed' : 'failed');
      }),
    );
  }

  /** The AI's move for this one, or nothing when the server does not answer or something else answers in its place. */
  look(portfolio: string, move: string): Observable<AiMoveState | undefined> {
    return this.http.get<unknown>(`${MOVE_AI_ROUTE}/${encodeURIComponent(portfolio)}?move=${encodeURIComponent(move)}`).pipe(
      map(body => stateOf(body)),
      catchError(() => of(undefined)),
    );
  }

  /** Where the AI's move stands every two seconds, until it is no longer being asked; it gives up after twelve minutes. */
  follow(portfolio: string, move: string): Observable<AiMoveState> {
    return timer(POLL_MS, POLL_MS).pipe(
      take(MAX_AI_POLLS),
      concatMap(() => this.look(portfolio, move)),
      filter((state): state is AiMoveState => !!state),
      takeWhile(state => state.state === 'asking', true),
    );
  }
}

function stateOf(body: unknown): AiMoveState | undefined {
  const it = body as any;
  if (it?.store !== STORE || !STATES.includes(it.state)) {
    return undefined;
  }
  const answer = it.answer !== undefined ? answerOf(it.answer) : undefined;
  if (it.state === 'done' && !answer) {
    return {state: 'failed', reason: 'damaged'};
  }
  return {state: it.state, ...(typeof it.reason === 'string' ? {reason: it.reason} : {}), ...(answer ? {answer} : {})};
}

function answerOf(x: any): AiMove | undefined {
  if (!x || (x.decision !== 'BUY' && x.decision !== 'NOTHING') || typeof x.idea !== 'string' || !x.idea) {
    return undefined;
  }
  const text = (s: unknown) => typeof s === 'string' ? s : '';
  const buys = (Array.isArray(x.buys) ? x.buys : [])
    .filter((b: any) => typeof b?.portfolio === 'string' && typeof b.symbol === 'string' && Number.isFinite(b.amount) && b.amount > 0)
    .map((b: any) => ({portfolio: b.portfolio, symbol: b.symbol, amount: Math.round(b.amount), why: text(b.why)}));
  if (x.decision === 'BUY' && !buys.length) {
    return undefined;
  }
  return {
    asked: text(x.asked), move: text(x.move), decision: x.decision, idea: x.idea,
    buys: x.decision === 'BUY' ? buys : [],
    watch: (Array.isArray(x.watch) ? x.watch : []).filter((w: unknown) => typeof w === 'string'),
    sources: (Array.isArray(x.sources) ? x.sources : []).filter((s: any) => typeof s?.url === 'string' && /^https:\/\//.test(s.url))
      .map((s: any) => ({title: text(s.title) || s.url, url: s.url})),
  };
}
