import { intake, arrange } from '../../../lighting/layout.js';
import { MW, MH } from '../../../lighting/meter.js';
export const SAVE_ENGINE = { on: true, contact: true };
import { GI_STRENGTH as GI_S } from '../out-a/strength.js';
const G = globalThis,
  cfg = () => G.__cfg || {};
const st = ((G.__giSave ||= {}).engine = { on: false, why: 'off', trace: 'full' });
const wanted = () =>
  !!(cfg().giSaveEngine ?? cfg().giSave ?? SAVE_ENGINE.on) && +(cfg().giStrength ?? GI_S) !== 0 && !G.__lightBake;
let on = false,
  env = null,
  SH = {};

export function leanEngine(ctx, C) {
  if (!wanted()) return (on = false);
  const shots = ctx?.film?.shots || [],
    recs = G.__outsideLook?.shots || {},
    H = G.__outsideShadow;
  const ok =
    !C?.keep &&
    C?.baked !== false &&
    !!H?.installed &&
    shots.length > 0 &&
    shots.every((s) => {
      const r = recs[s.id] || G.__outsideLook?.byShot?.[s.id],
        L = r?.S?.light;
      return (
        s.stageLight &&
        s.look?.exposure > 0 &&
        L &&
        L.rim !== false &&
        L.lean !== false &&
        !(L.debug > 0) &&
        r.leaveVisor &&
        !r.takeCarried &&
        r.S.shadow !== false
      );
    });
  st.on = ok;
  st.why = ok ? '' : 'a shot may show engine light';
  return (on = ok);
}
export const leanOn = () => on;
G.__giSaveOut = leanOn;
export const seenEnv = (e) => {
  if (on) env = e;
  return e;
};
const A = 'var E: vec3f; var open = 1.0;',
  B = '// leave from the geometric surface',
  C = 'let lift = max(fw * 1.5, ltF.k2.x);',
  D = 'textureStore(o2, gid.xy, vec4f(V, ltOctN(n)));';
const one = (s, a) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0 ? i : -1;
};
/*                                                                                                                   */
export function leanTrace(src) {
  const a = one(src, A),
    b = one(src, B),
    c = one(src, C),
    d = one(src, D);
  if (!(a > 0 && b > a && c > b && d > c)) return null;
  return (
    src.slice(0, a) +
    'let giSaveE = ltIndLook(ltEnvIrr(n) * ltU.g0.x * 0.6);\n  ' +
    src.slice(b, c) +
    'var V = vec3f(1);\n  textureStore(o0, gid.xy, vec4f(giSaveE, 0.0));\n  textureStore(o1, gid.xy, vec4f(giSaveE, min(d, 59000.0)));\n  ' +
    src.slice(d)
  );
}

export function emptyBake(desc) {
  if (!on || desc.keep || !desc.env?.sky || !desc.suns?.length) return null;
  let bytes = 16,
    m = [];
  desc.solids = desc.meshes = desc.merged = null;
  desc.ahead = async () => emptyLayout(desc, intake, arrange);
  watch();
  return {
    recording: false,
    used: true,
    geometry() {},
    inputs() {},
    seeSky() {},
    seen() {},
    async match(n) {
      bytes = n;
      SH = await import('../../look/shadow/settings.js');
      for (const [i, s] of desc.suns.entries())
        await env.fromSky(i, desc.env.sky, s.dir, s.envTint, desc.env.prepare?.(i));
      m = await Promise.all(desc.suns.map((_, i) => env.measure(i)));
      env = null;
      return true;
    },
    env: () => null,
    envM: () => m,
    cells: () => new Uint8Array(bytes),
    info: () => ({ rays: 0, stats: null }),
    async meter() {
      return new Float32Array(MW * MH * 2).fill(1);
    },
  };
}
/*                                                                                  */
export function emptyLayout(desc, intake, arrange) {
  const G = intake({}),
    d = { ...desc, probes: (desc.probes || []).map((p) => ({ ...p, n: 2 })) },
    r = arrange(G, d, 64);
  r.C = { ...r.C, nCells: 0, nSurf: 0, nEntries: 0, probes: r.C.probes.map((p) => ({ ...p, off: 0 })) };
  return { ...r, G };
}
/*                                                                                           */
let watching = false;
function watch() {
  const d = Object.getOwnPropertyDescriptor(G, '__lighting');
  if (watching || !d?.set) return;
  watching = true;
  Object.defineProperty(G, '__lighting', {
    configurable: true,
    get: d.get,
    set(v) {
      try {
        attach(v);
      } catch (e) {
        st.why = String(e?.message || e);
      }
      d.set(v);
    },
  });
}
function attach(L) {
  const core = L?.core;
  if (!core?.sources?.trace || !core.build) return;
  const lean = leanTrace(core.sources.trace);
  if (!lean) {
    st.why = 'unknown trace kernel';
    return;
  }
  core.sources.trace = lean;
  st.trace = 'slim';
  if (gate()) {
    const b0 = core.build;
    core.build = (code, e, like) => b0.call(core, leanBuild(code, e), e, like);
  }
}
const gate = () =>
  !!(cfg().giSaveContact ?? SAVE_ENGINE.contact) &&
  Object.values(G.__outsideLook?.shots || {}).some(
    (r) => r.S?.shadow !== false && !({ ...SH.SHADOW, ...(r.S?.shadow || {}) }.aoWide > 0),
  );
const BROAD = 'let K3 = ltSh.k3; if (K3.y <= 0.0) { return 1.0; }',
  CAV = 'var osCav = min(osNearV, osBroadV) *';
const BUSY = 'let osBusy = ltSh.k9.w < 0.5 || osBroadV < 0.995 || osBodyV < 0.97 || osMv;',
  GATE = 'fw * 8.0 < ltSh.k1.x * 3.0 && osBusy)';

const FREE = '(ltSh.k3.y <= 0.0 && ltSh.k15.x <= 0.0)';
/*                                                    */
export function leanBuild(code, e) {
  if (e === 'trace_')
    return st.gated
      ? code.replace(
          BROAD,
          `let K3 = vec4f(ltSh.k3.x, select(ltSh.k3.y, 1.0, ${FREE}), ltSh.k3.zw); if (K3.y <= 0.0) { return 1.0; }`,
        )
      : code;
  if (e === 'shade_' && st.gated === undefined && code.includes('fn osSun('))
    st.gated = [CAV, BUSY, GATE].every((k) => code.includes(k));
  if (e === 'shade_' && st.gated && code.includes(BUSY))
    return code
      .replace(CAV, `var osCav = min(osNearV, select(osBroadV, 1.0, ${FREE})) *`)
      .replace(BUSY, BUSY.replace('osBroadV < 0.995', `(osBroadV < 0.995 && !${FREE})`))
      .replace(GATE, GATE.replace('&& osBusy', '&& (osBusy || osBroadV < 0.995)'));
  return code;
}
