//
//

export const SOFT0 = 2.0,
  SOFT1 = 3.0; //

export const DOF_WGSL = /*wgsl*/ `
// dof = tu.pl[4] of the main view: view axis times the blur radius at infinity, and the focus distance.
// Returns the blur radius in 1080p pixels, positive behind the focus plane.
fn trBlurAt(p: vec3f, cam: vec3f, dof: vec4f) -> f32 {
  let k = length(dof.xyz);
  if (k <= 0.0) { return 0.0; }
  let z = max(dot(p - cam, dof.xyz) / k, 0.25);
  return clamp(k * (1.0 - dof.w / z), -16.0, 16.0);
}
fn trBlur(T: Tree, cam: vec4f, dof: vec4f) -> f32 { return trBlurAt(T.p.xyz + select(vec3f(0.0, T.info.x * 0.5, 0.0), vec3f(0.0), T.id.y == 5u), cam.xyz, dof); }
// 0..1: how far a tree may be coarsened for its blur.
fn trSoft(T: Tree, cam: vec4f, dof: vec4f) -> f32 { return smoothstep(${SOFT0.toFixed(1)}, ${SOFT1.toFixed(1)}, trBlur(T, cam, dof)); }
`;

export function blurAt(x, y, z, cam, d) {
  const k = Math.hypot(d[0], d[1], d[2]);
  if (!(k > 0)) return 0;
  const t = Math.max(((x - cam[0]) * d[0] + (y - cam[1]) * d[1] + (z - cam[2]) * d[2]) / k, 0.25);
  return Math.max(-16, Math.min(16, k * (1 - d[3] / t)));
}

export function lensBlur(ctx) {
  const eng = ctx.engine || {},
    q = ctx.query || eng.query,
    d = new Float32Array(4);
  const P = (k, v) => {
    const r = ctx.param ? +ctx.param(k, v) : v;
    return Number.isFinite(r) ? r : v;
  };
  const update = (fr) => {
    d.fill(0);
    const cam = fr.cam,
      L = fr.lens || cam;
    if (!cam || !cam.position || !cam.target || eng.mode === 1 || eng.baking || ctx.baking) return d;
    if ((q?.has?.('cmp') && q.get('cmp') !== '0') || !(P('lens', 1) > 0) || eng.skip?.has?.('lens')) return d;
    const free =
      L.override !== undefined
        ? !!L.override
        : cam.override || cam.shot === undefined || cam.shot === null || cam.shot < 0;
    if (free && !(P('lensFree', 0) > 0)) return d;
    const part = (eng.parts || []).find((p) => p.name === 'lens');
    if (!part || part.failed || !(part.lens || part.post) || typeof part.optics !== 'function') return d;
    const w = fr.outWidth || fr.width,
      h = fr.outHeight || fr.height;
    if (!(w >= 16 && h >= 16) || w > 8192 || h > 8192) return d;
    const a = cam.position,
      b = cam.target,
      fx = b[0] - a[0],
      fy = b[1] - a[1],
      fz = b[2] - a[2],
      fl = Math.hypot(fx, fy, fz);
    if (!(fl > 1e-6)) return d;
    const fovY = Math.min(150, Math.max(1, fr.lens?.fovY || cam.fovY || 40));
    const focus = P('lensFocus', 0) || L.focusDistance || cam.focusDistance || fl;
    const o = part.optics(fovY, focus, Math.max(0.7, P('lensF', 0) || L.aperture || 8), 1080);
    const k = o.k * Math.min(16, Math.max(0, P('lensDOF', 1)));
    if (!(k > 0) || !(((k * h) / 1080) * Math.max(1, o.S / 0.4 - 1) > 0.4)) return d;
    d[0] = (fx / fl) * k;
    d[1] = (fy / fl) * k;
    d[2] = (fz / fl) * k;
    d[3] = o.S;
    return d;
  };
  const peek = (fr) => {
    const keep = d.slice(),
      r = update(fr).slice();
    d.set(keep);
    return r;
  };
  return { d, update, peek, k: () => Math.hypot(d[0], d[1], d[2]) };
}
