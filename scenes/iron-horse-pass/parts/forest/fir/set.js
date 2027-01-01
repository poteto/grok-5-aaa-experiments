export const SET = { px: 110, larch: 1, conifer: 1, move: { larch: 600, conifer: 600 } };
const LIVE = new Set(['larch', 'fir', 'spruce', 'pine']);
function hash1(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}
const G = (ctx, k, d) => +(ctx.param?.(k, d) ?? d);
export const speciesOf = (t) => (t.species === 'larch' ? 'larch' : 'conifer');
export const speciesOn = (ctx, k) => G(ctx, 'fc', 1) > 0 && G(ctx, 'fc_' + k, SET[k]) > 0 && ctx.quality !== 'ref';
export function earlyViews(m) {
  const out = [],
    cam = m && (m.filmCamera || m.shotCamera);
  if (typeof cam !== 'function') return out;
  for (const S of m.FILM_SHOTS || m.SHOTS || []) {
    if (!(S.t1 > S.t0) || S.t0 >= 16) continue;
    for (let k = 0; k < 5; k++)
      try {
        const c = cam(S.t0 + 0.03 + ((S.t1 - S.t0 - 0.06) * k) / 4);
        if (!c?.position || !c.target) continue;
        const p = Array.from(c.position),
          q = Array.from(c.target);
        let f = q.map((v, j) => v - p[j]);
        const l = Math.hypot(...f) || 1;
        f = f.map((v) => v / l);
        const rl = Math.hypot(f[0], f[2]) || 1,
          r = [-f[2] / rl, 0, f[0] / rl],
          u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        const th = Math.tan(((c.fovY || S.fov || 40) * Math.PI) / 360);
        out.push({ p, f, r, u, th, ps: 486 / th });
      } catch {}
  }
  return out;
}
export function pxIn(c, t) {
  const H = t.height,
    dx = t.x - c.p[0],
    dy = t.y + H / 2 - c.p[1],
    dz = t.z - c.p[2],
    d = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
  if (d < 1) return 0;
  const m = H / 2 + 0.05 * d;
  if (
    Math.abs(dx * c.r[0] + dz * c.r[2]) > (d * c.th * 16) / 9 + m ||
    Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > d * c.th + m
  )
    return 0;
  return (H * c.ps) / Math.sqrt(dx * dx + dy * dy + dz * dz);
}
export function closeSet(ctx, shots) {
  const on = { larch: speciesOn(ctx, 'larch'), conifer: speciesOn(ctx, 'conifer') };
  const lim = G(ctx, 'fcpx', SET.px),
    V = earlyViews(shots);
  return (t) => {
    if (!(t.height > 0) || !LIVE.has(t.species) || !on[speciesOf(t)]) return false;
    if (
      t.scrub ||
      t.specimen === 'B1' ||
      t.specimen === 'S1' ||
      t.form === 'charred' ||
      t.form === 'snag' ||
      t.form === 'dead'
    )
      return false;
    if (t.hero || t.framing || t.sheds || (t.seat && !t.dress)) return true;
    if (t.dress || !(lim > 0)) return false;
    const th = lim * (0.85 + 0.3 * hash1((t.id | 0) + 77));
    for (const c of V) {
      const dx = t.x - c.p[0],
        dz = t.z - c.p[2],
        far = (t.height * c.ps) / th;
      if (dx * dx + dz * dz <= far * far && pxIn(c, t) > th) return true;
    }
    return false;
  };
}
