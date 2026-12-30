import {emptyPortfolio, parsePortfolio, Portfolio} from "./positions";

/**
 * The book: every portfolio you keep (one per account, say), each with a name, and which one is shown.
 * The book is what gets saved, to the database when the store is answering (on the development server the store
 * keeps nothing) and always to this browser as a fallback.
 */
export type NamedPortfolio = Portfolio & { id: string, name: string };

/** The id of the one portfolio a broker keeps: the owner's practice account at Alpaca. */
export const BROKER_ACCOUNT = 'alpaca-paper';
/** The settings of a portfolio that are the owner's to change, on the broker's portfolio too. */
const OWNERS = ['lossBudgetPercent', 'reservePercent', 'takeProfitPercent', 'planBudgetPercent'] as const;

/** Whether a broker keeps this portfolio's record: its cash and holdings are then read-only on the page. */
export function isKeptByBroker(portfolio: Portfolio | undefined): boolean {
  return !!portfolio?.broker;
}

/**
 * The book with the broker's copy of its portfolio in it, by the server's own rules (`guardBook` in
 * tools/broker/broker-portfolio.js): the copy replaces that portfolio, keeping the settings the owner made on it; it
 * is added at the end when the book lacks it; and no other portfolio counts it. The server already holds the result,
 * so the page does not save it there. The book given is not changed.
 */
export function withBrokerCopy(book: PortfolioBook, copy: NamedPortfolio): PortfolioBook {
  const kept = (sent: NamedPortfolio): NamedPortfolio => {
    const {countWith, ...guarded} = copy;
    const updated: NamedPortfolio = {...guarded};
    OWNERS.forEach(key => {
      if (sent[key] !== undefined) {
        updated[key] = sent[key];
      }
    });
    return updated;
  };
  const others = (it: NamedPortfolio): NamedPortfolio => {
    if (!it.countWith?.includes(copy.id)) {
      return it;
    }
    const {countWith, ...rest} = it;
    const still = countWith.filter(id => id !== copy.id);
    return still.length ? {...rest, countWith: still} : rest;
  };
  const has = book.portfolios.some(it => it.id === copy.id);
  const portfolios = book.portfolios.map(it => it.id === copy.id ? kept(it) : others(it));
  return {...book, portfolios: has ? portfolios : [...portfolios, kept(copy)]};
}

export type PortfolioBook = {
  v: 2
  /** When this copy was last saved (ISO time): decides between the browser copy and the one in the database. */
  savedAt?: string
  /**
   * The highest number a deleted portfolio's id had ("p3": 3). The daily worth is kept by id, so a new portfolio never
   * gets a deleted one's: it would go on with that one's history. None until a portfolio is deleted.
   */
  lastId?: number
  /** Id of the portfolio being shown. */
  active: string
  portfolios: NamedPortfolio[]
};

export type BookStorage = { getItem(key: string): string | null, setItem(key: string, value: string): void };

const STORAGE_KEY = 'watchlist.portfolios.v2';
/** Where the single, unnamed portfolio of the first version was kept. */
const OLD_STORAGE_KEY = 'watchlist.portfolio.v1';
const DEFAULT_NAME = 'Portfolio';

export function emptyBook(): PortfolioBook {
  return {v: 2, active: 'p1', portfolios: [{...emptyPortfolio(), id: 'p1', name: DEFAULT_NAME}]};
}

/** The portfolio being shown (the first one if the saved choice no longer exists). */
export function activeOf(book: PortfolioBook): NamedPortfolio {
  return book.portfolios.find(it => it.id === book.active) ?? book.portfolios[0];
}

/** Replaces the content of the shown portfolio (positions and settings), keeping its name and id. */
export function withActive(book: PortfolioBook, portfolio: Portfolio): PortfolioBook {
  const current = activeOf(book);
  const updated: NamedPortfolio = {v: 1, id: current.id, name: current.name, positions: portfolio.positions};
  // A portfolio the broker keeps stays one: the field is the server's, not something a change of the page takes away.
  const broker = portfolio.broker ?? current.broker;
  if (broker) {
    updated.broker = broker;
  }
  if (portfolio.cash !== undefined) {
    updated.cash = portfolio.cash;
  }
  if (portfolio.lossBudgetPercent !== undefined) {
    updated.lossBudgetPercent = portfolio.lossBudgetPercent;
  }
  if (portfolio.takeProfitPercent !== undefined) {
    updated.takeProfitPercent = portfolio.takeProfitPercent;
  }
  if (portfolio.reservePercent !== undefined) {
    updated.reservePercent = portfolio.reservePercent;
  }
  if (portfolio.planBudgetPercent !== undefined) {
    updated.planBudgetPercent = portfolio.planBudgetPercent;
  }
  if (portfolio.countWith?.length) {
    updated.countWith = portfolio.countWith;
  }
  if (portfolio.weekBuys?.length) {
    updated.weekBuys = portfolio.weekBuys;
  }
  if (portfolio.putIn) {
    updated.putIn = portfolio.putIn;
  }
  if (portfolio.toPrice) {
    updated.toPrice = portfolio.toPrice;
  }
  if (portfolio.sales?.length) {
    updated.sales = portfolio.sales;
  }
  return {...book, portfolios: book.portfolios.map(it => it.id === current.id ? updated : it)};
}

/**
 * The buy move's setting of one portfolio, shown or not: the loss budget for this purchase. A portfolio the book does not
 * have changes nothing.
 */
export function withSettings(book: PortfolioBook, id: string, settings: { planBudgetPercent?: number }): PortfolioBook {
  if (!book.portfolios.some(it => it.id === id)) {
    return book;
  }
  return {
    ...book,
    portfolios: book.portfolios.map(it => {
      if (it.id !== id) {
        return it;
      }
      const updated: NamedPortfolio = {...it};
      if (settings.planBudgetPercent !== undefined) {
        updated.planBudgetPercent = settings.planBudgetPercent;
      }
      return updated;
    }),
  };
}

export function selectPortfolio(book: PortfolioBook, id: string): PortfolioBook {
  return book.portfolios.some(it => it.id === id) ? {...book, active: id} : book;
}

/** Adds an empty portfolio under that name and shows it. A blank name adds nothing. */
export function addPortfolio(book: PortfolioBook, name: string): PortfolioBook {
  const trimmed = name.trim();
  if (!trimmed) {
    return book;
  }
  const id = `p${highestId(book) + 1}`;
  return {...book, active: id, portfolios: [...book.portfolios, {...emptyPortfolio(), id, name: trimmed}]};
}

/** The highest number of an id in use or used by a portfolio deleted since. */
function highestId(book: PortfolioBook): number {
  return Math.max(book.lastId ?? 0, ...book.portfolios.map(it => Number(/^p(\d+)$/.exec(it.id)?.[1] ?? 0)));
}

/** `book` in place of `replaced` (an import, an Undo): the ids of the portfolios it takes away stay used. */
export function keepingIds(book: PortfolioBook, replaced: PortfolioBook): PortfolioBook {
  const used = highestId(replaced);
  return highestId(book) >= used ? book : {...book, lastId: used};
}

export function renamePortfolio(book: PortfolioBook, id: string, name: string): PortfolioBook {
  const trimmed = name.trim();
  if (!trimmed) {
    return book;
  }
  return {...book, portfolios: book.portfolios.map(it => it.id === id ? {...it, name: trimmed} : it)};
}

/** Removes a portfolio. The book never ends up without one: removing the last leaves a fresh empty portfolio. */
export function removePortfolio(book: PortfolioBook, id: string): PortfolioBook {
  const portfolios = book.portfolios.filter(it => it.id !== id);
  if (portfolios.length === book.portfolios.length) {
    return book;
  }
  const lastId = highestId(book);
  if (portfolios.length === 0) {
    const [fresh] = emptyBook().portfolios, next = `p${lastId + 1}`;
    return {v: 2, savedAt: book.savedAt, lastId, active: next, portfolios: [{...fresh, id: next}]};
  }
  return {...book, lastId, portfolios, active: portfolios.some(it => it.id === book.active) ? book.active : portfolios[0].id};
}

/** Every symbol held in any portfolio, once, A to Z. */
export function symbolsHeld(book: PortfolioBook): string[] {
  return [...new Set(book.portfolios.flatMap(it => Object.keys(it.positions)))].sort();
}

/** The book marked with the moment it is saved. */
export function stamped(book: PortfolioBook, now: Date): PortfolioBook {
  return {...book, savedAt: now.toISOString()};
}

/**
 * Reads a book from text: the stored file, or one being imported. Also accepts the single portfolio written
 * before portfolios had names. Returns undefined unless every part is sound, because a half-read book would
 * silently lose positions.
 */
export function parseBook(text: string): PortfolioBook | undefined {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  if (raw.v === 1) {
    const single = parsePortfolio(text);
    if (!single) {
      return undefined;
    }
    const {savedAt, ...content} = single;
    const book = withActive(emptyBook(), content);
    return savedAt ? {...book, savedAt} : book;
  }
  if (raw.v !== 2 || !Array.isArray(raw.portfolios) || raw.portfolios.length === 0) {
    return undefined;
  }
  const portfolios: NamedPortfolio[] = [];
  for (const entry of raw.portfolios) {
    const content = entry && typeof entry === 'object' ? parsePortfolio(JSON.stringify({...entry, v: 1})) : undefined;
    const idTaken = portfolios.some(it => it.id === entry?.id);
    if (!content || typeof entry.id !== 'string' || !entry.id.trim() || idTaken || typeof entry.name !== 'string' || !entry.name.trim()) {
      return undefined;
    }
    // Only the portfolio with the broker's own id can be the broker's: a file cannot make another one read-only.
    const {savedAt, broker, ...rest} = content;
    portfolios.push({...rest, ...(broker && entry.id === BROKER_ACCOUNT ? {broker} : {}), id: entry.id, name: entry.name.trim()});
  }
  const book: PortfolioBook = {
    v: 2,
    active: portfolios.some(it => it.id === raw.active) ? raw.active : portfolios[0].id,
    portfolios,
  };
  if (Number.isSafeInteger(raw.lastId) && raw.lastId > 0) {
    book.lastId = raw.lastId;
  }
  if (typeof raw.savedAt === 'string' && !isNaN(Date.parse(raw.savedAt))) {
    book.savedAt = raw.savedAt;
  }
  return book;
}

/**
 * Decides which copy to use when the page starts: the one in this browser or the one in the database.
 * The later save wins, except that an empty copy never replaces one with content, so clearing the browser or
 * starting with a new database cannot wipe recorded positions.
 *
 * @param damaged a file is there but could not be read as a book. It is left alone: it may have been written by
 *                a newer version of this page, and only a change the user makes should replace it.
 */
export function reconcile(local: PortfolioBook, file: PortfolioBook | undefined, damaged = false): { book: PortfolioBook, writeFile: boolean, writeBrowser: boolean } {
  const keepLocal = (writeFile: boolean) => ({book: local, writeFile, writeBrowser: false});
  if (damaged) {
    return keepLocal(false);
  }
  const localTime = savedTime(local), fileTime = file ? savedTime(file) : 0;
  if (!file || isEmpty(file)) {
    if (!isEmpty(local)) {
      return keepLocal(true);
    }
    // Neither holds anything: one that was used once still says what was put in and which ids are taken.
    if (file && wasUsed(file) && (!wasUsed(local) || fileTime > localTime)) {
      return {book: file, writeFile: false, writeBrowser: true};
    }
    return keepLocal(wasUsed(local) && (!file || !wasUsed(file) || localTime > fileTime));
  }
  if (isEmpty(local)) {
    return {book: keepingIds(file, local), writeFile: false, writeBrowser: true};
  }
  if (localTime === fileTime) {
    return keepLocal(false);
  }
  return localTime > fileTime ? keepLocal(true) : {book: file, writeFile: false, writeBrowser: true};
}

/** The copy kept in this browser; an empty book when there is none or it cannot be read. */
export function loadBook(storage: BookStorage = localStorage): PortfolioBook {
  try {
    return parseBook(storage.getItem(STORAGE_KEY) ?? '') ?? parseBook(storage.getItem(OLD_STORAGE_KEY) ?? '') ?? emptyBook();
  } catch {
    return emptyBook();   // storage unavailable (private mode): start empty rather than break the page
  }
}

export function saveBook(book: PortfolioBook, storage: BookStorage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(book));
  } catch {
    // Storage full or unavailable: the page still works; the copy in the database, if the store answers, is the durable one.
  }
}

/** Nothing recorded in any portfolio: no positions, no sales and no settings. What it once held does not count here. */
function isEmpty(book: PortfolioBook): boolean {
  return book.portfolios.every(it =>
    Object.keys(it.positions).length === 0 && it.cash === undefined && it.lossBudgetPercent === undefined
    && it.reservePercent === undefined && it.takeProfitPercent === undefined
    && it.planBudgetPercent === undefined && !it.countWith?.length && !it.sales?.length);
}

/** Something was recorded once: money counted, or a portfolio deleted. */
function wasUsed(book: PortfolioBook): boolean {
  return !!book.lastId || book.portfolios.some(it => it.putIn !== undefined || it.toPrice !== undefined);
}

/** When the copy was saved, as a number; 0 for a copy without a save time. */
function savedTime(book: PortfolioBook): number {
  const time = book.savedAt ? Date.parse(book.savedAt) : NaN;
  return isNaN(time) ? 0 : time;
}
