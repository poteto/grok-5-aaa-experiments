import '../../../join-share/files.js';

import { strength } from './strength.js';
import { MIX, mixOf } from './mix.js';
import { INDEX } from './index-data.js';
import { ORG, rgb9e5, dec8, C8, hash } from './pack.js';
import { TRACE, FILTER, SHADE, NCAP, NLAMP } from './wgsl.js';
import { giKnob } from './knob.js';
import { GI_ENV_WGSL } from '../hook.js';
export const ON = strength() > 0;
const clampW = (w) => Math.min(4, Math.max(0.25, w));

const PIPES = new WeakMap();
const pipes = (device, gpu) => {
  let p = PIPES.get(device);
  if (!p) {
    p = Promise.all([gpu.pipe(TRACE, 'giInATrace'), gpu.pipe(FILTER, 'giInAFilter')]);
    p.catch(() => {});
    PIPES.set(device, p);
  }
  return p;
};
export function giShade(code, device, gpu) {
  if (!ON) return code;
  if (device) pipes(device, gpu);
  const rep = (a, b, must = true) => {
    if (!code.includes(a)) {
      if (must) throw new Error('gi in-a: no ' + a);
      return;
    }
    code = code.replace(a, () => b);
  };
  rep('var env = Rc.rgb;\n  if (clean) {', 'var env = Rc.rgb;\n  ' + SHADE + 'if (clean) {');
  rep('for (var i = 0; i < aoN; i++) {', 'for (var i = 0; i < select(aoN, 0, ltF.rig[0].x > 0.5); i++) {');
  rep('@compute @workgroup_size(8, 8) fn shade_(', GI_ENV_WGSL + '\n@compute @workgroup_size(8, 8) fn shade_(');
  rep(
    'fn fnEnv(g0: G, env: vec3f) -> vec3f {',
    'fn fnEnv(g0: G, env: vec3f) -> vec3f { if (ltF.rig[0].x > 0.5) { return env; }',
    false,
  );
  rep('hkOut(px, col, sh, ao);', 'if (ltF.rig[0].x > 0.5) { col *= ltF.rig[1].rgb; } hkOut(px, col, sh, ao);');
  return code;
}

const fetchBin = async (id) => {
  const r = await fetch(new URL(`./data/${id}.bin`, import.meta.url));
  if (!r.ok) throw new Error('gi in-a: missing bake ' + id);
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  return b;
};

const load = async (id) => {
  const raw = await fetchBin(id),
    X = { ...INDEX[id], id },
    m = mixOf(id),
    G = gains(X, m);
  return { id, X, m, G, B: build(X, raw, G) };
};
const AHEAD = ON ? Object.fromEntries(Object.keys(INDEX).map((id) => [id, load(id).catch((e) => e)])) : {};
function gains(X, m) {
  const M = MIX[X.id],
    W = m.weights,
    sun = X.sun * M.sunStrength,
    wb = m.wb || [1, 1, 1];
  const ks = sun * clampW(W.sun),
    ke = m.earth.strength * clampW(W.earth),
    kp = clampW(W.practical),
    kf = clampW(W.flood),
    sc = [1, 1, 1];
  return {
    bs: m.bsat ?? 1,
    ks,
    ke,
    kc: m.earth.color,
    kp,
    kf,
    s: sc.map((v) => v * ks),
    e: m.earth.color.map((v) => v * ke),
    p: X.tint[0].map((v) => v * kp),
    f: X.tint[1].map((v) => v * kf),
    sun: sc.map((v) => v * sun),
    wb: wb.map((v) => v * m.exposure),
  };
}
function build(X, raw, G) {
  const np = X.dim[0] * X.dim[1] * X.dim[2],
    N = X.cells,
    NF = np * 6;
  let cap = 1024;
  while (cap < N * 1.6) cap *= 2;
  const pOff = 16 + cap * 4,
    vOff = pOff + Math.ceil(NF / 4) * 4,
    D = new Uint32Array(vOff + Math.ceil((np * 3) / 4) * 4),
    F = new Float32Array(D.buffer),
    P = new Float32Array(NF * 3);
  F.set([...ORG, X.fine, X.coarse], 0);
  D.set([cap - 1, pOff, vOff], 5);
  F.set([...X.po, X.pcs], 8);
  D.set(X.dim, 12);
  const T = X.top.map(dec8),
    { ks, ke, kc, kp, kf, p, f, bs } = G;
  let r, g, b;
  const mix = (o, st, i) => {
    const ls = T[0][raw[o + i]] * ks,
      le = T[1][raw[o + st + i]] * ke,
      lp = T[2][raw[o + 2 * st + i]],
      lf = T[3][raw[o + 3 * st + i]],
      l = ls + le;
    const cr = Math.max(0.3, 1 + (C8[raw[o + 4 * st + i]] - 1) * bs),
      cb = Math.max(0.3, 1 + (C8[raw[o + 5 * st + i]] - 1) * bs),
      cg = Math.max(0, (1 - 0.2126 * cr - 0.0722 * cb) / 0.7152),
      sh = l > 0 ? le / l : 0;
    r = l * cr * (1 + (kc[0] - 1) * sh) + lp * p[0] + lf * f[0];
    g = l * cg * (1 + (kc[1] - 1) * sh) + lp * p[1] + lf * f[1];
    b = l * cb * (1 + (kc[2] - 1) * sh) + lp * p[2] + lf * f[2];
    return rgb9e5(r, g, b);
  };
  const at = (k, i) => raw[k * N + i],
    sg = (v) => (v > 127 ? v - 256 : v) / 127,
    n3 = [0, 0, 0];
  let key = 0;
  for (let i = 0; i < N; i++) {
    key = (key + ((at(0, i) | (at(1, i) << 8) | (at(2, i) << 16) | (at(3, i) << 24)) >>> 0)) >>> 0;
    let h = hash(key) & (cap - 1),
      n = 0;
    while (D[16 + h * 4]) {
      h = (h + 1) & (cap - 1);
      n++;
    }
    if (n >= 24) continue;
    const d = 16 + h * 4,
      fc = (key - 1) & 7,
      ax = fc >> 1,
      u = sg(at(14, i)),
      v = sg(at(15, i));
    n3[ax] = Math.sqrt(Math.max(0.05, 1 - u * u - v * v)) * (fc & 1 ? -1 : 1);
    n3[(ax + 1) % 3] = u;
    n3[(ax + 2) % 3] = v;
    D[d] = key;
    D[d + 1] = mix(4 * N, N, i);
    D[d + 2] = (at(10, i) | (at(11, i) << 8) | (at(12, i) << 16) | (at(13, i) << 24)) >>> 0;
    D[d + 3] =
      (Math.round(n3[0] * 127) & 255) |
      ((Math.round(n3[1] * 127) & 255) << 8) |
      ((Math.round(n3[2] * 127) & 255) << 16);
  }
  for (let i = 0; i < NF; i++) {
    D[pOff + i] = mix(N * 16, NF, i);
    P[i * 3] = r;
    P[i * 3 + 1] = g;
    P[i * 3 + 2] = b;
  }
  const v0 = N * 16 + NF * 6,
    LV = new Uint8Array(D.buffer, vOff * 4, np * 12);
  for (let k = 0; k < 12; k++) for (let i = 0; i < np; i++) LV[i * 12 + k] = raw[v0 + k * np + i];
  const lamps = MIX[X.id].lamps.map((l) => {
    const w = l[12] === 2 ? kp : kf;
    return [l[0], l[1], l[2], l[3], l[4] * w, l[5] * w, l[6] * w, l[7], l[8], l[9], l[10], l[11], 0, l[13], 0, 0];
  });
  const t0 = v0 + np * 12,
    K = new Int16Array(raw.buffer.slice(raw.byteOffset + t0, raw.byteOffset + t0 + X.frames * 400));
  const B = { D, lamps, track: Float32Array.from(K, (v) => v / 1000), lit: new Float32Array(X.frames * NL) };
  for (let i = 0; i < X.frames; i++) {
    const T = B.track.subarray(i * 200, i * 200 + 200),
      L = B.lit.subarray(i * NL, i * NL + NL),
      at = (o) => [T[o], T[o + 1], T[o + 2]];
    for (let b = 0; b < 2; b++) {
      const KM = [0, 0, 0];
      let kl = 0,
        ka = 0;
      for (let k = b * 12; k < b * 12 + 12; k++) {
        const o = k * 8;
        if (T[o + 3] <= 0) continue;
        const mid = at(o).map((v, j) => (v + T[o + 4 + j]) / 2),
          LE = lampE(X, lamps, LV, mid, null, KM),
          PE = probe(X, P, mid);
        kl += LE[1];
        ka += PE[1];
        L.set(
          PE.map((e, j) => e + LE[j]),
          k * 3,
        );
      }
      const km = Math.hypot(...KM);
      if (km > 1e-9) L.set([...KM.map((v) => v / km), (Math.min(1, km / kl) * kl) / (kl + ka)], 72 + b * 4);
    }
    if (T[195] > 0) {
      const C = at(192),
        ax = axes([T[196], T[197], T[198], T[199]]);
      for (let k = 0; k < 6; k++) {
        const n = ax[k >> 1].map((v) => (k & 1 ? -v : v)),
          q = C.map((v, j) => v + n[j] * 0.4),
          LE = lampE(X, lamps, LV, q, n);
        L.set(
          probe(X, P, q, n).map((e, j) => e + LE[j]),
          80 + k * 3,
        );
      }
    }
  }
  globalThis.__mf?.(P, raw);
  return B;
}
function probe(X, P, q, n) {
  const [nx, ny, nz] = X.dim,
    g = [0, 1, 2].map((k) => Math.min(X.dim[k] - 1.001, Math.max(0, (q[k] - X.po[k]) / X.pcs))),
    b = g.map(Math.floor),
    t = g.map((v, k) => v - b[k]),
    o = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const a = k & 1,
      c = (k >> 1) & 1,
      d = k >> 2,
      w = (a ? t[0] : 1 - t[0]) * (c ? t[1] : 1 - t[1]) * (d ? t[2] : 1 - t[2]),
      i = (((b[2] + d) * ny + b[1] + c) * nx + b[0] + a) * 18;
    for (let ax = 0; ax < 3; ax++) {
      const ww = w * (n ? n[ax] * n[ax] : 1 / 3);
      if (!ww) continue;
      for (let ch = 0; ch < 3; ch++)
        o[ch] +=
          ww * (n ? P[i + (ax * 2 + (n[ax] > 0 ? 0 : 1)) * 3 + ch] : (P[i + ax * 6 + ch] + P[i + ax * 6 + 3 + ch]) / 2);
    }
  }
  return o;
}
const sstep = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

function lampE(X, lamps, LV, q, n, M) {
  const o = [0, 0, 0],
    c = [0, 1, 2].map((k) => Math.min(X.dim[k] - 1, Math.max(0, Math.round((q[k] - X.po[k]) / X.pcs)))),
    pi = ((c[2] * X.dim[1] + c[1]) * X.dim[0] + c[0]) * 12;
  lamps.forEach((L, j) => {
    const v = LV[pi + j] / 255;
    if (!v) return;
    const a = [L[0] - q[0], L[1] - q[1], L[2] - q[2]],
      d2 = Math.max(1e-4, a[0] ** 2 + a[1] ** 2 + a[2] ** 2),
      d = Math.sqrt(d2),
      w = a.map((x) => x / d);
    const cs = n ? Math.max(0, n[0] * w[0] + n[1] * w[1] + n[2] * w[2]) : 0.25;
    if (!cs) return;
    let k = (v * cs) / Math.PI;
    if (L[7] > 0) {
      const x = (d / L[7]) ** 4,
        f = Math.max(0, 1 - x);
      k *= f * f;
    }
    const cl = -(w[0] * L[8] + w[1] * L[9] + w[2] * L[10]);
    k *= L[13] ? Math.max(0, cl) / Math.max(d2, L[3] * L[3] * 0.15) : 1 / (d2 + L[3] * L[3]);
    if (L[11] > -1.5) k *= sstep(L[11], (L[11] + 1) / 2, cl);
    for (let i = 0; i < 3; i++) {
      o[i] += L[4 + i] * k;
      if (M) M[i] += w[i] * L[5] * k;
    }
  });
  return o;
}
const qrot = (q, v) => {
  const [x, y, z, w] = q,
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const axes = (q) => {
  const l = Math.hypot(...q) || 1;
  q = q.map((v) => v / l);
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((v) => qrot(q, v));
};
const NL = 98,
  KO = (13 + NCAP * 3 + 10 + NLAMP * 4) * 4,
  NU = KO + 8;
const LOOK = {
  ind: 1,
  indSat: 1,
  shape: 0,
  contrast: 1,
  cool: 0,
  warm: 0,
  rake: 0,
  ao: 0,
  occ: 0,
  form: 0,
  dirK: 0,
  calm: 0,
  surround: 0,
  glint: 0,
  sheen: 1,
  specSky: 1,
  specBounce: 1,
  iso: 0,
  sunSpec: 0,
  glow: 0,
  planet: 0,
  diffuseK: 1,
  heroSun: 1,
  heroInd: 1,
  restInd: 1,
  restSun: 1,
  restCool: 0,
  spec: 1,
};
export async function createGi(device, desc, host, gpu, layS) {
  const H = host.giInA;
  if (!ON || !H) return null;
  const insts = H.scene?.instances || [];
  H.scene = null;
  const TU = GPUTextureUsage,
    t0 = performance.now(),
    pk = pipes(device, gpu);
  const knob = giKnob('gi.quality', [
    [0, 0],
    [0.5, 0.6],
    [1, 1.0],
  ]);
  const sets = [],
    byShot = {};
  let bytes = 0;
  const ub = gpu.buf(NU * 4, 'u'),
    U = new Float32Array(NU);
  for (const s of H.shots) {
    const id = s.shot.id;
    if (!INDEX[id] || !MIX[id]) continue;
    const S = await (AHEAD[id] || load(id));
    if (S instanceof Error) throw S;
    delete AHEAD[id];
    S.buf = gpu.buf(S.B.D);
    bytes += S.B.D.byteLength;
    S.B.D = null;
    const fix = new Uint32Array(1024);
    for (const I of insts)
      if (I.index < 1023) {
        if (S.X.fixed.includes(I.id)) fix[I.index + 1] = 1;
        else if (/deployer|liner/.test(I.id)) fix[I.index + 1] = 2;
      }
    Object.assign(S, {
      set: s.set,
      t0: s.info.t0,
      fix: gpu.buf(fix),
      sun: s.dir,
      look: { ...LOOK, sunGain: MIX[id].sunStrength },
    });
    byShot[id] = S;
    sets[s.i] = S;
  }
  const [pT, pF] = await pk,
    loadMs = performance.now() - t0,
    FU = [4, 3].map((d) => gpu.buf(new Float32Array([0, d / 3, 0, 0]), 'u'));
  let R = null,
    cur = null,
    lvl = 0;
  const DIVS = [4, 3],
    RAYS = [24, 32, 48];
  const self = {
    byShot,
    loadMs,
    get bytes() {
      return bytes;
    },
    resize(w, h, gb, V, fb, env) {
      self.free();
      R = {
        w,
        h,
        L: DIVS.map((div, i) => {
          const tw = Math.ceil(w / div),
            th = Math.ceil(h / div),
            t = [0, 1, 2, 3, 4, 5].map(() =>
              device.createTexture({
                size: [tw, th],
                format: 'rgba16float',
                usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
              }),
            );
          const L = { div, tw, th, t, gT: {}, gS: {} };
          L.gF = gpu.bind(pF, [...t.map((x, i) => [i, x]), [6, FU[i]]]);
          for (const id in byShot) {
            const S = byShot[id],
              v = V[S.set],
              hb = Object.fromEntries(host.traceBind(gb, v));
            L.gT[id] = gpu.bind(pT, [
              [0, ub],
              [1, S.buf],
              [2, S.fix],
              [3, t[0]],
              [4, t[1]],
              [5, t[2]],
              [6, hb[16]],
              [8, hb[19]],
              [9, hb[20]],
            ]);
            L.gS[id] = gpu.bind(
              null,
              [
                [0, v.ub],
                [1, fb],
                [6, env.view],
                [7, env.smp],
                [8, t[3]],
                [9, t[4]],
                [10, t[5]],
                [11, gb.out],
                ...host.shadeBind(gb, v),
              ],
              layS,
            );
          }
          return L;
        }),
      };
    },
    free() {
      R?.L.forEach((L) => L.t.forEach((t) => t.destroy()));
      R = null;
    },
    pre(f) {
      cur = sets[f.giI] || null;
      if (!cur) return f;
      return {
        ...f,
        emitters: [],
        hold: null,
        glow: null,
        rig: null,
        rig2: null,
        back: 0,
        look: { ...f.look, ...cur.look },
      };
    },
    post(f, F, dry) {
      if (!cur) return;
      const S = cur,
        q = Math.round(knob.q * 2),
        rays = RAYS[q];
      lvl = Math.min(q, 1);
      const div = DIVS[lvl];
      F.fill(0, 36, 92);
      F.set([1, 0, 0, 0, ...S.G.wb, 0], 36);
      F[23] = div;
      if (dry || !R) return;
      const { w, h } = R;
      U.fill(0);
      U.set([
        ...f.cam,
        div,
        ...f.right,
        (f.tanY * w) / h,
        ...f.up,
        f.tanY,
        ...f.fwd,
        rays,
        w,
        h,
        1 / w,
        1 / h,
        ...(f.jitter || [0, 0]),
        S.B.lamps.length,
        0,
        ...S.sun,
        MIX[S.id].under ?? 0.25,
        ...S.G.sun,
        0.6,
        clampW(S.m.crew),
        1.3,
        lvl,
        S.m.occ ?? 1,
        0.38,
        0.38,
        0.375,
        0.4,
      ]);
      const X = S.X,
        T = S.B.track,
        x = Math.min(X.frames - 1.001, Math.max(0, (((f.giT ?? 0) - S.t0) / X.dur) * (X.frames - 1))),
        i0 = Math.floor(x),
        a = x - i0;
      const at = (k) => T[i0 * 200 + k] + (T[i0 * 200 + 200 + k] - T[i0 * 200 + k]) * a,
        Lt = S.B.lit,
        lit = (k, n = 3) =>
          Array.from({ length: n }, (_, j) => Lt[i0 * NL + k + j] * (1 - a) + Lt[(i0 + 1) * NL + k + j] * a);
      const caps = [];
      for (let i = 0; i < NCAP; i++) {
        const o = i * 8;
        caps.push({
          A: [at(o), at(o + 1), at(o + 2)],
          B: [at(o + 4), at(o + 5), at(o + 6)],
          r: at(o + 3),
          v: at(o + 7),
        });
      }
      const satC = T[i0 * 200 + 195] > 0 ? [at(192), at(193), at(194)] : null;
      const shade = (p, self) => {
        let v = 1;
        const L = S.sun;
        const hit = (c, r) => {
          const d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]],
            t = d[0] * L[0] + d[1] * L[1] + d[2] * L[2];
          if (t <= 0.05) return;
          const e = Math.hypot(d[0] - L[0] * t, d[1] - L[1] * t, d[2] - L[2] * t);
          v = Math.min(v, Math.min(1, Math.max(0, (e - r * 0.6) / (r * 0.8))));
        };
        caps.forEach((c, j) => {
          if (j !== self && c.r > 0.09)
            hit(
              c.A.map((a, k) => (a + c.B[k]) / 2),
              c.r,
            );
        });
        if (satC && self >= 0) hit(satC, 0.3);
        return v;
      };
      for (let b = 0; b < 2; b++) {
        const cen = [0, 0, 0];
        let n = 0;
        const pts = [];
        for (let k = 0; k < 12; k++) {
          const i = b * 12 + k,
            { A, B: Bp, r, v } = caps[i];
          if (r <= 0) continue;
          const mid = A.map((v, j) => (v + Bp[j]) / 2);
          pts.push(A, Bp);
          for (let j = 0; j < 3; j++) cen[j] += mid[j];
          n++;
          U.set(
            [...A, r, ...Bp, (v > 0 ? v * shade(mid, i) : 0) * clampW(S.m.weights.sun), ...lit(i * 3), 0],
            52 + i * 12,
          );
        }
        U.set(lit(72 + b * 4, 4), KO + b * 4);
        if (n) {
          for (let j = 0; j < 3; j++) cen[j] /= n;
          let rad = 0;
          for (const p of pts) rad = Math.max(rad, Math.hypot(p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]));
          U.set([...cen, rad + 0.2], 40 + b * 4);
        }
      }
      if (satC) {
        const o = 52 + NCAP * 12,
          C = satC,
          vis = Math.max(0, at(195) - 1) * shade(C, -1);
        const ax = axes([at(196), at(197), at(198), at(199)]);
        U.set([...C, 0.6], 48);
        U.set([...C, 1, ...ax[0], 0, ...ax[1], 0, ...ax[2], 0], o);
        const alb = [0.2, 0.14, 0.06];
        for (let k = 0; k < 6; k++) {
          const n = ax[k >> 1].map((v) => (k & 1 ? -v : v)),
            E = lit(80 + k * 3),
            cs =
              ((Math.max(0, n[0] * S.sun[0] + n[1] * S.sun[1] + n[2] * S.sun[2]) * vis * clampW(S.m.weights.sun)) /
                Math.PI) *
              0.2;
          U.set([...E.map((v, j) => (v + S.G.sun[j] * cs) * alb[j]), 0], o + 16 + k * 4);
        }
      }
      S.B.lamps.forEach((L, j) => U.set(L, 52 + NCAP * 12 + 40 + j * 16));
      device.queue.writeBuffer(ub, 0, U);
    },
    trace(enc) {
      if (!cur || !R) return false;
      const L = R.L[lvl],
        c = enc.beginComputePass();
      c.setPipeline(pT);
      c.setBindGroup(0, L.gT[cur.id]);
      c.dispatchWorkgroups(Math.ceil(L.tw / 8), Math.ceil(L.th / 8));
      c.setPipeline(pF);
      c.setBindGroup(0, L.gF);
      c.dispatchWorkgroups(Math.ceil(L.tw / 8), Math.ceil(L.th / 8));
      c.end();
      return true;
    },
    group: () => (cur && R ? R.L[lvl].gS[cur.id] : null),
    dispose() {
      self.free();
    },
  };
  globalThis.__giInA = self;
  return self;
}
