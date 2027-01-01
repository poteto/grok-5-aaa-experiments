import * as HOOK from '../hook.js';
export const SAVE_ENGINE = { on: true };
import { GI_STRENGTH as GI_S } from '../in-a/strength.js';
const G = globalThis,
  st = ((G.__giSave ||= {}).engine = { on: false, why: 'off' });
export function leanEngine(ctx) {
  const c = G.__cfg || {};
  if (!(c.giSaveEngine ?? c.giSave ?? SAVE_ENGINE.on) || +(c.giStrength ?? GI_S) === 0 || c.giBake) return false;
  if (!(HOOK.GI_NO_ENGINE_CACHE && HOOK.GI_NO_ENGINE_BVH)) {
    st.why = 'GI reads engine light';
    return false;
  }
  const shots = ctx?.film?.shots || [];
  if (!shots.every((s) => s.look?.exposure > 0)) {
    st.why = 'exposure comes from the meter';
    return false;
  }
  st.on = true;
  st.why = '';
  return true;
}
const A = 'var E: vec3f; var open = 1.0;',
  D = 'textureStore(o2, gid.xy, vec4f(V, ltOctN(n)));';
/*                                                                            */
export function leanTrace(src) {
  const a = src.indexOf(A),
    d = src.indexOf(D);
  if (!(a > 0 && d > a)) return null;
  return (
    src.slice(0, a) +
    'let giSaveE = ltIndLook(ltEnvIrr(n) * ltU.g0.x * 0.6); let V = vec3f(1);\n  textureStore(o0, gid.xy, vec4f(giSaveE, 0.0));\n  textureStore(o1, gid.xy, vec4f(giSaveE, min(d, 59000.0)));\n  ' +
    src.slice(d)
  );
}
/*                                 */
export function emptyLayout(desc, intake, arrange) {
  const G0 = intake({}),
    r = arrange(G0, { ...desc, probes: (desc.probes || []).map((p) => ({ ...p, n: 2 })) }, 64);
  r.C = { ...r.C, kept: true, nCells: 0, nSurf: 0, nEntries: 0, probes: r.C.probes.map((p) => ({ ...p, off: 0 })) };
  return { ...r, G: G0 };
}
/*                                                                                                                     */
export function emptyBake(desc, MW, MH, real) {
  let bytes = 16,
    m = null;
  const nop = () => {};
  return {
    recording: false,
    get used() {
      return true;
    },
    geometry: (g, d) => real?.geometry(g, d),
    inputs: (p) => real?.inputs(p),
    seeSky: (d, e) => real?.seeSky(d, e),
    seen: (l) => real?.seen(l),
    async match(n, stride) {
      bytes = n;
      const hit = !!real && (await real.match(n, stride).catch(() => false));
      st.env = hit ? 'stored' : 'live';
      return true;
    },
    async fill(env) {
      if (st.env === 'stored') return;
      env.restore = nop;
      for (const [i, s] of desc.suns.entries())
        await env.fromSky(i, desc.env.sky, s.dir, s.envTint, desc.env.prepare?.(i), s.shot);
      m = await Promise.all(desc.suns.map((_, i) => env.measure(i)));
      if (real?.recording)
        await real
          .record({
            env,
            envM: m,
            suns: desc.suns.map(() => ({ cells: null })),
            info: { rays: 0, stats: null },
            readback: async () => new ArrayBuffer(bytes),
          })
          .catch(nop);
    },
    env: () => (m ? null : real.env()),
    envM: () => m || real.envM(),
    cells: () => new Uint8Array(bytes),
    info: () => ({ rays: 0, stats: null }),
    async meter() {
      return new Float32Array(MW * MH * 2).fill(1);
    },
  };
}
