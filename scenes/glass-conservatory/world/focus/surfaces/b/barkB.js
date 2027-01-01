import { swap, f4 } from '../bkit.js';
import { repairBarkUV } from '../bark-uv.js';
import { MAPS } from './barkB-maps.js';
import { refineTrunk, RISE } from './barkB-trunk.js';

const STY = [
  ['furrow', 0.3, 1.0, 0.8, 0.006, 0.5, 0.5, 1.02],
  ['palm', 0.4, 1.15, 1.3, 0.008, 0.5, 0.5, 1.04],
  ['fern', 0.64, 1.0, 1.0, 0.014, 0.5, 0.5, 1.02],
  ['fig', 0.3, 0.9, 0.9, 0.002, 0.5, 0.4, 1.0],
  ['fig', 0.6, 1.25, 1.2, 0.003, 0.6, 0.6, 1.0],
];

const BASE = [
  [0.555, 0.565],
  [0.579, 0.549],
  [0.526, 0.497],
  [0.577, 0.506],
  [0.561, 0.479],
];

const TRUNK = [0.95, 0.88, 0.8],
  OCC = 0.3;
const v4 = (a) => `vec4f(${a.map(f4).join(',')})`;
const need = (m, a, b) => {
  if (!m.wgsl.includes(a)) throw new Error('barkB: missing ' + a);
  return swap(m, a, b);
};

const HELP = /* wgsl */ `
fn srfBarkBLod(dx: vec2f, dy: vec2f) -> f32 {
  let a = length(dx); let b = length(dy); return log2(max(max(max(a, b) * 0.35, min(a, b)) * 1024.0, 1.0));
}

fn srfBarkBPom(q: vec2f, l: i32, lod: f32, off: vec2f, mid: f32, n: i32) -> vec2f {
  let st = 1.0 / f32(n); var z = 0.0; var d = 1.0 - srfLod(q + off * (mid - 1.0), l, lod).z; var prev = d;
  for (var i = 0; i < 12; i++) {
    if (i >= n || z >= d) { break; }
    prev = d - z; z += st; d = 1.0 - srfLod(q + off * (z + mid - 1.0), l, lod).z;
  }
  let aft = z - d; let t = select(z - st * aft / max(aft + prev, 1e-4), 0.0, z <= 0.0);
  return off * (t + mid - 1.0);
}

fn srfBarkBSh(q: vec2f, l: i32, lod: f32, run: vec2f, h: f32) -> f32 {
  var o = 0.0; let top = min(1.0 - h, 0.7);
  for (var i = 1; i <= 5; i++) { let x = f32(i) / 5.0; let r = top * x * x + 0.02;
    let hs = srfLod(q + run * r, l, lod).z; o = max(o, saturate((hs - h - r) * 7.0) * (1.0 - 0.5 * x));
  }
  return o;
}
`;

const kept = new WeakMap();

export default {
  replaces: ['bark'],
  textures: Object.entries(MAPS).map(([k, m]) => ({
    name: 'barkB-' + k,
    h: `barkB-${k}-h.jpg`,
    m: `barkB-${k}-m.jpg`,
    gain: m[0],
    cav: 1.6,
  })),
  materials(M, ctx) {
    const L = (k) => ctx.tex?.['barkB-' + k];
    if (!M.bark || L('fern') == null || !M.bark.wgsl.includes('fn bkAt(')) return;
    let m = M.bark;
    const S2 = MAPS.stipe;
    const tab = (n, t, a) => `const srfBarkB${n} = array<${t}, 5>(${a.join(',')});\n`;
    const TAB =
      tab(
        'A',
        'vec4f',
        STY.map((s) => v4([s[1], s[2], s[3], s[4]])),
      ) +
      tab(
        'B',
        'vec4f',
        STY.map((s) => v4([s[5], s[6], s[7], MAPS[s[0]][5]])),
      ) +
      tab(
        'C',
        'vec4f',
        STY.map((s, i) => v4([MAPS[s[0]][1], MAPS[s[0]][2], BASE[i][0], BASE[i][1]])),
      ) +
      tab(
        'L',
        'i32',
        STY.map((s) => L(s[0])),
      );
    m = { ...m, wgsl: m.wgsl + ctx.K.wgsl + TAB + HELP };
    {
      const hd = /fn (\w+)\(si: SurfaceIn\) -> Surface \{/.exec(m.wgsl);
      if (!hd) return;
      m = need(
        m,
        hd[0],
        `fn ${hd[1]}(si0: SurfaceIn) -> Surface {
  var si = si0;
  let bbTag = floor((si0.uv.x + 16.0) / 64.0) * select(0.0, 1.0, abs(si0.extra.x - 2.0) < 0.1) * step(40.0, si0.uv.x);
  si.uv.x -= bbTag * 64.0;`,
      );
    }
    m = need(
      m,
      'let cm = textureSampleGrad(matTex0, anisoSamp, at, gx, gy);\n  let nm = textureSampleGrad(matTex1, anisoSamp, at, gx, gy);\n  let h = nm.z; let cav = nm.w;',
      /* wgsl */ `
  var bbK = 0.0;
if (f.fp > 1e-7) {
  bbK = saturate(srfBarkBK()) * (1.0 - smoothstep(0.02, 0.04, f.fp)) * step(-3.0, gVary.x) * select(1.0, 0.4, id == 2 && bbTag < 0.5);
}
var cm = vec4f(0.5); var nm = vec4f(0.5, 0.5, srfBarkBC[id].w, srfBarkBC[id].z);
if (bbK < 1.0) {
  cm = textureSampleGrad(matTex0, anisoSamp, at, gx, gy); nm = textureSampleGrad(matTex1, anisoSamp, at, gx, gy);
}
let bbS = srfBarkBA[id]; let bbT = srfBarkBB[id]; var bbM = srfBarkBC[id]; var bbI = srfBarkBL[id]; var bbV = bbT.w;
var bbH = vec4f(0.5, 0.5, bbM.y, bbM.x); var bbX = vec4f(0.5, 0.5, bbV, 0.5);
var bbQ = uv / bbS.x; let bbLod = srfBarkBLod(f.dx / bbS.x, f.dy / bbS.x);
let bbRel = max(1.0 + srfBarkBD(2), 0.0);
let bbNear = (1.0 - smoothstep(0.004, 0.008, f.fp)) * step(bbTag, 1.5) * step(0.004, bbS.w) * step(0.5, bbK);
let bbDep = bbS.w * bbRel * bbNear / bbS.x;
if (bbK > 0.0) {
  var mixS = 0.0;
  if (bbTag > 0.5) {
    let alt = step(0.5, srfBarkBD(0)); mixS = smoothstep(${f4(RISE[0])} - alt * 0.9, ${f4(RISE[1])} - alt * 0.75, f.uv.y) * step(bbTag, 1.5);
  }
  if (mixS > 0.5) { bbI = ${L('stipe')}; }
  let nv = dot(si.v, si.n);
  if (bbDep > 0.0 && nv > 0.05) {
    let fade = smoothstep(0.08, 0.35, nv);
    let off = -vec2f(dot(si.v, f.T), dot(si.v, f.B)) / max(nv, 0.3) * bbDep * fade;
    bbQ += srfBarkBPom(bbQ, bbI, bbLod + 1.0, off, select(bbM.y, ${f4(S2[2])}, mixS > 0.5), i32(mix(12.0, 5.0, saturate(nv))));
  }
  bbH = srfLod(bbQ, srfBarkBL[id], bbLod); bbX = srfLod(bbQ, srfBarkBL[id] + 1, bbLod);
  if (mixS > 0.0) {
    let h2 = srfLod(bbQ, ${L('stipe')}, bbLod); let x2 = srfLod(bbQ, ${L('stipe') + 1}, bbLod);
    let w = saturate((mixS * 1.6 - 0.3) + ((h2.z - ${f4(S2[2])}) - (bbH.z - bbM.y)) * 1.5 * (1.0 - abs(mixS * 2.0 - 1.0)));
    let w2 = select(select(w, 1.0, mixS >= 1.0), 0.0, mixS <= 0.0);
    bbH = mix(bbH, h2, w2); bbX = mix(bbX, x2, w2);
    bbM = vec4f(mix(bbM.xy, vec2f(${f4(S2[1])}, ${f4(S2[2])}), w2), bbM.zw); bbV = mix(bbV, ${f4(S2[5])}, w2);
  }
}
let bbCon = bbS.y * max(1.0 + srfBarkBD(1), 0.0);
let h = mix(nm.z, saturate(bbM.w + (bbH.z - bbM.y)), bbK);
let cav = mix(nm.w, saturate(bbM.z + (bbH.w - bbM.x) * 1.2), bbK);`,
    );
    m = need(
      m,
      'let calm = select(smoothstep(0.003, 0.014, f.fp), smoothstep(0.006, 0.025, f.fp), fig);',
      'let calm = mix(select(smoothstep(0.003, 0.014, f.fp), smoothstep(0.006, 0.025, f.fp), fig), smoothstep(0.008, 0.03, f.fp), bbK);',
    );
    m = need(
      m,
      'var alb = si.col.rgb * col * P.x',
      /* wgsl */ `
  var bbG = (bbH.xy - 0.5) * 2.0 * bbS.z * bbRel;
  if (bbK > 0.0) {
    let tone = max(1.0 + (bbX.x * 2.0 - 1.0) * bbCon, 0.1);
    let w = (bbX.y - 0.5) * bbT.x;
    var c2 = tone * exp(-vec3f(-0.55, 0.1, 0.75) * w);
    if (id >= 3) { c2 *= mix(vec3f(1.0), vec3f(0.97, 1.04, 0.95), bbX.z) / vec3f(${[0.97, 1.04, 0.95].map((x) => f4(1 + (x - 1) * MAPS.fig[5])).join(',')}); }
    let upv = -(f.T.y * bbG.x + f.B.y * bbG.y);
    c2 *= clamp(1.0 + upv * bbT.y, 0.6, 1.4) * bbT.z;
    col = mix(col, mix(c2, vec3f(bbT.z), 0.4 * calm), bbK);
  }
  var alb = si.col.rgb * col * P.x`,
    );
    m = need(
      m,
      'var g = (nm.xy - 0.5) * 2.0 * P.w * (1.0 - 0.6 * calm);',
      'var g = mix((nm.xy - 0.5) * 2.0 * P.w, bbG, bbK) * (1.0 - 0.6 * calm);',
    );
    m = need(
      m,
      's.model = vec4f(hh, cc, mk, 0.0);',
      /* wgsl */ `s.model = vec4f(hh, cc, mk, 0.0);
  if (bbK > 0.0) {
    let bare = (1.0 - mk) * bbK;
    let vis = select(bbX.z, 1.0, id >= 3); let vm = select(bbV, 1.0, id >= 3);
    let Ls = F.sunDir.xyz; let nl = dot(si.n, Ls);
    var sh = 0.0;
    if (nl > 0.02 && id < 3) {
      let cc2 = sqrt(max(1.0 - vis, 1e-3)); let cv = saturate(nl / cc2);
      let cm2 = sqrt(max(1.0 - vm, 1e-3)); let cv0 = saturate(nl / cm2);
      sh = saturate(1.0 - (cv * cv + 0.25) / (cv0 * cv0 + 0.25)) * 0.6;
      if (bbDep > 0.0) {
        let run = vec2f(dot(Ls, f.T), dot(Ls, f.B)) / max(nl, 0.2) * bbDep;
        sh = max(sh, srfBarkBSh(bbQ, bbI, bbLod + 0.5, run, bbH.z) * 0.65 * bbNear);
      }
    }
    let rho = 0.1; let ao1 = vis / (1.0 - rho + rho * vis); let ao0 = vm / (1.0 - rho + rho * vm);
    let ind = clamp((ao1 / ao0 - 1.0) * 0.6, -0.5, 0.3) * bare;
    s.roughness = clamp(s.roughness - (bbH.z - bbM.y) * 0.1 * bare, 0.3, 1.0);
    var occ = 0.0;
    if (bbTag > 0.5) {
      s.roughness = mix(s.roughness, max(s.roughness, 0.8), bbK);
      s.albedo *= mix(vec3f(1.0), vec3f(${TRUNK.map(f4).join(',')}), bbK);
      occ = ${f4(OCC)} * bbK;
    }
    let shT = 1.0 - (1.0 - sh * bare) * (1.0 - occ);
    if (s.aux.w == 2.0) {
      s.aux = vec4f(max(s.aux.x, shT), s.aux.y + ind, s.aux.z + ind, 2.0);
    } else if (s.aux.w == 0.0) { s.aux = vec4f(shT, ind, ind, 2.0); }
  }`,
    );
    M.bark = m;
  },
  late(parts, ctx) {
    if (ctx.tune?.srf_uv !== 0) ctx.engine.srfBark = repairBarkUV(parts);
    if (ctx.tex?.['barkB-fern'] != null && ctx.tune?.barkB_geo !== 0) {
      const was = new Map();
      ctx.engine.srfBarkB = refineTrunk(parts, was);
      if (was.size) kept.set(ctx.engine, was);
    }
    return parts;
  },
  object(part, o, engine) {
    const was = engine && kept.get(engine);
    if (was && engine.parts) {
      kept.delete(engine);
      engine.parts = engine.parts.map((q) => was.get(q.geometry) || q);
    }
    return o;
  },
};
