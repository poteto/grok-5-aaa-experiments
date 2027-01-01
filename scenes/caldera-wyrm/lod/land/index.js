import CFG from './config.js';
import SET from './settings.js';
import { loadAsset } from '../../engine/util.js';
import { parsePack } from '../../world/codec.js';
import { LOD_WGSL } from '../shared.js';
import { TERR, chunk } from '../../world/maps.js';
import { worldJob } from '../../fast/world/pool.js';

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
const fetchRelief = () => {
  const p = loadAsset(new URL('./relief.bin', import.meta.url).href);
  p.catch(() => {});
  return p;
};
let pending = inWorker ? null : fetchRelief();
const relief = () => (pending ||= fetchRelief());
let prepP = null;

const f = (x) => (+x).toFixed(5);
const NL = 6;

const TUNE = [
  'normal',
  'keep',
  'keepRock',
  'cavity',
  'sunCav',
  'aoLift',
  'shadow',
  'sunLift',
  'tone',
  'gain',
  'lodBias',
  'clay',
  'anchor',
  'gate',
  'comp',
  'on',
  'expose',
  'steepK',
  'nGain',
  'pad',
];
const PIECE = { cavity: 'cavity', sunCav: 'cavity', shadow: 'shadow', tone: 'tone', on: 'shade' };

let S = null;

export function options(E) {
  const u = E.ctx?.options?.land || {};
  const o = { ...SET, ...(CFG.rich ? SET.rich : {}), ...CFG.opt, ...u };
  o.off = new Set([...(CFG.off || []), ...(u.off || [])]);
  return o;
}

export function prepare(E) {
  const O = options(E);
  if (O.off.has('land') || O.enabled === false) {
    prepP = null;
    return;
  }
  const amp = O.off.has('relief') ? 0 : O.amp;
  const key = [amp, O.vary, O.errGain].join(',');
  prepP = {
    key,
    p: relief().then((buf) => {
      const copy = buf.slice(0);
      return worldJob('lodLand', [copy, amp, O.vary, O.errGain], { prio: 1, transfer: [copy], local: () => null });
    }),
  };
  prepP.p.catch(() => {});
}

export async function load(E, maps, H) {
  const t0 = performance.now();
  const O = options(E);
  if (O.off.has('land') || O.enabled === false) {
    S = null;
    return;
  }
  const amp = O.off.has('relief') ? 0 : O.amp;
  const key = [amp, O.vary, O.errGain].join(',');
  let pre = null;
  if (prepP && prepP.key === key) {
    pre = await prepP.p;
    prepP = null;
  } else {
    const buf = await relief();
    const copy = buf.slice(0);
    pre = await worldJob('lodLand', [copy, amp, O.vary, O.errGain], { prio: 1, transfer: [copy], local: () => null });
  }
  const { meta, fields } = pre || parsePack(await relief());
  const { x0, z0, nx, nz, q } = meta,
    W = nx * 4,
    Hh = nz * 4;
  S = {
    E,
    O,
    meta,
    F: fields,
    x0,
    z0,
    nx,
    nz,
    q,
    W,
    H: Hh,
    maps,
    ground: H,
    tex: [],
    t0,
    loadMs: 0,
    pre,
    stats: { tris: 0, levels: [], clusters: 0, overflow: 0, cullMs: 0 },
  };
  if (!pre && amp !== 1) {
    const d = fields.d;
    for (let i = 0; i < d.length; i++) d[i] *= amp;
  }
  buildTables(S);
  await bake(S);
  if (O.syncLoad) await E.device.queue.onSubmittedWorkDone();
  S.loadMs = performance.now() - t0;
}

export function seat(x, z) {
  if (!S || !S.F || S.O.off.has('seat')) return 0;
  const { x0, z0, nx, nz, q, W, H, F, A } = S;
  const i = Math.floor(x - x0),
    j = Math.floor(z - z0);
  if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) return 0;
  const a = A[j * nx + i];
  if (a <= 0) return 0;
  const u = Math.round((x - x0) / q),
    v = Math.round((z - z0) / q),
    r = Math.round(0.75 / q);
  let s = 0,
    lo = 1e9;
  for (let b = -1; b <= 1; b++)
    for (let c = -1; c <= 1; c++) {
      const d = F.d[Math.min(H - 1, v + b * r) * W + Math.min(W - 1, u + c * r)];
      s += d;
      if (d < lo) lo = d;
    }
  return ((s / 9) * 0.6 + lo * 0.4) * a;
}

function buildTables(S) {
  const { nx, nz, x0, z0, F, meta, O, pre } = S;
  const C = 8;
  let A, G, cw, ch;
  if (pre) {
    A = S.A = pre.A;
    S.curve = pre.curve;
    S.e1 = pre.e1;
    S.beta = pre.beta;
    G = S.G = pre.G;
    cw = S.cw = pre.cw;
    ch = S.ch = pre.ch;
  } else {
    const M = F.mask;
    A = new Float32Array(nx * nz);
    for (let k = 0; k < A.length; k++) {
      const t = Math.min(1, M[k] / 0.25);
      A[k] = t * t * (3 - 2 * t);
    }
    S.A = A;
    const cv = meta.curve.map((c) => c[1] * O.errGain * (O.amp || 1));
    S.curve = cv;
    const e1 = Math.min(S.q * 2 * 0.4, Math.max(cv[0], S.q * 2 * 0.12)),
      beta = Math.min(1.1, Math.max(0.6, Math.log2(Math.max(cv[3], e1 * 1.5) / e1) / 3));
    S.e1 = e1;
    S.beta = beta;
    cw = nx / C;
    ch = nz / C;
    G = new Float32Array(cw * ch);
    const Wt = new Float32Array(cw * ch);
    for (let k = 0; k < cw * ch; k++) {
      let s = 0,
        n = 0;
      for (let l = 1; l <= 3; l++) {
        const e = F.err[l * cw * ch + k];
        if (e > 0) {
          s += Math.log2(e / meta.curve[l - 1][1]);
          n++;
        }
      }
      if (n) {
        G[k] = s / n;
        Wt[k] = 1;
      }
    }
    const blur = (a, r) => {
      const o = new Float32Array(a.length),
        t = new Float32Array(a.length);
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          let s = 0;
          for (let d = -r; d <= r; d++) s += a[j * cw + Math.min(cw - 1, Math.max(0, i + d))];
          t[j * cw + i] = s / (2 * r + 1);
        }
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          let s = 0;
          for (let d = -r; d <= r; d++) s += t[Math.min(ch - 1, Math.max(0, j + d)) * cw + i];
          o[j * cw + i] = s / (2 * r + 1);
        }
      return o;
    };
    const gw = blur(G, 3),
      ww = blur(Wt, 3);
    G = gw.map((v, k) => Math.max(-O.vary, Math.min(O.vary * 0.6, (ww[k] > 0.01 ? v / ww[k] : 0) / beta)));
    G = blur(blur(G, 3), 3);
    S.G = G;
    S.cw = cw;
    S.ch = ch;
  }
  const act = new Uint8Array(cw * ch),
    lo = new Float32Array(cw * ch),
    hi = new Float32Array(cw * ch),
    hc = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      let a = 0;
      for (let b = -1; b <= C; b++)
        for (let c = -1; c <= C; c++) {
          const v = A[Math.min(nz - 1, Math.max(0, j * C + b)) * nx + Math.min(nx - 1, Math.max(0, i * C + c))];
          if (v > a) a = v;
        }
      let l = 1e9,
        h = -1e9;
      for (let b = 0; b <= C; b += 2)
        for (let c = 0; c <= C; c += 2) {
          const v = S.ground(x0 + i * C + c, z0 + j * C + b);
          if (v < l) l = v;
          if (v > h) h = v;
        }
      const k = j * cw + i;
      act[k] = a > 0 ? 1 : 0;
      lo[k] = l - 6;
      hi[k] = h + 7;
      hc[k] = (l + h) / 2;
    }
  S.hc = hc;
  const vis = F.vis ? Uint16Array.from(F.vis) : new Uint16Array(cw * ch).fill(0xffff);
  const pyr = [{ w: cw, h: ch, act, lo, hi, g: G, vis }];
  while (pyr.length < 7) {
    const p = pyr[pyr.length - 1],
      w = Math.ceil(p.w / 2),
      h = Math.ceil(p.h / 2),
      n = {
        w,
        h,
        act: new Uint8Array(w * h),
        lo: new Float32Array(w * h).fill(1e9),
        hi: new Float32Array(w * h).fill(-1e9),
        g: new Float32Array(w * h).fill(-9),
        vis: new Uint16Array(w * h),
      };
    for (let j = 0; j < p.h; j++)
      for (let i = 0; i < p.w; i++) {
        const a = j * p.w + i,
          b = (j >> 1) * w + (i >> 1);
        n.act[b] |= p.act[a];
        n.vis[b] |= p.vis[a];
        n.lo[b] = Math.min(n.lo[b], p.lo[a]);
        n.hi[b] = Math.max(n.hi[b], p.hi[a]);
        n.g[b] = Math.max(n.g[b], p.g[a]);
      }
    pyr.push(n);
  }
  S.pyr = pyr;
  S.buf = [0, 1, 2].map(() => new Float32Array(MAXI * 4));
  S.cnt = [0, 0, 0];
  S.roots = [];
}

const head = (S) => `
const ll_O = vec2f(${f(S.x0)}, ${f(S.z0)}); const ll_N = vec2f(${f(S.W)}, ${f(S.H)}); const ll_Q = ${f(S.q)};
fn ll_uv(p: vec2f) -> vec2f { return ((p - ll_O) / ll_Q + 0.5) / ll_N; }
//
fn ll_enc(g: vec2f) -> vec2f { let e = g / (1.0 + abs(g) * 0.5); return clamp(e * 0.25 + 0.5, vec2f(0), vec2f(1)); }
fn ll_dec(e0: vec2f) -> vec2f { let e = (e0 - 0.5) * 4.0; return e / max(1.0 - abs(e) * 0.5, vec2f(0.08)); }
`;

async function bake(S) {
  const { E, F, W, H, O, maps } = S,
    g = E.g,
    dev = g.d;
  const hfn = maps.tN ? 'w_terr' : 'worldHeight';
  const core = E.wgsl() + chunk(E.W) + (maps.tN ? TERR : '');
  const bindW = maps.tN ? { w_tN: maps.tN } : {};
  const tex = (w, h, fmt, o) => {
    const t = g.tex(w, h, fmt, o);
    S.tex.push(t);
    return t;
  };
  const tmp = [];
  const up = (w, h, data, fmt, o) => {
    const t = g.upload(w, h, data, fmt, o);
    tmp.push(t);
    return t;
  };
  const tD = up(W, H, F.d, 'r32float');
  const ctl = new Float32Array(S.cw * S.ch * 4);
  for (let k = 0; k < S.cw * S.ch; k++) {
    ctl[k * 4] = S.G[k];
    ctl[k * 4 + 1] = S.hc[k];
  }
  S.tC = tex(S.cw, S.ch, 'rgba16float');
  dev.queue.writeTexture({ texture: S.tC.t }, maps.f16(ctl), { bytesPerRow: S.cw * 8 }, [S.cw, S.ch]);
  const a8 = S.pre
    ? S.pre.a8
    : (() => {
        const a = new Uint8Array(S.nx * S.nz * 4);
        for (let k = 0; k < S.nx * S.nz; k++) {
          a[k * 4] = Math.round(S.A[k] * 255);
          a[k * 4 + 1] = Math.round(F.mask[k] * 255);
        }
        return a;
      })();
  S.tA = tex(S.nx, S.nz, 'rgba8unorm');
  dev.queue.writeTexture({ texture: S.tA.t }, a8, { bytesPerRow: S.nx * 4 }, [S.nx, S.nz]);
  const tr = S.pre
    ? S.pre.tr
    : (() => {
        const t = new Uint8Array(W * H);
        for (let k = 0; k < (W * H) / 4; k++) {
          t[k * 4] = Math.max(0, Math.min(255, Math.round(F.tone[k] * 127 + 128)));
          t[k * 4 + 1] = Math.round(F.rock[k] * 255);
        }
        return t;
      })();
  const tT = up(W / 2, H / 2, tr, 'rgba8unorm');
  S.pre = null;
  S.tH = tex(W, H, 'r32float', { mips: NL });
  S.tN = tex(W, H, 'rgba8unorm', { mips: 7 });
  S.tM = tex(W / 2, H / 2, 'rgba8unorm', { mips: 6 });
  const tL = g.tex(W, H, 'rgba16float', { mips: 7 });
  tmp.push(tL);
  const HD =
    head(S) +
    `@in tex ll_a; fn ll_A(p: vec2f) -> vec4f { return textureSampleLevel(ll_a, sLin, (p - ll_O) / (ll_N * ll_Q), 0.0); }\n`;
  const k0 = g.compute(
    'lod-land/height',
    core +
      HD +
      `@in tex tD; @out tex oH: r32float; @out tex oL: rgba16float;
fn ll_cub(p: vec2f) -> f32 { return ${hfn}(p); }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = ll_O + vec2f(id.xy) * ll_Q; let b = ll_cub(p); let d = textureLoad(tD, id.xy, 0).x;
  textureStore(oH, id.xy, vec4f(b + d)); textureStore(oL, id.xy, vec4f(d, 0, 0, 0)); }`,
  );
  const k1 = g.compute(
    'lod-land/level',
    core +
      HD +
      `@in tex tL; @in uniform U: vec4f; @out tex oH: r32float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dm = textureDimensions(oH); if (id.x >= dm.x || id.y >= dm.y) { return; }
  let s = exp2(U.x); let p = ll_O + vec2f(id.xy) * ll_Q * s;

  let r = ll_Q * s * U.y; let o = r * 0.5;
  var d = textureSampleLevel(tL, sLin, ll_uv(p), 0.0).x;
  if (U.y > 0.0) { let m = max(U.x - 1.0, 0.0) + log2(U.y * 2.0);
    d = 0.25 * (textureSampleLevel(tL, sLin, ll_uv(p + vec2f(o, o)), m).x + textureSampleLevel(tL, sLin, ll_uv(p + vec2f(-o, o)), m).x + textureSampleLevel(tL, sLin, ll_uv(p + vec2f(o, -o)), m).x + textureSampleLevel(tL, sLin, ll_uv(p - vec2f(o, o)), m).x);
    }
  d *= min(1.0, ll_A(p).x * 2.0);
  textureStore(oH, id.xy, vec4f(${hfn}Coarse(p, ll_Q * s * U.z) + d)); }`,
  );
  const k2 = g.compute(
    'lod-land/shade',
    core +
      HD +
      `@in tex tH; @in tex tL; @out tex oN: rgba8unorm;
fn hh(c: vec2i) -> f32 { return textureLoad(tH, clamp(c, vec2i(0), vec2i(ll_N) - 1), 0).x; }
fn dl(c: vec2i) -> f32 { return textureLoad(tL, clamp(c, vec2i(0), vec2i(ll_N) - 1), 0).x; }
fn hs(p: vec2f, l: f32) -> f32 {
  return textureSampleLevel(tH, sLin, ((p - ll_O) / (ll_Q * exp2(l)) + 0.5) / (ll_N / exp2(l)), l).x;
}
fn dd(p: vec2f, l: f32) -> f32 { return textureSampleLevel(tL, sLin, ll_uv(p), l).x; }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let p = ll_O + vec2f(id.xy) * ll_Q; let h = hh(c);
  if (ll_A(p).x <= 0.0) { textureStore(oN, id.xy, vec4f(0.5, 0.5, 0.5, 1.0)); return; }
  let gx = (dl(c + vec2i(1, 0)) - dl(c - vec2i(1, 0))) + 0.5 * (dl(c + vec2i(1, 1)) - dl(c - vec2i(1, 1)) + dl(c + vec2i(1, -1)) - dl(c + vec2i(-1, 1)));
  let gz = (dl(c + vec2i(0, 1)) - dl(c - vec2i(0, 1))) + 0.5 * (dl(c + vec2i(1, 1)) - dl(c - vec2i(1, 1)) + dl(c + vec2i(-1, 1)) - dl(c - vec2i(-1, 1)));
  let n = vec2f(gx, gz) / (4.0 * ll_Q);

  let d0 = textureLoad(tL, c, 0).x;
  var occ6 = 0.0;
  for (var k = 0; k < 6; k++) {
    let an = f32(k) * 1.0472 + 0.3; let dir = vec2f(cos(an), sin(an));
    let a1 = (dd(p + dir * 0.4, 0.0) - d0) / 0.4; let a2 = (dd(p + dir * 1.5, 1.5) - d0) / 1.5;
    let a3 = (dd(p + dir * 5.0, 3.0) - d0) / 5.0;
    let hz = max(max(a1 * 0.8, a2), a3 * 1.3);
    occ6 += hz / sqrt(1.0 + hz * hz);
  }
  occ6 /= 6.0;
  let cav = (d0 - dd(p, 4.0)) * 0.5 - (occ6 - 0.12) * 2.2;

  let sd = normalize(SUN.xz); let tn = SUN.y / length(SUN.xz);
  var t = 0.3; var occ = -1.0; var l = 0.0;
  for (var i = 0; i < 28; i++) {
    let q = p + sd * t; let e = (hs(q, floor(l)) - (h + 0.03 + t * tn)) / t;
    occ = max(occ, e); t = t * 1.17 + 0.12; l = clamp(log2(t / 3.0), 0.0, 4.0);
  }
  let vis = 1.0 - smoothstep(-0.04, 0.04, occ);
  textureStore(oN, id.xy, vec4f(ll_enc(n), clamp(0.5 + cav * 0.5, 0.0, 1.0), vis)); }`,
  );
  const k3 = g.compute(
    'lod-land/mat',
    core +
      HD +
      `@in tex tT; @in tex tN; @out tex oM: rgba8unorm;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = ll_O + (vec2f(id.xy) * 2.0 + 0.5) * ll_Q; let t = textureLoad(tT, id.xy, 0); let a = ll_A(p);
  let n = textureSampleLevel(tN, sLin, ll_uv(p), 3.0);
  textureStore(oM, id.xy, vec4f(t.x, t.y, a.x, n.w)); }`,
  );
  const [K0, K1, K2, K3] = await Promise.all([k0, k1, k2, k3]);
  const B = { ...bindW, ll_a: S.tA };
  g.dispatch(K0, { ...B, tD, oH: S.tH, oL: tL }, W / 8, H / 8);
  g.mips(tL);
  for (let l = 1; l < NL; l++) {
    const u = g.ubo(16);
    dev.queue.writeBuffer(
      u,
      0,
      new Float32Array([l, O.filt ?? (l <= 2 ? 0.15 : 0.3), O.bfilt ?? (l <= 3 ? 0 : 0.5), 0]),
    );
    tmp.push(u);
    g.dispatch(K1, { ...B, tL, U: u, oH: S.tH.mip(l) }, Math.ceil((W >> l) / 8), Math.ceil((H >> l) / 8));
  }
  g.dispatch(K2, { ...B, tH: S.tH, tL, oN: S.tN }, W / 8, H / 8);
  g.mips(S.tN);
  g.dispatch(K3, { ...B, tT, tN: S.tN, oM: S.tM }, W / 16, H / 16);
  g.mips(S.tM);
  S.U = g.ubo(112);
  S.u = new Float32Array(28);
  S.tex.push(S.U);
  S.tune = (o = {}) => {
    Object.assign(O, o);
    TUNE.forEach((k, i) => {
      S.u[8 + i] = O.off.has(PIECE[k]) ? 0 : +(O[k] ?? 0);
    });
    dev.queue.writeBuffer(S.U, 0, S.u);
  };
  S.tune();
  Object.assign(g.named, { ll_h: S.tH, ll_n: S.tN, ll_m: S.tM, ll_a: S.tA, ll_c: S.tC, ll_u: S.U });
  for (const t of tmp) t.destroy();
  S.memMB = (W * H * 4 * 1.34 * 2 + W * H * 1.34 + S.nx * S.nz * 4) / 1048576;
}

const MAXI = 40000;
export function begin(cam, R) {
  if (!S || !S.frame) return;
  const fr = S.frame,
    e = cam.eye;
  S.eye = e;
  S.R = R;
  const tau = S.E.lod ? S.E.lod.px('land', fr) : 1,
    k = S.E.lod ? S.E.lod.k(fr) : 540 / cam.ty;
  S.c0 = 1 + Math.log2(tau / (k * S.e1)) / S.beta + S.O.bias;
  S.b0 = -Math.log2(0.5 * R * S.q);
  S.roots.length = 0;
  S.taken = 0;
  S.cls = null;
  const lr = Math.hypot(...cam.r),
    lu = Math.hypot(...cam.u),
    tx = lr * 1.04,
    ty = lu * 1.04;
  S.fr = {
    f: cam.f,
    r: cam.r.map((v) => v / lr),
    u: cam.u.map((v) => v / lu),
    tx,
    ty,
    sx: Math.hypot(1, tx),
    sy: Math.hypot(1, ty),
  };
  V.set(e, 0);
  V.set(S.fr.f, 3);
  V.set(S.fr.r, 6);
  V.set(S.fr.u, 9);
  V[12] = tx;
  V[13] = ty;
  V[14] = S.fr.sx;
  V[15] = S.fr.sy;
  S.vbit = 0xffff;
  const B = S.meta.visBox;
  if (B && S.E.lod && S.O.occl && !S.O.off.has('occl')) {
    const sh = S.E.lod.shot(fr),
      b = B[sh],
      m = 6;
    if (e[0] > b[0] - m && e[1] > b[1] - m && e[2] > b[2] - m && e[0] < b[3] + m && e[1] < b[4] + m && e[2] < b[5] + m)
      S.vbit = 1 << sh;
  }
  S.tc = 0;
}

const box = { lo: 0, hi: 0, g: 0, act: 0, vis: 0, out: false };
function query(x, z, s) {
  const { x0, z0, nx, nz, pyr } = S;
  if (x + s <= x0 || z + s <= z0 || x >= x0 + nx || z >= z0 + nz) {
    box.act = 0;
    box.out = true;
    box.vis = 0xffff;
    return box;
  }
  box.out = false;
  let l = 0;
  while (l < pyr.length - 1 && (8 << l) * 2 < s) l++;
  const P = pyr[l],
    c = 8 << l;
  const i0 = Math.max(0, Math.floor((x - x0) / c)),
    i1 = Math.min(P.w - 1, Math.floor((x + s - x0 - 1e-3) / c)),
    j0 = Math.max(0, Math.floor((z - z0) / c)),
    j1 = Math.min(P.h - 1, Math.floor((z + s - z0 - 1e-3) / c));
  let a = 0,
    lo = 1e9,
    hi = -1e9,
    g = -9,
    v = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * P.w + i;
      a |= P.act[k];
      v |= P.vis[k];
      if (P.lo[k] < lo) lo = P.lo[k];
      if (P.hi[k] > hi) hi = P.hi[k];
      if (P.g[k] > g) g = P.g[k];
    }
  if (x < x0 || z < z0 || x + s > x0 + nx || z + s > z0 + nz) {
    lo -= 60;
    hi += 60;
    v = 0xffff;
  }
  box.act = a;
  box.lo = lo;
  box.hi = hi;
  box.g = g;
  box.vis = v;
  return box;
}

const TS = 6,
  kept = { lo: 0, hi: 0, g: 0, act: 0, vis: 0 };
function tileGrid() {
  const G = [];
  for (let l = 0; l < NL; l++) {
    const s = S.q * (1 << l) * 8,
      m = l < 2 ? 1 : Math.ceil((S.q * (32 << (NL - 1))) / s),
      i0 = Math.floor(S.x0 / s) - m,
      j0 = Math.floor(S.z0 / s) - m;
    const w = Math.ceil((S.x0 + S.nx) / s) + m - i0,
      h = Math.ceil((S.z0 + S.nz) / s) + m - j0;
    G.push({ i0, j0, w, h, d: new Float64Array(w * h * TS), f: new Int32Array(w * h).fill(-1) });
  }
  return G;
}
function fillTile(T, k, x, z, l, s) {
  const b = query(x, z, s),
    d = T.d,
    o = k * TS;
  let lo = b.lo,
    hi = b.hi;
  if (b.out) {
    const g = S.ground(x + s / 2, z + s / 2);
    lo = g - s - 10;
    hi = g + s + 10;
  }
  const hh = (hi - lo) / 2;
  d[o] = lo;
  d[o + 1] = hi;
  d[o + 2] = b.g;
  d[o + 3] = (lo + hi) / 2;
  d[o + 4] = Math.sqrt(s * s * 0.5 + hh * hh);
  d[o + 5] = 2 ** (2 * S.beta * (l - 0.01 + 0.15 + b.g));
  T.f[k] = b.vis | (b.act << 16);
}
function tile(x, z, l, s) {
  const T = (S.tiles ||= tileGrid())[l],
    i = x / s - T.i0,
    j = z / s - T.j0;
  let lo, hi;
  if (i >= 0 && j >= 0 && i < T.w && j < T.h && (i | 0) === i && (j | 0) === j) {
    const k = j * T.w + i,
      d = T.d,
      o = k * TS;
    if (T.f[k] < 0) fillTile(T, k, x, z, l, s);
    kept.lo = d[o];
    kept.hi = d[o + 1];
    kept.g = d[o + 2];
    kept.act = T.f[k] >> 16;
    kept.vis = T.f[k] & 0xffff;
    return kept;
  }
  const b = query(x, z, s);
  lo = b.lo;
  hi = b.hi;
  if (b.out) {
    const g = S.ground(x + s / 2, z + s / 2);
    lo = g - s - 10;
    hi = g + s + 10;
  }
  kept.lo = lo;
  kept.hi = hi;
  kept.g = b.g;
  kept.act = b.act;
  kept.vis = b.vis;
  return kept;
}
const V = new Float64Array(18);
function visible(x, z, s, lo, hi) {
  const cx = x + s / 2 - V[0],
    cy = (lo + hi) / 2 - V[1],
    cz = z + s / 2 - V[2],
    hh = (hi - lo) / 2,
    R = Math.sqrt(s * s * 0.5 + hh * hh);
  const zc = cx * V[3] + cy * V[4] + cz * V[5];
  if (zc < -R) return false;
  if (Math.abs(cx * V[6] + cy * V[7] + cz * V[8]) - zc * V[12] > R * V[14]) return false;
  if (Math.abs(cx * V[9] + cy * V[10] + cz * V[11]) - zc * V[13] > R * V[15]) return false;
  return true;
}
function node(x, z, l, code, v) {
  const q = S.q * (1 << l),
    s = q * 8,
    b = tile(x, z, l, s);
  if (!(b.vis & S.vbit)) return;
  const lo = b.lo,
    hi = b.hi;
  if (!visible(x, z, s, lo, hi)) return;
  if (l > 0 && b.act) {
    const dx = Math.max(x - V[0], 0, V[0] - x - s),
      dz = Math.max(z - V[2], 0, V[2] - z - s),
      dy = Math.max(lo + 6 - V[1], 0, V[1] - hi + 7);
    const d2 = Math.max(1, dx * dx + dy * dy + dz * dz);
    const c = S.c0 + (0.5 * Math.log2(d2)) / S.beta - b.g - 0.15;
    if (c < l - 0.01) {
      if (S.n < MAXI - 256) {
        const h = s / 2;
        const fx = V[0] > x + h ? h : 0,
          fz = V[2] > z + h ? h : 0;
        if (v === -9 && h <= 16) v = S.cls ? S.cls.pick(S.cls.need(x, z, s, q)) : -1;
        node(x + fx, z + fz, l - 1, code, v);
        node(x + h - fx, z + fz, l - 1, code, v);
        node(x + fx, z + h - fz, l - 1, code, v);
        node(x + h - fx, z + h - fz, l - 1, code, v);
        return;
      }
      S.over++;
    }
  }
  if (v === -9) v = S.cls ? S.cls.pick(S.cls.need(x, z, s, q)) : -1;
  if (S.n >= MAXI) {
    S.over++;
    return;
  }
  const L = S.buf[v + 1],
    o = S.cnt[v + 1]++ * 4;
  L[o] = x;
  L[o + 1] = z;
  L[o + 2] = q;
  L[o + 3] = code;
  S.n++;
  S.lv[l] += 128;
}

let gN = 0,
  gOver = 0,
  gBit = 0,
  gC0 = 0,
  gBeta = 1,
  gK = 1,
  gQ = 1,
  gL = null,
  gLv = null,
  gT = null;
function walk(x, z, l, k, code) {
  const T = gT[l],
    q = gQ * (1 << l),
    s = q * 8;
  let f = T.f[k];
  if (f < 0) {
    fillTile(T, k, x, z, l, s);
    f = T.f[k];
  }
  if (!(f & gBit)) return;
  const d = T.d,
    o = k * TS,
    R = d[o + 4],
    ex = V[0],
    ey = V[1],
    ez = V[2],
    h = s / 2;
  const cx = x + h - ex,
    cy = d[o + 3] - ey,
    cz = z + h - ez;
  const zc = cx * V[3] + cy * V[4] + cz * V[5];
  if (zc < -R) return;
  if (Math.abs(cx * V[6] + cy * V[7] + cz * V[8]) - zc * V[12] > R * V[14]) return;
  if (Math.abs(cx * V[9] + cy * V[10] + cz * V[11]) - zc * V[13] > R * V[15]) return;
  if (l > 0 && f >> 16) {
    const dx = Math.max(x - ex, 0, ex - x - s),
      dz = Math.max(z - ez, 0, ez - z - s),
      dy = Math.max(d[o] + 6 - ey, 0, ey - d[o + 1] + 7);
    const d2 = Math.max(1, dx * dx + dy * dy + dz * dz),
      lim = d[o + 5] * gK;
    if (d2 < lim * 0.999 || (d2 < lim * 1.001 && gC0 + (0.5 * Math.log2(d2)) / gBeta - d[o + 2] - 0.15 < l - 0.01)) {
      if (gN < MAXI - 256) {
        const C = gT[l - 1],
          c = (z / h - C.j0) * C.w + (x / h - C.i0),
          a = ex > x + h ? 1 : 0,
          b = ez > z + h ? 1 : 0,
          w = C.w;
        walk(x + a * h, z + b * h, l - 1, c + a + b * w, code);
        walk(x + (1 - a) * h, z + b * h, l - 1, c + 1 - a + b * w, code);
        walk(x + a * h, z + (1 - b) * h, l - 1, c + a + (1 - b) * w, code);
        walk(x + (1 - a) * h, z + (1 - b) * h, l - 1, c + 1 - a + (1 - b) * w, code);
        return;
      }
      gOver++;
    }
  }
  if (gN >= MAXI) {
    gOver++;
    return;
  }
  const e = gN++ * 4;
  gL[e] = x;
  gL[e + 1] = z;
  gL[e + 2] = q;
  gL[e + 3] = code;
  gLv[l] += 128;
}

function rootAt(x, z, l) {
  const s = gQ * (1 << l) * 8,
    T = gT[l],
    C = gT[0],
    i = x / s - T.i0,
    j = z / s - T.j0,
    n = 1 << l,
    ci = (x / s) * n - C.i0,
    cj = (z / s) * n - C.j0;
  if (
    (i | 0) !== i ||
    (j | 0) !== j ||
    i < 0 ||
    j < 0 ||
    i >= T.w ||
    j >= T.h ||
    ci < 0 ||
    cj < 0 ||
    ci + n > C.w ||
    cj + n > C.h
  )
    return -1;
  for (let m = 1; m < l; m++) {
    const M = gT[m],
      r = 1 << (l - m),
      a = (x / s) * r - M.i0,
      b = (z / s) * r - M.j0;
    if (a < 0 || b < 0 || a + r > M.w || b + r > M.h) return -1;
  }
  return j * T.w + i;
}

export function take(x, z, q, m, lists, cls) {
  if (!S || !S.frame || S.O.bypass) return false;
  const key = (Math.log2(q * 4) * 16384 + Math.floor(x / q / 32)) * 16384 + Math.floor(z / q / 32),
    memo = (S.leaves ||= new Map());
  let A = memo.get(key);
  if (A === undefined) {
    const l0 = Math.round(Math.log2(q / S.q));
    A = 0;
    if (l0 >= 1 && l0 <= NL - 1 && query(x, z, q * 32).act) {
      A = l0 << 16;
      const t = q * 8;
      for (let b = 0; b < 16; b++) if (tile(x + (b % 4) * t, z + ((b / 4) | 0) * t, l0, t).act) A |= 1 << b;
    }
    if (memo.size > 20000) memo.clear();
    memo.set(key, A);
  }
  if (!A) return false;
  S.cls = cls;
  const l0 = A >> 16,
    t = q * 8;
  for (let b = 0; b < 16; b++) {
    const X = x + (b % 4) * t,
      Z = z + ((b / 4) | 0) * t,
      fl = (m >> b) & 1;
    if ((A >> b) & 1) {
      S.roots.push(X, Z, l0, 1024 + l0 * 2 + fl);
      S.taken++;
    } else lists[2 + fl].push(X, Z, q);
  }
  return true;
}

function select() {
  S.cnt[0] = S.cnt[1] = S.cnt[2] = 0;
  S.n = 0;
  S.over = 0;
  S.lv = new Array(8).fill(0);
  const R = S.roots;
  gT = S.tiles ||= tileGrid();
  gQ = S.q;
  gBit = S.vbit;
  gC0 = S.c0;
  gBeta = S.beta;
  gK = 2 ** (-2 * S.beta * S.c0);
  gL = S.buf[0];
  gLv = S.lv;
  const fast = !S.cls && S.beta > 0 && Number.isFinite(gK);
  for (let i = 0; i < R.length; i += 4) {
    const k = fast ? rootAt(R[i], R[i + 1], R[i + 2]) : -1;
    if (k < 0) {
      node(R[i], R[i + 1], R[i + 2], R[i + 3], -9);
      continue;
    }
    gN = S.n;
    gOver = S.over;
    walk(R[i], R[i + 1], R[i + 2], k, R[i + 3]);
    S.n = S.cnt[0] = gN;
    S.over = gOver;
  }
  gL = gLv = gT = null;
}

export function emit(data, n, max) {
  if (!S || !S.frame) return n;
  const t0 = performance.now();
  select();
  if (S.over || S.n > max - n) {
    let dmin = 1e9;
    const R = S.roots,
      e = S.eye;
    for (let i = 0; i < R.length; i += 4) {
      const t = S.q * 8 * (1 << R[i + 2]),
        b = query(R[i], R[i + 1], t);
      if (!(b.vis & S.vbit) || !visible(R[i], R[i + 1], t, b.lo, b.hi)) continue;
      dmin = Math.min(
        dmin,
        Math.hypot(
          Math.max(R[i] - e[0], 0, e[0] - R[i] - t),
          Math.max(R[i + 1] - e[2], 0, e[2] - R[i + 1] - t),
          Math.max(b.lo + 6 - e[1], 0, e[1] - b.hi + 7),
        ),
      );
    }
    let lo = Math.max(S.c0, -Math.log2(Math.max(dmin, 1)) / S.beta - 2),
      hi = lo;
    for (let i = 0; i < 40; i++) {
      hi += 0.5;
      S.c0 = hi;
      select();
      if (!S.over && S.n <= max - n) break;
      lo = hi;
    }
    for (let i = 0; i < 4; i++) {
      S.c0 = (lo + hi) / 2;
      select();
      if (!S.over && S.n <= max - n) hi = S.c0;
      else lo = S.c0;
    }
    S.c0 = hi;
    select();
  }
  S.u.set([S.c0, 1 / S.beta, S.b0, S.R, S.O.morph, 0, 0, 0]);
  S.E.device.queue.writeBuffer(S.U, 0, S.u);
  S.runs = [];
  for (let v = 0; v < 3; v++) {
    const c = Math.min(S.cnt[v], max - n);
    S.over += S.cnt[v] - c;
    if (c > 0) {
      data.set(S.buf[v].subarray(0, c * 4), n * 4);
      S.runs.push(n, c, v - 1);
      n += c;
    }
  }
  S.stats = { tris: S.n * 128, levels: S.lv, clusters: S.n, overflow: S.over, cullMs: performance.now() - t0 };
  return n;
}
export function draw(rp, use, count, first) {
  if (!S || !S.runs) return;
  if (S.dbg) {
    rp.setPipeline(S.dbg.pipe);
    rp.setBindGroup(0, S.dbg.bind);
    for (let i = 0; i < S.runs.length; i += 3) rp.drawIndexed(count, S.runs[i + 1], first, 0, S.runs[i]);
    return;
  }
  for (let i = 0; i < S.runs.length; i += 3) {
    use(rp, S.runs[i + 2]);
    rp.drawIndexed(count, S.runs[i + 1], first, 0, S.runs[i]);
  }
}

function vertexWgsl(hfn) {
  return (
    head(S) +
    `
@in tex ll_h; @in tex ll_n; @in tex ll_m; @in tex ll_a; @in tex ll_c;

@in uniform ll_u: array<vec4f, 7>;
${TUNE.map((k, i) => `fn ll_${k}() -> f32 { return ll_u[${2 + (i >> 2)}].${'xyzw'[i & 3]}; }`).join('\n')}
fn ll_ctl(p: vec2f) -> vec2f { return (p - ll_O) / (ll_N * ll_Q); }
fn ll_wt(p: vec2f) -> f32 {
  let u = ll_ctl(p); if (any(u <= vec2f(0)) || any(u >= vec2f(1))) { return 0.0; }
  return textureSampleLevel(ll_a, sLin, u, 0.0).x;
}

fn ll_bv(g: vec2f, q0: f32) -> vec3f {
  var p = g * q0; let cd = max(abs(p.x - F.eye.x), abs(p.y - F.eye.z)); let range = q0 * ll_u[0].w;
  let mk = sat((cd - range * 0.8) / (range * 0.18)); let odd = fract(g * 0.5) * 2.0; p -= odd * q0 * mk;
  return vec3f(p.x, ${hfn}Coarse(p, q0 * (1.0 + mk) * 0.75), p.y);
}

fn ll_base(p: vec2f, q0: f32, fl: bool) -> vec3f {
  let g = p / q0; let i = floor(g); let t = g - i;
  if (t.x == 0.0 && t.y == 0.0) { return ll_bv(i, q0); }
  var a: vec2f; var b: vec2f; var c: vec2f; var w: vec3f;
  if (!fl) {
    if (t.x + t.y <= 1.0) { a = i; b = i + vec2f(1, 0); c = i + vec2f(0, 1); w = vec3f(1.0 - t.x - t.y, t.x, t.y); }
    else { a = i + 1.0; b = i + vec2f(0, 1); c = i + vec2f(1, 0); w = vec3f(t.x + t.y - 1.0, 1.0 - t.x, 1.0 - t.y); }
  } else {
    if (t.y >= t.x) { a = i; b = i + vec2f(0, 1); c = i + 1.0; w = vec3f(1.0 - t.y, t.y - t.x, t.x); }
    else { a = i; b = i + 1.0; c = i + vec2f(1, 0); w = vec3f(1.0 - t.x, t.y, t.x - t.y); }
  }
  return ll_bv(a, q0) * w.x + ll_bv(b, q0) * w.y + ll_bv(c, q0) * w.z;
}
fn ll_hl(v: vec2i, l: i32) -> f32 {
  let dm = vec2i(ll_N) >> vec2u(u32(l)); return textureLoad(ll_h, clamp(v >> vec2u(u32(l)), vec2i(0), dm - 1), l).x;
}
fn ll_at(v: vec2i, l: i32, q0: f32, fl: bool) -> vec3f {
  let p = ll_O + vec2f(v) * ll_Q; let a = ll_wt(p);
  if (a >= 0.999) { return vec3f(p.x, ll_hl(v, l), p.y); }
  let b = ll_base(p, q0, fl);
  if (a <= 0.0) { return b; }
  return mix(b, vec3f(p.x, ll_hl(v, l), p.y), a);
}
fn ll_level(p: vec2f) -> f32 {
  let c = textureSampleLevel(ll_c, sLin, ll_ctl(p), 0.0).xy;
  let d = max(distance(vec3f(p.x, c.y, p.y), F.eye.xyz), 1.0);
  let cd = max(max(abs(p.x - F.eye.x), abs(p.y - F.eye.z)), 0.01);
  return min(ll_u[0].x + log2(d) * ll_u[0].y - c.x, log2(cd) + ll_u[0].z);
}
fn ll_vertex(P: vec4f, vi: u32) -> vec3f {
  let code = i32(P.w) - 1024; let l0 = code >> 1u; let fl = (code & 1) == 1; let q0 = ll_Q * exp2(f32(l0));
  let l = i32(round(log2(P.z / ll_Q))); let st = 1 << u32(l);
  let gi = vec2i(i32(vi % 33u), i32(vi / 33u));
  let v = vec2i(round((P.xy - ll_O) / ll_Q)) + gi * st;
  let p = ll_O + vec2f(v) * ll_Q;
  var m = 0.0;
  if (l < ${NL - 1}) { m = sat((ll_level(p) - f32(l) - 1.0) / ll_u[1].x + 1.0); }
  var o = vec3f(0);
  if (m < 1.0) { o = ll_at(v, l, q0, fl); }
  if (m > 0.0) {
    let odd = (v >> vec2u(u32(l))) & vec2i(1);
    var c: vec3f;
    if (odd.x + odd.y == 0) { c = ll_at(v, l + 1, q0, fl); }
    else {
      var e = odd * st; if (odd.x + odd.y == 2) { e = vec2i(st, -st); }
      c = 0.5 * (ll_at(v - e, l + 1, q0, fl) + ll_at(v + e, l + 1, q0, fl));
    }
    o = select(mix(o, c, m), c, m >= 1.0);
  }
  return o;
}
`
  );
}

function shadeWgsl(hfn, steer) {
  return `
fn ll_shade(s0: SurfacePoint) -> SurfaceOut {
  var s = s0;
  let u = ll_ctl(s.p.xz);
  let inside = all(u > vec2f(0)) && all(u < vec2f(1));
  let lod = log2(max(s.fp / ll_Q, 1.0)) + ll_lodBias();
  var M = vec4f(0.5, 0, 0, 1); var N = vec4f(0.5, 0.5, 0.5, 1); var n1 = s.n; var sm = s;
  if (inside) {
    M = textureSampleLevel(ll_m, sLin, u, clamp(lod - 1.0, 0.0, 5.0));
    if (M.z > 0.004) {
      N = textureSampleLevel(ll_n, sLin, ll_uv(s.p.xz), min(lod, 6.0));
      let g0 = -s.n.xz / max(s.n.y, 0.1); let g = g0 + ll_dec(N.xy) * ll_nGain();
      n1 = normalize(vec3f(-g.x, 1.0, -g.y));

      if (ll_anchor() > 0.0) { sm.p.y = mix(s.p.y, ${hfn}(s.p.xz), ll_anchor() * M.z); }
      ${
        steer
          ? `//
      let g1 = g0 + ll_dec(textureSampleLevel(ll_n, sLin, ll_uv(s.p.xz), min(lod + 1.0, 6.0)).xy);
      let st = smoothstep(1.3, 2.4, length(g1)) * smoothstep(0.3, 1.0, length(g1) - length(g0));
      ll_ex = M.z * ll_on() * max(M.y * ll_expose(), st * ll_steepK());`
          : ''
      }
    }
  }
  var m = evalMaterial(sm);
  let w = M.z * (1.0 - sat(m.ext.x * 4.0)) * ll_on();
  if (w > 0.004) {
    let cav = N.z * 2.0 - 1.0; let tone = (M.x - 0.502) * 2.0;
    let rel = m.n - s.n;
    var n = normalize(n1 + rel * mix(ll_keep(), ll_keepRock(), M.y));
    let nv = dot(n, s.v); if (nv < 0.05) { n = normalize(n + s.v * (0.05 - nv)); }
    m.n = normalize(mix(m.n, n, w * ll_normal()));
    s.n = normalize(mix(s.n, n1, w * ll_gate()));
    let ao = clamp(1.0 + cav * ll_cavity() + ll_aoLift(), 0.4, 1.4);
    m.occ *= mix(1.0, ao, w);

    let back = mix(1.0, clamp(1.0 / max(mix(1.0, M.w, ll_shadow()), 0.6), 1.0, 1.5), ll_comp());
    let sh = mix(1.0, N.w, ll_shadow()) * ll_sunLift() * back;
    m.sunOcc *= mix(1.0, sh * clamp(1.0 + cav * ll_sunCav(), 0.5, 1.3), w);
    m.albedo *= mix(1.0, (1.0 + tone * ll_tone()) * ll_gain(), w);
    if (ll_clay() > 0.5) {
      m = defaultMaterial(n1); m.albedo = vec3f(0.12); m.occ = s.occ * ao; m.sunOcc = N.w; m.rough = 1.0; m.spec = 0.0;
      s.n = n1;
    }
  } else if (ll_clay() > 0.5 && m.ext.x < 0.5) {
  m = defaultMaterial(s.n); m.albedo = vec3f(0.12); m.occ = s.occ; m.rough = 1.0; m.spec = 0.0;
  }
  return shadeSurface(s, m, vec4f(0));
}
`;
}

export function source(E, src) {
  if (!S) return src;
  const hfn = S.maps.tN ? 'w_terr' : 'worldHeight';
  const a = 'let P = w_patches[ii]; let q = P.z;',
    b = 'return shadeSurface(s, evalMaterial(s), vec4f(0));',
    c = '@vertex fn vs(';
  const d = 'var y = ' + hfn + 'Coarse(p, q * (1.0 + mk) * 0.75);';
  for (const k of [a, b, c, d])
    if (src.split(k).length !== 2) {
      console.warn('lod-land: terrain shader changed; relief off');
      S.dead = true;
      return src;
    }
  const e1 =
    'else if (sub.id != M_CLIFF && sub.id2 != M_CLIFF && slope > 1.0) { sub = MSub(select(sub.id, sub.id2, sub.mixw > 0.5), M_CLIFF, smoothstep(1.0, 1.6, slope)); }';
  const e2 = 'fn evalMaterial(s: SurfacePoint) -> Material {';
  const steer = src.split(e1).length === 2 && src.split(e2).length === 2;
  if (steer)
    src = src
      .replace(e2, () => 'var<private> ll_ex: f32;\n' + e2)
      .replace(
        e1,
        () =>
          e1 +
          '\n    if (ll_ex > 0.01) { let cw0 = select(select(0.0, sub.mixw, sub.id2 == M_CLIFF), 1.0 - sub.mixw, sub.id == M_CLIFF); if (ll_ex > cw0) { sub = MSub(select(select(sub.id, sub.id2, sub.mixw > 0.5 && sub.id2 != M_CLIFF), sub.id2, sub.id == M_CLIFF), M_CLIFF, ll_ex); } }',
      );
  const bed = src.includes('if (w_inBed(p)) { y -= w_bedAt(p).w; }');
  let out = src
    .replace(c, () => vertexWgsl(hfn) + shadeWgsl(hfn, steer) + c)
    .replace(
      a,
      () =>
        a +
        `\n  if (P.w >= 1024.0) { var w = ll_vertex(P, vi); ${bed ? 'if (w_inBed(w.xz)) { w.y -= w_bedAt(w.xz).w; }' : ''} return WVO(toClip(w), w, 0.0); }`,
    )
    .replace(b, 'return ll_shade(s);');
  out = out.replace(
    d,
    () =>
      d +
      `\n  if (q > ${f(S.q * (1 << (NL - 1)) * 0.9)}) { let la = ll_wt(p); if (la > 0.0) { y = mix(y, textureSampleLevel(ll_h, sLin, ((p - ll_O) / ${f(S.q * (1 << (NL - 1)))} + 0.5) / (ll_N / ${f(1 << (NL - 1))}), ${f(NL - 1)}).x, la); } }`,
  );
  return out;
}

export async function ready(E, res) {
  if (!S) return;
  if (S.dead) {
    S = null;
    return;
  }
  const t1 = performance.now();
  const O = S.O;
  E.lod?.register('land', {
    px: O.px,
    shading: 'map',
    shotPx: O.shotPx,
    setPx: CFG.px,
    debug: CFG.debug,
    stats: () => ({
      sourceTris: S.meta.sourceTris,
      tris: S.stats.tris,
      shadowTris: 0,
      levels: Array.from(S.stats.levels),
      clusters: S.stats.clusters,
      memMB: Math.round(S.memMB),
      loadMs: Math.round(S.loadMs),
      overflow: S.stats.overflow,
      cullMs: +S.stats.cullMs.toFixed(3),
    }),
  });
  if (E.lod?.debug('land')) {
    const hfn = S.maps.tN ? 'w_terr' : 'worldHeight';
    const code =
      E.wgsl('world') +
      (S.maps.tN ? TERR : '') +
      '@in ro w_patches: array<vec4f>;\n' +
      vertexWgsl(hfn) +
      LOD_WGSL +
      `
struct ll_D { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) l: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ll_D {
  let P = w_patches[ii]; let w = ll_vertex(P, vi); return ll_D(toClip(w), w, round(log2(P.z / ll_Q)));
}
@fragment fn fs(i: ll_D) -> SurfaceOut {
  let e = ll_dec(textureSampleLevel(ll_n, sLin, ll_uv(i.w.xz), 0.0).xy); let n = normalize(vec3f(-e.x, 1.0, -e.y));
  return surfaceOut(lodColor(i.l) * (0.35 + 0.9 * sat(dot(n, normalize(vec3f(-0.5, 0.8, 0.3))))), 1.0, vec4f(0), 1.0, n, lodColor(i.l), 1.0); }`;
    const p = await E.surface('lod-land/debug', code, { cull: 'back' });
    S.dbg = {
      get pipe() {
        return p.pipe;
      },
      bind: p.bind(res),
    };
  }
  S.loadMs += performance.now() - t1;
  for (const k in S.F) S.F[k] = null;
  S.F = S.A = pending = null;
  E.lodLand = S;
}

export function update(E, fr) {
  if (S) S.frame = fr;
}
export function dispose() {
  if (S) {
    for (const t of S.tex) t.destroy();
    S = null;
  }
}
