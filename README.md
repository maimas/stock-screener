# Stock Screener

A page that shows your portfolios and watchlists and a plan for today, with marks that were tested on past data.

## Install

1. `git clone https://github.com/maimas/stock-screener.git` and `cd stock-screener`
2. `docker compose up -d` (needs Docker Desktop)
3. Open `http://localhost:4200`

## Run it

- **What to install:** Docker (Docker Desktop on Windows and macOS, started) and Git. Without Git: use "Download ZIP" on the repository's page and unpack it.
- **The first start** takes some minutes, because it builds the app.
- **Where what you record is kept:** in `~/stock-screener-data`, outside Docker. `db` holds the database and `backups` holds a plain copy of it for each day (`screener-YYYY-MM-DD.json`, the last 30 are kept). Set `SCREENER_DATA` to keep it somewhere else. Nothing personal is kept in what git tracks. Share the project as the repository (a link to it, or `git clone`), never as a zip or a copy of your own folder: your folder also holds your settings and your tools' own files.
- **Settings** go in a file named `.env` beside `compose.yaml`, one per line (for example `SCREENER_TZ=Europe/Berlin`). Docker reads it at every start. Do not give a setting on the command line for one start only: the next plain start would use another folder or port.
- **The daily log:** the app records it by itself on weekdays at 16:30 New York time, while it is running. Outside the Americas, set `SCREENER_TZ` to a time zone name such as `Europe/Berlin`, so days are named in your zone.
- **Moving to another computer:** stop the app, copy that folder, start the app there.
- **"Read it for me":** sign in once with `docker compose exec reader claude`, type `/login`, then `/exit`. The sign-in has an end date and is asked for again after it. Each person uses their own Claude plan.
- **Updating:** `git pull`, then `docker compose up -d --build` (also after `npm run evidence`). Or `node tools/update/update.js --folder <this folder> --commit <full id of a commit on main>`: it copies the records first, checks that none is gone or emptied after, and puts the version before back when the new one does not work.
- **Stopping and removing:** `docker compose down`. `docker compose down -v --rmi all` also removes the sign-in and the images (the app's and the database's). The data folder stays: it is yours to delete.
- **If the database will not start:** move the `db` folder aside and start again, and the newest daily copy is put back by itself. Or put `COMPOSE_FILE=compose.yaml:compose.volume.yaml` into `.env` (on Windows `;` in place of `:`), then `docker compose up -d` as always. That keeps the database in a Docker volume while the daily copy still goes to the folder.

## Good to know

- It needs Docker Engine 28 or newer (`docker version`).
- The sign-in for "Read it for me" needs a real terminal window (PowerShell, Terminal, cmd; not Git Bash) and is left with `/exit`, not by closing the window.
- It was run on Windows with Docker Desktop; macOS, Linux and ARM computers were not tried.
- On Linux the data folder's files belong to root and to the database's own user, so copying the folder needs `sudo`; started with `sudo`, the folder is in root's home.
- Never keep the data folder where a sync program (OneDrive, Dropbox, iCloud) watches: those lock and replace files under a running database.
- From a WSL terminal `~` is another folder, so the app would start empty.
- Set `SCREENER_PORT` when port 4200 is taken.
- The database needs a processor with AVX (any from the last ten years).
- The page answers on this computer only, not on your network.

## What the page shows

The page has two views. The Portfolio view answers "what do I own, and what do I do?" with a plan for today, made of steps that were tested on past data and sized in dollars for your portfolio. The Watchlist view answers "what is on sale?" with the stocks marked as dips, and the details of each stock.

[What the page shows, in detail](docs/what-the-page-shows.md)

Over the Portfolio view the portfolios are tabs, with a dot on each for what its plan asks today (red to sell, green to buy, amber to decide, grey for nothing), and one strip under them says what to do, holds every setting behind one "Settings" button, and shows what the steps change (since 2026-11-30). The Portfolio view is one table for the portfolio shown (since 2026-11-29; the owner: "the portfolio needs to clearly show positions plus sugestion and new additions if any"): what it holds, a stock a row; then what this week's buy adds to it (which of the stocks marked DIP, in which of your portfolios, how many dollars of each); then the stocks marked DIP that the buy leaves out. Each row says the position (value, share of the portfolio, result, the market over the same time and how far the stock is against it), its risk (the tested bad and good case, for a stock marked DIP), what the Watchlist says of it (its mark and how far it dropped, the Watchlist AI's word, how many of its holders are in profit), and what to do: the plan's step and the Portfolio AI's suggestion beside it. A click on a row opens the stock's details as the Watchlist shows them, with the forms that record a purchase or a sale. The AI is asked by the page itself (see below); its amounts stand beside the plan's until you take them ("use it"), and the engine checks every amount. None of the picking or splitting was tested; each week the app records on paper what each way of buying would have bought, and judges it 26 weeks later (pre-registered #13). How the buy works and its known limits: [This week's buy](docs/buy-plan.md).

A practice account at Alpaca can be one of the portfolios (optional, since 2026-11-30). Alpaca's "paper" account has real prices and real order handling, and money that is not real. With its two keys in the file `.env` beside `compose.yaml` (`ALPACA_KEY_ID`, `ALPACA_SECRET_KEY`; the file is not shared), the app copies that account into your portfolios as "Alpaca (practice)" and keeps it as Alpaca has it: its cash and holdings cannot be typed on the page. Where the plan asks for a buy or says SELL SOME there, the row has "Order…": a panel shows the whole shares, the price limit and the cost, and whether your limits allow it, and the order is placed only when you press "Confirm order". Trading is off until you turn it on in that portfolio's "Settings", where the two limits also are (the most for one buy, the most for the buys of one day). The app can reach only Alpaca's practice server, the keys never reach the page, and no other portfolio counts that account's money as yours. More: [what the page shows](docs/what-the-page-shows.md).

## What the app keeps

| Key | What it holds | Changed by |
|---|---|---|
| `portfolios` | Your portfolios: what you own, cash, your limit for a loss on one stock | The bar at the top of the Portfolio view, the rows of its table, and each stock's details |
| `watchlists` | Your lists and the stocks in them | "Edit list" on a list and "New list" at the top of the lists |
| `log` | The daily log: price, verdict and analyst figures of every stock, one entry a day | The page when it loads prices, and the app's daily recording |
| `readings` | What Claude Code read in the news about a stock's fall, one reading a stock | "Read it for me" in a stock's details |
| `claude-views` | Claude's view of a stock (BUY SOME, WAIT or AVOID, with its reason), by stock and by the day it was asked; and the order it would buy a group's stocks in (up to three, best first, a reason each), by day and by the group's letter | "Ask AI about these" above a list, "Ask AI about this stock" in a stock's details |
| `portfolio-ai` | The Portfolio view's AI readings, by portfolio (its id, not its name) and by day: what the portfolio leans on and lacks, and a word on each stock held, with what it would do about the plan's step on it (until 2026-11-29 also each stock of the folded "Could add" box and a ticked set) | The Portfolio view by itself, and "Ask the AI" in its bar |
| `worth` | What each portfolio was worth each day, its cash, and the running total of money put in less money taken out; by the portfolio's id, not its name. In the database only: not in the browser and not in an exported file | The app's daily recording |
| `recorder-status` | What the daily recording last did | The app's daily recording |
| `buy-move-answers` | The AI's moves for "This week's buy", by portfolio shown (its id, not its name) and move (each counted portfolio's cash and the engine's picks): its idea, BUY or NOTHING, an amount per portfolio per stock with its reason, what to watch, its sources; at most 10 a portfolio | The Portfolio view by itself, and "Ask the AI" in its bar |
| `buy-plan-reviews` | The AI's reviews of the old Buy plan box (until 2026-11-29), kept for the shadow books' rule "ai": KEEP, MORE, LESS or DROP for each pick with its reason; at most 10 a portfolio | Nothing since the box was replaced |
| `shadow-books` | The shadow books: each week, what each way of buying would have bought on paper, for a made-up $10,000 and for each portfolio with cash to use | The app's daily recording, once a week |
| `shadow-status` | What the weekly shadow purchase last did, with the made-up $10,000's scoreboard | The app's daily recording |
| `broad-log-YYYY` | The broad record, one key a year: once a week, the same reading as the daily log for a fixed list of 202 stocks (the newest test's, `tools/recorder/broad-list.js`), so that new rules can be tested forward on stocks nobody picked | The app's daily recording, once a week |
| `broad-status` | What the weekly broad reading last did | The app's daily recording |
| `evidence-status` | What the last refresh of the backtests did | `npm run evidence` |
| `broker-portfolio` | The last copy of the practice account at Alpaca, as a portfolio: what the app puts back over every save of `portfolios` | The app, each time it copies the account |
| `broker-settings` | Your switch and limits for orders: trading on or off, the most for one buy, the most for the buys of one day | "Settings" of the portfolio "Alpaca (practice)" |
| `broker-log` | Every order placed and every answer of the broker, by day | The app, when you confirm or cancel an order |
| `copy-status` | The outcome of the last daily copy | The app, after each daily copy |

Of every key the version before the last change is kept too.

## What Claude Code does for the page

"Read it for me" in a stock's details hands Claude Code one job: read why this stock fell on that day. It runs in a container of its own (the reader), and its only way out is the gate, which lets through Anthropic's addresses and nothing else. The sign-in is kept in a Docker volume, not in the data folder. It can search the web and do nothing else, and nothing about what you own goes into the question: only the stock's name and symbol, and the day and size of its fall. Claude Code itself tells every run the email of the signed-in account; that cannot be switched off from here, and a run that can only search has nowhere to send it but a search. The answer is context, not a tested signal: it changes neither the mark nor the plan.

"Ask AI about these", above each of your lists on the Watchlist, hands it a second job (the page calls it "AI"; it is the same Claude Code): say for each stock of the list whether it would buy some now, wait, or avoid it, with a short reason. The answer fills the column "AI · not tested", beside the mark, said quietly in small letters so that it does not read as one. The page keeps the AI's first 6 words of reason, with "…" when it wrote more (a reason cut mid-phrase, such as "for the wild swings to", read as whole and could mean the opposite), and its sentence whole up to 80 words; past that it keeps the whole sentences that fit, and only a single sentence longer than that is cut, with "…". A sentence saved cut before says so under the pointer and in the details; asking again gives it whole. This is Claude's own opinion and no test stands behind it. It changes neither the mark nor the plan nor any amount, and the table is not put in an order by it. The same limits hold as for "Read it for me": it can search the web and do nothing else, and nothing about what you own goes into the question. What goes in is the stock's name and symbol and every indicator the page has of the stock and of the market, each a number or a fixed word: what its details and the table show (how far it dropped, how it grows, the business beside its industry, what analysts and owners show, how the price moved), the tested cases of the plan, what the daily log knows (since when it is marked, how analysts moved their target), the fear index and how far the market is below its high; and with them what the tests say, in full. Nothing that is held: the Watchlist and the portfolio are not tied together, and the AI's view says nothing of a holding, a plan or a limit. The same run says why the stock fell on its worst day, and that is kept as the stock's reading, so "Why it dropped" shows it without a second question. The judgment is made at high effort and may take up to three minutes a stock, usually about half a minute. The list of stocks you hold outside every list has no such button, because that list is made of what you own. A list is asked about stock by stock (about half a minute and a few cents of your Claude plan each), ten stocks at a time at most. Every view is kept with its day, and "How the AI's views turned out", above your lists, says how the stocks did in the four weeks after each view, beside the S&P 500 over the same days: a look at how good the views were, not a test.

After the stocks of a list, Claude is asked once more for each group of stocks that move together (the letters of the "Group" column) that has a stock in that list: it sees the group's stocks side by side, their main figures and the views it gave of them, and puts up to three of them in the order it would buy them, best first, with a reason each; a stock it would not buy at all stays out of the order, so the order may hold fewer, or none ("None to buy now"). (Until 2026-11-28 it named one stock; the owner then asked for the order: "I might want to buy few from a group and for that I need to chose the best ones in order".) The stocks compared are those of the group that are in any of your lists and have a view of the past week; a stock you hold outside every list is never among them. A stock in the order shows its place right after the AI's word and a middot, with its group at every width ("Wait · 1st of A"); every compared stock says at the pointer what the order is, and a stock's details list it a place a line, with the stocks it left out. A place comes from the newest comparison of the stock's group as it is on the page today (groups are worked out anew each day); a comparison of stocks that are in other groups now shows none. Sorting by the AI's column puts the places in order among the stocks with the same word. It is Claude's own order, not tested, and the page's own marks still rank nothing; a group's stocks moved closely together over the past year, so buying all three is still close to one bet. Each group is one more run with the same limits as a view.

The Portfolio view has an AI of its own, apart from the Watchlist's (the owner keeps the two views separate). Unlike the Watchlist's, it is told the portfolio it judges against, because whether a stock suits a portfolio depends on what is in it: each holding's symbol and name, its share of what the portfolio is worth, its gain since bought and the same checked indicators, the cash as a share of the portfolio and your limit as a share. No dollar amount and no account name goes into a question. One question about a portfolio says what it leans on and what it lacks, with a word on each stock held (FINE, WATCH or RETHINK). It is also told what the tested plan says of each stock held, in the plan's own words (SELL SOME, YOUR CALL, KEEP, NO OPINION), and says what it would do about a step that asks for something: of SELL SOME, "sell now" or "wait until" a day it names (at most 13 weeks away; the stock stays flagged as over your limit while you wait); of YOUR CALL, "keep" or "sell". The step itself stays the plan's. What to buy is the question of the buy's own AI. The page asks both by itself, one after the other (the owner, 2026-11-29: "AI needs to trigger automatically so that I don't have to click the button"): a few seconds after the Portfolio view is in sight with today's prices, when what the AI last answered is no longer about what the page shows (no reading of today, another stock held, a step of the plan that is not the one it was asked with, another buy). It asks each thing once, at most three times a day for each question and portfolio; a question the AI was too busy for is asked again after a moment, and one that failed, or a buy you changed by hand, waits for "Ask the AI" in the bar, which asks at once. Like every AI part of the page it is the AI's own opinion, marked "not tested": it can search the web and do nothing else, it gives no amount or size (the page sizes every purchase by its own tested rule), and it changes no mark, plan line or amount. A reading of a portfolio is made at high effort and may take up to five minutes; a mix up to three.

## For maintainers

- What is built next, one item a day: [the roadmap](docs/roadmap.md). Who builds it and how: [the team](docs/team.md).
- The development server: `npm start`, on port 4201. The page is built from the code in this folder; what it saves, asks of the AI or orders goes to the app in Docker (which must be running), so it shows your own records and what you do there is real. It needs Node 24.
- To try things out on made-up records: `npm run start:sandbox`, on port 4202. It keeps nothing: what you enter is gone when it stops. (`npm run start:lan` is the same for a phone on your Wi-Fi.)
- Tests: `npm run test:tools`; the page's tests, `npx ng test --watch=false --browsers=ChromeHeadless`; `npm run test:mongo`; `npm run check:docker` (starts the whole stack on a throwaway project and checks it); `npm run share:check` (says whether the folder is safe to hand over). GitHub runs the first two and the build on each pull request and on main.
- Claude Code's version is pinned in the `Dockerfile` and raised on purpose: change the number, rebuild, run a real reading.
- No tested number is typed into the app by hand: the backtests record what they measure, and `npm run evidence` carries it into the texts. An update is refused, and the page says so, when a statement the app makes in words would no longer be true (see `tools/signal-backtest/README.md`).
- The recorder uses the app's own code for the verdict and the readings (`tools/recorder/app-code.js` loads the TypeScript), so the log reads the same whoever wrote the day.
- To try a second copy beside your own app (another checkout, a fresh clone), first give it its own name, folder, port and image, or it replaces your app or uses your data. In that copy's `.env`: `COMPOSE_PROJECT_NAME=screener-try`, `SCREENER_DATA=<an empty folder>`, `SCREENER_PORT=4291` and `COMPOSE_FILE=compose.yaml:try.yaml` (on Windows `;` in place of `:`), where a file `try.yaml` beside it gives the services `app`, `reader` and `gate` the line `image: stock-screener:try`. Then `docker compose up -d --build` there as always.
- To put old files or a daily copy into the database by hand, with the database running (`docker compose up -d mongo`): `docker compose run --rm --no-deps -v "<folder>:/import:ro" app node tools/store/import.js /import`

| Command | What it does |
|---|---|
| `npm run evidence` | Re-runs the backtests and updates the figures the page quotes. It needs Python and the downloaded data, which git does not carry, so on a fresh clone run it with `-- --refresh` first |
| `npm run evidence -- --refresh` | The same, after downloading fresh prices and earnings for the test lists (about 20 minutes; `--dry-run` shows what would change) |
| `npm run evidence:schedule` | Optional: has Windows do that refresh every fourth Saturday (`npm run evidence:unschedule` removes it) |
| `npm run schedule:status` | Shows whether that task is registered and when it last ran |
| `npm run log:record` | Records the daily log now, in the running app (the app does it by itself on weekdays) |

## Licence

MIT: see `LICENSE`. The page's layout started from the Material Pro Admin template; its files under `src/assets/styles` keep their author's notice.
