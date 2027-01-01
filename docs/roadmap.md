# Roadmap

One item a day, taken from the top. How a day works, and who does what: [the team](team.md).

**Where it is going:** the Watchlist says what changed, what is worth a look and why; the Portfolio says how it is
really doing, what could hurt it and what to do next. Suggestions get smarter with better data and AI, and each one
says what it rests on: Tested, Estimate, Context or AI ([PRODUCT.md](../PRODUCT.md)).

**Reading an item:** *Why* is what it gives the reader, *Done when* is what has to be true to call it finished.
*Status* is `todo`, `done (PR link)`, `blocked (what on)` or `needs the owner (the question)`. An item with an open
pull request is taken, whatever its status here says. An item that proves bigger than a day is split here, and the
first part is done.

The team works through this order without asking. The owner can change it at any time by moving items or saying so;
numbers are names and stay as they are. When fewer than five items are `todo`, the product-lead adds new ones that serve
"Where it is going".

## Next: see clearly

### 1. Tests run on every pull request
Why: a daily change is safe to merge only when every test ran on it, and nothing runs them today.
Done when: a GitHub Actions workflow runs `test:tools`, the page's tests and the build on each pull request and on main.
Status: done ([PR 17](https://github.com/maimas/stock-screener/pull/17))

### 2. What changed on the Watchlist
Why: the Portfolio view says what is new since the last logged day, the Watchlist does not. A daily look should take ten seconds.
Done when: the top of the Watchlist lists new and lost marks, unusual moves and cut or raised analyst targets since the last logged day, each a jump to its stock, and nothing on a quiet day.
Status: done ([PR 20](https://github.com/maimas/stock-screener/pull/20))

### 3. Sold positions are kept, with their result
Why: a sold stock leaves the portfolio and its gain or loss is forgotten, so nobody can tell how the decisions did.
Done when: a recorded sale is kept with its day, shares, price and result; a list shows them; undo and import/export carry them.
Status: done ([PR 22](https://github.com/maimas/stock-screener/pull/22))

### 4. What a WATCH stock is waiting for
Why: a mark says "not yet"; the reader wants to know what would change it.
Done when: a WATCH stock's details name each condition it misses and, where price alone decides, the price at which it would be met, taken from the mark's own rules.
Status: done ([PR 23](https://github.com/maimas/stock-screener/pull/23))

### 5. The portfolio's worth, day by day
Why: there is no history of what a portfolio was worth, so no chart or honest return is possible. Every day not recorded is lost.
Done when: the daily recording keeps each portfolio's worth, cash and money put in or taken out, in the database only.
Status: done ([PR 24](https://github.com/maimas/stock-screener/pull/24))

### 6. Results calendar
Why: results are the biggest planned risk to a stock, and today they are seen one stock at a time.
Done when: one view lists the next four weeks of results for watched and held stocks, with the share of the portfolio each one puts at stake.
Status: done ([PR 25](https://github.com/maimas/stock-screener/pull/25))

### 7. How good the AI's views have been
Why: the AI says BUY SOME, WAIT or AVOID; its record over all stocks is not added up.
Done when: a small table sets the typical result after each word beside the market over the same days, with the number of views, and says "too early" while they are few or young.
Status: done ([PR 27](https://github.com/maimas/stock-screener/pull/27))

### 21. A test plan for the Signals score
Why: the page shows a score of 0 to 100 that nobody has tested here, and a reader may already lean on it. The question: did stocks with a high score go on to beat the S&P 500, and the low-scored ones?
Done when: the question, the data as it was known at the time, the period, the costs left out and the pass marks are written in `tools/signal-backtest/README.md` before any result is seen, with a list of which parts of the score are in the test and which are not.
Know first:
- *Looks testable now:* momentum (prices), and the parts of quality, value and capital that come from yearly statements, each used only from its filing date (`investors_common.mjs` does this from 1995 on). Check each figure's history before counting on it. The backdrop's FRED series go back as well, but some were revised later.
- *Has to wait:* the Expectations part (forecast changes, insider buying), free cash flow and days to cover have no data in the score today. Gross margin was not rebuilt in the earlier tests, and the score takes it, price-to-cash-flow and company value from today's figures. Analysts' figures are only kept since the daily log and the weekly broad record (2026-11-29) began.
- So the test is of a reduced score, and the page must say so. Today's figures never stand in for past ones: that would look into the future.
- The stock lists hold companies that exist today, which flatters every result, and the README says which lists were already used for which question. A test on used stocks is said to be weaker, or waits for new data.
Status: done ([PR 28](https://github.com/maimas/stock-screener/pull/28))

### 22. Run that test, and act on it
Why: this decides whether the score may inform a decision.
Done when: the result is recorded, pass or fail, and the Signals page says in plain words what was tested, what was not, and how high scores did against the S&P 500. The score's weights are not fitted to the result.
Know first: the plan is pre-registered #14 in `tools/signal-backtest/README.md`. It is run once, as written, on the download it names (`signals_cache.json` in the checkout, not in git: do not delete it), and before anyone edits `research-signals.ts`: a changed score needs a new plan.
Needs: 21
Status: todo

### 27. Do dips work better while the longer trend is up?
Why: DIP looks for a growing company whose price fell, almost the opposite of buying winners. If dips in a falling longer trend do worse, the reader should be warned.
Done when: a test with its pass marks written first compares DIP stocks with the longer trend up and down, against each other and the S&P 500, and its result is recorded, pass or fail. Only if it passes, a DIP stock with a weak longer trend carries a warning in its details that quotes the test. The DIP mark itself does not change.
Know first:
- Part of this was tested: a price above its 200-day average added nothing on new stocks (+0.5 points, "What the app's verdict uses" in the README). This item needs a different measure of the trend, chosen once and in advance, such as the 12-month change without the last month. It is not a second try at the 200-day rule.
- The README says no unused stocks are left for questions on weekly prices. Used ones can only suggest an answer; the warning waits for data not looked at yet, such as the broad record as it grows. If that is what it comes to, write the test down, mark this item `blocked` with the date it can run, and go on.
- A split that does not fit a day: the written test first, the run second, the warning third.
Status: todo

## Then: decide better

### 8. Performance against the market, over time
Why: the reader's first question about a portfolio is whether it is worth the effort.
Done when: a chart shows the portfolio's return with money put in or taken out removed from it, beside the market's.
Know first: the worth and the money put in are kept since 2026-12-29 (item 5). A dividend or interest entered as more cash counts there as money put in, so the return leaves it out unless this item changes that.
Needs: 5
Status: todo

### 9. Dividends in "Vs the market"
Why: leaving them out shortchanges both sides of the comparison.
Done when: [PR 10](https://github.com/maimas/stock-screener/pull/10) by nicus90 does this and conflicts with main. If it is still not merged, the team brings its commits up to date on a branch of its own, keeping their authorship, and leaves PR 10 itself to its author. If its author has picked it up again, skip this item.
Status: todo

### 10. Analysts' forecasts, rising or falling
Why: changes in forecasts say more than their level. The daily log already keeps the profit and sales forecasts, so no paid source is needed.
Done when: a stock's details show how its forecasts moved over the logged weeks, tagged Context; the Signals page uses them once enough stocks have enough days.
Status: todo

### 11. What a bad market would do to this portfolio
Why: the bad case is known stock by stock, not for a market-wide fall.
Done when: the Portfolio view estimates, in dollars, the loss in a few named past falls from each holding's own link to the market, tagged Estimate, with the holdings that drive it.
Status: todo

### 12. Where the risk sits
Why: a stock can be 5% of the money and 20% of the risk.
Done when: each holding shows its share of the portfolio's risk beside its share of the money, from the model in `mix-model.ts`, tagged Estimate.
Status: todo

### 13. Your own target mix, and what is off it
Why: the plan limits one stock, not one sector or one group of stocks that move together.
Done when: the owner can set limits for a sector and a group; the page says which are passed and by how many dollars, and the buy keeps to them. It names no stock to sell: only the owner's own limit does.
Status: todo

### 14. Why I bought it
Why: a decision can only be learned from when its reason was written down.
Done when: a purchase takes an optional one-line reason and "I am wrong if..."; both show in the stock's details and when the position reaches 6 months.
Status: todo

### 15. Two stocks side by side
Why: "this one or that one?" is the question before a purchase.
Done when: two to four stocks can be compared on the figures their details already show, differences first.
Status: todo

### 16. Insiders buying their own stock
Why: a free, public signal (SEC Form 4) with published evidence, missing from the Signals page.
Done when: purchases on the open market by insiders in the past 90 days show in a stock's details, tagged Context.
Status: todo

### 26. How much a stock usually moves on its results day
Why: the results calendar says when a stock reports and how much of a portfolio is in it, not how far such a day has moved it before.
Done when: a stock in the results calendar, and its details, say the typical size of its move on past results days, up or down, tagged Estimate, with how many reports it rests on, and "not known" when they are too few.
Know first: a report before the market opens moves that day's price and one after the close the next day's, and the source's time of day is unreliable, so the rule for which day counts comes first.
Needs: 6
Status: todo

## After that: AI that works for the reader

### 17. The morning brief
Why: one short answer to "what matters to me today?" across the Watchlist and every portfolio.
Done when: once a day the AI writes at most five lines from the facts of 2, 6, 11 and the plan; each line links to its source on the page and is tagged AI. No dollar amount or account name goes into the question.
Needs: 2, 6
Status: todo

### 18. For and against, before a buy
Why: one AI view agrees with itself. Two that argue show where the doubt is.
Done when: for a stock on the buy list, one run argues for, one against, and a third says what would settle it; shown beside the plan, tagged AI, and recorded so 7 can judge it.
Status: todo

### 19. Is my reason still true?
Why: what is written in 14 should be checked when news comes, not remembered at a loss.
Done when: for a held stock with a reason, the AI says once a week whether it holds, weakens or broke, with its sources.
Needs: 14
Status: todo

### 20. Ask about my portfolio
Why: some questions have no box on the page.
Done when: a question in plain words is answered from figures the app worked out, each one named; the AI computes none of its own, and says so when the app has no answer.
Status: todo

### 23. How the decisions did
Why: the page can show whether following the plan, the AI or neither served the owner best.
Done when: past steps are set beside what was done and what followed, with the number of cases.
Needs: 3, 5
Status: todo

## Upkeep, one in every ten days or when it hurts

### 24. Angular, one major version at a time
Why: the app is on Angular 16, several versions behind. Newer ones bring security fixes.
Done when: one major version up, every test passing, no change on the page. Repeats until current.
Needs: 1
Status: todo

### 25. A shorter guide to the page
Why: `docs/what-the-page-shows.md` has grown to 120 KB of history, which slows every change to it.
Done when: it says what the page shows now; the history of decisions is in a file of its own. Nothing is lost.
Status: todo

## Questions for the owner

None of these holds up the work.

- Should the app send a desktop notice when a mark changes? It shows none today, by choice.

## Checked

- 2026-12-27: the Signals page's market backdrop receives its economic data (FRED). All 8 series arrived in a browser on the sandbox server. The Docker app was not checked.
