import {fakeAsync, TestBed, tick} from "@angular/core/testing";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {AiMoveState, MOVE_AI_ROUTE, MoveAiService} from "./move-ai.service";

// Asking the AI for this week's buy and following its answer. Made-up ids; no Claude Code is started.
describe('MoveAiService', () => {
  let service: MoveAiService;
  let http: HttpTestingController;
  const MOVE = 'p1=60,p2=15|p1:AAA|p2:BBB';
  const lookUp = `${MOVE_AI_ROUTE}/e2e-1?move=${encodeURIComponent(MOVE)}`;
  const answer = {
    asked: '2026-11-29T15:10:00.000Z', move: MOVE, decision: 'BUY', idea: 'Buy the calm one.',
    buys: [{portfolio: 'p1', symbol: 'AAA', amount: 2000, why: 'Calm.'}, {portfolio: 'p1', symbol: 'BBB', amount: -5, why: 'Odd.'}],
    watch: ['Results soon.', 3], sources: [{title: 'News', url: 'https://news.example.com/a'}, {title: 'Bad', url: 'javascript:alert(1)'}],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(MoveAiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks at the move\'s route and says what the server answered', () => {
    const steps: string[] = [];
    service.ask({portfolio: 'e2e-1'}).subscribe(s => steps.push(s));
    const asked = http.expectOne(MOVE_AI_ROUTE);
    expect(asked.request.method).toBe('POST');
    expect(asked.request.body).toEqual({portfolio: 'e2e-1'});
    asked.flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(MOVE_AI_ROUTE).flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(MOVE_AI_ROUTE).flush({store: 'watchlist', state: 'failed', reason: 'not-installed'}, {status: 503, statusText: 'No'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(MOVE_AI_ROUTE).flush({error: 'That is not right.'}, {status: 400, statusText: 'Bad'});
    expect(steps).toEqual(['asking', 'busy', 'not-installed', 'failed']);
  });

  it('looks up the AI\'s move by the portfolio shown and the move\'s fingerprint, keeping only what is sound', () => {
    const got: (AiMoveState | undefined)[] = [];
    service.look('e2e-1', MOVE).subscribe(s => got.push(s));
    const looked = http.expectOne(lookUp);
    expect(looked.request.method).toBe('GET');
    looked.flush({store: 'watchlist', state: 'done', answer});
    service.look('e2e-1', MOVE).subscribe(s => got.push(s));
    http.expectOne(lookUp).flush('<html>', {status: 200, statusText: 'OK'});
    service.look('e2e-1', MOVE).subscribe(s => got.push(s));
    http.expectOne(lookUp).flush({store: 'watchlist', state: 'done', answer: {idea: 'No decision.'}});
    expect(got[0]!.state).toBe('done');
    expect(got[0]!.answer!.buys).toEqual([{portfolio: 'p1', symbol: 'AAA', amount: 2000, why: 'Calm.'}]);
    expect(got[0]!.answer!.watch).toEqual(['Results soon.']);
    expect(got[0]!.answer!.sources).toEqual([{title: 'News', url: 'https://news.example.com/a'}]);
    expect(got[1]).toBeUndefined();
    expect(got[2]).toEqual({state: 'failed', reason: 'damaged'});
  });

  it('follows the AI\'s move being asked until it is answered', fakeAsync(() => {
    const got: AiMoveState[] = [];
    service.follow('e2e-1', MOVE).subscribe(s => got.push(s));
    tick(2000);
    http.expectOne(lookUp).flush({store: 'watchlist', state: 'asking'});
    tick(2000);
    http.expectOne(lookUp).flush({store: 'watchlist', state: 'done', answer});
    tick(10_000);
    expect(got.map(s => s.state)).toEqual(['asking', 'done']);
    expect(got[1].answer!.idea).toBe('Buy the calm one.');
  }));
});
