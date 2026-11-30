import {Injectable} from "@angular/core";
import {HttpClient, HttpErrorResponse} from "@angular/common/http";
import {BehaviorSubject, catchError, concatMap, filter, map, Observable, of, scan, Subscription, switchMap, take, takeWhile, tap, timeout, timer} from "rxjs";
import {MicrosoftMoneyService} from "../api/microsoft-money.service";
import {FactsContext, localDay} from "./claude-view";
import {NO_AI_STATE, parseAiState, PortfolioAiState, StandsRequest} from "./portfolio-ai";
import {loadLog} from "./snapshot-log";
import {POLL_MS} from "./reading.service";
import {MARKET_WAIT_MS, MAX_FAILED_POLLS} from "./claude-view.service";

/** Twelve minutes of following at most: a run is given five, and Claude may be busy with something else first. */
export const MAX_AI_POLLS = 360;

/** What a question to the Portfolio AI came to: taken, or why not. */
export type AiStep = 'asking' | 'busy' | 'not-installed' | 'failed';

const STORE = 'watchlist';
const ROUTE = '/claude/portfolio';

/**
 * The Portfolio view's own AI (portfolio-ai.ts): what it has said of each portfolio, and the two questions it can be
 * asked. Its own address and store key: nothing here reads or writes what the Watchlist's AI keeps.
 */
@Injectable({providedIn: 'root'})
export class PortfolioAiService {
  /** What the server last said, for every part of the view that shows it: the plan box, the column, the mix. */
  readonly state$ = new BehaviorSubject<PortfolioAiState>(NO_AI_STATE);
  private started = false;
  private following?: Subscription;

  constructor(private http: HttpClient, private money: MicrosoftMoneyService) {
  }

  /** Loads what is kept, once, however many parts of the view ask; a run still going is followed. */
  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.look().subscribe(state => {
      if (state) {
        this.state$.next(state);
        if (state.asking) {
          this.followOn();
        }
      }
    });
  }

  /**
   * Looks again at what the server keeps, and resolves once it is known here. Before the page asks by itself: another
   * window may have asked the same thing since this one last looked, and a question costs minutes and money.
   */
  refresh(): Observable<void> {
    return this.look().pipe(
      tap(state => {
        if (state) {
          this.state$.next(state);
          if (state.asking) {
            this.followOn();
          }
        }
      }),
      map(() => undefined),
    );
  }

  /** What the page knows beside a stock, for its figures: the daily log, the day, the state of the market. */
  context(): Observable<FactsContext> {
    const known = (): FactsContext => ({log: loadLog(), today: localDay(new Date())});
    return this.money.getMarket().pipe(
      timeout(MARKET_WAIT_MS),
      map(market => ({...known(), market})),
      catchError(() => of<FactsContext>({...known(), market: {}})),
    );
  }

  /** The portfolio as it stands and each stock that could be added, against it. */
  askStands(asked: StandsRequest): Observable<AiStep> {
    return this.post(`${ROUTE}/stands`, asked);
  }

  /**
   * "Could add" knows the stocks that could be added, the plan's box has the button: the box that knows offers how
   * to put the question together, by portfolio, and the button asks with it.
   */
  offer(portfolio: string, build: () => Observable<StandsRequest | undefined>): void {
    this.builders.set(portfolio, build);
  }

  withdraw(portfolio: string, build: () => Observable<StandsRequest | undefined>): void {
    if (this.builders.get(portfolio) === build) {
      this.builders.delete(portfolio);
    }
  }

  canAsk(portfolio: string): boolean {
    return this.builders.has(portfolio);
  }

  /** Asks about a portfolio with the question its "Could add" offered; "failed" when none was offered. */
  askAbout(portfolio: string): Observable<AiStep> {
    const build = this.builders.get(portfolio);
    return build ? build().pipe(switchMap(asked => asked ? this.askStands(asked) : of<AiStep>('failed'))) : of<AiStep>('failed');
  }

  private readonly builders = new Map<string, () => Observable<StandsRequest | undefined>>();

  private post(url: string, body: unknown): Observable<AiStep> {
    return this.http.post<unknown>(url, body).pipe(
      map((said): AiStep => {
        const it = said as any;
        return it?.store === STORE && it.state === 'asking' ? 'asking' : 'failed';
      }),
      catchError((error: HttpErrorResponse) => {
        const said = error.error as any;
        return of<AiStep>(said?.state === 'busy' ? 'busy' : said?.reason === 'not-installed' ? 'not-installed' : 'failed');
      }),
      tap(step => {
        if (step === 'asking') {
          // Said at once, so that the button says "reading" before the first poll comes back.
          const asking = parseAiState({asking: (body as any) && {portfolio: (body as any).portfolio, kind: url.endsWith('/mix') ? 'mix' : 'stands',
              symbols: ((body as any).ticked ?? []).map((it: any) => it.symbol)}}).asking;
          this.state$.next({...this.state$.value, ...(asking ? {asking} : {})});
          this.followOn();
        } else if (step === 'busy') {
          this.followOn();
        }
      }),
    );
  }

  /** Where things stand every two seconds until no run is going; it gives up after a long silence or twelve minutes. */
  private follow(): Observable<PortfolioAiState> {
    return timer(POLL_MS, POLL_MS).pipe(
      take(MAX_AI_POLLS),
      concatMap(() => this.look()),
      scan((so, state) => ({unanswered: state ? 0 : so.unanswered + 1, state}), {unanswered: 0, state: undefined as PortfolioAiState | undefined}),
      takeWhile(so => so.unanswered < MAX_FAILED_POLLS),
      map(so => so.state),
      filter((state): state is PortfolioAiState => !!state),
      takeWhile(state => !!state.asking, true),
    );
  }

  private followOn(): void {
    if (this.following && !this.following.closed) {
      return;
    }
    this.following = this.follow().subscribe({
      next: state => this.state$.next(state),
      complete: () => {
        const {asking, ...known} = this.state$.value;
        if (asking) {
          this.state$.next(known);
        }
      },
    });
  }

  /** What the server says, or nothing when it does not answer or something else answers in its place. */
  private look(): Observable<PortfolioAiState | undefined> {
    return this.http.get<unknown>(ROUTE).pipe(
      map(body => (body as any)?.store === STORE ? parseAiState(body) : undefined),
      catchError(() => of(undefined)),
    );
  }
}
