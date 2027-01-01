import { splice, swap, f4 } from './kit.js';
import { tagBoards } from './wood-boards.js';

const GAIN = 9.61,
  CAV = 0.586,
  HGT = 0.527;

const HELP = /* wgsl */ `
var<private> srfWoodB: vec4f;
var<private> srfWoodK: i32;
var<private> srfWoodT: f32;
fn srfWoodIn(si: SurfaceIn) -> SurfaceIn {
  var o = si; let c = ceil((2.5 - si.extra) / 4.0) - 1.0;
  srfWoodK = 0; srfWoodT = 0.0; srfWoodB = vec4f(0.0, 0.0, 1.0, 1.0);
  if (c.w > 0.5) {
    let code = i32(c.w); let off = code / 4; srfWoodK = code % 4; srfWoodT = (c.x - 17.0) / 16.0;
    o.extra = si.extra + c * 4.0;
    srfWoodB = vec4f(si.uv, c.z * 0.001, c.y * 0.001);
    o.uv = si.uv + vec2f(f32(off % 32), f32(off / 32)) * 0.025;
  }
  return o;
}

fn srfWoodAt(q: vec2f, layer: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let across = max(abs(dx.x), abs(dy.x)); let along = max(abs(dx.y), abs(dy.y));
  let lod = log2(max(max(across, along * 0.12) * 1024.0, 1.0));
  return 0.5 * (srfLod(q + vec2f(0.0, along * 0.25), layer, lod) + srfLod(q - vec2f(0.0, along * 0.25), layer, lod));
}
`;

export default {
  textures: [{ name: 'wood-grain', h: 'wood-grain-h.jpg', m: 'wood-grain-m.jpg', gain: GAIN, cav: 1.6 }],
  materials(M, ctx) {
    const L = ctx.tex?.['wood-grain'];
    if (!M.wood || L == null || !M.wood.wgsl.includes('s.model = vec4f(nm.z, nm.w, polish, 0.0);')) return;
    const base0 = swap(
      M.wood,
      'let cm = bsC(q, f, k);',
      'let swAlt = srfD(6) > 0.5 && f.fp > 0.0; var cm = bsC(q, f, k);\n    if (swAlt) { var lng = cm; for (var i = -3; i <= 3; i++) { if (i != 0) { lng += bsC(q + vec2f(0.0, f32(i) * 0.012), f, k); } } cm = mix(cm, lng / 7.0, 0.85 * saturate(srfK(4))); }',
    );
    let m = splice(
      base0,
      's.model = vec4f(nm.z, nm.w, polish, 0.0);',
      /* wgsl */ `
let swK = max(srfK(4), 0.0) * step(1e-7, f.fp) * (1.0 - smoothstep(0.012, 0.03, f.fp));
if (swK > 0.0) {
  let k1 = saturate(swK);
  let B4 = srfWoodB; let kind = srfWoodK;
  let seed = hash22(vec2f(rnd * 91.7 + B4.z * 37.0, B4.w * 13.0));
  let sz = vec2f(0.25, 0.75);
  var q = (f.uv + seed * 3.0) / sz;
  if (kind == 2) {
    let d = B4.xy - vec2f(seed.x * B4.z, -0.04 - seed.y * 0.12);
    q = vec2f(length(d) / 0.25, atan2(d.x, d.y) * 0.2) + seed;
  }
  let gh = srfWoodAt(q, ${L}, f.dx / sz, f.dy / sz); let gm = srfWoodAt(q, ${L + 1}, f.dx / sz, f.dy / sz);
  let dh = gh.z - ${f4(HGT)}; let brk0 = gm.y - 0.5;
  var edge = 0.0; var damp = 0.0; var rub = 0.0; var comp = 1.0;
  let eGain = 0.4; let dLoss = 0.45; let rGain = 0.22;
  let expo = 0.5 + 0.5 * smoothstep(-0.6, 0.6, si.n.y);
  let upf = smoothstep(0.5, 0.9, si.n.y);
  if (kind == 1) {
    let ew = min(0.01 + f.fp * 1.5, B4.z * 0.22); let dl = min(0.12, B4.w * 0.22);
    let de = min(B4.x, B4.z - B4.x); let dn = min(B4.y, B4.w - B4.y);
    let brk = smoothstep(0.35, 0.7, tnoise4(vec2f(B4.y * 0.9 + seed.x, seed.y + step(B4.z * 0.5, B4.x) * 0.37)).r);
    let aa = max(f.fp, 0.0015);
    edge = (1.0 - smoothstep(ew * 0.3 - aa, ew * 1.3 + aa, de + brk0 * ew * 0.6)) * (0.3 + 1.0 * brk);
    let reach = dl * (0.6 + 0.8 * seed.y);
    damp = 1.0 - smoothstep(reach * 0.4, reach * 1.2, dn + brk0 * dl * 0.6);
    let mid = 1.0 - abs(B4.y / B4.w * 2.0 - 1.0); let across = 1.0 - abs(B4.x / B4.z * 2.0 - 1.0);
    let wideF = upf * smoothstep(0.04, 0.07, B4.z) * smoothstep(0.3, 0.6, B4.w);
    rub = smoothstep(0.35, 0.85, mid * 0.75 + across * 0.35 + brk0 * 0.5 - 0.1) * wideF;
    let ce = min(ew * 1.6 * 0.8 / B4.z, 1.0); let cd = min(dl * 1.6 / B4.w, 1.0);
    comp = 1.0 / ((1.0 + eGain * ce * expo * k1) * (1.0 + rGain * 0.35 * wideF * k1) * (1.0 - dLoss * cd * 0.8 * k1));
  } else if (kind == 2) { damp = 0.7; }
  else if (kind == 3) {
    let brk = smoothstep(0.35, 0.7, tnoise4(vec2f(B4.y * 0.9 + seed.x, seed.y)).r);
    edge = 0.1 + 0.6 * brk;
    damp = 1.0 - smoothstep(0.04, 0.14, min(B4.y, B4.w - B4.y));
  }
  damp = saturate(damp) * k1; edge = saturate(edge) * expo * k1 * (1.0 - damp); rub = rub * k1;
  let worn = max(edge, rub);
  let bt = srfWoodT * k1;
  var c = alb * (1.0 + 0.2 * bt) * vec3f(1.0 - 0.03 * bt, 1.0, 1.0 + 0.05 * bt);
  c *= max(1.0 + (gm.x * 2.0 - 1.0) * select(1.5, 1.8, swAlt) * swK * (1.0 - 0.25 * rub), 0.3);
  let gt = (gm.z - 0.5) * k1;
  c = max(mix(c, vec3f(luma(c)), gt * 0.5), vec3f(0.0));
  let lum0 = luma(c);
  c = mix(c, mix(c, vec3f(lum0), 0.3), worn) * (1.0 + eGain * edge + rGain * rub);
  c *= (1.0 - dLoss * damp) * mix(vec3f(1.0), vec3f(1.04, 1.0, 0.94), damp);
  alb = c * comp * mix(vec3f(1.0), vec3f(0.96, 0.95, 0.94), k1);
  let relief = swK * (1.0 - 0.6 * worn) * (1.0 - 0.4 * polish);
  let sg = (gh.xy - 0.5) * 2.0 * relief * select(1.1, 0.5, kind == 2);
  n = norm_safe(n - f.T * sg.x - f.B * sg.y);
  rough = clamp(rough - dh * 0.2 * k1 - worn * 0.1, 0.4, 1.0);
  spec *= 1.0 - 0.35 * damp;
  ao *= clamp(1.0 + (gh.w - ${f4(CAV)}) * 0.5 * k1, 0.7, 1.1);
}`,
      HELP,
    );
    m = swap(m, 'fn materialSurface(si: SurfaceIn) -> Surface {', 'fn srfWoodBase(si: SurfaceIn) -> Surface {');
    M.wood = {
      ...m,
      wgsl: m.wgsl + '\nfn materialSurface(si: SurfaceIn) -> Surface { return srfWoodBase(srfWoodIn(si)); }\n',
    };
    ctx.engine.srfWood = true;
  },
  late(parts, ctx) {
    if (!ctx.engine.srfWood) return parts;
    for (const p of parts) {
      const g = p.geometry;
      if (
        p.mat !== 'wood' ||
        p.material ||
        p.instances ||
        p.rig ||
        p.skin ||
        !g?.uv ||
        !g.extra ||
        !g.index ||
        !g.normal ||
        g.skin
      )
        continue;
      const r = tagBoards(g);
      if (r) p.geometry = r.geometry;
    }
    return parts;
  },
};
