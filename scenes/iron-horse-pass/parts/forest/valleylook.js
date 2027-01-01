//
//
import { clamp, ih } from './snoise.js';
import { crownOut, SPECIES } from './grow.js';
import { camera } from './vista.js';

export const SHADE = { near: 2.2, far: 1.8, form: 0.8 };
//
export const GOLD = { on: false, mute: 0.3, gain: 0.95, lift: 1.3, near: 1.25, from: 16 };

//
export function valleyTree(F, o, t) {
  if (!t.dress) return;
  const w = t.wide || 1,
    k = t.tone || 1,
    warm = t.warm || 0;
  F[o + 4] *= w;
  F[o + 5] *= w;
  F[o + 6] *= w;
  F[o + 12] *= k * (1 + 0.18 * warm);
  F[o + 13] *= k * (1 + 0.02 * warm);
  F[o + 14] *= k * (1 - 0.2 * warm);
  if (t.fill > 0) {
    F[o + 22] = t.fill;
    F[o + 20] = Math.max(F[o + 20], 0.55 + 0.3 * Math.min(1, t.fill));
  }
  if (GOLD.on && t.species === 'larch') {
    const y = 0.2126 * F[o + 12] + 0.7152 * F[o + 13] + 0.0722 * F[o + 14],
      m = t.lift ? 0 : GOLD.mute,
      g = t.lift ? GOLD.near : GOLD.gain;
    for (let i = 12; i < 15; i++) F[o + i] = (F[o + i] + (y - F[o + i]) * m) * g;
    if (t.lift) F[o + 20] = 1;
  }
}
//
export const VALLEY_S2 = `if (T.nb2.z > 0.0) { let vf = T.nb2.z * (1.0 - saturate(sh * 3.0));
      let vk = mix(0.55, 1.35, smoothstep(0.0, 0.9, u)) * mix(${(1 - 0.5 * SHADE.form).toFixed(3)}, ${(1 + 0.5 * SHADE.form).toFixed(3)}, flank) * (0.75 + 0.5 * tone);
      col += xa * ${SHADE.near.toFixed(3)} * vf * vk * vec3f(0.95, 1.0, 1.08) + alb * frame.sunE.rgb * 0.012 * vf * vk * vec3f(0.8, 0.95, 1.2); }`;

//
export const valleyFar = (t) =>
  (t.fill > 0 ? 64 * Math.round(clamp(t.fill, 0, 1.9) * 8) : 0) +
  (!GOLD.on || t.species !== 'larch' ? 0 : 1024 * (t.lift > 0 ? 1 + Math.round(clamp(t.lift, 0, 1) * 3) : 1));
export const VALLEY_FAR_IN =
  'let vgold = floor(B.w / 1024.0); B.w -= floor(B.w / 1024.0) * 1024.0; let vfill = floor(B.w / 64.0) / 8.0; B.w -= floor(B.w / 64.0) * 64.0;';
//
export const VALLEY_FAR_LIT = `if (vfill > 0.0) { let vk = vfill * (1.0 - saturate(sun * 2.0)); let vx = am * ${SHADE.far.toFixed(3)} * vk + a * frame.sunE.rgb * 0.01 * vk * vec3f(0.8, 0.95, 1.2);
    am += vx * 0.75; hi += vx * ${(0.5 + SHADE.form).toFixed(3)}; lo += vx * 0.15; }
    if (vgold > 0.0 && frame.camPos.w >= ${GOLD.from.toFixed(1)}) { const vk2 = vec3f(0.2126, 0.7152, 0.0722); let vlift = (vgold - 1.0) / 3.0; let vm = ${(GOLD.mute * 0.85).toFixed(3)} * (1.0 - vlift);
    hi = mix(hi, vec3f(dot(hi, vk2)), vm) * ${GOLD.gain.toFixed(3)}; lo = mix(lo, vec3f(dot(lo, vk2)), vm) * ${GOLD.gain.toFixed(3)}; am = mix(am, vec3f(dot(am, vk2)), vm) * ${GOLD.gain.toFixed(3)};
    if (vlift > 0.0) { let vx = (am * ${GOLD.lift.toFixed(3)} + a * frame.sunE.rgb * 0.045) * vlift; am += vx * 0.7; hi += vx; lo += vx * 0.3; } }`;

//
const KEY = 'wild';
export function packedOf(E) {
  const W = E?.[KEY];
  return W?.far?.d ? W : null;
}
export const strideOf = (F) => F.stride || (F.n ? Math.round(F.d.length / F.n) : 8) || 8;

//
export function packFar(W, trees, out, mine, groundAt, drop) {
  const F = W.far,
    d = F.d,
    FS = strideOf(F);
  if (FS < 8 || d.length < F.n * FS) return false;
  let k = 0;
  for (let i = 0; i < F.n; i++) {
    const o = i * FS;
    if (mine(d[o], d[o + 2])) continue;
    if (k !== i) d.copyWithin(k * FS, o, o + FS);
    k++;
  }
  const add = out.filter((t) => t.skip && SPECIES.indexOf(t.species) >= 0 && !(drop && drop(t))),
    e = new Float32Array((k + add.length) * FS);
  e.set(d.subarray(0, k * FS));
  for (const t of add) {
    const o = k++ * FS,
      sp = SPECIES.indexOf(t.species),
      r0 = crownOut(sp, t.height, 0.45) * 1.3;
    e[o] = t.x;
    e[o + 1] = groundAt(t.x, t.z);
    e[o + 2] = t.z;
    e[o + 3] = t.height;
    e[o + 4] = sp;
    e[o + 5] = t.hue;
    e[o + 6] = clamp(t.radius / r0, 0.9, 1.25) * (0.92 + 0.2 * ih(t.id, 3, 77));
    e[o + 7] = (t.tone || 1) * (0.92 + 0.16 * ih(t.id, 4, 77));
  }
  F.d = e;
  F.n = k;
  const all = trees.concat(out).filter((t) => !t.skip && !t.scrub && t.height > 4 && SPECIES.includes(t.species)),
    c = new Float32Array(all.length * 5);
  all.forEach((t, i) => c.set([t.x, t.y, t.z, t.height, t.species === 'larch' ? 0 : 1], i * 5));
  W.cast = c;
  return true;
}

//
//
export function valleySolid(ctx, shots, px) {
  if (!shots?.length || ctx.quality === 'ref' || !((ctx.param?.('df_solid', 1) ?? 1) > 0)) return null;
  const eyes = [];
  for (const s of shots) {
    const n = s.keys.length,
      m = Math.min(n - 1, 8);
    for (let k = 0; k <= m; k++) {
      const c = camera(s.keys[Math.round((k / Math.max(1, m)) * (n - 1))]),
        hl = Math.hypot(c.f[0], c.f[2]) || 1;
      eyes.push({
        x: c.p[0],
        y: c.p[1],
        z: c.p[2],
        th: c.th,
        fx: c.f[0] / hl,
        fz: c.f[2] / hl,
        half: Math.atan(c.tw) + 0.2,
      });
    }
  }
  return (t) => {
    const lim = ((t.h0 || t.height) * 540) / (px * (0.9 + 0.2 * ((t.id * 0.37) % 1)));
    for (const e of eyes) {
      const dx = t.x - e.x,
        dz = t.z - e.z,
        d = Math.sqrt(dx * dx + dz * dz);
      if (d * e.th > lim) continue;
      if (d < 80) return false;
      if (Math.acos(clamp((dx * e.fx + dz * e.fz) / d, -1, 1)) < e.half + 10 / d) return false;
    }
    return true;
  };
}
