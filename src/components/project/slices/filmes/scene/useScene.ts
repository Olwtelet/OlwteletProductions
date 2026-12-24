'use client';
// A stage for the opening's scene: makes the canvas, starts the worker when the stage gets close to the screen, tells it when
// it is in view, and follows the stage's size. One worker per stage; it ends with the page.
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ROUTES } from '@/lib/theme';
import type { FromScene, Offsets, SceneView, ToScene } from './protocol';

export type SceneStatus = 'waiting' | 'ready' | 'failed';
const MAX_DPR = 2;

/** `lights`: where the three lights are when the scene starts (the game); without it the stage runs the opening */
export function useScene({ lights, early }: { lights?: () => Offsets; early: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const [status, setStatus] = useState<SceneStatus>('waiting');
  const [view, setView] = useState<SceneView | null>(null);
  const [seen, setSeen] = useState(false);
  const pathname = usePathname();
  // under the contact modal the page is still there, but it is not what the visitor is looking at (or listening to)
  const awake = seen && pathname !== ROUTES.contact;

  const start = useRef(lights);

  const send = useCallback((m: ToScene) => worker.current?.postMessage(m), []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let canvas: HTMLCanvasElement | null = null;
    let inView = false;
    let timer = 0;
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      return { width: Math.max(1, Math.round(el.clientWidth * dpr)), height: Math.max(1, Math.round(el.clientHeight * dpr)) };
    };
    const tell = () => {
      const on = inView && document.visibilityState === 'visible';
      worker.current?.postMessage({ type: 'awake', on } satisfies ToScene);
      setSeen(on);
    };
    const drop = () => {
      worker.current?.terminate();
      worker.current = null;
      canvas?.remove();
      canvas = null;
    };
    const begin = () => {
      if (worker.current || canvas) return;
      canvas = document.createElement('canvas');
      if (!('OffscreenCanvas' in window) || !canvas.transferControlToOffscreen) return setStatus('failed');
      let off: OffscreenCanvas;
      try {
        worker.current = new Worker(new URL('./stage.worker.ts', import.meta.url), { type: 'module', name: start.current ? 'filmes-luzes' : 'filmes-abertura' });
        off = canvas.transferControlToOffscreen();
      } catch {
        drop();
        return setStatus('failed');
      }
      canvas.setAttribute('aria-hidden', 'true');
      el.prepend(canvas);
      worker.current.onmessage = ({ data }: MessageEvent<FromScene>) => {
        if (data.type === 'failed') {
          drop();
          setStatus('failed');
          return;
        }
        setView(data.view);
        if (data.type === 'ready') {
          el.dataset.scene = `${data.level}/${data.cost}`;
          setStatus('ready');
        }
      };
      worker.current.onerror = (e) => {
        e.preventDefault();
        drop();
        setStatus('failed');
      };
      worker.current.postMessage({ type: 'init', canvas: off, offsets: start.current?.() ?? null, ...size() } satisfies ToScene, [off]);
      tell();
    };

    const near = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        near.disconnect();
        begin();
      },
      { rootMargin: early },
    );
    const seen = new IntersectionObserver(
      ([e]) => {
        inView = e.isIntersecting;
        tell();
      },
      { threshold: 0.12 },
    );
    const resized = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => worker.current?.postMessage({ type: 'size', ...size() } satisfies ToScene), 120);
    });
    near.observe(el);
    seen.observe(el);
    resized.observe(el);
    document.addEventListener('visibilitychange', tell);
    return () => {
      near.disconnect();
      seen.disconnect();
      resized.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tell);
      drop();
    };
  }, [early]);

  return { stage, status, view, awake, send };
}
