import { EXTRA, FAMILIES } from '../../grown/look.js';
import { SKIN, growSkin } from './skin.js';
export const RS = 256,
  SLOPE = 2.5;

export const LAYERS = [
  ['knob', 0.36, 0.05, 0.3],
  ['honey', 0.3, 0.03, 0.17],
  ['cups', 0.28, 0.03, 0.2],
  ['brain', 0.24, 0.025, 0.14],
  ['lobo', 0.28, 0.05, 0.17],
  ['scale', 0.17, 0.04, 0.12],
  ['wart', 0.15, 0.05, 0.13],
  ['tuft', 0.7, 0.04, 0.5],
  ['lamina', 0.36, 0.025, 0.24],
  ['nodule', 0.42, 0.04, 0.32],
  ['dead', 0.5, 0.045, 0.35],
  ['ridge', 0.32, 0.03, 0.2],
];
const NBASE = LAYERS.length;
for (const l of EXTRA) LAYERS.push([l.fam + '/' + l.name, l.tile, l.depth, LAYERS[l.like || 0][3]]);
export const SKIN0 = LAYERS.length;
const MORE = [...EXTRA, ...SKIN];
for (const l of SKIN) LAYERS.push(['skin/' + l.name, l.tile, l.depth, LAYERS[l.like || 0][3]]);
export const LIKE = LAYERS.map((l, i) => (i < NBASE ? i : MORE[i - NBASE].like || 0));
const NL = LAYERS.length;

export async function fetchRelief() {
  const res = await fetch(new URL('../../../../assets/materials/coral-relief.bin', import.meta.url));
  if (!res.ok) throw new Error('coral relief: ' + res.status);
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const A = RS * RS;
  for (let p = 0; p < raw.length; p += A)
    for (let y = 0; y < RS; y++)
      for (let x = 0; x < RS; x++) {
        const k = p + y * RS + x,
          l = x ? raw[k - 1] : y ? raw[k - RS] : 0,
          u = y ? raw[k - RS] : l,
          ul = x && y ? raw[k - RS - 1] : u;
        raw[k] = raw[k] + Math.min(Math.max(l, u), Math.max(Math.min(l, u), l + u - ul));
      }
  if (!EXTRA.length) return raw;
  const all = new Uint8Array(NL * A * 2);
  all.set(raw);
  let at = NBASE * A * 2;
  for (const [fam, m] of FAMILIES) {
    const n = (m.LAYERS || []).length;
    if (!n) continue;
    const r2 = await fetch(new URL(`../../../../assets/grown/${fam}.bin`, import.meta.url));
    if (!r2.ok) throw new Error('coral relief ' + fam + ': ' + r2.status);
    all.set(
      new Uint8Array(await new Response(r2.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).subarray(
        0,
        n * A * 2,
      ),
      at,
    );
    at += n * A * 2;
  }
  all.set(growSkin(), at);
  return all;
}

function blur(src, r) {
  const n = RS,
    m = n - 1,
    inv = 1 / (2 * r + 1);
  let a = Float32Array.from(src),
    b = new Float32Array(n * n);
  for (let k = 0; k < 4; k++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + (x & m)];
      for (let x = 0; x < n; x++) {
        b[x * n + y] = s * inv;
        s += a[o + ((x + r + 1) & m)] - a[o + ((x - r) & m)];
      }
    }
    const t = a;
    a = b;
    b = t;
  }
  return a;
}

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

const CAL = {
  knob: [0.42, 0.15, 0.38],
  honey: [0.34, 0.15, 0.2],
  cups: [0.33, 0.16, 0.22],
  brain: [0.38, 0.15, 0.33],
  lobo: [0.38, 0.18, 0.3],
  scale: [0.28, 0.12, 0.28],
  wart: [0.3, 0.15, 0.12],
  tuft: [0.5, 0.15, 0.55],
  lamina: [0.34, 0.14, 0.4],
  nodule: [0.34, 0.15, 0.5],
  dead: [0.3, 0.17, 0.43],
  ridge: [0.38, 0.17, 0.45],
};
for (const l of EXTRA) CAL[l.fam + '/' + l.name] = l.cal || CAL[LAYERS[l.like || 0][0]];
for (const l of SKIN) CAL['skin/' + l.name] = l.cal;
function fit(ta, base, name, tile) {
  const n = RS,
    S = n * n,
    b = 2 ** Math.max(1, Math.min(4, Math.round(Math.log2(0.006 / (tile / n)))));
  let g = 0,
    m = 0,
    q = 0,
    k = 0,
    c = 0;
  for (let y = 0; y < n; y += b)
    for (let x = 0; x < n; x += b) {
      let sg = 0,
        sh = 0,
        sk = 0;
      for (let j = 0; j < b; j++)
        for (let i = 0; i < b; i++) {
          const o = base + ((y + j) * n + x + i) * 4;
          sg += ta[o];
          sh += ta[o + 2];
          sk += ta[o + 3];
        }
      const w = 255 * b * b;
      g += Math.abs((sg / w - 0.5) * 2 * SLOPE);
      m += sh / w;
      q += (sh / w) ** 2;
      k += sk / w;
      c++;
    }
  const [tg, ts, tm] = CAL[name],
    sd = Math.sqrt(Math.max(1e-4, q / c - (m / c) ** 2));
  const kg = Math.min(5, tg / (g / c || 1)),
    ks = Math.min(2, ts / sd),
    km = k / c,
    off = (tm - km) * 0.7;
  const lg = new Uint8Array(256),
    lh = new Uint8Array(256),
    lm = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    lg[i] = u8(0.5 + (v - 0.5) * kg);
    lh[i] = u8(0.5 + (v - m / c) * ks);
    lm[i] = u8(off > 0 ? off + v * (1 - off) : v * (1 + off / Math.max(km, 0.01)));
  }
  for (let o = base; o < base + S * 4; o += 4) {
    ta[o] = lg[ta[o]];
    ta[o + 1] = lg[ta[o + 1]];
    ta[o + 2] = lh[ta[o + 2]];
    ta[o + 3] = lm[ta[o + 3]];
  }
}

export function deriveRelief({ raw, from }) {
  const n = RS,
    m = n - 1,
    S = n * n,
    cnt = raw.length / (S * 2);
  const ta = new Uint8Array(S * 4 * cnt),
    means = [];
  const H = new Float32Array(S);
  const DIRS = 8,
    STEPS = [1, 2, 4, 6, 9, 13];
  const offs = [];
  for (let d = 0; d < DIRS; d++) {
    const an = (d / DIRS) * Math.PI * 2 + 0.2;
    offs.push([
      Math.cos(an),
      Math.sin(an),
      STEPS.map((s) => [Math.round(Math.cos(an) * s), Math.round(Math.sin(an) * s), 1 / s]),
    ]);
  }
  for (let l = 0; l < cnt; l++) {
    const ho = l * 2 * S,
      mo = ho + S,
      base = l * S * 4;
    const depth = LAYERS[l + from][2] * n;
    let mh = 0,
      mk = 0;
    for (let i = 0; i < S; i++) {
      H[i] = raw[ho + i] / 255;
      mh += H[i];
      mk += raw[mo + i];
    }
    const gam = Math.log(0.5) / Math.log(mh / S),
      lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) lut[i] = u8(Math.pow(i / 255, gam));
    for (let i = 0; i < S; i++) H[i] = lut[raw[ho + i]] / 255;
    const top = blur(H, 6);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          o = base + i * 4;
        const gx = (H[y * n + ((x + 1) & m)] - H[y * n + ((x - 1) & m)]) * 0.3 * depth,
          gy = (H[((y + 1) & m) * n + x] - H[((y - 1) & m) * n + x]) * 0.3 * depth;
        ta[o] = u8(0.5 + gx / (2 * SLOPE));
        ta[o + 1] = u8(0.5 + gy / (2 * SLOPE));
        ta[o + 3] = raw[mo + i];
      }
    const V = new Float32Array(S);
    let mv = 0;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const h0 = H[y * n + x] * depth;
        let occ = 0;
        for (let d = 0; d < DIRS; d++) {
          const st = offs[d][2];
          let mx = 0;
          for (let s = 0; s < 6; s++) {
            const q = st[s],
              t = (H[((y + q[1]) & m) * n + ((x + q[0]) & m)] * depth - h0) * q[2];
            if (t > mx) mx = t;
          }
          occ += (mx * mx) / (1 + mx * mx);
        }
        V[y * n + x] = 1 - occ / DIRS;
        mv += V[y * n + x];
      }
    const mu = mv / S;
    let sd = 0;
    for (let i = 0; i < S; i++) sd += (V[i] - mu) ** 2;
    const ks = Math.min(4, 0.2 / Math.sqrt(sd / S + 1e-6));
    for (let i = 0; i < S; i++)
      ta[base + i * 4 + 2] = u8(0.5 + (H[i] - 0.5) * 0.55 + (H[i] - top[i]) * 0.25 + (V[i] - mu) * ks * 0.5);
    fit(ta, base, LAYERS[l + from][0], LAYERS[l + from][1]);
    means.push([mh / S, mk / S / 255, mu]);
  }
  return { a: chain(ta, cnt), means };
}

function chain(src, cnt) {
  const out = [src];
  let s = RS,
    cur = src;
  while (s > 1) {
    const h = s >> 1,
      nx = new Uint8Array(h * h * 4 * cnt);
    for (let l = 0; l < cnt; l++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++) {
          const a = ((l * s + y * 2) * s + x * 2) * 4,
            b = a + s * 4,
            o = ((l * h + y) * h + x) * 4;
          for (let c = 0; c < 4; c++) nx[o + c] = (cur[a + c] + cur[a + 4 + c] + cur[b + c] + cur[b + 4 + c] + 2) >> 2;
        }
    out.push(nx);
    cur = nx;
    s = h;
  }
  return out;
}
export const NLAYERS = NL;
