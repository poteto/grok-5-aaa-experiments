import { PARTS } from './parts.js';
import { FRAME } from './frame.js';
import { LOOK } from './look.js';
import { LOW } from './tiers.js';
import { fogHook } from '../shader.js';
import { ribbon, FSTRIDE, PSTRIDE } from '../chasm-water-fall.js';
import { traceSky, gridHeight } from '../chasm-water-light.js';

const NX = 8,
  NY = 6,
  NZ = 5,
  ROWS = NY * NZ;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const HEAD = /*wgsl*/ `
struct FU { o: vec4f, d: vec4f, k: vec4f, lo: vec4f, hi: vec4f, g: vec4f, t: vec4f };

@group(1) @binding(0) var<uniform> fu: FU;
fn fDirW(v: vec3f) -> vec3f { let f = fu.d.xy; return vec3f(f.y * v.x + f.x * v.z, v.y, -f.x * v.x + f.y * v.z); }
fn fDirL(v: vec3f) -> vec3f { let f = fu.d.xy; return vec3f(f.y * v.x - f.x * v.z, v.y, f.x * v.x + f.y * v.z); }
fn fWorld(p: vec3f) -> vec3f { return fu.o.xyz + fDirW(p); }
fn fLocal(p: vec3f) -> vec3f { return fDirL(p - fu.o.xyz); }
`;
const BAKE =
  HEAD +
  /*wgsl*/ `
@group(1) @binding(1) var fRaw: texture_2d_array<f32>;
@group(1) @binding(2) var<storage, read> fTab: array<vec4f>;
struct BO { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn fGrey(c: vec3f, k: f32) -> vec3f { return mix(c, vec3f(lum(c)), k); }
@fragment fn fs(@builtin(position) fc: vec4f) -> BO {
  let q = vec2i(fc.xy); let i = q.y * ${NX} + q.x;
  let amb = textureLoad(fRaw, q, 0, 0); let fog = textureLoad(fRaw, q, 1, 0);
  let s = fTab[3 * i]; let b = fTab[3 * i + 1]; let p = fTab[3 * i + 2].xyz;
  let dir = normalize(s.xyz + vec3f(0.0, 1e-3, 0.0));
  let zen = 0.5 * (skyRad(normalize(dir + vec3f(0.45, 0.0, 0.3))) + skyRad(normalize(dir - vec3f(0.45, 0.0, 0.3))));
  let sky = fGrey(mix(amb.rgb, min(zen, vec3f(2.0)), 0.5), 0.6) * (0.5 + s.w) * 2.4 * fu.g.x;
  let bnc = fGrey(frame.sunE.rgb, 0.4) * vec3f(0.2, 0.19, 0.18) * min(b.w, 0.3) * 1.2 * fu.g.z * fu.g.x;
  let L = wFogOn(vec3f(0.0), fog, p); let T = max(wFogOn(vec3f(1.0), fog, p) - L, vec3f(0.0));
  return BO(vec4f(finite3(sky), amb.a * fu.g.y), vec4f(finite3(bnc), lum(amb.rgb)), vec4f(finite3(L), s.w), vec4f(T, 0.0));
}`;

const BODY =
  HEAD +
  /*wgsl*/ `
@group(1) @binding(1) var fLit: texture_2d_array<f32>;
@group(1) @binding(2) var<storage, read> fTab: array<vec4f>;
@group(1) @binding(3) var fCol: texture_2d<f32>;
@group(1) @binding(4) var fDep: texture_depth_2d;
fn fProbe(g: vec3f, layer: i32) -> vec4f {
  let z0 = min(floor(g.z), ${NZ - 2}.0); let uv = vec2f((g.x + 0.5) / ${NX}.0, (z0 * ${NY}.0 + g.y + 0.5) / ${ROWS}.0);
  return mix(textureSampleLevel(fLit, sLin, uv, layer, 0.0), textureSampleLevel(fLit, sLin, uv + vec2f(0.0, ${NY / ROWS}), layer, 0.0), g.z - z0);
}

struct FLight { sky: vec3f, skyDir: vec3f, bounce: vec3f, bounceDir: vec3f, sun: vec3f, fog: vec4f, amb: vec3f, open: f32 };
fn fLight(p: vec3f) -> FLight {
  let g = saturate((fLocal(p) - fu.lo.xyz) / (fu.hi.xyz - fu.lo.xyz)) * vec3f(${NX - 1}.0, ${NY - 1}.0, ${NZ - 1}.0);
  let a = fProbe(g, 0); let b = fProbe(g, 1); let c = fProbe(g, 2); let d = fProbe(g, 3);
  let n = min(vec3i(g), vec3i(${NX - 2}, ${NY - 2}, ${NZ - 2})); let w = g - vec3f(n); let i = (n.z * ${NY} + n.y) * ${NX} + n.x;
  var sd = vec3f(0.0, 1e-3, 0.0); var bd = sd;
  for (var q = 0; q < 8; q++) { let e = vec3i(q & 1, (q >> 1u) & 1, q >> 2u); let m = mix(1.0 - w, w, vec3f(e)); let j = 3 * (i + e.x + e.y * ${NX} + e.z * ${NX * NY}); sd += fTab[j].xyz * (m.x * m.y * m.z); bd += fTab[j + 1].xyz * (m.x * m.y * m.z); }
  var o: FLight;
  o.sky = a.rgb; o.bounce = b.rgb; o.skyDir = normalize(sd); o.bounceDir = normalize(bd); o.open = c.a;
  o.sun = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), 0.5) * a.a * 0.36;
  o.fog = vec4f(c.rgb, d.g);
  o.amb = a.rgb / max(lum(a.rgb), 1e-4) * b.a;
  return o;
}
fn fFog(c: vec3f, l: FLight, p: vec3f) -> vec3f { return c * l.fog.a + l.fog.rgb; }
fn fKnee(c: vec3f) -> vec3f { let l = max(lum(c), 1e-4); let k = 0.7; let y = select(l, k + (l - k) / (1.0 + (l - k) * 1.2), l > k); return c * (y / l); }
fn fScene(uv: vec2f) -> vec3f { return textureSampleLevel(fCol, sLin, uv, 0.0).rgb; }
fn fDepth(uv: vec2f) -> f32 { let n = vec2f(textureDimensions(fDep)); return textureLoad(fDep, clamp(vec2i(uv * n), vec2i(0), vec2i(n) - 1), 0); }
fn fPosAt(uv: vec2f, d: f32) -> vec3f { let q = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return q.xyz / q.w; }
`;

function rect(b, m, w, h) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    out = 31,
    behind = false;
  for (let k = 0; k < 8; k++) {
    const x = b[k & 1 ? 3 : 0],
      y = b[k & 2 ? 4 : 1],
      z = b[k & 4 ? 5 : 2];
    const X = m[0] * x + m[4] * y + m[8] * z + m[12],
      Y = m[1] * x + m[5] * y + m[9] * z + m[13],
      W = m[3] * x + m[7] * y + m[11] * z + m[15];
    out &= (X < -W ? 1 : 0) | (X > W ? 2 : 0) | (Y < -W ? 4 : 0) | (Y > W ? 8 : 0) | (W < 0 ? 16 : 0);
    if (W < 0.2) {
      behind = true;
      continue;
    }
    x0 = Math.min(x0, X / W);
    x1 = Math.max(x1, X / W);
    y0 = Math.min(y0, Y / W);
    y1 = Math.max(y1, Y / W);
  }
  if (out) return null;
  if (behind) return [0, 0, w, h];
  const X0 = clamp(Math.floor((x0 * 0.5 + 0.5) * w) - 2, 0, w),
    X1 = clamp(Math.ceil((x1 * 0.5 + 0.5) * w) + 2, 0, w),
    Y0 = clamp(Math.floor((0.5 - y1 * 0.5) * h) - 2, 0, h),
    Y1 = clamp(Math.ceil((0.5 - y0 * 0.5) * h) + 2, 0, h);
  return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
}

export function fallsHost(ctx) {
  const up = makeHost(ctx, { PARTS, FRAME, LOOK, name: 'great' });
  if (globalThis.FALLS_LOW_ERR) (up.H.errors ||= []).push('lower tier: ' + globalThis.FALLS_LOW_ERR);
  if (!LOW || !up.on || !LOW.PARTS.length) return up;
  const low = makeHost(ctx, { ...LOW, name: 'lower', low: true, up });
  if (!low.on) return up;
  up.H.low = low.H;
  low.H.up = up.H;
  return {
    H: up.H,
    on: true,
    low,
    get fall() {
      return up.fall;
    },
    owns: (F) => !!F && (F === up.fall || F === low.fall),
    shade(code) {
      code = up.shade(code);
      if (LOW.map && LOW.FRAME && low.parts.some((p) => p.name === 'plunge'))
        code = lowShade(code, { map: LOW.map, y: LOW.FRAME.origin[1] + 0.5 * LOW.FRAME.H });
      return low.shade(code, up.parts);
    },
    strip(C, B, falls, G) {
      up.strip(C, B, falls, G);
      low.strip(C, B, falls, G);
      if (!G.I.length && !G.SI.length && !G.P.length) G.V = new Float32Array(0);
    },
    async build() {
      const B = up.H.B,
        keep = low.fall ? B.layers.slice(0, 8).map((l) => l.slice()) : null;
      await up.build();
      if (low.fall) {
        low.H.teeth = up.H.teeth;
        const mine = B.layers;
        B.layers = keep;
        try {
          await low.build();
        } finally {
          joinTiers(up.H, low.H, mine);
        }
        try {
          if (LOW.lip && low.H.param('falls.lip', 1) > 0) meetLip(low.H, LOW.lip);
        } catch (e) {
          console.warn('falls: lip join skipped', e);
        }
        up.H.teeth = low.H.teeth;
        catchField(up.H);
      }
      up.soon();
      low.soon();
      return up.H.teeth;
    },
    mist: (...a) => up.mist(...a),
    bare: (G, falls) =>
      !!G &&
      !G.I.length &&
      !G.SI.length &&
      !G.P.length &&
      falls.every((F) => F === up.fall || F === low.fall) &&
      up.H.param('falls.old', 0) <= 0,
    async attach(post) {
      const [a, b] = await Promise.all([up.attach(post), low.attach(post)]);
      if (!a || !b) return a || b;
      return (e, t) => {
        a(e, t);
        b(e, t);
      };
    },
    dispose() {
      low.dispose();
      up.dispose();
    },
  };
}
function catchField(H) {
  const dev = H.dev,
    own = Object.prototype.hasOwnProperty.call(dev, 'createTexture'),
    ct = dev.createTexture,
    n = H.B.layers.length;
  const undo = () => {
    if (dev.createTexture === hook) {
      if (own) dev.createTexture = ct;
      else delete dev.createTexture;
    }
  };
  const hook = function (d) {
    const t = ct.call(dev, d);
    if (d?.size?.[0] === H.C.NX && d.size[1] === H.C.NZ && d.size[2] === n && d.format === 'rgba16float') {
      H.shared.plungeField = t;
      undo();
    }
    return t;
  };
  try {
    dev.createTexture = hook;
    setTimeout(undo, 20000);
  } catch {}
}
function joinTiers(U, L, mine) {
  const { C, B } = U,
    { NX, NZ } = C,
    theirs = B.layers,
    row = NX * 4;
  B.layers = mine;
  while (mine.length < 11) mine.push(new Uint16Array(row * NZ));
  if (L.lowMap) while (mine.length <= L.lowMap) mine.push(new Uint16Array(row * NZ));
  if (theirs.length < 10) return;
  const j = Math.max(1, Math.min(NZ - 1, L.fall.f.a)),
    o = j * row;
  for (let l = 8; l < 10; l++) {
    mine[l] = mine[l].slice();
    mine[l].set(theirs[l].subarray(o), o);
  }
  for (let l = 11; l < theirs.length; l++) mine[l] = theirs[l];
  L.tier = { j, y: L.frame.origin[1] + 0.5 * L.frame.H, map: L.lowMap || 0 };
  const sh = L.shared;
  Object.defineProperty(sh, 'plungeField', {
    configurable: true,
    enumerable: true,
    get: () => U.shared.plungeField,
    set() {},
  });
  if (sh.plunge) sh.plunge.knobs = null;
}
function meetLip(H, lip) {
  const V = H.B.V,
    I = H.B.I,
    top = H.fall.yTop - H.frame.origin[1],
    x0 = lip[0][0],
    x1 = lip[lip.length - 1][0],
    n = Math.ceil(x1 - x0) + 1;
  const at = (x, c) => {
    let i = 1;
    while (i < lip.length - 1 && lip[i][0] < x) i++;
    const a = lip[i - 1],
      b = lip[i];
    return a[c] + (b[c] - a[c]) * clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  };
  const O = H.frame.origin,
    vs = [],
    end = new Float32Array(n).fill(-1e9),
    used = new Uint8Array(V.length / 12);
  for (let q = 0; q < I.length; q++) used[I[q]] = 1;
  for (let v = 0; v < used.length; v++) {
    const o = v * 12;
    if (Math.abs(V[o] - O[0]) > 60 || Math.abs(V[o + 2] - O[2]) > 60) continue;
    const p = H.toLocal([V[o], V[o + 1], V[o + 2]]);
    if (p[1] < top - 5 || p[1] > top + 3 || p[2] < -24 || p[2] > 24 || p[0] < x0 - 3 || p[0] > x1 + 3) continue;
    vs.push([o, p]);
    const c = Math.round(p[0] - x0);
    if (used[v] && c >= 0 && c < n) end[c] = Math.max(end[c], p[2]);
  }
  const sm = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const ext = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    let e = -1e9;
    for (let d = -1; d <= 1; d++) if (c + d >= 0 && c + d < n) e = Math.max(e, end[c + d]);
    ext[c] = e > -1e8 ? clamp(at(x0 + c, 1) + 0.3 - e, 0, 8) : 0;
  }
  const E = (c) => {
    const f = clamp(c, 0, n - 1),
      i = Math.min(n - 2, Math.floor(f));
    return ext[i] + (ext[i + 1] - ext[i]) * (f - i);
  };
  for (const [o, p] of vs) {
    const w = sm(x0 - 3, x0 + 0.5, p[0]) * sm(x1 + 3, x1 - 0.5, p[0]);
    if (w <= 0) continue;
    const zc = at(p[0], 1),
      e = E(p[0] - x0),
      ze = zc + 0.3 - e,
      s = clamp((p[2] - (ze - 8)) / 8, 0, 1.2);
    if (s <= 0) continue;
    const z = p[2] + e * s * w,
      d = z - zc;
    const y0 = Math.max(p[1], top - 0.1),
      y1 = Math.min(y0, at(p[0], 2) - 0.3),
      want = y0 + (y1 - y0) * sm(-6, 0.3, d);
    const q = H.toWorld([p[0], p[1] + (want - p[1]) * w * sm(0, 0.5, s), z]);
    V[o] = q[0];
    V[o + 1] = q[1];
    V[o + 2] = q[2];
  }
}
function lowShade(code, T) {
  const a = 'let pg9 = wF(i.uv.xy, 9);',
    m = '/ dim, 10, 0.0);';
  const heads = [8, 9, 10].map((i) => `textureLoad(wField, vec2i(${i}, 0), 9, 0)`);
  if (!T.map || !code.includes(a) || !code.includes(m) || !heads.every((h) => code.includes(h))) return code;
  code = code
    .replace(m, `/ dim, select(10, ${T.map}, fhLow), 0.0);`)
    .replace('fn pgMap(', 'var<private> fhLow: bool;\nfn pgMap(');
  code = code.replace(a, `fhLow = p.y < ${T.y.toFixed(2)}; ` + a);
  heads.forEach((h, i) => {
    code = code.split(h).join(`textureLoad(wField, vec2i(${i + 8} + select(0, 4, fhLow), 0), 9, 0)`);
  });
  return code;
}

function makeHost(ctx, cfg) {
  const { PARTS, FRAME, LOOK } = cfg,
    low = !!cfg.low;
  const dev = ctx.device,
    tuned = LOOK.params || {};
  const keys = new Map(),
    reg = ctx.engine?.params?.m,
    moved = [];
  const own_ = (k) => {
    let o = keys.get(k);
    if (o === undefined) {
      o = reg?.has?.(k) || k.startsWith('pl_') ? 'falls.' + k : k;
      if (o !== k) moved.push(k);
      keys.set(k, o);
    }
    return o;
  };
  const param = low
    ? (k, d) => {
        if (k in tuned) d = tuned[k];
        else if (k in (cfg.up.tuned || {})) d = cfg.up.tuned[k];
        return ctx.param ? +ctx.param('low.' + k, d) : d;
      }
    : (k, d) => {
        if (k in tuned) d = tuned[k];
        return ctx.param ? +ctx.param(own_(k), d) : d;
      };
  if (LOOK.plunge) globalThis[low ? 'PLUNGE_LOW' : 'PLUNGE'] = { ...LOOK.plunge };
  const mode = param('falls', 1),
    on = mode > 0 && (PARTS.length > 0 || mode > 1);
  let parts = on ? [...PARTS].sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  const owned = [],
    own = (o) => (owned.push(o), o);
  const pre_ = low ? 'falls-low-' : 'falls-';
  const H = {
    ctx,
    dev,
    param,
    own,
    moved,
    shared: {},
    tierName: cfg.name,
    lowMap: cfg.map || 0,
    buf: (d, u = 128) => own(ctx.buffer(d, u)),
    load: (n, opt) => ctx.loadAsset(low && n.startsWith('water-falls-') ? 'water-fallslow-' + n.slice(12) : n, opt),
    timing: (n) => {
      try {
        return ctx.timing?.(pre_ + n) || undefined;
      } catch {
        return undefined;
      }
    },
  };
  globalThis[low ? 'FALLS_LOW' : 'FALLS'] = H;
  const fail = (p, e) => {
    console.warn(`falls ${p.name} failed:`, e?.stack || e);
    (H.errors ||= []).push(String(e?.stack || e));
  };
  const api = { H, on, fall: null, parts, tuned, owns: (F) => !!F && F === api.fall };
  api.shade = (code, had = []) => {
    for (const p of parts)
      if (p.shade && !had.some((q) => q.name === p.name))
        try {
          code = p.shade(code);
        } catch (e) {
          fail(p, e);
        }
    return code;
  };
  api.strip = (C, B, falls, G) => {
    const F = falls.find((f) => f.name === cfg.name) || (low ? null : falls.reduce((a, b) => (b.H > a.H ? b : a)));
    if (!F || (low && F === cfg.up.fall)) return;
    const Rb = ribbon(C),
      mid = (F.a0 + F.a1) / 2;
    let [fx, fz] = F.dir;
    const l = Math.hypot(fx, fz) || 1;
    fx /= l;
    fz /= l;
    const [ox, oz] = Rb.world(mid, F.crestAt ? F.crestAt(mid) : Rb.Z(F.f.a));
    const fr = (H.frame = FRAME || { origin: [ox, F.yBot, oz], dir: [fx, fz], H: F.H, halfWidth: F.span / 2 });
    const O = fr.origin,
      [dx, dz] = fr.dir;
    Object.assign(H, {
      C,
      B,
      fall: F,
      falls,
      ribbon: Rb,
      G,
      toWorld: (p) => [O[0] + dz * p[0] + dx * p[2], O[1] + p[1], O[2] - dx * p[0] + dz * p[2]],
      toLocal: (p) => {
        const x = p[0] - O[0],
          z = p[2] - O[2];
        return [dz * x - dx * z, p[1] - O[1], dx * x + dz * z];
      },
    });
    H.reach = 0;
    for (const f of falls)
      if (f !== F && f.H > 12) {
        const z = H.toLocal(f.top)[2];
        if (z > 20 && (!H.reach || z < H.reach)) H.reach = z;
      }
    if (!on) return;
    api.fall = F;
    const mine = (x, y, z) => {
      let best = null,
        bd = 1e18;
      for (const f of falls) {
        const d = (f.foot[0] - x) ** 2 + (f.foot[2] - z) ** 2 + 4 * (f.yBot + f.H / 2 - y) ** 2;
        if (d < bd) {
          bd = d;
          best = f;
        }
      }
      return best === F;
    };
    const cut = (V, I) => {
      const r = [];
      for (let q = 0; q < I.length; q += 3) {
        const o = I[q] * FSTRIDE;
        if (!mine(V[o], V[o + 1], V[o + 2])) r.push(I[q], I[q + 1], I[q + 2]);
      }
      return new Uint32Array(r);
    };
    G.I = cut(G.V, G.I);
    G.SI = cut(G.SV, G.SI);
    const P = [];
    for (let o = 0; o < G.P.length; o += PSTRIDE)
      if (!mine(G.P[o], G.P[o + 1], G.P[o + 2])) for (let c = 0; c < PSTRIDE; c++) P.push(G.P[o + c]);
    G.P = new Float32Array(P);
    G.teeth = G.teeth.filter((t) => !mine(t.x, t.yTop - 1, t.z));
  };
  api.build = async () => {
    if (!api.fall) return;
    for (const p of parts) {
      try {
        await p.load?.(H);
      } catch (e) {
        fail(p, e);
      }
      try {
        const m = await p.rock?.(H);
        if (m?.I?.length) {
          const A = H.teeth || { V: new Float32Array(0), I: new Uint32Array(0) },
            V = new Float32Array(A.V.length + m.V.length),
            I = new Uint32Array(A.I.length + m.I.length),
            o = A.V.length / 16;
          V.set(A.V);
          V.set(m.V, A.V.length);
          I.set(A.I);
          for (let i = 0; i < m.I.length; i++) I[A.I.length + i] = m.I[i] + o;
          H.teeth = { V, I };
        }
      } catch (e) {
        fail(p, e);
      }
    }
    if (!H.low && !low) api.soon();
    return H.teeth;
  };
  api.mist = (F, wind, room, fx, fz) => {
    try {
      return H.shared.mistPlan?.(F, wind, room, fx, fz) || [];
    } catch (e) {
      fail({ name: 'mist' }, e);
      return [];
    }
  };
  let early = null,
    gate = null,
    open = null,
    earlyRun = null;
  api.soon = () => {
    if (!api.fall || !ctx.afterPhysics || ctx.baking || !dev) return;
    setTimeout(() => {
      if (early || api.joined || !(param('falls.early', 1) > 0)) return;
      gate = new Promise((r) => {
        open = r;
      });
      early = { lpipe: true };
      earlyRun = api.attach(early);
      earlyRun.catch(() => {});
    }, 0);
  };
  api.attach = async (post) => {
    if (!api.fall || !post?.lpipe) return null;
    if (post !== early) {
      api.joined = true;
      if (early) {
        open(post);
        return earlyRun;
      }
    }
    const fr = H.frame,
      hw = fr.halfWidth,
      pre = ctx.commonWGSL + fogHook(ctx.commonWGSL);
    const lo = [-hw - 8, 1.5, -14],
      hi = [hw + 8, fr.H + 8, 70];
    const U = new Float32Array(28);
    U.set([...fr.origin, fr.H, ...fr.dir, hw, 0, 1, 1, 1, 1, ...lo, 0, ...hi, 0, 1, 1, 1, 0]);
    const K = [
      ['fk0', 8],
      ['fk1', 9],
      ['fk2', 10],
      ['fk3', 11],
      ['fLight', 20],
      ['fSun', 21],
      ['fBounce', 22],
    ];
    const sync = () => {
      for (const [k, i] of K) U[i] = param(k, 1);
    };
    sync();
    const ubo = own(dev.createBuffer({ size: U.byteLength, usage: 72 }));
    dev.queue.writeBuffer(ubo, 0, U);
    const T = ctx.terrain,
      height = gridHeight(T),
      sun = Array.from(ctx.layout?.SUN_DIR || [0, 1, 0]);
    const pos = new Float32Array(NX * ROWS * 4),
      tab = new Float32Array(NX * ROWS * 12);
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const n = (k * NY + j) * NX + i;
          let x = lo[0] + ((hi[0] - lo[0]) * i) / (NX - 1),
            y = lo[1] + ((hi[1] - lo[1]) * j) / (NY - 1),
            z = lo[2] + ((hi[2] - lo[2]) * k) / (NZ - 1),
            w = H.toWorld([x, y, z]);
          for (let s = 0; s < 14 && height(w[0], w[2]) > w[1] - 1; s++) {
            x *= 0.88;
            if (y > fr.H - 2) y += 1;
            else z += (20 - z) * 0.15;
            w = H.toWorld([x, y, z]);
          }
          w[1] = Math.max(w[1], height(w[0], w[2]) + 1.5);
          const s =
            i & 1 && i < NX - 1 ? tab.subarray((n - 1) * 12, (n - 1) * 12 + 8) : traceSky(height, w, sun, 10, 3, 400);
          pos.set([w[0], w[1] - 1, w[2], 0], n * 4);
          tab.set(s, n * 12);
          tab.set(w, n * 12 + 8);
        }
    H.probes = tab;
    const raw = own(dev.createTexture({ size: [NX, ROWS, 3], format: 'rgba16float', usage: 20 }));
    const lit = own(dev.createTexture({ size: [NX, ROWS, 4], format: 'rgba16float', usage: 21 }));
    H.lit = lit;
    const att = (t, n) =>
      Array.from({ length: n }, (_, i) => ({
        view: t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      }));
    const rawA = att(raw, 3),
      litA = att(lit, 4),
      tb = H.buf(tab);
    const posB = H.buf(pos),
      rawOf = () => dev.createBindGroup({ layout: post.lbg0, entries: [{ binding: 0, resource: { buffer: posB } }] });
    let rawG = post === early ? null : rawOf();
    const V = 7,
      ents = [
        { binding: 0, visibility: V, buffer: {} },
        { binding: 1, visibility: V, texture: { viewDimension: '2d-array' } },
        { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: V, texture: {} },
        { binding: 4, visibility: V, texture: { sampleType: 'depth' } },
      ];
    const bgl = dev.createBindGroupLayout({ entries: ents }),
      bbgl = dev.createBindGroupLayout({ entries: ents.slice(0, 3) });
    const bg = (l, r) =>
      dev.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource })) });
    const bbg = bg(bbgl, [{ buffer: ubo }, raw.createView({ dimension: '2d-array' }), { buffer: tb }]);
    const bm = await ctx.shader(pre + BAKE, 'falls-light');
    const bake = await dev.createRenderPipelineAsync({
      label: 'falls-light',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bbgl] }),
      vertex: { module: bm, entryPoint: 'vs' },
      fragment: { module: bm, entryPoint: 'fs', targets: [0, 1, 2, 3].map(() => ({ format: 'rgba16float' })) },
    });
    Object.assign(H, {
      wgsl: pre + BODY,
      bgl,
      ubo,
      U,
      layout: (...b) => dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bgl, ...b] }),
      shader: (code, label) => ctx.shader(pre + BODY + code, 'falls-' + label),
    });
    const wbox = (a, b) => {
      const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let k = 0; k < 8; k++) {
        const w = H.toWorld([k & 1 ? b[0] : a[0], k & 2 ? b[1] : a[1], k & 4 ? b[2] : a[2]]);
        for (let c = 0; c < 3; c++) {
          r[c] = Math.min(r[c], w[c]);
          r[c + 3] = Math.max(r[c + 3], w[c]);
        }
      }
      return r;
    };
    H.worldBox = wbox;
    const def = wbox([-hw - 15, -5, -25], [hw + 15, fr.H + 10, 50]);
    const kept = parts;
    if (gate)
      parts = parts.map((p) =>
        p.init && p.name !== 'hyb2' && p.name !== 'plunge'
          ? {
              ...p,
              init: async (h) => {
                await gate;
                return p.init(h);
              },
            }
          : p,
      );
    let PF = null;
    try {
      const m = await import('./perf-rt.js');
      PF = m.start(H, { refresh: (L, F) => PERF.refresh(L, F), run: (e, t) => pfRun(e, t) });
    } catch (e) {
      console.warn('perf: runtime layer off,', e?.message || e);
    }
    const live = (
      await Promise.all(
        parts
          .filter((p) => p.init)
          .map(async (p) => {
            try {
              const r = await (PF ? PF.init(p) : p.init(H));
              /*perf:runtime*/ return r && { p, r, key: pre_ + p.name };
            } catch (e) {
              fail(p, e);
              return null;
            }
          }),
      )
    ).filter(Boolean);
    H.live = live;
    if (PF)
      try {
        await PF.ready(live);
      } catch (e) {
        console.warn('perf: runtime layer off,', e?.message || e);
        PF = null;
      }
    parts = kept;
    if (gate) {
      post = await gate;
      rawG = rawOf();
    }
    const lv = lit.createView({ dimension: '2d-array' });
    let G = null,
      key = null,
      key2 = null;
    const skip = (k) => ctx.engine?.skip?.has(k);
    let pfLit = true;
    const pfRun = (enc, tg) => {
      const f = tg.fr;
      if (!f || !tg.depthCopyView || !tg.frameBG || skip('falls') || (low && skip('falls-low'))) return;
      const m = tg.viewProj || f.viewProj;
      let any = false;
      for (const L of live) {
        L.rect = L.dead || skip(L.key) ? null : rect(L.r.box || def, m, tg.width, tg.height);
        if (L.rect) any = true;
      }
      if (!any) return;
      tg.need?.();
      if (PF) {
        pfLit = PF.frame(enc, tg, live);
        tg = PF.tg;
      }
      if (key !== tg.colorCopyView || key2 !== tg.depthCopyView) {
        key = tg.colorCopyView;
        key2 = tg.depthCopyView;
        G = bg(bgl, [{ buffer: ubo }, lv, { buffer: tb }, key, key2]);
      }
      sync();
      U[24] = f.t ?? 0;
      U[25] = tg.dt || 0;
      U[26] = tg.width;
      U[27] = tg.height;
      dev.queue.writeBuffer(ubo, 0, U);
      if (pfLit) {
        let p = enc.beginRenderPass({ colorAttachments: rawA });
        p.setPipeline(post.lpipe);
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(1, rawG);
        p.draw(3);
        p.end();
        p = enc.beginRenderPass({ colorAttachments: litA });
        p.setPipeline(bake);
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(1, bbg);
        p.draw(3);
        p.end();
      }
      const F = {
        t: f.t ?? 0,
        dt: tg.dt || 0,
        camPos: f.camPos,
        rect: null,
        bind: (q) => {
          q.setBindGroup(0, tg.frameBG);
          q.setBindGroup(1, G);
        },
        refresh: () => tg.refresh?.(),
      };
      for (const L of live) {
        if (!L.rect) continue;
        F.rect = L.rect;
        if (PF) PF.refresh(L, F);
        else PERF.refresh(L, F); /*perf:refresh*/
        try {
          if (PF) PF.draw(L, enc, tg, F);
          else L.r.draw(enc, tg, F);
        } catch (e) {
          if (PF?.warming) {
            PF.skipped.push('warm ' + L.p.name + ': ' + (e?.message || e));
            continue;
          }
          L.dead = true;
          fail(L.p, e);
        }
      }
    };
    if (PF && post.warm) {
      const w0 = post.warm;
      post.warm = (...a) => {
        const r = w0.apply(post, a);
        PF.warm();
        return r;
      };
    } /*perf:runtime2*/
    return pfRun;
  };
  api.dispose = () => {
    try {
      H.perf?.dispose();
    } catch {}
    for (const L of H.live || []) L.r.dispose?.();
    owned.forEach((o) => o.destroy());
  };
  return api;
}
const PERF = (function hostHelper(noColour, noDepth) {
  const NC = new Set(noColour),
    ND = new Set(noDepth);
  return {
    refresh(L, F) {
      const st = F.pf || (F.pf = { clean: false }),
        n = L.p && L.p.name;
      if (!(st.clean && NC.has(n))) {
        F.refresh();
        st.clean = true;
      }
      if (!ND.has(n)) st.clean = false;
    },
  };
})([], ['hyb2']);
