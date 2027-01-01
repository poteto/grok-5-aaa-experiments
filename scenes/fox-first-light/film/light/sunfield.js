import { BOLD } from './boldplace.js';

export const SF = {
  n: 768,
  sx: 0.848,
  sz: -0.53,
  a0: -26,
  a1: 44,
  ac: -1,
  ak: 12,
  c0: -50,
  c1: 10,
  cc: -2,
  ck: 8,
  lean: 0.5,
  run: 1.2,
  bend: 2.0,
  tilt: 0.45,
  relief: 0.14,
  plane: [0.043, -0.017, -0.02],
  top: 10,
  row: 1920,
  far0: 18,
  far1: 55,
};
const len = Math.hypot(SF.sx, SF.sz);
SF.sx /= len;
SF.sz /= len;
const warp = (c, k, a, b) => {
  const f0 = Math.asinh((a - c) / k),
    f1 = Math.asinh((b - c) / k);
  return {
    f0,
    f1,
    to: (v) => (Math.asinh((v - c) / k) - f0) / (f1 - f0),
    from: (t) => c + k * Math.sinh(f0 + t * (f1 - f0)),
  };
};
const WA = warp(SF.ac, SF.ak, SF.a0, SF.a1),
  WC = warp(SF.cc, SF.ck, SF.c0, SF.c1);

export const sfAlong = (x, z) => x * SF.sx + z * SF.sz,
  sfAcross = (x, z) => z * SF.sx - x * SF.sz;
export const sfWorld = (a, c) => [a * SF.sx - c * SF.sz, a * SF.sz + c * SF.sx];
export const sfCol = (i) => WC.from((i + 0.5) / SF.n),
  sfRow = (j) => WA.from((j + 0.5) / SF.n);

export const sfRelief = (a, c, g) => {
  const r = (g - (SF.plane[0] + SF.plane[1] * a + SF.plane[2] * c)) / SF.relief,
    q = Math.hypot((a + 3) / 12, (c + 3) / 10);
  return ((SF.relief * r) / Math.sqrt(1 + r * r)) * (1 - ss(0.7, 1.1, q));
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const K = {
  bg: BOLD.background,
  crown: BOLD.crown,
  c0: BOLD.crownFrom,
  c1: BOLD.crownTo,
  f0: BOLD.farFrom,
  f1: BOLD.farTo,
};

export const sfKeep = (x, z, h) => {
  const k = K.bg + (K.crown - K.bg) * ss(K.c0, K.c1, h);
  return k + (1 - k) * ss(K.f0, K.f1, Math.hypot(x, z));
};
const f = (v) => (+v).toFixed(5);

const OV = BOLD.over || [0, 0.01, 0, 0, -1, 0, 1];
export const sfOver = (a, c, h) => {
  if (h <= OV[5] || OV[4] < 0) return 0;
  const m = OV[2] + OV[3] * Math.min(0, c - OV[1]);
  return (
    ss(OV[5], OV[6], h) *
    (1 - ss(1.0, 1.6, h)) *
    ss(OV[0] - 0.3, OV[0], c) *
    (1 - ss(OV[1], OV[1] + 0.15, c)) *
    (1 - ss(OV[4], OV[4] + 0.3, Math.abs(a - m)))
  );
};

export const SF_WGSL = /* wgsl */ `
// x light let through, y share of the earlier light kept, z weight of the field over the earlier map
fn sfAt(p: vec3f) -> vec3f {
  let g = flLandF(p.xz).x;
  let h = clamp(p.y - g, 0.0, ${f(SF.top)});
  let far = smoothstep(${f(K.f0)}, ${f(K.f1)}, length(p.xz));
  let keep = mix(mix(${f(K.bg)}, ${f(K.crown)}, smoothstep(${f(K.c0)}, ${f(K.c1)}, h)), 1.0, far);
  let S = vec2f(${f(SF.sx)}, ${f(SF.sz)});
  let a0 = dot(p.xz, S); let c0 = p.z * S.x - p.x * S.y;
  // The lookup follows the sun ray down from the snow to a plane through the stage, so bands bend over the drifts.
  // The small lean across is that of trunks that do not stand plumb.
  let rl = (g - (${f(SF.plane[0])} + ${f(SF.plane[1])} * a0 + ${f(SF.plane[2])} * c0)) / ${f(SF.relief)};
  let dh = ${f(SF.relief)} * rl * inverseSqrt(1.0 + rl * rl) * (1.0 - smoothstep(0.7, 1.1, length(vec2f((a0 + 3.0) / 12.0, (c0 + 3.0) / 10.0))));
  let a = a0 - dh * ${f(SF.bend)} - min(h * ${f(SF.lean)}, ${f(SF.run)}); let c = c0 - dh * ${f(SF.tilt)};
  let uv = vec2f((asinh((c - ${f(SF.cc)}) / ${f(SF.ck)}) - ${f(WC.f0)}) / ${f(WC.f1 - WC.f0)}, (asinh((a - ${f(SF.ac)}) / ${f(SF.ak)}) - ${f(WA.f0)}) / ${f(WA.f1 - WA.f0)});
  let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  var v = 0.0;
  if (e > 0.0 && h < 8.0) {
    let t = clamp(uv * ${f(SF.n)}, vec2f(0.5), vec2f(${f(SF.n - 0.5)}));
    let m = textureSampleLevel(keyMap, linearSmp, (t + vec2f(0.0, ${f(SF.row)})) / vec2f(768.0, 4224.0), 0.0);
    // prefiltered with distance from the eye and with height, so fine bands neither shimmer nor crawl
    let d = length(p - frame.camPos.xyz);
    let w = smoothstep(${f(SF.far0)}, ${f(SF.far1)}, d);
    let r = max(m.z, 0.1);
    v = mix(mix(m.x, m.y, w), m.w, smoothstep(0.35, 0.9, h)) * (1.0 - smoothstep(r * 0.6, r, h)) * smoothstep(0.0, 0.03, e);
  }
  if (h > ${f(OV[5])} && h < 1.6 && c0 > ${f(OV[0] - 0.3)} && c0 < ${f(OV[1] + 0.15)} && ${OV[4] < 0 ? 'false' : 'true'}) {
    let om = ${f(OV[2])} + ${f(OV[3])} * min(0.0, c0 - ${f(OV[1])});
    v = max(v, smoothstep(${f(OV[5])}, ${f(OV[6])}, h) * (1.0 - smoothstep(1.0, 1.6, h)) * smoothstep(${f(OV[0] - 0.3)}, ${f(OV[0])}, c0) * (1.0 - smoothstep(${f(OV[1])}, ${f(OV[1] + 0.15)}, c0)) * (1.0 - smoothstep(${f(OV[4])}, ${f(OV[4] + 0.3)}, abs(a0 - om))));
  }
  return vec3f(v, keep, 1.0 - smoothstep(${f(K.f1)}, ${f(K.f1 + 15)}, length(p.xz)));
}
`;

export function decodeField(buf) {
  const N = SF.n * SF.n,
    A = new Float32Array(N * 4);
  for (let c = 0; c < 4; c++) {
    let v = 0;
    const s = c === 2 ? 1 / 32 : 1 / 255;
    for (let p = 0; p < N; p++) {
      v = (p % SF.n ? v + buf[c * N + p] : buf[c * N + p]) & 255;
      A[c * N + p] = v * s;
    }
  }
  return A;
}
export async function loadField(name = './sunfield.bin') {
  const res = await fetch(new URL(name, import.meta.url));
  return decodeField(
    new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
  );
}
const ok = (A) => A.length === SF.n * SF.n * 4;

export function fieldAt(A, x, y, z, ground, soft = 0) {
  const h = Math.min(Math.max(y - ground, 0), SF.top),
    keep = sfKeep(x, z, h),
    w = 1 - ss(K.f1, K.f1 + 15, Math.hypot(x, z));
  if (!ok(A)) return [0, keep, w];
  const a0 = sfAlong(x, z),
    c0 = sfAcross(x, z),
    dh = sfRelief(a0, c0, ground);
  const a = a0 - dh * SF.bend - Math.min(h * SF.lean, SF.run),
    u = WC.to(c0 - dh * SF.tilt),
    v = WA.to(a),
    e = Math.min(u, v, 1 - u, 1 - v);
  if (e <= 0 || h >= 8) return [0, keep, w];
  const n = SF.n,
    N = n * n,
    fu = Math.min(n - 1.001, Math.max(0, u * n - 0.5)),
    fv = Math.min(n - 1.001, Math.max(0, v * n - 0.5));
  const i = fu | 0,
    j = fv | 0,
    s = fu - i,
    t = fv - j,
    p = j * n + i;
  const at = (o) =>
    (A[o + p] * (1 - s) + A[o + p + 1] * s) * (1 - t) + (A[o + p + n] * (1 - s) + A[o + p + n + 1] * s) * t;
  const r = Math.max(at(2 * N), 0.1),
    up = ss(0.35, 0.9, h);
  let l = at(0);
  if (soft > 0) l += (at(N) - l) * soft;
  if (up > 0) l += (at(3 * N) - l) * up;
  return [Math.max(l * (1 - ss(r * 0.6, r, h)) * ss(0, 0.03, e), sfOver(a0, c0, h)), keep, w];
}

export const fieldMap = (lo, keep, o) => {
  const m = Math.max(lo, keep * o[0]);
  return [m, 0, m > 1e-3 ? Math.max(o[2], Math.min(1, lo / m)) : 0, Math.max(lo, keep * o[3])];
};

export function fieldAtlas(A, old) {
  const out = new Float32Array(768 * 1536 * 4),
    N = SF.n * SF.n;
  if (ok(A))
    for (let p = 0; p < N; p++) {
      out[p * 4] = A[p];
      out[p * 4 + 1] = A[N + p];
      out[p * 4 + 2] = A[2 * N + p];
      out[p * 4 + 3] = A[3 * N + p];
    }
  for (let r = 0; r < 768; r++)
    for (let q = 0; q < 768 * 4; q++)
      out[768 * 768 * 4 + r * 3072 + q] = 0.5 * (old[r * 2 * 3072 + q] + old[(r * 2 + 1) * 3072 + q]);
  return out;
}
