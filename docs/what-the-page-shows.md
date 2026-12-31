# What the page shows

This file describes what the page shows and how it is laid out. How to run the app is in the [README](../README.md).

## Two views: Portfolio and Watchlist

The app has two views, with a link to each in the bar at the top.

| View | Address | Its question | What it holds |
|---|---|---|---|
| Portfolio | `/portfolio` (also `/`) | What do I own, and what do I do? | A bar (which portfolio, every setting once, "Ask the AI"), a head (the AI's conclusion, the risks, the portfolio now and after), one box for what there is to do (one table: what you own, what this week's buy adds, what it leaves out), "What you sold" once a sale is recorded, and "How the plan was tested" |
| Watchlist | `/watchlist` | What is on sale? | "What changed" on a day something did; "Results in the next 4 weeks"; "Dip candidates" across the top (how many stocks carry each mark, where the market stands, what the mark was worth in tests, and the stocks marked DIP as a table); "How the AI's views turned out", once the AI gave a view; and "Your lists" under it, with each stock's details |

The Watchlist finds, the Portfolio sizes. One thing travels between them: a stock marked DIP on the Watchlist
shows on the Portfolio view in "This week's buy", as a pick with its amount or among the stocks left out. (Its
details on the Watchlist used to say that size too, under "Where it fits"; the owner had it taken out: "it should
not be in the watchlist". A size is on the Portfolio view only.)

Both addresses are one page (`pageView` in `src/app/app.routing.ts` matches both, `DashboardComponent` tells the
page which view to show). The view that is not shown is only hidden, so going from one to the other loads no price
again and an open row is still open on the way back. A click on a stock anywhere on the Portfolio view goes to the
Watchlist and opens that stock's details there.

## The Portfolio view, top to bottom (since 2026-11-29)

The owner, 2026-11-29: "I need a clean view of the portfolio - no noise ... and a clean what to buy", and then "a clear
portfolio visualization, risk highlights, buy and rebalance opportunities - AI native". Until that day the view was
four boxes ("This week's buy", "Your plan today", "Could add", "How the plan was tested") that said some things
twice and one stock with two amounts. It is now:

1. **The bar** (its shape since 2026-11-30; the owner, of five prototypes of the header: "I like #1", then "the
   portfolios would be nice to be represented as tabs with green/red/neutral dot to signify action"). The
   portfolios are tabs, and a dot after each name says what its plan asks for today: red, something to sell; green,
   something to buy; amber, something to decide (your call on a stock, a setting, a price); grey, nothing. A plan
   that asks for several has a dot for each; the words ("to do: SELL SOME 1 stock, BUY 3 stocks") are at the
   pointer. The tab shown is joined to one strip, read downwards: "To do" (what there is to do, named once), with
   "Settings" and "Ask the AI" at its right; a row of figures; the AI's conclusion; the risks; the portfolio drawn
   (the last four are the head, below). "Settings" says what is set ("8% a stock · 5% this week's buy · keep 10%")
   and opens every setting once: Cash, "Most I can lose on one stock", "Keep outside stocks", "Take a profit at",
   the "Loss budget" of this week's buy for this portfolio, and "Also count" (the other portfolios the buy counts
   and spends from); Escape or a click elsewhere closes it, and a limit that reads like dollars typed as a share
   turns what the button says amber. The page asks the view's AI by itself (the owner, 2026-11-29: "AI needs to trigger automatically so that
   I don't have to click the button"): the AI on the holdings, then the buy's AI (one after the other: the reader
   on this computer answers one question at a time), a few seconds after the view is in sight with today's prices
   and what the AI last answered is out of date (no reading of today, another stock held, a step of the plan that
   is not the one it was asked with, another buy). Each thing once, at most three times a day for each question
   and portfolio; a question the AI was too busy for is asked again after a moment, and a buy changed by hand ("×",
   "Put back") is asked about by the button only. "Ask the
   AI" in the bar asks at once; its label and tip say what a click asks and what it costs, and it is grey with the
   reason when nothing can be asked. "Export" and "Import" stand with the portfolio's links, at the end of the row
   of tabs; where the portfolios are kept is said only when that is not the database. Under "To do": what the plan
   says the settings lack (START HERE, YOUR LIMIT), what changed since yesterday (nothing on a day nothing did), a
   notice with its Undo, and, when the plan cannot be worked out, that with "Try again".
2. **The head**, in the strip, a row a thing. First what acting changes, as figures: what the portfolio is worth,
   its cash, the biggest group, what is over your limit, all at their bad case (buying with cash makes it larger:
   cash cannot fall), the purchase against its loss budget; each as "today → after the steps" where a step
   changes it. Then what the AI concluded, on one row behind the mark "AI" (not tested: said at the pointer): of
   what is held, then of this week's buy, with when it was asked and its sources; a sentence longer than the row
   is cut, "more" opens it, and the page remembers that.
   Then the risks as chips, in a row of their own, each a jump to its stock's row: a stock over your limit (red, tested), a group of stocks
   that moved together from two fifths of the portfolio (amber; red from half; a fact about the past year, not a
   tested reason to sell), results within 3 weeks, holdings that swing beyond what the tests saw, a holding at
   your level for taking a profit, a holding without a price. Last the portfolio drawn as a bar, a part a
   stock, the groups in their colours and cash last: today, and after the steps under it (what the plan says to
   sell down, and what this week's buy buys here). A part says its name where it has the room; the stock the plan
   says to sell down is outlined in red today; after the steps a part says what they take from it or add to it
   ("AMD · −$1,984"), and a stock not held today is hatched. Beside each bar, what every group, the stocks in no
   group and the cash come to on that side, one under the other: these are also the key of the colours. Nothing
   in the head is a new reason to buy or sell.
   **The portfolio "Alpaca (practice)"** (since 2026-11-30, only with Alpaca's keys set: see the README). It is the
   owner's practice account at Alpaca, copied in by the app's server: when the page starts, when it comes back into
   view, when that tab is chosen, after every order and cancel, and before the daily recording. Alpaca keeps its
   record, so on the page it cannot be renamed or deleted (once Alpaca's keys are taken away it can be deleted,
   and then stays gone), its cash cannot be typed ("as of 14:05" beside it says
   when it was copied; "Alpaca is not answering" when the last try failed and the copy is an older one), its
   holdings have no "Bought more", "Sold some" or "Edit", and nothing in its table is recorded by hand. Whatever the
   page saves, the server puts Alpaca's cash, holdings and week's buys back; the limits the owner sets on it are
   kept. It counts no other portfolio and none counts it: the money is not real. Its cash is Alpaca's less the buys
   still waiting, so the plan sizes from money not already promised. Its "Settings" also hold "Trading" (off until
   turned on), "Most per order" and "Most per day": the two limits are on buys; a sale spends nothing, and can
   never be more than the shares held less the sales still waiting.
   In its table, a stock to add with an amount in use and a stock the plan says to SELL SOME have "Order…" where
   "Bought…" and "Sold…" stand elsewhere (not ORDER PRICE, not KEEP, not the AI's word on a holding). It opens the
   order under the row: "Shares" (the amount ÷ the latest price, rounded down; for a sale never above the shares
   held), "Price limit" (the order fills at this price or better, today only), the cost, and "within your limits"
   or the limits' reasons. Both numbers can be changed. Nothing is placed until "Confirm order": that is the one
   place an order is sent from, once; Enter in a field sends nothing. While the order is on its way the panel
   cannot be closed. When no answer comes, the panel says that the app does not know whether Alpaca took the order,
   offers nothing again by itself, and the page copies the account so that the order shows if it is there. An order still waiting at Alpaca stands in its row in place of the button
   ("waiting: buy 2 at $300.00") with "Cancel order"; one whose stock has no row any more (a buy placed is one of
   the week's buys, so it is proposed no more) has a row of its own in the part "Waiting at Alpaca", after the
   positions and before the stocks to add: the stock as the Watchlist has it, the order's dollars under "Value",
   "ORDERED buy 2 at $300.00" under "The plan" (with "3 of 8 filled" when part of it has filled), and "Cancel
   order". The part's line says how many orders wait and how much they set aside. (They were one line of words
   over the table at first; the owner, with orders in it, 2026-11-30: "I am not seeing my alpaca orders".)
   A buy that still waits is not bought: the sentence under the stocks to add says "Ordered this week, waiting at
   Alpaca: …" for it and "Bought this week: …" only for what has filled. And the strip counts the money set aside
   in "Worth" and names it after the cash ("In waiting orders $600"), so the account is not called worth less
   while its orders wait. That money is part of the worth everywhere: "Most I can lose on one stock", the loss
   budget, "% of total", the group shares and the two bars are all taken of stocks + cash + what is set aside, and
   the bars draw it as a part of its own, "In orders". The cash stays the free cash, so the buy spends only money
   not promised. (An audit of the view's figures, 2026-12-01: at first only "Worth" counted it. A holding at its
   limit was then told to SELL SOME only because a buy was waiting, the loss budget shrank with every order, and
   the bar said "cash 100%" beside "In waiting orders". With every dollar in orders and nothing held, the page
   said "Enter your cash".) This portfolio is sized in whole shares, since its orders are whole shares: its rows
   show amounts that can be ordered. When the last try to copy the account failed, a line over the figures says
   so and of when the copy is.
   What the same audit corrected on every portfolio: a zero has no sign ("$0", where "+$0" stood); "Worth" says
   "at least" when a stock held has no price; "Over your limit" says after the steps what a typed buy puts over
   it, and its help says that the plan lets a tenth over pass, as the bad case's own sentence now does ("$160 over
   your limit of $4,000: the plan asks for a sale only from a tenth over it"); the shares after the steps add to
   100% when the buys cost more than the cash; the heading of the strip names whatever the tab's dot stands for
   (a limit to set), where "Nothing to do today" stood over an amber dot; a tab says BUY only where there is cash
   to use; the day is read from the clock, so a tab left open over midnight no longer counts from yesterday or
   writes the new day's prices into yesterday's entry of the log.
   The week's loss budget is one budget for one mix: what a portfolio bought this week (recorded, or ordered at
   Alpaca) and what "This week's buy" still buys are held to it together, as a bad half-year of all of it. The
   row of sums says so ("with this week's earlier buys, together about −$990 of your $1,000 loss budget") and the
   strip's "Loss budget" shows the same two figures. Each purchase used to be taken off the budget at its own bad
   case, far more than the same stock took while it was planned in the mix, so the rest of the plan shrank after
   every purchase: of four picks of $1,237 three of $952 were left after the first. Bought row by row, the plan
   now keeps its size.
   Smaller things the audit set right: a gain under half a dollar is shown in cents ("−$0.45", where "$0" stood
   beside a red percent); the sum under "Value" adds the rows as they show them, like every other sum, and says
   at the pointer what the stocks are worth to the cent (it was the sum before rounding, a dollar off its column);
   "The market" says nothing on the day of a purchase and compares from that day's close on (the last close was
   yesterday's, so it showed the market's whole day beside a stock bought minutes ago); a stock sold again within
   the week is no longer one of the week's buys; a holding at Alpaca is dated by the trading day of its fill in
   New York; what is set aside for waiting buys is never counted above the account's cash; "Order…" is off on a
   row whose order was just placed until the account has been copied again; the cost in the order panel is at the
   price as it is sent, to the cent; a fourth, fifth and sixth group have colours of their own; the help of
   "Group" and of "Biggest group" says that the stocks of a letter moved closely together on average; a "Point
   out" chip counts a stock once (one held and left out of the buy has two rows); "In your biggest group" is the
   group the strip names, at any share; a letter is called a group only when two of its stocks are there; a row
   with a dash under "Watchlist AI" or "The plan" comes last whichever way the column is ordered, and a first
   click on "Portfolio AI" puts the rows that differ first; of an order partly filled the sentence says what was
   bought and what still waits; a buy that was cancelled no longer counts toward "Most per day".
3. **One box for what there is to do.** It is named by the strip's "To do" line: "To do: SELL SOME 1 stock · BUY 4
   stocks", "To do: BUY 2 stocks in Savings" when the buy is in another portfolio it counts, or "Nothing to do
   today". In it, of the plan's steps about holdings, the two no row can say (NO PRICE, ORDER PRICE), then **one table**
   (since 2026-11-29; the owner: "more of a table format with AI sugestions and considerations of the protfolio
   plus watchlist info - the portfolio needs to clearly show positions plus sugestion and new additions if any"):
   - **Its parts**: "Your positions" (a stock a row, then a row that sums them and a row for the cash), "New
     additions" (what this week's buy buys, a part for each portfolio it buys in, each summed up against its loss
     budget), and "Not this week" (the stocks marked DIP the buy leaves out, each with why; closed until asked
     for, open when the buy buys nothing).
   - **Its columns**, in four runs named over them. *Your position*: Stock, Group, Value, % of total, Gain $, Gain %,
     The market (since you bought the stock; for a purchase more than a year back, from the last weekly close before
     that day, and the last monthly one beyond five years), Against it (the gain less the market's). For a stock to add, Value is the
     dollars the buy adds ("+$1,868") and % of total its share after the purchase, what is held of it counted;
     the row of sums adds each column as its rows say it. A stock not held (one to add, one
     left out, an order that waits) has a dash in the gain columns, the market's and "Against it": they are the
     position's gain against the market since it was bought, and it has no position. (They said its price since
     the Watchlist marked it DIP; the owner, 2026-11-30: "the gain column shows gains where we actualy have
     not gains". That sentence is now at the pointer on the dash under "Gain %".) *Risk*: Bad case and Good case, in dollars; only a stock marked
     DIP has them. *From the Watchlist*: its mark with how far it dropped, the Watchlist AI's word as a tag, how
     many of its holders are in profit. *What to do*: "The plan" (the tested plan's step for a stock held: SELL SOME
     with what to sell and what to keep, YOUR CALL, KEEP, NO OPINION; for a stock to add, BUY with the dollars in
     use, which can be typed over), "Portfolio AI" (its suggestion beside the plan's: "wait until Dec 20", "sell
     now", "fine", "watch", "rethink"; for a stock to add "agrees", "buy more: $2,800" or "buy less" with "use it",
     "not this one", or "in Savings: $700" where it would buy the stock in another portfolio counted; what it said
     of a step is shown only while the plan still says that step, and a wait only before its day). A column
     "Weighed most" (the one fact that weighs most on the row) was removed on 2026-11-30 at the owner's word: it
     repeated what the head, "Point out" and the other columns say, and why a stock is bought or left out this week
     is at the pointer on its BUY or NOT THIS WEEK.
   - **A row opens** on a click to the stock's details as the Watchlist shows them, under what each voice says and
     why (the plan, the Portfolio AI, the Watchlist AI). A stock held has "What you own of it" there, with the
     forms that record a purchase or a sale ("Sold…" in its row goes there); a stock not held has "Bought…".
   - **Over it**: "Point out" (chips that fade the rows they are not about: to decide, where the AI differs from
     the plan, over your limit, behind the market, results within 3 weeks, in your biggest group), and where the AI
     stands. A click on a heading orders the rows of every part by it; Shift+click adds a column.
   - **The plan stays the plan.** The AI's suggestion never changes a step or an amount by itself: its amounts stand
     beside the engine's until "use it" (one row) or "Use the AI's amounts" (all). A stock the AI would wait to
     sell is still over your limit, in red, with the plan's SELL SOME beside the AI's "wait until".
   - Under it: the plan's notes on buying (HOLD BACK, GOOD TIME, HOW MANY) and what the plan did in its test.
   Until that day the box had two tables, "What you own" and "This week's buy"; where a section below still names
   one of them, read the part of the table.
4. **How the plan was tested.**

The plan itself did not change: the same steps fire on the same days. Its BUY line and "To do today: BUY." are no
longer shown, because the buy is the BUY. The sections below describe each step and each part; where one still
says "Your plan today" as a box, read the bar and the box above.

## The plan's steps

Each line of the plan is a verb, the stocks with their dollar amounts, and one short sentence written for someone
new to investing. Nothing on a line opens or expands.

| Step | Meaning |
|---|---|
| WHAT'S NEW | Not a step: what changed since the last day in the daily log (stocks that joined the ones to buy or left them, a holding that passed 6 months, the market turning fearful or calm), or that nothing did |
| NO PRICE | A holding whose price did not load: the plan leaves it out until the prices are reloaded, and the line says where to reload |
| YOUR LIMIT | Shown until you enter your own limit: the amounts assume the starting one (10% of the portfolio lost on one stock) |
| START HERE | Only for a portfolio worth nothing yet: enter your cash, so there is something to work amounts out from |
| SELL SOME | A holding that could lose more than the limit in a tested bad half-year, with the amount to keep |
| YOUR CALL | A holding older than 6 months. The line has both results of the two tests that went on for 6 months more (ahead of the market on one list, not clearly on the next), so the plan has no rule |
| YOUR LEVEL | Only once you pick a level under "Take a profit at": a holding bought as a DIP, in its first 6 months, that is up that much on what you paid. It reports, so it is not among what there is to do; selling is your decision. KEEP stays as it is, and the stock's row says "your level: up 18%" beside it |
| HOLD BACK | Only once you set a share under "Keep outside stocks", and while your cash is more than a tenth short of it: what was set, what the cash is, and how much it is short. It names no stock to sell and does not say to sell. While it shows, BUY stays a line but is not among what there is to do |
| GOOD TIME | Only while the market is fearful (VIX 25 or more). The line is the Watchlist's own of the same fact: "Market fear high (VIX 26.8)", what stocks bought then made against calm months, and that fear can get worse first |
| BUY | Not shown as a line since 2026-11-29: "This week's buy" is the buy. The step still counts the stocks marked DIP that could be added, and what can be added to one you own is in its row of "What you own" ("add 8.4% ($840)") |
| HOW MANY | Beside BUY while the plan covers fewer than three of the portfolio's stocks: three or more rather than one |
| ORDER PRICE | With a level picked under "Take a profit at": the price of a sell order at that level for each such holding that is still under it. It is there every day, so it is not among what there is to do |
| KEEP | Holdings the plan covers (a DIP today, or bought as one less than 6 months ago): kept for 6 months, not sold early. Not a line: said in each stock's row of the table |
| NO OPINION | Holdings the tests do not cover. Also said in the stock's row |

The plan is: buy stocks marked DIP, three or more rather than one; put no more into each than fits the limit
(the sizes the page shows are smaller: an equal share of the risk, see "What could be added" below);
keep each for 6 months and do not sell early. Every step is a rule that passed a pre-registered test on stocks it
was not found on; where the tests say nothing, the step says so. Two things were tested and are deliberately not
in the plan: a way of choosing among DIPs (the fastest fallers first was not dependable inside a given week;
the one least tied to what you own earned less) and keeping for a second half-year (it beat the market on one
list and not on the next).

How many to hold was tested on 30 years of prices (pre-registered #8): three stocks that dropped, held together
for 6 months, had a milder bad half-year than one alone: 1 in 10 lost 22% or more, against 33%. The average was
the same, and three together still lost money more often than not when the market fell. It says how many, never
which.

Does it make money? Asked directly on 202 stocks never used before (pre-registered #7): yes, +9.3% over 6 months
on average, and no more than the market, which made +10.2% over the same weeks. Under the plan's lines a strip of
figures says exactly that, from the numbers the test recorded, with the loss beside the average: "In tests on
202 new stocks, over 6 months", then "DIP, on average +9.3%", "The market +10.2%", "Against the market −0.9
points", "Beat the market 4 in 10 DIPs" and "1 in 10 DIPs lost 31% or more". "DIP, the typical one"
stood beside the average until the owner found it made no sense (2026-11-29: "worst and best case should be
sufficient"); the page shows a bad and a good case and nothing between them. It is
the same strip as "Dip candidates" shows on the Watchlist: both views quote the newest test, by the owner's choice
(2026-11-26) between it and all the tested lists pooled; the pooled figures are behind "How to read this" on the
Watchlist. "Beat the market" came on 2026-11-27: a review found that the strip never said DIP did worse than
the market in that test, and that the reader had to compare three small figures beside a column of green badges;
the owner chose, of three ways, a figure of the same test with its name. Two more reviews still found the reader
subtracting "+10.2%" from "+9.3%", and on 2026-11-28 the owner said yes to "Against the market": the gap in points,
worked out from the two figures as shown, right after the market. The sentence under a DIP's pointer,
and the same in "Read these details in sentences", gives the strip's figures with the strip's names.

Amounts show from the first visit. Until you enter "Most I can lose on one stock" at the top of the box, the
plan starts from 10% of the portfolio (the starting value chosen on 2026-11-22; `DEFAULT_LIMIT_PERCENT` in
`src/app/watchlist/sizing.ts`), and says so in its first step. A 10% limit lets up to about a quarter of the
money into one stock of the riskiest kind, which leaves room for the three or more the plan asks for.

### Two limits of your own, and how far your stocks are one bet

The plan sizes each stock so that a bad half-year for that one stock stays within "Most I can lose on one stock".
That says nothing about all of them falling together, which stocks of one kind do. Two things on the page are
about that:

- **"Keep outside stocks"**, the third field of the box, is a second limit of your own: the share of the portfolio
  to keep in cash, the one part that cannot fall with your stocks. It is empty until you enter a share. Under the
  fields the page says what that share is in dollars and whether your cash covers it ("20% of this portfolio is
  $2,000: your cash is $500 short of it."). "This week's buy" only uses what is above it. It is your
  number, like the limit: no test is behind it. What it costs is the result of the money that is not in stocks.
  - The plan's line HOLD BACK ("You set 20% to keep outside stocks; your cash is 9.9%: $10,100 short.") waits
    until the cash is more than a tenth short: the amount to keep is a share of what the portfolio is worth, so it
    moves with prices every day (and shrinks when the stocks fall). The sentence under the field and the split say
    a smaller gap to the dollar.
  - The line's amount is what would have to move from stocks into cash. New cash closes the gap too, but it takes
    more, because new cash also makes the portfolio larger: the line's reason gives both amounts, and says that
    the plan does not say which stock to sell, or that you should.
  - While HOLD BACK shows, BUY stays a line with its sizes, but it is not named in "To do today": with the cash
    under what you keep there is nothing to buy with.
  - While a stock has no price, the portfolio is worth more than could be counted, so the amount to keep is the
    least it can be: the sentence says "at least" and does not say that the cash covers it.
- **How far your stocks are one bet** is said with the explanations of "What you own" (behind "How to read this
  box"), from what each stock is worth today and the year of daily prices the page loads: where the money is ("85%
  of your stock money is in Technology: 7 of your 9 stocks."), how many separate bets the stocks moved like, and
  how many times as much as the market they swung ("Over the past year your stocks moved like about 2 separate
  bets, and about 1.9 times as much as the market."). What a bad half-year for every DIP at once would
  cost is a row at the foot of the table.
  - Only figures that hold up on a year of daily prices are given: shares of the money and sector labels, which
    are exact, and two figures of the stocks taken together. A figure for one pair of stocks, or for the last
    month, is not given: its error is as large as the figure.
  - "Separate bets" is the money-weighted average of the stocks' daily swings over the swing of all of them
    together, squared: 1 when they move as one, as many as they are when each goes its own way, they swing alike
    and the money is spread evenly. Stocks move together more in a fall than in an ordinary year, so the count
    flatters. It is said with "about" unless it is the whole number itself.
  - "Times as much as the market" is the swing of the stocks together over the market's swing on the same days.
    It counts the whole of their movement, also the part that has nothing to do with the market: a few volatile
    stocks swing far more than they follow. It is left out unless the market's prices cover those days.
  - A stock with too little price history is left out and the sentence says so; when the stocks share less than
    a year of prices it says how many months it is about. While a holding has no price the sentence is not shown:
    it would be about fewer stocks than the headline counts.
  - These are facts about the portfolio, not a tested signal: nothing in the plan depends on them
    (`oneBetOf` in `src/app/watchlist/concentration.ts`).

The first line, WHAT'S NEW, makes a daily look short: it compares today with the last earlier day in the daily log
(`src/app/watchlist/whats-new.ts`). It states facts, not a tested signal, and it needs the log to have an earlier
day, which the daily recorder provides. A stock marked DIP that day whose figures did not load today is named in
one sentence of the line ("AMD, ARM, BE and 3 more could not be checked today."), never "no longer to buy" and never a
chip of its own: a failed batch of quotes is not a change of mark. "This week's buy" names the
same stocks ("Not checked today: …, marked DIP when last checked"), since they cannot be sized
(`unchecked` in `src/app/watchlist/portfolio-plan.ts`).

What could be added, and at what size, is shown whether the money is there or not: the cash counts toward what the
portfolio is worth, which the limit and every size are shares of. One line does look at the cash itself: HOLD BACK,
once you set a share to keep outside stocks.

### A level of your own for taking a profit

The plan says KEEP for 6 months, because on average keeping paid more. Taking a profit was then tested for what
it does to losses (pre-registered #9, on the last 202 stocks no test had used): on 201 of them, 42% of the stocks
marked DIP ended the 6 months below what was paid. With a sell order placed in advance at 15% above the
purchase price it was 25%, and the average fell from +10.5% to +4.9%; sold after a week closed 15% or more up,
30% and +6.3%. At +25% the difference did not reach the marks written down beforehand when the test was first
run, and that run decides what is offered. (The figures are those of the test with one faulty weekly price of the
data provider put right, on 2026-11-26. With it a sell order at +25% reaches its marks, by a hair, and is still
not offered: a result is not re-read afterwards into an offer.)

So +15% is offered as one more setting, "Take a profit at", beside the cash, the limit and the share kept outside
stocks. It is "no level" until you pick it, and until then the plan is as it was. With the level picked, two lines
are added and nothing is taken away, for every holding you bought as a DIP that is inside its 6 months (the
stocks that test followed; a holding without a purchase day cannot be one of them, which the sentence under the
fields says):

- **YOUR LEVEL** names a holding whose price is 15% or more above the average price you paid ("Up 15% or more on
  what you paid: the level you set. Selling is your call."). The stock is still under KEEP, and its row still says
  KEEP, with "your level: up 18%" beside it; one that is over the limit is still under SELL SOME.
- **ORDER PRICE** gives, for each of the others, the price to put on a sell order at that level ("ACME at
  $115.00"), rounded up so that an order at that price never sells under the level. Its reason says what such an
  order is (one that waits at a price: a limit order) and that in the test it stood for the 6 months only.
- Under the fields two figures say what the level did in the test, both sides, each beside what keeping gave
  ("In the test at +15%, ended with a loss  25% to 30% of stocks, against 42% when kept" and "In the test at +15%,
  made on average  +4.9% to +6.3%, against +10.5% when kept": each says by itself what it is). The sentence they
  come from, with which stocks the level counts for, is where the pointer rests on them and behind "How to read
  this box". Each line's reason, in "How the plan was tested", says both sides in that test's numbers (how much
  rarer a loss was, whether the bad case was milder, how much lower the average) and what became of the stocks that got that
  far when they were kept. The whole test stands once, under THE PLAN in the same box and behind its "more", as
  two small tables: what keeping and each way of selling did, and what became of the stocks a sale took out early
  when they were kept instead. Both tables hold every way that was tested, the ways the plan does not offer set
  apart under "Not offered: under the marks written down before the test, the first time it was run".

Neither line tells you to sell or stands under "To do today": they report your own level on your own holdings. What the test leaves out is said
with it: weekly prices; a sell order filled at exactly its price; the money left idle after a sale, so "a loss is
rarer" is about that one stock; a market that rose for 91% of the positions; and looking less often than once a
week catches fewer of them. Only what passed on the first whole download is offered, whatever a later download
says (`TAKE_PROFIT_REGISTERED` in `tools/evidence/figures.js`); `tools/signal-backtest/README.md` has the test.

## This week's buy: what to buy, where, how much, and why

"This week's buy" is the first box of the Portfolio view and the one that picks (the owner, 2026-11-28: "the best
decision is made on picking for a buy along with risk mitigation factors"; 2026-11-29: the buy move first, weighed
from every angle, across the portfolios). It covers the portfolio shown and the ones ticked under "Also count what
you own in": from the stocks marked DIP it picks once for all of them, gives each pick to one portfolio, and sizes
each portfolio's picks within its own cash, its "Most I can lose on one stock" and its loss budget. How it works and
its limits: [This week's buy](buy-plan.md).

- The answer, in a few lines under the title, each with its tag and its reason at the pointer and the keyboard:
  - the AI's move, once asked: its idea in a sentence ("more" for the rest), when it was asked and its sources,
    tagged "AI · not tested"; before that, where its question stands. The page asks the AI by itself (see the bar);
  - the move in use: "Buy $8,995 in Practice and Savings · keep $1,005 as cash", with "(the AI's amounts)" or
    "(your amounts)" when it is not the engine's;
  - the other move, one click away: "The engine's split: buy … · keep …" with "Use it" (or the AI's, the other way);
  - "Buy nothing this week" with its reason, when nothing is worth buying;
  - the bad case against the loss budgets ("Bad case −$1,874, within your $2,635 loss budget"; with several
    portfolios "Bad case −$2,410 in all, each portfolio within its loss budget"): one figure in sight; its tooltip
    says what the portfolios' own bad cases add to (more: they do not all fall together) and all at their bad case
    at once (Tested). Two blind reviews (2026-11-29) read the figures side by side as three answers to one question;
  - why the cash kept stays cash, a portfolio at a time, in the tooltip of the "Buy … · keep …" line;
  - where the picks came from ("Picked from the Watchlist AI's "buy some": 4 of 15 DIPs"), and beside it the
    newest test, tagged Tested ("DIP, on average +9.3% in 6 months · the market +10.2%"): its tooltip says
    whether the mark beat the market there and what this buy adds (the sizes, within the loss budget). A blind review
    (2026-11-29) found the plan's strip saying DIPs trailed the market under "Buy" them, with nothing here on it.
- Which portfolios the buy counts and spends from is "Also count" in the bar at the top of the view, with the
  portfolio's other settings; its loss budget for the shown portfolio is there too (a counted portfolio's is in
  its own part of the buy).
- Amounts the AI gives, or the owner types, that break a portfolio's cash, its limit for one stock, its loss budget
  or one share, are said in red ("Practice: $9,000 is $5,000 more than its $4,000 of cash to use."), never changed.
- A part per portfolio: Cash to use, Buy, Cash kept, Bad case "of" its loss budget (Estimate), Loss budget (a field,
  % of that portfolio) and "Add these to Practice" (the form for several purchases, filled in: it records what you
  bought at your broker; nothing is bought here). No "Whole shares only": the owner found it not needed there
  (2026-11-29); an amount under one share says at the pointer that it takes a broker selling parts of a share.
- Once recorded: "Bought this week: ABCD $250 and EFGH $262. At their tested bad case −$163, taken from its loss
  budget for this week." in that part (the keyboard lands on it); those stocks are not offered again for 7 days, and
  the portfolio's loss budget for the week is what is left. An emptied field, 0, a minus or letters leave the amount
  as it was, and the part says why ("type dollars above 0, or leave it out with ×"): "×" is the one way to leave a
  stock out.
- A row a pick in that part: the stock (its name at the pointer), Buy (a field: typing an amount works out the
  figures of your own amounts; "Back to the AI's move" or "Back to the engine's split" undoes it), the other move's
  amount once the AI answered, Shares, Why (one short reason, "more" for the rest), Against (what speaks against
  it, in sight: a case beyond the tests, results within 21 days, a plan step against buying more), the Watchlist
  AI's word, its bad and good case at that amount, Group, "Every angle" and "×" (leave out). A stock is
  bought in one portfolio only, unless its reason says why.
- "Every angle" (a click or Enter) opens the stock's figures in four groups, Tested, Estimate, Context and AI, each
  figure with its reason at the pointer and on focus, by the names the stock's details use.
- Amounts you typed stay through "×", "Put back" (that stock comes back at the engine's amount) and a loss budget
  changed; they go when another portfolio is shown. "Skip the buy's rows" (for the keyboard) goes on to the folds
  beside them; a share count is a Tab stop only where it says something (less than one share). "Add these to …"
  says in its form when the amounts break a rule.
- Above the parts: each stock you left out ("You left out CCC: the buy is shared out again without it." with "Put
  back", which takes the keyboard after "×"). Closing the purchases form without recording puts the keyboard back on
  "Add these to …".
- Beside them, folded: "Not in the buy" (every stock not bought, with its reason in words: "Not picked: it scores
  48, below 54 for VST, the last of at most 8 picks. Weakest on what is known of it: …", and "Put back" where you
  left it out), "Other ways to split the same money" (the move shown first, with the headline's figures; then the same money
  over the same stocks by "App's split" (each stock's own bad case costs the same), equal dollars, by own swings and one bet per group), "What you really own" (the largest shares with funds opened up into
  their ten largest holdings, now and after this buy), "Rule scoreboard" (how each way of buying did in the shadow
  books, "too early" until 8 weeks are judged), and "How to read this".

Where the move and the tested plan disagree, "What you own" says so in the stock's row ("add 1.4% ($1,439) · not
this week"), the move's reason in its tooltip.

Kept with each portfolio: its loss budget, the portfolios ticked to count, and this week's buys (7 days). Not saved: the
stocks left out, the amounts typed and which move is in use; the AI's answers are kept on the server (below).

## "Could add", folded into "This week's buy" (2026-11-29)

Until 2026-11-29 a box "Could add" listed every stock marked DIP that the portfolio shown does not hold, each
with a size of its own, tick boxes that split the cash between the ticked stocks, a "Your mix" panel and a
side-by-side comparison of the ticked. The same stocks stood in "This week's buy" with other amounts (one stock,
two amounts on one screen). The owner: "I need a clean view of the portfolio - no noise ... and a clean what to
buy", and, of that box, "Fold it in".

What became of it:

| It had | Where it is now |
|---|---|
| Every stock marked DIP the portfolio does not hold | Rows of "This week's buy": the picks, then "Left out (N)", a table that opens on a click (open by itself when the buy buys nothing). With no cash at all they are all under "Left out"; before any cash is entered they are listed as "Marked DIP (N)" under "Enter your cash to see what to buy." |
| "Add" in each row | In every row of the buy, a pick or a stock left out: it opens the form that records a purchase made, under the row. A pick's form starts from its amount; it records into that row's portfolio, a left-out stock into the portfolio shown |
| Dropped, Growing, Swings, Analyst target, Holders in profit, how it fits what you own | Under "Every angle" of the row (a pick or a stock left out), each tagged with what it rests on. There is no choice of columns on the Portfolio view (the owner: "the key and all columns don't make sense in the portfolio - consolidate the info and remove the buttons") |
| "Against" | A column of the buy's rows, in red, as before |
| The tested investor checks (a column) | Tags after a row's reason, in the tested mark's colours, and angles of their own under "Every angle" |
| A size for each stock alone | Gone: a stock has one amount, the buy's. "App's split" (each stock's own bad case costs the same, all the cash) is a row of "Other ways to split the same money": it is the split the forward test (#13) compares the buy with |
| Ticks, the cash split, "Your mix", "Add the N ticked", the side-by-side of the ticked | Gone, with the owner's yes (2026-11-29) |
| The Portfolio AI's word on each stock to add, and on a ticked set | Gone: what to buy is the buy's own AI. The Portfolio AI still says a word on each stock held |
| The stocks that could not be checked today | A line of the buy: "Not checked today: …" |

## What changed, at the top of the Watchlist

"What changed" stands right under the page's tools on a day something did: one button for each stock
that changed, with all of its changes, and a click opens the stock in its own list. On a day without a change, without
an earlier day in the daily log, or while the first prices are still coming in, there is nothing: no heading and no gap.
(`src/app/watchlist/what-changed/`; the rules are in `changes.ts`.) It is context: facts, not a tested signal.

- **The days.** The stocks as they stand on the page are compared with the latest logged day before the newest session,
  and the title line names that day and says of when the prices are ("since Dec 24, prices so far today"). That goes by
  when they were read, not by the clock: a page left open since 11:00 says "prices during Dec 28, before its close" the
  next morning. While the lists load again, what was said stays until the last of them has answered. Before the
  market opens (09:30 in New York) the newest session is the one before: the daily recorder writes a day's row after its
  close, so the prices would be compared with themselves.
- **DIP gained or lost**: "now DIP", or "was DIP, now WATCH". Changes between WATCH and PASS are not said.
- **An unusual price move**, between two closes of the stock's chart: 2.5 times the stock's own daily swing or more (3% a
  day where its history is too short), widened by the square root of the sessions between, and never under 4%. Dividends are
  not counted. A day that moved the price by a share split's ratio is worded as that: "price ×0.50, a share split or a
  real move".
- **The analysts' target cut or raised** by 3% or more, when at least 3 analysts gave one now. It is not compared
  when the logged price shows that the shares were split since.
- **What is missing is never news.** A figure that is missing on either day is not compared, nor is a stock whose last close
  is older than the newest session (its row may be from an earlier load). A stock marked DIP that day which could
  not be checked now is named in a sentence beside the changes, and only when there are any.
- Marks come first, then prices, then targets, the largest first. Of 8 or more stocks 6 are shown, and "Show all" the rest.

Two limits. Who opens the page at noon each day does not see what changed between noon and the close: the recorder's
row of 16:30 replaces the one of noon. And one analyst can move the middle target: the log does not hold how many
analysts there were.

## Results in the next 4 weeks

Under "What changed" and above "Dip candidates", every day: one button for each stock in your lists or in a portfolio
that is expected to report its results today or in the next 28 days, soonest first. A button says the day, how far away it
is and how much of each portfolio is in the stock ("STZ Jan 6, in 7 days · 6.2% of Savings, 3.0% of Brokerage", or "not
held"), and a click opens the stock's details. (`src/app/watchlist/results-calendar/`; the rules are in `calendar.ts`.) It is
context: facts, no test behind them, and nothing about which way a price will go.

- **The day** is the one in the column "Next results". The source does not say which days are confirmed, and they can move.
  No time of day is shown, because the source's is unreliable.
- **The share** is the "% of total" of the Portfolio view: what the holding is worth now against the portfolio's stocks and
  cash. It is not what could be lost. Each portfolio has its own, and they are never added up. The practice account is named
  as one, and a stock only it holds is counted apart ("12 stocks, 3 you hold, 1 in practice only").
- **"Share not known"**: when any holding of a portfolio has no price, a fund too, the shares of that portfolio are not said,
  because the others would look larger than they are. The other portfolios keep theirs.
- **What is missing never passes for "no results".** A stock whose quote or earnings data did not load is named as not
  checked, and one without a next day as "No next date known" (after a report the source can keep the old day for a
  while). "None expected." is said only when neither is the case. "Not held" is said only once
  the saved portfolios are read: before that a button says "checking your holdings…", and "your holdings could not be read"
  when the database does not answer or their record is damaged. A browser with holdings of its own goes by its own copy
  then, as the rest of the page does.
- Funds are left out: they report no results of their own, though the companies in them do.
- While the first prices come in it says "Checking your stocks…"; while the lists load again, the stocks and days stay until the
  last of them has answered, and the shares follow what you change meanwhile. Of 8 or more stocks 6 are shown, with how many there are, and "Show all" the rest.

## How the AI's views turned out

Between "Dip candidates" and "Your lists", once the AI has given a view: a row each for Buy some, Wait and Avoid, with how
many views were judged, how many of those stocks rose, how many beat the S&P 500 over the same days, and the middle change
of the stocks and of the S&P 500. It is a look back, not a test, and nothing on the page acts on it. (The calculation is
`src/app/watchlist/claude-view-record.ts`, the words are in `src/app/watchlist/ai-record/`.) Until 2026-12-31 this
stood only in the hover of the column "AI · not tested", which judged each view up to the latest day; the hover now
says where the table is.

- **Each view is judged once, over four weeks**: from the first logged price on its day or the 3 days after it, to the last
  one 25 to 28 days after it. Nothing logged later is read, so a later price does not change a result. (The log keeps 800 days; a view older than that
  has no price any more and counts as one that could not be judged.) A view is judged from its 29th day.
- **The same word on the same stock** counts again only four weeks after the last one that counted.
- **"Too early"** stands in place of a word's result until it has 10 judged views from 3 separate four-week periods: views of one
  day share one market. Until a word has a result there is one line instead of the table: how many views each word has, or
  the day the first view can be judged.
- **"4 could not be judged"** is said in sight, with the reasons at the pointer and the keyboard: no price of the stock or of the S&P 500 near
  the start or the end, or a price that jumped between them as in a share split.
- The two middle changes are never set against each other: "Beat the market" compares view by view. Dividends are left out on both sides.
- When the views or the daily log cannot be read it says so, with "Try again", and judges nothing; with an empty daily log it says that no view can be judged.

## How the page is laid out

(A log of how the layout came about. Entries that name "Could add" or the box "Your plan today" describe the page
before 2026-11-29; what replaced them is in "The Portfolio view, top to bottom" and in the section on "Could add"
above.)

The page is made for a browser window that fills a large monitor, and still works in a laptop window and on a phone.

| Window | Portfolio | Watchlist |
|---|---|---|
| 2500px and wider | "Your plan today" on the left with "How the plan was tested" under it; "Could add" down the right side of both, the two sharing the window evenly | "Dip candidates" across the top, as wide as the window; under it "Your lists", one under the other, each as wide as the window (the owner asked for them stacked, 2026-11-27) |
| 2300px to 2499px | One column; in "Could add" the table stands on the left and what is said about it on the right | The same as above |
| 1800px to 2299px | The same one column | One column: "Dip candidates", then the lists one under the other |
| Narrower | One column; "Could add" as above while its box is at least 1620px wide, and under its table in a narrower one | The same one column; the table of "Dip candidates" leaves out "List" in a box under 1340px and "Group" under 1200px, as a list does |

- **The answer comes first.** In "Your plan today" the portfolio being shown is the filled button, and the line "To do
  today: ..." is the largest line in the box, right under the portfolio's names. In a box of 1200px or more the plan's
  lines stand on the left and the fields (cash, "Most I can lose on one stock", "Keep outside stocks") right beside
  them on one line, a fixed gap away however wide the box is, with what they come to under them; in a narrower box
  the fields come first, then the plan. The order in the page itself is always
  portfolio, fields, plan. Each verb in that line wears the colour of its mark in the lines under it (BUY in the
  green of the DIP mark, what has to be put right first in amber). The line about what changed since the last day
  is quiet on a day nothing changed and firm on a day something did.

- **The bar across the top** holds what is about the whole page: the app's name (the page's one top heading), the two
  views, how fresh the prices are ("Prices as of ...") and "Reload prices". The bar belongs to the frame
  (`src/app/layouts/full/`) and the prices to the page, so they talk through `PriceStatusService`
  (`src/app/watchlist/price-status.service.ts`): the page says how many lists are loading and when the newest price is
  from, and the bar asks for a reload. When a reload fails, the bar says so in place of the quiet time ("Prices could
  not be reloaded. Showing those of Nov 25, 08:33 PM.") and its button reads "Try again": the prices already on the
  page stay, and a reload that failed and said nothing left them looking fresh. While prices that are already on
  the page load again, the plan, the "to do" on the portfolios' buttons, the rows of "Could add" and any form that
  is open stay where they are (every list keeps its old rows until its new ones arrive, so the plan is complete all
  the way through); only the first load of the page shows "Working it out from today's prices.", and then in "What
  you own" too: its worth, its "% of total" and its cases are not worked out from the stocks priced so far. Beside
  "Prices as of ..." the bar says when the prices were last loaded ("· checked 11:41 PM"): outside market hours a
  reload brings the same prices, and nothing else would show that it happened. The first stop of the Tab key is
  "Skip to the page", which shows only while it has the keyboard, and each view has its own name in the browser's
  tab ("Portfolio · Stock Screener", "Watchlist · Stock Screener").
- **A control stands with what it changes.** Cash and "Most I can lose on one stock" are in the box of the portfolio
  they belong to, with what the limit comes to under them. An entry that cannot be right (cash below zero; a limit of
  zero, less, or more than 100) is not saved: the field goes back to what it held and a line under it says why.
- **A stock is named in words, without taking room.** The company's name shows when a symbol is pointed at (in the
  lists, in the table of "Dip candidates" and in "What you own", with its sector and industry),
  and a stock's details start with the company's name, its sector and its industry. The rows stay one line.
- **"What you own" shows the columns a decision rests on**: Stock, Plan, Held, Value, % of total, Result, Market
  since, Bad case, Good case. "All columns" adds how each stock was bought (shares, price paid, price now, the day),
  its mark, and the button that removes it; the choice is the same one as above the lists and is remembered with it.
  That button asks first, in a row under the stock ("Remove AMZN (25 shares) from what you own? Nothing is sold.
  Keep it · Remove it", the keyboard on "Keep it"): a review's double click removed two holdings, the next row having
  come under the pointer. Once removed, the notice and its Undo stand where the stock was, with the keyboard on Undo.
  What the two cases of the marked stocks add up to if they all come true is a row at the foot of the table
  ("Both marked DIP at once · bad case 7.4% of this portfolio", then the two sums under their columns), from
  two marked stocks on. A stock without a purchase date says "add date" where its weeks would stand. Under the
  table one line says how a purchase or a sale is told to the page ("Bought or sold? Click the stock's symbol
  here to record it; a first purchase is recorded with "Add" in "Could add"."). Under the fields stand figures
  with their names, for what the fields do not show: the limit in dollars, the share kept outside stocks in
  dollars with whether the cash covers it, and, with a level picked for taking a profit, both sides of that level
  in its test. Beside the heading of "What you own" the portfolio is summed up once, as figures (2026-11-29; the
  worth stood twice before, in a sentence and under the fields): "Worth  $20,000" with a thin bar of its split,
  "4 stocks  $15,000 (75%)" and "Cash  $5,000 (25%)", each name with its part's colour, and "Since bought  +$600
  (+4.2%)" in the colour of a gain or a loss; without cash, the stocks' worth alone. Then the comparison with the
  market ("Ahead of the market  $383" or "Behind the market", in whole dollars, and "Held 18 weeks: too early to
  tell"; while no stock has a purchase date, "Compared with the market  needs a purchase date"). A column that
  would say the same in every row (all bought the same day, all in one group) steps out of the table and is said
  once over it, after "The same for every stock" ("Group  A", "Market since  +1.3%"), with its explanation where
  the pointer rests.
- **The AI on the portfolio, beside the plan** (the owner, 2026-11-29: the box "needs to be AI native"). "AI on
  this portfolio · not tested", in the AI's violet, stands beside the plan's lines in a wide box and under them in
  a narrow one. Before it is asked it says what asking gives ("What the portfolio leans on and lacks, and a word on
  each stock you hold.") over a button, "Ask AI about Practice"; it runs only on that button (one to three minutes).
  The answer leads with its sentence, then "Leans on", "Lacks" and "Your stocks" ("1 rethink · 1 watch · 2 fine").
  Each stock held gets its word in the last column of "What you own" ("AI: fine", "AI: watch" or "AI: rethink",
  with a few words where the box has the room and its sentence where the pointer rests), sorted like any column,
  rethink first. The AI is told the holdings as shares and gains in percent, never dollars or the portfolio's
  name, and may be asked with nothing to add; its words change no step, size or mark of the plan. The column
  shows once a reading holds words on the stocks held; words asked of other holdings are struck through until it
  is asked again.
- **A list shows what a mark rests on, a line a stock**: Stock, Group, Mark · dropped, "AI · not tested" (beside
  the mark at the owner's word, its word set small and quiet so that it does not read as a second mark), Tested
  checks (on DIP rows only, as in "Could add"; it cannot order the rows), Price,
  Growing, Next results, Swings, Moves with yours. (One fact has one name on the page: "Dropped",
  "Growing" and "Swings" are the headings of "Dip candidates" and "Could add" too, and the rows of a stock's
  details; a stock without a mark is "NO MARK" in its row, in the legend and in its details, with the reason
  beside it.) A cell says its fact in few words (the owner, 2026-11-26: "reduce some of the verbosity to condense
  the info in the table"): "Next results" is the day alone while it is weeks away, adds how soon within two weeks
  ("Dec 9  in 13 days", in orange), and, while the next date is not announced, is the day of the last report and
  how it did ("Nov 12  beat 5%"); the growth figures are whole percent ("Profit +21% ✓"), with a tenth only just
  under a bar ("+9.6%", so that no "+10%" stands without its tick); "Holders in profit" is its figure ("11%"), as
  in "Could add". What a cell leaves out is in the explanation under the pointer.
  Every list has those columns at the same places, so a column can be read down the page. The nine
  shares are measured so that no cell is cut where two lists stand side by side on a 2560px monitor, also once
  the window's own scroll bar has taken its 15px; in a window under about 1250px the lists show one fewer:
  "Group" gives way there and stays behind "Groups" and under "All columns". "All columns"
  adds the rest (the past year's change, what speaks against a stock, $1,000 in a bad quarter, the investor checks,
  the analysts' target, the range of the past year, valuation and the other context) and, over each
  list, its typical price changes (the middle stock of the list for each period, which one stock with an extreme
  year does not pull). In the key columns colour is for the mark and what it rests on (the mark itself, growth
  that passes, results that are due soon, a price that swings a lot). With "All columns" the owner asked for the
  colours of the trade back (2026-11-26), after they had been taken out as context no test used: a price change
  of a period (the day, 1W to Past year, and a list's typical changes) is green for a rise and red for a fall;
  "vs 200D" is green while the trend holds and red when it is broken, with its arrow green or red by the way the
  average goes; "Holders in profit" is teal for what was bought below today's price and orange for what was
  bought above it; "Analyst rating" runs from red (Sell) to green (Strong Buy), the word in the colour of its
  side. Each still carries its sign or its word, so no meaning rests on colour alone, and the tooltips still say
  which of them made no difference in tests. "EPS (TTM)", a result that beat or missed and high debt stay in
  plain ink (high debt in bold).
  With every column a row is still one line tall (36px; it was 79px): the cells that stood in two or three lines
  ("Analyst target", "vs 200D", "Holders in profit", "Analyst rating") show their main figure, and the rest is in
  the explanation under the pointer. "Inst. ownership" stands right after "Analyst rating". With every column a
  list is wider than any window and scrolls sideways under its pinned columns: each column then has the same least
  width in every list, so "Price" still starts at the same place all the way down the page, and the pinned column
  on a side casts a shadow only while columns are out of sight on that side. The two small charts of that view
  (the split of analysts' ratings, where a stock's owners bought) tell their parts apart by how dark they are, in
  the page's grey, not in green, red and orange.
- **What the owner asked for after comparing six stocks** (2026-12-28, on the page since 2026-12-29).
  - **The mark is called DIP**; it was DIP BUY, which sounds like advice while the stocks so marked trailed the market
    in the newest test. The rule behind it is the one that was tested. Records keep a letter for the mark, so older
    ones still read.
  - **"Moves with yours"** in every row: with how many of the stocks and funds you hold, over all portfolios, a stock
    moved closely over the past year ("5 of 6"; closely is a correlation of 0.5 or more; the stock itself is not
    counted). The names are at the pointer and in the details. It took the place of "Past year" in the key columns.
  - **"The case against"** in a stock's details: one line from its figures (a loss, profit falling while sales grow, high
    debt, big swings), then the AI's main risk, tagged "AI · not tested", once it was asked.
  - **"Coming up"** in the AI's view: up to three dated events other than results (a law, a tariff decision, a ruling),
    each with a page the AI's search returned. An event without such a page is dropped, and one whose day is over is not shown. A view
    asked before 2026-12-29 says that it did not look. The app has no other source for these.
  - **The investor checks as one total** ("35 of 50 pass, 1 could not be checked"), beside the wheel and under "All
    columns". It is a count, not a grade: no test used it.
  - **"$1,000 in a bad quarter"**: what $1,000 could become in three months that 1 quarter in 10 ends below, worked out
    from how much the price swings, with no gain assumed. Tagged as an estimate; the tested bad case, over 6 months, is on the
    Portfolio.
  - **A company that passes on its sales alone while its expected profit falls** (5% or more) is said to have "Sales
    growing, profit falling", not to be growing. It keeps its mark: the tested rule asks for one of the two.
  - **"Why it dropped" shows only headlines that name the company**, and says so when there are none.
  - **Analysts' targets and ratings count neither for nor against a stock** on the Watchlist: no test could use them.
    They stay as context. "This week's buy" still counts them (docs/buy-plan.md), because its rules are being
    tested as they stand.
  - **What the tests say of every DIP is said once**, under "How to read this", not in each stock's details.
- **A stock is found by typing.** "Find a stock", at the top of the Watchlist beside "Key columns / All columns"
  (the owner, 2026-11-28: "this should probably go on the top of the page"; both stood in the line of "Your lists",
  under "Dip candidates", and the choice sets the columns of both tables), takes a symbol or a part of a company's
  name; Enter opens that stock's row, as a click on a candidate does, and the "/" key puts the keyboard into the
  field. It looks among the stocks already in the lists (`src/app/watchlist/find-stock.ts`); when none fits, a
  sentence beside the field says so as soon as two letters fit nothing (it said so only on Enter, and "not in my
  lists" could not be told from a search that does not work), and when what was typed fits several stocks equally
  the first from A to Z opens and the others are named there.
- **Five things a fresh review found on the Watchlist** (2026-11-27, a blind review that scored both views 28 of
  40). The marks beside the title of "Dip candidates" count the stocks of the lists, and the table holds the DIP
  BUYs alone: "In your lists" now stands before them, and the outlined one says "NO MARK", as in the rows (it said
  "no mark"). A row's one Tab stop is its button at the far end; the row the keyboard is on now stands out across
  its width as the row under the pointer does (its ring alone stood up to 1,800px from the symbol). Under "All
  columns" the analysts' word is in sentence case, "Strong buy": in green capitals it stood in the row of the
  page's own mark and read as one (its colours stay, by the owner's word). "Ask AI about 10 of these 18" says
  under the pointer which ten: those never asked about first, then those asked longest ago. And a list whose
  prices did not load names its stocks ("In this list: ..."): with no price at all every list kept only its title.
- **What the next review found on the Watchlist** (2026-11-28, again 28 of 40). After Esc closes a stock's
  details, the keyboard goes back to its row as the page's own move: put there as if by a key, the row's button
  opened the company's name over the table and left it there. A heading's explanation opens above the headings,
  not over the first rows (reached with the Tab key, each one covered four or five of them). The AI's word in a row
  is in regular weight, so the tested mark beside it is the strongest thing on the row. A list the AI could not be
  asked about says why ("no answer from the app") in the colour of a warning, not in the grey of the date beside
  it. The live record says "Recorded day by day, not worked out from past prices" (it said "not a backtest"). In
  a box narrower than about 1,760px the strip's figures take the box's whole width under its title, so its six
  figures stay on one line at 1440; under about 1,240px they stand as two rows of three. And the daily log no longer
  puts a reading with no mark over a mark recorded earlier the same day: a batch of forecasts that failed gave its
  stocks no mark, and over the morning's DIP that made "What's new" say the stock was no longer one. "List"
  now means the reader's own lists only: a set of stocks in a test is "a test" in every sentence about the tests
  ("in one test", "In the newest test", "All the tests together"), as the strip says "the newest test" (the plan's
  "beat the market on one list ... and not clearly on the next" read as one of the reader's own lists).
- **What a review of the Watchlist alone found** (2026-11-28, 30 of 40). A list whose prices did not load is
  named under the title of "Dip candidates" ("The prices of the list ... did not load, so its stocks are not in
  this table", with "Try again"), and the bar says "Some prices could not be loaded" when the other lists have
  theirs: the table lost that list's DIPs without a word, and the bar said every price was an old one. Each
  figure of the strip says on hover what it is. A stock's "What the tests say" opens with the newest test, as the
  strip does, and gives all the tests together after it. The live record under the table says "Too early to tell"
  for four weeks, as the AI's record does, instead of quoting two days as a result. A calm market is "Market calm"
  in its label, as in its hover. Where the AI's reason follows its word, the word has a slot of its own, so the
  reasons start in one line. In "All columns" the pinned columns have a line at their edge while cells scroll under
  them, and the table's shadow no longer lays a grey band over the headings. The AI's sentence was cut at 32 words
  then (since kept whole up to 80: "The AI's sentences are kept whole", below); reasons saved before keep their "…" until
  asked again. A stock's AI block is headed "AI view · not tested · on this stock alone": the Portfolio view has an
  AI that is told the portfolio, and the reviews found nothing that said which AI knew it. The four marks with
  their counts beside "In your lists" are no Tab stops any more (they looked like filter chips and lengthened the
  way to the table); "How to read this" gives all four meanings, NO MARK's too.
- **What a further review of the Watchlist found** (2026-11-28, 28 of 40). In the top table, where every row is a
  DIP, the mark is tinted (green words on a light green wash) rather than filled: a column of the same solid
  green mark read as "buy" over the tested figures; the lists keep the filled mark. The strip's two comparisons with the
  market, "Against the market" and "Beat the market", take the colour of their sign (red when the market did
  better, green when DIP did); the gains stay black. A DIP's hover says the market right after the average
  ("+9.3% on average over 6 months, no more than the market (+10.2%)"). How far the marked stocks are one bet has
  figures with names on the market line ("Moved together: closely", "In Technology: 11 of 18"), shown only when it
  is a risk, with the sentence on hover and still in "How to read this". "Swings" says "volatile" or "calm" by the
  figure alone on every row (it did on DIP rows only); the stock's details add the word for a stock not marked
  DIP. While the first prices come in, "Dip candidates" says "Still loading: 2 of 6 lists so far." When no price
  arrived, the line above the lists is gone: the bar and "Dip candidates" say it. In "How to read this" the line
  that leads into the account of the tests no longer ends a column on its own. In a held stock's details the button
  says "Remove this holding" (on the Watchlist, "Remove" read as "remove from this list"). A stock's details are
  built in the order they are read, so the Tab key goes through them as they stand: the stake before why it dropped
  (it went to why it dropped first, then back up). When a table is wider than its box (with "All columns", 13 of 27
  columns out of sight at 1920px), a line over its right corner says how many are out of sight, "13 more columns →",
  and a click shows the next ones; at the far end it says "← First columns". It stood in the pinned heading at
  first, and there it covered the heading of a column in view.
- **What review 17 of the Watchlist found** (2026-11-28, 29 of 40). The marks are one family of tags wherever they
  stand, in the lists, the top table and the Portfolio view alike: each in its colour on a light wash of it (DIP
  green, WATCH blue, PASS grey), NO MARK in a dashed line, all of one size. A filled green "DIP" read as the
  page's "buy" over the tested figures that say it did no better than the market, and the same mark was drawn two
  ways. Beside "Ask AI about these", what the AI said of the table's stocks is counted ("AI · not tested: Buy some 2
  Wait 5"). "Moved together" says "closely last month" when only the last month was close, and the sentence behind
  it puts that figure first and says that closely is 0.5 or more. "How to read this" says what each of the strip's
  six figures is, for a reader without a pointer. The mark has no flag for results within 2 weeks any more: "Next
  results" stands beside it in every table and says so. The hovers of "Holders in profit" and "vs 200D" say "the
  mark", and the heading of "Holders in profit" names the colours its cells have (teal and orange). A list longer
  than ten says "Ask AI about the next 10 (of 18)" ("10 of these 18" read like ten the reader had picked), and when
  the app does not answer the note says what to do if it keeps happening: start the app again.
- **What review 18 of the Watchlist found** (2026-11-28, 28 of 40). A stock's details show what you own of it in the
  portfolio that holds it, whichever portfolio the app shows; the buttons over it choose another one for that stock
  only, and what is recorded there goes into that portfolio. They used to switch the whole app, the Portfolio view
  too, without a word, and a stock held in another portfolio showed none of it. With "All columns", open details
  stay in place while the table scrolls sideways (one scroll took them out of the window). Under "Dip candidates"
  the line of tested figures comes right after the counts, and the market's line after it, as context. A DIP
  that is losing money says its own bad case in the mark's hover, as its details count it, and "Growing" says
  "loss" where the profit figure cannot be worked out (a dash read as "no data"). The second group's dot is a
  mustard yellow (its amber read as a warning). In a stock's details, "Context, not part of the mark" says under its
  heading how many of its lines speak for the stock, against it or neither. Shift with Enter or Space on a heading
  adds the column to the order.
- **What review 19 of the Watchlist found** (2026-11-28, 29 of 40). "Growing" says "loss" in red after the profit
  figure of every company losing money (a net loss in its latest yearly report), not only where the figure is
  missing: two loss-makers showed "Profit +NN%" with nothing else. A list whose prices did not load again while
  the others' did says so over its rows, with the time of the prices it still shows and "Try again"; the bar names
  that list and keeps the time of the others. The row under the pointer or the keyboard has a deeper shade, a line
  above and below and a mark at its left end, to follow it across a wide window. The losing-money line names the
  stocks its second figure is of ("volatile DIPs: −41%"), where "its group" read as the lettered groups.
  Under "Dip candidates", the market's line is figures with names under "The market now" ("S&P 500 6.8% below its
  high", "Market fear calm (VIX 23.8)"), as the tested figures above it are: its sentence was the largest text in a
  head of some twenty items.
- **What review 20 of the Watchlist found** (2026-11-28, 30 of 40). With "All columns", "N more columns" brings the
  column cut at the right edge to stand whole beside the pinned ones; a step of a fixed width stopped mid-column at
  some widths, and the pinned columns hid the first digits of a figure. It steps every list at once, each to the
  same column (their columns are not of one width), as their order is one for all: a column was compared across six
  lists with six clicks. "Growing" says "losing money" after its two
  figures ("Profit +NN% loss" read as a riddle). A thin line parts what the tests found from the market now. Over a
  held stock's portfolio buttons the details say first where it is held ("You hold this in Savings. Record in"). A
  stock between calm and volatile gives the range of the two tested groups for "Fell a further 20%". A held stock's
  details, in four columns, take up to 2,440px of a wide window. A column heading's explanation waits half a second,
  so the Tab key across the headings no longer opens a long box at each one over the tested figures.
- **What review 21 of the Watchlist found** (2026-11-28, 29 of 40). The top table and the lists stand on one grid
  of key columns: each column starts at the same place in every table (they were 80 to 200px apart), the top
  table's "List" stands last from a box of 1,780px and a list's last column takes its share. "Growing" has the room
  for "losing money", which was cut by up to 74px in both. "Past year" gave way under a box of 1,200px (since 2026-12-29 "Group" does). The AI's
  cell is one way in both tables: its place, and its few words of why where the box is wide. In a stock's details
  the risk rows say what they are at the pointer ("Bad case" read as a forecast), and the context's counts ("Facts
  for it") show the lines they count. The lists' order line ends "back to the mark order".
- **What review 22 of the Watchlist found** (2026-11-28, 31 of 40). Every figure in the box's head that explains
  itself at the pointer has its name underlined with dots, as the headings have ("Market fear" had the line under its
  value, the six tested figures none). Under "Context, not part of the mark" a stock's details name the lines ("For
  it: Analyst target · Neither: Analyst rating, vs 200D"), where three bare counts read like a vote. The "Growing"
  heading's box is three lines, not eight. The company's name, sector and industry are parted by "·", and the box a
  row's button shows stands above it, not over the row's last column. A group keeps its letter (and its colour) from
  the page's last load with every list in, kept in this browser: a list that did not load turned "C" into "B", and
  the AI's "1st of C" with it. A group keeps the letter of the earlier group that half or more of its stocks were
  in; while a list is missing, a new group takes none of the page's letters; so a letter can be skipped ("A, C, D").
- **What review 23 of the Watchlist found** (2026-11-28, 29 of 40). The figures with a dotted name in the box's head
  are each a stop for the Tab key, which shows their box as the pointer does ("Market fear" alone was). The context in
  a stock's details gives each name its figure ("For it: Analyst target +81.0%"), and the details write the true minus.
  Beside the mark, how far the stock dropped is in full ink at the size of the figures: in the top table the mark is
  the same on every row. Every other row of a stock table has a faint shade, to follow a row across a wide window.
  After "Remove this holding" the keyboard is back on the row's own button. (Its finding that the group letters
  change was seen in a browser whose store the review's harness had emptied between the two loads: the letters are
  kept from the last load of the same browser.)
- **What review 24 of the Watchlist found** (2026-11-28, 30 of 40). While a table's columns all fit its box, its
  headings stay in sight under the bar across the top as its rows scroll up under them (with a stock's details open
  they had gone out of the window); with "All columns" the table scrolls sideways and its headings scroll with it. The
  stripe on every other stock is deeper (the first could not be seen), and an open row has the shade of the row under
  the pointer. The headings are opaque, which took away a grey band behind a list's headings. A row's open/close
  arrow, its one stop for the Tab key, stands first in the row, just before the symbol: at the far right end its ring
  stood up to 2,500px from the stock it opens. In the box at the top, the marks' counts are names in the marks'
  colours, not tags (drawn as the rows' tags they read as filters); how alike the marked stocks are has a name of its
  own ("How alike the 18 are", with the largest group), after the market's figures; once the top table is ordered,
  the box says by what, with "back to A to Z". While no stock has an answer of the AI, its column is narrow at wide
  windows, in every table alike; it widens with the first answer.
- **The AI's order among stocks that move together** (the owner, 2026-11-28: "I need the AI analisys to grade 3 best
  ones from a group in order. For example if I want to buy - I might want to buy few from a group and for that I
  need to chose the best ones in order"). The comparison of a group, made after a list is asked about, no longer
  names one stock: it puts up to three of the stocks compared in the order it would buy them, best first, with a
  reason each (asked in 12 words, kept whole up to 40), and leaves out a stock it would not buy at all, so the order
  may hold fewer, or none: a review found that, made to name one, it put a first in a group it would avoid ("Avoid
  1st of A"); the details then say "None to buy now, of the 4 it compared on Nov 28.". The order starts from its own
  words (Buy some before Wait, Avoid left out); where seeing the stocks side by side changes its mind, that stock's
  reason says what did (a review saw "Wait · 1st of C" ahead of a "Buy some", with nothing to say why). In a row the
  place stands right after the AI's word and a middot, in the same quiet type: "Wait · 2nd of A" at every width,
  before the reason where the reason shows (two blind reviews read "Wait 1st" as "wait first", and review 21 "1st"
  alone as "the AI's number one"; the star is gone, and with it the mark that sat in two places). Under the pointer
  the sentence names the whole order and why this stock stands where it does, or "This one is left out". In a
  stock's details the row "Group A" lists the order a place a line ("1st: EFGH" with its reason beside it), then
  "Left out: ... Compared Nov 28.". Sorting by the AI's column puts 1st, 2nd and 3rd before the other stocks with
  the same word; with "Group" first and the AI's column added (Shift+click) a group's rows follow its order where
  its words agree with it. Places, not scores: a letter grade would read as a group's letter, a number as a tested
  figure. A comparison kept before the order shows its one stock "1st", "Ahead of" the others (that AI was asked for
  one and left none out), until it is a week old. Groups are worked out anew each day, so a place comes only from
  the newest comparison of two or more stocks of the stock's group as it is on the page today; an older one, or one
  with stocks that are in other groups now, shows none (a review saw two "1st of B" side by side). The order is
  Claude's own, not tested, and changes no mark, plan or amount; a group's stocks moved closely together over the
  past year, so buying all three is still close to one bet.
- **The AI's sentences are kept whole** (blind reviews 19 to 21, 2026-11-28: reasons cut mid-thought, "...make a
  small purchase the sensible…", and what was cut was most often how much or until when). The server no longer cuts
  the AI's sentences at the length it asks for: a stock's sentence and its sentence about a fall are kept whole up
  to 80 words (asked for 25), the reasons of a group's order up to 40 (asked for 12); past that the whole sentences
  that fit are kept, and only one sentence longer than that is still cut, with "…". A sentence saved cut before says
  so after it, under the pointer, in the details' row "Why" and in the reading of a fall: "The AI wrote more than
  was kept; ask again for all of it." (review 22 read the first wording, "Cut short when it was saved", as the
  system talking). The "—" of a stock the AI was not asked about says why under the pointer: 'Not asked yet: "Ask AI"
  asks about up to 10 stocks of a table at a time.'. A source whose title is only its address ("Www.example.com") is
  named after its site ("example.com article"). After review 22: a list's line says "asked about 1 of 5, Nov 28"
  when not all of its stocks were asked about ("asked Nov 28" stood over rows that were mostly "—"); where the
  reason shows, the word and its place share one slot, so "Wait · 1st of C" stays together (the place stood at the
  start of the reason, its middot hanging); the hovers of the column's heading and of "Ask AI" are at most 50 words
  each (they were some 95 and 80).
- **The table of "Dip candidates" can be put away.** "Hide the table" at the end of the title's line leaves the
  box's three lines (the three marks with how many stocks carry each, the market and how fearful it is, the tested
  figures with their risk) and "How to read this"; the lists then begin right under them. On a day with twenty
  marks the table is a screen tall. "Show the table" brings it back as it was (an open row is still open); the
  choice is kept in this browser. Until the reader has chosen, the table is shown, in a window of any width. The
  lists stand one under the other under the box at every width (until 2026-11-27 two stood side by side from
  2240px while they showed their key columns; the owner asked for them stacked). A list 2240px or wider (a window
  of 2,288px and more) gives each key column what its widest cell needs and spreads the rest evenly, about 150px a
  column at 2560: its shares, made for a list of about 1,200px, grew each by its own share there, and left 260px
  after "Growing" beside 100px after "Group" in one row. The AI's column keeps its word alone in the lists: its
  few words of why stand in the table at the top, and repeated under them they would be more text, not more signal.
- **Signal before sentences on the Watchlist** (the owner, of a page where every explanation already showed only
  its first sentence: "there is too much text and not much signal"). A box shows its title, its marks, figures or
  table, and at most one sentence; what explains how to read it is behind one control a box, "How to read this",
  closed until asked for and remembered in this browser. Nothing was deleted: the sentences are behind that
  control or behind a "more", whole. In "Dip candidates" the three marks are one line of marks with their counts
  ("DIP 7", and "no mark 2" beside them), and what a mark means is said on the mark, where the pointer rests
  or the Tab key lands; the tested result is a strip of figures under one quiet line, the loss beside the average
  so the average does not stand alone (below, "Gains never stand without their risk").
- **Signal before sentences on the Portfolio view** (the same remark of the owner, made about this view with
  two pictures of it). By the same rules: a box shows its title, its figures and its table, and one sentence, which
  says what to do next. What was a sentence with a number in it is a figure with its name (`dl.facts`): beside the
  headline of "What you own", under the fields, and for the answer to a tick in "Could add" ("The 2 ticked
  could take $9,539 bought together, less than alone ($11,200) · Cash to split $1,500, 16% of the $9,539, the
  same part for each · Stocks you own 5 today, 7 after · Bad half-year, every DIP at once
  −$2,916 today, −$3,531 after · Moved together ACME and BOLT (group A)"; the first was "Short of their shares",
  which beside a stock read as shares of stock). Each figure has the sentence it comes
  from where the pointer rests on it. "Could add" says beside its title how many stocks it lists and that the page
  ranks none of them ("16 stocks marked DIP, not in Brokerage yet · not ranked"), and keeps one instruction
  ("Tick stocks to split your cash ($1,500) between them."); what the plan's sale would free is a figure with the
  box that counts it. Everything that explains a box is behind one control a box, closed until asked for and
  remembered in this browser: "How to read this box" at the foot of the plan's box, "How to read this table"
  under "Could add". Opened, the explanations are whole (no "more" inside) and run in columns where the box is
  wide. "How the plan was tested" is all explanation, so it is its title and one control ("The plan in full, its
  tests, and the reasons of today's steps") until it is asked for; the plan's last line, "How it was tested",
  scrolls to it and opens it. Nothing was deleted: with everything closed the view has about 190 words in sight
  outside its tables where it had about 730 (a made-up portfolio of five stocks, two rows ticked), and it is
  470px shorter in a 2000px window. The room the answer to a tick takes is kept free, so a tick still moves no
  table; in a window of 1,100px the table of "Could add" no longer runs past its box (the reserve of its cash
  column is kept only from a box 1,200px wide, and under that its cells stand 8px apart).
- **What a review of both views found on the Portfolio view, and what was done** (2026-11-26). The plan's lines
  built the verbs of "To do today" anew on every key press: they are known again from one look to the next, and a
  measurement of twelve presses of the Tab key now counts no node built anew in that box. With "All columns", the
  table of "What you own" was 1,323px in the box of 1,196px that it has beside "Could add" on a 2560 window, and
  "Bought" and the remove button were cut off: in a box under 1,340px its cells stand closer and the few words
  under the weeks may take two lines, and it is 1,157px there (in a 1,100px window fifteen columns still scroll
  inside their block). Opened by the plan's "How it was tested", the box at the foot of the page is brought to
  the top of the window again once it has its new height. The headings "Sector (you own)" and "Moves with yours"
  say what they are where the pointer rests or the Tab key lands, as the other headings do; the few words under
  the weeks held ("DIP today: counts from today") have their sentence where the pointer rests. The line
  YOUR LIMIT names its field and starts with what to do ("Set "Most I can lose on one stock": until then the plan
  assumes $4,000.").
- **The case against a stock, where the reader chooses** (the owner, 2026-11-26: "I need the risk analysis to be
  surfaced ... Also there should be some sort of way of comparing them against each other"). "Could add" has two
  more columns, "Swings" and "Against" (the table above), which the rows can be ordered by like any other; and
  once a row is ticked, a block under the table sets the ticked stocks side by side, a column a stock and a row a
  fact, in three parts: what was tested, the context no test could use, and why the price dropped. A row in which
  every stock says the same steps back. It stands under the table so that a tick moves no row, shows figures and
  names with the sentences at the pointer, and marks no column as the better one: the page still ranks nothing and
  names no pick. The table then has seventeen columns, and its figures grow with the portfolio, so one column
  gives way before "Add" is cut off at the right: a sector may take a second line, at any width, when the table
  would otherwise be wider than its box. In a window of about 1,100px the figures are a size smaller, "Against"
  shows how many things there are, and the size may break between its parts.
- **Four points of a second review, by the owner's "go"** (2026-11-26). The plan's GOOD TIME line is the
  Watchlist's line of the same fact, with its reading, its two figures and its risk; it said "The market is
  fearful now. In the past, that was the better time to buy.", with none of them. YOUR CALL has both results where
  it said "After that the tests disagree.": it is the one decision left to the reader, and had the least to go
  on. These two lines are longer than the 80 characters of the others. In "How the plan was tested", what shows of
  a step is the first sentence of its reason: for every step that rests on a test, that sentence is now what the
  test found, figures included (six began with a set-up, and the box cuts a long first sentence at its colon, which
  hid the figures of two more). And the sentence under a mark's pointer named the test its figures were from
  ("Over all 994 test stocks, ..."), beside a strip that quotes the newest one; a later review (2026-11-27) found a
  reader who hovered the badge taking away the opposite of the strip (+13.1% against the market's +10.2%, where the
  strip says +9.3%), so under a DIP it now gives the strip's own figures and names. The BUY
  line stays as it was: a line with amounts would put an untested split of the cash into the plan's own words.
- **Three faults a third fresh review found on the Portfolio view** (2026-11-26). The room kept for the answer to
  a tick was an empty band of 80 to 110px above the table of "Could add": the instruction now stands in that
  room while nothing is ticked, and the answer takes its place (the table still does not move). "What you own"
  with every column was 132px wider than its box in a window of about 1,100px, with "Bought" and the remove
  button off the edge: in a box under 1,100px that table is set a size smaller, a stock's mark stands under its
  symbol and the result in percent under the result in dollars, and between 1,100 and 1,400px the amount beside
  the plan's word may stand under it. And the arrow of the sorted column reached into the next heading where the
  cells stand 8px apart: it is smaller there.
- **Six points the owner said yes to** (2026-11-26: "do all 6"). A "Typical" figure stood between "Bad case" and
  "Good case" in both tables, with a sum of its own at the foot of "What you own", until the owner had it taken
  out (2026-11-29: "worst and best case should be sufficient"). The plan's box shows
  the strip of tested figures in place of its sentence (above). While something is ticked in "Could add", the
  answer to the tick stays under the page's bar as the table is scrolled (in a box 1000px wide or more; in a
  narrower one it would cover the table). The two cases of a ticked row that gets an amount are worked out for
  that amount, set a little firmer, and say so where the pointer rests ("On the $750 the money would buy, that
  would be the amount shown."). How far the stocks are one bet stands beside the headline of "What you own" as
  figures ("Biggest sector  Technology, 85%", "Moved like  2 stocks, not 3", "Swings  1.9× the market"; the
  owner, 2026-11-29, found the older names unclear), each with its own sentence where the pointer rests saying
  what it means, and all the sentences behind "How to read this box". And one quiet
  line under each of the two tables says when the cases were tested: "Bad and good case: tested in
  2022–2026, when the market was rising. In a falling market they can be worse.".
- **A stock's details are three columns, a column a subject**, where the list is 1280px wide or more (two in a
  narrower list, with the reader's stake on the right): what the mark rests on, what is risky about this one
  stock and "The business"; why its price dropped, then the AI's own view of it ("AI view · not tested"); your
  stake in it ("What you own of it", which names the portfolio when there is more than one, under a stock that
  is held). A stock that is not held has no third column: in a wide list its two columns stand where they stand
  under every other stock, and in a narrower one why it dropped stands on the right. The sentences that say a
  figure in words open together, with one control at the head of the details ("Read these details in
  sentences"), and stay open under every stock once asked for; a row opened near the foot of the window brings
  its details into the window. What the mark rests on is a row a fact: its name, its figure, and a tick where
  it is enough for DIP ("Dropped  20.0% below its highest price of the past year · DIP needs 15% or
  more"), so a WATCH or a PASS shows at a glance which of the two it is short of; for a DIP a third row says since when the
  stock has the mark. For a WATCH the third row says what it waits for (roadmap 4, 2026-12-29): "a price of $85.00 or
  less · 7.6% under today's, if it keeps growing". A WATCH meets the growth and misses the drop, so there is one such
  price; it is asked of the mark's own rule (`src/app/watchlist/waiting-for.ts`), to the cent. No price is given when
  the year's highest is not known, when today's price is above it (it is then out of date), or when a jump in the prices may have made it wrong. A PASS has no such row: no
  price alone changes it. The sentence that says the same in words is behind "more" at the heading, and each line
  about risk shows its first sentence. The rule (what the tests say, and what they found about selling after you
  buy) reads the same for every stock with that mark: since 2026-12-29 it stands once, under "How to read this" of
  "Dip candidates", and not in the details. The context is said in everyday words ("the price is 38 times the yearly profit per share
  (P/E)", "cannot be tested", "made no difference in tests"), and its "+" and "−" markers have no green or red:
  they are not points awarded by a test.
- **"The business" is in a stock's details, as context.** Under "Why it dropped", in the column that is about
  the company itself, a section says what the data source (MSN) already sends about it, a row a figure: "Keeps of
  its sales  62% · its industry 48%" (gross margin: what is left of sales after the direct costs) and "Earns on
  money invested  19% · its industry 9%" (return on capital), both averages of the last 5 years. The names of the
  rows are short because the column can be 380px wide: longer ones broke each figure over two lines. Beside its
  title stands "context, not part of the mark", the page's words for what no test used, and no row has a tick, a
  sign or a colour: nothing here was tested, so no figure is called good or bad. The sentences open with "Read
  these details in sentences": what the company does, in the data source's words; the companies the data source
  lists beside this one, by name ("Similar companies, as the data source lists them: Bolt Works Inc (BOLT), Chip
  Foundry Corp (CHIP), and 3 more.": eight at most); how to read the two figures; and that the data source gives
  no market share and does not say how it picks the similar companies. Those companies were a row of symbols
  first; the list is loose, and the owner chose to have it in the sentences and not in sight. Nothing is fetched
  for the section: it all arrives with the request the page already makes. A fund, or a company the data source
  gives no figure for, has no such section.
- **The layout is checked at six window widths** (2560, 1920, 1707, 1440, 1280 and 1100px), each view as opened
  and with a stock's details open or rows ticked: the page must not scroll sideways, no box may scroll sideways
  inside, and no sentence may be squeezed to a word a line. A sentence never stands in a block that is as wide as
  its content (a table's own block): one such sentence once made "Dip candidates" as wide as itself and squeezed
  the column beside it.
- **And with a real pointer and real keys.** At the same three sizes a check clicks a symbol and a tick box the
  way a hand does (pressed, then released), presses the Tab key twelve times on each view, and counts what the
  page builds anew meanwhile: twelve different stops, and nothing built anew but a tooltip. A click made by a
  script cannot be lost; a real one was, where "Dip candidates" shows two tables side by side: the two halves were
  cut anew every time the page checked itself, so both tables were rebuilt under the pointer and under the
  keyboard. A list that a loop goes over is kept until what it is made from changes, and the loop says how to
  tell its items apart.
- **Gains never stand without their risk in the same sight.** The tested figures of "Dip candidates" are five, the
  plan's strip: a stock with the mark on average, the market, the gap between them, how many beat the market, and
  how much 1 in 10 lost; a line under them says which years were tested and that failed companies are left out. In a
  stock's details "Risk of this stock" is two figures under every stock marked DIP (how much its price swings
  in a year, and how many such stocks fell a further 20% within 13 weeks of the mark, with the other group's
  figure beside it); the sentence that says them is behind "more". For a stock that is held, "What you own of it"
  is rows of a name and a figure (holding, worth now, held, share, then the bad and the good
  half-year together), the bad one first; the sentences and what the tests cover are behind "more" at the
  heading.
- **What the marks mean is the first thing behind "How to read this"** in "Dip candidates", so a reader without
  a pointer finds it; the marks in the line above carry the dotted line of everything that says more when
  pointed at. The lists' heading "Mark · dropped" names the figure that stands beside each mark. The marks stand on
  the line of the box's title, and the tested figures run in one line under the line about the market, with the
  two controls ("How to read this", "Groups") together at its end; what a control opens stands under that line, as
  wide as the box, the sentences in columns of a readable width.
- **The plan's BUY line leads to "Could add"**: the box's name in the sentence is a jump to it.
- **Looking a stock up does not cost the reader their place.** A stock opened from the Portfolio view shows its
  details on the Watchlist with a link "Back to your plan" beside the company's name; the link, and the browser's
  Back, return to where the reader was. At the foot of a stock's details "Close these details" closes them and
  brings their row back into view. The Esc key does the same while the keyboard is inside the details, and also
  while it is on no control at all, as after a click on a symbol or a cell opened them (since 2026-11-27: Esc did
  nothing then); the details opened last close, and the keyboard goes to their row's button. A tooltip under the
  pointer takes the first press (it closes), as tooltips do everywhere. Esc is Cancel in every small form (a form
  inside the details takes the first press) and "Done" in a list's editor.
- **A purchase is recorded where the stock is listed.** Every row of "Could add" ends in "Add": it opens a form
  under that row, filled in with the row's amount at today's price (the size of the row, or what the cash gives
  the stock once the row is ticked) as shares, that price and today. Every field can be changed to what was really
  bought; the form says what the numbers come to before anything is saved, and for a stock that is held it adds
  the purchase to the holding. It records a purchase that was made and places no order
  (`src/app/watchlist/purchase-form/`), and it says so, because a form with a quantity, a price and a total looks
  like an order ticket: its first line is "This records a purchase you have made. Nothing is bought here.", its
  button is "Record this purchase", and "Add" says the same where the pointer rests on it and to a screen reader. Its box for the cash is ticked only when the cash recorded covers the
  amount filled in, so the form can always be saved as it arrives.
- **Several purchases are recorded in one step.** With two or more rows of "Could add" ticked, the foot of the
  table offers "Add the N ticked": one form with a line for each ticked stock (shares, price paid, what the two
  come to), filled in with what the cash gives each at today's price, one day and one box for the cash. A stock
  whose shares are emptied is left out. The shares a form starts from are rounded down to four decimals, so what
  it comes to is never more than the cash it was filled in from, and its box for the cash arrives ticked. The
  holdings and the cash are saved together; one sentence names what was
  recorded ("Recorded 3 purchases: ACME, ZED and TOOL. Cash is now $1,950.") and one Undo takes them all back
  (`src/app/watchlist/purchases-form/`).
- **Numbers stand under one another.** Every table, and every field a number is typed into, is set in a face whose
  digits have one width (`--font-figures` in `src/styles.scss`: the system's own, Segoe UI on Windows). The page's
  face for sentences and headings has no such digits ("1111" was half as wide as "8888"), so amounts in a column
  set to the right did not line up.
- **Every form that records a purchase behaves the same.** One name on its button ("Record this purchase": in a row
  of "Could add", after "Bought more", and for a stock that is not held yet), and one rule for the box "Paid from
  this portfolio's cash": it is ticked while the cash recorded covers what is entered and follows the numbers as
  they are typed, until the reader sets it. When the cash is short the form says so and leaves the cash alone ("It
  is more than the $40 of cash recorded, so the cash is left as it is."); it refuses only a purchase the reader
  ticked to be paid from more cash than there is (`coveredByCash`, `leftAsItIs` in `purchase-words.ts`).
- **The forms in a stock's details say what the forms in "Could add" say**: the sum first ("That is $1,800. You
  would then hold 40 shares at an average price of 70.00."), a question when the price paid today is far from
  today's price, and the sentence about the share kept outside stocks. "Sold some" arrives filled in for a stock
  that is over the limit, with the shares that bring it down to what fits ("Filled in from your limit: selling
  38.3198 shares at today's price leaves $1,951 of it, the most that fits."): the plan gives that amount in
  dollars, and the sum in shares was left to the reader.
- **A reload does not close what is open.** A list's rows are the same rows after a reload of prices (the table
  follows each stock by its symbol), so the details open under a row, and a purchase half typed in them, stay.
- **The answer to a tick is in sight.** In "Could add" what the ticked purchase would do stands above the table,
  under the instruction and across the box: the title "With your cash" with "Add the N ticked" and "Untick all",
  then figures with their names (see "Signal before sentences on the Portfolio view"). It is what a screen
  reader hears after a tick. The room it takes is kept free before anything is ticked, so a tick never moves the
  table down (in a narrow box, a phone, it does, by its own height); and the column "With your cash" is in the
  table from the start, empty until a row is ticked, so a tick does not move the other columns sideways either.
- **The page keeps its place while it loads.** While the first prices arrive "What you own" holds the room its
  table will take (a row a holding), the plan and "Could add" hold theirs, and "How the plan was tested" is not
  shown: it used to stand in the first screen for a few seconds and then drop by hundreds of pixels.
- **A stock has an address.** With a stock's details open on the Watchlist the address is
  `/watchlist?stock=ACME`: a reload of the page, or a bookmark, comes back to the stock with its details open.
  It is written in place of the address that was there, so the browser's Back still leaves the Watchlist in one
  step. A stock that is in no list opens nothing, and the line beside "Find a stock" says so.
- **A form's own button is its main action.** "Record this purchase", "Record this sale", "Save", "Add list" and
  the like are filled in the page's blue, "Cancel" beside them is plain, and the buttons that only open
  something ("Add", "Bought more") are outlined. A row's purchase form in "Could add" comes back as it was left
  when another row's form was opened in between; Cancel starts it again from the row.
- **An explanation shows its first sentence; "more" opens the rest.** The owner's choice (2026-11-26): the page
  was to be taken in, not read at length. With everything closed the Portfolio view had about 520 words of prose
  in sight where it had about 1,830. (Later the same day the owner found that still too much text: on the
  Portfolio view the first sentences went behind one control a box, see "Signal before sentences on the Portfolio
  view". "more" is left there inside "How the plan was tested", once that box is opened.) What is shortened is
  explanation: the lead of "Could add", its worked example and the notes about its columns; what the two "case"
  columns are and how alike the holdings move; what a share kept outside stocks and a level for taking a profit
  come to; each verb of "How the plan was tested" and how the plan did; how stocks marked DIP did (under "Dip
  candidates"); and in a stock's details the test results after the first sentence of "Why ...", the context
  that is not part of the mark, and the part that is the same under every stock. The answer is never shortened:
  the plan's lines, every figure, the reader's own results, the bad and the good case in dollars, what a form
  says. No word is deleted or changed for it: the whole text stays in the page (`app-more` hides what follows
  the first sentence, `appMoreRest` the paragraphs and lists that belong to it), so the wording tests read what
  they always read. What was opened is kept in this browser (`explanations.open`), and an explanation that is
  the same under every stock is then open under every stock. A second sentence of a few words stays in sight
  with the first.
- **A day the data does not arrive is said where the reader looks.** When not one price loads, the plan box says
  "Today's prices could not be loaded: the data source did not answer. Without them there is no plan to show." with
  "Try again", "Could add" says the same, and "What you own" lists the holdings from what is recorded (no worth, no
  limit in dollars: the cash alone is not called the portfolio). The boxes used to stay on "Working it out from
  today's prices." for good, with the failure said only in the bar. When the database does not answer and this
  browser holds nothing of its own, the plan box says that the saved portfolios could not be read, and how to start
  the app: it does not read like a first run.
- **The forms agree with one another.** In every purchase form the box about the cash and the sum stand before the
  buttons, on the screen and for the Tab key. "Sold some" asks about a price a fifth or more from today's, as the
  purchase forms do. A price filled in by the page keeps its cents ("70.10", not "70.1"). The fields of the plan
  box wait until the saved portfolios have been read. Esc closes a stock's details also after a click inside them.
- **A purchase form says which portfolio it records into.** The forms in "Could add" say it in their first line
  ("This records a purchase you have made in Savings. Nothing is bought here.") and in the box about the cash
  ("Paid from the cash of Savings ($5,000)"): with several portfolios the name on the page can be scrolled out of
  sight. The form for the ticked stocks stays open, with what was typed, when a row is unticked while it is being
  filled in.
- **One answer to a tick, and a way past the tables.** "Add the N ticked" is one button, with the answer to a
  tick; the form it opens stands at the foot of the table, and Cancel puts the keyboard back on the button.
  For the Tab key a link in front of the table of "Could add" and in front of each list ("Skip the table of 17
  stocks", "Skip the list Tech") leads past it; it is out of sight until it has the keyboard. "/" on the Portfolio
  view leads to "Find a stock" on the Watchlist. With the details of two or more stocks open, the line of "Your
  lists" offers "Close all N open details"; Esc on a row's own button closes its details.
- **"How the plan was tested" runs across the window** from 2500px, under both columns: in the left half only it
  was a column 1,400px tall beside an empty half of the page. THE PLAN stands across the box by itself, its
  account in as many columns as fit (three at most) beside the one heading, each column starting where the text
  of the reason under it starts; the reasons of today's steps follow in a grid of their own, in the plan's order
  across and then down. Opening one of them makes its own row taller
  and moves nothing sideways (in one list of balanced columns, opening anything re-flowed them all). "less"
  stands at the end of the first paragraph and again at the end of the last, and pressing the second one puts the
  keyboard back on the first. A stock's details are set in
  the page's own face, like every other paragraph, and say once what the "+" and "−" in front of their context
  lines mean.
- **The lists are ordered together, and like "What you own".** A click on a heading in one list orders every
  list by that column (as "Key columns / All columns" is one choice for all of them), and a list shown later
  starts the same way. The first click puts the biggest first for a number, A first for a name and the soonest
  first for a date; the column the rows follow carries the same small triangle as in "What you own" (Material's
  own arrow is not drawn). A stock opened from the plan, from the address or with "Find a stock" opens in its own
  list (not in the table of "Dip candidates", where a marked stock has a second row) and comes into view with its
  list's name and column heads, not at the top of the window with its figures bare. Funds are counted in words in a
  list's line ("3 funds").
- **The plan comes before its numbers in the page too**, as it does on the screen: the Tab key goes from the
  portfolios to the plan and then to cash and the limit, and a screen reader hears "To do today" first. What a
  field is shows above it while it has the keyboard, not over the sentence under it. On the Watchlist a list's
  table carries the list's name for a screen reader, and one minus sign (the true one) is used in every column.
- **The keyboard is never left on nothing.** After Cancel or Esc in a form, and after "Keep it", it goes back to
  the button that opened the form ("Add", "Add the N ticked", "Bought more", "Sold some", "Edit", "New portfolio",
  "Rename", "Delete", "New list", a list's "Edit list"); "Edit" puts it into the first field. In the lists the
  button at the end of a row, the row's one tab stop, says which company the row is.
- **A slip is caught while it is typed.** In every form that records a purchase or a sale, a problem is said as soon
  as a field was changed (an empty field, more than the cash recorded), not only after the button. The forms in
  "Could add" also point out, in the orange of a warning, what looks like a digit too many or too few: a price paid
  today that is 20% or more from today's price, and an amount of twice the row's or more ("The price paid is 900%
  above today's price of 50.00. ... Check the numbers before you record it."). That is a question, not a refusal:
  the purchase can still be recorded (`src/app/watchlist/purchase-words.ts`). In the same way they say when a
  purchase paid from the cash would take the cash under the share you keep outside stocks ("After this purchase
  your cash would be $1,200: $800 under the $2,000 you keep outside stocks."): your own number, said before you
  save, and nothing is refused.
- **A purchase or a sale is recorded as it happened.** For a stock that is held, "What you own of it" offers
  "Bought more" (this purchase only: shares, price, day) and "Sold some" (the shares sold, the price, the day) before "Edit" and
  "Remove". The page says what the holding would then be before anything is saved, and works out the new number of
  shares and the new average price (`withPurchase` and `afterSale` in `src/app/watchlist/positions.ts`). Selling
  every share takes the stock out. "Edit" is for correcting what is recorded.
- **A sale is kept with its result** (roadmap 3, 2026-12-29; until then a sold stock left the portfolio and its gain or
  loss was forgotten). "Sold some" always asks the price and the day. The sale is kept in its portfolio (`sales`,
  `src/app/watchlist/sales.ts`), so its Undo, an export and an import carry it. "What you sold", under the box of
  what there is to do, lists the sales of the portfolio shown: closed, one line with the result of all of them;
  opened, a row a sale (day, days held, shares, both prices, result), the newest first. "Remove" takes out a record
  entered by mistake and leaves shares and cash alone. Fees, taxes and dividends are not in a result. Sales made
  before this day are not known, "Remove this holding" records no sale, and sales on the practice account at Alpaca
  are not listed: Alpaca keeps that record.
- **What each portfolio is worth is kept, a line a day** (roadmap 5, 2026-12-29). Nothing on the page shows it yet: it
  is the ground for a chart and an honest return (roadmap 8), and a day not recorded cannot be read again later. The
  app's daily recording writes it, with the prices it has just read, under the key `worth` of the database: by the
  portfolio's id, its worth, its cash, and the running total of money put in less money taken out
  (`tools/recorder/worth.js`, `src/app/watchlist/worth.ts`). It is not in the browser and not in an exported file.
  - The running total stands in the portfolio itself (`putIn`), starts at nothing on the day this came in, and moves with
    every change: cash typed in under "Settings"; a purchase not paid from the recorded cash, and a sale whose money
    did not go there; a holding added, corrected or removed by hand or by an import, at today's price. A trade settled
    with the recorded cash moves nothing. An Undo takes it back with the change.
  - A purchase entered with an earlier day, or none, counts at today's price: what the stock did before it was entered
    is no gain of the days recorded.
  - Shares that come in while no price is known (a file with a stock of none of the lists, prices not loaded yet) wait
    (`toPrice`) and are counted at the first price; until then the daily line counts them at the day's price. Shares
    taken out without a price count at the last one in the log.
  - A portfolio with a stock that has no price that day is left out that day, and the recording says how many were. When
    the worth cannot be kept, the recording counts as failed, the page says so, and it is tried again.
  - A new portfolio never gets the id of one that was deleted or replaced by an import, so it does not go on with that one's days.
  - Known limits: a dividend, interest or a fee entered by correcting "Cash" counts as money put in or taken out, not
    as a gain or a loss. For the practice account at Alpaca the worth and the cash are kept, and not what was put in:
    Alpaca knows that. The money moves within a day are one sum. A deleted portfolio brought back from a file goes on
    with that file's own total: what changed between the export and the deletion is not in it. While shares wait for a
    price the page has not seen (normally a second), what they gain from day to day is not counted as a gain; and a stock
    that never had a price in the app is taken out at nothing.
- **A trade is recorded with its money.** When the portfolio has cash recorded, the form has a box "Paid from this
  portfolio's cash" (for a sale: "The money went to this portfolio's cash"), ticked to
  start with, and says before saving what the cash would then be. Without it the money of a purchase would be
  counted twice, as the stock and as cash, and every size in the plan would be too large. A purchase that cost
  more than the cash recorded is refused with the two ways on (untick the box, or correct "Cash" first). The holding
  and the cash are saved in one step; a sentence then says what was recorded ("Bought 30 more shares of ACME at
  60.00. Cash is now $3,200."), and its Undo takes both back. A first purchase, recorded with "Add" in "Could
  add", works the same way; "Edit" never touches the cash, and what it replaced can be taken back too ("ACME is
  now recorded as 12.5 shares at 96.00.", with Undo).
- **A message with "Undo"** (a list or a stock removed, a holding removed or a trade recorded on the Watchlist, a
  purchase added in "Could add" while the plan box with its notice is out of sight) stays for 30 seconds.
- **Deleting a portfolio is asked about once.** "Delete" turns into a question in place, naming what goes ("Delete
  "Savings" with its 6 stocks?"), with "Keep it" first and under the keyboard, then "Delete it". It is the one act
  on the page that takes a whole account's holdings, and its Undo is gone at the next change.
- **The live record says the middle stock.** The line under "Dip candidates" ("Since Nov 21 this page has flagged
  21 DIPs: the typical one is +2.1% so far, against ...") gives the middle return, not the average: one stock
  whose first recorded price was wrong moved the average of twenty by many points. A change that rounds to nothing
  is "0.0%", never "-0.0%".
- **What a row's numbers mean can be reached with the keyboard.** In "What you own" and in "Could add" the cells
  of a row explain themselves where the pointer rests (the plan's sentence, where a bad and a good case come from,
  how a size was worked out). A cell cannot take the keyboard, and the stock is the row's one tab stop: reached with
  the Tab key, the stock shows the company's name and then what the cells of its row say, under the name of each
  column, in a box that opens above the row. In "Could add" that is what differs from row to row (how far it
  dropped, how it grows, the two pieces of context, how it moves with what you own); how a size and the two cases
  are worked out is said in words under the table. Under the pointer the stock shows the name alone, as before.
- **A stock's name opens its details everywhere**: in "What you own", in "Could add", in "Dip candidates" and in the
  lists. On the Watchlist a click anywhere on a row does the same, in place. On the Portfolio view only the name
  does, because opening a stock leaves that view: a row of "Could add" has a box to tick and a button, and a click
  that missed one of them used to take the reader away. Coming back ("Back to your plan", or the browser's Back)
  returns the reader to where they were, with the keyboard on the stock they left by. The stock's page at the data source is a link inside the
  details and opens in a new tab.
- **"Dip candidates" says which of its stocks move together.** The sentence "owning all 9 is nearer to one big
  bet than to 9 separate ones" could not be used without knowing which stocks are tied (the owner: "I can't
  leverage it since I don't know what stocks move together"). The groups are behind the control "Groups" in the
  box, closed until asked for and remembered: "Which of them move together", a line a group:
  a letter, its stocks, how many they are and the sector they share ("A · ACME, BOLT, CHIP · 3 stocks, mostly
  Technology"), and last the stocks that moved with none of the others. Each row of the table
  carries its group's letter in a column "Group", with a dot of the group's colour in front of it (a dash for a
  stock on its own); where the pointer rests on it, it says with which stocks it moved and how closely. A group is
  a set of stocks whose daily price changes moved closely together over the past year: groups are joined, the
  closest two first, while the average between their stocks is 0.5 or more (the mark the page uses for "closely"
  everywhere), so a chain of pairs does not make one group by itself (`tied-groups.ts`). The three group colours
  stay apart for every pair, also for a reader who does not tell red from green, and are none of the page's
  green, red or amber; a fourth group wears grey, and the letter always says which group. It is a fact about the
  past year, not a tested reason to pick, and the note under the list says so: whether spreading a purchase over
  groups lowers the risk was not tested. Nothing is ranked by it. The sentence on one bet itself is behind "How
  to read this", whole, after the account of the tests: also on a day the stocks fall into no group, and with the
  table put away (a review found it behind "Groups" and a second "more", and gone in those two cases).
- **The group letter is in every table, under one grouping for the whole page** (the owner: "add the group
  everywhere so that I can see"): the lists, "Dip candidates", "What you own" and "Could add" each have a column
  "Group", and a letter means the same group in all of them. A table that shows only some of a group's stocks
  says how many the group has and names the others ("1 of the group's 3 stocks: with ACME and CHIP"), so a letter
  never stands for stocks the reader cannot find. In "Could add", once two or more rows are ticked, one of the
  figures of the answer says whether they move together ("Moved together  ACME and BOLT (group A)", or "none of
  the 2"); the sentence is where the pointer rests on it and with the box's explanations.
- **Every table's rows can be ordered by its columns** (the owner: "all tables must have sortable columns"). A
  click on a heading orders the rows by that column, the biggest first for a number and A first for a name or a
  group; a second click turns the order round; the column the rows follow carries a small triangle. In the lists
  a click in one list orders them all. "Dip candidates" and "Could add" still open A to Z and the page orders
  nothing before the reader clicks: an order is the reader's own view, and the page ranks no stock.
- **On the Watchlist "held" means held in any portfolio**, and the tag says in which ("You hold this in Savings
  and Brokerage.", also in the stock's mouse-over and in what its row says to the keyboard). It used to follow
  the portfolio last chosen on the other view (the owner: "mapping to a random portfolio is odd"). In a stock's
  details a small row "Record in" chooses, right there, which portfolio its forms are about. The row stands only
  under a stock that some portfolio holds; where the portfolio being shown holds none of it, the row says which
  one does ("You hold this in Savings.") and a click on that name shows the holding.
- **A stock's details say nothing about a stake there is none of.** Under a stock without the mark stood "Where
  it fits" over "No size: it is not marked DIP.", and under a stock that is not held "What you own of it" over
  "Not in this portfolio." and a button "Enter what you hold", which opened a form for a first entry. The owner,
  with a picture of the three: "remove that - I don't need it there"; asked how much of it, they chose "only when
  it is empty". So "What you own of it" is under a stock that is held only, and the first-entry form is gone with
  its button. ("Where it fits" stayed under a stock marked DIP for a few hours more; then the owner had it
  taken out of the app: "remove the where it fits from the app - it should not be in the watchlist".) A first purchase is recorded with "Add" in
  "Could add", which lists the stocks marked DIP. What is given up, and was said with the choice: a holding of
  a stock without the mark that was never recorded can no longer be typed in on the page ("Import" at the foot of
  the plan box replaces every portfolio at once).
- **Small things.** "Delete list" in a list's editor asks in place, the
  answer that keeps the list first, as deleting a portfolio does. An address that is no page of the app leads to
  the Portfolio view. On a day no price arrives the Watchlist says so once above its lists.
- **"Dip candidates" is a table across the top of the Watchlist, built like the lists' tables** (the owner, of the
  box as a pane beside the lists with a small table of its own and paragraphs about it: "maybe that can be a table
  on the top where it becomes a table like the other ones but more polished in terms of prose"). The box
  (`src/app/watchlist/dip-candidates/`) is the table's frame, three short lines: the title with the marks' counts
  (the stocks marked today are in "What changed", above the box); the market; the tested figures. Under them the page hands
  in the lists' own table with the stocks marked DIP, A to Z: the lists' columns (key or all, by the one
  choice above the lists), the AI's column with "Ask AI about these" on the title's line, a stock's details opened
  where its row stands, and one more column, "List", that says which of the reader's lists the stock is in (both,
  for a stock in two). The table has an order of its own: a click on one of its headings orders it alone, and the
  lists, which are ordered together, leave it as it is. A marked stock that is on the page only because it is held
  (outside every list) is in the table and not in the question to the AI. What the box used to say in sentences
  ("Click a stock for its details.", the paragraphs about the tests and the groups) is behind "How to read this"
  and "Groups"; the tag "new" of its old table is the names on the title's line.
- **What a column means** shows under the pointer and also when its heading is reached with the Tab key, in the lists
  and in "What you own"; what the Cash and the limit fields are shows while the field has the keyboard. Whatever has
  the keyboard shows a blue ring, Material's own buttons included.
- **Sizes and colours are named once**, in `src/styles.scss`: one scale of type by role (`--text-lead`, `--text-title`,
  `--text-heading`, `--text-body`, `--text-data`, `--text-meta`, `--text-micro`; nothing on the page is smaller than
  12px), a width for sentences (`--measure`) and the colours. A component uses those names, not its own numbers.
- **Nothing is said from half the prices.** While prices are arriving the plan, the limit in dollars, the share that
  is cash and "No price for ..." are not shown: each would be wrong for those seconds.

`PRODUCT.md` says who the page is for and what must hold when it is changed. It is the brief the Impeccable design
skill reads; nothing in the app depends on it.

## Your portfolio against the market

The tests of the plan ended on an open question: the plan made money on new stocks, but no more than the market. So
the one figure that says whether owning these stocks has paid off for you is what the same money would have made in
the market, and the page says it right under the "What you own" headline.

| What it does | How |
|---|---|
| Counts each purchase from its own day | What was paid for a stock, times what the market did since the day it was bought; the amounts are added up |
| Compares like with like | It counts the stocks that have a price today and a purchase day in the past year (the page loads one year of the market's prices). When that is not all of them, the line gives the result of the ones it counts ("For 2 of your 5 stocks: +$260 (+6.5%) since bought.") and says how many are left out ("Left out: 3 with no price today, no purchase date, or bought over a year ago.") |
| Says when it is too early | Until the money has been in for 6 months on average (each purchase weighted by what was paid), a second line says so: "Too early to tell: on average this money has been in for 11 weeks. The tests looked at 6 months." |
| States the difference without judging it | "ahead of it", "behind it" or "level with it" |

It is a fact about what happened, not a tested signal: nothing in the plan depends on it. It counts only what is
owned now (a stock that was sold is not in the portfolio any more), and neither side counts dividends. The figures
and the sentences are in `src/app/watchlist/market-compare.ts`.

## What you record

- A position is a symbol, the number of shares, the average price paid and, optionally, the day it was bought. Without the day there is no time held and no comparison with the S&P 500 since the purchase.
- A position bought in several parts still has one day: the average day the money went in, each purchase weighted by what it cost. A small later purchase then moves the day a little instead of restarting the 6 months. "Bought more" in a stock's details applies this by itself; when the day of the holding or of the purchase is not known, the recorded day stays as it is.
- The portfolio value is worked out: the positions at today's prices plus the cash. Each stock's "% of total" and your limit are shares of it.
- The table shows "Market since", "Held" and "Bought" once at least one position has a purchase day; until then those columns would be empty, so they are left out.
- Under the "What you own" headline, one line sets the whole portfolio against the market: "The same money in the market on the same days: +$310 (+2.4%). Your stocks are $95 ahead of it." Each purchase is counted from its own day, as if that money had gone into the market instead. See "Your portfolio against the market" above.
- The table starts with the biggest holding first; a click on a column heading orders the rows by that column, and a second click turns them around.
- A holding that is in none of your lists gets a row in an extra list, "HELD, NOT IN A LIST", so it has a price and details to open.
- Of every save the version before is kept too. Export and Import at the foot of "What you own" move all portfolios as one file.
- The page reads what is saved again whenever it comes back into view, so a change made in another tab, another browser or by the app's daily recording is picked up.
