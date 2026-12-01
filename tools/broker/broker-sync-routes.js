'use strict';
/**
 * Keeps the owner's practice account at Alpaca among their saved portfolios, served by the store's own server.
 *
 *   POST /broker/sync        asks Alpaca for the account, its holdings and its orders, and writes them into the saved
 *                            portfolios as "Alpaca (practice)". The page asks when the Portfolio view opens and after
 *                            every order or cancel; the daily recording asks before it records.
 *   PUT  /store/portfolios   the page's save of the whole book. Before it is stored, Alpaca's portfolio in it is put
 *                            back from the last copy: the page saves on every click and keeps a copy in the browser,
 *                            and must not be able to overwrite what Alpaca says. Answered exactly as the store does.
 *
 * Every other request is left to the routes after this one: it must stand ahead of the broker's routes and the store.
 * Nothing here places an order.
 */
const {send, receive} = require('../store/store-server');
const {settingsFrom} = require('./rails');
const {ACCOUNT_ID, COPY_KEY, copyOf, waitingOf, guardBook} = require('./broker-portfolio');

const BOOK = 'portfolios';
const SETTINGS = 'broker-settings';
const isBook = value => !!value && typeof value === 'object' && value.v === 2 && Array.isArray(value.portfolios);

/**
 * Copies Alpaca's account into the store. Writes the copy under its own key, then into the saved book when there is
 * one (it never creates the owner's book). Without keys, or when Alpaca does not answer, it writes nothing and answers
 * with the last copy.
 * @returns {synced: true, portfolio, waiting, settings} or {synced: false, reason, portfolio?, waiting: [], settings}
 */
async function syncBroker({storage, broker, now = () => new Date()}) {
  const settings = settingsFrom((await storage.read(SETTINGS)).value);
  const without = async reason => {
    const portfolio = (await storage.read(COPY_KEY)).value;
    return {synced: false, reason, ...(portfolio ? {portfolio} : {}), waiting: [], settings};
  };
  if (!(await broker.available())) return without('not-configured');
  let account, positions, orders;
  try {
    [account, positions, orders] = await Promise.all([broker.account(), broker.positions(), broker.orders()]);
  } catch (error) {
    return without(error?.reason === 'not-configured' ? 'not-configured' : 'not-answering');
  }
  const copy = copyOf({account, positions, orders, now: now()});
  await storage.write(COPY_KEY, copy);
  const stored = (await storage.read(BOOK)).value;
  if (isBook(stored)) {
    // The book's own save time is left as it is: it says when the OWNER last changed something, and decides between
    // the stored book and a browser's copy. Stamped here, a copy from Alpaca would beat a change kept only in a browser.
    await storage.write(BOOK, guardBook(stored, copy));
  }
  return {synced: true, portfolio: copy, waiting: waitingOf(orders), settings};
}

function brokerSyncRoutes({storage, broker, now = () => new Date(), log = console}) {
  const extra = storage.kind === 'memory' ? {lasting: false} : {};

  return (req, res) => {
    const route = String(req.url).split('?')[0];
    if (route === '/broker/sync' && req.method === 'POST') {
      syncBroker({storage, broker, now}).then(answer => send(res, 200, answer), error => {
        log.error('[broker] the account could not be copied', error?.message);
        send(res, 503, {error: 'The database is not answering.'});
      });
      return true;
    }
    if (route === `/store/${BOOK}` && req.method === 'PUT') {
      receive(req, res, async value => {
        try {
          const copy = (await storage.read(COPY_KEY)).value;
          const lacksIt = !!copy && isBook(value) && !value.portfolios.some(p => p?.id === ACCOUNT_ID);
          if (lacksIt && !(await broker.available())) {
            // Without keys the portfolio can be let go: the book is stored as sent, and the copy is forgotten.
            await storage.write(COPY_KEY, null);
            await storage.write(BOOK, value);
            return [200, {saved: true}];
          }
          const stored = lacksIt ? (await storage.read(BOOK)).value : undefined;
          const before = isBook(stored) ? stored.portfolios.find(p => p?.id === ACCOUNT_ID) : undefined;
          await storage.write(BOOK, guardBook(value, copy, before));
          return [200, {saved: true}];
        } catch (error) {
          log.error('[store] the database did not answer (write)', error?.message);
          return [503, {error: 'The database is not answering.'}];
        }
      }, extra);
      return true;
    }
    return false;
  };
}

module.exports = {brokerSyncRoutes, syncBroker};
