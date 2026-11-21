'use client';
// The Novidades reveals.
// - RevealRoot: the opening of a page (the nameplate letters, its rule, the first blocks), by CSS on [data-reveal].
//   A hard load renders "load": the CSS animation runs from the first paint, no script needed. A page arriving by a
//   client navigation is set to "pending" before its first paint (hidden under the transition cover) and to "on" once
//   the transition is over, so the opening is seen instead of playing under the cover.
// - RevealOnView: an image uncovered once when it enters the screen. The observed box is never clipped: Chrome's
//   IntersectionObserver counts a target's own clip-path, so a fully clipped target never "enters"; the clip is on the
//   inner box.
// prefers-reduced-motion: news.module.css shows everything at once, without movement.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { appStore } from '@/lib/store';
import { cx } from '@/lib/cx';
import s from './news.module.css';

export function RevealRoot({ children, className, as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'article' }) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !appStore.get().transition) return; // a hard load: the CSS opening already runs
    el.dataset.reveal = 'pending';
    let timer = 0;
    const go = () => {
      // the cover fades out 0.5–1 s after the commit (TransitionLayer): start as it begins to clear
      timer = window.setTimeout(() => {
        el.dataset.reveal = 'on';
      }, 350);
    };
    if (!appStore.get().transition) {
      go();
      return () => window.clearTimeout(timer);
    }
    const unsub = appStore.subscribe(() => {
      if (!appStore.get().transition) {
        unsub();
        go();
      }
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <Tag ref={ref as never} className={cx(s.RevealRoot, className)} data-reveal="load">
      {children}
    </Tag>
  );
}

export function RevealOnView({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // already on screen when the page appears: shown as it is (hiding it now would flash it off for a frame)
    if (el.getBoundingClientRect().top < window.innerHeight * 0.88) return;
    el.dataset.view = 'out';
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            el.dataset.view = 'in';
            io.disconnect();
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={cx(s.RevealOnView, className)}>
      <div className={s.RevealInner}>{children}</div>
    </div>
  );
}
