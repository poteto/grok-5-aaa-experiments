import { swap } from './kit.js';

export function sharpenBase(m) {
  let o = swap(
    m,
    'let a0 = tN(rp, rx, ry); let c0 = tC(rp, rx, ry);',
    'let fsB = mix(1.0, 0.6, saturate(srfK(0)) * fwClay(si.wp) * (1.0 - saturate(srfD(2)))); let a0 = tN(rp, rx * fsB, ry * fsB); let c0 = tC(rp, rx * fsB, ry * fsB);',
  );
  o = swap(
    o,
    'let a1 = tN(bq, bx, by); let c1 = tC(bq, bx, by);',
    'let a1 = tN(bq, bx * fsB, by * fsB); let c1 = tC(bq, bx * fsB, by * fsB);',
  );
  return o;
}

export const STONE_HELP = /* wgsl */ `
fn srfFloorK(k: f32) -> f32 { return clamp(k, 0.0, 1.5); }

fn srfFloorAniso(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = length(dx); let b = length(dy); let ax = select(dy, dx, a > b); let hi = max(a, b); let lo = min(a, b);
  let w = max(hi / 4.0, lo) * 0.8;
  let lod = log2(max(w * 1024.0, 1.0));
  let st = ax * (0.3 * saturate((hi / max(lo, 1e-7) - 1.0) * 0.5));
  return (srfLod(p - st, l, lod) + srfLod(p, l, lod) + srfLod(p + st, l, lod)) / 3.0;
}
`;
