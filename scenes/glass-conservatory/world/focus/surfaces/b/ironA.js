import { recast } from './ironA-site.js';

const TILE = 0.56;
const help = (L) => /* wgsl */ `
fn srfIronAM(p: vec2f, lod: f32) -> vec3f { return srfLod(p, ${L + 1}, lod).rgb; }
fn srfIronACut(v: f32, e: f32, w: f32) -> f32 { let t = 1.0 - sqrt(max(e, 0.0)); return smoothstep(t - w, t + w, v); }
`;

const EDITS = (L) => [
  [
    'let joint = saturate((0.97 - si.col.a) * 3.0);',
    `let iaOn = gVary.x < -0.5 && f.fp > 0.0 && srfIronAK() > 0.0;
    let iaJ = exp(-max(min(-gVary.x, -gVary.z) - 1.0, 0.0) / 0.06);
    let joint = select(saturate((0.97 - si.col.a) * 3.0), 0.45 * iaJ + 0.15 * saturate(gVary.w), iaOn);`,
  ],
  [
    'chip = max(chip, big); core = max(core, big * smoothstep(0.22, 0.245, site + 0.012));',
    `chip = max(chip, big); core = max(core, big * smoothstep(0.22, 0.245, site + 0.012));
    var iaTop = 0.0; var iaG = vec2f(0.0); var iaSh = 0.0; var iaHalo = halo * step(0.01, e); var iaBigH = bigH;
    var iaBl = -1.0; let iaOn1 = select(0.0, 1.0, iaOn);
    if (iaOn) {
      let alt = saturate(srfIronAD(0)); let S = ${(1 / TILE).toFixed(4)};
      let fp = min(f.fp, min(length(dpdx(wp)), length(dpdy(wp))) * 1.6 + 1e-6);
      let iq = (si.uv + vec2f(rnd * 3.7, rnd * 1.9)) * S;
      let la = length(f.dx) * S; let lb = length(f.dy) * S;
      let lod = log2(max(max(max(la, lb) * 0.4, min(la, lb)) * 1024.0, 1.0));
      let fm = srfIronAM(iq, lod); let fh = srfLod(iq, ${L}, lod);
      let cm = smoothstep(0.0025, 0.014, fp); let fr = smoothstep(0.012, 0.035, fp);
      let bg = smoothstep(0.17, 0.24, site) * (1.0 - 0.6 * smoothstep(0.3, 0.7, wear));
      let ie = min((e * (1.05 + 0.25 * iaJ) + bg * 0.3 + 0.003 * clus) * max(0.0, 1.0 + srfIronAD(1)), 0.3);
      let et = ie * mix(1.3, 1.8, alt); let iw = max(clamp(fwidth(fm.g), 0.003, 0.06) * 0.7, 0.005 + fp * 5.0);
      let on = step(0.0005, ie);
      let pr = srfIronACut(fm.g, ie * 1.05, iw) * on;
      iaTop = mix(max(pr, srfIronACut(fm.r, et, iw) * on), et, fr);
      chip = mix(pr, ie, fr);
      core = mix(srfIronACut(fm.g, ie * mix(0.85, 0.72, alt), iw) * on, ie * 0.8, fr);
      let lv = step(0.01, ie);
      iaHalo = srfIronACut(fm.r, et * 1.8 + 0.004, 0.05) * lv * 0.8; iaBigH = bg * 0.9;
      iaBl = 0.0;
      if (f.B.y > 0.4 && lv > 0.0) {
        iaBl = max(srfIronACut(srfIronAM(iq + vec2f(0.0, 0.015 * S), lod + 1.5).g, ie * 1.2, 0.04) * 0.7, srfIronACut(srfIronAM(iq + vec2f(0.0, 0.045 * S), lod + 2.5).g, ie * 1.2, 0.06) * 0.45) * 0.7 * smoothstep(0.4, 0.8, f.B.y);
      }
      let ld = fm.b - 0.5; let ct = fh.z - 0.5;
      alb *= 1.0 + ld * 0.16 + ct * 0.12; rough += ld * 0.3 - ct * 0.15;
      let t0 = clamp(0.04 + 0.16 * saturate(gVary.w) + 0.08 * saturate(si.n.y) + 0.1 * ld, 0.01, 0.5);
      let cv = max(abs(dot(si.n, si.v)), 0.08); let gm = sqrt(cv * cv + 0.49 * (1.0 - cv * cv));
      let tv = 1.0 - pow(1.0 - t0, 0.5 * (1.0 + gm / cv));
      alb = mix(alb, alb * vec3f(0.62, 0.58, 0.5), tv) * 1.04; rough += 0.15 * tv;
      iaG = (fh.xy - 0.5) * 1.1 * (1.0 - 0.6 * cm) * (1.0 - 0.5 * iaTop);
      let nr = 1.0 - smoothstep(0.0015, 0.005, fp);
      if (nr > 0.0 && iaHalo > 0.0) {
        let st = max(1.5 / 1024.0, fp * S) * (1.0 + alt);
        let gd = vec2f(srfIronACut(srfIronAM(iq + vec2f(st, 0.0), lod).r, et, 0.01), srfIronACut(srfIronAM(iq + vec2f(0.0, st), lod).r, et, 0.01)) - iaTop;
        iaG += gd * mix(0.4, -1.0, iaTop) * nr;
        iaSh = saturate(length(gd) * 1.2) * iaTop * nr;
      }
    }`,
  ],
  [
    'let rustH = saturate(max(max(halo * 0.5 * step(0.01, e), bigH * 0.6), max(bleed, streak',
    'let rustH = saturate(max(max(iaHalo * 0.5, iaBigH * 0.6), max(select(bleed, iaBl, iaBl >= 0.0), streak',
  ],
  [
    'alb = mix(alb, under, chip);',
    'alb = mix(alb, mix(alb * 1.15 + 0.004, alb * vec3f(0.8, 0.78, 0.7), light), iaTop);\n    alb = mix(alb, under, chip);',
  ],
  [
    'n = bsBump(n, f, g);',
    'alb *= (1.0 - 0.25 * iaSh) * (1.0 - 0.3 * chip * iaOn1 * (1.0 - light)); rough = mix(rough, max(rough, 0.6), iaTop);\n    n = bsBump(n, f, select(g, iaG + g * core, iaOn));',
  ],
];

const ready = new WeakMap();

export default {
  replaces: ['iron'],
  textures: [{ name: 'ironA', h: 'ironA-h.jpg', m: 'ironA-m.jpg', gain: 8, cav: 1.0 }],
  materials(M, ctx) {
    const m = M.iron,
      L = ctx.tex?.ironA;
    if (!m?.wgsl || L == null) return;
    let w = m.wgsl;
    for (const [a, b] of EDITS(L)) {
      if (!w.includes(a)) return;
      w = w.replace(a, () => b);
    }
    M.iron = { ...m, wgsl: w + ctx.K.wgsl + help(L) };
  },
  prepare(parts, ctx) {
    const p = parts.find((q) => q.name === 'ironA-cast');
    if (!p) return parts;
    if (ctx.engine) ready.set(ctx.engine, p.cast);
    return parts.filter((q) => q !== p);
  },
  late(parts, ctx) {
    if (ctx.opts?.draft) return parts;
    const t0 = performance.now(),
      r = recast(parts, ready.get(ctx.engine));
    ready.delete(ctx.engine);
    if (ctx.r) ctx.r.ironA = { ...r.stats, ms: Math.round(performance.now() - t0) };
    return r.parts;
  },
};
