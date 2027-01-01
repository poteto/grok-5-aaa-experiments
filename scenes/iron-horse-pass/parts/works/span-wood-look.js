//
//
import { woodAsset } from './span-wood-api.js';
import { jointKey } from './chasm-bridge-data.js';
import { MAT } from './kit.js';
import * as G from './span-wood-map.js';

const CAP = globalThis.WOOD_CAPTURE;
const RAW = CAP ? null : await woodAsset('span-wood-c.bin');
let DATA = null;
if (RAW) {
  const buf = RAW.buffer.slice(RAW.byteOffset, RAW.byteOffset + RAW.byteLength),
    H = new Uint32Array(buf, 0, 4);
  if (H[0] === 0x57475243) {
    async function __decImg(b, w, h) {
      const ty =
        b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
      const im = await createImageBitmap(new Blob([b], { type: ty }), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      im.close();
      return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
    }
    async function __decTiled(b, live, ca, cols, tw, th, w, h) {
      const out = new Uint8Array(w * h * 4);
      for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
      if (!live.length) return out;
      const px = await __decImg(b, tw, th);
      live.forEach((c, idx) => {
        const ox = (idx % cols) * w,
          oy = ((idx / cols) | 0) * h;
        for (let y = 0; y < h; y++) {
          const src = ((oy + y) * tw + ox) * 4,
            dst = y * w * 4 + c;
          for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
        }
      });
      return out;
    }
    async function __decSplit(rgbB, aB, ca, w, h) {
      if (aB) {
        const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
        for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
        return r;
      }
      const r = await __decImg(rgbB, w, h);
      if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
      return r;
    }
    const ml = H[1],
      m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, ml)));
    if (m.rows === G.GROWS) {
      const rOff = 8 + ml,
        aOff = rOff + m.rLen;
      const [rBuf, atlas] = await Promise.all([
        new Response(
          new Blob([new Uint8Array(buf, rOff, m.rLen)]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
        __decTiled(new Uint8Array(buf, aOff, m.aLen), m.live, m.ca, m.cols, m.tw, m.th, 1024, m.rows),
      ]);
      const dv = new DataView(rBuf),
        U = new Uint8Array(rBuf),
        map = new Map();
      for (let i = 0; i < m.n; i++) {
        const o = i * (4 + m.rec);
        map.set(dv.getUint32(o, true), U.subarray(o + 4, o + 4 + m.rec));
      }
      DATA = { map, atlas };
    }
  } else if (H[0] === G.GMAGIC && H[1] === G.GROWS) {
    const n = H[2],
      rec = H[3],
      dv = new DataView(buf),
      U = new Uint8Array(buf),
      map = new Map();
    for (let i = 0; i < n; i++) {
      const o = 16 + i * (4 + rec);
      map.set(dv.getUint32(o, true), U.subarray(o + 4, o + 4 + rec));
    }
    DATA = { map, atlas: U.subarray(16 + n * (4 + rec)) };
  }
}

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const lum = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;

export const OPTS = {};

//
//
const GEN = [
  { c: [0.147, 0.125, 0.117], g: [0.161, 0.161, 0.17], s: 0.66, a: 1 }, //
  { c: [0.066, 0.055, 0.051], g: [0.076, 0.071, 0.072], s: 0.45, a: 0.9 }, //
  { c: [0.112, 0.088, 0.08], g: [0.12, 0.106, 0.104], s: 0.4, a: 0.9 }, //
  { c: [0.23, 0.186, 0.16], g: [0.224, 0.2, 0.186], s: 0.4, a: 0.8 }, //
];

//
const TAN = { c: [0.205, 0.152, 0.116], g: [0.2, 0.162, 0.134], s: 0.35 };

/*                                                                                                  */
export function woodBuild(K, site) {
  if (!DATA) return;
  const crews = [];
  for (const p of K.W.parts) {
    if (p.mat !== MAT.WOOD || !p.role || p.of || p.s < K.T0 - 45 || p.s > K.T0 + 50) continue;
    const rec = DATA.map.get(jointKey(p)),
      gen = rec ? Math.round((rec[1] / 255) * 4) : 0;
    if (gen) crews.push([p.c, gen]);
  }
  for (const p of K.W.parts) {
    if (p.mat !== MAT.WOOD || !p.role || p.of) continue;
    if (p.woodTag === 'repair') {
      let best = 1e9,
        gen = 2;
      for (const [c, g] of crews) {
        const d = Math.hypot(c[0] - p.c[0], c[1] - p.c[1], c[2] - p.c[2]);
        if (d < best) {
          best = d;
          gen = g;
        }
      }
      //
      if (best < 6 || p.onto) p.woodGen = best < 6 ? Math.max(gen, 2) : 2;
      else {
        p.woodTag = undefined;
        p.era = undefined;
      }
    } else if (p.era === 'mend') p.era = 'main';
  }
}

export function woodBegin(ctx) {
  if (CAP) {
    CAP.ctx = ctx;
    return { extraRows: 0 };
  }
  return { extraRows: DATA ? G.GROWS : 0, hit: 0, miss: 0 };
}

function field(row, s, d, ch) {
  const x = Math.max(0, Math.min(G.GW - 1, (((s - G.GS0) / G.GSL) * G.GW) | 0)),
    y = Math.max(0, Math.min(G.GH - 1, (((d - G.GD0) / G.GDL) * G.GH) | 0));
  return DATA.atlas[((row + y) * 1024 + x) * 4 + ch] / 255;
}

export function woodMember(m, r) {
  if (CAP) {
    const A = m.ctx.A;
    CAP.list.push({ ...m, open: A[m.strip(0, 8)] / 255 });
    return;
  }
  if (!DATA || m.line) return;
  const { p, src, w } = m,
    A = m.ctx.A,
    [r1, r2, r3, r4] = m.r;
  const rec = DATA.map.get(jointKey(src.woodHost || src));
  rec ? m.st.hit++ : m.st.miss++;
  const g = (i, row, ch) => (rec ? rec[i] / 255 : field(row, w.s, -w.up, ch));
  let gen = rec ? Math.round((rec[1] / 255) * 4) : 0,
    years = rec ? (rec[0] / 255) * 60 : 48;
  if (src.woodGen && !gen) {
    gen = src.woodGen;
    years = [48, 26, 15, 8][gen];
  }
  if (src.eraK === 'mend' && !gen) src.eraK = 'main';
  const damp = g(3, G.GA, 1),
    soot = g(4, G.GA, 2),
    run = g(5, G.GA, 0),
    alg = g(6, G.GA, 3),
    moss = g(7, G.GB, 0),
    spray = g(8, G.GB, 1),
    bl = g(9, G.GB, 2),
    decay = rec ? rec[10] / 255 : 0.5,
    fed = rec ? rec[11] / 255 : 0;
  const grown = gen ? 1 - Math.exp(-years / 10) : 1;
  const P = GEN[gen];
  //
  const base =
    m.k /
    Math.exp(
      (m.chord ? 0.07 : m.lam ? 0.1 : m.free ? 0.2 : mix(0.2, 0.1, m.ord / 2)) *
        m.z *
        (m.rib || w.s <= m.ctx.K.T1 ? 1 : 0.75),
    );
  let k = Math.pow(Math.min(1.8, Math.max(0.45, base / (1 - 0.3 * r.damp))), 0.8);
  if (m.own && !m.rib) k *= 0.95;
  //
  if (gen) k = mix(m.own ? 1.2 : 1.0, k, 0.15);
  const spread = m.chord ? 0.06 : m.lam ? 0.07 : gen ? 0.07 : m.own ? 0.22 : m.ord >= 2 ? 0.13 : 0.18;
  k *= Math.exp(spread * m.z + (m.lam || gen ? 0 : 1.2 * m.lot));
  if (m.rib) k *= 1.2;
  if (!gen) k *= m.own ? 1.0 + 0.22 * bl : 0.95 + 0.42 * bl;
  if (gen === 3 && !m.own) k *= 1.25;
  if (gen === 1 && m.own) k *= 1.1;
  if (gen === 2 && !m.own) k *= 1.7;
  //
  const top = gen ? (m.own ? 1.3 : 1.8) : m.own ? 1.22 : m.rib ? 1.85 : 1.3;
  if (k > top) k = top + (k - top) * 0.25;
  const hue = (r2 - 0.5) * (m.lam ? 0.04 : 0.1) + (m.lam || gen ? 0 : 0.05 * m.camp);
  const Q = gen === 3 && !m.own ? TAN : P;
  r.core = [Q.c[0] * k * (1 + hue * 0.5), Q.c[1] * k, Q.c[2] * k * (1 - hue * 0.7)];
  const gk = gen ? k : mix(1, k, 0.85);
  r.grey = [Q.g[0] * gk * (1 + hue * 0.35), Q.g[1] * gk, Q.g[2] * gk * (1 - hue * 0.5)];
  let sv = Q.s + (bl - 0.6) * (gen ? 0.3 : 0.6) + (r3 - 0.5) * (m.lam ? 0.1 : 0.25);
  if (src.arc) sv += (0.5 - src.arc[2]) * 0.3;
  r.silver = Math.max(0.05, Math.min(1.1, sv));
  r.age = P.a;
  if (!gen && m.kind !== 4 && !m.lam && (decay > 0.6 || r4 < 0.4)) r.board = 32 + Math.floor(r1 * 16);
  if (gen >= 2) r.board = Math.floor(r1 * 32);
  r.years = years;
  r.wear = sat(gen ? 0.35 + 0.6 * grown : 0.65 + 0.35 * Math.max(decay, r4 * 0.8));
  r.damp = sat(damp);
  r.zk = 0;
  r.soot = sat(soot * grown * (0.8 + 0.4 * r1));
  r.run = run;
  r.noRun = 1;
  r.stOff = 0;
  r.growth = sat(Math.max(alg * 0.8, moss) * grown);
  r.repair = gen ? 1 : 0;
  r.spray = sat(spray);
  r.spare = gen / 4 + (Math.hypot(m.ds, m.stand) < 0.45 ? 0.1 : 0) + (w.l < -0.5 ? 0.05 : 0);
  if (!m.lam && m.kind !== 4) r.gap = r.gap * (gen ? 0.7 : 1.5);
  //
  for (let f = 0; f < 4; f++) {
    const ny = m.faceN[f][2],
      fk = ny > 0.5 ? 1.25 : ny < -0.5 ? 0.9 : 1 + 0.1 * -m.faceN[f][0];
    let dm0 = 0;
    for (let t = 0; t < 16; t++) dm0 += A[m.strip(f, t) + 1] / 16;
    for (let t = 0; t < 16; t++) {
      const o = m.strip(f, t);
      A[o + 1] = dm0 + (A[o + 1] - dm0) * 0.2;
      const dm = rec && !src.woodGen ? rec[28 + t] / 255 : damp;
      A[o + 2] = 255 * sat(dm * fk + Math.max(0, A[o + 2] / 255 - 0.5) * 0.3);
    }
  }
  for (let t = 0; t < 16; t++) {
    const o = m.cast(t);
    A[o + 2] = rec && !src.woodGen ? rec[12 + t] : 255 * run;
    A[o + 3] = 255 * 0.45 * sat(fed);
  }
  m.st.cast = m.st.cast || new Map();
  m.st.cast.set(p, m.cast(0));
}

let CTX = null;
export function woodEnd(ctx) {
  if (!DATA) return;
  ctx.A.set(DATA.atlas, ctx.extra0 * 4096);
  CTX = ctx;
  //
  for (const p of ctx.members)
    if (p.wood?.repair && !p.onto && !p.of) {
      p.wood.repair0 = p.wood.repair;
      p.wood.repair = 0.4;
      if (p.woodTag === 'repair') p.woodTag = 'aged';
    }
  if (globalThis.process?.env?.WOOD_DEBUG) console.log('wood-c', ctx.st.hit, ctx.st.miss);
}

/*                                                         */
export function woodShape(W, K) {
  for (const p of W.parts)
    if (p.wood && p.wood.repair0 !== undefined) {
      p.wood.repair = p.wood.repair0;
      delete p.wood.repair0;
    }
  //
  if (CTX?.st.cast)
    for (const [p, o] of CTX.st.cast)
      if (p.shapeT && p.tpl === p.shapeT && p.shapeI?.[0] >>> 24 > 0)
        for (let t = 0; t < 16; t++) CTX.A[o + t * 4 + 3] += 128;
  CTX = null;
}

export const SHAPE_OPTS = { style: 'gorge', k: 0.9, repairs: 0.6, far: 0.8 };
