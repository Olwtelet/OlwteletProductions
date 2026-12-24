// The opening of Filmes HD Online Grátis, on this page. The scene is the site's own file (cena.js, copied byte for byte by
// scripts/brand/sync-filmes.mjs): shaders, script and shapes. This worker only decides what the scene is asked to draw:
//   - the opening at a given time, running or held by the visitor;
//   - at rest, the lamp behind the name follows the pointer;
//   - in "Junte as três luzes", the three lamps where the visitor's hands put them, and then the opening from the instant
//     they meet.
// Its quality levels are the site's: a heavy frame is timed before anything shows, and the level goes down until it fits.
import './cena.js';
import { MARKS, STILL_AT, type FromScene, type Offsets, type SceneView, type ToScene } from './protocol';

type Vec = number[];
/** the state cena.js draws; only the fields touched here are named */
interface State extends Record<string, unknown> {
  t: number;
  cam: Vec;
  frente: Vec;
  direita: Vec;
  cima: Vec;
  fov: number;
  prisma: Vec;
  vidro: Vec;
  lamp: Vec;
  juntas: boolean;
  obt: Vec;
  pot: Vec;
  pleno: Vec;
  franja: Vec;
}
interface Format extends Record<string, unknown> {
  meiaLargura: number;
  fracL: number;
  fracA: number;
  potencia: number;
  lampada: Vec;
  livre?: number;
}
interface Scene {
  nome: unknown;
  trocar(mask: ImageBitmap, half: number): void;
  tamanho(w: number, h: number, vw: number, vh: number): void;
  desenhar(state: State, steps: number, grains: number): void;
  corte(): void;
}
interface Opening {
  criarCena(gl: WebGL2RenderingContext, mask: ImageBitmap, half: number): Scene;
  roteiro(t: number, s: number, fade: number, format: Format, name: unknown, aspect: number): State;
  TEMPOS: Record<string, number>;
  FORMATOS: Record<'larga' | 'alta', Format>;
}
interface WorkerScope {
  Abertura: Opening;
  onmessage: ((e: MessageEvent<ToScene>) => void) | null;
  postMessage(m: FromScene): void;
  requestAnimationFrame(cb: (now: number) => void): number;
}
const scope = globalThis as unknown as WorkerScope;
const { criarCena, roteiro, TEMPOS, FORMATOS } = scope.Abertura;

/** the site's levels (NIVEIS in cena.js): pixels of the frame, pixels of the fog, steps through it, grains of dust */
const LEVELS = [
  { frame: 3.0e6, fog: 3.6e5, steps: 44, grains: 1500 },
  { frame: 2.1e6, fog: 2.4e5, steps: 36, grains: 1100 },
  { frame: 1.3e6, fog: 1.6e5, steps: 30, grains: 800 },
  { frame: 8e5, fog: 1e5, steps: 24, grains: 500 },
  { frame: 4.5e5, fog: 6e4, steps: 18, grains: 300 },
];
/** ms a frame may take, and the most the last level may take before the page keeps its still picture */
const BUDGET = 11;
const CEILING = 40;

/** seconds without a hand on it before the game's picture stops moving */
const GAME_IDLE = 20;
/** wall units of the copies to wall units of the lamps: the letters on the floor run further than the ones on the wall */
const LAMP_REACH = 2.2;
/** the lowest a lamp goes: below it the beam fills the camera's own view, a flat glare with a hard edge */
const LAMP_FLOOR = { larga: 6.1, alta: 7.8 };
/** seconds from the game's light to the opening's */
const HANDOVER = 0.3;

let canvas: OffscreenCanvas;
let gl: WebGL2RenderingContext;
let scene: Scene | null = null;
let format: Format;
let formatName: 'larga' | 'alta' | null = null;
let width = 1;
let height = 1;
let level = 0;
let cost = 0;
let probed = 0;

let awake = false;
let looping = false;
let shown = false;
let last = 0;
let zero: number | null = null;
let held = 0;
let game = false;
let guns: Offsets | null = null;
let idle = 0;
let drift = 0;
const lamp = { x: 0, y: 0, tx: 0, ty: 0 };

const now = () => performance.timeOrigin + performance.now();
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (x: number) => x * x * (3 - 2 * x);

const wanted = () => (width / height < 0.9 ? 'alta' : 'larga');
/** the game needs room around the name for the copies that are out of place; `livre` is where a tall stage ends its chart */
function formatOf(name: 'larga' | 'alta'): Format {
  const f = { ...FORMATOS[name] };
  if (name === 'alta') f.livre = 0.955;
  if (game) f.fracL *= name === 'alta' ? 0.84 : 0.9;
  return f;
}
async function maskOf(name: string): Promise<ImageBitmap> {
  const r = await fetch(`/assets/filmes/abertura-${name}.webp`);
  if (!r.ok) throw new Error(`mask ${r.status}`);
  return createImageBitmap(await r.blob());
}

/* ---------------------------------------------------------------- what is drawn */
const script = (t: number) => roteiro(t, -1, 0, format, scene!.nome, width / height);

/** the opening at time t, with the lamp where the pointer is once the name is lit */
function opening(t: number): State {
  const e = script(t);
  const k = smooth(clamp((t - MARKS.lock - 0.4) / 1.2));
  if (k > 0) {
    // the clock of the fog and the dust may have stopped (the scene settles); a moving lamp still sweeps them
    const [dx, dy] = [lamp.x * 3.4 * k, lamp.y * 1.5 * k];
    if (dx || dy) {
      e.lamp = e.lamp.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v));
      e.juntas = false;
    }
  }
  return e;
}

/** the three lights apart: red, green and blue copies of the name on the wall, and their light on the floor */
function apart(o: Offsets): State {
  const e = script(MARKS.joined - 0.05);
  const L = format.lampada;
  const breathe = (i: number, j: number) => 0.03 * Math.sin(drift * 0.7 + i * 2 + j);
  // blue weighs little in the eye and green a lot: apart they are levelled, together they are a neutral white
  const spread = Math.max(Math.hypot(o[0] - o[2], o[1] - o[3]), Math.hypot(o[2] - o[4], o[3] - o[5]), Math.hypot(o[0] - o[4], o[1] - o[5]));
  const level3 = [1, 0.85, 1.9].map((w) => mix(1, w, smooth(clamp(spread / 0.9))));
  e.lamp = [0, 1, 2].flatMap((i) => [L[0] + o[i * 2] * LAMP_REACH + breathe(i, 0), Math.max(LAMP_FLOOR[formatName!], L[1] + o[i * 2 + 1] * LAMP_REACH) + breathe(i, 1), L[2]]);
  e.juntas = false;
  e.obt = [1, 1, 1];
  e.pot = level3.map((w) => format.potencia * 1.1 * w);
  e.franja = o.map((v) => -v);
  e.pleno = [0.92, 0, 0, 0];
  e.alcance = 1e3;
  e.barras = 0;
  e.canhao = [0, 0, 0];
  e.t = drift;
  return e;
}

function blend(a: State, b: State, k: number): State {
  if (k >= 1) return b;
  const out: Record<string, unknown> = { ...b };
  for (const key of Object.keys(b)) {
    const x = a[key];
    const y = b[key];
    if (typeof x === 'number' && typeof y === 'number') out[key] = mix(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y)) out[key] = y.map((v: number, i) => mix(x[i] as number, v, k));
  }
  out.juntas = false;
  return out as State;
}

const clock = () => (zero === null ? held : (now() - zero) / 1000);
function state(): State {
  const t = clamp(clock(), 0, STILL_AT + 1);
  if (!guns) return opening(t);
  if (zero === null) return apart(guns);
  return blend(apart(guns), opening(t), smooth(clamp((t - MARKS.joined) / HANDOVER)));
}
const paint = (e: State) => scene!.desenhar(e, LEVELS[level].steps, LEVELS[level].grains);

/* ---------------------------------------------------------------- size and quality */
function fit() {
  const n = LEVELS[level];
  const px = width * height;
  // always 4/n of the stage: the period of the scan lines (4, 6 or 8 canvas pixels) then falls on whole screen pixels
  const k = 4 / Math.ceil(4 * Math.max(1, Math.sqrt(px / n.frame)) - 0.01);
  const v = Math.min(0.5, Math.sqrt(n.fog / px));
  canvas.width = Math.max(1, Math.round(width * k));
  canvas.height = Math.max(1, Math.round(height * k));
  scene!.tamanho(canvas.width, canvas.height, Math.max(1, Math.ceil(width * v)), Math.max(1, Math.ceil(height * v)));
}
/** reading a pixel makes the GPU finish the frame */
function timed(draw: () => void): number {
  const px = new Uint8Array(4);
  const t0 = performance.now();
  draw();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return performance.now() - t0;
}
const heavy = () => paint(game ? apart([-1.2, 0.4, 1.1, -0.3, 0.2, 0.8]) : script(4.25));
function settle() {
  for (;;) {
    fit();
    timed(heavy); // the first one only wakes the GPU up
    cost = Math.min(timed(heavy), timed(heavy), timed(heavy));
    if (cost <= BUDGET || level === LEVELS.length - 1) break;
    level = Math.min(LEVELS.length - 1, level + (cost > BUDGET * 2.6 ? 2 : 1));
  }
  probed = width * height;
  scene!.corte();
  if (shown) return;
  // the timed frame is not a picture to show: black, in the same task
  paint(script(0));
  scene!.corte();
}

/** where the wall is on the stage: the scene's camera, and then the curved glass it is seen through */
function view(): SceneView {
  const e = game ? apart([0, 0, 0, 0, 0, 0]) : script(STILL_AT);
  const f = 1 / Math.tan((e.fov * Math.PI) / 360);
  const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [curve, frame] = e.vidro;
  const at = (x: number, y: number) => {
    const d = [x - e.cam[0], y - e.cam[1], -e.cam[2]];
    const z = dot(d, e.frente);
    const nx = (dot(d, e.direita) / z) * f * (height / width);
    const ny = (dot(d, e.cima) / z) * f;
    let px = nx;
    let py = ny;
    for (let i = 0; i < 4; i++) [px, py] = [nx / (1 + 0.02 * frame + curve * py * py), ny / (1 + 0.02 * frame + curve * px * px)];
    return [px * 0.5 + 0.5, 0.5 - py * 0.5];
  };
  const [x, y] = e.prisma;
  const a = at(x, y);
  return { ax: a[0], ay: a[1], ux: (at(x + 1, y)[0] - at(x - 1, y)[0]) / 2, uy: (at(x, y + 1)[1] - at(x, y - 1)[1]) / 2 };
}

/* ---------------------------------------------------------------- the loop */
function still(): boolean {
  if (Math.abs(lamp.tx - lamp.x) + Math.abs(lamp.ty - lamp.y) > 0.002) return false;
  if (guns && zero === null) return idle > GAME_IDLE;
  return zero === null || clock() >= STILL_AT;
}
function wake() {
  if (looping || !awake || !scene) return;
  looping = true;
  last = 0;
  scope.requestAnimationFrame(frame);
}
function frame(at: number) {
  if (!awake) {
    looping = false;
    return;
  }
  const ms = last ? at - last : 0;
  // at rest the light hardly changes: 30 frames a second are enough on any screen
  const calm = (guns && zero === null ? idle > 1.5 : clock() > MARKS.rest + 3) && lamp.tx === lamp.x;
  if (ms && calm && ms < 30) {
    scope.requestAnimationFrame(frame);
    return;
  }
  last = at;
  const dt = Math.min(0.1, ms / 1000);
  idle += dt;
  drift += dt;
  const k = 1 - Math.exp(-dt * 6);
  lamp.x += (lamp.tx - lamp.x) * k;
  lamp.y += (lamp.ty - lamp.y) * k;
  if (Math.abs(lamp.tx - lamp.x) + Math.abs(lamp.ty - lamp.y) < 0.002) [lamp.x, lamp.y] = [lamp.tx, lamp.ty];
  paint(state());
  if (!shown) {
    shown = true;
    scope.postMessage({ type: 'ready', view: view(), level, cost: Math.round(cost * 10) / 10 });
  }
  if (still()) looping = false;
  else scope.requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- orders */
async function dress() {
  const name = wanted();
  if (name !== formatName) {
    const mask = await maskOf(name);
    if (wanted() !== name) return dress();
    format = formatOf(name);
    formatName = name;
    if (scene) scene.trocar(mask, format.meiaLargura);
    else scene = criarCena(gl, mask, format.meiaLargura);
  }
}
const orders: { [K in ToScene['type']]: (m: Extract<ToScene, { type: K }>) => void | Promise<void> } = {
  async init(m) {
    ({ canvas, width, height, offsets: guns } = m);
    game = guns !== null;
    for (const [mark, name] of Object.entries({ on: 'liga', slips: 'solta', red: 'vermelha', green: 'verde', blue: 'azul', breath: 'folego', almost: 'quase', joined: 'fecha', off: 'desliga', beam: 'feixe', lock: 'trava', rest: 'enter' }))
      if (Math.abs(MARKS[mark as keyof typeof MARKS] - TEMPOS[name]) > 1e-6) throw new Error(`the opening changed: ${name} is ${TEMPOS[name]}`);
    const context = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!context) throw new Error('no WebGL2');
    gl = context;
    canvas.addEventListener('webglcontextlost', () => {
      awake = false;
      scope.postMessage({ type: 'failed', reason: 'context lost' });
    });
    await dress();
    settle();
    if (cost > CEILING) throw new Error(`slow: ${cost.toFixed(0)} ms a frame`);
    wake();
  },
  async size(m) {
    if (m.width === width && m.height === height) return;
    ({ width, height } = m);
    if (!scene) return;
    await dress();
    if (width * height > probed * 1.5) settle();
    else fit();
    if (shown) {
      scene.corte();
      paint(state());
      scope.postMessage({ type: 'view', view: view() });
    }
    wake();
  },
  awake(m) {
    awake = m.on;
    wake();
  },
  run(m) {
    zero = m.zero;
    scene?.corte();
    wake();
  },
  hold(m) {
    zero = null;
    held = m.t;
    wake();
  },
  lamp(m) {
    lamp.tx = m.x;
    lamp.ty = m.y;
    wake();
  },
  guns(m) {
    guns = m.offsets;
    zero = null;
    idle = 0;
    wake();
  },
  joined(m) {
    zero = m.zero;
    wake();
  },
};
scope.onmessage = (e) => {
  Promise.resolve()
    .then(() => (orders[e.data.type] as (m: ToScene) => void | Promise<void>)(e.data))
    .catch((error: unknown) => {
      awake = false;
      scope.postMessage({ type: 'failed', reason: String((error as Error)?.message ?? error).slice(0, 300) });
    });
};
