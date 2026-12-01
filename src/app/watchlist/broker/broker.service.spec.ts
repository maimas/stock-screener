import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {BrokerService, Placed, Preview, SyncAnswer} from './broker.service';

// Made-up symbols and round amounts only. Nothing here reaches a server: the requests are caught and answered here.
describe('BrokerService', () => {
  let service: BrokerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [HttpClientTestingModule]});
    service = TestBed.inject(BrokerService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const copy = {
    v: 1, id: 'alpaca-paper', name: 'Alpaca (practice)', broker: {name: 'alpaca-paper', syncedAt: '2026-11-20T20:05:00.000Z'},
    cash: 4400, positions: {AAA: {symbol: 'AAA', shares: 4, price: 100}},
  };
  const settings = {enabled: false, mode: 'sim', maxOrderDollars: 1000, maxDayDollars: 2000, allowedSymbols: []};

  it('sync asks the server to copy the account and passes the portfolio, the waiting orders and the settings', () => {
    let answer: SyncAnswer | undefined;
    service.sync().subscribe(it => answer = it);
    const asked = http.expectOne('/broker/sync');
    expect(asked.request.method).toBe('POST');
    const waiting = [{id: 'o1', symbol: 'BBB', side: 'buy', qty: 2, limitPrice: 300, filledQty: 0}];
    asked.flush({store: 'watchlist', synced: true, portfolio: copy, waiting, settings});
    expect(answer!.synced).toBeTrue();
    expect(answer!.portfolio!.id).toBe('alpaca-paper');
    expect(answer!.portfolio!.broker).toEqual({name: 'alpaca-paper', syncedAt: '2026-11-20T20:05:00.000Z'});
    expect(answer!.portfolio!.positions['AAA'].shares).toBe(4);
    expect(answer!.waiting as unknown).toEqual(waiting);
    expect(answer!.settings!.maxOrderDollars).toBe(1000);
  });

  it('sync answers not-answering on an HTTP error, and drops a portfolio it cannot read', () => {
    let answer: SyncAnswer | undefined;
    service.sync().subscribe(it => answer = it);
    http.expectOne('/broker/sync').flush('down', {status: 503, statusText: 'Service Unavailable'});
    expect(answer).toEqual({synced: false, reason: 'not-answering', waiting: []});
    service.sync().subscribe(it => answer = it);
    http.expectOne('/broker/sync').flush({synced: true, portfolio: {...copy, cash: -5}, waiting: 'none', settings});
    expect(answer!.portfolio).withContext('a portfolio the page would refuse is not taken').toBeUndefined();
    expect(answer!.waiting).toEqual([]);
  });

  it('preview posts the draft to /broker/preview and passes the answer', () => {
    let answer: Preview | undefined;
    const draft = {symbol: 'AAA', side: 'buy' as const, qty: 2, limitPrice: 300};
    service.preview(draft).subscribe(it => answer = it);
    const asked = http.expectOne('/broker/preview');
    expect(asked.request.method).toBe('POST');
    expect(asked.request.body).toEqual(draft);
    asked.flush({order: draft, dollars: 600, allowed: true, token: 't1', mode: 'alpaca-paper'});
    expect(answer).toEqual({allowed: true, dollars: 600, reasons: [], token: 't1'});
    service.preview(draft).subscribe(it => answer = it);
    http.expectOne('/broker/preview').flush({order: draft, dollars: 600, allowed: false, reasons: ['Trading is turned off.']});
    expect(answer).toEqual({allowed: false, dollars: 600, reasons: ['Trading is turned off.']});
  });

  it('preview answers a refusal, never an error, when the server cannot be reached or has no keys', () => {
    let answer: Preview | undefined;
    const draft = {symbol: 'AAA', side: 'buy' as const, qty: 2, limitPrice: 300};
    service.preview(draft).subscribe(it => answer = it);
    http.expectOne('/broker/preview').flush('down', {status: 500, statusText: 'Server Error'});
    expect(answer).toEqual({allowed: false, dollars: 0, reasons: ['The app could not reach Alpaca.']});
    service.preview(draft).subscribe(it => answer = it);
    http.expectOne('/broker/preview').flush({reason: 'not-configured'}, {status: 503, statusText: 'Service Unavailable'});
    expect(answer!.reasons).toEqual(['Alpaca\'s keys are not set for this app.']);
    // An answer that says no is said in the server's words: "could not reach Alpaca" is for no answer at all.
    service.preview(draft).subscribe(it => answer = it);
    http.expectOne('/broker/preview').flush({error: 'An order needs a whole number of shares.'}, {status: 400, statusText: 'Bad Request'});
    expect(answer!.reasons).toEqual(['An order needs a whole number of shares.']);
  });

  it('place sends the token with the confirmation, once, and says whether Alpaca took the order', () => {
    let answer: Placed | undefined;
    service.place('t1').subscribe(it => answer = it);
    const asked = http.expectOne('/broker/orders');
    expect(asked.request.body).toEqual({token: 't1', confirm: true});
    asked.flush({placed: true, order: {id: 'o1'}}, {status: 201, statusText: 'Created'});
    expect(answer).toEqual({placed: true});
    service.place('t2').subscribe(it => answer = it);
    http.expectOne('/broker/orders').flush({placed: false, reason: 'insufficient buying power'}, {status: 422, statusText: 'Unprocessable'});
    expect(answer).toEqual({placed: false, reason: 'insufficient buying power'});
    service.place('t3').subscribe(it => answer = it);
    http.expectOne('/broker/orders').flush({error: 'The preview is no longer good: preview the order again.'}, {status: 409, statusText: 'Conflict'});
    expect(answer).withContext('the app refused before anything was sent: not Alpaca\'s refusal')
      .toEqual({placed: false, reason: 'The preview is no longer good: preview the order again.', byApp: true});
    service.place('t4').subscribe(it => answer = it);
    http.expectOne('/broker/orders').flush('down', {status: 500, statusText: 'Server Error'});
    expect(answer).withContext('no answer: whether Alpaca took the order is not known').toEqual({placed: false, reason: 'The app could not reach Alpaca.', unknown: true});
  });

  // The review of 2026-11-30: with the broker still set to the in-app simulator, the page would have said "Sent to Alpaca".
  it('preview refuses an order the server would send to the simulator, not to Alpaca', () => {
    let answer: Preview | undefined;
    const draft = {symbol: 'AAA', side: 'buy' as const, qty: 2, limitPrice: 300};
    service.preview(draft).subscribe(it => answer = it);
    http.expectOne('/broker/preview').flush({order: draft, dollars: 600, allowed: true, token: 't1', mode: 'sim'});
    expect(answer!.allowed).toBeFalse();
    expect(answer!.token).toBeUndefined();
    expect(answer!.reasons[0]).toContain('simulator');
  });

  it('cancel and a change of the settings answer without failing', () => {
    let canceled: { canceled: boolean, reason?: string } | undefined;
    service.cancel('o1').subscribe(it => canceled = it);
    const asked = http.expectOne('/broker/orders/cancel');
    expect(asked.request.body).toEqual({id: 'o1'});
    asked.flush({canceled: false, reason: 'The order is already filled.'}, {status: 409, statusText: 'Conflict'});
    expect(canceled).toEqual({canceled: false, reason: 'The order is already filled.'});
    let kept: unknown = 'not yet';
    service.changeSettings({enabled: true, mode: 'alpaca-paper'}).subscribe(it => kept = it);
    const patch = http.expectOne('/broker/settings');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({enabled: true, mode: 'alpaca-paper'});
    patch.flush({settings: {...settings, enabled: true, mode: 'alpaca-paper'}});
    expect(kept).toEqual({...settings, enabled: true, mode: 'alpaca-paper'});
    service.changeSettings({maxOrderDollars: 0}).subscribe(it => kept = it);
    http.expectOne('/broker/settings').flush({error: 'maxOrderDollars is an amount above zero.'}, {status: 400, statusText: 'Bad Request'});
    expect(kept).toBeUndefined();
  });
});
