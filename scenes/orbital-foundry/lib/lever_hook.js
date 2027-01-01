const G = globalThis;
export const HK = (G[Symbol.for('of.lever.hook')] ||= { ok: new WeakSet(), n: 0, bad: 0, why: '' });
const off = () => G.__cfg?.lever === false;
const AT = /fpx_body\(\s*vec3u\(\s*vec2u\(\s*p\.xy\s*\)\s*,\s*0u\s*\)\s*\)\s*;/;
export const LV_MAP = `
fn lv_map(g: vec2u) -> vec2u {
  if (OF.dbg.x < 0.5) { return g; }
  let m = vec2u(OF.res.xy) - 1u;
  if (OF.dbg.x < 1.5) { return min(vec2u(g.x * 2u + (g.y & 1u), g.y), m); }
  return min(g * 2u, m);
}
`;
export function lvSource(c) {
  if (
    typeof c !== 'string' ||
    !AT.test(c) ||
    c.includes('lv_map') ||
    (c.match(/textureLoad\(\s*mr_vis/g) || []).length !== 1
  )
    return null;
  return c.replace(AT, 'fpx_body(vec3u(lv_map(vec2u(p.xy)), 0u));') + LV_MAP;
}
/*                                                                                      */
export function lvBuild(make, orig = make) {
  if (off()) return orig;
  return async (c) => {
    const s = lvSource(c);
    if (s) {
      let r = null;
      try {
        r = await make(s);
      } catch {}
      if (r) {
        HK.ok.add(r.pipe || r);
        HK.n++;
        return r;
      }
      HK.why = 'compile';
    } else HK.why = 'shape';
    HK.bad++;
    return orig(c);
  };
}
export const lvRun = (dev, desc, c, f) => (off() ? f() : lvBuild((x) => dev.createRenderPipelineAsync(desc(x)), f)(c));
export const lvReady = () => HK.ready;
