import { Mesh } from './gen/kit.js';
import { SHAFTS, SUN_DIR } from './layout.js';
import { SHAPES, makeGust } from './anim/air.js';
import { buildHabitat, addButterflies } from './anim/fly.js';
import { planFlights } from './anim/flight.js';
import { makeButterflies } from './anim/rig.js';
import { BREATH_ON } from './draft/config.js';

const f = (v) => (+v).toFixed(4);

const G = SHAPES.map((sh) => makeGust({ origin: [0, 0, 0], dir: [1, 0, 0], start: 0, ...sh }));
const carried = (
  k,
) => `if (F.ext[${24 + 3 * k}].w > 0.0) { let A = F.ext[${24 + 3 * k}]; let B = F.ext[${25 + 3 * k}]; let C = F.ext[${26 + 3 * k}];
  let h = wReach(p, A.xyz, B.xyz, C); let q = select(vec3f(${[G[0].a, G[0].b, G[0].nrm].map(f)}), vec3f(${[G[1].a, G[1].b, G[1].nrm].map(f)}), C.z > 2.0);
  let x = max(A.w + (t - F.camPos.w) - h.w * B.w, 0.0); o += vec4f(h.xyz * (q.z * ((1.0 - exp(-q.x * x)) / q.x - (1.0 - exp(-q.y * x)) / q.y)), select(1.0 - F.ext[31][${k}], 0.0, length(h.xyz) * x < 0.3)); }`;
const MOTE_V =
  (BREATH_ON
    ? 'fn airDrift(p: vec3f, t: f32) -> vec4f { return vec4f(draftDrift(p, t).xyz * animAir.dF.y, 0.0); }'
    : `fn airDrift(p: vec3f, t: f32) -> vec4f { var o = vec4f(0.0); ${carried(0)} ${carried(1)} return o; }`) +
  /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let s = v.extra.x * 40.0; let t = vTime; let h = v.col.xyz;
  let life = fract(t / 10.0 + v.extra.x * 7.0); let age = life * 10.0;
  let now = airDrift(h, t); let dr = now.xyz - airDrift(h, t - age).xyz;
  var c = h + vec3f(sin(t * 0.5 + s) * 0.12, sin(t * 0.37 + s * 1.7) * 0.08 - age * 0.012, cos(t * 0.43 + s * 2.3) * 0.12);
  c += dr * (0.25 + 0.25 * v.extra.y);
  let toC = F.camPos.xyz - c; let d = length(toC); let f = toC / d;
  let r = normalize(cross(f, vec3f(0.0, 1.0, 0.0))); let u = cross(r, f);
  let sz = max(0.0012, d * F.viewport.w / F.proj[1][1] * 1.3) * saturate(1.0 - now.w * 2.0) * smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.85, 1.0, life));
  return c + (r * v.uv.x + u * v.uv.y) * sz;
}`;
const MOTE = /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  let d = length(F.camPos.xyz - si.wp);
  let a = saturate(1.0 - dot(si.uv, si.uv)) * smoothstep(2.5, 5.0, d);
  let sh = ssvQuick(si.wp);
  let tw = 0.5 + 0.5 * sin(si.time * (1.0 + si.extra.y * 3.0) + si.extra.x * 50.0);
  let fwd = 0.3 + 3.0 * pow(saturate(dot(-si.v, F.sunDir.xyz)), 5.0);
  return vec4f(F.sunColor.rgb * sh * a * fwd * tw * 0.05, 0.0);
}`;

export function addLife(engine, opts = {}) {
  if (engine.anim) return null;
  const rng = engine.rng('life');
  const m = new Mesh(),
    beams = SHAFTS.flatMap((s) => Array(Math.round((s.beam ?? 1) * (s.r > 1 ? 8 : 4))).fill(s)),
    lit = beams.length ? beams : SHAFTS;
  for (let i = 0; i < 900; i++) {
    const S = lit[i % lit.length];
    let p;
    if (i % 3) {
      const d = rng.range(0.3, 6);
      p = S.at.map((v, k) => v + SUN_DIR[k] * d + rng.gauss() * 0.6);
    } else p = [rng.range(-3, 4), rng.range(0.3, 3.5), rng.range(-7, 6)];
    m.col = p;
    m.ex = [rng(), rng(), 0, 0];
    const b = m.n;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      m.v(p[0], p[1], p[2], 0, 1, 0, x, y);
    m.quad(b, b + 1, b + 2, b + 3);
  }
  const loose = {
    noCull: true,
    dynamic: true,
    noGI: true,
    castShadow: false,
    bounds: { center: [0, 3, 0], radius: 40 },
  };
  engine.addObject({
    ...loose,
    name: 'motes',
    geometry: m.build(),
    layer: 'particle',
    sortKey: 6,
    material: { kind: 'custom', name: 'mote', wgsl: MOTE, vertexWgsl: MOTE_V },
  });
  engine.anim = {};
  const t0 = performance.now(),
    H = buildHabitat(engine, opts.grid),
    habMs = performance.now() - t0;
  const B = addButterflies(engine, H, planFlights, makeButterflies, opts.grid ? {} : opts);
  engine.anim = { ...B, habitat: H, habMs };
  return B;
}
