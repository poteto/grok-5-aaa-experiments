import hookIn from './stwet_in.js';
import { makeGrid, GRID_WGSL } from './stwet_grid.js';
import { bakeForm } from './stwet_form.js';

const f = (x) => (+x).toFixed(3);
const HOOK = typeof hookIn === 'string' ? { wgsl: hookIn, keepDefault: 0 } : hookIn || {};
const HOOK_OK = /fn\s+stWetIn\s*\(/.test(HOOK.wgsl || '');
const HOOK_WGSL = HOOK_OK ? HOOK.wgsl : (HOOK.wgsl || '') + '\nfn stWetIn(P: vec3f) -> f32 { return 0.0; }\n';
const HOOK_KEEP = Math.min(1, Math.max(0, +(HOOK.keepDefault ?? (HOOK_OK ? 0 : 1))));

const CARRY = [
  { at: [-24, -10], t: 8, to: [34, -50], w: 24, top: 26, k: 1 },
  { at: [-20, -18], t: 14.5, to: [55, -8], w: 30, top: 26, k: 1, lead: 0.6, gain: 1.25 },
  { at: [-28, 40], t: 2, to: [6, 2], w: 24, top: 14, k: 1, gain: 1.2 },
];

export default {
  name: 'stwet',
  knobs: {
    stWet: 1,
    stWetBase: 1,
    stWetDrive: 1,
    stWetStrike: 1,
    stWetGloss: 1,
    stWetDark: 1,
    stWetLift: 0.5,
    stWetRich: 1,
    stWetDbg: 0,
  },
  build(env) {
    const mods = env.prev?.mods || [];
    const L = mods.find((b) => b.mod.name === 'stlight') || {};
    const loop = env.WORLD?.loop || 24,
      looping = env.WORLD?.looping ?? true;
    const api = makeGrid(env.ctx, loop, looping);
    env.services.crownWet = api;
    globalThis.crownWet = api;
    const E = env.ctx.engine;
    const inner = E.renderShadows;
    E.renderShadows = function (enc, fr) {
      api.sync(fr, enc);
      return inner.call(this, enc, fr);
    };
    const wind = env.WORLD?.wind?.dir || [0.94, 0.34],
      wl = Math.hypot(wind[0], wind[1]) || 1;
    const wd = [wind[0] / wl, wind[1] / wl];
    const imp = (env.services?.impacts || env.WORLD?.impacts || [])
      .filter((e) => Number.isFinite(e.t))
      .slice(0, 6)
      .map((e) => {
        const x = e.pos ? e.pos[0] : e.x || 0,
          z = e.pos ? e.pos[2] : e.z || 0,
          r = Math.max(e.radius || 24, 12);
        const over = e.overtop ?? (e.kind === 'overtop' ? 0.6 : 0.5),
          reach = r * (0.5 + 1.3 * over);
        const s = {
          x,
          z,
          t: e.t,
          bx: x + wd[0] * reach,
          bz: z + wd[1] * reach,
          w: r * 1.1,
          top: 10 + 20 * over,
          k: Math.min(1, e.strength ?? 1),
        };
        const c = CARRY.find((c) => Math.hypot(c.at[0] - x, c.at[1] - z) < 8 && Math.abs(c.t - e.t) < 1.5);
        return c
          ? { ...s, bx: c.to[0], bz: c.to[1], w: c.w, top: c.top, k: c.k * (c.gain || 1), t: e.t - (c.lead || 0) }
          : s;
      });
    let form = null;
    try {
      form = bakeForm(env.device, env.world?.info?.stoneRock);
    } catch (e) {
      console.warn('crownWet: no smoothed form', e);
    }
    return {
      res: [
        { name: 'stWetBuf', type: 's', wgsl: 'array<f32>', value: api.buffer },
        ...(form ? [{ name: 'stWetFormT', type: '3', wgsl: 'texture_3d<f32>', value: form.tex }] : []),
      ],
      form,
      api,
      imp,
      loop,
      wind: [wind[0] / wl, wind[1] / wl],
      st: L.st || { flow: [0.3, 0.7], sky: [0.25, 0.7], skyW: 1, top: 24, c: [16, -24], key: 0 },
      hist: mods.some((b) => b.mod.name === 'history'),
      surf: !!L.surf,
      turf: !!L.turf,
    };
  },
  code: (B) => {
    const S = B.st || { flow: [0.3, 0.7], sky: [0.25, 0.7], skyW: 1, top: 24, c: [16, -24], key: 0 };
    const W = B.wind || [0.94, 0.34];
    return /* wgsl */ `
${GRID_WGSL}
${HOOK_WGSL}
//
var<private> gWet: vec4f;
var<private> stWetS: vec4f;   //


//
//
fn stWetPath(P: vec3f, t: f32, hold: f32, A: vec2f, B: vec2f, t0: f32, r: f32, top: f32, k: f32) -> f32 {
  let ab = B - A; let len = max(length(ab), 1.0);
  let u = clamp(dot(P.xz - A, ab) / (len * len), 0.0, 1.0);
  let d = distance(P.xz, A + ab * u);
  let cover = 1.0 - smoothstep(r * 0.45, r * 1.25, d);
  if (cover <= 0.0) { return 0.0; }
  let a0 = t - t0 - u * len / 25.0 - d / 30.0 - max(16.0 - P.y, 0.0) / 16.0;
  let a = a0 - ${f(B.loop || 24)} * floor(a0 / ${f(B.loop || 24)});
  let env = smoothstep(0.0, 0.7, a) * exp(-max(a - 2.0, 0.0) / mix(2.5, 5.0, hold)) * (1.0 - smoothstep(4.5, 7.5, a));
  return env * cover * (1.0 - smoothstep(top * 0.8, top * 1.2, P.y)) * k;
}
fn stWetStrike(P: vec3f, t: f32, hold: f32) -> f32 {
  var e = 0.0;
  ${(B.imp || []).map((s) => `e = max(e, stWetPath(P, t, hold, vec2f(${f(s.x)}, ${f(s.z)}), vec2f(${f(s.bx)}, ${f(s.bz)}), ${f(s.t - 1.0)}, ${f(s.w)}, ${f(s.top)}, ${f(s.k)}));`).join('\n  ')}
  return e;
}

fn stWetState(P: vec3f, N: vec3f) -> vec4f {
  let turf = saturate(${B.surf ? 'gRock.cover' : B.turf ? 'gRock.turf' : '0.0'});
  let rock = 1.0 - turf;
  let flowN = smoothstep(${f(S.flow[0])}, ${f(S.flow[1])}, gRock.flow);
  let pool = ${B.hist ? 'saturate(gH.pool * 1.5 + max(-gH.bend, 0.0) * 0.8) * gH.valid' : '0.0'};
  let hollow = saturate(max(flowN, max(pool * smoothstep(0.4, 0.8, N.y), smoothstep(0.35, 0.9, gRock.cav) * 0.5)));
  //
  let reachY = 14.0 + 18.0 * gRock.expo;
  let sea = 1.0 - smoothstep(reachY * 0.25, reachY * 1.3, P.y);
  let shelter = smoothstep(-0.6, 0.0, N.y) * mix(0.6, 1.0, smoothstep(${f(S.sky[0] * 0.6)}, ${f(S.sky[1])}, gRock.sky));
  let base = saturate((0.45 + 0.3 * sea + 0.15 * hollow) * mix(0.45, 1.0, shelter) * su.stWetBase);
  let g = stWetGrid(P);
  var ex = max(g.x, saturate(stWetIn(P)));
  let keep = g.y * ${f(HOOK_KEEP)} * su.stWetStrike;
  if (keep > 0.0) { ex = max(ex, stWetStrike(P, frame.camPos.w, hollow) * keep * mix(0.8, 1.15, hollow) * mix(0.6, 1.0, shelter)); }
  ex = saturate(ex * su.stWetDrive);
  let tot = base + (1.0 - base) * ex;
  let linger = saturate(hollow * (0.25 * base + 0.9 * ex));
  return vec4f(tot * rock, ex * rock, linger * rock, rock);
}

//
fn stwet_mat(M0: Mat, I: MatIn) -> Mat {
  stWetS = vec4f(0.0);
  if (gRock.on < 0.5 || !stWetOn()) { return M0; }
  stWetS = stWetState(I.P, gN);
  var M = M0;
  let k = stWetS.x * saturate(su.stWet) * su.stWetRich;
  let l = max(luminance(M.alb), 1e-4);
  let c = max(mix(vec3f(l), M.alb, 1.0 + 0.25 * k), vec3f(0.0));
  M.alb = c * (l / max(luminance(c), 1e-4));
  return M;
}

fn stWetForm(P: vec3f) -> vec4f {
${
  B.form
    ? `  let u = (P - vec3f(${B.form.lo.map(f).join(', ')})) / vec3f(${B.form.size.map(f).join(', ')});
  let t = textureSampleLevel(stWetFormT, sampClamp, u, 0.0); return vec4f(t.xyz * 2.0 - 1.0, t.w);`
    : '  return vec4f(0.0);'
}
}

`;
  },
};
