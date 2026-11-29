import {fakeAsync, TestBed, tick} from "@angular/core/testing";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {BuyPlanReviewService, ReviewState, REVIEW_ROUTE} from "./buy-plan-review.service";

// Asking the AI to review the Buy plan and following the answer. Made-up ids; no Claude Code is started.
describe('BuyPlanReviewService', () => {
  let service: BuyPlanReviewService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(BuyPlanReviewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks at the review route and says what the server answered', () => {
    const steps: string[] = [];
    service.ask({portfolio: 'e2e-1'}).subscribe(s => steps.push(s));
    const asked = http.expectOne(REVIEW_ROUTE);
    expect(asked.request.method).toBe('POST');
    expect(asked.request.body).toEqual({portfolio: 'e2e-1'});
    asked.flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(REVIEW_ROUTE).flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(REVIEW_ROUTE).flush({store: 'watchlist', state: 'failed', reason: 'not-installed'}, {status: 503, statusText: 'No'});
    service.ask({}).subscribe(s => steps.push(s));
    http.expectOne(REVIEW_ROUTE).flush({error: 'That is not right.'}, {status: 400, statusText: 'Bad'});
    expect(steps).toEqual(['asking', 'busy', 'not-installed', 'failed']);
  });

  it('looks up the review of this portfolio\'s plan by its fingerprint', () => {
    const got: (ReviewState | undefined)[] = [];
    service.look('e2e-1', 'AAA:100|BBB:50').subscribe(s => got.push(s));
    const looked = http.expectOne(`${REVIEW_ROUTE}/e2e-1?plan=${encodeURIComponent('AAA:100|BBB:50')}`);
    expect(looked.request.method).toBe('GET');
    looked.flush({store: 'watchlist', state: 'none'});
    service.look('e2e-1', 'x').subscribe(s => got.push(s));
    http.expectOne(`${REVIEW_ROUTE}/e2e-1?plan=x`).flush('<html>', {status: 200, statusText: 'OK'});
    expect(got).toEqual([{state: 'none'}, undefined]);
  });

  it('follows a review being asked until it is done', fakeAsync(() => {
    const got: ReviewState[] = [];
    service.follow('e2e-1', 'p').subscribe(s => got.push(s));
    tick(2000);
    http.expectOne(`${REVIEW_ROUTE}/e2e-1?plan=p`).flush({store: 'watchlist', state: 'asking'});
    tick(2000);
    const review = {asked: '2026-11-28T18:00:00.000Z', plan: 'p', verdict: 'AGREE', summary: 'Fine.', picks: [], add: [], watch: [], sources: []};
    http.expectOne(`${REVIEW_ROUTE}/e2e-1?plan=p`).flush({store: 'watchlist', state: 'done', review});
    tick(10_000);
    expect(got.map(s => s.state)).toEqual(['asking', 'done']);
    expect(got[1].review!.summary).toBe('Fine.');
  }));
});
