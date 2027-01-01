//
//
export const STRENGTH = 1;

const f = (v) => (+v).toFixed(4);
const scale = (k) => `fn lodStr(x: f32) -> f32 { return max(1.0 + (x - 1.0) * ${f(k)}, 0.08); }`;
const body = (k) =>
  `o.h *= ${f(k)}; o.side *= ${f(k)}; o.tilt *= ${f(k)}; o.cav = lodStr(o.cav); o.tone = lodStr(o.tone); o.sun = saturate(lodStr(o.sun)); if (o.form > 0.0) { o.form *= ${f(Math.min(1, k))}; }`;

export function strengthen(R, k) {
  k = Math.max(0, Math.min(2, +k));
  if (!R || !Number.isFinite(k) || k === 1) return R;
  //
  const inner = R.wgsl.match(/fn lodRelief\(I: LodIn\) -> LodOut \{[^}]*return (\w+)\(I\); \}/);
  const name = inner ? inner[1] : 'lodRelief',
    sig = new RegExp(`fn ${name}\\((\\w+): LodIn\\) -> LodOut`);
  if (sig.test(R.wgsl))
    R.wgsl =
      R.wgsl.replace(sig, `fn ${name}0($1: LodIn) -> LodOut`) +
      `\n${scale(k)}\nfn ${name}(I: LodIn) -> LodOut { var o = ${name}0(I); ${body(k)} return o; }\n`;
  const m = R.map && R.map.match(/fn lodMap\(([^)]*)\) -> LodMap/);
  if (m) {
    const args = m[1]
      .split(',')
      .map((a) => a.split(':')[0].trim())
      .join(', ');
    R.map =
      R.map.replace(m[0], `fn lodMap0(${m[1]}) -> LodMap`) +
      `\n${scale(k)}\nfn lodMap(${m[1]}) -> LodMap { var o = lodMap0(${args}); o.tilt *= ${f(k)}; o.cav = lodStr(o.cav); o.tone = lodStr(o.tone); o.sun = saturate(lodStr(o.sun)); o.form *= ${f(Math.min(1, k))}; o.hush *= ${f(Math.min(1, k))}; return o; }\n`;
  }
  if (k > 1 && R.amp) {
    R.amp *= k;
    if (R.restAmp) R.restAmp *= k;
  }
  return R;
}

//
export function release(sources) {
  for (const { R } of sources) {
    for (const T of R.textures || []) T.data = null;
    R.mask = R.fine = R.weight = R.refill = R.build = R.charts = null;
    try {
      R.release?.();
    } catch (e) {}
  }
  if (globalThis.__gorgeLod) globalThis.__gorgeLod = null;
  if (globalThis.__masseast) globalThis.__masseast = null;
}
