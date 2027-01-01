//
//
import { readWall, carve, bake, chartX } from './build.js';
import * as LAYOUT from './layout.js';
const { KEEP } = LAYOUT;

const FL = '../../../../parts/terrain/flint/';
const MINE = /^escarpment(-east)?$/;
const AMP = 6;

export async function relief(env) {
  const d = env.device;
  if (!d?.createTexture) return null;
  const P = (k, v) => +(env.param ? env.param('lod.masswest.' + k, v) : v);
  const sets = env.sets || [],
    set = sets.find((s) => s.owner === 'wall');
  if (!set?.pieces) return null;
  const mine = set.pieces.filter((p) => MINE.test(p.name) && p.pos && p.idx);
  if (!mine.length) return null;
  const { FR } = await import(FL + 'wall/frame.js');
  let cap = null;
  try {
    cap = (await import(FL + 'p4/plan.js')).trainCap;
  } catch (e) {}
  const t0 = performance.now();
  const toU = (x, z) => (x - FR.ox) * FR.ux + (z - FR.oz) * FR.uz,
    toD = (x, z) => (x - FR.ox) * FR.nx + (z - FR.oz) * FR.nz,
    cx = (x, y, z) => chartX(toU(x, z), y, toD(x, z));
  //
  const plants = [],
    stones = [],
    keepAt = KEEP.slice();
  for (const s of sets) {
    if (s.owner !== 'wall' && s.owner !== 'talus') continue;
    for (const p of s.pieces || []) {
      if (!p?.pos || MINE.test(p.name)) continue;
      if (/scrub|grass|plant/.test(p.name)) plants.push(p);
      else if (/block|rubble|fall|fan/.test(p.name)) stones.push(p);
    }
    if (Array.isArray(s.trees))
      for (const t of s.trees) if (t && t.x !== undefined) keepAt.push([cx(t.x, t.y, t.z), t.y, 2 + 0.15 * (t.h || 6)]);
  }
  const G = readWall(FR, mine, plants, stones),
    { w, h, cell, u0, y0 } = G;
  const sm = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  //
  const keep = (u, y, dd, below) => {
    let k = 1,
      s = 1;
    for (const [a, b, r] of keepAt) {
      const q = Math.hypot(u - a, (y - b) * 0.8);
      if (q < r * 2.2) k = Math.min(k, Math.max(0, (q - r) / (r * 1.2)));
    }
    if (cap) {
      const c = cap(FR.ox + FR.ux * u + FR.nx * dd, FR.oz + FR.uz * u + FR.nz * dd);
      if (c < 1e8) {
        const v = sm(1, 6, c - y);
        k = Math.min(k, v);
        s = v;
      }
    }
    //
    const seam = sm(30, 38, u) * sm(80, 72, u);
    return [k, s * (1 - seam * (1 - sm(0, 4, below))), sm(0.5, 2.5 + 4 * seam, below)];
  };
  const opt = { gain: P('gain', 1), lim: AMP, move: P('move', 0.4) };
  let F = bake(G, carve(G, LAYOUT, opt), keep, opt);
  const ms = Math.round(performance.now() - t0);
  const LV = 5,
    mk = (format) => d.createTexture({ label: 'lod-masswest', size: [w, h, 1], format, mipLevelCount: LV, usage: 6 });
  const tA = mk('rgba16float'),
    tB = mk('rgba8unorm');
  const f1 = new Float32Array(1),
    u1 = new Uint32Array(f1.buffer),
    half = (v) => {
      f1[0] = v;
      const x = u1[0],
        s = (x >> 16) & 0x8000,
        e = ((x >> 23) & 0xff) - 112,
        m = x & 0x7fffff;
      return e <= 0 ? s : s | (e << 10) | (m >> 13);
    };
  const upload = (tex, data, isF) => {
    let cur = data,
      cw = w,
      ch = h;
    for (let l = 0; l < LV; l++) {
      let out = cur;
      if (isF) {
        out = new Uint16Array(cur.length);
        for (let i = 0; i < cur.length; i++) out[i] = half(cur[i]);
      }
      d.queue.writeTexture({ texture: tex, mipLevel: l }, out, { bytesPerRow: cw * (isF ? 8 : 4) }, [cw, ch, 1]);
      const nw = Math.max(1, cw >> 1),
        nh = Math.max(1, ch >> 1),
        nx = new cur.constructor(nw * nh * 4);
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++) {
          const i = (y * 2 * cw + x * 2) * 4,
            o = (y * nw + x) * 4;
          for (let c = 0; c < 4; c++)
            nx[o + c] = (cur[i + c] + cur[i + 4 + c] + cur[i + cw * 4 + c] + cur[i + cw * 4 + 4 + c]) / 4;
        }
      cur = nx;
      cw = nw;
      ch = nh;
    }
  };
  upload(tA, F.A, true);
  upload(tB, F.B, false);
  const all = P('all', 0) > 0;
  const cellOf = (p, i) => {
    const a = Math.floor((cx(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) - u0) / cell),
      b = Math.floor((p[i * 3 + 1] - y0) / cell);
    return a < 0 || b < 0 || a >= w || b >= h ? -1 : b * w + a;
  };
  const f = (v) => (+v).toFixed(5);
  const R = {
    edge: P('edge', 0.2),
    amp: AMP,
    err: P('err', 0.35),
    reach: P('reach', 2.5),
    fadeW: 1.5,
    ownRoom: true,
    perPixel: true,
    tilt: 0,
    shadow: 0,
    occ: 0,
    smooth: 0,
    gain: 1,
    form: 1,
    formDepth: 2,
    look: {
      calm: P('calm', 0.7),
      key: P('key', 0.6),
      cs: P('cs', 0.2),
      lift: P('lift', 0.2),
      amb: 1,
      post: P('post', 1),
    },
    params: new Float32Array([
      1,
      P('k', 0.8),
      P('cav', 1),
      P('tone', 1),
      P('sun', 0.75),
      P('east', 0),
      P('bright', 1),
      P('formk', 1),
      P('ambd', 0),
      P('grain', 0.2),
      P('chip', 0.2),
      P('detail', 0.45),
      0,
      0,
      0,
      0,
    ]),
    textures: [tA, tB].map((t) => ({
      view: t.createView({ dimension: '2d-array' }),
      tex: t,
      w: 1,
      h: 1,
      layers: 1,
      format: 'rgba16float',
      data: new Float32Array(4),
      mips: false,
    })),
    weight: (i) => (i.owner === 'wall' && MINE.test(i.name) ? 1 : 0),
    mask(pc) {
      const n = pc.pos.length / 3,
        m = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const k = cellOf(pc.pos, i);
        if (k >= 0 && (all || F.M[k] > 0.001)) m[i] = 1;
      }
      return m;
    },
    fine(pc) {
      if (all) return null;
      const n = pc.pos.length / 3,
        m = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const k = cellOf(pc.pos, i);
        if (k >= 0 && F.Q[k] > 0.01) m[i] = 1;
      }
      return m;
    },
    wgsl: /*wgsl*/ `
fn mwH(p: vec2f) -> f32 { var q = fract(p * vec2f(0.1031, 0.1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
fn mwN(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(mwH(i), mwH(i + vec2f(1.0, 0.0)), s.x), mix(mwH(i + vec2f(0.0, 1.0)), mwH(i + vec2f(1.0, 1.0)), s.x), s.y) - 0.5; }
fn lodRelief(I: LodIn) -> LodOut {
  var o = lodOut(); o.form = 0.0;
  let U = vec3f(${f(FR.ux)}, 0.0, ${f(FR.uz)}); let N = vec3f(${f(FR.nx)}, 0.0, ${f(FR.nz)}); let Y = vec3f(0.0, 1.0, 0.0);
  let r = I.p - vec3f(${f(FR.ox)}, 0.0, ${f(FR.oz)});
  let u = dot(r, U);
  let w = vec2f(u + 1.3 * smoothstep(76.0, 90.0, u) * clamp(10.0 - 0.35 * (I.p.y + 60.0) - dot(r, N), 0.0, 30.0), I.p.y);
  let q = (w - vec2f(${f(u0)}, ${f(y0)})) / vec2f(${f(w * cell)}, ${f(h * cell)});
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) { return o; }
  let m = clamp(log2(max(I.foot / ${f(cell)}, 1.0)) - 0.5, 0.0, ${LV - 1}.0);
  let K = lodP[0]; let K2 = lodP[1]; let K3 = lodP[2];
  let a = textureSampleLevel(lodT0, lodS, q, 0, m);
  // shading edges follow the rock's own small relief, so they don't read as painted lines
  let dn = I.an - I.n; let chip = (vec2f(dot(dn, U), dn.y) * 1.5 + vec2f(mwN(w * 1.7), mwN(w * 1.7 + 31.0)) + 0.5 * vec2f(mwN(w * 4.3), mwN(w * 4.3 + 17.0))) * K3.z;
  let b = textureSampleLevel(lodT1, lodS, q + chip / vec2f(${f(w * cell)}, ${f(h * cell)}), 0, m);
  // vertices move out of the wall, turning east on the flank that faces the falls
  let e = smoothstep(74.0, 92.0, u) * K2.y;
  o.side = (N + U * e) * (a.x * K.x);
  o.tilt = (U * a.y + Y * a.z) * K.y;
  let occ = 1.0 - b.x;
  var g = 0.0;
  if (b.w > 0.02) { let gp = vec2f(w.x + w.y * 0.6, a.x * 2.0 + dot(r, N) * 0.5); g = (mwN(gp * vec2f(0.9, 1.6)) + 0.6 * mwN(gp * vec2f(2.7, 4.0))) * b.w * K3.y; }
  o.sun = 1.0 - occ * K2.x;
  o.cav = (1.0 + (b.y * 2.0 - 1.0) * K.z) * (1.0 - occ * K3.x);
  var ev = (b.z * 255.0 - 128.0) / 40.0 * K.w + g;
  // inside the dark pockets the small facets keep their own light and shade
  let dk = saturate(-ev);
  ev += clamp(dot(dn, normalize(vec3f(I.sun.x, 1.0, I.sun.z))) * 2.0, -1.0, 1.0) * K3.w * dk;
  o.tone = exp2(max(ev, -2.1)) * mix(1.0, K2.z, saturate(a.w * 3.0));
  o.form = a.w * K2.w;
  return o;
}`,
    guide: { ms, faces: LAYOUT.COLUMNS.reduce((s, c) => s + c.faces.length, 0), bal: F.bal.map((v) => +v.toFixed(2)) },
  };
  if (all)
    R.refill = (L, more, B) => {
      const t = performance.now(),
        oo = { ...opt, ...more };
      F = B.bake(G, B.carve(G, L, oo), keep, oo);
      const t1 = performance.now() - t;
      upload(tA, F.A, true);
      upload(tB, F.B, false);
      return { ms: t1, F, G };
    };
  return R;
}
