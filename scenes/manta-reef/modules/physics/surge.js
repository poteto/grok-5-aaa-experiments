import { waveNumber, Flow } from './core/flow.js';
import { DURATION } from '../../scene/layout.js';
import { SURGE_CONFIG } from './surge-config.js';
const CFG = SURGE_CONFIG.swell;
export const SURGE_HEADING = CFG.heading;
export const SURGE_PERIOD = DURATION / Math.max(1, Math.round(DURATION / CFG.period));
export const SURGE_SPEED = CFG.speed;
export const AXIS = [Math.cos(SURGE_HEADING), Math.sin(SURGE_HEADING)];
export const BED_Y = CFG.bedY,
  DEPTH = CFG.depth;
const CH = CFG.heading + CFG.currentTurn;
export const CURRENT = [CFG.current * Math.cos(CH), 0, CFG.current * Math.sin(CH)];

const LIFT = CFG.lift;
const om = (2 * Math.PI) / SURGE_PERIOD,
  k = waveNumber(SURGE_PERIOD, DEPTH);

export const WATER = {
  bedY: BED_Y,
  depth: DEPTH,
  current: CURRENT,
  obstruct: false,
  turbulence: 0.05,
  waves: [
    { period: SURGE_PERIOD, amplitude: (SURGE_SPEED * Math.sinh(k * DEPTH)) / om, heading: SURGE_HEADING, phase: 1.0 },
  ],
};

export function makeSurge(F) {
  const W = F.waves.map((w) => ({ ...w }));
  const evalAt = (x, y, z, t, out, disp) => {
    let a = 0,
      b = 0,
      c = 0;
    const zz = LIFT * Math.min(Math.max(y - BED_Y, 0), DEPTH);
    for (const w of W) {
      const ps = w.om * t + w.ph - w.k * (x * w.cx + z * w.cz),
        e = Math.exp(w.k * zz);
      const ch = w.amp * 0.5 * (e + 1 / e),
        sh = w.amp * 0.5 * (e - 1 / e);
      if (disp) {
        const h = (ch * Math.sin(ps)) / w.om;
        a += h * w.cx;
        c += h * w.cz;
        b += (sh * Math.cos(ps)) / w.om;
      } else {
        const h = ch * Math.cos(ps);
        a += h * w.cx;
        c += h * w.cz;
        b -= sh * Math.sin(ps);
      }
    }
    out[0] = a;
    out[1] = b;
    out[2] = c;
    return out;
  };
  const f = (v) => v.toFixed(6);
  const wgsl = `fn surgeMean(p: vec3f) -> vec3f { return P.grid1.xyz; }
fn surgeAt(p: vec3f) -> SurgeS {
  var s: SurgeS; s.d = vec3f(0.0); s.v = vec3f(0.0); s.mean = P.grid1.xyz;
  let zz = ${f(LIFT)} * clamp(p.y - (${f(BED_Y)}), 0.0, ${f(DEPTH)});
  let t = frameTime();
${W.map(
  (w) => `  { let dir = vec2f(${f(w.cx)}, ${f(w.cz)}); let k = ${f(w.k)}; let om = ${f(w.om)};
    let ps = om * t + ${f(w.ph)} - k * dot(p.xz, dir); let e = exp(k * zz);
    let ch = ${f(w.amp)} * 0.5 * (e + 1.0 / e); let sh = ${f(w.amp)} * 0.5 * (e - 1.0 / e);
    let cs = cos(ps); let sn = sin(ps);
    s.v += vec3f(dir.x * ch * cs, -sh * sn, dir.y * ch * cs);
    s.d += vec3f(dir.x * ch * sn, sh * cs, dir.y * ch * sn) / om; }`,
).join('\n')}
  let near = mix(0.7, 1.0, smoothstep(0.0, 1.2, p.y - bedInfo(p.x, p.z).x));
  s.d *= near; s.v *= near;
  return s;
}`;
  const pub = `//
fn physicsSurgeEval(p: vec3f, t: f32, d: f32) -> vec3f {
  var s = vec3f(0.0); let zz = ${f(LIFT)} * clamp(p.y - (${f(BED_Y)}), 0.0, ${f(DEPTH)});
${W.map(
  (w) => `  { let dir = vec2f(${f(w.cx)}, ${f(w.cz)}); let k = ${f(w.k)}; let om = ${f(w.om)};
    let ps = om * t + ${f(w.ph)} - k * dot(p.xz, dir); let e = exp(k * zz);
    let ch = ${f(w.amp)} * 0.5 * (e + 1.0 / e); let sh = ${f(w.amp)} * 0.5 * (e - 1.0 / e);
    let cs = cos(ps); let sn = sin(ps);
    s += mix(vec3f(dir.x * ch * cs, -sh * sn, dir.y * ch * cs), vec3f(dir.x * ch * sn, sh * cs, dir.y * ch * sn) / om, d); }`,
).join('\n')}
  return s;
}
fn physicsSurge(p: vec3f, t: f32) -> vec3f { return physicsSurgeEval(p, t, 1.0); }
fn physicsSurgeVel(p: vec3f, t: f32) -> vec3f { return physicsSurgeEval(p, t, 0.0); }
`;
  return {
    k: W[0].k,
    om: W[0].om,
    period: SURGE_PERIOD,
    speed: SURGE_SPEED,
    dir: [AXIS[0], 0, AXIS[1]],
    current: CURRENT,
    water: WATER,
    velAt: (x, y, z, t, o) => evalAt(x, y, z, t, o, false),
    dispAt: (x, y, z, t, o) => evalAt(x, y, z, t, o, true),
    travel: (x, z) => ((x * AXIS[0] + z * AXIS[1]) * W[0].k) / W[0].om,
    wgsl: pub,
    particlesWGSL: wgsl,
    waves: W,
  };
}

export const SURGE = (() => {
  const F = new Flow(
    { bounds: { min: [-1, -16, -1], max: [1, -8, 1] }, duration: DURATION, loop: true, surfaceY: 0 },
    { hf: null, shapes: [], fields: [] },
    { ...WATER },
  );
  F.emitters = [];
  F.build([], 0, 1);
  return makeSurge(F);
})();
