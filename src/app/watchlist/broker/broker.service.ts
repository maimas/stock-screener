import {Injectable, InjectionToken} from "@angular/core";
import {HttpClient, HttpErrorResponse} from "@angular/common/http";
import {catchError, map, Observable, of} from "rxjs";
import {parsePortfolio} from "../positions";
import {BROKER_ACCOUNT, NamedPortfolio} from "../portfolio-book";

/** An order as the page asks for it: whole shares at a price limit, good for the day. */
export type OrderDraft = { symbol: string, side: 'buy' | 'sell', qty: number, limitPrice: number };
/** An order still waiting at Alpaca. */
export type Waiting = { id: string, symbol: string, side: 'buy' | 'sell', qty: number, limitPrice: number, filledQty: number };
/** The owner's switch and limits for orders (tools/broker/rails.js). The two limits apply to buys. */
export type BrokerSettings = { enabled: boolean, mode: string, maxOrderDollars: number, maxDayDollars: number, allowedSymbols: string[] };
/** What a copy of the account came to. Not synced: `reason` says why, and `portfolio` is the last copy, when there is one. */
export type SyncAnswer = { synced: boolean, reason?: string, portfolio?: NamedPortfolio, waiting: Waiting[], settings?: BrokerSettings };
/** Whether the limits allow an order, with the token that places it when they do. */
export type Preview = { allowed: boolean, dollars: number, reasons: string[], token?: string };
/**
 * `unknown`: no answer came (the server or Alpaca did not answer in time), so whether Alpaca took the order is NOT
 * known. That is not a refusal: the order may be there, and offering it again would place a second one.
 */
/**
 * `byApp`: the app itself refused and Alpaca was never asked (the preview was no longer good, the limits changed):
 * that is not Alpaca's refusal, and the page must not say it is.
 */
export type Placed = { placed: boolean, reason?: string, unknown?: boolean, byApp?: boolean };

/**
 * Whether the page asks for a copy of the account by itself (when it starts, when it comes back into view, when the
 * Alpaca portfolio is chosen). True in the app (app.module.ts); false elsewhere, so a test of a page sends nothing.
 */
export const AUTO_SYNC = new InjectionToken<boolean>('copy the account from Alpaca by itself', {providedIn: 'root', factory: () => false});

export const NOT_REACHED = 'The app could not reach Alpaca.';
export const NO_KEYS = 'Alpaca\'s keys are not set for this app.';
export const TO_SIMULATOR = 'Orders are set to go to the in-app simulator, not to Alpaca: turn "Trading" off and on again in "Settings".';
/** The answers of the server that say for certain that no order was placed. */
const REFUSED = [400, 409, 422];

/**
 * The owner's practice account at Alpaca, through the app's own server (tools/broker): the copy of the account, and an
 * order in two steps, a preview and then the owner's confirmation. The page never talks to Alpaca and never sees a key.
 * No method fails: when the server or Alpaca does not answer, the answer says so.
 */
@Injectable({providedIn: 'root'})
export class BrokerService {
  constructor(private readonly http: HttpClient) {
  }

  /** Asks the server to copy the account into the saved portfolios, and gives the copy with the orders still waiting. */
  sync(): Observable<SyncAnswer> {
    return this.http.post<any>('/broker/sync', {}).pipe(
      map((body): SyncAnswer => {
        const portfolio = portfolioFrom(body?.portfolio);
        return {
          synced: body?.synced === true, ...(typeof body?.reason === 'string' ? {reason: body.reason} : {}), ...(portfolio ? {portfolio} : {}),
          waiting: Array.isArray(body?.waiting) ? body.waiting.filter(isWaiting) : [], ...(isSettings(body?.settings) ? {settings: body.settings} : {}),
        };
      }),
      catchError(() => of<SyncAnswer>({synced: false, reason: 'not-answering', waiting: []})),
    );
  }

  /** What the order would cost and whether the owner's limits allow it. Places nothing. */
  preview(draft: OrderDraft): Observable<Preview> {
    return this.http.post<any>('/broker/preview', draft).pipe(
      map((body): Preview => {
        const dollars = typeof body?.dollars === 'number' ? body.dollars : 0;
        // The page says "at Alpaca": an order the server would send to the simulator is not offered.
        if (body?.allowed === true && typeof body?.mode === 'string' && body.mode !== BROKER_ACCOUNT) {
          return {allowed: false, dollars, reasons: [TO_SIMULATOR]};
        }
        return {
          allowed: body?.allowed === true, dollars,
          reasons: Array.isArray(body?.reasons) ? body.reasons.filter((it: unknown): it is string => typeof it === 'string') : [],
          ...(body?.allowed === true && typeof body?.token === 'string' ? {token: body.token} : {}),
        };
      }),
      // An answer that says no (the order as typed is not one the server takes) is said in the server's words; only
      // no answer at all is "could not reach".
      catchError((error: HttpErrorResponse) => of<Preview>({
        allowed: false, dollars: 0,
        reasons: [error?.error?.reason === 'not-configured' ? NO_KEYS : REFUSED.includes(error?.status) ? reasonOf(error?.error) : NOT_REACHED],
      })),
    );
  }

  /** Places the order of a preview. Called only by the owner's click on "Confirm order". */
  place(token: string): Observable<Placed> {
    return this.http.post<any>('/broker/orders', {token, confirm: true}).pipe(
      map((body): Placed => body?.placed === true ? {placed: true} : {placed: false, reason: reasonOf(body)}),
      catchError((error: HttpErrorResponse) => of<Placed>({
        placed: false, reason: reasonOf(error?.error), ...(REFUSED.includes(error?.status) ? {} : {unknown: true}),
        // 422 is the broker's own refusal; 400 and 409 are the app's, before anything was sent.
        ...(error?.status === 400 || error?.status === 409 ? {byApp: true} : {}),
      })),
    );
  }

  cancel(id: string): Observable<{ canceled: boolean, reason?: string }> {
    return this.http.post<any>('/broker/orders/cancel', {id}).pipe(
      map(body => body?.canceled === true ? {canceled: true} : {canceled: false, reason: reasonOf(body)}),
      catchError((error: HttpErrorResponse) => of({canceled: false, reason: reasonOf(error?.error)})),
    );
  }

  /** Changes the switch or a limit. Undefined when the change was not taken. */
  changeSettings(change: Partial<BrokerSettings>): Observable<BrokerSettings | undefined> {
    return this.http.patch<any>('/broker/settings', change).pipe(
      map(body => isSettings(body?.settings) ? body.settings as BrokerSettings : undefined),
      catchError(() => of(undefined)),
    );
  }
}

/** The server's or Alpaca's own words for a refusal, when it gave any. */
function reasonOf(body: any): string {
  const said = typeof body?.reason === 'string' ? body.reason : typeof body?.error === 'string' ? body.error : '';
  return said && said !== 'not-configured' ? said : said === 'not-configured' ? NO_KEYS : NOT_REACHED;
}

/** The copy as a portfolio the page accepts, or nothing: read by the same rules as a saved portfolio. */
function portfolioFrom(raw: any): NamedPortfolio | undefined {
  if (!raw || typeof raw !== 'object' || raw.id !== BROKER_ACCOUNT || typeof raw.name !== 'string' || !raw.name.trim()) {
    return undefined;
  }
  const content = parsePortfolio(JSON.stringify({...raw, v: 1}));
  if (!content || !content.broker) {
    return undefined;
  }
  const {savedAt, ...rest} = content;
  return {...rest, id: raw.id, name: raw.name.trim()};
}

function isWaiting(it: any): it is Waiting {
  return !!it && typeof it.id === 'string' && typeof it.symbol === 'string' && (it.side === 'buy' || it.side === 'sell')
    && typeof it.qty === 'number' && typeof it.limitPrice === 'number';
}

function isSettings(it: any): it is BrokerSettings {
  return !!it && typeof it.enabled === 'boolean' && typeof it.maxOrderDollars === 'number' && typeof it.maxDayDollars === 'number';
}
