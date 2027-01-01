import { dq } from '../../x13/dense/q.js';
import { CODE } from './gpu.js';
import { clamp, sm } from './cloth.js';
import { layOf, plan, bakeCode } from './x13dsuit-relief.js';
const G = globalThis;

const RUNGS = { arm: [0.0026, 0.002, 0.0016, 0.00125, 0.001], leg: [0.0042, 0.0032, 0.0025, 0.002, 0.0016] };

const SHOTS = { work: [1.0e6, 0.9e6], close: [0.4e6, 0.9e6], lock: [0, 0.25e6] };
const LOW = 200e3;
const POOL = 400e3,
  CW = 512,
  CH = 576,
  SLOTS = 8,
  TABW = 16,
  TABS = 16 * 2000,
  NB = 5;
const ST = (G.__x13dsuit ||= { q: 1, tris: 0, max: 0, mb: 0, ms: 0, err: null });
function hermite(x0, x1, x2, x3, t) {
  const d = x2 - x1,
    t2 = t * t,
    t3 = t2 * t;
  const a = 2 * t3 - 3 * t2 + 1,
    b = t3 - 2 * t2 + t,
    c = -2 * t3 + 3 * t2,
    e = t3 - t2;
  const A = 6 * t2 - 6 * t,
    B = 3 * t2 - 4 * t + 1,
    C = -6 * t2 + 6 * t,
    E = 3 * t2 - 2 * t;
  const s1 = d / Math.max(x2 - x0, 1e-9),
    s2 = d / Math.max(x3 - x1, 1e-9);
  return [
    [-b * s1, a - e * s2, c + b * s1, e * s2],
    [(-B * s1) / d, (A - E * s2) / d, (C + B * s1) / d, (E * s2) / d],
  ];
}
function rowAt(S, v) {
  let lo = 0,
    hi = S.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (S[m] <= v) lo = m;
    else hi = m - 1;
  }
  return lo;
}
/*                                                                        */
function derive(code) {
  let c = code,
    ok = true;
  const rep = (a, b) => {
    if (!c.includes(a)) {
      ok = false;
      return;
    }
    c = c.replace(a, () => b);
  };
  rep(
    '};\n@group(0) @binding(0)',
    '  x13dsuit_a: vec4u, x13dsuit_b: vec4u, x13dsuit_c: vec4f, x13dsuit_d: vec4f,\n};\n@group(0) @binding(0)',
  );
  rep(
    '@group(0) @binding(6) var<storage, read_write> oPrev: array<vec4f>;',
    `@group(0) @binding(6) var<storage, read_write> oPrev: array<vec4f>;
@group(0) @binding(7) var<storage, read> x13dsuit_T: array<u32>;
fn x13dsuit_sf(i: u32) -> f32 { return bitcast<f32>(x13dsuit_T[i]); }
fn x13dsuit_s4(i: u32) -> vec4f { return vec4f(x13dsuit_sf(i), x13dsuit_sf(i + 1u), x13dsuit_sf(i + 2u), x13dsuit_sf(i + 3u)); }
fn x13dsuit_tx(i: i32, j: i32) -> f32 { let w = i32(P.x13dsuit_b.y); let h = i32(P.x13dsuit_b.z); return unpack2x16float(x13dsuit_T[P.x13dsuit_b.x + u32(clamp(j, 0, h - 1) * w + ((i % w) + w) % w)]).x; }
fn x13dsuit_at(uv: vec2f) -> f32 { let t = uv * vec2f(P.x13dsuit_b.yz) - 0.5; let f = floor(t); let k = t - f; let i = i32(f.x); let j = i32(f.y);
  return mix(mix(x13dsuit_tx(i, j), x13dsuit_tx(i + 1, j), k.x), mix(x13dsuit_tx(i, j + 1), x13dsuit_tx(i + 1, j + 1), k.x), k.y); }`,
  );
  rep(
    'i0 = i32(S[co]); j0 = i32(S[ro]); fu = sf(co + 1u); fv = sf(ro + 1u);',
    'let x13c = P.x13dsuit_a.x + ci * 16u; let x13r = P.x13dsuit_a.y + cj * 16u;\n    i0 = i32(x13dsuit_T[x13c]); j0 = i32(x13dsuit_T[x13r]); fu = x13dsuit_sf(x13c + 1u); fv = x13dsuit_sf(x13r + 1u);',
  );
  rep(
    'wu0 = s4(co + 4u); du = s4(co + 8u); wv0 = s4(ro + 4u); dv = s4(ro + 8u); t = vec2f(sf(co + 2u), sf(ro + 2u));',
    'wu0 = x13dsuit_s4(x13c + 4u); du = x13dsuit_s4(x13c + 8u); wv0 = x13dsuit_s4(x13r + 4u); dv = x13dsuit_s4(x13r + 8u); t = vec2f(x13dsuit_sf(x13c + 2u), x13dsuit_sf(x13r + 2u));',
  );
  rep(
    'vec2f(sf(co + 3u), sf(ro + 3u))',
    'vec2f(x13dsuit_sf(P.x13dsuit_a.x + ci * 16u + 3u), x13dsuit_sf(P.x13dsuit_a.y + cj * 16u + 3u))',
  );
  rep(
    '  var edgeOut = ae.y + P.l.w; var aoOut = ae.x;',
    `  var edgeOut = ae.y + P.l.w; var aoOut = ae.x;
  let x13c2 = P.x13dsuit_a.x + ci * 16u; let x13r2 = P.x13dsuit_a.y + cj * 16u;
  let x13uv = vec2f(x13dsuit_sf(x13c2 + 12u), x13dsuit_sf(x13r2 + 12u));
  let x13q = vec2f(x13uv.x, x13uv.y - P.x13dsuit_d.z) / P.x13dsuit_d.xy;
  let x13k = P.x13dsuit_c.x * x13dsuit_sf(x13r2 + 14u) * mix(0.75, 1.0, room);
  var x13h = 0.0;
  if (x13k > 0.0) {
    let x13s = clamp(vec2f(x13dsuit_sf(x13c2 + 13u), x13dsuit_sf(x13r2 + 13u)), P.x13dsuit_d.xy / vec2f(P.x13dsuit_b.yz), vec2f(0.004));
    let x13e = x13s / P.x13dsuit_d.xy;
    let xa = x13dsuit_at(x13q + vec2f(x13e.x, 0)); let xb = x13dsuit_at(x13q - vec2f(x13e.x, 0));
    let xc = x13dsuit_at(x13q + vec2f(0, x13e.y)); let xd = x13dsuit_at(x13q - vec2f(0, x13e.y));
    let x0h = x13dsuit_at(x13q);
    x13h = mix(x0h, 0.25 * (xa + xb + xc + xd), P.x13dsuit_c.w) * x13k;
    let xw = vec2f(0.007) / P.x13dsuit_d.xy;
    let xm = 0.25 * (x13dsuit_at(x13q + xw) + x13dsuit_at(x13q - xw) + x13dsuit_at(x13q + vec2f(xw.x, -xw.y)) + x13dsuit_at(x13q + vec2f(-xw.x, xw.y)));
    var Xu = tu - nc * dot(tu, nc); var Xv = tv - nc * dot(tv, nc);
    Xu = Xu / max(length(Xu), 1e-12); Xv = Xv / max(length(Xv), 1e-12);
    //                                                  
    var xsh = 0.0; let xnl = dot(nc, P.l.xyz); let xlt = vec2f(dot(P.l.xyz, Xu), dot(P.l.xyz, Xv)); let xll = length(xlt);
    if (P.x13dsuit_d.w > 0.0 && xnl > 0.0 && xll > 0.2) {
      let xdir = xlt / xll / P.x13dsuit_d.xy; let xrise = max(xnl, 0.12) / xll;
      for (var k = 1; k <= 5; k++) { let dist = 0.0006 * f32(k * k) + 0.0006; xsh = max(xsh, saturate(((x13dsuit_at(x13q + xdir * dist) - x0h) * x13k - xrise * dist - 0.0003) / (0.001 + dist * 0.2))); }
      xsh *= smoothstep(0.0, 0.15, xnl);
    }
    aoOut *= 1.0 - max(saturate((xm - x0h) * x13k / 0.003) * P.x13dsuit_c.z, xsh * P.x13dsuit_d.w);
    var xg = (Xu * (xa - xb) / (2.0 * x13s.x) * clamp(1.0 / max(lu, 1e-6), 0.8, 1.25) + Xv * (xc - xd) / (2.0 * x13s.y) * clamp(1.0 / max(lv, 1e-6), 0.8, 1.4)) * x13k * P.x13dsuit_c.y;
    let xl = length(xg); if (xl > 1.2) { xg *= (1.2 + 0.6 * (1.0 - exp((1.2 - xl) / 0.6))) / xl; }
    nn = normalize(nn - xg);
    h += x13h; hp += x13h;
  }`,
  );
  rep(
    '  oAttr[at + 6u] = u32(saturate(aoOut) * 65535.0 + 0.5);',
    `  oAttr[at + 6u] = u32(saturate(aoOut) * 65535.0 + 0.5);
  oAttr[at] = bitcast<u32>(x13uv.x); oAttr[at + 1u] = bitcast<u32>(x13uv.y); oAttr[at + 4u] = x13dsuit_T[x13r2 + 15u];
  let x13o = P.x13dsuit_a.z; let x13src = (P.d.y + S[o00 + 1u]) * 8u;
  oAttr[at + 5u] = oAttr[x13src + 5u];
  let xa0 = (P.d.y + S[o00 + 1u]) * 8u + 7u; let xa1 = (P.d.y + S[o10 + 1u]) * 8u + 7u; let xa2 = (P.d.y + S[o01 + 1u]) * 8u + 7u; let xa3 = (P.d.y + S[o11 + 1u]) * 8u + 7u;
  oAttr[at + 7u] = packN(mix(mix(unpackN(oAttr[xa0]), unpackN(oAttr[xa1]), fu), mix(unpackN(oAttr[xa2]), unpackN(oAttr[xa3]), fu), fv));
  let xr = P.d.y - (P.a.z - P.a.w) + x13o;
  oPrev[P.a.w + id + x13o] = vec4f(mix(mix(oPrev[xr + S[o00 + 1u]].xyz, oPrev[xr + S[o10 + 1u]].xyz, fu), mix(oPrev[xr + S[o01 + 1u]].xyz, oPrev[xr + S[o11 + 1u]].xyz, fu), fv), 0.0);`,
  );
  return ok ? c : null;
}
export function extendSuit(ctx, api, L, car) {
  if (!dq.has('suit') || !car || api.x13dsuit) return;
  const code = derive(CODE);
  if (!code) {
    ST.err = 'carrier shader changed';
    return;
  }
  api.x13dsuit = true;
  const dev = ctx.device,
    Q = dev.queue,
    BU = GPUBufferUsage,
    owned = [];
  const buf = (label, size, usage) => {
    const b = dev.createBuffer({
      label: 'x13dsuit ' + label,
      size: Math.ceil(size / 16) * 16,
      usage: usage | BU.COPY_DST,
    });
    owned.push(b);
    ST.mb += size / 1048576;
    return b;
  };
  const recs = [],
    hosts = [];
  let host = null,
    gpu = null,
    failed = false,
    frame = 0;
  const poolN = POOL,
    cacheAt = SLOTS * TABS;
  const slots = Array.from({ length: SLOTS }, (_, i) => ({ i, owner: null, used: 0, tab: null }));
  const fail = (e) => {
    failed = true;
    ST.err = String(e?.message || e);
    for (const D of recs)
      try {
        sync(D);
        restore(D);
      } catch {}
    ST.tris = 0;
  };
  dq.listen('suit', (q) => {
    ST.q = q;
  });
  ST.more = G.__budget?.add ? 0 : clamp(+(G.__cfg?.q ?? 0) || 0);
  G.__budget?.add?.({
    name: 'dense.more',
    kind: 'geometry',
    min: 0,
    max: 1,
    onCut: true,
    steps: 2,
    cost: {
      lock: [
        [0, 0],
        [1, 0.6],
      ],
      close: [
        [0, 0],
        [1, 0.02],
      ],
      '*': [
        [0, 0],
        [1, 0],
      ],
    },
    weight: { lock: 1.2, close: 1, '*': 0 },
    apply: (v) => {
      ST.more = clamp(+v || 0);
    },
    stats: () => ({ triangles: ST.more > 0 ? ST.tris : 0 }),
  });
  dq.report('suit', () => ({ tris: ST.tris, trisMax: ST.max, gpuMB: +ST.mb.toFixed(1) }));
  ST.stats = () => ({ tris: ST.tris, max: ST.max, mb: +ST.mb.toFixed(1), ms: Math.round(ST.ms), err: ST.err });
  function adopt(D) {
    const t0 = performance.now(),
      shot = D.who.shot;
    if (!SHOTS[shot] || D.h.committed) return;
    const tubes = [];
    for (const T of D.tubes) {
      if (!T.levels.length || (T.R.legs && !(T.R.slot >= 0)) || T.spec.kind !== 'arm') continue;
      const lay = layOf(T);
      if (!lay) continue;
      const lv = T.levels[0],
        area = T.C * (lv.vs[lv.nr - 1] - lv.vs[0]),
        e0 = Math.sqrt((2 * area * 0.8) / lv.tris);
      const rungs = (RUNGS[T.spec.kind] || RUNGS.leg)
        .filter((e) => e < e0 * 0.85)
        .map((e) => ({ e, m: (e0 / e) ** 2 }));
      if (!rungs.length) continue;
      const P = plan(T, lay, shot);
      const cuts = [0];
      for (let b = 1; b < NB; b++) cuts.push(Math.round((b * (lv.nr - 1)) / NB));
      cuts.push(lv.nr - 1);
      const X = { T, D, P, cuts, rungs, e0, want: -1, mask: 0, grids: new Map(), slot: null, at: 0 };
      T.x13d = X;
      tubes.push(X);
    }
    if (!tubes.length) return;
    D.x13d = { tubes, key: '', on: false, count: 0, sh: [0, 0], dirty: false, base: null };
    recs.push(D);
    ST.ms += performance.now() - t0;
  }
  /*                                                                                   */
  function reserve() {
    if (host || !recs.length) return;
    host = recs[0];
    const h = host.h;
    host.x13dPool = host.nV;
    const n = host.nV + poolN,
      au = new Uint32Array(n * 8),
      pos = new Float32Array(n * 3),
      own = new Int32Array(n);
    au.set(h.au);
    pos.set(h.pos.subarray(0, host.nV * 3));
    own.set(host.R.C.owner);
    Object.assign(h, { nV: n, cap: n, au, af: new Float32Array(au.buffer), pos });
    h.soft.rest = pos;
    host.R.C.owner = own;
    host.nV = n;
    ST.mb += (poolN * 108) / 1048576;
    const per = {};
    for (const D of recs)
      per[D.who.shot] = (per[D.who.shot] || 0) + D.x13d.tubes.reduce((n, X) => n + X.T.levels[0].tris, 0);
    for (const D of recs) {
      const mine = D.x13d.tubes.reduce((n, X) => n + X.T.levels[0].tris, 0),
        share = Math.min(1, Math.max(0.75, (1.15 * mine) / per[D.who.shot]));
      const own = D.maxI,
        extra = Math.ceil(Math.min(poolN * 1.4 * share, Math.max(...SHOTS[D.who.shot]) * 1.1, mine * 12)) * 3;
      const idx = new Uint32Array(D.h.idx.length + extra);
      idx.set(D.h.idx.subarray(0, own));
      D.h.idx = idx;
      D.leanS = own;
      D.maxI += extra;
      leanCap = Math.max(leanCap, D.maxI);
      D.x13d.H = {
        D,
        own,
        cap: D.maxI,
        get out() {
          return leanStage(this.cap);
        },
      };
      hosts.push(D.x13d.H);
      ST.mb += (extra * 4) / 1048576;
    }
  }
  /*                                                                 */
  function grid(X, r, mask) {
    const key = r * 64 + mask;
    let g = X.grids.get(key);
    if (g) return g;
    const T = X.T,
      lv = T.levels[0],
      M = T.R,
      s = Math.sqrt(X.rungs[r].m);
    const asp = T.C / lv.nc / ((lv.vs[lv.nr - 1] - lv.vs[0]) / lv.nr),
      su = Math.max(1, s * Math.sqrt(clamp(asp, 0.7, 1.8))),
      sv = Math.max(1, (s * s) / su);
    const sub = (xs, k, marks) => {
      const o = [];
      let acc = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i],
          b = xs[i + 1];
        acc += k;
        const n = Math.max(1, Math.floor(acc + 1e-6));
        acc -= n;
        for (let j = 0; j < n; j++) o.push(a + ((b - a) * j) / n);
      }
      const gap = ((xs[xs.length - 1] - xs[0]) / o.length) * 0.45,
        e = Math.max(0.0006, gap * 0.7);
      const add = [];
      for (const m of marks)
        for (const x of [m - e, m + e]) if (x > xs[0] + gap && x < xs[xs.length - 1] - gap) add.push(x);
      if (!add.length) return o;
      add.sort((a, b) => a - b);
      const kept = [];
      for (const x of add) if (!kept.length || x - kept[kept.length - 1] > e) kept.push(x);
      const out = [o[0]];
      let q = 0;
      for (let i = 1; i < o.length; i++) {
        const x = o[i];
        while (q < kept.length - 1 && kept[q + 1] <= x) q++;
        if (Math.abs(x - kept[q]) > gap && (q + 1 >= kept.length || Math.abs(x - kept[q + 1]) > gap)) out.push(x);
      }
      return out.concat(kept).sort((a, b) => a - b);
    };
    const us = sub(
        lv.us,
        su,
        X.P.umarks.map((u) => (((u / T.C) % 1) + 1) % 1),
      ),
      nc = us.length;
    us.push(1);
    const vs = [],
      part = [],
      wt = [];
    for (let b = 0; b < NB; b++) {
      const on = (mask >> b) & 1;
      let i = X.cuts[b];
      while (i < X.cuts[b + 1]) {
        let j = i + 1;
        while (j < X.cuts[b + 1] && lv.part[j] === lv.part[i]) j++;
        const seg = lv.vs.slice(i, j + 1);
        let ys = [];
        if (on) ys = sub(seg, sv, X.P.marks);
        else for (let k = 0; k < seg.length - 1; k += 3) ys.push(seg[k]);
        for (const y of ys) {
          vs.push(y);
          part.push(lv.part[i]);
          wt.push(on);
        }
        i = j;
      }
    }
    vs.push(lv.vs[lv.nr - 1]);
    part.push(part[part.length - 1]);
    wt.push(wt[wt.length - 1]);
    const nr = vs.length;
    if ((nc + 1 + nr) * TABW > TABS) return null;
    const ab = new ArrayBuffer((nc + 1 + nr) * TABW * 4),
      U = new Uint32Array(ab),
      F = new Float32Array(ab),
      du = T.C / T.cols;
    const pb = X.D.R.asset ? X.D.R.asset.p0 : X.D.h.p0;
    for (let i = 0; i <= nc; i++) {
      const ii = i % nc,
        un = us[ii],
        x = un * T.cols,
        c = Math.min(T.cols - 1, Math.floor(x)),
        f = x - c,
        o = i * TABW,
        st = us[ii + 1] - un;
      const [w, d] = hermite(-du, 0, du, 2 * du, f);
      U[o] = c;
      F[o + 1] = f;
      F[o + 2] = un * M.w - 0.5;
      F[o + 3] = Math.max(0.7, st * M.w * 0.6);
      F.set(w, o + 4);
      F.set(d, o + 8);
      F[o + 12] = us[i] * T.C;
      F[o + 13] = st * T.C * 0.6;
    }
    for (let k = 0; k < nr; k++) {
      const v = vs[k],
        S = T.S,
        j = rowAt(S, v),
        d = S[j + 1] - S[j],
        f = clamp((v - S[j]) / d),
        o = (nc + 1 + k) * TABW;
      const [w, dw] = hermite(j > 0 ? S[j - 1] : S[j], S[j], S[j + 1], j + 2 < T.rows ? S[j + 2] : S[j + 1], f);
      if (j === 0) {
        w[1] += w[0];
        w[0] = 0;
        dw[1] += dw[0];
        dw[0] = 0;
      }
      const st = k < nr - 1 ? vs[k + 1] - v : v - vs[k - 1];
      U[o] = j;
      F[o + 1] = f;
      F[o + 2] = (v - M.rect[1]) / M.dy - 0.5;
      F[o + 3] = Math.max(0.7, (st / M.dy) * 0.6);
      F.set(w, o + 4);
      F.set(dw, o + 8);
      F[o + 12] = v;
      F[o + 13] = st * 0.6;
      F[o + 14] = wt[k] && (wt[k - 1] ?? 1) ? 1 : 0;
      U[o + 15] = pb + part[k];
    }
    g = { nc, nr, cnt: (nc + 1) * nr, tris: nc * (nr - 1) * 2, tab: U, edge: X.rungs[r].e, key };
    if (X.grids.size > 4) X.grids.clear();
    X.grids.set(key, g);
    return g;
  }
  const estimate = (X, r) => {
    if (r < 0) return 0;
    let n = 0;
    for (let b = 0; b < NB; b++) n += (X.mask >> b) & 1;
    const m = X.rungs[r].m;
    return X.T.levels[0].tris * 1.05 * ((m * n) / NB + (0.4 * Math.sqrt(m) * (NB - n)) / NB);
  };
  function zoomOf(view) {
    try {
      const c = (ctx.camAt || ctx.film.cameraAt)(view.t);
      return Math.tan((c.fovY * Math.PI) / 360) / view.tanY;
    } catch {
      return 1;
    }
  }
  /*                                                                */
  function look(X, view) {
    const T = X.T,
      M = X.D.R.M,
      o = T.now,
      VP = view.viewProj,
      lv = T.levels[0];
    if (!VP) return { mask: 31, focus: 1 };
    const v0 = T.S[0],
      v1 = T.S[T.rows - 1],
      J = T.spec.joint ?? (v0 + v1) / 2,
      pv = [v0 + 0.08, J - 0.12, J, Math.min(J + 0.12, v1 - 0.01), v1 - 0.05];
    let mask = 0,
      focus = 0;
    const m = (T.rad * 1.25 + 0.02) / view.tanY;
    for (let b = 0; b < NB; b++)
      for (let s = 0; s <= 2; s++) {
        const a = lv.vs[X.cuts[b]],
          v = a + ((lv.vs[X.cuts[b + 1]] - a) * s) / 2;
        let i = 0;
        while (i < 3 && pv[i + 1] < v) i++;
        const f = clamp((v - pv[i]) / Math.max(pv[i + 1] - pv[i], 1e-3), -0.8, 1.8),
          p = [0, 1, 2].map((k) => o[i * 3 + k] + (o[i * 3 + 3 + k] - o[i * 3 + k]) * f);
        const ex = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12] - view.eye[0],
          ey = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13] - view.eye[1],
          ez = M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14] - view.eye[2];
        const cx = VP[0] * ex + VP[4] * ey + VP[8] * ez + VP[12],
          cy = VP[1] * ex + VP[5] * ey + VP[9] * ez + VP[13],
          cw = VP[3] * ex + VP[7] * ey + VP[11] * ez + VP[15];
        if (cw > 0 && Math.abs(cx) < cw + m / view.aspect && Math.abs(cy) < cw + m) {
          mask |= 1 << b;
          focus = Math.max(focus, 1.3 - 0.8 * clamp(Math.hypot(cx, cy) / cw - 0.3, 0, 1.2));
        }
      }
    return { mask, focus };
  }
  const release = (Z) => {
    Z.on = false;
    Z.key = '';
    for (const X of Z.tubes) X.g = null;
  };
  /*                                                          */
  function sync(D) {
    const Z = D.x13d,
      h = D.h;
    if (Z.on && (Z.base !== D.key || h.indexCount !== Z.mine || L.lod.LOD.ranges.get(D) !== Z.mtags)) release(Z);
    if (!Z.on && Z.base !== D.key) {
      Z.key = '';
      Z.base = D.key;
    }
  }
  function restore(D) {
    const Z = D.x13d;
    if (!Z?.on) return;
    const h = D.h;
    Q.writeBuffer(D.scene.bs[2], h.i0 * 4, D.out, 0, Z.count);
    h.indexCount = Z.count;
    h.lodShadow.first = Z.sh[0];
    h.lodShadow.count = Z.sh[1];
    for (const X of Z.tubes) {
      const T = X.T,
        lv = T.levels[T.level];
      T.rec.drawn = lv ? lv.tris + (T.x13?.tris || 0) : 0;
    }
    L.lod.tag(D, Z.tags || null);
    release(Z);
  }
  function select() {
    if (failed || !host?.scene) return;
    const view = L.lod.LOD.view,
      c = L.lod.cfg();
    if (!view) return;
    frame++;
    for (const D of recs) {
      const Z = D.x13d;
      if (!D.h.visible) {
        if (Z.on) release(Z);
        Z.base = null;
      } else sync(D);
      for (const X of Z.tubes) X.want = -1;
    }
    const live = recs.filter((D) => D.h.visible && D.scene && D.key);
    const z = zoomOf(view),
      near = sm(1.4, 3, z);
    const LS = G.__lodSoft,
      q = clamp(LS?.owns && LS.q != null ? +LS.q : ST.q),
      softK = L.lod.LOD.softK || 1;
    const shot = live[0]?.who.shot,
      allow = SHOTS[shot] || [0, 0];
    const lg = G.__loadGuard?.stage,
      loading = (lg && lg !== 'ready' && lg !== 'running') || (G.__lockGeo?.on && G.__lockGeo.cull?.state === 'idle');
    const off = loading || c.force != null || L.cfg.force != null || L.cfg.off;
    const top = allow[0] + (allow[1] - allow[0]) * near,
      low = LOW * near * (shot === 'lock' ? 0.5 : 1);
    const mq = ST.more || 0,
      held = shot === 'lock' && near < 1 && mq >= 0.5;
    const budget = off ? 0 : Math.max(held ? 0.3e6 : 0, low + (top - low) * q);
    const all = [];
    let max = 0;
    for (const D of live)
      for (const X of D.x13d.tubes) {
        const T = X.T;
        if (T.level >= T.levels.length) continue;
        max += T.levels[0].tris * (X.rungs[X.rungs.length - 1].m - 1);
        if (budget <= 0 || (T.fade ?? 1) < 0.5) continue;
        const { mask, focus } = look(X, view);
        if (!mask) continue;
        const px = ((c.error || 1) * softK) / T.k,
          errK = T.spec.kind === 'arm' ? 0.5 : 0.4;
        const f1 = T.spec.kind === 'arm' ? 0.4 : 0.36,
          fac = Math.pow(f1, q) * (1 - near) + Math.pow(0.5, q) * 1.2 * near;
        const lim = px * fac;
        let r = -1,
          prev = X.e0 * errK;
        for (let i = 0; i < X.rungs.length; i++) {
          if (prev > lim || (i === 0 && near > 0.3)) {
            r = i;
            prev = X.rungs[i].e * errK;
          } else break;
        }
        if (held) r = near < 0.3 ? 0 : Math.max(r, 0);
        X.want = r;
        X.mask = mask;
        X.pri = T.k * softK ** -1 * focus * (T.spec.kind === 'arm' ? 1.3 : 1);
        if (r >= 0) all.push(X);
      }
    ST.max = Math.min(max, poolN * 1.9);
    all.sort((a, b) => b.pri - a.pri);
    for (let i = SLOTS; i < all.length; i++) all[i].want = -1;
    const use = all.slice(0, SLOTS);
    const goal = use.map((X) => X.want);
    let tot = 0,
      verts = 0;
    const cost = (X, r) => (r < 0 ? 0 : Math.max(0, estimate(X, r) - X.T.levels[X.T.level].tris));
    for (const X of use) X.want = -1;
    const per = new Map();
    for (const X of use) per.set(X.D, { n: 0, cap: ((X.D.x13d.H.cap - X.D.x13d.H.own) / 3) * 0.95 });
    const lead = near > 0.5 ? 2 : 0;
    for (let r0 = 0; r0 < 5 + lead; r0++)
      use.forEach((X, i) => {
        const r = r0 - (i ? lead : 0);
        if (r < 0) return;
        if (goal[i] < r || X.want !== r - 1) return;
        const d = cost(X, r) - cost(X, r - 1),
          dv = (estimate(X, r) - estimate(X, r - 1)) / 2,
          p = per.get(X.D);
        if (tot + d > budget * (r && (i || !lead) ? 1 : 1.2) || verts + dv > poolN || p.n + d > p.cap) return;
        X.want = r;
        tot += d;
        verts += dv;
        p.n += d;
      });
    const amp = Math.max(near, held ? 1 : sm(0, 0.35, q) * (0.7 + (shot === 'close' ? 0.3 * mq : 0)));
    let used = 0,
      tris = 0;
    for (const X of use) {
      X.ng = X.want >= 0 ? grid(X, X.want, X.mask) : null;
      while (X.want >= 0 && (!X.ng || used + X.ng.cnt > poolN)) X.ng = --X.want >= 0 ? grid(X, X.want, X.mask) : null;
      if (!X.ng) continue;
      X.nat = used;
      used += X.ng.cnt;
      if (!X.slot || X.slot.owner !== X) {
        const s = slots.filter((s) => !s.owner || s.owner.want < 0).sort((a, b) => a.used - b.used)[0];
        if (!s) {
          X.ng = null;
          X.want = -1;
          continue;
        }
        if (s.owner) s.owner.slot = null;
        s.owner = X;
        s.baked = false;
        s.tab = null;
        X.slot = s;
      }
      X.slot.used = frame;
    }
    const need = (D) => D.x13d.tubes.reduce((n, X) => n + (X.want >= 0 && X.ng ? X.ng.tris * 3 : 0), 0);
    for (const D of live) if (!need(D)) restore(D);
    const order = live.filter(need);
    for (const D of order) {
      const Z = D.x13d;
      let key = '';
      for (const X of Z.tubes) {
        const g = X.want >= 0 ? X.ng : null;
        X.g = g;
        if (g) {
          X.at = X.nat;
          key += g.key + '@' + X.at;
        }
        key += ',';
      }
      if (Math.abs((Z.amp ?? -1) - amp) > 0.01) {
        Z.amp = amp;
        Z.dirty = true;
      }
      if (key !== Z.key && !write(D, key)) {
        restore(D);
        for (const X of Z.tubes) X.g = null;
      }
      for (const X of Z.tubes)
        if (X.g) {
          const T = X.T;
          T.rec.drawn = X.g.tris + (T.x13?.tris || 0);
          tris += Math.max(0, X.g.tris - T.levels[T.level].tris);
        }
    }
    ST.tris = tris;
  }
  function write(D, key) {
    const Z = D.x13d,
      h = D.h,
      v0 = h.v0,
      pool = host.h.v0 + host.x13dPool;
    let total = D.rest.length;
    for (const T of D.tubes) {
      const lv = T.levels[T.level];
      total +=
        (T.x13d?.g ? T.x13d.g.tris * 3 : (lv ? lv.I : T.far ? T.low : T.base).length) +
        (lv && T.x13 ? T.x13.idx.length : 0);
    }
    const H = Z.H;
    if (H.cap < total) return false;
    if (!Z.on) {
      Z.count = h.indexCount;
      Z.sh = [h.lodShadow.first, h.lodShadow.count];
      Z.tags = L.lod.LOD.ranges.get(D);
      Z.base = D.key;
    }
    const i0 = h.i0,
      o = H.out;
    let n = 0;
    const tags = [];
    const put = (I) => {
      for (let i = 0; i < I.length; i++) o[n++] = I[i] + v0;
    };
    put(D.rest);
    for (const T of D.tubes) {
      const s = n,
        lv = T.levels[T.level],
        g = T.x13d?.g;
      if (g) {
        const { nc, nr } = g,
          w = nc + 1,
          b0 = pool + T.x13d.at,
          fw = T.wind > 0;
        for (let r = 0; r < nr - 1; r++)
          for (let i = 0; i < nc; i++) {
            const a = b0 + r * w + i,
              b = a + 1,
              c = a + w + 1,
              d = a + w;
            if (fw) {
              o[n++] = a;
              o[n++] = b;
              o[n++] = c;
              o[n++] = a;
              o[n++] = c;
              o[n++] = d;
            } else {
              o[n++] = a;
              o[n++] = c;
              o[n++] = b;
              o[n++] = a;
              o[n++] = d;
              o[n++] = c;
            }
          }
      } else put(lv ? lv.I : T.far ? T.low : T.base);
      if (lv && T.x13) put(T.x13.idx);
      if (lv) tags.push({ start: i0 + s, count: n - s, level: T.level + (T.spec.first || 0), blend: T.blend });
    }
    Q.writeBuffer(D.scene.bs[2], i0 * 4, o, 0, n);
    h.indexCount = n;
    Z.mine = n;
    h.lodShadow.first = i0;
    h.lodShadow.count = n;
    L.lod.tag(D, tags);
    Z.mtags = L.lod.LOD.ranges.get(D);
    Z.on = true;
    Z.key = key;
    Z.dirty = true;
    return true;
  }
  function init() {
    if (gpu) return gpu;
    const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
      rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } }),
      un = { binding: 0, visibility: 4, buffer: { hasDynamicOffset: true } };
    const pipe = (src, entry, entries) => {
      const lay = dev.createBindGroupLayout({ entries });
      const mod = dev.createShaderModule({ code: src, label: 'x13dsuit ' + entry });
      mod.getCompilationInfo?.().then((i) => {
        const e = i.messages.find((m) => m.type === 'error');
        if (e) fail(e.message + ' @' + e.lineNum);
      });
      return {
        lay,
        p: dev.createComputePipeline({
          label: 'x13dsuit ' + entry,
          layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
          compute: { module: mod, entryPoint: entry },
        }),
      };
    };
    gpu = {
      main: pipe(code, 'main', [un, ro(1), ro(2), ro(3), rw(4), rw(5), rw(6), ro(7)]),
      bake: pipe(bakeCode(), 'x13dsuit_bake', [un, ro(1), ro(2), rw(3)]),
      store: buf('relief', (cacheAt + SLOTS * CW * CH) * 4, BU.STORAGE),
      ub: buf('params', SLOTS * 512, BU.UNIFORM),
      pb: new ArrayBuffer(SLOTS * 512),
    };
    return gpu;
  }
  function run(enc, D) {
    const Z = D.x13d,
      g = init(),
      sc = D.scene,
      pool = host.h.v0 + host.x13dPool;
    Z.bg ||= dev.createBindGroup({
      layout: g.main.lay,
      entries: [
        { binding: 0, resource: { buffer: g.ub, size: 256 } },
        ...[D.sb, D.hb, D.R.wb, sc.bs[0], sc.bs[1], sc.prev, g.store].map((b, i) => ({
          binding: i + 1,
          resource: { buffer: b },
        })),
      ],
    });
    const stride = Math.floor(sc.bs[0].size / 12) - sc.defBase;
    const pass = enc.beginComputePass({ label: 'x13dsuit' });
    for (const X of Z.tubes) {
      if (!X.g) continue;
      const T = X.T,
        s = X.slot,
        M = T.R,
        at = s.i * 512,
        ca = cacheAt + s.i * CW * CH;
      const U = new Uint32Array(g.pb, at, 128),
        F = new Float32Array(g.pb, at, 128);
      U.set(new Uint32Array(D.pb, T.levels[T.level].slot * 256, 44));
      const kind = T.spec.kind,
        cw = kind === 'leg' ? 448 : CW,
        ch = kind === 'leg' ? 656 : 576;
      if (!s.baked) {
        X.fb ||= (() => {
          const b = buf('plan', X.P.data.byteLength, BU.STORAGE);
          Q.writeBuffer(b, 0, X.P.data);
          X.P.data = null;
          return b;
        })();
        X.bb ||= dev.createBindGroup({
          layout: g.bake.lay,
          entries: [
            { binding: 0, resource: { buffer: g.ub, size: 48 } },
            { binding: 1, resource: { buffer: X.fb } },
            { binding: 2, resource: { buffer: D.hb } },
            { binding: 3, resource: { buffer: g.store } },
          ],
        });
        U.set([cw, ch, ca, 0, T.levels[0].map, M.w, M.h, 0], 64);
        F.set([M.sleeve ? 0.6 : 0, 0, 0, 0], 72);
        pass.setPipeline(g.bake.p);
        pass.setBindGroup(0, X.bb, [at + 256]);
        pass.dispatchWorkgroups(Math.ceil(cw / 8), Math.ceil(ch / 8));
        s.baked = true;
      }
      if (s.tab !== X.g) {
        Q.writeBuffer(g.store, s.i * TABS * 4, X.g.tab);
        s.tab = X.g;
      }
      const v = pool + X.at;
      U.set([X.g.nc, X.g.nr, v, v - sc.defBase], 0);
      U[9] = T.levels[0].map;
      U.set([s.i * TABS, s.i * TABS + (X.g.nc + 1) * TABW, stride, 0, ca, cw, ch, 0], 44);
      const soft = clamp((X.g.edge - 0.002) / 0.006, 0, 0.4);
      F.set(
        [
          Z.amp * (T.fade ?? 1),
          kind === 'arm' ? 1.7 : 2.0,
          0.25,
          soft,
          T.C,
          M.rect[3] - M.rect[1],
          M.rect[1],
          0.35 * (1 - soft * 1.5),
        ],
        52,
      );
      pass.setPipeline(g.main.p);
      pass.setBindGroup(0, Z.bg, [at]);
      const wg = Math.ceil(X.g.cnt / 64);
      pass.dispatchWorkgroups(Math.min(wg, 65535), Math.ceil(wg / 65535));
    }
    pass.end();
    Q.writeBuffer(g.ub, 0, g.pb);
    Z.dirty = false;
  }
  const handle0 = api.handle,
    commit0 = api.commit,
    flush0 = api.flush,
    dispose0 = api.dispose;
  api.handle = function (d, make) {
    const h = handle0.call(this, d, make);
    const D = h?.ch?.denseSuit;
    if (D && !D.x13d && !failed && !host)
      try {
        adopt(D);
      } catch (e) {
        fail(e);
      }
    return h;
  };
  const mc = ctx.mesh?.commit;
  if (!mc) {
    api.x13dsuit = false;
    api.handle = handle0;
    return;
  }
  ctx.mesh.commit = function (...a) {
    if (!failed)
      try {
        reserve();
      } catch (e) {
        fail(e);
      }
    return mc.apply(this, a);
  };
  const hook = () => {
    try {
      select();
    } catch (e) {
      fail(e);
    }
  };
  L.lod.LOD.hooks.frame.push(hook);
  api.commit = function (sc) {
    const r = commit0.call(this, sc);
    /*hitchfix*/ if (!failed && host)
      try {
        init();
      } catch (e) {
        fail(e);
      } /*/hitchfix*/
    for (const D of recs) {
      Object.assign(D.x13d, { bg: null, on: false, key: '', base: null });
      for (const X of D.x13d.tubes) {
        X.bb = null;
        X.g = null;
        X.grids.clear();
      }
    }
    return r;
  };
  api.flush = function (enc) {
    const todo = [];
    if (!failed && host) {
      for (const D of recs)
        if (D.x13d.on) {
          sync(D);
          if (D.x13d.on && D.h.visible && (D.dirty || D.R.queued || D.x13d.dirty)) {
            D.dirty = true;
            todo.push(D);
          }
        }
    }
    const r = flush0.call(this, enc);
    for (const D of todo)
      if (!failed && D.x13d.on && D.R.a && !D.dirty)
        try {
          run(enc, D);
        } catch (e) {
          fail(e);
        }
    return r;
  };
  api.dispose = function () {
    const H = L.lod.LOD.hooks.frame,
      i = H.indexOf(hook);
    if (i >= 0) H.splice(i, 1);
    owned.forEach((b) => b.destroy());
    owned.length = 0;
    recs.length = 0;
    gpu = null;
    host = null;
    api.x13dsuit = false;
    return dispose0.call(this);
  };
}
/*leanmem*/
var leanCap = 0,
  leanOut = new Uint32Array(0);
function leanStage(n) {
  if (leanOut.length < n) leanOut = new Uint32Array(Math.max(n, leanCap));
  return leanOut;
}
