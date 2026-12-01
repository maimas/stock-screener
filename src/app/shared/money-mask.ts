import {Injectable, NgZone, OnDestroy} from '@angular/core';

/**
 * "Hide amounts", for sharing the screen with someone (the owner, 2026-11-30: "percentage is what can be shown, dollar
 * amounts is what we hide with *** stars"). Every dollar amount on the page reads "$***" and every count of shares
 * "*** shares" (the count and today's price would give the amount); percentages, marks and prices a share stay.
 *
 * It works on what the page shows, not on how each figure is made: the page has hundreds of amounts, in cells, in
 * sentences, in what the AI writes and at the pointer, and a figure added later would otherwise show by mistake. So
 * the text on the page is changed while the switch is on, and whatever the page writes meanwhile is changed as it
 * comes; the fields that hold an amount are covered by the stylesheet (`input[data-money]`).
 */
export const MASK = '***';

const DOLLARS = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKMBT]\b)?/g;
const SHARES = /\d[\d,]*(?:\.\d+)?(?=\s+shares?\b)/g;
const KEY = 'privacy.hide-amounts';

/** The text with its dollar amounts and share counts hidden. */
export function maskText(text: string): string {
  return text.replace(DOLLARS, () => `$${MASK}`).replace(SHARES, () => MASK);
}

type Swap = { before: string, after: string };

@Injectable({providedIn: 'root'})
export class MoneyMaskService implements OnDestroy {
  hidden = false;
  /** What each changed text and title said before, and what it was changed to: put back only while it still says that. */
  private readonly texts = new Map<Text, Swap>();
  private readonly titles = new Map<Element, Swap>();
  private observer?: MutationObserver;

  constructor(private zone: NgZone) {
    this.set(read() === '1');
  }

  toggle(): void {
    this.set(!this.hidden);
    write(this.hidden ? '1' : '0');
  }

  set(hide: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    this.hidden = hide;
    document.documentElement.classList.toggle('mask-money', hide);
    if (hide) {
      this.hideIn(document.body);
      // Outside Angular: a change made here must not set off a check of the whole page, which writes its figures
      // again and so calls this anew (the page froze in a loop like that when the switch was first tried).
      this.zone.runOutsideAngular(() => {
        if (!this.observer) {
          this.observer = new MutationObserver(changes => this.changed(changes));
          this.observer.observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title']});
        }
      });
    } else {
      this.observer?.disconnect();
      this.observer = undefined;
      this.texts.forEach((swap, node) => {
        if (node.nodeValue === swap.after) {
          node.nodeValue = swap.before;
        }
      });
      this.titles.forEach((swap, element) => {
        if (element.getAttribute('title') === swap.after) {
          element.setAttribute('title', swap.before);
        }
      });
      this.texts.clear();
      this.titles.clear();
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private changed(changes: MutationRecord[]): void {
    for (const change of changes) {
      if (change.type === 'characterData') {
        this.hideText(change.target as Text);
      } else if (change.type === 'attributes') {
        this.hideTitle(change.target as Element);
      } else {
        change.addedNodes.forEach(node => this.hideIn(node));
      }
    }
    // Rows come and go with every reload of the prices: forget the texts that left the page.
    if (this.texts.size > 5000) {
      this.texts.forEach((_, node) => node.isConnected || this.texts.delete(node));
    }
  }

  private hideIn(root: Node): void {
    if (root.nodeType === Node.TEXT_NODE) {
      this.hideText(root as Text);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    this.hideTitle(root as Element);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        this.hideText(node as Text);
      } else {
        this.hideTitle(node as Element);
      }
    }
  }

  private hideText(node: Text): void {
    const now = node.nodeValue ?? '';
    if (this.texts.get(node)?.after === now) {
      return;
    }
    const after = maskText(now);
    if (after === now) {
      this.texts.delete(node);
      return;
    }
    this.texts.set(node, {before: now, after});
    node.nodeValue = after;
  }

  private hideTitle(element: Element): void {
    const now = element.getAttribute('title');
    if (!now || this.titles.get(element)?.after === now) {
      return;
    }
    const after = maskText(now);
    if (after !== now) {
      this.titles.set(element, {before: now, after});
      element.setAttribute('title', after);
    }
  }
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(value: string): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Without storage the switch still works; a reload shows the amounts again.
  }
}
