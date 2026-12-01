'use strict';
/**
 * The dev server's proxy table, in its two ways.
 *
 * `npm start` (port 4201, REAL_RECORDS=1, set by tools/dev/start-real.js): the page from the code here, on the
 * records of the app in Docker. What the page saves, asks of the AI or orders goes to that app; no store is started
 * here. What is done on that page is real.
 *
 * `npm run start:sandbox` (port 4202), and this file when REAL_RECORDS is not set: the routes to the data providers
 * stay in proxy.conf.json, and this file adds one more, /store, which answers what you record in the app (your
 * portfolios, lists and log) from memory: this server keeps nothing, and the store says so with every answer, so the
 * page tells you. It starts the small server behind it inside the dev server's own process, so there is nothing else
 * to run. It is for trying things out.
 *
 * The same small server answers /claude: what the page may ask of Claude Code (tools/claude/reader-routes.js).
 * Without it the page simply does not offer it. In the sandbox "Read it for me" runs the Claude Code installed on
 * this computer, if there is one, and the page's messages about it name `docker compose`, which is the app's way.
 *
 * STORE_PORT can move the store. DEV_LAN_HOST (this computer's address on the Wi-Fi, e.g. 192.168.4.35) lets a phone
 * on the same network use the store too; start with `npm run start:lan`, which sets it.
 */
const routes = require('./proxy.conf.json');
const {createMemoryStorage} = require('./tools/store/storage-memory');
const {startStore} = require('./tools/store/store-server');
const {readerRoutes} = require('./tools/claude/reader-routes');
const {viewRoutes, oneAtATime} = require('./tools/claude/view-routes');
const {runRecipe} = require('./tools/claude/claude-cli');
const {recipe: readingRecipe} = require('./tools/claude/why-it-dropped');
const {recipe: viewRecipe} = require('./tools/claude/claude-view');
const {recipe: compareRecipe} = require('./tools/claude/claude-compare');
const {portfolioRoutes} = require('./tools/claude/portfolio-routes');
const {standsRecipe, mixRecipe} = require('./tools/claude/portfolio-ai');
const {buyPlanRoutes} = require('./tools/claude/buy-plan-routes');
const {buyPlanReviewRecipe} = require('./tools/claude/buy-plan-review');
const {buyMoveRoutes} = require('./tools/claude/buy-move-routes');
const {buyMoveRecipe} = require('./tools/claude/buy-move');
const {brokerRoutes} = require('./tools/broker/broker-routes');
const {simBroker} = require('./tools/broker/sim-broker');
const {alpacaBroker} = require('./tools/broker/alpaca-broker');
const {brokerSyncRoutes} = require('./tools/broker/broker-sync-routes');

// `npm start` (REAL_RECORDS=1): no store of its own. What the page saves, asks of the AI or orders goes to
// the app that runs in Docker, so this page, built from the code here, shows the owner's own records. Nothing below
// this block runs then: no store in memory is started.
if (process.env.REAL_RECORDS === '1') {
  const app = {target: `http://127.0.0.1:${Number(process.env.SCREENER_PORT) || 4200}`, secure: false, logLevel: 'warn'};
  console.log(`[store] your portfolios, lists and log are the app's in Docker (${app.target}): what you change here is saved there`);
  module.exports = {...routes, '/store': app, '/claude': app, '/broker': app};
  return;
}

const port = Number(process.env.STORE_PORT) || 4301;
const storage = createMemoryStorage();
const alsoAllow = process.env.DEV_LAN_HOST ? [process.env.DEV_LAN_HOST] : [];
// Claude Code runs one thing at a time here too: a view of a stock waits while a fall is being read, and the other way round.
const inTurn = oneAtATime();
// The practice account at Alpaca. BROKER_STAND_IN=1 puts the simulator in its place, under its name: the page can
// then be tried with an "Alpaca (practice)" portfolio, orders and fills, and nothing asks Alpaca.
const alpaca = process.env.BROKER_STAND_IN === '1' ? {...simBroker({storage}), name: 'alpaca-paper'} : alpacaBroker();
const routesOfClaude = [
  // That account as one of the saved portfolios: copied on request, and put back over every save of the book. First:
  // it answers one address under /broker and one save ahead of the store.
  brokerSyncRoutes({storage, broker: alpaca}),
  // Trading (tools/broker): the simulator, in memory here like the rest, and Alpaca's paper account when its keys are set.
  brokerRoutes({storage, brokers: {sim: simBroker({storage}), 'alpaca-paper': alpaca}}),
  viewRoutes({
    storage, run: inTurn(question => runRecipe(viewRecipe, question)), compare: inTurn(question => runRecipe(compareRecipe, question)),
  }),
  // The Portfolio view's own AI, told the portfolio it judges against (the views' AI above never is).
  portfolioRoutes({
    storage, stands: inTurn(question => runRecipe(standsRecipe, question)), mix: inTurn(question => runRecipe(mixRecipe, question)),
  }),
  // The AI's review of the Buy plan: told the plan's picks and amounts, never an account's name.
  buyPlanRoutes({storage, review: inTurn(question => runRecipe(buyPlanReviewRecipe, question))}),
  // The AI's buy move across the portfolios counted: told each by its id, never by its name.
  buyMoveRoutes({storage, ask: inTurn(question => runRecipe(buyMoveRecipe, question))}),
  readerRoutes({storage, run: inTurn(question => runRecipe(readingRecipe, question))}),
];
startStore({storage, port, alsoAllow, routes: routesOfClaude, where: 'memory only: nothing survives when this server stops'});

const local = {target: `http://127.0.0.1:${port}`, secure: false, logLevel: 'warn'};
module.exports = {
  ...routes,
  '/store': local,
  '/claude': local,
  '/broker': local,
};
