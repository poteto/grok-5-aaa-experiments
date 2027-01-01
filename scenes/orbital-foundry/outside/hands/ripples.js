//
//
//
//
//
export const RIPPLE = { pitch: 0.0052, depth: 0.0005 };

function hash(v) {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
const h2 = (x, y, s) =>
  (hash((Math.imul(x, 1597334677) ^ hash((Math.imul(y, 3812015801) ^ s) >>> 0)) >>> 0) >>> 8) / 16777216;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/*                                                                                                                    */
export function ripple(k, x, y0, span, soft = 1) {
  const P = RIPPLE.pitch,
    s = k * 17 + 3,
    u = Math.max(-1.3, Math.min(1.3, x / span));
  //
  const y =
    y0 +
    0.0016 * Math.sin(y0 * 190 + k * 1.3) +
    0.0006 * Math.sin(x * 160 + y0 * 110 + k) +
    0.1 * Math.sin(y0 * 80 + k * 2.1) * x;
  const c = Math.floor(y / P),
    w = P * 0.27 * soft;
  let h = 0.35;
  for (let i = c - 1; i <= c + 1; i++) {
    const r0 = h2(i, 7, s),
      r1 = h2(i, 7, s + 1),
      r2 = h2(i, 7, s + 2),
      r3 = h2(i, 7, s + 3);
    const cy = (i + 0.25 + 0.5 * r0) * P + (r1 - 0.5) * 0.1 * x + (r2 - 0.5) * P * 0.6 * (1 - u * u);
    const d = (y - cy) / w;
    if (d > 4 || d < -4) continue;
    //
    const side = r3 < 0.5 ? u : -u,
      part = r2 < 0.4 ? 0.15 + 0.85 * sm(-1.1, 0.6, side + (r0 - 0.5)) : 1;
    const a = (0.55 + 0.6 * r1) * part * (0.8 + 0.2 * Math.sin(u * 3 + r3 * 6.28));
    h -= (a * 1.25 * Math.exp(-d * d)) / Math.sqrt(soft);
  }
  return h;
}

const f5 = (v) => (+v).toFixed(5);
export const rippleWgsl = () => /* wgsl */ `
const GLV_RP: f32 = ${f5(RIPPLE.pitch)};
fn glv_ripple(k: u32, x: f32, y0: f32, span: f32, soft: f32) -> f32 {
  let P = GLV_RP; let s = k * 17u + 3u; let fk = f32(k); let u = clamp(x / span, -1.3, 1.3);
  let y = y0 + 0.0016 * sin(y0 * 190.0 + fk * 1.3) + 0.0006 * sin(x * 160.0 + y0 * 110.0 + fk) + 0.1 * sin(y0 * 80.0 + fk * 2.1) * x;
  let c = i32(floor(y / P)); let w = P * 0.27 * soft; var h = 0.35;
  for (var j = -1; j <= 1; j++) {
    let i = c + j; let id = vec2i(i, 7);
    let r0 = ofm_h2(id, s); let r1 = ofm_h2(id, s + 1u); let r2 = ofm_h2(id, s + 2u); let r3 = ofm_h2(id, s + 3u);
    let cy = (f32(i) + 0.25 + 0.5 * r0) * P + (r1 - 0.5) * 0.1 * x + (r2 - 0.5) * P * 0.6 * (1.0 - u * u);
    let d = (y - cy) / w;
    if (abs(d) < 4.0) {
      let side = select(-u, u, r3 < 0.5);
      let part = select(1.0, 0.15 + 0.85 * smoothstep(-1.1, 0.6, side + (r0 - 0.5)), r2 < 0.4);
      let a = (0.55 + 0.6 * r1) * part * (0.8 + 0.2 * sin(u * 3.0 + r3 * 6.28));
      h -= a * 1.25 * exp(-d * d) / sqrt(soft);
    }
  }
  return h;
}
`;
