# This week's buy: how it picks, sizes and explains

"This week's buy", the "New additions" of the Portfolio view's one table (a box of its own until 2026-11-29), says
which of the stocks marked DIP to buy, in which of
the owner's portfolios, how much of each, how much each keeps as cash, how a bad half-year of the purchase looks
against each portfolio's loss budget, and why, for every number. The owner asked for a box that picks on 2026-11-28
("we are looking to revolutionize so that the best decision is made on picking for a buy along with risk mitigation
factors"; "any result needs to explain the why"), and on 2026-11-29 for the move first, across the portfolios, with
the AI working out the conclusion and the engine checking it. Until that day the picking was a box of its own for
one portfolio, the "Buy plan"; its engine is the one below, and it still sizes each portfolio's part of the move.

The code: the engine for one portfolio in `src/app/watchlist/buy-plan/`, the move across portfolios and its box in
`src/app/watchlist/buy-move/` (pure TypeScript, no Angular, except the box itself); the table that shows it is
`src/app/watchlist/portfolio-table/`, which extends that box. The recorder runs the same
engine each week for the shadow books (`tools/shadow/`).

None of the plan's own choices was tested: its weights, its model of a fall and its budget are choices, and every
figure the box shows says what it rests on. The shadow books judge it forward, and pre-registered #13
(`tools/signal-backtest/quality_rules.py`) says what each outcome does.

## What each figure rests on

| Tag | Means |
|---|---|
| Tested | From the backtests of stocks marked DIP: a stock's bad and good case by how much it swings. |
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
about 0.42; stocks marked DIP in the same week moved together at about 0.2, so `(0.42 − 0.2)/(1 − 0.2) ≈ 0.275`.
`mix-model.spec.ts` holds both numbers.

The mix: centre `Σc`, spread `√(Σᵢⱼ sᵢ sⱼ ρfᵢⱼ)`, bad case `centre − 1.2816 · spread`, good case
`centre + 1.2816 · spread` (both Estimate), typical `Σ a·t` (Tested). Beside it the box keeps the old plain sum, "All
at their bad case" (every position at its own bad case at once, Tested), which is always worse. A position's share
of the risk is `sᵢ (ρf s)ᵢ / spread²`; the shares add up to 1.

## The engine for one portfolio (`buy-plan.ts`, `scorecard.ts`, `erc.ts`)

**Candidates:** the stocks marked DIP that the portfolio does not hold, and those it holds (what is held counts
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
  The page shows only the bad and good case (the owner, 2026-11-29: "worst and best case should be sufficient"):
  the typical case still counts here and in the model, and the AI is still sent it, but no table, tip or reason
  on the page names it.
- Fit: `100 × (1 − its correlation with what is owned)` (value-weighted, funds by their own prices), minus 10 for
  every point of the portfolio over 5% already in the stock, directly and through funds (look-through below).
- Context, from 50: up to +20 for analysts' middle target (at +60%), up to +15 for their rating (at least 3
  analysts), −15 for results within 7 days, −10 for high debt (over twice the owners' equity), −10 for losing money,
  +5 for gross margins above the industry's. The Watchlist stopped counting analysts for a stock on 2026-12-29; here they
  count still, because this scoring is under a pre-registered forward test and a change would end it.

**Selection:** the best score first, ties A to Z, at most 8 stocks (`DEFAULT_CONFIG` in `buy-plan.ts`); each stock
already picked from a tied group takes 15 points off the next one from that group. The box shows the score after
that deduction, and the score's reason says it ("71 −15 = 56").

**Sizing:** equal risk contribution under the model (every pick carries the same share of the plan's risk), solved
by cyclical coordinate descent to a relative change of 1e-12 or 500 rounds. With stocks that move independently that
is "less money in what swings more"; a group that moves together gets less, as if it were nearer one bet. Every pick
is kept within the owner's limit for one stock; a pick under 5% of the plan is dropped while more than three remain.

**How much:** as much as keeps the plan's bad case at the loss budget (5% of the portfolio until the owner sets
another in the box), never more than the cash above "Keep outside stocks". The rest stays cash, and says why.

## Across portfolios (`buy-move/move.ts`)

The move covers the portfolio shown and the ones ticked under "Also count what you own in" (saved with the portfolio
shown; a pretend portfolio is simply not ticked).

1. **Pick once for all of them.** The engine above scores the candidates against everything the counted portfolios
   hold, summed, and picks as for one portfolio.
2. **Give each pick to one portfolio**, in the order picked, by highest averages: a pick goes to the portfolio with
   the most room per pick it was already given, room being the smaller of its cash to use and its loss budget over
   the purchase's loss per dollar. A portfolio at its limit for that stock is passed over. A stock a counted
   portfolio already holds is added to there while it has room; bought elsewhere, the reason names the holder.
3. **Size each portfolio's picks** with the engine, within its own cash, its "Most I can lose on one stock" and its
   loss budget. With one portfolio counted this is exactly the old Buy plan.
4. **Shares** at today's price, to two decimals: an amount under one share says, at the pointer, that it takes a broker
   that sells parts of a share. The page had a "Whole shares only" tick per portfolio until the owner found it not
   needed there (2026-11-29); the engine can still round down to whole shares, but nothing on the page asks it to.

A stock is bought in one portfolio only (a first design split the last pick between two nearly every time, so it
was dropped). Nothing worth buying, no cash, or no room under the budgets: "Buy nothing this week" with its reason.

**Bought this week.** What is recorded from the box ("Add these to ...") is kept with that portfolio for 7 days
(`weekBuys`, with the dollars each purchase added and the day). While it counts, the stock is not offered again in
any portfolio, and its tested bad case (all at it, plainly summed) is taken from that portfolio's loss budget for
the week, so that a second purchase in the same week does not get the whole budget again. The part says so
("Bought this week: ABCD $250 and EFGH $262. At their tested bad case −$163, taken from its loss budget for this
week."), and the AI is told the budget left. Before this (a review, 2026-11-29) the box proposed the same buy again
right after it was recorded.

Amounts from elsewhere, the owner's typed or the AI's, are shown as given in the portfolio given (`moveWith`), and
`checkMove` says what each breaks: more than the cash, over the limit for one stock, over the loss budget, under one
share, a stock not among the candidates, the same stock in two portfolios. They are flagged, never fixed.

**Every angle** (`angles.ts`): each pick's figures in four groups, Tested, Estimate, Context and AI, named as in the
stock's details (one name per fact). "Against" on the row gathers what speaks against the pick: a case beyond what
the tests saw, results within 21 days (an event risk), a plan step against buying more of it.

**Other ways to split the same money**: the move shown first ("The engine's split", "The AI's split" or "Your
amounts"), with the headline's own figures; then the same money over the same stocks by "App's split" (each
stock's own bad case costs the same), equal dollars, by own swings and one bet per group (`alternativesOf`). It was
the plan's for every portfolio together, whose bad case differed from the headline's (a review, 2026-11-29). The
shadow books keep the plan's own alternatives, named as before.

## Fund look-through (`look-through.ts`)

MSN's quote of a fund carries its ten largest holdings with their weights. A stock held through funds counts beside
the shares held directly in the fit part. Only those ten are seen: a broad market fund shows about 40% of itself
this way, a sector fund more.

## The AI's move (`tools/claude/buy-move.js`)

The page asks the AI for the move by itself, once for each buy ("Ask the AI" in the bar asks at once), through the
installed Claude Code like the app's other AI
questions (a recipe of the reader service: web search only, no files, at most $3 and seven minutes a run; never an
API key). It is sent the counted portfolios by id, never by name, each with its value, cash to use, loss budget,
limit for one stock and holdings; and each candidate with its figures, each marked tested or not
("(T)"), its cases and swings, its group, its score and the Watchlist AI's word. It answers with the idea in a few
sentences, BUY or NOTHING, and an amount per portfolio per stock with one reason each; it may buy fewer stocks and
keep more cash, or buy nothing. It runs in the background; the answer is kept under `buy-move-answers`, per portfolio
shown and move (the move's fingerprint: each counted portfolio's cash in hundreds and the engine's picks, so the
day's price moves keep it while cash spent or other picks ask anew), at most 10 a portfolio.

The box shows the AI's move first once it answered, tagged "AI · not tested", with the engine's split one click away
("Use it"); the engine works out the figures of the AI's amounts and flags what they break (above), never changing
them. Where the two differ, a row shows the other's amount beside it, and a portfolio's part says what only the other
buys there. Which move is in use is not saved.

## The AI's review of the Buy plan (until 2026-11-29)

Until "This week's buy" replaced the Buy plan box, "Ask AI to review" sent the plan to the AI
(`tools/claude/buy-plan-review.js`): KEEP, MORE, LESS (by up to 50%) or DROP for each pick with a reason, up to two
stocks for a second look and what to watch, told what the Watchlist's AI said of each pick. The reviews are kept under
`buy-plan-reviews`, per portfolio and plan (each pick as SYMBOL:DOLLARS), at most 10 a portfolio.
The page no longer asks for reviews; the ones kept are what the shadow books' rule "ai" applies (`review-view.ts`).

## The shadow books (`tools/shadow/`)

Each week, after the daily recording, the recorder buys on paper what each rule would buy: for a made-up $10,000 in
cash (the reference book) and for each portfolio with cash to use. The rules: the Buy plan (without the Watchlist's
AI), the plan from the Watchlist AI's picks (`watch-ai`: once that AI was asked about any stock marked DIP in the
past week; all cash when it says buy some of none), the AI's changes (for a
portfolio the AI reviewed in the past week, its KEEP, MORE, LESS and DROP applied to that week's plan), the AI's move
(`ai-move`: for a portfolio a move of the past week counted, that move's amounts there, the rest of its cash kept,
all cash for "buy nothing", scaled down to the week's cash when asked with more), the app's split
of every DIP, equal dollars, by own swings, one bet per group, the market fund. They are kept under the store key `shadow-books`, never in the daily log, and each week is judged on
all its money (cash kept included) at 4 and 13 weeks (too early) and at 26 weeks. The box's "Rule scoreboard" shows
the reference book's figures from `shadow-status`, "too early" until 8 weeks are judged.

## Known limits

- The model is a normal curve fitted to two tested cases; real falls have fatter tails.
- A year of daily prices measures how stocks move together loosely, and in a crash they move together more than
  any past year shows; the lift for a fall is set on one test (#8).
- The look-through sees only a fund's ten largest holdings.
- The weights and the context points are choices, and so is the way the picks are given to portfolios. Until #13
  is judged, the move is a reasoned default, not a tested one; the AI's move is an opinion, recorded forward as
  `ai-move`.
- The plan uses the past year for swings and correlation only, never as an expectation of returns.
