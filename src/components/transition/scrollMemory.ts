// Where each page of the visit was left, so Back and Forward return to that place. The browser restores positions too, but
// here its restoration is smooth and SplitType cancels it (src/app/layout.tsx), so it could land anywhere.
// Each history entry gets an id in its own state (the router keeps an entry's custom keys, as contact/underContact.ts
// relies on), and a passive listener keeps the last scroll position of the entry on screen. Positions live as long as
// the document: after a reload the browser places the page.
const ENTRY = 'olwEntry';
const places = new Map<string, number>();
/** the entry on screen; none between a traversal and the commit of its page, when the browser itself moves the scroll */
let entry: string | null = null;
let count = 0;
let thaw = 0;

function adopt(): string | null {
  const state = window.history.state as Record<string, unknown> | null;
  if (!state) return null;
  let id = state[ENTRY];
  if (typeof id !== 'string') {
    id = `${Math.round(performance.timeOrigin)}-${++count}`;
    window.history.replaceState({ ...state, [ENTRY]: id }, '');
  }
  return (entry = id as string);
}

/** A page was committed: from here on its scroll is remembered. Returns where this entry was left, if it was seen before. */
export function enterPage(): number | undefined {
  window.clearTimeout(thaw);
  const id = adopt();
  return id === null ? undefined : places.get(id);
}

/** Starts following the scroll; returns the function that stops it. */
export function followScroll(): () => void {
  const onScroll = () => {
    if (entry) places.set(entry, Math.round(window.scrollY));
  };
  const onTraverse = () => {
    entry = null;
    // a traversal within the same page (a filter in the URL) commits no new page
    window.clearTimeout(thaw);
    thaw = window.setTimeout(() => entry ?? adopt(), 1500);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('popstate', onTraverse, true);
  return () => {
    window.clearTimeout(thaw);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('popstate', onTraverse, true);
  };
}
