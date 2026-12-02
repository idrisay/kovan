/**
 * Where you had scrolled to (item 187): the list in each view and the detail
 * pane of each pull request, ticket or Sentry issue, so reopening Kovan, or
 * coming back to something, lands on the line you were reading.
 *
 * Kept by selector rather than by ref, because the panes that scroll are
 * rendered by several components (three detail panes, four lists) and a
 * capture listener on the document sees all of them. Per window, so
 * localStorage, like every other view preference; only the most recent
 * entries are kept.
 */

import { useEffect, useRef } from 'react';

const KEY = 'kovan.scroll';
const KEEP = 80;
/** How long a restore waits for the pane to appear at all (the first poll). */
const WAIT_MS = 20_000;
/** How long, once the pane is tall enough, the restore holds the position
 *  while the rest of the detail renders. */
const HOLD_MS = 2_000;

type Store = Record<string, number>;

function read(): Store {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

/** The stored map with `key` moved to the end, oldest dropped past KEEP. */
export function remember(store: Store, key: string, top: number): Store {
  const next: Store = {};
  for (const [k, v] of Object.entries(store)) if (k !== key) next[k] = v;
  if (top > 0) next[key] = Math.round(top);
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) delete next[k];
  return next;
}

function write(key: string, top: number): void {
  try { localStorage.setItem(KEY, JSON.stringify(remember(read(), key, top))); } catch { /* this launch only */ }
}

/**
 * Remembers and restores the scroll position of the element matching
 * `selector`, under `key` (undefined: nothing to remember, e.g. no subject).
 */
export function useScrollMemory(selector: string, key: string | undefined): void {
  const current = useRef<{ key?: string; quietUntil: number }>({ quietUntil: 0 });

  useEffect(() => {
    const saved = key ? read()[key] ?? 0 : 0;
    // While a restore is under way, the pane's own jumps (a re-render putting
    // it back at the top) aren't saved; only a person's scrolling is.
    current.current = { ...(key ? { key } : {}), quietUntil: Date.now() + (saved > 0 ? WAIT_MS + HOLD_MS : 400) };
    if (!key) return undefined;
    let cancelled = false;
    const started = Date.now();
    // Someone scrolling, clicking or typing wins over a restore still waiting.
    const stop = () => { cancelled = true; current.current.quietUntil = 0; };
    window.addEventListener('wheel', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true });
    window.addEventListener('mousedown', stop, { once: true });
    // A detail renders twice or three times while it loads (placeholder,
    // summary, then the full ticket), and each can put the pane back at the
    // top; so the restore keeps the position until the wait is over.
    let reached: number | undefined;
    const tick = () => {
      if (cancelled || saved === 0) return;
      const el = document.querySelector<HTMLElement>(selector);
      if (el && el.scrollHeight - el.clientHeight >= saved - 1) {
        reached ??= Date.now();
        if (Math.abs(el.scrollTop - saved) > 1) el.scrollTop = saved;
      }
      const done = reached !== undefined ? Date.now() - reached > HOLD_MS : Date.now() - started > WAIT_MS;
      if (!done) { setTimeout(tick, 80); return; }
      current.current.quietUntil = Date.now() + 150;
    };
    tick();
    return () => {
      cancelled = true;
      window.removeEventListener('wheel', stop);
      window.removeEventListener('keydown', stop);
      window.removeEventListener('mousedown', stop);
    };
  }, [selector, key]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: { key: string; top: number } | undefined;
    const flush = () => {
      clearTimeout(timer);
      if (pending) write(pending.key, pending.top);
      pending = undefined;
    };
    const onScroll = (event: Event) => {
      const el = event.target;
      if (!(el instanceof HTMLElement) || !el.matches(selector)) return;
      const { key: at, quietUntil } = current.current;
      // A pane swapping its content clamps scrollTop: that isn't a scroll.
      if (!at || Date.now() < quietUntil) return;
      clearTimeout(timer);
      pending = { key: at, top: el.scrollTop };
      timer = setTimeout(flush, 200);
    };
    document.addEventListener('scroll', onScroll, true);
    // Quitting (or a background window, whose timers are throttled) right
    // after a scroll still keeps it.
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      flush();
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [selector]);
}
