// What the page and the scene's worker say to each other. Every time is a scene time in seconds (TEMPOS, in cena.js), and
// `zero` is the instant (epoch, ms) at which the scene's clock reads 0: picture and score are placed against the same zero.

/** Where the wall falls on the stage, in fractions of its width and height: the accent of the Á, and one unit of the wall */
export interface SceneView {
  ax: number;
  ay: number;
  ux: number;
  uy: number;
}

/** red x, red y, green x, green y, blue x, blue y: how far each light's copy of the name is from its place, in wall units */
export type Offsets = [number, number, number, number, number, number];

export type ToScene =
  /** `offsets`: the three lights start in the visitor's hands, there; null for the opening alone */
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; offsets: Offsets | null }
  | { type: 'size'; width: number; height: number }
  /** in view and in a visible tab: outside of that nothing is drawn */
  | { type: 'awake'; on: boolean }
  /** running since `zero`, or held at `t` */
  | { type: 'run'; zero: number }
  | { type: 'hold'; t: number }
  /** the lamp behind the name follows the pointer; −1 to 1 on both axes, 0 0 at rest */
  | { type: 'lamp'; x: number; y: number }
  /** the three lights apart, in the visitor's hands */
  | { type: 'guns'; offsets: Offsets }
  /** the three lights are one: from here the opening goes on by itself */
  | { type: 'joined'; zero: number };

export type FromScene =
  | { type: 'view'; view: SceneView }
  /** the first frame is on the canvas */
  | { type: 'ready'; view: SceneView; level: number; cost: number }
  | { type: 'failed'; reason: string };

/** The opening's own marks (TEMPOS in cena.js), checked against the scene when the worker starts */
export const MARKS = { on: 0.5, slips: 1.9, red: 2.2, green: 3.05, blue: 3.9, breath: 4.75, almost: 5.175, joined: 5.6, off: 6.025, beam: 6.875, lock: 7.3, rest: 8.15 } as const;
/** the scene settles here: everything has landed, and the opening is over for the controls */
export const OPENING_END = 8.6;
/** the scene stops by itself (SOSSEGA in cena.js): the last frame stays */
export const STILL_AT = MARKS.rest + 14;
