//
//
//
//
//
//
//
//
import { GI, shotOf } from './state.js';
import { stage, staged } from './fold.js';
import { CACHE, DETAIL, GDETAIL, LAYER_K, ENV_N } from '../config.js';
import { GN, refillLight } from '../light.js';
import { PATCH } from '../lit/route.js';
import { unpack, toHalf, gunzip } from '../util.js';
import { decode, decShots, decDirs, resize, mixProbe, NSHOT, SHMAX, MID } from './world-codec.js';

const FILE = 'light-gi-world.bin',
  HELD = 0.6;
const f = (v) => (+v).toFixed(5);

//
const AW = MID.nx,
  AH = MID.nz;
const VOL = [
  { k: 'mid', nx: MID.nx, ny: MID.nz, nz: MID.ny },
  ...CACHE.map((c, i) => ({ k: 'f' + i, nx: c.n, ny: c.n, nz: c.nz })),
];
let Z = 0;
for (const v of VOL) {
  v.z = Z;
  Z += v.nz;
}
const ZB = Z,
  AD = Z + 2,
  TOT = AW * AH * AD;

//
//
//
const LIB = /*wgsl*/ `
@group(0) @binding(73) var giWA: texture_3d<f32>;
@group(0) @binding(74) var giWB: texture_3d<f32>;
fn giWA0(c: vec3f) -> vec4f { return textureSampleLevel(giWA, sLin, vec3f(c.x / 3.0, c.yz), 0.0); }
fn giWA1(c: vec3f) -> vec4f { return textureSampleLevel(giWA, sLin, vec3f((c.x + 1.0) / 3.0, c.yz), 0.0); }
fn giWA2(c: vec3f) -> vec4f { return textureSampleLevel(giWA, sLin, vec3f((c.x + 2.0) / 3.0, c.yz), 0.0); }
fn giWCell(uv: vec2f, n: f32, z: f32) -> vec3f { return vec3f(clamp(uv * n, vec2f(0.5), vec2f(n - 0.5)) / vec2f(${f(AW)}, ${f(AH)}), (z + 0.5) / ${f(AD)}); }
fn giWCasc(p: vec3f, i: i32, half: f32, top: f32, z0: f32, nz: f32) -> vec3f {
  let uv = clamp(p.xz / (2.0 * half) + 0.5, vec2f(0.006), vec2f(0.994));
  let h = max(p.y - textureSampleLevel(tBase, sLin, uv, 0.0)[i] - 0.6, 0.0);
  return giWCell(uv, ${f(CACHE[0].n)}, z0 + min(log(1.0 + h / top * ${f(Math.exp(LAYER_K) - 1)}) / ${f(LAYER_K)}, 1.0) * nz);
}
fn giWMidUV(p: vec3f) -> vec2f { return (p.xz - vec2f(${f(MID.x0)}, ${f(MID.z0)})) / vec2f(${f(MID.nx * MID.cell)}, ${f(MID.nz * MID.cell)}); }
fn giWMidW(uv: vec2f) -> f32 { let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)); return smoothstep(0.0, 0.08, e); }
// atlas coordinate in the mid volume, and in w how much of it holds there; above its top the cascades take over
fn giWMid(p: vec3f, uv: vec2f) -> vec4f {
  let c = clamp(uv * vec2f(${f(AW)}, ${f(AH)}), vec2f(0.5), vec2f(${f(AW - 0.5)}, ${f(AH - 0.5)})) / vec2f(${f(AW)}, ${f(AH)});
  let h = max(p.y - giWA0(vec3f(c, ${f((ZB + 0.5) / AD)})).x - 1.0, 0.0);
  return vec4f(c, (min(log(1.0 + h / ${f(MID.top)} * ${f(Math.exp(MID.K) - 1)}) / ${f(MID.K)}, 1.0) * ${f(MID.ny - 1)} + 0.5) / ${f(AD)}, 1.0 - smoothstep(${f(MID.top)}, ${f(MID.top * 1.6)}, h));
}
fn giWCol(y: f32, r: f32, b: f32) -> vec3f { return y * vec3f(r, max((4.0 - r - b) * 0.5, 0.0), b); }
fn giWField(c: vec3f) -> Field {
  let a = giWA0(c); let s = giWA1(c); let d = giWA2(c);
  let B = giWCol(a.w * giU[8].y, s.w, d.w); let m = a.rgb + B;
  return Field(vec4f(m.r, a.r * s.xyz + B.r * d.xyz), vec4f(m.g, a.g * s.xyz + B.g * d.xyz), vec4f(m.b, a.b * s.xyz + B.b * d.xyz));
}
fn giWAvg(c: vec3f) -> vec3f { let a = giWA0(c); return a.rgb + giWCol(a.w * giU[8].y, giU[8].z, giU[8].w); }
`;

const H0 = f(CACHE[0].half);
const C = (i) => `giWCasc(p, ${i}, ${f(CACHE[i].half)}, ${f(CACHE[i].top)}, ${f(VOL[i + 1].z)}, ${f(CACHE[i].nz - 1)})`;
export const COMP = /*wgsl*/ `
struct GiSplit { sky: vec3f, full: vec3f, shot: vec3f, held: f32, vis: f32, w: f32 };
${LIB}
struct GiW { s: vec3f, f: vec3f, h: vec3f };
// how this shot's bounce answers its direction; giU[23].y firms it
fn giWDir(d: f32) -> f32 { let f = clamp(1.0 + d, 0.05, 3.0); return f * clamp(pow(f, giU[23].y), 0.5, 1.8); }
fn giWAcc(o: GiW, c: vec3f, n: vec3f, k: f32) -> GiW {
  let a = giWA0(c); let s = giWA1(c); let d = giWA2(c); let w = textureSampleLevel(giWB, sLin, c, 0.0);
  let C = giWCol(a.w, s.w, d.w) * k;
  return GiW(o.s + a.rgb * (k * clamp(1.0 + dot(s.xyz, n), 0.05, 3.0)), o.f + C * clamp(1.0 + dot(d.xyz, n), 0.05, 3.0), o.h + C * (w.x * giWDir(dot(w.yzw, n))));
}
fn giSplit(p: vec3f, n: vec3f) -> GiSplit {
  let K = giU[8];
  if (K.x < 0.5) {
    let E = fieldE(fieldCoarse(p), n);
    let wb = saturate((E.r / max(E.b, 1e-4) - 0.6) / 1.6) * 0.6;
    let v = terrainSunVis(p + vec3f(0.0, 1.5, 0.0));
    return GiSplit(E * (1.0 - wb), E * wb, E * wb, 1.0, v, 0.0);
  }
  let m = max(abs(p.x), abs(p.z));
  let uv = giWMidUV(p);
  let k0 = 1.0 - smoothstep(0.85, 0.99, m / ${H0});
  var km = giWMidW(uv) * (1.0 - k0);
  var acc = GiW(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  if (k0 > 0.0) { acc = giWAcc(acc, ${C(0)}, n, k0); }
  if (km > 0.0) { let q = giWMid(p, uv); km *= q.w; if (km > 0.0) { acc = giWAcc(acc, q.xyz, n, km); } }
  let kc = 1.0 - k0 - km;
  if (kc > 0.001) { var c: vec3f; if (m < ${f(CACHE[1].half * 0.92)}) { c = ${C(1)}; } else { c = ${C(2)}; } acc = giWAcc(acc, c, n, kc); }
  var sky = acc.s; var full = acc.f; var shot = acc.h;
  // along the track the finer volume was drawn: keep the sum equal to it
  let dc = detCoord(p);
  if (dc.w > 0.0) {
    let E = fieldE(field(p), n); let I = sky + full * K.y;
    let r = mix(vec3f(1.0), clamp((E + 0.002) / (I + 0.002), vec3f(0.25), vec3f(4.0)), dc.w);
    sky *= r; full *= r; shot *= r;
  }
  return GiSplit(sky, full, shot, K.y, terrainSunVis(p), 1.0);
}
`;

//
function body(s, name) {
  const m = new RegExp(
    `fn\\s+${name}\\s*\\(\\s*p\\s*:\\s*vec3(<f32>|f)\\s*\\)\\s*->\\s*(Field|vec3(<f32>|f))\\s*\\{`,
  ).exec(s);
  if (!m) return null;
  let j = m.index + m[0].length - 1,
    d = 0;
  const a = j;
  for (; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && !--d) break;
  }
  return { at: m.index, a, b: j + 1, head: m[0], inner: s.slice(a + 1, j) };
}
function patch(code, label, swap) {
  if (!code.includes('tBase') || code.includes('giWA')) return code;
  let s = code,
    any = false;
  const F = body(s, 'fieldCoarse');
  if (F && /fieldAt/.test(F.inner) && /struct\s+Field/.test(s)) {
    s =
      s.slice(0, F.at) +
      `fn giWCoarse0(p: vec3f) -> Field {${F.inner}}
fn fieldCoarse(p: vec3f) -> Field {
  let m = max(abs(p.x), abs(p.z)); let uv = giWMidUV(p); var w = giWMidW(uv) * step(0.5, giU[8].x);
  if (w <= 0.0 || m < ${f(CACHE[0].half * 0.85)}) { return giWCoarse0(p); }
  let q = giWMid(p, uv); w *= q.w; if (w <= 0.0) { return giWCoarse0(p); }
  var a = giWField(q.xyz);
  let k = smoothstep(0.85, 0.99, m / ${H0});
  if (k < 1.0) { a = mixF(fieldAt(p, 0), a, k); }
  if (w < 1.0) { a = mixF(giWCoarse0(p), a, w); }
  return a;
}` +
      s.slice(F.b);
    any = true;
  }
  const A = body(s, 'ambientAvg');
  if (A && /tF0/.test(A.inner)) {
    s =
      s.slice(0, A.at) +
      `fn giWAvg0(p: vec3f) -> vec3f {${A.inner}}
fn ambientAvg(p: vec3f) -> vec3f {
  let m = max(abs(p.x), abs(p.z)); let uv = giWMidUV(p); var w = giWMidW(uv) * step(0.5, giU[8].x);
  if (w <= 0.0 || m < ${f(CACHE[0].half * 0.85)}) { return giWAvg0(p); }
  let q = giWMid(p, uv); w *= q.w; if (w <= 0.0) { return giWAvg0(p); }
  var a = giWAvg(q.xyz);
  let k = min(w, smoothstep(0.85, 0.99, m / ${H0}));
  if (k < 1.0) { a = mix(giWAvg0(p), a, k); }
  return a;
}` +
      s.slice(A.b);
    any = true;
  }
  if (!any) return code;
  GI.stats.patched['world.mid'] = (GI.stats.patched['world.mid'] || 0) + 1;
  return s.includes('fn bd_apply(') ? s : s + LIB;
}

let S = null;
const Y = (a, o) => (a[o] + 2 * a[o + 1] + a[o + 2]) / 4;

function load(D, L) {
  const raw = (k) => {
    const b = D.blocks[k];
    return b ? decode(D[k], b.dims[0] * b.dims[1] * b.dims[2], b.dims[0], !!b.probe) : null;
  };
  const get = (k, dims, a = raw(k)) => a && resize(a, D.blocks[k].probe ? 16 : 8, D.blocks[k].dims, dims);
  const rows = L.gdet ? L.gdet.length / 4 / GDETAIL.w : 0;
  const vol = VOL.map((v) => get(v.k, [v.nx, v.ny, v.nz]));
  return {
    vol,
    det: get('det', DETAIL.dims),
    g: [0, 1, 2].map((l) => get('g' + l, [GN, GN, 1])),
    gs: rows >= GDETAIL.h ? get('gs', [GDETAIL.w, GDETAIL.h, 1]) : null,
    gp:
      rows >= GDETAIL.h + PATCH.n
        ? Array.from({ length: D.patches || 0 }, (_, i) => get('gp' + i, [PATCH.n, PATCH.n, 1]))
        : [],
  };
}
function mixAll(L, X, gS, gB) {
  const kb = gB * HELD;
  const P = (a, o) => {
    for (let i = 0, n = a.length; i < n; i += 16) mixProbe(a, i, o, i, gS, kb);
  };
  L.fields.forEach((o, i) => P(X.vol[i + 1], o));
  if (X.det && L.det) P(X.det, L.det);
  const G = (a, o, w, ox = 0, oy = 0, W = w) => {
    const h = a.length / 8 / w;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const s = (j * w + i) * 8,
          d = ((oy + j) * W + ox + i) * 4;
        o[d] = a[s] * gS + a[s + 4] * kb;
        o[d + 1] = a[s + 1] * gS + a[s + 5] * kb;
        o[d + 2] = a[s + 2] * gS + a[s + 6] * kb;
      }
  };
  X.g.forEach((a, i) => G(a, L.ground[i], GN));
  if (X.gs && L.gdet) {
    G(X.gs, L.gdet, GDETAIL.w);
    X.gp.forEach((a, i) =>
      G(
        a,
        L.gdet,
        PATCH.n,
        (i % PATCH.perRow) * PATCH.n,
        GDETAIL.h + Math.floor(i / PATCH.perRow) * PATCH.n,
        GDETAIL.w,
      ),
    );
  }
}

function atlas(X, D, gS, gB) {
  const A = new Uint16Array(TOT * 12),
    R = AW * 12;
  let cr = 0,
    cb = 0,
    cw = 1e-9;
  VOL.forEach((v, vi) => {
    const a = X.vol[vi];
    for (let k = 0; k < v.nz; k++)
      for (let j = 0; j < v.ny; j++)
        for (let i = 0; i < v.nx; i++) {
          const s = ((k * v.ny + j) * v.nx + i) * 16,
            o = (v.z + k) * AH * R + j * R + i * 4,
            o1 = o + AW * 4,
            o2 = o1 + AW * 4,
            y = Y(a, s + 6);
          A[o] = toHalf(a[s] * gS);
          A[o + 1] = toHalf(a[s + 1] * gS);
          A[o + 2] = toHalf(a[s + 2] * gS);
          A[o + 3] = toHalf(y * gB);
          A[o1] = toHalf(a[s + 3]);
          A[o1 + 1] = toHalf(a[s + 4]);
          A[o1 + 2] = toHalf(a[s + 5]);
          A[o2] = toHalf(a[s + 9]);
          A[o2 + 1] = toHalf(a[s + 10]);
          A[o2 + 2] = toHalf(a[s + 11]);
          const r = y > 1e-5 ? a[s + 6] / y : 1.3,
            b = y > 1e-5 ? a[s + 8] / y : 0.6;
          A[o1 + 3] = toHalf(r);
          A[o2 + 3] = toHalf(b);
          if (vi < 2) {
            cr += a[s + 6];
            cb += a[s + 8];
            cw += y;
          }
        }
  });
  for (let z = 0; z < 2; z++)
    for (let i = 0; i < AW * AH; i++) A[((ZB + z) * AH + ((i / AW) | 0)) * R + (i % AW) * 4] = toHalf(D.midb[i] / 8);
  return { A, cr: cr / cw, cb: cb / cw };
}
//
const DQ = 40;
function shares(X, D) {
  const sh = new Uint8Array(TOT * NSHOT),
    dr = new Int8Array(TOT * NSHOT * 3),
    base = new Float32Array(TOT * 3),
    B = new Uint16Array(TOT * 4),
    smax = D.shmax || 3;
  const HQ = Uint16Array.from({ length: 256 }, (_, i) => toHalf((i / 255) ** 2 * smax));
  const at = (n, m, i) => {
    const f = Math.max(0, Math.min(m - 1.001, ((i + 0.5) * m) / n - 0.5)),
      q = f | 0;
    return [q, f - q];
  };
  VOL.forEach((v, vi) => {
    const b = D.blocks[v.k],
      sub = v.k === 'mid' ? 2 : 1,
      [nx, ny, nz] = b.dims,
      hx = nx / sub,
      hy = ny / sub,
      cnt = hx * hy * nz,
      e = decShots(D[v.k + 's'], cnt, hx),
      a = X.vol[vi];
    const dx = nx / 2,
      dy = ny / 2,
      dn = dx * dy * nz,
      dd = D[v.k + 'd'] ? decDirs(D[v.k + 'd'], dn, dx) : null;
    const cx = Array.from({ length: v.nx }, (_, i) => [...at(v.nx, hx, i), ...at(v.nx, dx, i)]);
    for (let k = 0; k < v.nz; k++)
      for (let j = 0; j < v.ny; j++) {
        const [y, w] = at(v.ny, hy, j),
          [y2, w2] = at(v.ny, dy, j);
        for (let i = 0; i < v.nx; i++) {
          const o = ((v.z + k) * AH + j) * AW + i,
            c = ((k * v.ny + j) * v.nx + i) * 16,
            [x, u, x2, u2] = cx[i];
          const q0 = (k * hy + y) * hx + x,
            q2 = (k * dy + y2) * dx + x2;
          base[o * 3] = a[c + 9];
          base[o * 3 + 1] = a[c + 10];
          base[o * 3 + 2] = a[c + 11];
          for (let t = 0; t < NSHOT; t++) {
            const q = t * cnt + q0,
              d = t * TOT + o;
            sh[d] =
              hx === v.nx
                ? e[q]
                : (e[q] * (1 - u) + e[q + 1] * u) * (1 - w) + (e[q + hx] * (1 - u) + e[q + hx + 1] * u) * w + 0.5;
            if (dd)
              for (let g = 0; g < 3; g++) {
                const r = (t * 3 + g) * dn + q2;
                dr[d * 3 + g] = Math.max(
                  -127,
                  Math.min(
                    127,
                    Math.round(
                      DQ *
                        ((dd[r] * (1 - u2) + dd[r + 1] * u2) * (1 - w2) +
                          (dd[r + dx] * (1 - u2) + dd[r + dx + 1] * u2) * w2),
                    ),
                  ),
                );
              }
          }
        }
      }
  });
  return { sh, dr, base, B, HQ };
}

function prepareLight(L, eng) {
  S = null;
  const buf = eng.xAssets?.[FILE];
  if (!buf || !L.det) return;
  const t0 = performance.now();
  try {
    const D = unpack(buf);
    if (D.v !== 2) return;
    const X = load(D, L);
    mixAll(L, X, GI.K.sky, GI.K.bounce);
    const eb = D.blocks.env;
    if (
      eb &&
      L.env &&
      eb.dims[1] / eb.dims[0] === L.meta.env.length &&
      L.env.length === L.meta.env.length * ENV_N * ENV_N * 4
    ) {
      const n = eb.dims[0] * eb.dims[1],
        e = decode(D.env, n, eb.dims[0], false);
      for (let i = 0; i < n; i++) e[i * 8 + 3] = (D.envi[i] / 255) ** 2 / 4;
      const u = resize(e, 8, eb.dims, [ENV_N, (eb.dims[1] * ENV_N) / eb.dims[0], 1]);
      for (let i = 0, m = u.length / 8; i < m; i++) {
        L.env[i * 4] = u[i * 8];
        L.env[i * 4 + 1] = u[i * 8 + 1];
        L.env[i * 4 + 2] = u[i * 8 + 2];
        L.env[i * 4 + 3] = u[i * 8 + 3];
      }
    }
    S = { D, ...atlas(X, D, GI.K.sky, GI.K.bounce), ...shares(X, D), shot: -1 };
    GI.world = { held: HELD, stats: D.stats, depth: D.depth, mid: MID, ms: Math.round(performance.now() - t0) };
    eng.xAssets[FILE] = null;
  } catch (e) {
    console.warn('gi world: ' + (e?.message || e));
    S = null;
  }
}

const layout = [
  { binding: 73, layout: { texture: { viewDimension: '3d' } } },
  { binding: 74, layout: { texture: { viewDimension: '3d' } } },
];
//
function shotB(i) {
  const { sh, dr, base, HQ } = S,
    o = i * TOT;
  if (S.keptOf !== sh) {
    S.keptOf = sh;
    S.kept = [];
  }
  if (S.kept[i]) return S.kept[i];
  const B = (S.kept[i] = new Uint16Array(TOT * 4));
  for (let k = 0; k < TOT; k++) {
    const d = (o + k) * 3;
    B[k * 4] = HQ[sh[o + k]];
    for (let g = 0; g < 3; g++) B[k * 4 + 1 + g] = toHalf(base[k * 3 + g] + dr[d + g] / DQ);
  }
  return B;
}
function setShot(dev, i) {
  if (!S?.tb || S.shot === i) return;
  S.shot = i;
  const B = shotB(i);
  if (staged(S.tb, B)) return;
  dev.queue.writeTexture({ texture: S.tb }, B, { bytesPerRow: AW * 8, rowsPerImage: AH }, [AW, AH, AD]);
}
const putA = (dev) => {
  dev.queue.writeTexture({ texture: S.ta }, S.A, { bytesPerRow: AW * 24, rowsPerImage: AH }, [AW * 3, AH, AD]);
  S.A = null;
  GI.U.set([1, HELD, S.cr, S.cb], 32);
  if (GI.ub) dev.queue.writeBuffer(GI.ub, 0, GI.U);
};
function bindings(dev) {
  const mk = (size, format) =>
    dev.createTexture({
      size,
      format,
      dimension: '3d',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  if (!S) {
    const t = mk([1, 1, 1], 'rgba8unorm').createView();
    GI.U[32] = 0;
    return layout.map((l) => ({ ...l, resource: t }));
  }
  S.ta = mk([AW * 3, AH, AD], 'rgba16float');
  S.tb = mk([AW, AH, AD], 'rgba16float');
  putA(dev);
  setShot(dev, 0);
  GI.mb = (GI.mb || 0) + (TOT * 32) / 1e6;
  return [
    { ...layout[0], resource: S.ta.createView() },
    { ...layout[1], resource: S.tb.createView() },
  ];
}

function init(eng) {
  if (!S) return null;
  //
  let old = null;
  const L = GI.L,
    view = (o) => ({
      fields: o.fields,
      det: o.det,
      ground: o.ground,
      gdet: o.gdet,
      gdetH: o.gdetH,
      bases: L.bases,
      shadow: L.shadow,
      meta: L.meta,
      mist: L.mist,
      env: null,
    });
  GI.remix = GI.world.remix = async (o = {}) => {
    if (o === 'old') {
      if (!old) {
        const rd = async (n) => {
          const r = await fetch(new URL('../../assets/' + n, import.meta.url));
          return r.ok ? unpack(await gunzip(await r.arrayBuffer())) : null;
        };
        const { decodeCompact } = await import('../lit/compact.js'),
          { decodeLight } = await import('../light.js'),
          { fillLight } = await import('../x/shade.js');
        const b = await rd('light.bin'),
          r = await rd('light-relit.bin');
        old = (r && decodeCompact(r, b)) || decodeLight(b);
        fillLight(old);
      }
      refillLight(eng.device, eng.light, view(old));
      GI.U[32] = 0;
    } else {
      if (o.file) {
        //
        const D = unpack(await gunzip(await (await fetch(o.file)).arrayBuffer())),
          X = load(D, L),
          s = S.shot;
        Object.assign(S, { D }, shares(X, D), { shot: -1 });
        setShot(eng.device, Math.max(0, s));
      }
      if (o.bounce != null) GI.K.bounce = +o.bounce;
      if (o.sky != null) GI.K.sky = +o.sky;
      const X = load(S.D, L);
      mixAll(L, X, GI.K.sky, GI.K.bounce);
      Object.assign(S, atlas(X, S.D, GI.K.sky, GI.K.bounce));
      putA(eng.device);
      refillLight(eng.device, eng.light, view(L));
    }
    eng.device.queue.writeBuffer(GI.ub, 0, GI.U);
    globalThis.recache?.();
    eng.reset = true;
    return { sky: GI.K.sky, bounce: GI.K.bounce };
  };
  return {
    ready() {
      if (S?.tb) for (let i = 0; i < 9; i++) shotB(i);
    },
    frameUniform(U, fr) {
      if (GI.anchor) return;
      const i = shotOf(fr.t);
      setShot(eng.device, i);
      if (GI.soon > 0 && S?.tb) stage(S.tb, shotB(i + 1), GI.soon);
    },
    dispose() {
      S?.ta?.destroy();
      S?.tb?.destroy();
      S = null;
    },
  };
}

export default { assets: [FILE], layout, comp: COMP, prepareLight, bindings, init, patch };
