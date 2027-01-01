import { clamp, sm, wrapC, blur } from './cloth.js';
export const MW = 64,
  MH = 128,
  REC = 6;
/*                                                                 */
function lipsOf(X, C, at) {
  const N = 64,
    E = new Float32Array(N).fill(-9),
    V = X.V;
  for (let p = 0; p < V.length; p += 10) {
    const v = V[p + 1];
    if (V[p + 7] !== 0 || Math.abs(v - at) > 0.02 || V[p + 6] < 0.7) continue;
    const i = ((Math.floor((V[p] / C) * N) % N) + N) % N;
    if (v > E[i]) E[i] = v;
  }
  let hit = 0;
  for (let i = 0; i < N; i++) if (E[i] > -9) hit++;
  if (hit < N * 0.8) return null;
  for (let i = 0; i < N; i++)
    if (E[i] < -9) {
      let a = 1,
        b = 1;
      while (E[(i - a + N) % N] < -9) a++;
      while (E[(i + b) % N] < -9) b++;
      E[i] = (E[(i - a + N) % N] * b + E[(i + b) % N] * a) / (a + b);
    }
  return E;
}
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/*                                       */
export function layOf(T) {
  const sp = T.spec,
    F = globalThis.__fabricDense,
    lays = F?.lays || [];
  let r = null;
  try {
    r = globalThis.__fabric?.dense?.relief(sp.suit.model, T.seg.piece);
  } catch {}
  const u = r?.parts?.[0]?.user?.[0] >>> 0,
    l = lays[((u >>> 7) & 15) | (((u >>> 19) & 31) << 4)];
  if (l?.role === sp.kind) return l;
  return lays.find((q) => q.role === sp.kind && (q.side | 0) === (sp.side | 0) && (q.who | 0) === (sp.who | 0)) || null;
}
/*                                                                          */
export function plan(T, lay, shot = '') {
  const sp = T.spec,
    R = T.R,
    C = T.C,
    v0 = R.rect[1],
    v1 = R.rect[3],
    L = sp.lay || globalThis.__fabric?.lay || {};
  const kind = sp.kind,
    arm = kind === 'arm',
    leg = kind === 'leg',
    side = sp.side | 0,
    who = sp.who | 0;
  const recs = [],
    marks = [],
    umarks = [];
  const add = (shape, k, lo, hi, B, W, H, dir, seed, D = [], E = [], G = []) => {
    const r = new Array(24).fill(0);
    r.splice(0, 4, shape, k, lo, hi);
    [B, [W, H, dir, seed], D, E, G].forEach((a, i) =>
      a.forEach((x, j) => {
        r[4 + i * 4 + j] = x || 0;
      }),
    );
    recs.push(r);
  };
  const KIND = { seam: 0, hem: 1, velcro: 3, patch: 4 };
  const A = L.arm || {},
    LG = L.leg || {};
  const strap = A.strap?.[side] ?? 0.41,
    sw = A.strapW ?? 0.015,
    bear = A.bearing ?? 0.135,
    end = A.end ?? 0.485,
    hem = LG.hem ?? 0.795;
  const big = leg ? 1.2 : 1;
  let patch = null;
  for (const f of lay.feats) {
    const flat = f.shape === 'ring' && (R.sleeve || R.legs);
    const D = [flat ? 0 : f.wa || 0, f.k1, f.p1, f.k2],
      E = [f.p2, f.vary || 0, f.k3, 0],
      k = KIND[f.kind];
    if (f.shape === 'bands') {
      if (!R.sleeve) continue;
      const n = Math.round((f.v1 - f.v0) / f.pitch),
        k0 = 1,
        k1 = Math.min(n, 5);
      add(
        2,
        5,
        f.v0 + k0 * f.pitch - 0.02,
        f.v0 + k1 * f.pitch + 0.02,
        [f.v0, f.pitch, k0, k1],
        f.pitch,
        0.0062,
        1,
        f.id,
        D,
        E,
      );
      for (let q = k0; q <= k1; q++) marks.push(f.v0 + q * f.pitch);
      continue;
    }
    if (k == null) continue;
    const H = [0.0065, 0.0075, 0, 0.004, 0][k] * big;
    const reach = 0.045;
    if (f.shape === 'ring') {
      const ext = (k >= 2 ? f.width / 2 : f.width * 1.5) + reach;
      add(0, k, f.at - ext, f.at + ext, [f.at], f.width, H, f.dir, f.id, D, E);
      if (k < 2) {
        marks.push(f.at, f.at + f.dir * 0.004, f.at + f.dir * (k ? Math.min(f.width * 0.3, 0.006) : f.width - 0.004));
      } else marks.push(f.at - f.width / 2, f.at + f.width / 2);
    } else if (f.shape === 'line') {
      if (f.sl || f.cu) continue;
      add(
        1,
        k,
        f.v0 - f.fade,
        f.v1 + f.fade,
        [f.at, f.v0, f.v1, f.fade],
        f.width,
        H * (leg ? 0.9 : 0.8),
        f.dir,
        f.id,
        D,
        E,
      );
      umarks.push(f.at, f.at + f.dir * f.width);
    } else if (f.shape === 'box') patch = f;
  }
  const wr = rng(977 + side * 31 + who * 101 + (arm ? 0 : leg ? 500 : 900)),
    rr = (a, b) => a + (b - a) * wr();
  const leave = (at, dir, len, h, groups, lean0 = 0.45, u0 = wr() * C) => {
    const flip = wr() < 0.5 ? -1 : 1;
    for (let g = 0; g < groups; g++) {
      const c = 2 + (wr() < 0.5 ? 1 : 0),
        lean = lean0 * rr(0.6, 1.2) * flip,
        lead = Math.floor(wr() * c);
      let u = u0 + ((g + rr(-0.15, 0.15)) / groups) * C;
      for (let i = 0; i < c; i++) {
        const l = len * (i === lead ? rr(1, 1.2) : rr(0.55, 0.8)),
          w = rr(0.006, 0.0085) * big * (i === lead ? 1.15 : 1);
        const a = (dir * Math.PI) / 2 + lean + (i - (c - 1) / 2) * 0.22 + rr(-0.1, 0.1);
        const v = at + dir * rr(0.002, 0.008),
          ext = l + w * 3;
        add(5, 12, v - ext, v + ext, [u, v, a, l], w, h * rr(0.8, 1.15), flip, 0, [], [], [rr(-0.1, 0.1)]);
        u += rr(0.026, 0.042) * big;
      }
    }
  };
  const lips = [];
  if (leg && T.x13?.V)
    for (const at of [who ? -1 : 0.17, lay.b0 + 0.03, lay.b1 + 0.01]) {
      const E = at > 0 && lipsOf(T.x13, C, at);
      if (E) lips.push([at, E]);
    }
  const lipAt = (at, d) => {
    const l = lips.find((q) => Math.abs(q[0] - at) < 1e-6);
    return l ? Math.max(...l[1]) : d;
  };
  if (arm) {
    const o = (side ? 0.75 : 0.25) * C,
      sg = side ? -1 : 1;
    leave(lay.b0, 1, 0.036, 0.0042, 3, 0.7, o + sg * 0.02);
    leave(bear - 0.034, -1, 0.05, 0.0045, 3, 0.6, o + sg * 0.1);
  } else if (leg) {
    const t = lipAt(lay.b0 + 0.03, lay.b0 + (T.x13 ? 0.036 : 0.004)),
      t1 = lipAt(lay.b1 + 0.01, lay.b1 + (T.x13 ? 0.016 : 0.004));
    leave(t, 1, 0.055, 0.005, 2, 0.75, 0.04);
    leave(t1, 1, 0.075, 0.0055, 3, 0.6, 0.1);
    leave(hem - 0.036, -1, 0.06, 0.005, 3, 0.7, 0.04);
  }
  const n = MW * MH,
    M = new Float32Array(n).fill(1),
    O = new Float32Array(n).fill(1),
    dx = C / MW,
    dy = (v1 - v0) / MH;
  const X = T.x13;
  let keepIn = null,
    axis = null;
  if (X?.V && X.I) {
    const V = X.V,
      I = X.I,
      hit = new Float32Array(n);
    const put = (u, v) => {
      const i = ((Math.floor(u / dx) % MW) + MW) % MW,
        j = clamp(Math.floor((v - v0) / dy), 0, MH - 1);
      hit[j * MW + i] = 1;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 10,
        b = I[t + 1] * 10,
        c = I[t + 2] * 10;
      const s = Math.min(
        8,
        1 +
          Math.ceil(
            Math.max(Math.hypot(V[b] - V[a], V[b + 1] - V[a + 1]), Math.hypot(V[c] - V[a], V[c + 1] - V[a + 1])) /
              (Math.min(dx, dy) * 0.7),
          ),
      );
      for (let p = 0; p <= s; p++)
        for (let q = 0; q <= s - p; q++)
          put(
            V[a] + ((V[b] - V[a]) * p + (V[c] - V[a]) * q) / s,
            V[a + 1] + ((V[b + 1] - V[a + 1]) * p + (V[c + 1] - V[a + 1]) * q) / s,
          );
    }
    const B = blur(hit, MW, MH, leg ? 2 : 1, leg ? 2 : 1);
    for (let k = 0; k < n; k++) {
      M[k] = 1 - (leg ? sm(0.05, 0.6, B[k]) : sm(0.1, 0.7, B[k]));
      O[k] = 1 - sm(0.05, arm ? 0.6 : 0.4, B[k]);
    }
    if (leg)
      for (let p = 0; p < V.length; p += 10)
        if (V[p + 7] === 1 && Math.abs(V[p + 1] - 0.45) < 0.02) {
          axis = V[p];
          break;
        }
    if (axis != null)
      for (let k = 0; k < n; k++) {
        const v = v0 + (Math.floor(k / MW) + 0.5) * dy;
        if (v > lay.b0 && v < lay.b1) {
          const s = sm(0.014, 0.06, Math.abs(wrapC(((k % MW) + 0.5) * dx - axis, C)));
          M[k] *= s;
          O[k] *= s;
        }
      }
    if (lips.length) {
      keepIn = M.slice();
      M.fill(1);
    }
  }
  const lock = sp.clear > 0;
  for (let j = 0; j < MH; j++) {
    const v = v0 + (j + 0.5) * dy;
    let m = 1,
      o = 1;
    if (arm) {
      m =
        sm(-0.06, -0.035, v) *
        sm(0.01, 0.02, Math.abs(v - bear)) *
        sm(sw + 0.008, sw + 0.02, Math.abs(v - strap)) *
        (1 - sm(end - 0.035, end - 0.018, v));
      o =
        sm(0.012, 0.026, Math.abs(v - bear)) *
        sm(0.035, 0.06, Math.abs(v - strap)) *
        (shot === 'work-2' && !who ? 1 - sm(0.2, 0.28, v) : 1) *
        (1 - sm(end - 0.06, end - 0.04, v));
      if (lock) o *= 1 - sm(sp.stop - 0.08, sp.stop - 0.03, v);
    } else {
      m = sm(0.0, 0.06, v) * (1 - sm(hem - 0.02, hem, v));
      o = shot === 'work-2' && who && !side ? sm(0.3, 0.38, v) : sm(0.04, 0.1, v);
    }
    for (let i = 0; i < MW; i++) {
      const k = j * MW + i,
        u = (i + 0.5) * dx;
      let mm = m,
        oo = o;
      if (arm) {
        const e = Math.max(Math.abs(wrapC(u, C)) - (side ? 0.04 : 0.075), Math.abs(v - strap) - (side ? 0.03 : 0.07));
        mm *= sm(0, 0.015, e);
        oo *= sm(0.005, 0.025, e);
        if (patch) {
          const qx = Math.abs(wrapC(u - patch.cu, C)) * patch.su - patch.hx,
            qy = Math.abs(v - patch.cv) - patch.hy;
          const e2 = side
            ? Math.hypot(qx + patch.hx, qy + patch.hy) - patch.hx
            : Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
          mm *= sm(0.004, 0.016, e2);
          oo *= sm(0.015, 0.035, e2);
        }
      }
      M[k] *= mm;
      O[k] *= oo;
    }
  }
  const head = 16,
    fAt = head,
    mAt = fAt + recs.length * 24,
    pAt = mAt + n * 2;
  const data = new Float32Array(pAt + lips.length * 68);
  data.set([
    C,
    v0,
    v1 - v0,
    recs.length,
    pAt / 4,
    mAt / 4,
    arm ? 1 : 2,
    sp.joint || 0,
    lips.length,
    lay.b0 || 0,
    lay.b1 || 0,
    0,
  ]);
  recs.forEach((r, i) => data.set(r, fAt + i * 24));
  if (keepIn)
    for (let k = 0; k < n; k++) {
      const v = v0 + (Math.floor(k / MW) + 0.5) * dy,
        i = k % MW;
      let give = 0;
      for (const [, E] of lips) {
        const d = v - E[i];
        give = Math.max(give, sm(-0.012, -0.004, d) * (1 - sm(0.02, 0.03, d)));
      }
      O[k] *= keepIn[k];
      M[k] *= Math.max(keepIn[k], give);
    }
  for (let k = 0; k < n; k++) {
    data[mAt + k * 2] = M[k];
    data[mAt + k * 2 + 1] = O[k];
  }
  lips.forEach(([at, E], i) => {
    data[pAt + i * 68] = at;
    data.set(E, pAt + i * 68 + 4);
  });
  return { data, marks, umarks, n: recs.length };
}
export function bakeCode() {
  return /* wgsl */ `
struct x13dsuit_B { a: vec4u, b: vec4u, c: vec4f };
@group(0) @binding(0) var<uniform> x13dsuit_U: x13dsuit_B;
@group(0) @binding(1) var<storage, read> x13dsuit_F: array<vec4f>;
@group(0) @binding(2) var<storage, read> x13dsuit_HM: array<u32>;
@group(0) @binding(3) var<storage, read_write> x13dsuit_O: array<u32>;
fn x13dsuit_f(i: u32) -> f32 { return x13dsuit_F[i / 4u][i % 4u]; }
fn x13dsuit_wc(x: f32, C: f32) -> f32 { return x - C * round(x / C); }
fn x13dsuit_g(x: f32) -> f32 { return exp(-x * x); }
fn x13dsuit_r(x: f32, w: f32) -> f32 { let t = saturate(x / w); return t * t * (3.0 - 2.0 * t); }
fn x13dsuit_wav(t: f32, w: vec4f, p2: f32) -> f32 { return w.x * (sin(t * w.y + w.z) + 0.45 * sin(t * w.w + p2)); }
fn x13dsuit_form(p: vec2f) -> f32 {
  let w = i32(x13dsuit_U.b.y); let h = i32(x13dsuit_U.b.z); let q = p * vec2f(f32(w), f32(h)) - 0.5; let f = floor(q); let k = q - f;
  var r = 0.0;
  for (var j = 0; j < 4; j++) { let i = ((i32(f.x) + (j & 1)) % w + w) % w; let y = clamp(i32(f.y) + (j >> 1), 0, h - 1);
    let s = unpack2x16float(x13dsuit_HM[x13dsuit_U.b.x + u32(y * w + i)]);
    r += (s.x + s.y * x13dsuit_U.c.x) * select(1.0 - k.x, k.x, (j & 1) == 1) * select(1.0 - k.y, k.y, j > 1); }
  return r;
}
//                               
fn x13dsuit_ring(q: vec2f, r: vec2f) -> f32 {
  let s = r * 0.7;
  return 0.125 * (x13dsuit_form(q + vec2f(r.x, 0)) + x13dsuit_form(q - vec2f(r.x, 0)) + x13dsuit_form(q + vec2f(0, r.y)) + x13dsuit_form(q - vec2f(0, r.y))
    + x13dsuit_form(q + s) + x13dsuit_form(q - s) + x13dsuit_form(q + vec2f(s.x, -s.y)) + x13dsuit_form(q + vec2f(-s.x, s.y)));
}
//                                                                              
fn x13dsuit_row(d: f32, t: f32, e: f32) -> f32 {
  let w = max(0.0016, e);
  let dash = 0.7 + 0.3 * cos(t / 0.0036 * 6.2832);
  return -0.0018 * x13dsuit_g(d / w) + 0.001 * x13dsuit_g(d / (w * 0.5)) * dash * (0.0016 / w);
}
@compute @workgroup_size(8, 8) fn x13dsuit_bake(@builtin(global_invocation_id) g: vec3u) {
  let W = x13dsuit_U.a.x; let Hh = x13dsuit_U.a.y; if (g.x >= W || g.y >= Hh) { return; }
  let hd = x13dsuit_F[0]; let h1 = x13dsuit_F[1]; let h2 = x13dsuit_F[2]; 
  let C = hd.x; let q = (vec2f(g.xy) + 0.5) / vec2f(f32(W), f32(Hh));
  let u = q.x * C; let v = hd.y + q.y * hd.z; let tx = max(C / f32(W), hd.z / f32(Hh));
  let e = max(0.0016, tx * 2.0);
  //     
  let mq = q * vec2f(${MW}.0, ${MH}.0) - 0.5; let mf = floor(mq); let mk = mq - mf; var mask = vec2f(0);
  for (var j = 0; j < 4; j++) { let i = ((i32(mf.x) + (j & 1)) % ${MW} + ${MW}) % ${MW}; let y = clamp(i32(mf.y) + (j >> 1), 0, ${MH - 1});
    let o = u32(h1.y) * 4u + u32(y * ${MW} + i) * 2u; mask += vec2f(x13dsuit_f(o), x13dsuit_f(o + 1u)) * select(1.0 - mk.x, mk.x, (j & 1) == 1) * select(1.0 - mk.y, mk.y, j > 1); }
  let oi = x13dsuit_U.a.z + g.y * W + g.x;
  if (mask.x <= 0.001) { x13dsuit_O[oi] = 0u; return; }
  var sew = 0.0; var fold = 0.0; var hold = 0.0; 
  let cnt = u32(hd.w);
  for (var n = 0u; n < cnt; n++) {
    let o = 4u + n * ${REC}u; let A = x13dsuit_F[o];
    if (v <= A.z || v >= A.w) { continue; }
    let B = x13dsuit_F[o + 1u]; let K = x13dsuit_F[o + 2u]; let Wv = x13dsuit_F[o + 3u]; let E = x13dsuit_F[o + 4u]; let G = x13dsuit_F[o + 5u];
    let sh = u32(A.x); let k = u32(A.y); let w = K.x; let dir = K.z;
    var H = K.y; var d = 0.0; var t = 0.0; var m = 1.0;
    if (sh == 5u) {
      //                                                                                     
      let r = vec2f(x13dsuit_wc(u - B.x, C), v - B.y); let ax = vec2f(cos(B.z), sin(B.z));
      let s = dot(r, ax) / B.w; if (s <= 0.0 || s >= 1.0) { continue; }
      let env = smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(0.25, 1.0, s));
      let z = dir * (dot(r, vec2f(-ax.y, ax.x)) - G.x * B.w * s * s) / (w * (0.6 + 0.6 * env));
      if (z < -2.6 || z > 3.0) { continue; }
      //                                                                       
      var p = 0.0;
      if (z < 0.0) { let x = 1.0 + z / 2.6; p = x * x * (2.2 - 1.2 * x); }
      else if (z < 1.2) { p = 1.0 - 1.5 * x13dsuit_r(z, 1.2); }
      else { let x = 1.0 - (z - 1.2) / 1.8; p = -0.5 * x * x; }
      fold += H * env * p;
      continue;
    }
    if (sh == 2u) {
      //                                                                                     
      let vv = v + x13dsuit_wav(u, Wv, E.x); let qq = (vv - B.x) / B.y; let kq = clamp(round(qq), B.z, B.w);
      let dl = (qq - kq) * B.y; let ad = abs(dl);
      let ins = smoothstep(B.z - 0.3, B.z, qq) * (1.0 - smoothstep(B.w, B.w + 0.3, qq));
      //                                                                                                       
      let ph = fract(clamp(qq, B.z, B.w - 0.0001)); let lp = 0.3;
      let pk0 = 0.5 + 0.5 * lp; let x = select((ph - pk0) / (1.0 - pk0), (pk0 - ph) / pk0, ph < pk0);
      let g2 = 0.0024 / (B.y * 0.5); let y0 = saturate((1.0 - x - g2) / (1.0 - g2));
      let crown = 0.55 * x13dsuit_r(y0, 0.4) + 0.45 * (1.0 - (1.0 - y0) * (1.0 - y0));
      let own = 0.9 + 0.12 * sin(floor(qq) * 2.4 + E.x) + 0.1 * sin(u / C * 12.566 + floor(qq) * 1.7);
      sew += H * ins * (crown * own - 0.5) - 0.0012 * ins * x13dsuit_g(ad / max(0.0016, e * 0.8));
      hold = max(hold, ins);
      continue;
    }
    if (sh == 0u) { t = u; d = (v - B.x - x13dsuit_wav(u, Wv, E.x)) * dir; }
    else {
      t = v; d = x13dsuit_wc(u - (B.x + x13dsuit_wav(v, Wv, E.x)), C) * dir;
      m = smoothstep(B.y - B.w, B.y + B.w, v) * (1.0 - smoothstep(B.z - B.w, B.z + B.w, v));
    }
    if (m <= 0.001 || d < -0.06 - w || d > w * 1.6 + 0.06) { continue; }
    H *= 1.0 - E.y * 0.6 * (0.5 + 0.5 * sin(t * E.z + Wv.z * 1.7));
    var r0 = 9.0; var r1 = 9.0;
    if (k == 0u) {
      //                                                                                                    
      let up = x13dsuit_r(d + e * 0.5, e); let dn = x13dsuit_r(d - w * 0.9, w * 0.45);
      let c = saturate((d - 0.004) / (w - 0.008)) * 2.0 - 1.0;
      sew += m * (H * (up - dn) * (1.0 - 0.3 * c * c) + 0.25 * H * x13dsuit_g((d - 0.002) / 0.0022) - 0.4 * H * x13dsuit_g((d + 0.003) / 0.004));
      r0 = 0.004; r1 = w - 0.004;
      hold = max(hold, m * smoothstep(-0.008, 0.0, d) * (1.0 - smoothstep(w, w + 0.01, d)));
    } else if (k == 1u) {
      //                                                                      
      let o1 = min(w * 0.3, 0.006); let rr = min(0.005, w * 0.3);
      let roll = sqrt(saturate(1.0 - (d - rr) * (d - rr) / (rr * rr * 1.3)));
      let body = x13dsuit_r(d, rr) * (1.0 - x13dsuit_r(d - w * 0.35, w * 0.9));
      sew += m * (H * max(roll * 1.1, body * 0.8) - 0.45 * H * x13dsuit_g((d + 0.004) / 0.005));
      r0 = o1; if (w >= 0.013) { r1 = o1 + 0.005; }
      hold = max(hold, m * smoothstep(-0.008, 0.0, d) * (1.0 - smoothstep(w, w + 0.01, d)));
    } else {
      //                                                 
      let ad = abs(d); let inn = x13dsuit_r(w * 0.5 - ad + e * 0.5, e);
      let y = H * inn * (1.0 - 0.2 * (ad / (w * 0.5)) * (ad / (w * 0.5)));
      r0 = -w * 0.5 + 0.003; r1 = w * 0.5 - 0.003;
      sew += m * (y - 0.2 * H * x13dsuit_g((ad - w * 0.5 - 0.002) / 0.0022));
      hold = max(hold, m * (1.0 - smoothstep(w * 0.5, w * 0.5 + 0.01, ad)));
    }
    let a0 = d - r0; let a1 = d - r1;
    sew += m * (x13dsuit_row(a0, t, e) + select(0.0, x13dsuit_row(a1, t + 0.0013, e), r1 < 8.0));
  }
  //                                                                                       
  var sharp = 0.0; var tuck = 0.0; let J = h1.w;
  if (J > 0.0) {
    let leg = h1.z > 1.5; let dj = abs(v - J);
    let zone = select(1.0 - smoothstep(0.1, 0.14, dj), 1.0 - 0.4 * smoothstep(0.1, 0.2, dj), leg);
    if (zone > 0.0) {
      //                                                                                                      
      let rw = select(vec2f(0.018), vec2f(0.012, 0.026), leg) / vec2f(C, hd.z);
      let f0 = x13dsuit_form(q); let fm = x13dsuit_ring(q, rw * 0.45); let fb = x13dsuit_ring(q, rw);
      let c = (f0 - fm) * select(1.0, 0.7, leg) + 0.9 * (fm - fb);
      //                                                     
      let a = max(abs(c) - 0.0006, 0.0) * select(1.2, 2.1, leg); let tm = select(0.0045, 0.0058, leg);
      var calm = 1.0;
      if (leg) { calm = 1.0 - 0.6 * (1.0 - smoothstep(0.01, 0.04, abs(x13dsuit_wc(u - C * 0.25, C * 0.5)))) * smoothstep(h2.y - 0.01, h2.y + 0.03, v) * (1.0 - smoothstep(h2.z - 0.03, h2.z + 0.01, v)); }
      sharp = sign(c) * tm * tanh(a / tm) * zone * calm * select(1.0, 1.15, c < 0.0);
    }
  }
  for (var n = 0u; n < u32(h2.x); n++) {
    let o = u32(h1.x) + n * 17u; if (abs(v - x13dsuit_F[o].x) > 0.06) { continue; }
    let x = q.x * 64.0 - 0.5 + 64.0; let i = u32(floor(x)); let b = o * 4u + 4u;
    let d = v - mix(x13dsuit_f(b + i % 64u), x13dsuit_f(b + (i + 1u) % 64u), fract(x));
    //                                      
    tuck -= 0.0035 * smoothstep(-0.01, -0.002, d) * (1.0 - smoothstep(0.002, 0.018, d));
  }
  var y = sew + tuck + fold * (1.0 - 0.8 * hold) + sharp * (1.0 - 0.7 * hold);
  y = 0.011 * tanh(y / 0.011);
  //                                                  
  y = (min(y, 0.0) + max(y, 0.0) * mask.y) * mask.x;
  x13dsuit_O[oi] = pack2x16float(vec2f(y, mask.x));
}
`;
}
