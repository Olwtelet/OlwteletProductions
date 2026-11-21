// Trilhas de fundo originais das paginas de projeto da Olwtelet Productions, sintetizadas a partir deste codigo.
//
//   node scripts/audio/compose.mjs                 renderiza as duas pecas, grava os WAV em .cache/audio,
//                                                  codifica os MP3 em public/assets/sounds/projects e grava tracks.json
//   node scripts/audio/compose.mjs --no-encode     renderiza os WAV e grava tracks.json sem codificar
//   node scripts/audio/compose.mjs --dry           so renderiza os WAV (nao codifica, nao mexe em tracks.json)
//   node scripts/audio/compose.mjs veil            so uma peca (uid)
//   node scripts/audio/compose.mjs --diag          mostra tambem loudness por compasso, espectro em 1/3 de oitava,
//                                                  loudness pelos filtros do site e onde o limitador atua
//   node scripts/audio/compose.mjs --stems         grava cada instrumento (ja com o ganho do master) em .cache/audio/stems
//
// Nada e baixado nem amostrado: todo som nasce de osciladores, ruido de semente fixa e filtros escritos aqui.
// A musica esta escrita como dados (secoes, compassos, acordes com vozes explicitas, frases e celulas de motivo com
// suas transformacoes); a sintese e as medidas vem depois. Mesma entrada => WAV identico byte a byte.
//
// Loop sem costura: cada peca dura exatamente P segundos (numero inteiro de compassos). As notas sao somadas num
// buffer circular de P segundos (a cauda de uma nota que passa do fim continua no inicio, como renderizar 3 periodos
// e guardar o do meio), toda modulacao lenta tem periodo que divide P, o ruido e periodico, e cada efeito com estado
// (filtros, compressor, eco, reverb) roda sobre a entrada periodica: uma passada de aquecimento, a passada guardada
// e uma terceira que confere os primeiros 6 s (onde qualquer diferenca de estado inicial apareceria). O limitador e
// circular. O MP3 leva [ultimos M s] + [loop] + [primeiros M s], com M = 2 s; o site toca de loopStart = M a
// loopEnd = M + P.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  SR, ROOT, CACHE, loudness, samplePeakDb, quantize16, writePcm16, transcode,
  thirdOctave, shortTermPerBar, lrCorrelation, smallSpeakerLufs, webAudioLowpass,
} from './analyze.mjs';

const TAU = 2 * Math.PI;
const MARGIN = 2; // M, segundos
const KBPS = 128;
// project.mp3 decodificado no Chrome e tocado como o site toca (mono nos dois canais): -11,84 LUFS integrados.
const REFERENCE = { file: 'public/assets/sounds/project.mp3', lufs: -11.84 };
// ~0,7 LU abaixo da referencia: dentro de +-1 LU com folga para a variacao do codec (o MP3 decodificado mede
// ~0,07 LU abaixo do WAV), e um pouco mais baixo em alto-falantes pequenos, onde as pecas novas (mais medios)
// soam mais altas que a referencia (mais grave).
const TARGET_LUFS = -12.5;
const CEILING_DB = -1.8; // pico de amostra no WAV; o MP3 decodificado fica abaixo de -1 dBFS
const CEILING = Math.pow(10, CEILING_DB / 20);
const VERIFY_SECONDS = 6;
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'sounds', 'projects');
const MANIFEST = path.join(ROOT, 'scripts', 'audio', 'tracks.json');
const STEMS_DIR = path.join(CACHE, 'stems');

// ================================================================ utilitarios
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const mod = (a, n) => ((a % n) + n) % n;
const panGains = (p) => [Math.cos(((p + 1) * Math.PI) / 4), Math.sin(((p + 1) * Math.PI) / 4)];
const cosRamp = (n, len) => 0.5 - 0.5 * Math.cos((Math.PI * n) / len);

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeLoop({ bpm, beatsPerBar, bars }) {
  const spb = 60 / bpm, barSec = beatsPerBar * spb, P = bars * barSec, N = Math.round(P * SR);
  if (Math.abs(N - P * SR) > 1e-6) throw new Error('o periodo precisa ter um numero inteiro de amostras');
  return {
    bpm, beatsPerBar, bars, spb, barSec, P, N,
    sample: (bar, beat) => Math.round((bar * beatsPerBar + beat) * spb * SR),
    bus: () => ({ L: new Float64Array(N), R: new Float64Array(N) }),
  };
}

/** Soma um buffer mono num barramento circular (a cauda que passa de N continua no inicio). */
function addTo(bus, start, buf, gL, gR) {
  const N = bus.L.length;
  let j = mod(start, N);
  for (let n = 0; n < buf.length; n++) {
    bus.L[j] += buf[n] * gL; bus.R[j] += buf[n] * gR;
    if (++j === N) j = 0;
  }
}
function addStereoTo(bus, start, bL, bR, g) {
  const N = bus.L.length;
  let j = mod(start, N);
  for (let n = 0; n < bL.length; n++) {
    bus.L[j] += bL[n] * g; bus.R[j] += bR[n] * g;
    if (++j === N) j = 0;
  }
}

/** Curva periodica por pontos [x, y] (x em compassos), interpolacao cossenoidal, fecha em x = period. */
function curve(points, period) {
  return (x) => {
    x = mod(x, period);
    let k = points.length - 1;
    for (let i = 0; i < points.length; i++) if (points[i][0] <= x) k = i;
    const [x0, y0] = points[k];
    let [x1, y1] = points[(k + 1) % points.length];
    let xx = x;
    if (k === points.length - 1) x1 += period;
    if (xx < x0) xx += period;
    const u = (xx - x0) / (x1 - x0);
    return y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
  };
}

/** Degraus periodicos de vetores (ex.: alturas por secao) com glissando cossenoidal de largura w em cada fronteira. */
function glideSteps(sections, period, w) {
  return (x) => {
    x = mod(x, period);
    for (let k = 0; k < sections.length; k++) {
      let d = x - sections[k][0];
      if (d > period / 2) d -= period;
      if (d < -period / 2) d += period;
      if (Math.abs(d) < w / 2) {
        const a = sections[mod(k - 1, sections.length)][1], b = sections[k][1];
        const u = 0.5 - 0.5 * Math.cos((Math.PI * (d + w / 2)) / w);
        return a.map((v, i) => v + (b[i] - v) * u);
      }
    }
    let k = sections.length - 1;
    for (let i = 0; i < sections.length; i++) if (sections[i][0] <= x) k = i;
    return sections[k][1];
  };
}

/** Segmentos [inicio, fim, alturas[]] (compassos) -> notas por altura, ligando alturas repetidas (inclusive na volta). */
function mergeSegments(segs, bars) {
  const notes = [];
  for (const [a, b, pitches] of segs) {
    for (const m of pitches) {
      const prev = notes.find((n) => n.midi === m && Math.abs(n.end - a) < 1e-9);
      if (prev) prev.end = b;
      else notes.push({ midi: m, start: a, end: b });
    }
  }
  // nota que termina no fim do loop e recomeca no compasso 0: vira uma so, atravessando a costura
  for (const n of notes) {
    if (Math.abs(n.end - bars) > 1e-9) continue;
    const first = notes.find((o) => o !== n && o.midi === n.midi && Math.abs(o.start) < 1e-9);
    if (first) { n.end = bars + first.end; notes.splice(notes.indexOf(first), 1); }
  }
  return notes;
}

// ---------------------------------------------------------------- filtros e efeitos
/** Biquad (formulas do "Audio EQ Cookbook"); coeficientes e estado em Float64Array (rapido no V8). */
class Biquad {
  constructor() { this.c = new Float64Array([1, 0, 0, 0, 0]); this.z = new Float64Array(4); }
  set(type, f, Q = Math.SQRT1_2, gainDb = 0) {
    const w0 = (TAU * clamp(f, 10, SR * 0.45)) / SR, cw = Math.cos(w0), al = Math.sin(w0) / (2 * Q);
    let b0, b1, b2, a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } // ganho 0 dB no centro
    else if (type === 'peak') {
      const A = Math.pow(10, gainDb / 40);
      b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A;
    } else { // 'hs' / 'ls': prateleiras
      const A = Math.pow(10, gainDb / 40), s = 2 * Math.sqrt(A) * al, sg = type === 'hs' ? 1 : -1;
      b0 = A * (A + 1 + sg * (A - 1) * cw + s); b1 = -2 * sg * A * (A - 1 + sg * (A + 1) * cw); b2 = A * (A + 1 + sg * (A - 1) * cw - s);
      a0 = A + 1 - sg * (A - 1) * cw + s; a1 = 2 * sg * (A - 1 - sg * (A + 1) * cw); a2 = A + 1 - sg * (A - 1) * cw - s;
    }
    const c = this.c;
    c[0] = b0 / a0; c[1] = b1 / a0; c[2] = b2 / a0; c[3] = a1 / a0; c[4] = a2 / a0;
    return this;
  }
  run(x) {
    const c = this.c, z = this.z;
    const y = c[0] * x + c[1] * z[0] + c[2] * z[1] - c[3] * z[2] - c[4] * z[3];
    z[1] = z[0]; z[0] = x; z[3] = z[2]; z[2] = y;
    return y;
  }
}
const pair = (type, f, Q, g) => [new Biquad().set(type, f, Q, g), new Biquad().set(type, f, Q, g)];

/**
 * Roda um processador estereo com estado sobre a entrada periodica (N amostras): uma passada de aquecimento, a
 * passada guardada, e os primeiros VERIFY_SECONDS de uma terceira para conferir. err = maior diferenca entre a 2a e
 * a 3a passada (0 => saida exatamente periodica; uma diferenca de estado inicial apareceria logo no comeco).
 */
function periodic(N, inL, inR, make) {
  const proc = make(), o = new Float64Array(2);
  const L = new Float64Array(N), R = new Float64Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      proc(inL ? inL[i] : 0, inR ? inR[i] : 0, i, o);
      if (pass === 1) { L[i] = o[0]; R[i] = o[1]; }
    }
  }
  let err = 0;
  const V = Math.min(N, Math.round(VERIFY_SECONDS * SR));
  for (let i = 0; i < V; i++) {
    proc(inL ? inL[i] : 0, inR ? inR[i] : 0, i, o);
    const d = Math.max(Math.abs(o[0] - L[i]), Math.abs(o[1] - R[i]));
    if (d > err) err = d;
  }
  return { L, R, err };
}

/** Reverb algoritmica: pre-atraso, 4 difusores passa-tudo e FDN de 8 linhas (matriz de Householder) com amortecimento. */
function makeFDN({ rt60, scale, predelay, damp, diffusion = 0.6, width = 1, hp = 120, wet = 1 }) {
  return () => {
    const inHp = new Biquad().set('hp', hp, 0.7);
    const base = [1123, 1327, 1559, 1801, 2063, 2297, 2593, 2879].map((l) => Math.round(l * scale) | 1);
    const lines = base.map((l) => new Float64Array(l)), pos = new Int32Array(8);
    const g = Float64Array.from(base, (l) => Math.pow(10, (-3 * l) / (rt60 * SR)));
    const lpA = 1 - Math.exp((-TAU * damp) / SR), lp = new Float64Array(8), v = new Float64Array(8);
    const sign = [1, -1, 1, -1, 1, -1, 1, -1];
    const pdN = Math.max(1, Math.round(predelay * SR)), pd = new Float64Array(pdN);
    const pp = new Int32Array(1);
    const aps = [142, 107, 379, 277].map((l) => new Float64Array(Math.round(l * Math.sqrt(scale))));
    const apPos = new Int32Array(4);
    return (l, r, i, o) => {
      const x = pd[pp[0]]; pd[pp[0]] = inHp.run(0.5 * (l + r)); if (++pp[0] === pdN) pp[0] = 0;
      let d = x;
      for (let a = 0; a < 4; a++) {
        const buf = aps[a], b = buf[apPos[a]], w = d + diffusion * b;
        d = b - diffusion * w; buf[apPos[a]] = w;
        if (++apPos[a] === buf.length) apPos[a] = 0;
      }
      let sum = 0;
      for (let k = 0; k < 8; k++) {
        lp[k] += lpA * (lines[k][pos[k]] - lp[k]);
        v[k] = lp[k] * g[k]; sum += v[k];
      }
      const h = sum * 0.25;
      for (let k = 0; k < 8; k++) {
        lines[k][pos[k]] = v[k] - h + d * sign[k];
        if (++pos[k] === lines[k].length) pos[k] = 0;
      }
      const a = 0.5 * (v[0] - v[2] + v[4] - v[6]), b = 0.5 * (v[1] - v[3] + v[5] - v[7]);
      o[0] = wet * (a + (1 - width) * b); o[1] = wet * (b + (1 - width) * a);
    };
  };
}

/** Eco estereo (fita): tempos em s, realimentacao filtrada, opcionalmente cruzada (ping-pong) e modulada. */
function makeEcho({ tL, tR, fb, hp, lp, cross = false, mod: modArr = null, drive = 0 }) {
  return () => {
    const size = Math.ceil((Math.max(tL, tR) + 0.05) * SR) + 4;
    const bL = new Float64Array(size), bR = new Float64Array(size), wp = new Int32Array(1);
    const [hL, hR] = pair('hp', hp, 0.6), [lL, lR] = pair('lp', lp, 0.6);
    const read = (b, d) => {
      let x = wp[0] - d; while (x < 0) x += size;
      const i = Math.floor(x), f = x - i, j = i + 1 === size ? 0 : i + 1;
      return b[i] + (b[j] - b[i]) * f;
    };
    return (l, r, i, o) => {
      const m = modArr ? modArr[i] : 1;
      let yl = lL.run(hL.run(read(bL, tL * SR * m))), yr = lR.run(hR.run(read(bR, tR * SR * m)));
      if (drive) { yl = Math.tanh(drive * yl) / drive; yr = Math.tanh(drive * yr) / drive; }
      const w = wp[0];
      bL[w] = l + fb * (cross ? yr : yl); bR[w] = r + fb * (cross ? yl : yr);
      if (++wp[0] === size) wp[0] = 0;
      o[0] = yl; o[1] = yr;
    };
  };
}

/** Compressor de joelho suave (envoltoria de pico, ataque/soltura exponenciais); devolve o ganho por amostra. */
function makeComp({ thresh, ratio, atk = 0.002, rel = 0.15, knee = 6 }) {
  const ca = 1 - Math.exp(-1 / (atk * SR)), cr = 1 - Math.exp(-1 / (rel * SR)), k = 1 - 1 / ratio;
  const env = new Float64Array(1);
  return (l, r) => {
    const x = Math.max(Math.abs(l), Math.abs(r));
    env[0] += (x - env[0]) * (x > env[0] ? ca : cr);
    const over = 20 * Math.log10(env[0] + 1e-12) - thresh;
    const gr = over > knee / 2 ? over * k : over > -knee / 2 ? ((over + knee / 2) ** 2 / (2 * knee)) * k : 0;
    return Math.pow(10, -gr / 20);
  };
}

/**
 * Limitador circular sem atraso: minimo do ganho alvo numa janela a frente (la amostras) + media movel da mesma
 * largura (garante pico <= teto) + recuperacao exponencial (rel, s); tudo sobre o sinal periodico.
 */
function limitCircular(L, R, ceiling, la = 220, rel = 0.3) {
  const N = L.length, gt = new Float64Array(N);
  for (let i = 0; i < N; i++) { const p = Math.max(Math.abs(L[i]), Math.abs(R[i])); gt[i] = p > ceiling ? ceiling / p : 1; }
  const m = new Float64Array(N), dq = new Int32Array(N + la);
  let h = 0, t = 0;
  for (let j = 0; j < N + la - 1; j++) {
    const v = gt[j % N];
    while (t > h && gt[dq[t - 1] % N] >= v) t--;
    dq[t++] = j;
    const s = j - la + 1;
    if (dq[h] < s) h++;
    if (s >= 0 && s < N) m[s] = gt[dq[h] % N];
  }
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) cum[i + 1] = cum[i] + m[i];
  const avg = (i) => {
    const a = i - la + 1;
    const s = a >= 0 ? cum[i + 1] - cum[a] : cum[i + 1] + (cum[N] - cum[N + a]);
    return s / la;
  };
  const c = 1 - Math.exp(-1 / (rel * SR)), g = new Float64Array(N);
  let r = 1, maxGr = 0, active = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < N; i++) {
      r = Math.min(avg(i), r + (1 - r) * c);
      if (pass === 2) g[i] = r;
    }
  }
  const events = [];
  for (let i = 0; i < N; i++) {
    L[i] *= g[i]; R[i] *= g[i];
    const gr = -20 * Math.log10(g[i]);
    if (gr > maxGr) maxGr = gr;
    if (gr > 0.5) active++;
    if (gr > 0.5 && (i === 0 || g[i - 1] >= g[i]) && (i === N - 1 || g[i + 1] > g[i])) events.push([i, gr]);
  }
  const res = { maxGainReductionDb: +maxGr.toFixed(2), timeAbove05dB: +((100 * active) / N).toFixed(2) };
  Object.defineProperty(res, 'events', { value: events, enumerable: false });
  return res;
}

// ---------------------------------------------------------------- tabelas de onda limitadas em banda
const TS = 4096, tableCache = new Map();
function wavetable(kind, H) {
  H = clamp(H | 0, 1, 96);
  const key = `${kind}:${H}`;
  let t = tableCache.get(key);
  if (t) return t;
  t = new Float64Array(TS + 1);
  for (let h = 1; h <= H; h++) {
    // 'reed': harmonicos impares fortes e pares fracos que crescem no agudo, como uma palheta de clarone.
    // 'pad': espectro de dente de serra (1/h) com o fundamental atenuado e fases de Schroeder (pi*h*(h-1)/H): o
    // mesmo timbre, mas sem os picos que um serrote filtrado no grave teria (fator de crista bem menor).
    let a = kind === 'reed' ? (h % 2 ? 1 : 0.06 + 0.02 * Math.min(h, 8)) / Math.pow(h, 1.25) : (kind === 'pad' && h === 1 ? 0.5 : 1) / h;
    const phi = kind === 'pad' ? (Math.PI * h * (h - 1)) / H : 0;
    const x = (Math.PI * h) / (H + 1);
    a *= Math.sin(x) / x; // sigma de Lanczos: sem Gibbs no topo
    for (let i = 0; i < TS; i++) t[i] += a * Math.sin((TAU * h * i) / TS + phi);
  }
  let pk = 0;
  for (let i = 0; i < TS; i++) pk = Math.max(pk, Math.abs(t[i]));
  for (let i = 0; i < TS; i++) t[i] /= pk;
  t[TS] = t[0];
  tableCache.set(key, t);
  return t;
}
const readTable = (t, ph) => { const x = ph * TS, i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };

// ================================================================ instrumentos
/**
 * Piano eletrico FM: portadora 1:1 com indice alto no ataque que decai (o "bark" que sobe com a velocidade), um
 * "tine" inarmonico (3,98x) de 140 ms e um toque de baqueta curto (7,13x, 60 ms); afinado pelo wow da fita.
 */
function ePiano(f, durSec, vel, i0, wow) {
  const N = wow.length, relN = Math.round(0.32 * SR), offN = Math.round(durSec * SR), len = offN + relN;
  const out = new Float64Array(len), atkN = Math.round(0.004 * SR);
  const tauSlow = clamp(2.6 * Math.sqrt(200 / f), 0.9, 4.5);
  const kS = Math.exp(-1 / (tauSlow * SR)), kF = Math.exp(-1 / (0.24 * SR));
  const kI = Math.exp(-1 / (0.3 * SR)), kT = Math.exp(-1 / (0.14 * SR)), kT2 = Math.exp(-1 / (0.06 * SR));
  const Isus = 0.28 + 0.36 * vel;
  let eS = 0.7, eF = 0.3, eI = 0.6 + 1.8 * vel, eT = 3.98 * f < 4000 ? 0.3 * vel : 0, eT2 = 7.13 * f < 5500 ? 0.09 * vel : 0, ph = 0;
  let j = mod(i0, N);
  for (let n = 0; n < len; n++) {
    ph += (TAU * f * wow[j]) / SR;
    if (++j === N) j = 0;
    let env = eS + eF;
    if (n < atkN) env *= cosRamp(n, atkN);
    if (n >= offN) env *= 1 - cosRamp(n - offN, relN);
    out[n] = env * (Math.sin(ph + (eI + Isus) * Math.sin(ph)) + eT * Math.sin(3.98 * ph) + eT2 * Math.sin(7.13 * ph));
    eS *= kS; eF *= kF; eI *= kI; eT *= kT; eT2 *= kT2;
  }
  return out;
}

/** Pad de fita: 3 osciladores de espectro de serrote, limitados em banda, desafinados, abertos no estereo, com ataque e soltura longos. */
function tapePad(midi, durSec, i0, wow, rnd, atk = 1.0, rel = 1.5) {
  const N = wow.length, f = mtof(midi), offN = Math.round(durSec * SR), relN = Math.round(rel * SR), atkN = Math.round(atk * SR);
  const len = offN + relN, L = new Float64Array(len), R = new Float64Array(len);
  const tb = wavetable('pad', Math.floor(3600 / (f * 1.01)));
  const det = [0.996, 1, 1.0037], gl = [0.92, 0.6, 0.22], gr = [0.22, 0.6, 0.92];
  const ph = Float64Array.from([rnd(), rnd(), rnd()]);
  let j = mod(i0, N);
  for (let n = 0; n < len; n++) {
    const w = (f * wow[j]) / SR;
    if (++j === N) j = 0;
    let env = n < atkN ? cosRamp(n, atkN) : 1;
    if (n >= offN) env *= 1 - cosRamp(n - offN, relN);
    let l = 0, r = 0;
    for (let k = 0; k < 3; k++) {
      ph[k] += w * det[k];
      if (ph[k] >= 1) ph[k] -= 1;
      const v = readTable(tb, ph[k]);
      l += v * gl[k]; r += v * gr[k];
    }
    L[n] = l * env; R[n] = r * env;
  }
  return { L, R };
}

/**
 * Palheta (clarone abafado): uma frase com ligaduras (glissando curto de 10 ms so nas notas ligadas), notas
 * destacadas com articulacao de lingua (a nota anterior se apaga antes, a altura muda com o som quase parado),
 * leve "messa di voce" nas notas longas, vibrato que so chega depois do ataque, passa-baixa de 2 polos que abre
 * com a dinamica, formante fixo em 1,4 kHz e um sopro discreto.
 */
function reedPhrase(notes, wow, rnd) {
  const N = wow.length;
  const start = notes[0].s - Math.round(0.03 * SR), end = notes[notes.length - 1].e + Math.round(1.3 * SR);
  const len = end - start, out = new Float64Array(len), fadeN = Math.round(0.08 * SR);
  const glide = 1 - Math.exp(-1 / (0.01 * SR)), up = 1 - Math.exp(-1 / (0.045 * SR));
  const tongue = 1 - Math.exp(-1 / (0.016 * SR)), tail = 1 - Math.exp(-1 / (0.15 * SR));
  const br = new Biquad().set('bp', 1700, 1.1), formant = new Biquad().set('peak', 1400, 2, 4);
  for (const nt of notes) nt.vr = 4.6 + 0.5 * rnd();
  let k = 0, lf = Math.log2(mtof(notes[0].midi)), amp = 0, ph = 0, vph = 0, lp1 = 0, lp2 = 0, a = 0;
  let tb = wavetable('reed', Math.floor(4200 / mtof(notes[0].midi)));
  let j = mod(start, N);
  for (let n = 0; n < len; n++) {
    const abs = start + n;
    while (k + 1 < notes.length && abs >= notes[k + 1].s) {
      k++;
      tb = wavetable('reed', Math.floor(4200 / mtof(notes[k].midi)));
      if (!notes[k].slur) lf = Math.log2(mtof(notes[k].midi));
    }
    const nt = notes[k], last = k === notes.length - 1;
    const tIn = (abs - nt.s) / SR, u = (abs - nt.s) / (nt.e - nt.s);
    const swell = nt.e - nt.s > 0.9 * SR ? 0.9 + 0.14 * Math.sin(Math.PI * clamp(u, 0, 1)) : 1;
    const target = abs >= nt.s && abs < nt.e ? nt.vel * swell : 0;
    amp += (target - amp) * (target > amp ? up : last ? tail : tongue);
    if (nt.slur) lf += (Math.log2(mtof(nt.midi)) - lf) * glide;
    vph += (TAU * nt.vr) / SR;
    const f = Math.pow(2, lf) * (1 + 0.0042 * smooth((tIn - 0.3) / 0.5) * Math.sin(vph)) * wow[j];
    if (++j === N) j = 0;
    ph += f / SR;
    if (ph >= 1) ph -= 1;
    if ((n & 15) === 0) a = 1 - Math.exp((-TAU * (600 + 1600 * amp)) / SR);
    const v = readTable(tb, ph);
    lp1 += a * (v - lp1); lp2 += a * (lp1 - lp2);
    const breath = br.run(rnd() * 2 - 1) * 0.04;
    let g = amp;
    if (n > len - fadeN) g *= 1 - cosRamp(n - (len - fadeN), fadeN);
    out[n] = (formant.run(lp2) + breath) * g;
  }
  return { start, buf: out };
}

/** Pulsacao grave (batida de coracao): seno com 2o/3o harmonicos, leve queda de altura, ataque macio. */
function thump(f, vel, tau) {
  const len = Math.round((tau * 5.5 + 0.04) * SR), out = new Float64Array(len);
  const atkN = Math.round(0.014 * SR), fadeN = Math.round(0.05 * SR);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    ph += (TAU * f * (1 + 0.09 * Math.exp(-t / 0.035))) / SR;
    let env = Math.exp(-t / tau);
    if (n < atkN) env *= cosRamp(n, atkN);
    if (n > len - fadeN) env *= 1 - cosRamp(n - (len - fadeN), fadeN);
    out[n] = vel * env * (Math.sin(ph) + 0.42 * Math.sin(2 * ph) + 0.16 * Math.sin(3 * ph + 0.3));
  }
  return out;
}

/**
 * Sino de vidro: parciais 1 : 1,0014 : 3,99 : 9,87 (barra afinada), cada nota com um desvio de semente fixa de
 * ate 0,3% nas razoes; os agudos crescem com a velocidade; ataque de baqueta macia com um "toque" de 3 ms de ruido
 * em 2,5 kHz uns 28 dB abaixo; cauda ate ~52 dB abaixo e soltura cossenoidal.
 */
function bell(f, vel, rnd, decay = 1) {
  const jit = () => 1 + (rnd() * 2 - 1) * 0.003;
  const spec = [[1, 1, 1], [1.0014 * jit(), 0.42, 0.82], [3.99 * jit(), 0.2 * (0.5 + vel), 0.3], [9.87 * jit(), 0.05 * (0.3 + 1.4 * vel), 0.09]];
  const parts = spec.filter((p) => p[0] * f < 6500), K = parts.length;
  const tau0 = 3.1 * Math.pow(440 / f, 0.4) * decay;
  const len = Math.round(Math.min(24, tau0 * 6) * SR), out = new Float64Array(len);
  const atkN = Math.round(0.004 * SR), fadeN = Math.round(Math.min(1.5, (0.15 * len) / SR) * SR);
  const C = new Float64Array(K).fill(1), S = new Float64Array(K), CR = new Float64Array(K), SN = new Float64Array(K);
  const A = new Float64Array(K), KD = new Float64Array(K), AT = new Int32Array(K);
  parts.forEach(([r, a, ts], k) => {
    const w = (TAU * f * r) / SR;
    CR[k] = Math.cos(w); SN[k] = Math.sin(w); A[k] = a; KD[k] = Math.exp(-1 / (tau0 * ts * SR)); AT[k] = Math.round(atkN * (r > 2 ? 0.75 : 1));
  });
  const g = Math.pow(vel, 1.4);
  for (let n = 0; n < len; n++) {
    let s = 0;
    for (let k = 0; k < K; k++) {
      s += A[k] * S[k] * (n < AT[k] ? cosRamp(n, AT[k]) : 1);
      const ns = S[k] * CR[k] + C[k] * SN[k];
      C[k] = C[k] * CR[k] - S[k] * SN[k]; S[k] = ns;
      A[k] *= KD[k];
    }
    if (n > len - fadeN) s *= 1 - cosRamp(n - (len - fadeN), fadeN);
    out[n] = s * g;
  }
  const tick = new Biquad().set('bp', 2500, 1.2), tN = Math.round(0.003 * SR);
  for (let n = 0; n < tN + 220; n++) out[n] += tick.run(n < tN ? (rnd() * 2 - 1) * Math.sin((Math.PI * n) / tN) : 0) * 0.2 * g;
  return out;
}

/** Corda dedilhada (Karplus-Strong com afinacao fracionaria por passa-tudo; excitacao de ruido de semente fixa). */
function pluck(f, vel, rnd, { decay = 0.9968, bright = 0.32, dur = 4.5 } = {}) {
  const len = Math.round(dur * SR), out = new Float64Array(len);
  const D = SR / f;
  let Dl = Math.floor(D - 0.5), frac = D - 0.5 - Dl;
  if (frac < 0.15) { Dl -= 1; frac += 1; }
  const c = (1 - frac) / (1 + frac), buf = new Float64Array(Dl);
  let lpn = 0, mean = 0;
  for (let k = 0; k < Dl; k++) { lpn += bright * (rnd() * 2 - 1 - lpn); buf[k] = lpn; mean += lpn; }
  mean /= Dl;
  for (let k = 0; k < Dl; k++) buf[k] -= mean;
  const atkN = Math.round(0.007 * SR), fadeN = Math.round(0.12 * SR);
  let p = 0, prev = 0, x1 = 0, y1 = 0;
  for (let n = 0; n < len; n++) {
    const cur = buf[p], avg = 0.5 * (cur + prev) * decay;
    prev = cur;
    const y = c * avg + x1 - c * y1; x1 = avg; y1 = y;
    buf[p] = y;
    if (++p === Dl) p = 0;
    let g = vel;
    if (n < atkN) g *= cosRamp(n, atkN);
    if (n > len - fadeN) g *= 1 - cosRamp(n - (len - fadeN), fadeN);
    out[n] = cur * g;
  }
  return out;
}

/**
 * Nota sustentada aditiva (drone / pad de vidro). partials: [h, a, ciclos por loop, fase, profundidade em dB]:
 * cada parcial tem sua curva de ganho lenta, presa a posicao absoluta no loop (N), com numero inteiro de ciclos,
 * entao o espectro se move sem quebrar a periodicidade. Cada parcial tem dois gemeos, +beatHz a esquerda e -beatHz
 * a direita: no centro a soma respira (1 + c*cos) sem cancelar; nos lados a largura gira devagar. upperAtk alonga o
 * ataque dos parciais h >= 2 (o som "fala" como um arco). Osciladores por recorrencia (rotacao complexa).
 */
function sineNote(midi, durSec, { atk, rel, partials, beatHz, twin = 0.35, i0 = 0, N = 0, upperAtk = 1 }) {
  const f = mtof(midi), offN = Math.round(durSec * SR), relN = Math.round(rel * SR), atkN = Math.round(atk * SR);
  const len = offN + relN, L = new Float64Array(len), R = new Float64Array(len);
  const K = partials.length, ph0 = mod(i0, 997) * 0.013;
  // fases iniciais por parcial (pi*k^2/K, como Schroeder): os parciais nao comecam alinhados, menos picos
  const C = new Float64Array(3 * K), S = new Float64Array(3 * K), CR = new Float64Array(3 * K), SN = new Float64Array(3 * K);
  const A = new Float64Array(K), G = new Float64Array(K).fill(1), AT = new Int32Array(K);
  partials.forEach(([h, a], k) => {
    [f * h, f * h + beatHz, f * h - beatHz].forEach((fr, q) => {
      const w = (TAU * fr) / SR;
      const p0 = ph0 + (Math.PI * k * k) / K;
      CR[3 * k + q] = Math.cos(w); SN[3 * k + q] = Math.sin(w); C[3 * k + q] = Math.cos(p0); S[3 * k + q] = Math.sin(p0);
    });
    A[k] = a; AT[k] = Math.round(atkN * (h >= 2 ? upperAtk : 1));
  });
  for (let n = 0; n < len; n++) {
    if ((n & 63) === 0) {
      const x = N ? mod(i0 + n, N) / N : 0;
      for (let k = 0; k < K; k++) { const p = partials[k]; G[k] = p[4] ? Math.pow(10, (p[4] / 20) * Math.sin(TAU * p[2] * x + p[3])) : 1; }
    }
    if ((n & 65535) === 65535) for (let q = 0; q < 3 * K; q++) { const m = 1 / Math.sqrt(C[q] * C[q] + S[q] * S[q]); C[q] *= m; S[q] *= m; }
    const rl = n >= offN ? 1 - cosRamp(n - offN, relN) : 1;
    let l = 0, r = 0;
    for (let k = 0; k < K; k++) {
      const env = (n < AT[k] ? cosRamp(n, AT[k]) : 1) * rl * A[k] * G[k], b = 3 * k;
      l += env * (S[b] + twin * S[b + 1]); r += env * (S[b] + twin * S[b + 2]);
      for (let q = b; q < b + 3; q++) { const s = S[q], c = C[q]; S[q] = s * CR[q] + c * SN[q]; C[q] = c * CR[q] - s * SN[q]; }
    }
    L[n] = l; R[n] = r;
  }
  return { L, R };
}

/** Pontos de ataque da partitura por segundo (ataques a menos de 50 ms contam como um), no todo e por secao. */
function eventRate(events, loop, sections) {
  const bin = Math.round(0.05 * SR), bins = new Set(events.map((e) => Math.floor(mod(e, loop.N) / bin)));
  const barN = loop.N / loop.bars;
  const by = Object.fromEntries(sections.map(([name, a, b]) => {
    let c = 0;
    for (const k of bins) { const x = k * bin; if (x >= a * barN && x < b * barN) c++; }
    return [name, +(c / ((b - a) * loop.barSec)).toFixed(2)];
  }));
  return { overall: +(bins.size / loop.P).toFixed(2), bySection: by };
}

// ================================================================ peca 1: Filmes HD Online Gratis
// Fa menor com cor dorica, 64 bpm, 4/4, 24 compassos (90 s). Forma A (1-8) - A' (9-16) - B (17-24).
function filmes() {
  const loop = makeLoop({ bpm: 64, beatsPerBar: 4, bars: 24 });
  const { N, bars, spb } = loop;
  const rnd = mulberry32(0x5f11e5);
  const events = [];
  // fita: wow (40 ciclos por loop = 0,44 Hz) e flutter (540 ciclos = 6 Hz); ambos fecham no periodo
  const wow = new Float64Array(N);
  for (let i = 0; i < N; i++) wow[i] = 1 + 0.0011 * Math.sin((TAU * 40 * i) / N) + 0.0003 * Math.sin(TAU * ((540 * i) / N + 0.25));
  const inten = curve([[0, 0.56], [7, 0.6], [8, 0.68], [12, 0.78], [16, 0.84], [18, 0.92], [20, 1], [21.5, 0.94], [22.5, 0.76], [23.5, 0.64]], bars);
  // semicolcheias impares atrasadas 0,055 tempo: 0,305/0,195 do tempo, uma proporcao de 61:39
  const swing = (b) => { const q = b * 4, r = Math.round(q); return Math.abs(q - r) < 1e-9 && r % 2 === 1 ? b + 0.055 : b; };
  const at = (bar, beat, jit = 0.006) => loop.sample(bar, swing(beat)) + Math.round((rnd() * 2 - 1) * jit * SR);

  // [baixo, voicing do piano (grave -> agudo), voicing do pad (abaixo do piano, sem unissono com ele), cifra]
  const CH = [
    [29, [56, 60, 63, 67], [41, 48], 'Fm9'], [29, [56, 60, 63, 67], [41, 48], 'Fm9'],
    [34, [56, 60, 62, 65], [41, 50], 'Bb9'], [34, [56, 60, 62, 65], [41, 50], 'Bb9'],
    [37, [56, 60, 63, 65], [41, 48], 'Dbmaj9'], [37, [56, 60, 63, 65], [41, 48], 'Dbmaj9'],
    [36, [55, 58, 62, 65], [41, 46], 'C7sus4(9)'], [36, [55, 58, 61, 64], [40, 46], 'C7(b9)'],
    [29, [56, 60, 63, 67], [41, 48], 'Fm9'], [29, [56, 60, 63, 67], [41, 48], 'Fm9'],
    [34, [56, 60, 62, 65], [41, 50], 'Bb9'], [34, [56, 60, 62, 67], [41, 50], 'Bb13'],
    [30, [58, 61, 65, 68], [42, 49], 'Gbmaj9'], [30, [58, 61, 65, 68], [42, 49], 'Gbmaj9'],
    [31, [58, 61, 65, 67], [43, 49], 'Gm7b5'], [36, [56, 58, 61, 64], [40, 46], 'C7(b9b13)'],
    [32, [55, 58, 60, 63], [44, 48], 'Abmaj9'], [32, [55, 58, 60, 63], [44, 48], 'Abmaj9'],
    [37, [55, 60, 63, 65], [44, 48], 'Dbmaj9(#11)'], [37, [55, 60, 63, 65], [44, 48], 'Dbmaj9(#11)'],
    [34, [56, 60, 61, 65], [44, 49], 'Bbm9'], [39, [55, 60, 61, 65], [43, 49], 'Eb13'],
    [37, [53, 58, 63, 68], [44, 49], 'Db6/9'], [36, [55, 58, 62, 65], [41, 46], 'C7sus4(9)'],
  ];

  // --- piano eletrico: comping por compasso [tempo, duracao (tempos), velocidade, vozes, antecipa o proximo?]
  const COMP = [
    [[2.5, 1.25, 0.3, 'top2']], // 1 (o Fm9 veio antecipado do compasso 24, atravessando a costura)
    [[1.5, 1.0, 0.32, 'top2'], [3.5, 2.5, 0.5, 'all', 1]],
    [[2.5, 1.25, 0.36, 'top2']],
    [[0, 2.0, 0.45, 'low2'], [2.75, 1.0, 0.33, 'top2']],
    [[0, 3.5, 0.58, 'all']],
    [[1.0, 1.0, 0.3, 'top2'], [3.5, 2.25, 0.48, 'all', 1]],
    [[2.0, 1.5, 0.35, 'low2']],
    [[0, 2.5, 0.5, 'all'], [3.0, 0.75, 0.3, 'top2']],
    [[0, 1.75, 0.56, 'all'], [2.5, 1.25, 0.34, 'top2']], // 9: A'
    [[0.75, 0.75, 0.3, 'low2'], [3.5, 2.5, 0.5, 'all', 1]],
    [[2.5, 1.0, 0.36, 'top2']],
    [[0, 1.5, 0.52, 'all'], [2.25, 0.5, 0.3, 'top2'], [3.25, 0.75, 0.35, 'low2']],
    [[0, 3.75, 0.58, 'all']],
    [[1.5, 1.0, 0.35, 'top2'], [3.0, 1.0, 0.38, 'low2']],
    [[0, 1.75, 0.5, 'all'], [2.5, 0.75, 0.3, 'top2'], [3.5, 2.25, 0.5, 'all', 1]],
    [[2.0, 1.75, 0.38, 'top2']],
    [[0, 1.75, 0.55, 'all'], [2.5, 1.25, 0.38, 'top2']], // 17: B (acordes cheios 12% mais leves que antes)
    [[0.5, 1.0, 0.34, 'low2'], [2.0, 1.5, 0.37, 'all'], [3.5, 2.5, 0.48, 'all', 1]],
    [[1.5, 1.0, 0.38, 'top2'], [2.75, 1.0, 0.34, 'low2']],
    [[0, 1.75, 0.49, 'all'], [2.5, 1.25, 0.38, 'top2']],
    [[0, 1.75, 0.53, 'all'], [2.5, 1.0, 0.38, 'top2'], [3.5, 0.5, 0.33, 'low2']],
    [[0, 3.0, 0.56, 'all'], [3.25, 0.75, 0.34, 'top2']],
    [[0, 3.75, 0.46, 'all']], // 23: Db6/9 em quartas (Fa Sib Mib Lab)
    [[0, 2.25, 0.44, 'all'], [3.5, 2.5, 0.42, 'all', 1]], // 24: C7sus4(9) sem resolver; o Fm9 vem antecipado
  ];
  // frases soltas do piano: em A prenunciam a linha da palheta; no 12 respondem a primeira frase dela
  const FILLS = [[4, 2.5, 0.5, 72, 0.3], [4, 3.0, 0.5, 75, 0.32], [4, 3.5, 1.25, 77, 0.34], [6, 2.75, 0.75, 74, 0.26], [6, 3.5, 1.5, 72, 0.24],
    [11, 2.5, 0.75, 77, 0.26], [11, 3.25, 0.75, 74, 0.24]];
  const rhodes = loop.bus();
  const LAID_BACK = Math.round(0.018 * SR); // o piano toca um pouco atras do pulso
  const strike = (t0, m, durB, v) => {
    const buf = ePiano(mtof(m), durB * spb, v, t0, wow);
    const [gl, gr] = panGains(clamp((m - 62) / 18, -0.7, 0.7));
    addTo(rhodes, t0, buf, 0.25 * v * gl, 0.25 * v * gr);
  };
  for (let bar = 0; bar < bars; bar++) {
    for (const [beat, dur, vel, which, next] of COMP[bar]) {
      const v = CH[(bar + (next ? 1 : 0)) % bars][1];
      const notes = which === 'all' ? v : which === 'top2' ? v.slice(-2) : v.slice(0, 2);
      const t0 = at(bar, beat) + LAID_BACK, roll = Math.round((0.012 + 0.016 * (1 - vel)) * SR);
      events.push(t0);
      notes.forEach((m, k) => strike(t0 + k * roll, m, dur - (k * roll) / SR / spb, clamp(vel * (0.9 + 0.2 * rnd()) * (k === notes.length - 1 ? 1.1 : 1), 0, 1)));
    }
  }
  for (const [bar, beat, dur, m, vel] of FILLS) { const t0 = at(bar, beat) + LAID_BACK; events.push(t0); strike(t0, m, dur, vel); }

  // --- pulsacao grave "lub-dub": [tempo, velocidade, intervalo acima da fundamental, so 'lub'?]
  const bass = loop.bus();
  const pulse = (bar) => {
    if (bar === 0) return [[0, 0.7, 0], [2, 0.6, 0]]; // o compasso 1 continua o 24, sem recomecar forte
    if (bar <= 7) return [[0, 0.8, 0], [2, 0.62, 0]];
    if (bar <= 15) {
      const p = [[0, 0.85, 0], [2, 0.66, 0]];
      if (bar === 9 || bar === 11 || bar === 13) p.push([3.5, 0.34, CH[bar + 1][0] + (bar === 9 ? -1 : 1) - CH[bar][0], true]);
      return p;
    }
    if (bar <= 21) {
      const p = [[0, 0.9, 0], [2, 0.7, bar === 16 || bar === 18 ? 7 : 0]];
      if (bar >= 20) p.push([3.25, 0.36, 0, true]);
      return p;
    }
    return bar === 22 ? [[0, 0.72, 0], [2, 0.52, 0]] : [[0, 0.7, 0], [2, 0.55, 0]];
  };
  for (let bar = 0; bar < bars; bar++) {
    for (const [beat, vel, iv, single] of pulse(bar)) {
      const f = mtof(CH[bar][0] + iv), t0 = at(bar, beat, 0.004);
      events.push(t0);
      addTo(bass, t0, thump(f, vel, 0.32), 0.15, 0.15);
      if (!single) addTo(bass, t0 + Math.round(0.3 * spb * SR), thump(f, vel * 0.55, 0.2), 0.15, 0.15);
    }
  }

  // --- contracanto (palheta): quatro frases curtas com respiracao entre elas. [compasso, tempo, dur, nota, vel, ligada]
  const PHRASES = [
    // A' 9-11, pergunta: Do Mib Fa | Mib Do Sib | Re (o Re natural do Bb9, a cor dorica, fica no ar)
    [[8, 1, 0.5, 72, 0.44], [8, 1.5, 1, 75, 0.52, 1], [8, 2.5, 1.5, 77, 0.56, 1], [9, 0, 1.5, 75, 0.5], [9, 1.5, 0.5, 72, 0.44, 1], [9, 2, 2, 70, 0.46, 1], [10, 0.5, 2.5, 74, 0.5]],
    // A' 13-15, resposta descendente sobre o napolitano: Reb Fa Mib | Reb Sib Lab | Sol (o suspiro Lab -> Sol)
    [[12, 0.5, 0.5, 73, 0.46], [12, 1, 1.5, 77, 0.54, 1], [12, 2.5, 1.5, 75, 0.5, 1], [13, 0, 1, 73, 0.48], [13, 1, 1, 70, 0.44, 1], [13, 2, 2, 68, 0.44, 1], [14, 0, 2.5, 67, 0.4, 1]],
    // B 18-21, o ponto alto: sobe ate o Sol5 (a #11 sobre Reb) e desce ate o Reb5 do Bbm9
    [[17, 1.5, 0.5, 72, 0.48], [17, 2, 1, 75, 0.54, 1], [17, 3, 1, 77, 0.58, 1], [18, 0, 3, 79, 0.64], [18, 3, 0.5, 77, 0.54, 1], [18, 3.5, 0.5, 75, 0.52, 1],
      [19, 0, 2, 77, 0.56], [19, 2, 1, 75, 0.5, 1], [19, 3, 1, 72, 0.48, 1], [20, 0, 2.25, 73, 0.46]],
    // 24 -> 1, atravessa a costura: Fa Sol Sib sobre o C7sus4, e o Sib resolve no Lab do Fm9 no tempo 1
    [[23, 2.5, 0.5, 65, 0.36], [23, 3, 0.5, 67, 0.42, 1], [23, 3.5, 0.5, 70, 0.48, 1], [24, 0, 3, 68, 0.42, 1]],
  ];
  const lead = loop.bus();
  for (const ph of PHRASES) {
    const notes = ph.map(([bar, beat, dur, m, vel, slur]) => ({ s: at(bar, beat, 0.008), endBeat: loop.sample(bar, beat + dur), midi: m, vel, slur: !!slur }));
    notes.forEach((nt, k) => {
      const nx = notes[k + 1];
      nt.e = nx && nx.slur ? nx.s : nt.endBeat - Math.round((nx ? 0.045 : 0.02) * SR);
      events.push(nt.s);
    });
    const { start, buf } = reedPhrase(notes, wow, rnd);
    const [gl, gr] = panGains(0.14);
    addTo(lead, start, buf, 0.09 * gl, 0.09 * gr);
  }

  // --- pad de fita (vozes ligadas quando a altura se repete, inclusive atravessando a costura)
  const pad = loop.bus();
  for (const nt of mergeSegments(CH.map((c, i) => [i, i + 1, c[2]]), bars)) {
    const s = loop.sample(nt.start, 0) - Math.round(0.2 * SR), dur = (nt.end - nt.start) * loop.barSec + 0.4;
    const { L, R } = tapePad(nt.midi, dur, s, wow, rnd);
    addStereoTo(pad, s, L, R, 0.06);
  }

  // --- textura: chiado de fita, estalos de vinil raros (0,3/s por canal) e o tremor de um projetor (24 Hz) que
  // aparece nos compassos 11-15, no silencio entre as duas frases da palheta, longe da costura
  const crackle = loop.bus();
  for (const ch of [0, 1]) {
    let t = rnd() * 2;
    while (t < loop.P) {
      const big = rnd() < 0.02, a = (big ? 0.055 : 0.016) * (0.3 + 0.7 * rnd() ** 2), len = 6 + Math.floor(rnd() * 26), tau = 2 + rnd() * 6;
      const b = new Float64Array(len);
      for (let n = 0; n < len; n++) b[n] = (rnd() * 2 - 1) * a * Math.exp(-n / tau) * (n < 2 ? 0.5 : 1) * (n > len - 3 ? (len - n) / 3 : 1);
      addTo(crackle, Math.round(t * SR), b, ch ? 0 : 1, ch ? 1 : 0);
      t += -Math.log(1 - rnd()) / 0.3;
    }
  }
  const nL = new Float64Array(N), nR = new Float64Array(N);
  for (let i = 0; i < N; i++) { nL[i] = rnd() * 2 - 1; nR[i] = rnd() * 2 - 1; }
  const proj = curve([[0, 0], [9.5, 0], [11, 0.75], [12.5, 1], [14, 0.55], [15.5, 0]], bars);

  const stems = [
    {
      name: 'piano eletrico', bus: rhodes, gain: 1, rev: 0.27, echo: 0.16, peak: -15,
      proc: () => {
        const dc = pair('hp', 22, 0.7), lp = pair('lp', 9000, 0.7), bias = 0.08, d = 1.6, off = Math.tanh(d * bias);
        const comp = makeComp({ thresh: -22, ratio: 2.5, atk: 0.003, rel: 0.2 });
        return (l, r, i, o) => {
          const pan = 0.25 * Math.sin((TAU * 36 * i) / N); // auto-pan lento, 36 ciclos por loop
          const sl = lp[0].run(dc[0].run((Math.tanh(d * (l + bias)) - off) / d)), sr = lp[1].run(dc[1].run((Math.tanh(d * (r + bias)) - off) / d));
          const g = comp(sl, sr) * 1.35;
          o[0] = sl * g * (1 - pan); o[1] = sr * g * (1 + pan);
        };
      },
    },
    {
      name: 'pad de fita', bus: pad, gain: 1, rev: 0.32, echo: 0,
      proc: () => {
        const h = pair('hp', 160, 0.7), f = pair('lp', 1200, 0.75), gv = new Float64Array(1);
        return (l, r, i, o) => {
          if ((i & 63) === 0) {
            const x = inten((i / N) * bars);
            const fc = (1100 + 2200 * x) * (1 + 0.12 * Math.sin((TAU * 6 * i) / N));
            f[0].set('lp', fc, 0.75); f[1].set('lp', fc, 0.75);
            gv[0] = 0.5 + 0.5 * x;
          }
          o[0] = f[0].run(h[0].run(l)) * gv[0]; o[1] = f[1].run(h[1].run(r)) * gv[0];
        };
      },
    },
    {
      name: 'pulsacao grave', bus: bass, gain: 1, rev: 0.04, echo: 0,
      proc: () => { const f = pair('lp', 330, 0.7); return (l, r, i, o) => { o[0] = f[0].run(l); o[1] = f[1].run(r); }; },
    },
    {
      name: 'contracanto', bus: lead, gain: 1, rev: 0.32, echo: 0.2,
      proc: () => { const f = pair('hp', 160, 0.7); return (l, r, i, o) => { o[0] = f[0].run(l); o[1] = f[1].run(r); }; },
    },
    {
      name: 'textura (fita/vinil/projetor)', bus: crackle, gain: 1, rev: 0.06, echo: 0,
      proc: () => {
        const ch = pair('hp', 700, 0.7), cl = pair('lp', 3600, 0.7);
        const hh = pair('hp', 380, 0.7), hl = pair('lp', 4500, 0.7), pb = pair('bp', 1100, 0.9);
        const pk = new Float64Array(1);
        return (l, r, i, o) => {
          if ((i & 63) === 0) pk[0] = proj((i / N) * bars);
          const am = 0.55 + 0.45 * Math.sin((TAU * 2160 * i) / N); // 24 quadros/s, 2160 ciclos por loop
          const hissL = hl[0].run(hh[0].run(nL[i])) * 0.0032, hissR = hl[1].run(hh[1].run(nR[i])) * 0.0032;
          const pL = pb[0].run(nL[(i + 7919) % N]) * am * pk[0] * 0.011, pR = pb[1].run(nR[(i + 7919) % N]) * am * pk[0] * 0.011;
          o[0] = cl[0].run(ch[0].run(l)) + hissL + pL; o[1] = cl[1].run(ch[1].run(r)) + hissR + pR;
        };
      },
    },
  ];

  return {
    uid: 'filmes-hd-online-gratis', title: 'Filmes HD Online Grátis', loop, stems, events,
    sections: [['A (1-8)', 0, 8], ["A' (9-16)", 8, 16], ['B (17-24)', 16, 24]],
    meta: { key: 'Fá menor (cor dórica)', meter: '4/4', bpm: 64, bars, form: "A (1-8) A' (9-16) B (17-24)", harmony: CH.map((c) => c[3]).join(' | ') },
    echo: makeEcho({ tL: 0.75 * spb, tR: spb, fb: 0.3, hp: 280, lp: 2600, cross: true, mod: wow, drive: 1.2 }),
    echoToRev: 0.35,
    reverb: makeFDN({ rt60: 2.3, scale: 1, predelay: 0.022, damp: 6000, diffusion: 0.62, width: 1, hp: 160, wet: 0.65 }),
    master: { hp: 26, drive: 1.0, eq: [['peak', 260, 0.7, -5], ['peak', 650, 1.4, -1.5], ['hs', 2000, 0.7, 4], ['peak', 3200, 0.8, 3]] },
    seed: 0x0f11,
  };
}

// ================================================================ peca 2: Veil
// Re lidio (com um trecho em tons inteiros), 90 bpm, 5/4, 24 compassos (80 s). Quatro secoes de 6 compassos:
// I grade (1-6), II rotacao (7-12), III tensao (13-18), IV dissolucao (19-24).
function veil() {
  const loop = makeLoop({ bpm: 90, beatsPerBar: 5, bars: 24 });
  const { N, bars } = loop;
  const rnd = mulberry32(0x7e11);
  const events = [];
  const at = (bar, eighth) => loop.sample(bar, eighth / 2) + Math.round((rnd() * 2 - 1) * 0.0008 * SR);
  const tension = curve([[0, 0.12], [5, 0.22], [8, 0.42], [12, 0.66], [16.5, 1], [18, 0.62], [21, 0.3], [23, 0.14]], bars);

  // motivo M = La4 Re5 Mi5 Si4 (+5 +2 -5 semitons), ritmo 3+2+3(+2) colcheias. Cada entrada e uma transformacao,
  // e as entradas nao caem mais todas no tempo 1: deslocadas, atravessando a barra, sobrepostas (stretto).
  // [compasso, colcheia, nota, vel, decaimento]
  const BELLS = [
    [0, 5, 69, 0.55], [0, 8, 74, 0.5], [1, 0, 76, 0.52], [1, 3, 71, 0.42], //           M, entrando no meio do compasso 1
    [3, 4, 68, 0.45, 1.5], //                                                            Sol#4: a 4a aumentada (o "veu")
    [4, 0, 69, 0.42], [4, 3, 64, 0.38], [4, 5, 62, 0.4], //                              inversao diatonica, so 3 notas
    [6, 0, 74, 0.5], [6, 3, 80, 0.46], [6, 5, 69, 0.48], [6, 8, 76, 0.4], //            M transposto (4a -> tritono), La uma 8a abaixo
    [7, 3, 71, 0.46], [7, 5, 76, 0.42], [7, 8, 62, 0.44], [8, 0, 69, 0.4], //           retrogrado em stretto com as cordas, Re uma 8a abaixo
    [10, 5, 85, 0.3, 1.3], [11, 0, 78, 0.34], //                                         pontos agudos isolados
    [11, 7, 68, 0.5], [12, 0, 72, 0.46], [12, 2, 74, 0.48], [12, 5, 70, 0.42], //       M em tons inteiros (+4 +2 -4), antecipando a secao III
    [14, 0, 64, 0.44], [14, 6, 68, 0.42], [15, 0, 70, 0.44], [15, 6, 66, 0.4], //       aumentacao (valores dobrados)
    [16, 0, 70, 0.52], [16, 3, 66, 0.48], [16, 5, 64, 0.48], [16, 8, 68, 0.46], //      inversao em tons inteiros (pico), que se estende
    [17, 1, 72, 0.48], [17, 4, 76, 0.5], [17, 7, 80, 0.34], //                           em tercas maiores ate o Sol#5, em 3+3+3 contra o ostinato
    [18, 0, 68, 0.44], [18, 3, 62, 0.4], [18, 5, 64, 0.4], [18, 8, 69, 0.38], //        retrogrado da inversao, de volta ao lidio
    [22, 3, 68, 0.36, 1.6], //                                                           Sol#4 suspenso ate o La do recomeco
  ];
  // corda dedilhada: resposta, aumentacao e ecos [compasso, colcheia, nota, vel]
  const PLUCKS = [
    [7, 1, 57, 0.5], [7, 4, 52, 0.46], [7, 6, 50, 0.48], [7, 9, 56, 0.42], //            resposta: inversao diatonica no grave
    [9, 0, 57, 0.5], [9, 6, 62, 0.46], [10, 0, 52, 0.46], [10, 6, 59, 0.42], //          M aumentado no grave, Mi uma 8a abaixo
    [19, 1, 62, 0.42], [19, 4, 57, 0.4], [21, 5, 64, 0.38], [21, 8, 59, 0.34],
  ];
  // ostinato da secao III: 10 colcheias agrupadas 3+3+2+2; a sequencia de alturas gira 1 passo por compasso
  const OST = {
    12: [48, 54, 58, 48, 54, 58, 50, 56, 50, 64], 15: [46, 52, 56, 46, 52, 56, 50, 54, 50, 62],
  };
  const ACC = [0.5, 0.28, 0.3, 0.46, 0.26, 0.3, 0.42, 0.28, 0.38, 0.3];
  const OST_MASK = { 12: [0, 3, 6, 8], 13: [0, 2, 3, 5, 6, 8], 14: null, 15: null, 16: null, 17: [0, 3, 6, 8] };

  const bells = loop.bus();
  for (const [bar, e, m, vel, dec = 1] of BELLS) {
    const v = vel * (0.62 + 0.42 * tension(bar + e / 10)); // a dinamica segue o arco de tensao
    const [gl, gr] = panGains(clamp((m - 70) / 14, -0.7, 0.7));
    const t0 = at(bar, e);
    events.push(t0);
    addTo(bells, t0, bell(mtof(m), v, rnd, dec), 0.36 * gl, 0.36 * gr);
  }
  const plucks = loop.bus();
  for (const [bar, e, m, vel] of PLUCKS) {
    const [gl, gr] = panGains(clamp((m - 57) / 20, -0.4, 0.4));
    const t0 = at(bar, e);
    events.push(t0);
    addTo(plucks, t0, pluck(mtof(m), vel * (0.75 + 0.4 * tension(bar + e / 10)), rnd), 1.1 * gl, 1.1 * gr);
  }
  for (let bar = 12; bar <= 17; bar++) {
    const seq = OST[bar < 15 ? 12 : 15], rot = bar - (bar < 15 ? 12 : 15);
    for (let e = 0; e < 10; e++) {
      if (OST_MASK[bar] && !OST_MASK[bar].includes(e)) continue;
      const m = seq[(e + rot) % 10], vel = ACC[e] * (0.7 + 0.3 * tension(bar + e / 10));
      const [gl, gr] = panGains(clamp((m - 54) / 14, -0.45, 0.45));
      const t0 = at(bar, e);
      events.push(t0);
      addTo(plucks, t0, pluck(mtof(m), vel, rnd, { decay: 0.986, bright: 0.22, dur: 1.1 }), 0.85 * gl, 0.85 * gr);
    }
  }

  // drones: Re2+La2 -> (II, a partir do compasso 9) + Mi3 (quintas empilhadas) -> (III) Do2+Re3 -> Sib1+Sib2 -> (IV) Re2+La2 (o ultimo
  // atravessa a costura e e o mesmo do inicio). Cada parcial tem sua curva de ganho de +-3 dB com 1, 2, 3 e 4
  // ciclos por loop (fases diferentes por nota): o timbre do drone muda devagar ao longo do loop.
  const drone = loop.bus();
  const DRONES = [[18, 36, [38, 45]], [8, 12, [52]], [12, 15, [36, 50]], [15, 18, [34, 46]]];
  for (const [a, b, ps] of DRONES) {
    for (const m of ps) {
      const s = loop.sample(a, 0) - Math.round(1.4 * SR), dur = (b - a) * loop.barSec, ph = (m % 7) * 0.9;
      events.push(loop.sample(a, 0));
      const { L, R } = sineNote(m, dur, {
        atk: 2.8, rel: 2.8, beatHz: 0.1, i0: s, N,
        partials: [[1, 1, 1, ph, 3], [2, 0.34, 2, ph + 1.3, 3], [3, 0.12, 3, ph + 2.9, 3], [4, 0.04, 4, ph + 4.1, 3]],
      });
      addStereoTo(drone, s, L, R, m < 40 ? 0.049 : m < 50 ? 0.034 : 0.022);
    }
  }
  // o "arco" do drone: ruido periodico por dois ressonadores no 2o parcial de cada nota do drone
  const bowPitch = glideSteps([[0, [50, 57]], [12, [48, 62]], [15, [46, 58]], [18, [50, 57]]], bars, 1.2);
  // pad de vidro em quartas (planos que sobem), um acorde aumentado no trecho de tons inteiros, e uma nota alta no
  // pico. Como um vidro friccionado: os parciais altos "falam" depois do fundamental e cada um respira no seu ritmo.
  const glass = loop.bus();
  const PADS = [[5, 8, [52, 57, 62]], [8, 10, [54, 59, 64]], [10, 12, [56, 61, 66]], [12, 15, [52, 56, 60, 64]], [15, 18, [54, 58, 62]], [18, 22, [52, 57, 62, 68]], [22, 24.5, [57, 62]]];
  for (const nt of mergeSegments(PADS, bars)) {
    const s = loop.sample(nt.start, 0) - Math.round(0.8 * SR), dur = (nt.end - nt.start) * loop.barSec, ph = (nt.midi % 5) * 1.1;
    events.push(loop.sample(nt.start, 0));
    const { L, R } = sineNote(nt.midi, dur, {
      atk: 2.6, rel: 3.2, beatHz: 0.25, i0: s, N, upperAtk: 1.7,
      partials: [[1, 1, 2, ph, 3], [2, 0.3, 3, ph + 2.2, 4], [3, 0.12, 4, ph + 1.1, 4], [4, 0.05, 5, ph + 3.3, 4]],
    });
    addStereoTo(glass, s, L, R, 0.035);
  }
  {
    const s = loop.sample(15, 0), { L, R } = sineNote(78, 2.5 * loop.barSec, { atk: 3.5, rel: 4, partials: [[1, 1], [2, 0.12]], beatHz: 0.5, i0: s, N });
    addStereoTo(glass, s, L, R, 0.02);
  }

  // ar: ruido periodico atraves de 3 ressonadores que acompanham a harmonia (glissando nas fronteiras)
  const nL = new Float64Array(N), nR = new Float64Array(N);
  for (let i = 0; i < N; i++) { nL[i] = rnd() * 2 - 1; nR[i] = rnd() * 2 - 1; }
  const airPitch = glideSteps([[0, [57, 69, 76]], [6, [59, 71, 78]], [12, [60, 72, 78]], [15, [58, 70, 76]], [18, [57, 69, 76]]], bars, 1.5);

  const stems = [
    {
      name: 'sinos', bus: bells, gain: 1, rev: 0.42, echo: 0.3, peak: -12,
      proc: () => { const h = pair('hp', 150, 0.7), l = pair('lp', 7000, 0.7); return (a, b, i, o) => { o[0] = l[0].run(h[0].run(a)); o[1] = l[1].run(h[1].run(b)); }; },
    },
    {
      name: 'cordas dedilhadas', bus: plucks, gain: 1, rev: 0.34, echo: 0.1, peak: -13.5,
      proc: () => { const h = pair('hp', 70, 0.7), l = pair('lp', 3200, 0.7); return (a, b, i, o) => { o[0] = l[0].run(h[0].run(a)); o[1] = l[1].run(h[1].run(b)); }; },
    },
    {
      name: 'drone', bus: drone, gain: 1, rev: 0.06, echo: 0,
      proc: () => {
        const h = pair('hp', 28, 0.7), l = pair('lp', 600, 0.7);
        const bw = [0, 1].map(() => [new Biquad(), new Biquad()]), bowLev = new Float64Array(1);
        return (a, b, i, o) => {
          if ((i & 63) === 0) {
            const x = (i / N) * bars, fc = 420 + 900 * tension(x), ps = bowPitch(x);
            l[0].set('lp', fc, 0.7); l[1].set('lp', fc, 0.7);
            for (let k = 0; k < 2; k++) { bw[k][0].set('bp', mtof(ps[k]), 10); bw[k][1].set('bp', mtof(ps[k]) * 1.0011, 10); }
            bowLev[0] = 0.1 * (0.6 + 0.4 * Math.sin((TAU * 3 * i) / N + 0.7)); // pressao do arco, 3 ciclos por loop
          }
          const nl = nL[(i + 31337) % N], nr = nR[(i + 31337) % N];
          const yl = a + bowLev[0] * (bw[0][0].run(nl) + 0.7 * bw[1][0].run(nl)), yr = b + bowLev[0] * (bw[0][1].run(nr) + 0.7 * bw[1][1].run(nr));
          o[0] = l[0].run(h[0].run(yl)); o[1] = l[1].run(h[1].run(yr));
        };
      },
    },
    {
      name: 'pad de vidro', bus: glass, gain: 1, rev: 0.45, echo: 0,
      proc: () => {
        const l = pair('lp', 2000, 0.7), gv = new Float64Array(1);
        return (a, b, i, o) => {
          if ((i & 63) === 0) { const x = tension((i / N) * bars), fc = 1400 + 3600 * x; l[0].set('lp', fc, 0.7); l[1].set('lp', fc, 0.7); gv[0] = 0.5 + 0.45 * x; }
          o[0] = l[0].run(a) * gv[0]; o[1] = l[1].run(b) * gv[0];
        };
      },
    },
    {
      name: 'ar', bus: null, gain: 1, rev: 0.4, echo: 0,
      proc: () => {
        const bl = [0, 1, 2].map(() => new Biquad()), brr = [0, 1, 2].map(() => new Biquad());
        const w = [0.5, 1, 0.6], room = pair('lp', 1400, 0.6), roomH = pair('hp', 180, 0.6), hi = pair('bp', 3200, 0.8), top = pair('lp', 6000, 0.7);
        const lev = new Float64Array(1);
        return (a, b, i, o) => {
          if ((i & 63) === 0) {
            const x = (i / N) * bars, ps = airPitch(x);
            for (let k = 0; k < 3; k++) { bl[k].set('bp', mtof(ps[k]), 26); brr[k].set('bp', mtof(ps[k]) * 1.0007, 26); }
            lev[0] = 0.35 + 0.55 * tension(x) * (1 + 0.15 * Math.sin((TAU * 4 * i) / N)); // 4 ciclos por loop
          }
          let yl = 0, yr = 0;
          for (let k = 0; k < 3; k++) { yl += bl[k].run(nL[i]) * w[k]; yr += brr[k].run(nR[i]) * w[k]; }
          o[0] = top[0].run((yl + 0.05 * room[0].run(roomH[0].run(nL[i])) + 0.012 * hi[0].run(nL[(i + 104729) % N])) * lev[0] * 1.1);
          o[1] = top[1].run((yr + 0.05 * room[1].run(roomH[1].run(nR[i])) + 0.012 * hi[1].run(nR[(i + 104729) % N])) * lev[0] * 1.1);
        };
      },
    },
  ];

  return {
    uid: 'veil', title: 'Veil', loop, stems, events,
    sections: [['I (1-6)', 0, 6], ['II (7-12)', 6, 12], ['III (13-18)', 12, 18], ['IV (19-24)', 18, 24]],
    meta: { key: 'Ré lídio (trecho em tons inteiros sobre Dó e Si bemol)', meter: '5/4', bpm: 90, bars, form: 'I grade (1-6) II rotação (7-12) III tensão (13-18) IV dissolução (19-24)' },
    // eco exato de 2 colcheias (esquerda) e 5 colcheias (direita)
    echo: makeEcho({ tL: 2 / 3, tR: 5 / 3, fb: 0.26, hp: 450, lp: 3600, cross: false }),
    echoToRev: 0.4,
    reverb: makeFDN({ rt60: 5.0, scale: 1.6, predelay: 0.045, damp: 4200, diffusion: 0.66, width: 0.9, hp: 170, wet: 0.6 }),
    master: { hp: 24, drive: 0.75, eq: [] },
    seed: 0x7e11,
  };
}

// ================================================================ mixagem, normalizacao, saida
/**
 * Mixagem. A equalizacao do master (piece.master.eq) e linear, entao e aplicada a cada instrumento antes do seu
 * aparador de picos: o resultado tonal e o mesmo de equalizar a soma (eco e reverb recebem envios ja equalizados),
 * mas o aparador ve os ataques ja com o brilho final, e o limitador do master quase nao precisa agir.
 */
function render(piece, keepPreShave = false) {
  const { loop } = piece, N = loop.N;
  const dry = loop.bus(), revIn = loop.bus(), echoIn = loop.bus();
  let perErr = 0;
  const stemStats = [], stems = [];
  const eq = piece.master.eq || [];
  const eqProc = () => {
    const q = eq.map(([t, fr, Q, g]) => pair(t, fr, Q, g));
    return (l, r, i, o) => { let a = l, b = r; for (const [x, y] of q) { a = x.run(a); b = y.run(b); } o[0] = a; o[1] = b; };
  };
  for (const s of piece.stems) {
    let L = s.bus ? s.bus.L : null, R = s.bus ? s.bus.R : null;
    if (s.proc) { const r = periodic(N, L, R, s.proc); L = r.L; R = r.R; perErr = Math.max(perErr, r.err); }
    if (eq.length) { const r = periodic(N, L, R, eqProc); L = r.L; R = r.R; perErr = Math.max(perErr, r.err); }
    const pre = keepPreShave ? { L: Float64Array.from(L), R: Float64Array.from(R) } : null;
    // aparador de picos so deste instrumento (ataques), antes da mixagem
    const shave = s.peak !== undefined ? limitCircular(L, R, Math.pow(10, s.peak / 20), 220, 0.12) : null;
    for (let i = 0; i < N; i++) {
      const l = L[i] * s.gain, r = R[i] * s.gain;
      dry.L[i] += l; dry.R[i] += r;
      revIn.L[i] += l * s.rev; revIn.R[i] += r * s.rev;
      echoIn.L[i] += l * s.echo; echoIn.R[i] += r * s.echo;
    }
    stemStats.push({ name: s.name, lufs: loudness([L, R]).integrated, peak: samplePeakDb([L, R]), shave });
    stems.push({ name: s.name, L: pre ? pre.L : L, R: pre ? pre.R : R, peak: s.peak, send: [s.rev, s.echo] });
    s.bus = null;
  }
  if (piece.echo) {
    const e = periodic(N, echoIn.L, echoIn.R, piece.echo);
    perErr = Math.max(perErr, e.err);
    for (let i = 0; i < N; i++) { dry.L[i] += e.L[i]; dry.R[i] += e.R[i]; revIn.L[i] += e.L[i] * piece.echoToRev; revIn.R[i] += e.R[i] * piece.echoToRev; }
    stemStats.push({ name: 'eco', lufs: loudness([e.L, e.R]).integrated, peak: samplePeakDb([e.L, e.R]) });
    stems.push({ name: 'eco', L: e.L, R: e.R });
  }
  const w = periodic(N, revIn.L, revIn.R, piece.reverb);
  perErr = Math.max(perErr, w.err);
  stemStats.push({ name: 'reverb', lufs: loudness([w.L, w.R]).integrated, peak: samplePeakDb([w.L, w.R]) });
  stems.push({ name: 'reverb', L: w.L, R: w.R });
  for (let i = 0; i < N; i++) { dry.L[i] += w.L[i]; dry.R[i] += w.R[i]; }
  // master: passa-altas contra subsonicos (a equalizacao ja foi aplicada por instrumento)
  const hp = periodic(N, dry.L, dry.R, () => {
    const f = pair('hp', piece.master.hp, 0.7);
    return (l, r, i, o) => { o[0] = f[0].run(l); o[1] = f[1].run(r); };
  });
  perErr = Math.max(perErr, hp.err);
  return { L: hp.L, R: hp.R, perErr, stemStats, stems };
}

/** Ganho -> saturacao suave -> limitador circular (10 ms a frente, 0,6 s de recuperacao); itera ate bater o alvo. */
function master(L, R, drive) {
  const N = L.length;
  const pre = loudness([L, R]).integrated;
  let g = Math.pow(10, (TARGET_LUFS - pre) / 20), out, lim, lu;
  for (let it = 0; it < 8; it++) {
    const oL = new Float64Array(N), oR = new Float64Array(N);
    for (let i = 0; i < N; i++) { oL[i] = Math.tanh(drive * g * L[i]) / drive; oR[i] = Math.tanh(drive * g * R[i]) / drive; }
    lim = limitCircular(oL, oR, CEILING, 441, 0.6);
    lu = loudness([oL, oR]).integrated;
    out = { L: oL, R: oR };
    if (Math.abs(lu - TARGET_LUFS) < 0.01) break;
    g *= Math.pow(10, (TARGET_LUFS - lu) / 20);
  }
  return { ...out, gainDb: 20 * Math.log10(g), preLufs: pre, lufs: lu, limiter: lim };
}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function main() {
  const dry = process.argv.includes('--dry');
  const encode = !dry && !process.argv.includes('--no-encode');
  const diag = process.argv.includes('--diag'), dumpStems = process.argv.includes('--stems');
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : null;
  const manifest = {
    generator: 'scripts/audio/compose.mjs',
    description: 'Trilhas de fundo originais das paginas de projeto; o site toca de loopStart a loopEnd (segundos no arquivo decodificado).',
    sampleRate: SR, channels: 2, bitrateKbps: KBPS, marginSeconds: MARGIN,
    reference: { file: REFERENCE.file, lufs: REFERENCE.lufs, targetLufs: TARGET_LUFS, wavCeilingDbfs: CEILING_DB, note: 'loudness BS.1770-4 do arquivo decodificado no Chrome, mono tocado nos dois canais' },
    tracks: { ...(old ? old.tracks : {}) },
  };
  for (const [uid, make] of [['filmes-hd-online-gratis', filmes], ['veil', veil]]) {
    if (only.length && !only.includes(uid)) continue;
    const t0 = Date.now();
    const piece = make();
    const { loop } = piece, N = loop.N, Ms = Math.round(MARGIN * SR);
    const mix = render(piece, dumpStems);
    const m = master(mix.L, mix.R, piece.master.drive);
    const q = quantize16(m.L, m.R, piece.seed);
    const loopWav = path.join(CACHE, `${piece.uid}-loop.wav`), encWav = path.join(CACHE, `${piece.uid}-encode.wav`);
    writePcm16(loopWav, q);
    const enc = new Int16Array((N + 2 * Ms) * 2);
    enc.set(q.subarray((N - Ms) * 2), 0);
    enc.set(q, Ms * 2);
    enc.set(q.subarray(0, Ms * 2), (N + Ms) * 2);
    writePcm16(encWav, enc);
    const mp3 = path.join(OUT_DIR, `${piece.uid}.mp3`);
    if (encode) console.log(transcode(encWav, mp3, KBPS));
    const rate = eventRate(piece.events, loop, piece.sections);
    console.log(`\n== ${piece.uid}: P = ${loop.P} s (${loop.bars} compassos ${piece.meta.meter} a ${loop.bpm} bpm), ${N} amostras, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    for (const s of mix.stemStats) console.log(`   ${s.name.padEnd(30)} ${(s.lufs + m.gainDb).toFixed(1).padStart(6)} LUFS no mix  pico ${(s.peak + m.gainDb).toFixed(1)} dBFS${s.shave ? `  aparador ${JSON.stringify(s.shave)}` : ''}`);
    console.log(`   mix ${m.preLufs.toFixed(2)} LUFS -> ganho ${m.gainDb.toFixed(2)} dB -> ${m.lufs.toFixed(2)} LUFS, pico ${samplePeakDb([m.L, m.R]).toFixed(2)} dBFS, limitador ${JSON.stringify(m.limiter)}`);
    console.log(`   ataques da partitura: ${rate.overall}/s ${JSON.stringify(rate.bySection)}`);
    if (diag) {
      const ev = [...m.limiter.events].sort((a, b) => b[1] - a[1]).slice(0, 12);
      console.log('   limitador (maiores reducoes, compasso:tempo):', ev.map(([i, gr]) => { const b = (i / SR) / loop.barSec; return `${Math.floor(b) + 1}:${(((b % 1) * loop.beatsPerBar) + 1).toFixed(2)} ${gr.toFixed(1)}dB`; }).join(', '));
      console.log('   curto prazo por compasso:', shortTermPerBar(m.L, m.R, loop.bars).join(' '));
      console.log('   1/3 oit. (dB rel.):', JSON.stringify(thirdOctave(m.L, m.R)));
      console.log(`   LP 300 Hz ${loudness([webAudioLowpass(m.L, 300), webAudioLowpass(m.R, 300)]).integrated.toFixed(2)} LUFS, LP 10 kHz ${loudness([webAudioLowpass(m.L, 1e4), webAudioLowpass(m.R, 1e4)]).integrated.toFixed(2)}, HP 200 Hz (alto-falante pequeno) ${smallSpeakerLufs(m.L, m.R).toFixed(2)}, corr L/R ${lrCorrelation(m.L, m.R).toFixed(3)}`);
    }
    if (dumpStems) {
      // instrumentos ja equalizados, ANTES do aparador (eco e reverb como sairam), sem o ganho do master
      fs.mkdirSync(STEMS_DIR, { recursive: true });
      const info = { gainDb: m.gainDb, drive: piece.master.drive, hp: piece.master.hp, stems: [] };
      for (const s of [...mix.stems, { name: 'mix', L: m.L, R: m.R }]) {
        const f = new Float32Array(N * 2), file = `${piece.uid}--${s.name.replace(/[^a-z0-9]+/gi, '_')}.f32`;
        for (let i = 0; i < N; i++) { f[2 * i] = s.L[i]; f[2 * i + 1] = s.R[i]; }
        fs.writeFileSync(path.join(STEMS_DIR, file), Buffer.from(f.buffer));
        info.stems.push({ name: s.name, file, peak: s.peak, send: s.send });
      }
      fs.writeFileSync(path.join(STEMS_DIR, `${piece.uid}.json`), JSON.stringify(info, null, 1));
    }
    console.log(`   periodicidade: maior diferenca entre a 2a e a 3a passada dos efeitos = ${mix.perErr.toExponential(2)}`);
    console.log(`   WAV ${path.relative(ROOT, loopWav)} sha256 ${sha256(loopWav).slice(0, 16)}`);
    if (dry) continue;
    const prev = manifest.tracks[piece.uid];
    const encSha = sha256(encWav);
    // os campos do MP3 so valem se ele foi codificado a partir deste WAV
    const mp3Fresh = encode || (prev && prev.encodedFromWavSha256 === encSha);
    const mp3Sha = mp3Fresh && fs.existsSync(mp3) ? sha256(mp3) : null;
    manifest.tracks[piece.uid] = {
      title: piece.title,
      src: `/assets/sounds/projects/${piece.uid}.mp3`,
      periodSeconds: loop.P, marginSeconds: MARGIN, loopStart: MARGIN, loopEnd: MARGIN + loop.P,
      loopStartSample: Ms, loopEndSample: Ms + N, fileSeconds: loop.P + 2 * MARGIN,
      ...piece.meta,
      scoreEventsPerSecond: rate.overall, scoreEventsPerSecondBySection: rate.bySection,
      wav: {
        lufs: +m.lufs.toFixed(2), samplePeakDbfs: +samplePeakDb([m.L, m.R]).toFixed(2), sha256: sha256(loopWav),
        masterLimiterMaxGainReductionDb: m.limiter.maxGainReductionDb, masterLimiterTimeAbove05dBPercent: m.limiter.timeAbove05dB,
      },
      encodedFromWavSha256: mp3Sha ? encSha : null,
      mp3Sha256: mp3Sha,
      ...(mp3Sha && prev && prev.decoded && prev.mp3Sha256 === mp3Sha ? { decoded: prev.decoded } : {}),
    };
  }
  if (!dry) fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
}

main();
