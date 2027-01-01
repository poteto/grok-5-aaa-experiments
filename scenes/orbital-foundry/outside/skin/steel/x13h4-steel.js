import { WELDS } from './layout.js';
import { KINDS, variant } from './marks.js';
import { RVAR } from './rich.js';
import { welds } from './welds.js';
import { isStreamed, CODE } from './macro.js';
const SITE = [4.5, 2.2, 15.5, 6.6],
  GW = 220,
  GH = 88;
const SEAMS = {
  ring17: [
    2100,
    [173, 1080, 1621, 2123, 2880, 3661, 4172],
    [864, 200, 1770, 252, 2977, 232, 3995, 222],
    [
      559, 18, 101, 1158, 109, 111, 1726, 16, -119, 2426, 67, 117, 2957, 68, 85, 3445, 110, -100, 3728, 15, 85, 4385,
      108, 80, 5027, 12, 134,
    ],
  ],
  ring18: [
    2100,
    [388, 873, 1944, 2806, 3654, 4299],
    [628, 225, 2059, 218, 3684, 176],
    [
      720, 11, 81, 1183, 61, 95, 1575, 64, 95, 1868, 87, 111, 2860, 110, 85, 3631, 107, 131, 4316, 15, -121, 5184, 89,
      -89,
    ],
  ],
  ring19: [
    2100,
    [380, 1204, 1981, 3009, 4038],
    [548, 247, 2071, 286, 2982, 183],
    [
      496, 75, 81, 1219, 102, -118, 1509, 99, 85, 1907, 70, 129, 2579, 15, 120, 2920, 15, 122, 3756, 12, 108, 4346, 15,
      110, 4832, 18, 101,
    ],
  ],
  ring20: [
    2100,
    [368, 1236, 1865, 2613, 3468, 4117],
    [646, 192, 1887, 231, 3444, 149],
    [
      149, 62, -110, 717, 16, 91, 1194, 84, 116, 1962, 60, 87, 2399, 101, -114, 2970, 93, -84, 3864, 17, 116, 4618, 106,
      81,
    ],
  ],
  ring21: [
    2100,
    [162, 712, 1243, 2319, 2847, 3494],
    [543, 267, 2142, 248, 3414, 275],
    [
      483, 105, 89, 1224, 110, 106, 1842, 79, 132, 2406, 84, 82, 3062, 86, 111, 3318, 109, 92, 3703, 83, 86, 4025, 61,
      86, 4627, 89, 104,
    ],
  ],
  seam17_0: [5110, [346, 1407], [434, 198], [472, 84, -77, 1140, 79, 103, 1825, 74, 102, 2571, 110, -112]],
  seam19_0: [8770, [288, 946, 1758], [682, 270], [545, 64, -113, 1236, 110, -125, 1627, 72, -112, 2068, 110, 117]],
  gore0_2: [
    12430,
    [168, 773, 1489, 2037, 2884],
    [316, 146, 1354, 266, 2887, 195],
    [
      249, 91, -107, 574, 18, -97, 957, 16, 130, 1459, 86, -117, 2028, 88, -79, 2684, 109, 102, 2975, 95, 111, 3711, 72,
      129,
    ],
  ],
  gore0_3: [
    12430,
    [267, 1300, 1904, 2655],
    [805, 265, 2215, 240],
    [189, 13, -131, 598, 72, 131, 1484, 13, 100, 1950, 108, 80, 2329, 70, 81, 3123, 12, -124, 3883, 14, -131],
  ],
};
const hash = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const weight = (x, y, big) => {
  const u = x / 0.35 + y * 37,
    i = Math.floor(u),
    run = hash(i, 7, 91) + (hash(i + 1, 7, 91) - hash(i, 7, 91)) * ss(0, 1, u - i);
  return Math.min(
    1,
    Math.max(
      0,
      0.15 + (run - 0.45) * 1.8 + (hash(Math.round(x * 1000), Math.round(y * 1000), 5) - 0.5) * 1.1 + big * 0.3,
    ),
  );
};
function layout(M, env, L) {
  const [X0, Y0, X1, Y1] = SITE,
    E = [],
    PR = [],
    PL = [],
    pr = env.profile;
  const ks = (x) => Math.min(1, Math.max(0.3, pr.radius(x) / pr.R));
  const inside = (x, y, m = 0.1) => x > X0 - m && x < X1 + m && y > Y0 - m && y < Y1 + m;
  const toH = (p) => [p[0], env.arc((Math.atan2(p[2], p[1]) * 180) / Math.PI)];
  const add = (box, ...v) => E.push([box, v]);
  for (const q of L?.features || []) {
    if (q.tiled || !q.plate || !q.h || !inside(q.h[0], q.h[1], 1.6)) continue;
    const P = q.plate,
      ku = q.scale?.along || 1,
      kv = q.scale?.around || 1;
    const x = q.h[0] + (P.cu || 0) / ku,
      y = q.h[1] + (P.cv || 0) / kv,
      a = P.hl / ku,
      b = P.hw / kv,
      r = Math.min(P.corner, P.hl, P.hw);
    PL.push([x, y, a - r, b - r, r]);
    if (!q.by)
      add(
        [x - a - 0.05, y - b - 0.05, x + a + 0.05, y + b + 0.05],
        x,
        y,
        1,
        0,
        a,
        b,
        2,
        (P.width || 0.012) / 2,
        r,
        0,
        0,
        300 + PL.length,
        1,
        0,
        1,
        -1,
      );
  }
  const under = (x, y) =>
    PL.some(([px, py, a, b, r]) => {
      const u = Math.abs(x - px) - a,
        v = Math.abs(y - py) - b;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) < r;
    });
  let id = 0;
  for (const w of welds(env, { step: 5, clip: false })) {
    id++;
    const S = SEAMS[w.id];
    if (!S) continue;
    const [a0, ties, reps, segs] = S,
      a = w.arc[0],
      b = w.arc[w.arc.length - 1],
      ring = a[0] === b[0],
      joint = w.kind === 'joint';
    const W = WELDS.welds[w.ring],
      fl = ring && W[3] & 16 ? -1 : 1,
      at = PR.length / 4;
    const off = ring ? W[2] * 4.096 : 1.37 * (w.kind === 'seam' ? w.ring : +w.id.split('_')[1]);
    for (let i = 0, k = 0; i <= 231; i++) {
      const u = i * 0.02;
      let tt = 1,
        rp = 0;
      for (const t of ties) {
        const o = u - t / 1000;
        if (Math.abs(o - 0.05) < Math.abs(tt - 0.05)) tt = o;
      }
      for (let j = 0; j < reps.length; j += 2)
        rp = Math.max(rp, Math.sqrt(Math.max(0, 1 - ((u - reps[j] / 1000) / (reps[j + 1] / 2000)) ** 2)));
      while (k < segs.length - 3 && u >= segs[k] / 1000) k += 3;
      const u0 = k ? segs[k - 3] / 1000 : -0.2,
        u1 = segs[k] / 1000,
        e = segs[k + 2] > 0 ? 0.04 : 0.15;
      const m =
        Math.min(1, 1.3 * Math.max((ss(u0, u0 + e, u) * ss(u1, u1 - e, u) * segs[k + 1]) / 100, rp)) *
        (1 - ss(-0.02, 0, tt) * (1 - ss(0, 0.14, tt)));
      PR.push(m, ((joint ? 0.026 : 0.02) * Math.abs(segs[k + 2])) / 100 + 0.012 * rp, 0, 0);
    }
    const tail = [
      w.width / 2,
      0,
      a0 / 1000,
      ring ? 1 : ks((a[0] + b[0]) / 2),
      a[0],
      0,
      id,
      fl,
      off,
      w.strip >= 12 ? 2 : w.strip >= 8 ? 1 : 0,
      at,
    ];
    if (ring) add([a[0] - 0.045, Y0, a[0] + 0.045, Y1], a[0], 0, 0, 1, 1e3, ...tail);
    else add([a[0], a[1] - 0.045, b[0], a[1] + 0.045], 0, a[1], 1, 0, b[0], ...tail);
  }
  const mark = (x, y, g, r, l, k, lg, wt, ph) => {
    const m = r * 1.8 + l + 0.004;
    add(
      [x - m, y - m, x + m, y + m],
      x,
      y,
      Math.cos(g),
      Math.sin(g),
      l,
      r,
      1,
      Math.min(1.1, Math.max(0.75, k * 1.5)),
      lg,
      ks(x),
      wt,
      ++id,
      ph,
      0,
      0,
      0,
    );
  };
  for (let i = 0; i < M.length; i += 4) {
    const y = M[i],
      x = M[i + 1],
      k = M[i + 3],
      [n, r, l, g, , , sh] = KINDS[k];
    if (sh || !inside(x, y) || under(x, y)) continue;
    const [s, st, t, fin] = RVAR[variant(y, x)],
      lg = l > 0.012,
      rr = +(r * s).toFixed(5);
    const ms = Math.min(k < 2 ? 1.15 : 9, (Math.round(M[i + 2] * 255) / 255) * 1.15);
    mark(
      x,
      y,
      (g * Math.PI) / 180 + t * (lg ? 0.3 : 2.5),
      rr,
      lg ? l * (0.85 + (0.3 * (st - 0.6)) / 0.9) : l * st,
      M[i + 2],
      +lg,
      weight(x, y, +(n !== 'dot')),
      fin * 11 + rr * 900 + ms * 37,
    );
  }
  for (const m of L?.marks?.({ x0: X0, x1: X1 }) || []) {
    const p = m.pos,
      [x, y] = toH(p);
    if (!inside(x, y) || Math.abs(Math.hypot(p[1], p[2]) - pr.radius(x)) > 0.05) continue;
    const [x2, y2] = toH(p.map((v, i) => v + m.dir[i] * 0.01)),
      l = Math.max(0, (m.len - m.width) / 2),
      lg = +(l > 0.006);
    mark(x, y, Math.atan2((y2 - y) * ks(x), x2 - x), (m.width / 2) * 0.95, l, m.strength, lg, weight(x, y, lg), 0);
  }
  const C = Array.from({ length: GW * GH }, () => []),
    cl = (v, n) => Math.max(0, Math.min(n, Math.floor(v / 0.05)));
  E.forEach(([[a, b, c, d]], i) => {
    for (let j = cl(b - Y0, GH - 1); j <= cl(d - Y0, GH - 1); j++)
      for (let q = cl(a - X0, GW - 1); q <= cl(c - X0, GW - 1); q++) C[j * GW + q].push(i);
  });
  const i0 = 1 + (GW * GH) / 2,
    e0 = i0 + Math.ceil(C.reduce((n, c) => n + c.length, 0) / 4),
    p0 = e0 + E.length * 4;
  const out = new Float32Array(p0 * 4 + PR.length);
  out.set([1, i0, e0, 0]);
  out.set(PR, p0 * 4);
  let o = 0;
  C.forEach((c, i) => {
    out[4 + i * 2] = o;
    out[5 + i * 2] = c.length;
    out.set(c, i0 * 4 + o);
    o += c.length;
  });
  E.forEach(([, v], i) => {
    if (!v[6]) v[15] += p0;
    out.set(v, (e0 + i * 4) * 4);
  });
  return out;
}
const cut = (a, b) => CODE.slice(CODE.indexOf(a), CODE.indexOf(b));
const gen = () =>
  cut('fn hm_steel_h', '// one bundle') +
  cut('fn hm_steel_weld', 'let ga =') +
  cut('let hw = hw0', 'let fr = hm_steel_fade') +
  'return vec4f(C.x, C.y, hw * (0.95 + 0.1 * sideN), pitch); }\n' +
  `
fn h4(x: f32, y: f32, s: u32) -> vec4f { return hm_steel_r4(i32(floor(x)), i32(floor(y)), s); }
fn nz(x: f32, s: u32) -> f32 { return hm_steel_n1(x, 4096, s); }
fn grit(p: vec2f, c: vec2f, tx: f32, s: u32) -> f32 {
  let row = floor(p.y / c.y); let x = p.x / c.x + h4(row, 3.0, s).x * 17.0; let y = fract(p.y / c.y) * 2.0 - 1.0;
  return (h4(x, row, s + 1u).x * 2.0 - 1.0) * (1.0 - y * y) * sin(fract(x) * 3.1416) * 1.8 * smoothstep(0.6, 1.5, c.y / tx);
}
fn line(ph: f32, u: f32, pf: f32, k: f32, tx: f32, s: u32) -> vec3f {
  let Q = h4(ph, k, s); let f = fract(ph);
  let l = (smoothstep(0.0, 0.3, f) - smoothstep(0.3, 1.0, f) - 0.5) * smoothstep(1.0, 2.5, pf / tx) * (0.4 + 1.2 * Q.x) * (1.35 - smoothstep(0.2, 0.9, abs(u - (Q.y * 1.6 - 0.8)) / (0.6 + Q.z)));
  return vec3f(0.0001, 0.4, -0.1) * l;
}
//                                   
fn ground(a: f32, d: f32, tx: f32, s: u32) -> vec3f {
  let c = floor(a / 0.45); let R = h4(c, 7.0, s); let th = (R.x - 0.5) * 0.7 + 0.15;
  let cs = vec2f(cos(th), sin(th)); var g = vec2f(dot(vec2f(a, d), cs), dot(vec2f(a, d), vec2f(-cs.y, cs.x)));
  let o = fract(g.x / 0.03) - 0.5; g.y += o * o * 0.004 * (R.y - 0.3);
  let k = s + u32(c + 500.0) * 7u;
  let t = (grit(g, vec2f(0.008, 0.001), tx, k) * 0.7 + grit(g + 1.3, vec2f(0.012, 0.0018), tx, k + 3u) * 0.6) * (0.7 + 0.4 * nz(a * 40.0, k)) * smoothstep(0.0, 0.06, 0.5 - abs(fract(a / 0.45) - 0.5));
  return vec3f(t * 0.00004, t * 0.18 + 0.01, -t * 0.06 - 0.02);
}
fn seam(a: f32, d: f32, hw: f32, M: vec2f, W: vec4f, tx: f32, s: u32) -> vec3f {
  let ad = abs(d); var o = vec3f(0.0); var w = hw;
  if (ad < 0.012) {
    var P = vec4f(0.0, a / 0.004, hw, 0.004);
    if (W.w >= 0.0) { P = hm_steel_weld(vec2f(a * W.x + W.y, d), tx, u32(W.z)); }
    w = P.z; let on = 1.0 - smoothstep(w * 0.85, w + tx, ad);
    if (on > 0.0) {
      let u = clamp(d / w, -1.0, 1.0);
      if (W.w < 0.0) { o = line((a + sqrt(1.0 - u * u * 0.95) * w * 0.8) / 0.0016 + 1.5 * nz(a * 60.0, s), u, 0.0016, 9.0, tx, s) * 1.6 * on; }
      else { let R = h4(P.x, 5.0, u32(W.z) * 37u + 11u); let nf = 2.0 + floor(R.z * 2.0);
        o = line(P.y * nf + 0.4 * sin(u * 2.5 + R.w * 6.0), u, P.w / nf, P.x + 100.0, tx, s) * on; }
    }
  }
  let mw = min(max(M.y * 0.95, w + 0.008), 0.034) + (nz(a * 17.0, s + 3u) - 0.5) * 0.003;
  let gm = (1.0 - smoothstep(mw - 0.003, mw + 0.003, ad)) * smoothstep(w * 1.25, w * 1.25 + 0.002, ad) * M.x;
  if (gm > 0.0) { o += ground(a, d, tx, s + 70u) * gm; }
  return o;
}
fn mark(l: vec2f, r: f32, len: f32, lg: f32, wt: f32, ph: f32, tx: f32, s: u32) -> vec3f {
  var q = l.yx; var sc = 1.0;
  if (ph > 0.0) {
    let n = clamp(q / r, vec2f(-2.0), vec2f(2.0)); let wp = 1.0 - smoothstep(0.0025, 0.005, len);
    q = q * vec2f(1.0 + 0.25 * wp * n.y * sin(ph), 1.0) + wp * r * vec2f(0.1 * n.y * n.y * cos(ph), 0.14 * cos(ph * 1.7) * n.x);
  }
  q = mix(q / vec2f(r, r + len), vec2f(q.x, q.y - clamp(q.y, -len, len)) / r, lg);
  let g = atan2(q.y, q.x); let dist = length(q);
  if (ph > 0.0) {
    let sd = fract(ph * 0.137); let v2 = fract(sd * 3.77 + 0.3);
    sc = 0.95 + 0.08 * v2 + (0.1 * dot(q / max(dist, 1e-3), vec2f(cos(sd * 40.0), sin(sd * 40.0))) * fract(sd * 7.31) + sin(g * 2.0 + sd * 6.3) * (0.05 + 0.06 * v2) + sin(g * 3.0 + sd * 17.0) * (0.03 + 0.04 * fract(sd * 13.1 + 0.6))) * (1.0 - lg * 0.8);
  }
  let R = h4(7.0, 1.0, s);
  let e = dist / sc + 0.025 * sin(g * 5.0 + R.x * 6.0) + 0.015 * sin(g * 9.0 + R.y * 6.0);
  let px = max(tx / r, 0.03); let k = 0.7 + 0.5 * wt;
  let cov = 1.0 - smoothstep(1.0 - px, 1.03 + px, e);
  let rim = cov * smoothstep(0.8 - px, 0.95, e);
  let wall = smoothstep(0.4, 1.05, e);
  let mot = (nz(q.x * 3.0 + q.y * 2.0, s) - 0.5) * cov;
  return vec3f((wall - 1.0) * 0.0005 * k, mot * 0.15 - rim * (0.5 + 0.25 * wt) - cov * 0.1, cov * 0.15);
}
fn field(p: vec2f, tx: f32) -> vec3f {
  let H = vec4u(tx_layout(0u));
  let ci = clamp(vec2i(floor((p - vec2f(4.5, 2.2)) / 0.05)), vec2i(0), vec2i(219, 87));
  let cc = u32(ci.y * 220 + ci.x); let C4 = tx_layout(H.x + cc / 2u); let C = vec2u(select(C4.xy, C4.zw, (cc & 1u) == 1u));
  var acc = vec3f(0.0); var pl = false;
  for (var i = 0u; i < C.y; i++) {
    let ii = C.x + i; let b = H.z + u32(tx_layout(H.y + ii / 4u)[ii % 4u]) * 4u;
    let A = tx_layout(b); let B = tx_layout(b + 1u); let D = tx_layout(b + 2u); let W = tx_layout(b + 3u);
    let o = p - A.xy; let s = u32(D.w);
    if (B.z > 1.5) {
      let q = abs(o) - (B.xy - D.x); let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - D.x;
      pl = pl || d < 0.0;
      if (abs(d) < 0.04) {
        let a = select(o.x + sign(o.y) * 20.0, o.y + sign(o.x) * 40.0, q.x > q.y); let n = nz(a * 3.0, s);
        acc += seam(a, d, B.w, vec2f(1.0 + 0.6 * n, B.w + select(0.023, 0.019, d > 0.0) * (0.7 + 0.6 * n)), W, tx, s);
      }
    } else if (B.z < 0.5) {
      let a = dot(o, A.zw); let d = select(o.x, o.y, A.z > 0.5) * D.x;
      if (!pl && abs(d) < 0.04 && a < B.x && a > select(-1e3, D.y, A.z > 0.5)) {
        let x = clamp((a - B.w) / 0.02, 0.0, 230.0); let j = u32(W.w) + u32(x);
        acc += seam(a, d, B.y, mix(tx_layout(j).xy, tx_layout(j + 1u).xy, fract(x)), W, tx, s);
      }
    } else {
      let q = vec2f(o.x, o.y * D.y); let l = vec2f(dot(q, A.zw), dot(q, vec2f(-A.w, A.z)));
      if (abs(l.x) < B.x + B.y * 1.8 && abs(l.y) < B.y * 1.8) { acc += mark(l, B.y, B.x, D.x, D.z, W.x, tx, s) * B.w; }
    }
  }
  let e = min(p - vec2f(4.5, 2.2), vec2f(15.5, 6.6) - p);
  return acc * smoothstep(0.0, 0.1, min(e.x, e.y));
}
fn x13h4s_entry(uv: vec2f, tx: f32) -> vec4f {
  if (tx > 0.003) { return vec4f(0.5); }
  var F: array<vec3f, 3>; let st = max(tx, 0.00025);
  for (var i = 0; i < 3; i++) { F[i] = field(uv + vec2f(f32(i & 1), f32(i >> 1)) * st, tx); }
  return saturate(vec4f(vec2f(F[1].x - F[0].x, F[2].x - F[0].x) / st / 0.6, F[0].y / 0.8, F[0].z / 0.25) * 0.5 + 0.5);
}`;
let ON = false,
  HELD;
export function register(M, env) {
  if (env?.profile) HELD = [Float32Array.from(M), env];
}
export function apply(code) {
  const K = globalThis.__texkit;
  if (!code.includes('fn sk_steel(')) return code;
  if (!ON && HELD && isStreamed() && K?.streamSurface && (globalThis.__stream?.version ?? 0) >= 4) {
    ON = true;
    K.streamSurface('hull.steel4', {
      rect: SITE,
      texel: 0.00025,
      pack: 'raw',
      derive: false,
      resident: false,
      bias: 0.75,
      need: [7, 27, 0, 0, 0, 350, 100, 150, 100, 150, 50],
      fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
      entry: 'x13h4s_entry',
      detail: gen(),
      layout: () => {
        const [M, env] = HELD,
          F = env.mods?.features;
        let L = null;
        try {
          if (!F?.legacy) L = F?.layout?.(env);
        } catch {}
        return layout(M, env, L);
      },
    });
  }
  if (!ON) return code;
  return (
    code +
    `
fn sk_dense_post(c: SkCtx, s0: SkSurf) -> SkSurf {
  let q = saturate(tx_qDetail());
  if (q <= 0.004 || !c.steel || !c.hull || c.fp > 0.0014) { return s0; }
  let wd = min(abs(s0.aux.x), abs(s0.aux.y)); let mk = max(s0.aux.z, s0.aux.w);
  if ((wd > 0.04 && mk <= 0.0) || any(c.q < vec2f(4.5, 2.2)) || any(c.q > vec2f(15.5, 6.6))) { return s0; }
  let k = q * (1.0 - smoothstep(0.0006 + 0.0004 * q, 0.001 + 0.0004 * q, c.fp)) * saturate((s0.metal - 0.5) * 2.5) * max(1.0 - smoothstep(0.034, 0.04, wd), saturate(mk * 20.0));
  if (k <= 0.004) { return s0; }
  let F = (tx_sample(TX_hull_steel4, c.q, c.gx, c.gy) * 2.0 - 1.0) * k * mix(select(0.7, 1.0, wd < 0.009), 1.0, saturate(mk * 20.0));
  var s = s0; let sl = F.xy * 0.6;
  s.n = sk_bend(c, s.n, sl);
  s.rough = clamp(s.rough + F.w * 0.25, 0.05, 0.9);
  let key = normalize(c.L2.xy + 0.35 * c.V2.xy + vec2f(0.15, 0.1));
  s.albedo *= 1.0 + F.z * 0.8 + clamp(-dot(sl, key) * (0.6 + 1.6 * saturate(F.w * 2.0)), -0.25, 0.15);
  return s;
}
`
  );
}
