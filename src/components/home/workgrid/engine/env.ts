// Small runtime helpers shared by the grid engine (all FROM-CODE, module references in comments).
import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';

gsap.registerPlugin(CustomEase);

/**
 * Original `D.yn = CustomEase.create("custom", ".23,1,.32,1")` (module 29652). Registered under a private id so a
 * "custom" ease created by another area cannot collide with it (only the returned function is used, as the original).
 */
export const EASE_YN = CustomEase.create('grid-engine-yn', '.23,1,.32,1');

/** Original `E.Fr()` (module 66754): mobile user-agent test. */
export function isMobileUA(): boolean {
  if (typeof navigator === 'undefined' || !navigator.userAgent) return false;
  return /Mobi|Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

/** Original `U.qE` (module 7755): clamp. */
export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Camera rest distance (`V = 3.43`, module 55607). */
export const CAMERA_Z = 3.43;

/**
 * Olwtelet: grid offset at rest. The 11×11 spiral puts slot 0 (src/content/brand.ts) one half tile below-left of the
 * screen centre and slot 1 right above it. Resting at (+0.5, 0) centres that column with the line between the two
 * projects in the middle of the screen: both are whole at any width, phones included (one tile is about 265 px wide in
 * 390). Used for the initial view and for Carousel.center() (return to the home).
 */
export const HOME_FOCUS = { x: 0.5, y: 0 } as const;

/**
 * Olwtelet: how much denser than the canvas the scene target is (PostFX). The lens magnifies the scene (0.88 at the
 * centre), so at the canvas density the tiles were drawn with fewer pixels than they cover and the small label text came
 * out soft. On screens below 2× the scene is drawn up to 1.25× denser, which the lens then reads at about one texel per
 * pixel. Dense screens (2×) do not need it, and MAX_SCENE_PIXELS (just under a 4K screen, which is drawn at its own size)
 * keeps the ones above about 3440 × 1440 as they were.
 */
const SCENE_DENSITY = 1.25;
const MAX_SCENE_PIXELS = 8e6;
export function sceneDensity(width: number, height: number, dpr: number): number {
  const density = Math.max(1, Math.min(SCENE_DENSITY, 2 / dpr));
  return width * height * (dpr * density) ** 2 <= MAX_SCENE_PIXELS ? density : 1;
}

/** Test-only debug hook: set `window.__WG_DEBUG__ = true` (Playwright addInitScript) to expose engine internals. */
export function debugEnabled(): boolean {
  return typeof window !== 'undefined' && (window as unknown as { __WG_DEBUG__?: boolean }).__WG_DEBUG__ === true;
}
