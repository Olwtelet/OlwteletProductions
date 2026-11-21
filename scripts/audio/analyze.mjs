// Analise das trilhas de fundo, medida no MP3 DECODIFICADO pelo Chrome (o que o navegador toca).
//
//   node scripts/audio/analyze.mjs           referencias + trilhas novas + audicoes + atualiza tracks.json
//   node scripts/audio/analyze.mjs --refs    so as referencias (project/other/grid)
//
// Mede: loudness integrada ITU-R BS.1770-4 (ponderacao K + gating absoluto -70 LUFS e relativo -10 LU), tambem
// atraves do passa-baixa de 10 kHz do site, do de 300 Hz do modal de contato e de um passa-altas de 200 Hz que
// imita alto-falante pequeno; pico de amostra; LRA (EBU 3342); loudness de curto prazo por compasso (e o passo
// do ultimo compasso para o primeiro); balanco espectral em bandas largas e em 1/3 de oitava; costura do loop
// (loopEnd -> loopStart) contra o sinal continuo, em janelas de 50 ms e de 3 ms; varredura de cliques; e distincao
// entre as duas pecas (perfil de classes de altura, densidade de ataques com gate de nivel e pela partitura,
// centroide espectral, andamento). Um arquivo mono e medido como o site o toca: o mesmo sinal nos dois canais.
// A audicao <uid>-audition.wav e o MP3 decodificado tocado em loop (1a geracao); o -audition.mp3 e uma
// recodificacao dela, so por conveniencia: para julgar qualidade, ouca o WAV.
//
// As funcoes de DSP sao exportadas (compose.mjs usa a mesma loudness para normalizar).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const CACHE = path.join(ROOT, '.cache', 'audio');
export const SR = 44100;

// ---------------------------------------------------------------- filtros
function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const v = x[n];
    const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = o; y[n] = o;
  }
  return y;
}

/** Ponderacao K (BS.1770-4), coeficientes calculados para qualquer taxa (mesma formulacao do libebur128). */
export function kWeight(x, sr = SR) {
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s = biquad(x, (Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  return biquad(s, 1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
}

/** BiquadFilterNode 'lowpass' da Web Audio (Q em dB, padrao 1), mesma formula da especificacao. */
export function webAudioLowpass(x, f, qDb = 1, sr = SR) {
  const w0 = (2 * Math.PI * f) / sr, c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.pow(10, qDb / 20));
  const a0 = 1 + alpha;
  return biquad(x, (1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0);
}

/** Passa-altas de 2a ordem (Butterworth, Q 0,707). */
export function highpass(x, f, sr = SR) {
  const w0 = (2 * Math.PI * f) / sr, c = Math.cos(w0), al = Math.sin(w0) / Math.SQRT2, a0 = 1 + al;
  return biquad(x, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0);
}

// ---------------------------------------------------------------- loudness
const db = (p) => (p > 0 ? 10 * Math.log10(p) : -Infinity);

/** channels: arrays (L, R). Retorna integrada, LRA, curto prazo min/max, momentanea max. */
export function loudness(channels, sr = SR) {
  const k = channels.map((c) => kWeight(c, sr));
  const n = k[0].length;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const c of k) s += c[i] * c[i];
    cum[i + 1] = cum[i] + s;
  }
  const meanSq = (a, len) => (cum[a + len] - cum[a]) / len;
  const gated = (len, hop, relDb) => {
    const z = [];
    for (let a = 0; a + len <= n; a += hop) z.push(meanSq(a, len));
    const abs = z.filter((v) => -0.691 + db(v) > -70);
    if (!abs.length) return { value: -Infinity, z, kept: [] };
    const rel = -0.691 + db(abs.reduce((p, v) => p + v, 0) / abs.length) + relDb;
    const kept = abs.filter((v) => -0.691 + db(v) > rel);
    return { value: -0.691 + db(kept.reduce((p, v) => p + v, 0) / kept.length), z, kept };
  };
  const I = gated(Math.round(0.4 * sr), Math.round(0.1 * sr), -10);
  const st = gated(Math.round(3 * sr), Math.round(0.1 * sr), -20);
  const stL = st.kept.map((v) => -0.691 + db(v)).sort((a, b) => a - b);
  const pct = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
  const stAll = st.z.map((v) => -0.691 + db(v));
  return {
    integrated: I.value,
    lra: stL.length ? pct(stL, 0.95) - pct(stL, 0.1) : 0,
    shortTermMin: Math.min(...stAll),
    shortTermMax: Math.max(...stAll),
    momentaryMax: Math.max(...I.z.map((v) => -0.691 + db(v))),
  };
}

export function samplePeakDb(channels) {
  let m = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; }
  return 20 * Math.log10(m);
}

/**
 * Loudness de curto prazo (janela de 3 s, ponderacao K) centrada no meio de cada compasso de um loop exato
 * (L, R = um periodo; a janela da a volta no fim). Devolve LUFS por compasso.
 */
export function shortTermPerBar(L, R, bars, sr = SR) {
  const n = L.length, ext = (x) => { const h = Math.round(1.5 * sr), y = new Float64Array(n + 2 * h); for (let i = 0; i < y.length; i++) y[i] = x[(((i - h) % n) + n) % n]; return y; };
  const h = Math.round(1.5 * sr), kl = kWeight(ext(L), sr), kr = kWeight(ext(R), sr), out = [];
  for (let b = 0; b < bars; b++) {
    const mid = h + Math.round(((b + 0.5) * n) / bars);
    let s = 0;
    for (let i = mid - h; i < mid + h; i++) s += kl[i] * kl[i] + kr[i] * kr[i];
    out.push(+(-0.691 + 10 * Math.log10(s / (2 * h))).toFixed(1));
  }
  return out;
}

/** Correlacao L/R (1 = mono). */
export function lrCorrelation(L, R) {
  let lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < L.length; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
  return lr / Math.sqrt(ll * rr);
}

/** Aproximacao de alto-falante pequeno (notebook, celular): passa-altas de 4a ordem em 200 Hz antes da loudness. */
export function smallSpeakerLufs(L, R, sr = SR) {
  return loudness([highpass(highpass(L, 200, sr), 200, sr), highpass(highpass(R, 200, sr), 200, sr)], sr).integrated;
}

// ---------------------------------------------------------------- FFT
const fftCache = new Map();
function fftTables(n) {
  let t = fftCache.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    const win = new Float64Array(n);
    for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    t = { cos, sin, rev, win };
    fftCache.set(n, t);
  }
  return t;
}
function fft(re, im) {
  const n = re.length, { cos, sin, rev } = fftTables(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let s = 0; s < n; s += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step], wi = sin[k * step];
        const a = s + k, b = a + half;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
/** Espectro de potencia por quadro (janela de Hann). Chama cb(frameIndex, power Float64Array(n/2+1)). */
function stft(x, n, hop, cb) {
  const { win } = fftTables(n);
  const re = new Float64Array(n), im = new Float64Array(n), p = new Float64Array(n / 2 + 1);
  let f = 0;
  for (let a = 0; a + n <= x.length; a += hop, f++) {
    for (let i = 0; i < n; i++) { re[i] = x[a + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let i = 0; i <= n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
    cb(f, p);
  }
  return f;
}

// ---------------------------------------------------------------- descritores
const BANDS = [[20, 60, 'sub 20-60'], [60, 250, 'grave 60-250'], [250, 1000, 'medio-grave 250-1k'], [1000, 4000, 'medio 1k-4k'], [4000, 10000, 'agudo 4k-10k'], [10000, 22050, 'ar >10k']];
const PC = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function corr(a, b) {
  const ma = a.reduce((s, v) => s + v, 0) / a.length, mb = b.reduce((s, v) => s + v, 0) / b.length;
  let n = 0, da = 0, dbb = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; dbb += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * dbb);
}
export function cosine(a, b) {
  let n = 0, da = 0, dbb = 0;
  for (let i = 0; i < a.length; i++) { n += a[i] * b[i]; da += a[i] * a[i]; dbb += b[i] * b[i]; }
  return n / Math.sqrt(da * dbb);
}

const THIRD_OCTAVES = [31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500];
/** Espectro medio em bandas de 1/3 de oitava do canal medio, em dB relativos a energia total. */
export function thirdOctave(L, R, sr = SR) {
  const n = 8192, acc = new Float64Array(n / 2 + 1), mid = new Float64Array(L.length);
  for (let i = 0; i < L.length; i++) mid[i] = 0.5 * (L[i] + R[i]);
  stft(mid, n, 4096, (f, p) => { for (let i = 0; i < p.length; i++) acc[i] += p[i]; });
  const e = THIRD_OCTAVES.map((fc) => {
    const lo = fc / Math.pow(2, 1 / 6), hi = fc * Math.pow(2, 1 / 6);
    let s = 0;
    for (let i = 1; i < acc.length; i++) { const f = (i * sr) / n; if (f >= lo && f < hi) s += acc[i]; }
    return s;
  });
  const tot = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(THIRD_OCTAVES.map((fc, i) => [fc, +(10 * Math.log10(e[i] / tot + 1e-30)).toFixed(1)]));
}

/** Piso do gate do fluxo de ataques, em dB abaixo da raia mais forte do trecho (ajustavel por quem importa). */
export const GATE = { db: 40 };
export function describe(L, R, sr = SR) {
  const n = L.length;
  const mid = new Float64Array(n), side = new Float64Array(n);
  for (let i = 0; i < n; i++) { mid[i] = 0.5 * (L[i] + R[i]); side[i] = 0.5 * (L[i] - R[i]); }
  let em = 0, es = 0;
  for (let i = 0; i < n; i++) { em += mid[i] * mid[i]; es += side[i] * side[i]; }

  // bandas + centroide (quadros de 8192)
  const N1 = 8192, bandE = new Float64Array(BANDS.length);
  let cNum = 0, cDen = 0;
  const frameCent = [];
  stft(mid, N1, 4096, (f, p) => {
    let num = 0, den = 0, numA = 0, denA = 0;
    for (let i = 1; i <= N1 / 2; i++) {
      const fr = (i * sr) / N1, a = Math.sqrt(p[i]);
      num += fr * p[i]; den += p[i]; numA += fr * a; denA += a;
      for (let b = 0; b < BANDS.length; b++) if (fr >= BANDS[b][0] && fr < BANDS[b][1]) { bandE[b] += p[i]; break; }
    }
    cNum += num; cDen += den; // ponderado pela energia do quadro (dominado pelo grave)
    if (den > 1e-6) frameCent.push(numA / denA); // centroide de magnitude do quadro (brilho percebido)
  });
  frameCent.sort((a, b) => a - b);
  const tot = bandE.reduce((s, v) => s + v, 0);
  const bands = Object.fromEntries(BANDS.map((b, i) => [b[2], +(10 * Math.log10(bandE[i] / tot)).toFixed(1)]));

  // perfil de classes de altura (picos espectrais 80-2500 Hz, quadros de 16384)
  const N2 = 16384, chroma = new Float64Array(12);
  stft(mid, N2, 4096, (f, p) => {
    for (let i = 2; i < N2 / 2 - 1; i++) {
      if (p[i] <= p[i - 1] || p[i] < p[i + 1]) continue;
      const a = Math.log(p[i - 1] + 1e-30), b = Math.log(p[i] + 1e-30), c = Math.log(p[i + 1] + 1e-30);
      const d = (0.5 * (a - c)) / (a - 2 * b + c || 1e-12);
      const fr = ((i + d) * sr) / N2;
      if (fr < 80 || fr > 2500) continue;
      const m = 69 + 12 * Math.log2(fr / 440);
      chroma[((Math.round(m) % 12) + 12) % 12] += Math.sqrt(p[i]);
    }
  });
  const cmax = Math.max(...chroma);
  const chromaN = Array.from(chroma, (v) => +(v / cmax).toFixed(3));
  let best = { r: -2, key: '' };
  for (let t = 0; t < 12; t++) {
    const maj = KS_MAJ.map((_, i) => KS_MAJ[(i - t + 12) % 12]), min = KS_MIN.map((_, i) => KS_MIN[(i - t + 12) % 12]);
    const rM = corr(chromaN, maj), rm = corr(chromaN, min);
    if (rM > best.r) best = { r: rM, key: `${PC[t]} maior` };
    if (rm > best.r) best = { r: rm, key: `${PC[t]} menor` };
  }
  const topPcs = chromaN.map((v, i) => [PC[i], v]).sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => e[0]);

  // ataques: fluxo espectral (log) a 10 ms. Com gate: cada raia fica presa a um piso fixo, GATE.db (40 dB) abaixo da raia
  // mais forte do trecho inteiro (um piso que acompanhasse cada quadro subiria e desceria com o proprio ruido e
  // criaria fluxo falso). Assim um ruido dezenas de dB abaixo da musica (chiado, estalos de vinil) nao conta como
  // ataque. Sem gate: a medida antiga.
  const N3 = 2048, hop3 = 441, mags = [];
  let globalMax = 0;
  stft(mid, N3, hop3, (f, p) => {
    const m = new Float32Array(N3 / 2 + 1);
    let mx = 0;
    for (let i = 0; i <= N3 / 2; i++) { m[i] = Math.sqrt(p[i]); if (m[i] > mx) mx = m[i]; }
    if (mx > globalMax) globalMax = mx;
    mags.push([m, mx]);
  });
  const fluxOf = (gate) => {
    const flux = [];
    let prev = null;
    for (const [m] of mags) {
      const floor = gate ? globalMax * 10 ** (-GATE.db / 20) : 0;
      const v = new Float64Array(m.length);
      for (let i = 0; i < m.length; i++) v[i] = Math.log1p(10 * Math.max(m[i], floor));
      let s = 0;
      if (prev) for (let i = 4; i <= 372; i++) { const d = v[i] - prev[i]; if (d > 0) s += d; } // ~86 Hz - 8 kHz
      flux.push(s); prev = v;
    }
    return flux;
  };
  const countOnsets = (flux) => {
    const fmean = flux.reduce((s, v) => s + v, 0) / flux.length;
    const fstd = Math.sqrt(flux.reduce((s, v) => s + (v - fmean) ** 2, 0) / flux.length);
    let onsets = 0;
    for (let i = 5; i < flux.length - 5; i++) {
      let loc = 0, cnt = 0, isMax = true;
      for (let j = Math.max(0, i - 50); j < Math.min(flux.length, i + 50); j++) { loc += flux[j]; cnt++; }
      for (let j = i - 5; j <= i + 5; j++) if (flux[j] > flux[i]) isMax = false;
      if (isMax && flux[i] > loc / cnt + 1.0 * fstd) { onsets++; i += 5; }
    }
    return { onsets, fmean };
  };
  const flux = fluxOf(true), ungated = countOnsets(fluxOf(false));
  const { onsets, fmean } = countOnsets(flux);
  const dur = n / sr;
  // andamento: autocorrelacao do fluxo (40-200 bpm)
  const fz = flux.map((v) => v - fmean), fps = sr / hop3;
  const ac = [];
  for (let lag = Math.round((fps * 60) / 200); lag <= Math.round((fps * 60) / 40); lag++) {
    let s = 0;
    for (let i = 0; i + lag < fz.length; i++) s += fz[i] * fz[i + lag];
    ac.push([lag, s]);
  }
  ac.sort((a, b) => b[1] - a[1]);
  const tempos = [];
  for (const [lag] of ac) {
    const bpm = (60 * fps) / lag;
    if (tempos.every((t) => Math.abs(t - bpm) / t > 0.06)) tempos.push(+bpm.toFixed(1));
    if (tempos.length === 3) break;
  }

  return {
    seconds: +dur.toFixed(2),
    bands,
    thirdOctaveRelDb: thirdOctave(L, R, sr),
    centroidHz: Math.round(cNum / cDen),
    brightnessHz: Math.round(frameCent[frameCent.length >> 1]),
    stereoSideToMidDb: +(10 * Math.log10(es / em)).toFixed(1),
    lrCorrelation: +lrCorrelation(L, R).toFixed(3),
    chroma: Object.fromEntries(PC.map((p, i) => [p, chromaN[i]])),
    topPitchClasses: topPcs,
    keyEstimate: `${best.key} (r=${best.r.toFixed(2)})`,
    onsetsPerSecond: +(onsets / dur).toFixed(2),
    onsetsPerSecondUngated: +(ungated.onsets / dur).toFixed(2),
    tempoCandidatesBpm: tempos,
  };
}

// ---------------------------------------------------------------- costura do loop
/** x: canais decodificados; ls/le: indices de loopStart/loopEnd. */
export function seamCheck(chans, ls, le, sr = SR) {
  const w = Math.round(0.05 * sr), per = le - ls;
  const out = { loopStartSample: ls, loopEndSample: le, channels: [] };
  for (const x of chans) {
    // salto de amostra na costura vs. o resto do loop
    const jump = Math.abs(x[ls] - x[le - 1]);
    const natural = Math.abs(x[le] - x[le - 1]);
    const d = new Float64Array(per - 1);
    for (let i = ls + 1; i < le; i++) d[i - ls - 1] = Math.abs(x[i] - x[i - 1]);
    const ds = Float64Array.from(d).sort();
    const p999 = ds[Math.floor(0.999 * (ds.length - 1))], dmax = ds[ds.length - 1];
    // diferenca RMS (50 ms) entre o que toca depois do salto (x[ls+k]) e a continuacao verdadeira (x[le+k]),
    // comparada com a mesma diferenca em outras janelas onde o arquivo repete o mesmo trecho do loop (pre/pos-roll)
    const rmsDiff = (a, b) => { let s = 0, e = 0; for (let k = 0; k < w; k++) { s += (x[a + k] - x[b + k]) ** 2; e += x[b + k] ** 2; } return [Math.sqrt(s / w), Math.sqrt(e / w)]; };
    const [seamDiff, seamRms] = rmsDiff(ls, le);
    const others = [];
    for (let a = Math.round(0.1 * sr); a + per + w < x.length && a < 2 * ls - Math.round(0.1 * sr); a += w) {
      if (Math.abs(a - ls) < w) continue;
      others.push(rmsDiff(a, a + per)[0]);
    }
    others.sort((a, b) => a - b);
    // energia de alta frequencia (2a diferenca) numa janela de 50 ms centrada na costura: reproducao em loop
    // contra o sinal continuo no MESMO instante musical (o pos-roll); um clique faria a razao subir bem acima de 1.
    // O percentil diz onde a costura cai entre todas as janelas do loop (alto quando ha um ataque no tempo 1).
    const hw = w >> 1;
    const hf = (get, c) => { let s = 0; for (let k = -hw; k < hw; k++) { const v = get(c + k + 1) - 2 * get(c + k) + get(c + k - 1); s += v * v; } return Math.sqrt(s / (2 * hw)); };
    const looped = (i) => (i < le ? x[i] : x[i - per]);
    const seamHf = hf(looped, le), contHf = hf((i) => x[i], le);
    const hfs = [];
    for (let c = ls + w; c < le - w; c += Math.round(w / 2)) hfs.push(hf((i) => x[i], c));
    hfs.sort((a, b) => a - b);
    const rank = hfs.findIndex((v) => v >= seamHf);
    // teste fino: energia acima de 4 kHz (passa-altas de 4a ordem) numa janela de 3 ms exatamente na juncao do
    // fluxo em loop [... x[le-W..le) | x[ls..ls+W) ...], contra o sinal continuo no mesmo instante e contra a
    // distribuicao das janelas de 3 ms nos 300 ms em volta. Um clique de costura aparece aqui mesmo se for curto.
    const W = Math.round(0.3 * sr), w3 = Math.round(0.003 * sr);
    const seg = (get) => { const y = new Float64Array(2 * W); for (let k = 0; k < 2 * W; k++) y[k] = get(k - W); return highpass(highpass(y, 4000, sr), 4000, sr); };
    const hfL = seg((k) => (k < 0 ? x[le + k] : x[ls + k])), hfC = seg((k) => x[le + k]);
    const r3 = (y, a) => { let s = 0; for (let k = a; k < a + w3; k++) s += y[k] * y[k]; return Math.sqrt(s / w3); };
    const at = W - (w3 >> 1), nb = [];
    for (let a = Math.round(0.02 * sr); a + w3 < 2 * W - Math.round(0.02 * sr); a += w3) if (Math.abs(a - at) >= w3) nb.push(r3(hfC, a));
    nb.sort((a, b) => a - b);
    const fineLooped = r3(hfL, at), fineCont = r3(hfC, at);
    out.channels.push({
      seamJump: +jump.toExponential(3),
      naturalStepAtSameSpot: +natural.toExponential(3),
      loopStepP999: +p999.toExponential(3),
      loopStepMax: +dmax.toExponential(3),
      seamDiffRmsDbRelSignal: seamDiff > 0 ? +(20 * Math.log10(seamDiff / seamRms)).toFixed(1) : 'identico ao continuo',
      seamDiffRms: +seamDiff.toExponential(3),
      otherWindowsDiffRmsMedian: +others[others.length >> 1].toExponential(3),
      otherWindowsDiffRmsMax: +others[others.length - 1].toExponential(3),
      seamHfRms: +seamHf.toExponential(3),
      continuousHfRmsSameSpot: +contHf.toExponential(3),
      seamHfRatio: +(seamHf / contHf).toFixed(3),
      loopHfRmsMedian: +hfs[hfs.length >> 1].toExponential(3),
      seamHfPercentile: +(100 * (rank < 0 ? 1 : rank / hfs.length)).toFixed(1),
      fine3msHfLooped: +fineLooped.toExponential(3),
      fine3msHfContinuous: +fineCont.toExponential(3),
      fine3msHfRatio: +(fineLooped / (fineCont || 1e-12)).toFixed(3),
      fine3msHfNeighbourMedian: +nb[nb.length >> 1].toExponential(3),
      fine3msHfNeighbourMax: +nb[nb.length - 1].toExponential(3),
    });
  }
  const c = out.channels;
  // regra: salto <= p99,9 dos passos do loop; diferenca RMS na costura <= a maior das outras janelas (ruido do
  // codec); HF de 50 ms e de 3 ms na juncao no maximo 25% acima do continuo e abaixo do maximo da vizinhanca.
  out.pass = c.every((ch) => ch.seamJump <= ch.loopStepP999 && ch.seamDiffRms <= ch.otherWindowsDiffRmsMax && ch.seamHfRatio < 1.25 &&
    ch.fine3msHfRatio < 1.25 && ch.fine3msHfLooped <= ch.fine3msHfNeighbourMax);
  return out;
}

/** Varredura de cliques num periodo do loop: janelas de 2 ms acima de 5 kHz contra a mediana local de 200 ms. */
export function clickScan(L, R, sr = SR) {
  const w = Math.round(0.002 * sr), hf = [L, R].map((c) => highpass(highpass(c, 5000, sr), 5000, sr));
  const n = Math.floor(L.length / w), e = new Float64Array(n), ev = [];
  for (let k = 0; k < n; k++) { let s = 0; for (const c of hf) for (let i = k * w; i < (k + 1) * w; i++) s += c[i] * c[i]; e[k] = Math.sqrt(s / (2 * w)); }
  for (let k = 50; k < n - 50; k++) {
    const loc = Array.from(e.subarray(k - 50, k + 50)).sort((a, b) => a - b)[50];
    if (e[k] > 6 * loc && e[k] > 3e-4) ev.push([+((k * w) / sr).toFixed(2), +(e[k] / loc).toFixed(1)]);
  }
  return { count: ev.length, worst: ev.sort((a, b) => b[1] - a[1]).slice(0, 6) };
}

// ---------------------------------------------------------------- WAV e MP3
export function readWav(file) {
  const b = fs.readFileSync(file);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + size);
    o += 8 + size + (size & 1);
  }
  const n = data.length / 2 / fmt.ch, ch = [];
  for (let c = 0; c < fmt.ch; c++) {
    const a = new Float64Array(n);
    for (let i = 0; i < n; i++) a[i] = data.readInt16LE((i * fmt.ch + c) * 2) / 32768;
    ch.push(a);
  }
  return { sr: fmt.sr, channels: ch };
}

/** Quantiza para PCM 16 bits estereo intercalado, com dither TPDF de semente fixa (deterministico). */
export function quantize16(L, R, seed = 12345) {
  const n = L.length, q = new Int16Array(n * 2);
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++) {
    q[2 * i] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767 + rnd() - rnd())));
    q[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767 + rnd() - rnd())));
  }
  return q;
}

/** Grava PCM 16 bits estereo intercalado (Int16Array) como WAV. */
export function writePcm16(file, q, sr = SR) {
  const bytes = q.length * 2, head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(sr, 24);
  head.writeUInt32LE(sr * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40);
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(q.buffer, q.byteOffset, bytes)]));
}

export function writeWav16(file, L, R, sr = SR, seed = 12345) {
  writePcm16(file, quantize16(L, R, seed), sr);
}

const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/**
 * WAV -> MP3 com transcode-mp3.ps1. O MediaTranscoder as vezes perde os ultimos quadros (cerca de 1 vez em 4);
 * as saidas completas sao identicas byte a byte. Por isso codifica de novo ate o MAIOR resultado aparecer duas vezes.
 */
export function transcode(wav, mp3, kbps = 128) {
  const seen = [];
  for (let k = 0; k < 8; k++) {
    const tmp = `${mp3}.try${k}`;
    const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'transcode-mp3.ps1'), '-In', wav, '-Out', tmp, '-Kbps', String(kbps)], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`transcode failed: ${r.stderr || r.stdout}`);
    const b = fs.readFileSync(tmp);
    seen.push({ tmp, size: b.length, hash: createHash('sha256').update(b).digest('hex') });
    const max = Math.max(...seen.map((s) => s.size));
    const best = seen.filter((s) => s.size === max);
    if (best.length >= 2 && best.every((s) => s.hash === best[0].hash)) {
      fs.copyFileSync(best[0].tmp, mp3);
      for (const s of seen) fs.rmSync(s.tmp, { force: true });
      return `ok ${path.relative(ROOT, mp3)} ${max} bytes (${seen.length} tentativas, ${seen.filter((s) => s.size < max).length} truncadas)`;
    }
  }
  throw new Error(`transcode instavel para ${wav}: ${seen.map((s) => s.size).join(', ')}`);
}

/** Decodifica cada MP3 com decodeAudioData do Chrome (Playwright, canal 'chrome', headless). */
export async function decodeInChrome(files) {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const out = [];
  try {
    const page = await browser.newPage();
    for (const file of files) {
      const b64 = fs.readFileSync(file).toString('base64');
      const info = await page.evaluate(async (b64) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const ctx = new OfflineAudioContext(2, 1, 44100);
        const buf = await ctx.decodeAudioData(bytes.buffer);
        window.__ch = [];
        for (let c = 0; c < buf.numberOfChannels; c++) window.__ch.push(buf.getChannelData(c).slice());
        return { sampleRate: buf.sampleRate, length: buf.length, channels: buf.numberOfChannels };
      }, b64);
      const chans = [];
      const CH = 1 << 19;
      for (let c = 0; c < info.channels; c++) {
        const a = new Float64Array(info.length);
        for (let o = 0; o < info.length; o += CH) {
          const s = await page.evaluate(([c, o, n]) => {
            const v = window.__ch[c].subarray(o, o + n), u = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
            let t = '';
            for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
            return btoa(t);
          }, [c, o, CH]);
          const bb = Buffer.from(s, 'base64');
          const f = new Float32Array(bb.buffer, bb.byteOffset, bb.byteLength / 4);
          a.set(f, o);
        }
        chans.push(a);
      }
      out.push({ file, ...info, chans });
    }
  } finally {
    await browser.close();
  }
  return out;
}

/** Atraso do codec: desvio (amostras) que melhor alinha o decodificado com o WAV de origem. */
function codecDelay(dec, src) {
  const a = Math.round(2.5 * SR), len = Math.round(1.5 * SR);
  let best = [0, -Infinity];
  for (let lag = -200; lag <= 3000; lag++) {
    let s = 0;
    for (let i = a; i < a + len; i += 2) s += dec[i + lag] * src[i];
    if (s > best[1]) best = [lag, s];
  }
  return best[0];
}

// ---------------------------------------------------------------- relatorio
function measure(d) {
  const st = d.channels === 1 ? [d.chans[0], d.chans[0]] : d.chans.slice(0, 2);
  const lu = loudness(st);
  const lp10 = loudness(st.map((c) => webAudioLowpass(c, 10000)));
  const lp300 = loudness(st.map((c) => webAudioLowpass(c, 300)));
  return {
    file: path.relative(ROOT, d.file).replace(/\\/g, '/'),
    bytes: fs.statSync(d.file).size,
    channels: d.channels,
    seconds: +(d.length / d.sampleRate).toFixed(3),
    lufs: +lu.integrated.toFixed(2),
    lufsMonoCountedOnce: d.channels === 1 ? +loudness([d.chans[0]]).integrated.toFixed(2) : undefined,
    lufsThroughSite10kLowpass: +lp10.integrated.toFixed(2),
    lufsThroughModal300Lowpass: +lp300.integrated.toFixed(2),
    lufsSmallSpeakerProxy: +smallSpeakerLufs(st[0], st[1]).toFixed(2),
    samplePeakDbfs: +samplePeakDb(st).toFixed(2),
    lra: +lu.lra.toFixed(1),
    shortTermMinMax: [+lu.shortTermMin.toFixed(1), +lu.shortTermMax.toFixed(1)],
    momentaryMax: +lu.momentaryMax.toFixed(1),
    describe: describe(st[0], st[1]),
  };
}

async function main() {
  const refsOnly = process.argv.includes('--refs');
  const refs = ['project', 'other', 'grid'].map((n) => path.join(ROOT, 'public', 'assets', 'sounds', `${n}.mp3`));
  const manifestPath = path.join(HERE, 'tracks.json');
  const manifest = !refsOnly && fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
  const tracks = manifest ? Object.entries(manifest.tracks) : [];
  const files = [...refs, ...tracks.map(([, t]) => path.join(ROOT, 'public', t.src))];
  const decoded = await decodeInChrome(files);
  const report = { references: {}, tracks: {} };
  for (const d of decoded.slice(0, refs.length)) report.references[path.basename(d.file, '.mp3')] = measure(d);

  for (const [i, [uid, t]] of tracks.entries()) {
    const d = decoded[refs.length + i];
    const m = measure(d);
    const ls = Math.round(t.loopStart * SR), le = Math.round(t.loopEnd * SR);
    // as medidas de loudness/espectro valem para UM periodo do loop, como o site o toca
    const per = d.chans.map((c) => c.subarray(ls, le));
    const lu = loudness(per);
    m.lufs = +lu.integrated.toFixed(2);
    m.lufsThroughSite10kLowpass = +loudness(per.map((c) => webAudioLowpass(c, 10000))).integrated.toFixed(2);
    m.lufsThroughModal300Lowpass = +loudness(per.map((c) => webAudioLowpass(c, 300))).integrated.toFixed(2);
    m.lufsSmallSpeakerProxy = +smallSpeakerLufs(per[0], per[1]).toFixed(2);
    m.samplePeakDbfs = +samplePeakDb(per).toFixed(2);
    m.samplePeakWholeFileDbfs = +samplePeakDb(d.chans).toFixed(2);
    m.lra = +lu.lra.toFixed(1);
    m.shortTermMinMax = [+lu.shortTermMin.toFixed(1), +lu.shortTermMax.toFixed(1)];
    m.describe = describe(per[0], per[1]);
    // loudness de curto prazo por compasso; o passo na costura e do ultimo compasso para o primeiro
    m.shortTermPerBar = shortTermPerBar(per[0], per[1], t.bars);
    const stb = m.shortTermPerBar;
    m.seamLoudnessStepLu = +(stb[0] - stb[stb.length - 1]).toFixed(1);
    m.largestBarToBarStepLu = +Math.max(...stb.map((v, k) => Math.abs(v - stb[(k + stb.length - 1) % stb.length]))).toFixed(1);
    m.clicks = clickScan(per[0], per[1]);
    m.seam = seamCheck(d.chans, ls, le);
    // o arquivo decodificado precisa conter M s antes de loopStart e M s depois de loopEnd
    const Ms = Math.round(t.marginSeconds * SR);
    m.rolls = { preRollSeconds: +(ls / SR).toFixed(4), postRollSeconds: +((d.length - le) / SR).toFixed(4), complete: ls >= Ms && d.length - le >= Ms - 1 };
    const encWav = path.join(CACHE, `${uid}-encode.wav`);
    if (fs.existsSync(encWav)) {
      const src = readWav(encWav).channels;
      m.codecDelaySamples = codecDelay(d.chans[0], src[0]);
    }
    // audicao: o loop tocado como o site o toca (loopStart..loopEnd) 2,5 vezes -> a costura soa duas vezes
    const P = le - ls, n = Math.round(2.5 * P), fade = 2 * SR;
    const A = d.chans.map((c) => {
      const o = new Float64Array(n);
      for (let k = 0; k < n; k++) o[k] = c[ls + (k % P)] * (k > n - fade ? (n - k) / fade : 1);
      return o;
    });
    const aw = path.join(CACHE, `${uid}-audition.wav`);
    writeWav16(aw, A[0], A[1]);
    transcode(aw, path.join(CACHE, `${uid}-audition.mp3`));
    m.audition = path.relative(ROOT, path.join(CACHE, `${uid}-audition.mp3`)).replace(/\\/g, '/');
    report.tracks[uid] = m;
  }

  const uids = Object.keys(report.tracks);
  if (uids.length === 2) {
    const [a, b] = uids.map((u) => report.tracks[u].describe);
    report.distinctness = {
      chromaCosine: +cosine(Object.values(a.chroma), Object.values(b.chroma)).toFixed(3),
      chromaCorrelation: +corr(Object.values(a.chroma), Object.values(b.chroma)).toFixed(3),
      brightnessHz: [a.brightnessHz, b.brightnessHz],
      keyEstimates: [a.keyEstimate, b.keyEstimate],
      topPitchClasses: [a.topPitchClasses, b.topPitchClasses],
      onsetsPerSecondGated: [a.onsetsPerSecond, b.onsetsPerSecond],
      onsetsPerSecondUngated: [a.onsetsPerSecondUngated, b.onsetsPerSecondUngated],
      scoreEventsPerSecond: uids.map((u) => manifest.tracks[u].scoreEventsPerSecond),
      scoreEventsPerSecondBySection: uids.map((u) => manifest.tracks[u].scoreEventsPerSecondBySection),
      centroidHz: [a.centroidHz, b.centroidHz],
      tempoCandidatesBpm: [a.tempoCandidatesBpm, b.tempoCandidatesBpm],
      scoreTempoAndMeter: uids.map((u) => `${manifest.tracks[u].bpm} bpm ${manifest.tracks[u].meter}`),
      bandProfileCorrelation: +corr(Object.values(a.bands), Object.values(b.bands)).toFixed(3),
      thirdOctaveProfileCorrelation: +corr(Object.values(a.thirdOctaveRelDb), Object.values(b.thirdOctaveRelDb)).toFixed(3),
      lrCorrelation: [a.lrCorrelation, b.lrCorrelation],
      lra: uids.map((u) => report.tracks[u].lra),
      loudnessDifferenceLu: +Math.abs(report.tracks[uids[0]].lufs - report.tracks[uids[1]].lufs).toFixed(2),
    };
  }

  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, 'analysis.json'), JSON.stringify(report, null, 2));
  if (manifest) {
    for (const uid of uids) {
      const m = report.tracks[uid];
      manifest.tracks[uid].decoded = {
        lufs: m.lufs, samplePeakDbfs: m.samplePeakDbfs, samplePeakWholeFileDbfs: m.samplePeakWholeFileDbfs,
        lufsThroughSite10kLowpass: m.lufsThroughSite10kLowpass, lufsThroughModal300Lowpass: m.lufsThroughModal300Lowpass,
        lufsSmallSpeakerProxy: m.lufsSmallSpeakerProxy, lra: m.lra, seamLoudnessStepLu: m.seamLoudnessStepLu,
        bytes: m.bytes, seconds: m.seconds, codecDelaySamples: m.codecDelaySamples, seamPass: m.seam.pass,
        clicksInLoop: m.clicks.count, rollsComplete: m.rolls.complete, mp3Sha256: sha(path.join(ROOT, 'public', manifest.tracks[uid].src)),
      };
    }
    manifest.reference.decoded = Object.fromEntries(Object.entries(report.references).map(([k, r]) => [k, { lufs: r.lufs, samplePeakDbfs: r.samplePeakDbfs, lufsSmallSpeakerProxy: r.lufsSmallSpeakerProxy }]));
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }

  // resumo
  const line = (k, m) => `${k.padEnd(24)} ${String(m.lufs).padStart(7)} LUFS  pico ${String(m.samplePeakDbfs).padStart(6)} dBFS  LP10k ${m.lufsThroughSite10kLowpass}  LP300 ${m.lufsThroughModal300Lowpass}  HP200 ${m.lufsSmallSpeakerProxy}  LRA ${m.lra}  ${m.seconds}s ${m.bytes}B ch${m.channels}`;
  console.log('== referencias (decodificadas no Chrome, mono tocado nos dois canais)');
  for (const [k, m] of Object.entries(report.references)) console.log(line(k, m), m.lufsMonoCountedOnce !== undefined ? `(mono contado 1x: ${m.lufsMonoCountedOnce})` : '');
  if (uids.length) console.log('== trilhas novas (um periodo do loop, decodificado)');
  for (const uid of uids) {
    const m = report.tracks[uid];
    console.log(line(uid, m));
    console.log('   bandas', JSON.stringify(m.describe.bands), 'centroide', m.describe.centroidHz, 'Hz, brilho', m.describe.brightnessHz, 'Hz, S/M', m.describe.stereoSideToMidDb, 'dB');
    console.log('   1/3 oit.', JSON.stringify(m.describe.thirdOctaveRelDb), 'corr L/R', m.describe.lrCorrelation);
    console.log('   tonalidade', m.describe.keyEstimate, 'classes', m.describe.topPitchClasses.join(' '), '| ataques/s', m.describe.onsetsPerSecond, `(sem gate ${m.describe.onsetsPerSecondUngated})`, '| bpm', m.describe.tempoCandidatesBpm.join(', '));
    console.log('   curto prazo por compasso', m.shortTermPerBar.join(' '), '| passo na costura', m.seamLoudnessStepLu, 'LU, maior passo', m.largestBarToBarStepLu, 'LU | cliques', m.clicks.count);
    const s = m.seam.channels.map((c) => `salto ${c.seamJump} (p99.9 ${c.loopStepP999}) dif ${c.seamDiffRmsDbRelSignal} dB (outras max ${c.otherWindowsDiffRmsMax} / costura ${c.seamDiffRms}) HF50ms loop/continuo ${c.seamHfRatio} (pct ${c.seamHfPercentile}) HF3ms ${c.fine3msHfRatio} (${c.fine3msHfLooped} viz. mediana ${c.fine3msHfNeighbourMedian} max ${c.fine3msHfNeighbourMax})`);
    console.log('   costura', m.seam.pass ? 'OK' : 'FALHA', '| atraso codec', m.codecDelaySamples, '| pre/pos-roll', m.rolls.preRollSeconds, m.rolls.postRollSeconds, m.rolls.complete ? 'completos' : 'INCOMPLETOS', '\n    L', s[0], '\n    R', s[1]);
  }
  if (report.distinctness) console.log('== distincao', JSON.stringify(report.distinctness));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
