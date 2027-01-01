import { clamp, ss } from './util.js';

const CELL = 0.008,
  TN = 16,
  TS = CELL * TN,
  GX = 192,
  GZ = 112,
  MAXT = 500;
const IDX = (GX * GZ) / 4;
export const TOUCH_ROWS = 1 + IDX + MAXT * TN * TN;

export function bakeTouch(list, sun) {
  const out = new Float32Array(TOUCH_ROWS * 4);
  const live = list.filter((c) => c.rank < 1.6).sort((a, b) => (a.rank < 1 ? 0 : 1) - (b.rank < 1 ? 0 : 1));
  if (!live.length) return out;
  let x0 = 1e9,
    z0 = 1e9;
  for (const c of live) {
    x0 = Math.min(x0, c.x);
    z0 = Math.min(z0, c.z);
  }
  x0 -= 0.4;
  z0 -= 0.4;
  out.set([x0, z0, 1, 0]);
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = -sun[0] / hl,
    sz = -sun[2] / hl;
  const len = clamp(0.6 / Math.max(sun[1] / hl, 0.05), 1.6, 2.8);
  const tiles = new Map();
  let nt = 0;
  const tile = (i, j) => {
    if (i < 0 || j < 0 || i >= GX || j >= GZ) return -1;
    const k = j * GX + i;
    let t = tiles.get(k);
    if (t === undefined) {
      if (nt >= MAXT) return -1;
      t = nt++;
      tiles.set(k, t);
      out[4 + k] = t + 1;
    }
    return (1 + IDX + t * TN * TN) * 4;
  };
  for (const c of live) {
    const r = c.r * 1.3,
      L = r * len * c.tall,
      tk = 0.85 + 0.15 * ss(0.008, 0.018, c.r),
      R = r * 1.9 + L;
    const i0 = Math.floor((c.x - R - x0) / CELL),
      i1 = Math.ceil((c.x + R - x0) / CELL),
      j0 = Math.floor((c.z - R - z0) / CELL),
      j1 = Math.ceil((c.z + R - z0) / CELL);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * CELL - c.x,
          dz = z0 + (j + 0.5) * CELL - c.z;
        const d = Math.hypot(dx, dz) / r;
        const ao = 1 - ss(0.7, 1.8, d);
        const al = dx * sx + dz * sz,
          ac = Math.abs(-dx * sz + dz * sx);
        let sh = 0;
        if (al > -r * 0.3 && al < L + r) {
          const u = clamp(al / (L + r * 0.6), 0, 1),
            w = r * (1.0 - 0.45 * u) + 0.004;
          sh = (1 - ss(w * 0.5, w * (1.15 + 0.5 * u), ac)) * (1 - ss(0.4, 1, u)) * ss(-r * 0.3, r * 0.5, al);
        }
        if (ao < 0.02 && sh < 0.02) continue;
        if (i < 0 || j < 0) continue;
        const b = tile(i >> 4, j >> 4);
        if (b < 0) continue;
        const o = b + ((j & 15) * TN + (i & 15)) * 4,
          was = Math.max(out[o], out[o + 1]);
        if (Math.max(ao, sh) > was) {
          out[o + 2] = c.t;
          out[o + 3] = c.rank;
        }
        out[o] = Math.max(out[o], sh * tk);
        out[o + 1] = Math.max(out[o + 1], ao * tk);
      }
  }
  return out;
}

export function touchHook(base, ctl) {
  const wgsl = /* wgsl */ `
var<private> pcrNoTouch: f32 = 0.0;
fn pcrTx(c: vec2i) -> vec4f {
  let t = c >> vec2u(4u);
  if (any(c < vec2i(0)) || t.x >= ${GX} || t.y >= ${GZ}) { return vec4f(0.0); }
  let k = t.y * ${GX} + t.x;
  let id = i32(ex_pwcrumb_store(${base + 1} + (k >> 2u))[k & 3]);
  if (id == 0) { return vec4f(0.0); }
  let s = ex_pwcrumb_store(${base + 1 + IDX} + (id - 1) * ${TN * TN} + (c.y & 15) * ${TN} + (c.x & 15));
  let K = ex_pwcrumb_data(0);
  let g = smoothstep(0.0, 0.25, frame.camPos.w - s.z) * saturate((K.y - s.w) * 8.0);
  return vec4f(s.xy * g, 0.0, 0.0);
}
fn pcrTouchAt(p: vec2f) -> vec2f {
  let H = ex_pwcrumb_store(${base});
  let q = (p - H.xy) / ${CELL} - 0.5;
  if (H.z <= 0.0 || any(q < vec2f(0.0)) || q.x >= ${(GX * TN - 1).toFixed(1)} || q.y >= ${(GZ * TN - 1).toFixed(1)}) { return vec2f(0.0); }
  let c = vec2i(q); let t = c >> vec2u(4u); let k = t.y * ${GX} + t.x;
  if (ex_pwcrumb_store(${base + 1} + (k >> 2u))[k & 3] == 0.0) { return vec2f(0.0); }
  let f = q - vec2f(c);
  return mix(mix(pcrTx(c).xy, pcrTx(c + vec2i(1, 0)).xy, f.x), mix(pcrTx(c + vec2i(0, 1)).xy, pcrTx(c + vec2i(1, 1)).xy, f.x), f.y);
}
`;
  const end = /* wgsl */ `
  if (pcrNoTouch <= 0.0 && ex_pwcrumb_data(0).x > 0.0 && dist < 30.0) {
    // read where the displaced surface lies
    let pt = pcrTouchAt(wp.xz) * ex_pwcrumb_data(0).x;
    if (pt.x + pt.y > 0.0) {
      let sh = saturate(pt.x * ${ctl.cast});
      let ao = saturate(pt.y * ${ctl.touch});
      let gone = sunL * sh;
      sunL -= gone;
      amb += dot(gone, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.85, 1.0, 1.22) * 0.15;
      amb *= 1.0 - ao * vec3f(1.1, 1.0, 0.85);
      sunL *= 1.0 - 0.4 * ao;
    }
  }`;
  return { name: 'pwcrumb', order: 80, wgsl, at: { end } };
}
