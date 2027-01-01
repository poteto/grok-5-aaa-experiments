import { SKEL } from '../material/coral/palette.js';

export const LW = 12;

export const LOOKS = { value: 0.4, hue: 0 };
export function packLook(out, c, l) {
  if (!l) return;
  const o = c * LW;
  out[o] = 1;
  out[o + 1] = l.gain ?? 1;
  out[o + 2] = l.warm ?? 0;
  out[o + 3] = l.cool ?? 0;
  out[o + 4] = l.tip ?? 1;
  out[o + 5] = l.relief ?? 1;
  out[o + 6] = l.occ ?? 1;
  const e = l.extra || [];
  for (let k = 0; k < 4; k++) out[o + 8 + k] = e[k] || 0;
}
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function shift(c, g, w, b) {
  const l0 = lum(c),
    d = [c[0] * 2 ** w, c[1], c[2] * 2 ** b],
    k = (l0 * g) / Math.max(1e-5, lum(d));
  return d.map((v) => v * k);
}
const reTau = (R, o, g, w, b) => {
  const c = shift(
    [0, 1, 2].map((a) => SKEL[a] * Math.exp(-R[o + a])),
    g,
    w,
    b,
  );
  for (let a = 0; a < 3; a++) R[o + a] = -Math.log(Math.min(0.97, Math.max(0.008, c[a] / SKEL[a])));
};

export function applyLooks(recs, looks, mine) {
  const n = recs.length / 32,
    out = new Float32Array(recs),
    extra = new Float32Array(Math.max(1, n) * 8);
  out.extra = extra;
  if (mine) for (let i = 0; i < n; i++) extra.set(mine.subarray(i * 4, i * 4 + 4), i * 8 + 4);
  for (let i = 0; i < n; i++) {
    const o = i * LW;
    if (!looks[o]) continue;
    const b = i * 32,
      g = Math.min(1.25, 1 + (looks[o + 1] - 1) * LOOKS.value),
      w = looks[o + 2] * LOOKS.hue,
      c = looks[o + 3] * LOOKS.hue;
    if (g !== 1 || w || c) {
      reTau(out, b + 8, g, w, c);
      reTau(out, b + 12, g, w, c);
      if (out[b + 21] > 0) reTau(out, b + 20, g, w * 0.5, c * 0.5);
      out.set(shift([out[b + 16], out[b + 17], out[b + 18]], Math.sqrt(g), w * 0.5, c * 0.5), b + 16);
    }
    out[b + 23] *= looks[o + 4];
    out[b + 11] *= looks[o + 4];
    out[b + 27] *= looks[o + 5];
    out[b + 7] *= looks[o + 6];
    extra.set(looks.subarray(o + 8, o + 12), i * 8);
  }
  return out;
}
