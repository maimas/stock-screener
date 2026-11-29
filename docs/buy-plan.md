# The Buy plan: how it picks, sizes and explains

The "Buy plan" box on the Portfolio view says which of the stocks marked DIP BUY to buy for the portfolio shown,
how much of each, how much to keep as cash, how a bad half-year of the whole purchase looks, and why, for every
number. The owner asked for it on 2026-11-28 ("we are looking to revolutionize so that the best decision is made on
picking for a buy along with risk mitigation factors"; "any result needs to explain the why"). The code is in
`src/app/watchlist/buy-plan/` (pure TypeScript, no Angular, except the box itself), and the recorder runs the same
engine each week for the shadow books (`tools/shadow/`).

None of the plan's own choices was tested: its weights, its model of a fall and its budget are choices, and every
figure the box shows says what it rests on. The shadow books judge it forward, and pre-registered #13
(`tools/signal-backtest/quality_rules.py`) says what each outcome does.

## What each figure rests on

| Tag | Means |
|---|---|
| Tested | From the backtests of stocks marked DIP BUY: a stock's bad, typical and good case by how much it swings. |
| Estimate | The tested cases combined by the model below, which was not tested. |
| Context | The owner's own settings (the loss budget, the cash kept), or facts no test used (analysts, debt). |
| AI | The AI's view, not tested. |

## The model of a mix (`mix-model.ts`)

A position of `a` dollars with tested cases bad loss `L`%, typical `t`%, good `G`% (the 1-in-10 cases over half a
year, with the bad case ×1.15 for a company losing money, #10):

- centre `c = a·(G − L)/200`, spread `s = a·(G + L)/(2 · 1.2816 · 100)`: the bad and good case are the 10th and 90th
  percentiles of a normal curve, so one position alone gives back exactly its tested cases;
- a holding without tested cases (a fund, an unmarked stock): centre 0 and a spread from its own yearly swings over
  half a year (× √0.5).

How the positions move together: the correlation of daily returns over the shared past year (at least 60 days in
common). A pair that cannot be measured takes the average of the pairs that can (0.3 when none can). Each pair is
shrunk half-way to that average (a year measures a pair loosely), then raised for a fall, when stocks move together
more: `ρf = ρ' + 0.275 · (1 − ρ')`.

The 0.275 is calibrated on pre-registered #8: three stocks bought together had a 1-in-10 result of −21.7% against
−32.5% for one (a ratio of 0.67). For three equal volatile positions the model gives that ratio at a correlation of
about 0.42; stocks marked DIP BUY in the same week moved together at about 0.2, so `(0.42 − 0.2)/(1 − 0.2) ≈ 0.275`.
`mix-model.spec.ts` holds both numbers.

The mix: centre `Σc`, spread `√(Σᵢⱼ sᵢ sⱼ ρfᵢⱼ)`, bad case `centre − 1.2816 · spread`, good case
`centre + 1.2816 · spread` (both Estimate), typical `Σ a·t` (Tested). Beside it the box keeps the old plain sum, "All
at their bad case" (every position at its own bad case at once, Tested), which is always worse. A position's share
of the risk is `sᵢ (ρf s)ᵢ / spread²`; the shares add up to 1.

## The engine (`buy-plan.ts`, `scorecard.ts`, `erc.ts`)

**Candidates:** the stocks marked DIP BUY that the portfolio does not hold, and those it holds (what is held counts
against the owner's limit for one stock). The owner can leave any of them out.

**From the Watchlist AI's picks** (the owner, 2026-11-29: "this info in the AI column should be factored in the
portfolio picks - the intent for the portfolio is to show the watchlist best picks and then reason on the
selections"): once the Watchlist's AI was asked about any candidate in the past week (`watch-words.ts`, the views the
Watchlist keeps under `claude-views`), the plan picks only from the candidates it says BUY SOME of. A stock it says
WAIT or AVOID of, or was not asked about lately, is left out with its word and its few words of why ("The Watchlist's
AI says wait: until results come out (Nov 28)"), and the owner can put it back. Within a tied group the AI's order
comes first: a stock it put 2nd waits until its 1st is picked, and then carries the group's deduction. With nothing it
says buy some of, the plan buys nothing and says so, the stocks it left out in sight to put back. While it was asked
about none of them, the plan picks from every candidate, as before, and its first line says so. The headline's first
line says where the picks came from; the picks show the AI's word in a column of their own ("Buy some · 1st of A").

That AI is asked about each stock on its own and is never told what is owned; the word goes one way only, into the
plan. Its view is not tested: the shadow books record the plan from its picks as a rule of its own (`watch-ai`), and
the `buy-plan` rule that pre-registered #13 judges stays the plan without it.

**What counts as owned:** this portfolio, and the owner's other portfolios they tick under "Also count what you own
in" (the owner weighs what all their accounts hold when buying for one; a pretend portfolio is simply not ticked).
The fit then compares a stock with everything counted, and "already in it" is a share of all the portfolios counted.
The cash, the loss budget and the limit for one stock stay this portfolio's own.

**Score**, three parts from 0 to 100, weighted fit 45, tested 35, context 20 (`WEIGHTS` in `scorecard.ts`):

- Tested: `100 − 1.2 × bad loss % + 2 × typical %`, minus 25 for a stock beyond what the tests saw. Calm 81, in
  between 63, volatile 56.
- Fit: `100 × (1 − its correlation with what is owned)` (value-weighted, funds by their own prices), minus 10 for
  every point of the portfolio over 5% already in the stock, directly and through funds (look-through below).
- Context, from 50: up to +20 for analysts' middle target (at +60%), up to +15 for their rating (at least 3
  analysts), −15 for results within 7 days, −10 for high debt (over twice the owners' equity), −10 for losing money,
  +5 for gross margins above the industry's.

**Selection:** the best score first, ties A to Z, at most 8 stocks (`DEFAULT_CONFIG` in `buy-plan.ts`); each stock
already picked from a tied group takes 15 points off the next one from that group. The box shows the score after
that deduction, and the score's reason says it ("71 −15 = 56").

**Sizing:** equal risk contribution under the model (every pick carries the same share of the plan's risk), solved
by cyclical coordinate descent to a relative change of 1e-12 or 500 rounds. With stocks that move independently that
is "less money in what swings more"; a group that moves together gets less, as if it were nearer one bet. Every pick
is kept within the owner's limit for one stock; a pick under 5% of the plan is dropped while more than three remain.

**How much:** as much as keeps the plan's bad case at the loss budget (5% of the portfolio until the owner sets
another in the box), never more than the cash above "Keep outside stocks". The rest stays cash, and says why.

**Other ways to split the same money**, with the same figures: the app's split (each stock's own bad case costs the
same), equal dollars, by own swings, one bet per group, and the owner's own amounts once they type any.

## Fund look-through (`look-through.ts`)

MSN's quote of a fund carries its ten largest holdings with their weights. A stock held through funds counts beside
the shares held directly in the fit part. Only those ten are seen: a broad market fund shows about 40% of itself
this way, a sector fund more.

## The AI's review

"Ask AI to review" sends the plan to the AI (`tools/claude/buy-plan-review.js`, through the same reader as the
Portfolio view's AI): it says KEEP, MORE, LESS (by up to 50%) or DROP for each pick with a reason, may name up to two
stocks for a second look (never one the owner left out) and what to watch. It is told what the Watchlist's AI said of
each pick and each stock left out: the page sends the fixed word and the place in its group, and the server adds that
AI's few words from what it keeps (the newest view of the past week, when it says the same word). Its part is to
reason on that selection for this portfolio. It runs in the background and may take
five minutes; the review is kept under `buy-plan-reviews`, per portfolio and plan (by the plan's fingerprint, each pick
as SYMBOL:DOLLARS), at most 10 a portfolio.

Its amounts are proposals: the engine works out their figures before the box shows them (`review-view.ts`), tagged
AI, and amounts that spend more than the cash or break the loss budget are shown with a flag, never hidden and never
fixed. "Use the AI's amounts" types them into "Buy"; "Back to the plan" undoes them. The AI is told the portfolio's
id, the plan's dollar amounts and the share of each holding, never an account's name.

## The shadow books (`tools/shadow/`)

Each week, after the daily recording, the recorder buys on paper what each rule would buy: for a made-up $10,000 in
cash (the reference book) and for each portfolio with cash to use. The rules: the Buy plan (without the Watchlist's
AI), the plan from the Watchlist AI's picks (`watch-ai`: once that AI was asked about any stock marked DIP BUY in the
past week; all cash when it says buy some of none), the AI's changes (for a
portfolio the AI reviewed in the past week, its KEEP, MORE, LESS and DROP applied to that week's plan), the app's split
of every DIP BUY, equal dollars, by own swings, one bet per group, the market fund. They are kept under the store key `shadow-books`, never in the daily log, and each week is judged on
all its money (cash kept included) at 4 and 13 weeks (too early) and at 26 weeks. The box's "Rule scoreboard" shows
the reference book's figures from `shadow-status`, "too early" until 8 weeks are judged.

## Known limits

- The model is a normal curve fitted to two tested cases; real falls have fatter tails.
- A year of daily prices measures how stocks move together loosely, and in a crash they move together more than
  any past year shows; the lift for a fall is set on one test (#8).
- The look-through sees only a fund's ten largest holdings.
- The weights and the context points are choices. Until #13 is judged, the Buy plan is a reasoned default, not a
  tested one.
- The plan uses the past year for swings and correlation only, never as an expectation of returns.
