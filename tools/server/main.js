#!/usr/bin/env node
'use strict';
/**
 * Starts the app's server: connects to the database, puts back the newest copy if the database is empty (or
 * finishes a put-back that was cut short), starts answering, then starts the daily recording.
 *
 *   MONGO_URL    the database (required)
 *   PORT         4200
 *   HOST         0.0.0.0
 *   DIST_DIR     the built page (default: dist next to tools/)
 *   BACKUP_DIR   where the daily copies are kept and put back from (none: no copies, nothing put back)
 *   READER_SOCKET  the socket file of the reader (Claude Code's own container), for the "Read it for me" helper;
 *                  not set: the page is told Claude Code is not there
 *   ALPACA_KEY_ID, ALPACA_SECRET_KEY  the keys of an Alpaca paper account, for paper trading there (tools/broker)
 */
const path = require('node:path');
const {createMongoStorage} = require('../store/storage-mongo');
const {startDaily} = require('../recorder/daily');
const {recordDay} = require('../recorder/record-day');
const {readerRoutes} = require('../claude/reader-routes');
const {readerClient, askAtMostEvery} = require('../claude/reader-client');
const {viewRoutes} = require('../claude/view-routes');
const {portfolioRoutes} = require('../claude/portfolio-routes');
const {buyPlanRoutes} = require('../claude/buy-plan-routes');
const {buyMoveRoutes} = require('../claude/buy-move-routes');
const {brokerRoutes} = require('../broker/broker-routes');
const {simBroker} = require('../broker/sim-broker');
const {alpacaBroker} = require('../broker/alpaca-broker');
const {brokerSyncRoutes, syncBroker} = require('../broker/broker-sync-routes');
const {createAppServer, connectWithRetry, putBackThenListen} = require('./server');

async function main() {
  const {MONGO_URL, PORT = '4200', HOST = '0.0.0.0', BACKUP_DIR} = process.env;
  const distDir = process.env.DIST_DIR || path.join(__dirname, '..', '..', 'dist');
  if (!MONGO_URL) {
    console.error('MONGO_URL is not set.');
    process.exit(1);
  }

  const storage = await connectWithRetry(() => createMongoStorage({url: MONGO_URL}));

  const {READER_SOCKET} = process.env;
  const asker = READER_SOCKET ? readerClient({socketPath: READER_SOCKET}) : undefined;
  const reader = readerRoutes(asker
    ? {storage, run: asker.run, available: askAtMostEvery(asker.available, 60_000)}
    : {storage, available: () => false, run: async () => ({ok: false, reason: 'not-installed'})});
  // Claude's view of the stocks of a list: the same reader, asked with its other recipe. It answers before the
  // reading routes, which take every other address under /claude as their own.
  const views = viewRoutes(asker
    ? {
      // A view is given the time its recipe has (three minutes), and a little more for the way there and back.
      storage, run: readerClient({socketPath: READER_SOCKET, recipe: 'claude-view', timeoutMs: 210_000}).run,
      compare: readerClient({socketPath: READER_SOCKET, recipe: 'claude-compare'}).run, available: askAtMostEvery(asker.available, 60_000),
    }
    : {storage, available: () => false, run: async () => ({ok: false, reason: 'not-installed'}), compare: async () => ({ok: false, reason: 'not-installed'})});
  // The Portfolio view's own AI, told the portfolio it judges against: the same reader, with its two recipes. A
  // reading of a portfolio is given the time its recipe has (five minutes), a mix three, and a little more for the way.
  const portfolio = portfolioRoutes(asker
    ? {
      storage, stands: readerClient({socketPath: READER_SOCKET, recipe: 'portfolio-stands', timeoutMs: 330_000}).run,
      mix: readerClient({socketPath: READER_SOCKET, recipe: 'portfolio-mix', timeoutMs: 210_000}).run,
      available: askAtMostEvery(asker.available, 60_000),
    }
    : {storage, available: () => false, stands: async () => ({ok: false, reason: 'not-installed'}), mix: async () => ({ok: false, reason: 'not-installed'})});
  // The AI's review of the Buy plan, given the five minutes its recipe has and a little more for the way.
  const buyPlan = buyPlanRoutes(asker
    ? {
      storage, review: readerClient({socketPath: READER_SOCKET, recipe: 'buy-plan-review', timeoutMs: 330_000}).run,
      available: askAtMostEvery(asker.available, 60_000),
    }
    : {storage, available: () => false, review: async () => ({ok: false, reason: 'not-installed'})});
  // The AI's buy move across the portfolios counted, given the seven minutes its recipe has and a little more for the way.
  const buyMove = buyMoveRoutes(asker
    ? {
      storage, ask: readerClient({socketPath: READER_SOCKET, recipe: 'buy-move', timeoutMs: 450_000}).run,
      available: askAtMostEvery(asker.available, 60_000),
    }
    : {storage, available: () => false, ask: async () => ({ok: false, reason: 'not-installed'})});
  // Trading: the simulator inside the app, and Alpaca's paper account when its keys are set.
  const alpaca = alpacaBroker();
  const broker = brokerRoutes({storage, brokers: {sim: simBroker({storage}), 'alpaca-paper': alpaca}});
  // The practice account at Alpaca as one of the saved portfolios: copied on request, and put back over every save of
  // the book. First of the routes: it answers one address under /broker and one save ahead of the store.
  const brokerSync = brokerSyncRoutes({storage, broker: alpaca});
  const server = createAppServer({
    storage, distDir, providerRoutes: require('../../proxy.conf.json'), routes: [brokerSync, broker, views, portfolio, buyPlan, buyMove, reader],
  });
  try {
    await putBackThenListen({storage, backupDir: BACKUP_DIR || undefined, server, port: Number(PORT), host: HOST, log: console.log});
  } catch (error) {
    console.error(error.message);                     // never answer on a store whose copy could not be put back
    await storage.close().catch(() => {});
    process.exit(1);
  }
  console.log(`Listening on ${HOST}:${PORT}`);
  // The day's record sees the practice account as Alpaca has it: copied first; a copy that fails does not stop the record.
  const daily = startDaily({
    storage, backupDir: BACKUP_DIR || undefined, log: console.log,
    record: args => syncBroker({storage, broker: alpaca}).catch(() => {}).then(() => recordDay(args)),
  });

  const stop = () => {
    daily.stop();
    server.close(() => storage.close().catch(() => {}).then(() => process.exit(0)));
    server.closeAllConnections();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
