//
//
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 8; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() - 1.5) * 1.4;
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}

const N = 512;
//
export function detailTile() {
  const r = rng(4711),
    n = N * N,
    H = new Float32Array(n),
    Tn = new Float32Array(n).fill(0.5),
    P = new Float32Array(n);
  //
  const lat = (m) => {
    const L = Float32Array.from({ length: m * m }, () => r());
    return (x, y) => {
      const fx = (x / N) * m,
        fy = (y / N) * m,
        i = fx | 0,
        j = fy | 0;
      let a = fx - i,
        b = fy - j;
      a = a * a * (3 - 2 * a);
      b = b * b * (3 - 2 * b);
      const i1 = (i + 1) % m,
        j1 = (j + 1) % m;
      return (
        (L[j * m + i] * (1 - a) + L[j * m + i1] * a) * (1 - b) + (L[j1 * m + i] * (1 - a) + L[j1 * m + i1] * a) * b
      );
    };
  };
  const l1 = lat(4),
    l2 = lat(8),
    l3 = lat(16),
    l4 = lat(32),
    l5 = lat(64),
    l6 = lat(128);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      P[k] = l1(x, y) * 0.35 + l2(x, y) * 0.25 + l3(x, y) * 0.2 + l4(x, y) * 0.12 + l5(x, y) * 0.08;
      H[k] = (l4(x, y) + l5(x, y) * 0.6 + l6(x, y) * 0.4) * 1.5;
      Tn[k] = 0.5 + (l3(x, y) - 0.5) * 0.3 + (l6(x, y) - 0.5) * 0.3;
    }
  for (let s = 0; s < 1400; s++) {
    const cx = r() * N,
      cy = r() * N,
      rad = 3 + 40 * Math.pow(r(), 4),
      el = r.r(1, 2),
      an = r() < 0.6 ? 1.8 + r.g() * 0.3 : r() * 3.14,
      ca = Math.cos(an),
      sa = Math.sin(an);
    const sides = 4 + ((r() * 3) | 0),
      sec = 6.2832 / sides,
      ph = r() * 6.28,
      tx = r.g() * 0.25,
      ty = r.g() * 0.25,
      z0 = r() * 2 + rad * 0.12,
      tn = r.r(0.25, 0.75),
      R = Math.ceil(rad * el * 1.2);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const a = (x * ca + y * sa) / (rad * el),
          b = (-x * sa + y * ca) / rad;
        if (a * a + b * b > 2) continue;
        const th = Math.atan2(b, a) + ph + 6.2832,
          q = (Math.sqrt(a * a + b * b) * Math.cos((th % sec) - sec / 2)) / 0.8;
        if (q >= 1) continue;
        const k = (((cy | 0) + y + N) & (N - 1)) * N + (((cx | 0) + x + N) & (N - 1)),
          v = z0 + (tx * x + ty * y) * 0.6 - Math.max(0, q - 0.8) * 6;
        if (v > H[k]) {
          H[k] = v;
          Tn[k] = tn;
        }
      }
  }
  let lo = 1,
    hi = 0;
  for (let k = 0; k < n; k++) {
    lo = Math.min(lo, P[k]);
    hi = Math.max(hi, P[k]);
  }
  const o = new Uint8Array(n * 4),
    q8 = (v) => clamp(Math.round(v * 255), 0, 255);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        at = (a, b) => H[((y + b) & (N - 1)) * N + ((x + a) & (N - 1))];
      const gx = (at(1, 0) - at(-1, 0)) * 0.5,
        gy = (at(0, 1) - at(0, -1)) * 0.5,
        avg = (at(4, 0) + at(-4, 0) + at(0, 4) + at(0, -4)) / 4;
      o[k * 4] = q8(0.5 + gx * 0.5);
      o[k * 4 + 1] = q8(0.5 + gy * 0.5);
      o[k * 4 + 2] = q8(Tn[k] - clamp((avg - H[k]) * 0.15, -0.1, 0.3));
      o[k * 4 + 3] = q8((P[k] - lo) / (hi - lo));
    }
  return { w: N, h: N, data: o, repeat: true };
}

const f = (v) => v.toFixed(5);
export const wgsl = (az) => {
  const A = (az * Math.PI) / 180,
    FR = { nx: Math.cos(A), nz: Math.sin(A), ux: Math.sin(A), uz: -Math.cos(A) };
  return /*wgsl*/ `
@group(1) @binding(8) var wTile: texture_2d<f32>;
fn wTap(q: vec2f, a: vec2f, b: vec2f) -> vec4f { return textureSampleGrad(wTile, fRep, q, a, b); }
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  if (fu.a.w < 0.5) { return O; }
  let U = vec3f(${f(FR.ux)}, 0.0, ${f(FR.uz)}); let Nn = vec3f(${f(FR.nx)}, 0.0, ${f(FR.nz)}); let Y = vec3f(0.0, 1.0, 0.0);
  let p = vec3f(dot(I.p, U), I.p.y, dot(I.p, Nn));
  let dx = vec3f(dot(I.dx, U), I.dx.y, dot(I.dx, Nn)); let dy = vec3f(dot(I.dy, U), I.dy.y, dot(I.dy, Nn));
  var g = normalize(cross(I.dx, I.dy)); if (dot(g, I.gn) < 0.0) { g = -g; }
  g = normalize(mix(g, I.gn, 0.5));
  let gl = vec3f(dot(g, U), g.y, dot(g, Nn));
  // aux: r freshness, g stretch of the chart, b cavity-ish, a turf
  let st = I.aux.g; let turf = I.aux.a;
  var w = pow(abs(gl), vec3f(4.0)); w /= (w.x + w.y + w.z + 1e-5);
  let s1 = 1.0 / 16.0; let s2 = 1.0 / 5.3;
  let tz = wTap(p.xy * s1, dx.xy * s1, dy.xy * s1);
  let tx = wTap(p.zy * s1 + 0.37, dx.zy * s1, dy.zy * s1);
  let ty = wTap(p.xz * s1 + 0.71, dx.xz * s1, dy.xz * s1);
  let t = tx * w.x + ty * w.y + tz * w.z;
  let q2 = select(select(p.xy, p.zy, w.x > w.z), p.xz, w.y > max(w.x, w.z));
  let a2 = select(select(dx.xy, dx.zy, w.x > w.z), dx.xz, w.y > max(w.x, w.z)); let b2 = select(select(dy.xy, dy.zy, w.x > w.z), dy.xz, w.y > max(w.x, w.z));
  let t2 = wTap(q2 * s2, a2 * s2, b2 * s2);
  let t3 = wTap(vec2f(p.x + p.z * 0.6, p.y + p.z * 0.8) / 53.0, vec2f(dx.x + dx.z * 0.6, dx.y + dx.z * 0.8) / 53.0, vec2f(dy.x + dy.z * 0.6, dy.y + dy.z * 0.8) / 53.0);
  let pert = (Nn * (tx.r - 0.5) + Y * (tx.g - 0.5)) * w.x + (U * (ty.r - 0.5) + Nn * (ty.g - 0.5)) * w.y + (U * (tz.r - 0.5) + Y * (tz.g - 0.5)) * w.z;
  let hz = I.aux.b;
  let k = max(1.3 * st, 0.6 * hz) + 0.25;
  let tone = (t.b - 0.5) + (t2.b - 0.5) * 0.6;
  // on stretched chart, keep only the broad colour of the atlas
  let bl = textureSampleLevel(fCol, fS, I.uv, 3.5).rgb;
  let t4 = wTap(q2 * 0.61 + 0.13, a2 * 0.61, b2 * 0.61);
  var alb = mix(I.albedo, bl * bl, st * 0.7) * (1.0 + tone * max(1.1 * st, 0.55 * hz) + (t4.b - 0.5) * (0.3 + 0.6 * hz));
  // turf in few crisp patches
  let m = turf + (t.a - 0.5) * 0.7 + (t2.b - 0.5) * 0.5 + (t.b - 0.5) * 0.4;
  let e = clamp(I.fw * 0.8, 0.02, 0.15);
  let gm = smoothstep(0.6 - e, 0.6 + e, m) * step(0.05, turf);
  let dry = smoothstep(0.4, 0.65, t3.a * 0.5 + t.a * 0.5);
  let grass = mix(vec3f(0.050, 0.060, 0.028), vec3f(0.105, 0.098, 0.048), dry) * (0.8 + 1.1 * (t2.b - 0.3) + 0.8 * (t.b - 0.5));
  O.albedo = mix(alb, grass, gm);
  let n0 = normalize(mix(I.n, I.gn, st * 0.5));
  let p2 = select(select(U * (t2.r - 0.5) + Y * (t2.g - 0.5), Nn * (t2.r - 0.5) + Y * (t2.g - 0.5), w.x > w.z), U * (t2.r - 0.5) + Nn * (t2.g - 0.5), w.y > max(w.x, w.z));
  let p4 = select(select(U * (t4.r - 0.5) + Y * (t4.g - 0.5), Nn * (t4.r - 0.5) + Y * (t4.g - 0.5), w.x > w.z), U * (t4.r - 0.5) + Nn * (t4.g - 0.5), w.y > max(w.x, w.z));
  O.n = normalize(n0 - (pert + p2 * 0.6) * (k + 0.5 * gm) - p4 * (0.3 + 0.7 * hz));
  O.cav = I.cav * clamp(1.0 + min(tone, 0.0) * 1.2 * max(st, hz * 0.7), 0.5, 1.0);
  O.rough = mix(I.rough, 0.95, gm);
  return O;
}
`;
};
