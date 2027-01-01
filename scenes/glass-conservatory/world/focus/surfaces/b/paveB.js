import { wrapB, f4 } from '../bkit.js';
import { MAP } from './paveB-map.js';
import { CORRIDOR, SHOWN } from '../../../layout.js';
import { Mesh, makeRng } from '../../../gen/kit.js';
import { prep } from '../../../gen/ground-util.js';
import { cushion } from '../../../gen/ground-dress.js';

const CLAY = (CORRIDOR?.shopZ ?? -1e3) - 0.17;

const help = (L) => /* wgsl */ `
fn srfPaveBMap(p: vec2f, fe: f32) -> vec3f {
  var q = p - vec2f(${f4(MAP.x0)}, ${f4(MAP.z0)}); let s = step(${f4(MAP.half)}, q.y);
  q = vec2f(clamp(q.x, 0.0, ${f4(MAP.w)}), clamp(q.y - s * ${f4(MAP.half)}, 0.0, ${f4(MAP.half)}));
  return srfLod((q * ${f4(MAP.ppm)} + vec2f(${f4(MAP.pad)} + s * 512.0, ${f4(MAP.pad)})) / 1024.0, ${L + 1}, clamp(log2(max(fe * ${f4(MAP.ppm)}, 1.0)), 0.0, 2.0)).rgb;
}
`;

const body = (L) => /* wgsl */ `
let pbFp = length(fwidth(si.wp.xz));
let pbRaw = vec4f(si.uv, gVary.yw); let pbCut = step(vec4f(6.0), pbRaw); let pbD = pbRaw - pbCut * 8.0;
let pbFw = clamp(fwidth(pbD.xz), vec2f(0.001), vec2f(pbFp + 0.001));
let pbK = clamp(srfPaveBK(), 0.0, 1.5);
if (pbK > 0.0 && pbFp > 0.0 && si.wp.z > ${f4(CLAY)} && si.wp.y < 0.2 && si.n.y > 0.3) {
  let p = si.wp.xz; let fe = max(pbFp * 0.5, 0.001);
  var e2 = vec2f(1.0); var fw = fe; var age = 0.5; var own = 0.5; var open = 1.0; var lim = 0.12; var wing = 0.0;
  if (gVary.x < -3.5) {
    let cut4 = pbCut; let d = pbD;
    let id = floor(-gVary.x - 4.0); age = saturate((-gVary.x - 4.1 - id) / 0.8); wing = step(999.5, id);
    own = hash11(id * 0.731 + 3.0);
    e2 = max(min(d.xz, d.yw), vec2f(0.0)); lim = 0.4 * min(d.x + d.y, d.z + d.w);
    let cut2 = select(cut4.xz, cut4.yw, d.yw < d.xz); open = 1.0 - 0.8 * select(cut2.x, cut2.y, e2.y < e2.x);
    fw = select(pbFw.x, pbFw.y, e2.y < e2.x);
  } else { let F4 = srfFloor(p); e2 = vec2f(F4.g * 0.25, 1.0); own = F4.a; }
  let edge = min(e2.x, e2.y);
  var c = s.albedo; var moss = 0.0; var ind = 0.0;
  if (edge < 0.3) {
    let H = srfPaveBMap(p, fe); let brk = (H.b - 0.5) * 2.0;
    let corner = exp(-max(e2.x, e2.y) / 0.1);
    let pool = s.model.y;
    let kM = max(1.0 + srfPaveBD(0), 0.0); let kR = max(1.0 + srfPaveBD(1), 0.0);
    let run = smoothstep(0.36, 0.52, H.r - 0.05 * wing + (kM - 1.0) * 0.25 + corner * 0.12 + (own - 0.5) * 0.1) * open * step(0.01, kM);
    if (run > 0.01) {
      let cl = (srfLod(p / 0.8 + 0.4, ${L}, log2(max(fe / 0.8 * 1024.0, 1.0))).z - 0.5) * 4.0;
      let reach = max(min((0.016 + 0.05 * run) * (1.0 + brk * 0.7) * (1.0 - 0.3 * wing) * kR, lim), 0.004);
      let m0 = 1.0 - (edge - 0.04 * corner) / reach;
      let mv = m0 + cl * 0.3 * smoothstep(-0.4, 0.3, 1.0 - edge / reach);
      let mw = 0.1 + min(fw / reach * 0.4, 0.5);
      let t0 = min(saturate(smoothstep(0.2 - mw, 0.2 + mw, mv) * run * (1.0 - 0.5 * pool)) * 0.9, 0.98);
      let cv = clamp(si.v.y, 0.15, 1.0); let gm = sqrt(cv * cv + 0.09 * (1.0 - cv * cv)) / cv;
      moss = 1.0 - pow(1.0 - t0, 0.5 * (gm + 1.0));
      let mc = mix(vec3f(0.024, 0.032, 0.012), vec3f(0.062, 0.076, 0.028), saturate(0.45 + cl * 0.35 + brk * 0.3 - mv * 0.2));
      c = mix(c, mix(mc, c * vec3f(0.55, 0.66, 0.4), 0.25), moss * 0.92);
      ind += (0.25 + cl * 0.15) * moss;
    }
    let kW = max(1.0 + srfPaveBD(2), 0.0) * open * (1.0 - moss) * (1.0 - 0.3 * pool);
    let rub = smoothstep(0.55, 0.85, H.g * 0.7 + age * 0.35 + brk * 0.5);
    let lost = 0.0004 + 0.004 * H.g * (0.5 + age);
    let arris = (1.0 - smoothstep(0.0, 3.0 * sqrt(0.048 * lost) * (1.0 + brk * 0.8) + fe, edge)) * rub;
    let chipv = brk * 1.6 + (tnoise(p * 2.3) - 0.5) * 5.0 + (age - 0.5) * 0.6;
    let chip = (1.0 - smoothstep(0.0, 0.006 + fe, edge - (chipv - 0.9) * 0.035)) * smoothstep(0.9, 1.1, chipv);
    c *= 1.0 + (0.16 * arris + 0.2 * chip) * kW;
    ind += 0.1 * arris * kW;
  }
  s.albedo = mix(s.albedo, c * (mix(vec3f(1.06, 1.045, 1.075), vec3f(1.04, 1.03, 1.05), wing) + srfPaveBD(3)), min(pbK, 1.0));
  s.roughness = mix(s.roughness, 0.9, moss * 0.7 * min(pbK, 1.0));
  s.model.x *= 1.0 - 0.7 * moss * min(pbK, 1.0);
  srfAdd(&s, 0.0, clamp(ind, -0.4, 0.4) * min(pbK, 1.0), -0.5 * moss * min(pbK, 1.0));
}
`;

const mossAt = (x, z) => {
  const i = Math.floor((x - MAP.x0) / MAP.q),
    j = Math.floor((z - MAP.z0) / MAP.q);
  return i < 0 || j < 0 || i >= MAP.gw || j >= MAP.gh ? 0 : parseInt(MAP.d[j * MAP.gw + i], 16) / 15;
};

function cushions(parts) {
  const rng = makeRng(3181),
    m = prep(new Mesh(8192)),
    taken = new Set();
  for (const p of parts) {
    const g = p.geometry;
    if (p.mat !== 'pave' || p.instances || !g?.wind || !g.uv || !g.normal) continue;
    const { position: P, normal: N, uv: U, wind: W } = g;
    for (let i = 0; i < P.length / 3; i++) {
      if (W[4 * i] > -3.5 || N[3 * i + 1] < 0.9) continue;
      const a = Math.min(U[2 * i], U[2 * i + 1]),
        b = Math.min(W[4 * i + 1], W[4 * i + 3]);
      if (Math.min(a, b) > 0.004 || Math.max(U[2 * i], U[2 * i + 1], W[4 * i + 1], W[4 * i + 3]) >= 6) continue;
      const x = P[3 * i],
        y = P[3 * i + 1],
        z = P[3 * i + 2],
        k = Math.floor(x / 0.07) * 4096 + Math.floor(z / 0.07);
      if (taken.has(k)) continue;
      taken.add(k);
      const v = mossAt(x, z) - 0.46;
      if (v <= 0 || rng() > v * 2.2 || (SHOWN || []).some((e) => Math.hypot(x - e.center[0], z - e.center[2]) < 1.1))
        continue;
      const r = rng.range(0.025, 0.055) * (0.8 + v),
        v0 = m.n;
      cushion(m, rng, (px, pz) => y - 0.004 * Math.max(0, 1 - Math.hypot(px - x, pz - z) / 0.02), x, z, r, {
        el: 0.55,
        ang: Math.atan2(N[3 * i], -N[3 * i + 2]),
        th: 0.006 + r * 0.08,
        k: 9,
        nr: 3,
        tone: 1.8,
        wet: 0.1,
      });
      for (let q = v0; q < m.n; q++) m.d[q * 20 + 17] *= 0.45;
    }
  }
  return m.n ? [{ name: 'paveB-moss', mat: 'soil', geometry: m.build(), castShadow: false, lod: false }] : [];
}

export default {
  textures: [{ name: 'paveB', h: 'paveB-h.jpg', m: 'paveB-m.jpg', gain: 2, cav: 0 }],
  materials(M, { tex, K, engine }) {
    if (!M.pave?.wgsl?.includes('fn srfFloor(') || tex.paveB == null) return;
    M.pave = wrapB(M.pave, body(tex.paveB), K.wgsl + help(tex.paveB), 'srfPaveB');
    engine.paveB = { on: true };
  },
  late(parts, { engine, tune }) {
    if (!engine.paveB?.on || tune?.paveB_geo === 0) return parts;
    const add = cushions(parts);
    engine.paveB.tris = add[0] ? add[0].geometry.index.length / 3 : 0;
    return parts.concat(add);
  },
  build({ r, K }) {
    const o = (r.objects || []).find((o) => o.name === 'paveB-moss');
    return o
      ? {
          update() {
            o.visible = K.get(-1) > -0.99;
          },
        }
      : null;
  },
};
