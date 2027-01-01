import { readWGSL, depthWGSL, directWGSL, CURVE, ratioWGSL, USTRUCT, f5 } from './field.js';

export const decl = (b) =>
  `${USTRUCT}${b[0]} var<uniform> gfU: GfU;\n${b[1]} var gfT: texture_3d<f32>;\n${b[2]} var gfS: sampler;\n`;

export function stall(E, info, H, L, b) {
  if (!E.has('if (k == 3 && tfOn()) {')) return;
  E.head(decl(b) + `${b[3]} var gfD: texture_2d_array<f32>;\n` + readWGSL(H, L) + depthWGSL(H) + directWGSL(H) + CURVE);
  E.opt('if (L.I.w < 0.5) { continue; }', 'if (L.I.w < 0.5 && k != 3) { continue; }');
  E.cut(
    'if (k == 3 && tfOn()) {',
    'if (tfAct) { vis = max(tfV, 0.004); }',
    `if (k == 3) {
      if (!gfOn() || u.k3.z == 1.0) { continue; }
      let g = gfGet(i.w, n0);
      if (gfU.m.x > 0.5) { if (gfFar(i.w) <= 0.0) { continue; } } else if (gfLum(g.E + g.B) < 1e-4) { continue; }
      var gE = g.E * g.k; var gL = g.l; var gS = g.s; var gvis = g.vis; var gB = g.B;
      var gD = gE * gfLobe(dot(n, g.l), g.s); var gT = gE * gfLobe(-dot(n, g.l), g.s);
      if (gfU.m.x > 0.5) {
        var q = gfDirect(i.w, n, n0); let gfr = gfFar(i.w); q.F *= gfr; q.E *= gfr; q.back *= gfr;
        let b0 = g.B / max(g.k, 0.05); let tk = gfCurve(q.un * gfr * 0.8 + gfLum(b0));
        gE = q.F * tk; gD = q.E * tk; gT = q.back * tk; gL = q.l; gvis = q.vis; gS = max(g.s, 0.6); gB = b0 * tk;
      }
      let gd = distance(i.w, gfU.c.xyz);
      let gfc = s.coat * (0.04 + 0.96 * pow(1.0 - nv, 5.0));
      let gcav = cav / (1.0 - s.alb * (1.0 - cav));
      acc.d += s.alb / PI * (gD * mix(1.0, cav, 0.7) + gB * gcav${L.liveBounce ? ` * select(1.0, ${f5(L.liveBounce)}, gfU.m.x > 0.5)` : ''}) * (1.0 - gfc);
      if (s.trans > 0.0) {
        acc.d += s.alb * s.trans / PI * (gT * 0.7 + gE * (pow(sat(dot(v, -gL)), 6.0) * 1.2 * gS) + gB * 0.5);
      }
      if (s.sheen > 0.0) { acc.d += (s.alb * 0.5 + 0.1) * s.sheen * pow(1.0 - nv, 3.0) * (gD + gE * 0.1) * 0.5; }
      //
      var gs: Acc; gs.d = vec3f(0); gs.s = vec3f(0); var gm = s; gm.alb = vec3f(0); gm.trans = 0.0; gm.sheen = 0.0;
      let gw = min(0.6, 0.6 * gfU.x.x / max(gd, 0.2));
      ${E.has('var<private> gbWide') ? 'gbWide = gw;' : ''}
      shade1(&gs, gm, n, v, gL, gE * gS, a, ca, Tn, nv, gw);
      ${E.has('var<private> gbWide') ? 'gbWide = 0.0;' : ''}
      acc.s += gs.s * gfU.x.y * mix(1.0, cav, 0.7)${L.liveSpec ? ' * select(1.0, 0.0, gfU.m.x > 0.5)' : ''} + gB / PI * envB(s.f0, s.rough, nv) * gcav;
      ${E.has('opFE') ? 'opFE = gvis;' : ''}
      continue;
    }
`,
  );
  E.opt(/if \(tfAct\) \{ vis = max\(tfV, 0\.004\); \}\s*if \(lrA && k == 3 && !tfAct\) \{[^}]*\}/, '');
  E.opt('if (k == 3) { vis = max(vis, u.k13.w * ao); }', '');
  if (E.has('if (k == 3 && tfAct) {')) E.cut('if (k == 3 && tfAct) {', 'if (vis <= 0.003) { continue; }', '');
  E.opt(
    /if \(tfAct\) \{ l = tfL;[\s\S]*?else if \(lrA\) \{ E \*= u\.lr\[9\]\.rgb; \}/,
    'if (lrA) { E *= u.lr[9].rgb; }',
  );
  E.opt('if (k == 3) { E *= Z.fire; } else { E *= Z.c * Z.live; }', 'E *= Z.c * Z.live;');
  E.opt('if (tfAct) { acc.s += t1.s * tfU(2).z; } else if', 'if');
  E.opt('} else { opFE = vis; }', '}');
  E.opt(' col = tfEase(col, i.w, s.metal);', '');
  for (const fn of ['tfFall', 'tfRoll', 'tfStage', 'tfRoof', 'tfBack'])
    if (E.has('fn ' + fn + '(')) E.body(fn, fn === 'tfStage' ? 'return vec3f(0);' : 'return 0.0;');
}

export function kitchen(E, info, H, L, b, out) {
  const anchor = E.has('// gi-fire') ? '// gi-fire' : E.has('let amb = ambient(n)') ? 'let amb = ambient(n)' : null;
  if (!anchor) return;
  E.head(decl(b) + readWGSL(H, L));
  E.opt(/else if \(L\.x\.z > 2\.5\) \{[^\n]*tsh = sh; \}\n\s*/, '');
  const has = (v) => new RegExp('\\b(let|var) ' + v + '\\b').test(E.code);
  const K = f5(out);
  const vox = E.has('fn vox('),
    coat = has('cn') && has('ca2');
  const own = anchor === '// gi-fire';
  const fire =
    !own && E.has('var<private> aFire')
      ? `aFire += gfd${E.has('fn g_fire(') ? ' / max(g_fire(), 0.1); col += gfd * (1.0 / max(g_fire(), 0.1) - 1.0)' : ''};`
      : '';
  E.head(/* wgsl */ `
fn gfAtt(l: vec3f, d2: f32, r: f32) -> f32 {
  return mix(1.0, gfU.m.y, smoothstep(0.0, 0.8, -l.y)) * mix(1.0, gfU.m.z, smoothstep(0.0, 0.8, l.y)) / (d2 + r * r);
}
//
fn gfNear(p: vec3f, l: vec3f) -> f32 { ${vox ? 'let od = vox(p + l * 0.006) * 0.006 + vox(p + l * 0.016) * 0.012 + vox(p + l * 0.034) * 0.02; return exp(-od * u.voxs.x);' : 'return 1.0;'} }
`);
  const loop = (body) => /* wgsl */ `
let gN = i32(gfU.o.w); let o = i.w + n0 * 0.004; var gsum = 0.0;
for (var q = 0; q < gN; q++) {
  let A = gfU.q[q * 2]; let dv = A.xyz - i.w; let d2 = dot(dv, dv);
  gsum += gfU.q[q * 2 + 1].w * gfAtt(dv * inverseSqrt(max(d2, 1e-8)), d2, A.w);
}
let gvis = min(gfLum(g.E) / max(gsum, 1e-6), 1.5);
for (var q = 0; q < gN; q++) { let A = gfU.q[q * 2]; let I = gfU.q[q * 2 + 1]; if (I.w <= 0.0) { continue; }
  let dv = A.xyz - i.w; let d2 = max(dot(dv, dv), 1e-6); let d = sqrt(d2); let l = dv / d;
  let E = I.rgb * (gfAtt(l, d2, A.w) * gvis);
  ${body} }
`;
  const code = /* wgsl */ `if (gfOn()) {
    let g = gfGet(i.w, n0); let gB0 = g.B / max(g.k, 0.05)${own ? ' * ao' : ''};
    var gD = vec3f(0); var gT = vec3f(0); var gSp = vec3f(0);
    let gA = ${has('a2') ? 'a2' : 'max(s.rough * s.rough, 0.003)'};
    if (gfIn(i.w) > 0.5) {
      ${loop(`
let c = dot(n, l); let w = clamp(A.w / d, 0.05, 0.7);
let sh = gfNear(o, l) * wokVis(o, l, d);
let wr = s.sss + w * 0.5;
gD += E * max((vec3f(c) + wr) / ((1.0 + wr) * (1.0 + wr)), vec3f(0)) * mix(vec3f(sh), vec3f(sqrt(sh)), clamp(s.sss * 1.5, vec3f(0), vec3f(1)));
gT += E * (sat(-c * 0.7 + 0.3) * 0.6 + pow(sat(dot(v, -l)), 4.0) * 1.5) * sqrt(sh);
if (c > 0.0 && gfU.r.w > 0.0) {
  let h = normalize(v + l); let vh = sat(dot(v, h)); let aa = min(1.0, sqrt(gA * gA + w * w * 0.36));
  gSp += ggx(sat(dot(n, h)), aa) * vis(nv, c, aa) * fres(s.f0, vh) * c * E * sh * (1.0 - s.coat * 0.7);
  ${coat ? `if (s.coat > 0.0) { let c2 = min(1.0, sqrt(ca2 * ca2 + w * w * 0.25)); let cnl = max(dot(cn, l), 1e-3); gSp += vec3f(ggx(sat(dot(cn, h)), c2) * vis(cnv, cnl, c2) * (0.036 + 0.964 * pow(1.0 - vh, 5.0)) * cnl * s.coat) * E * sh; }` : ''} }
`)}
    } else {
      let c = dot(n, g.l); gD = g.E * gfLobe(c, g.s); gT = g.E * gfLobe(-c, g.s) * 0.6;
      if (c > 0.0) {
        let h = normalize(v + g.l); let aa = min(1.0, sqrt(gA * gA + 0.04));
        gSp = ggx(sat(dot(n, h)), aa) * vis(nv, c, aa) * fres(s.f0, sat(dot(v, h))) * c * g.E * g.s;
      }
    }
    let tk = g.k * ${K}${own ? ' / max(u.amb2.w, 1e-3)' : ''};
    var gfd = dif / PI * (gD + gB0) * tk * (1.0 - ${has('Fc') ? 'Fc' : '0.0'});
    if (s.trans.x + s.trans.y > 0.0) { gfd += s.trans / PI * (gT + gB0 * 0.4) * tk * ${own ? '0.2' : 'u.k2.w'}; }
    col += gfd; ${fire}${own && E.has('var<private> gkGloss') ? ' aFire += gfd;' : ''}
    spec += gSp * (tk * gfU.r.w) + gB0 * tk / PI * envB(s.f0, s.rough, nv) * (1.0 - s.coat * 0.7);
  }
`;
  if (anchor === '// gi-fire') E.after(anchor, code);
  else E.before(anchor, code);
}

export function plates(E, H, L) {
  const proj = E.has('@fragment fn fproj') || E.has('@fragment fn fpan'),
    mix = E.has('@fragment fn fmix');
  if (E.has('@fragment fn ffire(')) E.opt('return vec4f(a, c);', 'return vec4f(a, 0.0);');
  if (E.has('@fragment fn fbasis')) {
    E.rep(
      /var v = dl \/ \(g \* max\(P\[1\]\.rgb, vec3f\(0\.2\)\)\);[\s\S]*?return vec4f\(v, 1\);/,
      'return vec4f(dl / max(P[0].x, 0.05), 1);',
    );
    return;
  }
  if (!proj && !mix) return;
  const head =
    decl([8, 9, 10].map((i) => `@group(0) @binding(${i})`)) +
    readWGSL(H, L) +
    ratioWGSL() +
    'var<private> gfP: vec3f;\n';
  if (proj) {
    E.rep('fn shade(uv: vec2f, i: i32) -> vec3f {', head + 'fn shade(uv: vec2f, i: i32) -> vec3f {');
    E.rep(
      /if \(u\.f\.x > 0\.0\) \{ let o = i32\(P\.y\);[\s\S]*?\* u\.k\.rgb; \}/,
      `if (gfOn()) { let o = i32(P.y);
    var f = textureSampleLevel(tF, smp, uv, o + i32(u.b.x), 0.0).rgb * gfRatio(gfP, i32(u.b.x), i32(u.b.x), 0.0);
    if (u.b.z > 0.002) {
      f = mix(f, textureSampleLevel(tF, smp, uv, o + i32(u.b.y), 0.0).rgb * gfRatio(gfP, i32(u.b.y), i32(u.b.y), 0.0), u.b.z);
    }
    c += f;
}
`,
    );
    E.opt(
      'let dim = vec2f(textureDimensions(tZ));\n  let n = i32(u.o.x);',
      'gfP = X.xyz;\n  let dim = vec2f(textureDimensions(tZ));\n  let n = i32(u.o.x);',
    );
    E.opt(
      'var o: PanO;\n  o.c = vec4f(shade(uv, 0), 1.0);',
      'var o: PanO;\n  gfP = u.eye.xyz + dir * (0.05 / max(textureSampleLevel(tZ, smp, uv, 0, 0.0).r * u.o.z * c.w, 1e-6));\n  o.c = vec4f(shade(uv, 0), 1.0);',
    );
    if (!E.has('gfP = ')) throw new Error('plates: no position');
  } else {
    E.rep('fn mixAt(', head + 'fn mixAt(');
    E.rep(
      /if \(m\.f\.x > 0\.0\) \{[\s\S]*?\* m\.k\.rgb;\s*\}/,
      `if (gfOn()) { let nd = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    gfP = gfU.e.xyz + (gfU.f.xyz + gfU.r.xyz * nd.x + gfU.o.xyz * nd.y) * (0.05 / max(textureLoad(tZ, p, 0).r, 1e-6));
    var f = textureLoad(tF, p, i32(m.b.x), 0).rgb * gfRatio(gfP, i32(m.b.x), i32(m.b.x), 0.0);
    if (m.b.z > 0.002) {
      f = mix(f, textureLoad(tF, p, i32(m.b.y), 0).rgb * gfRatio(gfP, i32(m.b.y), i32(m.b.y), 0.0), m.b.z);
    }
    c += f;
}
`,
    );
  }
}

export function steam(E, H, L, out) {
  if (E.has('textureStore(o0, c, vec4f(min(E, vec3f(2000)), ko));')) {
    const re = /for \(var i = 0; i < \d+; i\+\+\) \{ let A = u\.L\[i \* 2\];[\s\S]*?msT\(o\); \}/;
    if (!E.has(re)) return false;
    E.before(
      '@compute',
      decl([5, 6].map((i) => `@group(0) @binding(${i})`).concat([''])).replace('\n var gfS: sampler;\n', '\n') +
        readWGSL(H, L, 'gfT', 'sm'),
    );
    E.rep(
      re,
      `if (gfOn()) { let ga = gfFetch(p, vec3f(0), 0.0); let gb = gfFetch(p, vec3f(0), 1.0); let dv = select(gfU.c.xyz - p, gb.xyz, dot(gb.xyz, gb.xyz) > 1e-4);
      let o = od(p, normalize(dv + vec3f(0, 1e-5, 0)), min(distance(gfU.c.xyz, p), 0.6), 3);
      E = (ga.rgb * ga.w * (msT(o) / msT(0.0)) + gfFetch(p, vec3f(0), 2.0).rgb * 4.0) * (gfU.x.z * ${f5(out)});
}
`,
    );
    return true;
  }
  if (E.has('var fl_ = mix(vec3f(1.0, 0.32, 0.03)')) {
    const i = E.code.indexOf('if (u.sh.z > 0.01) {'),
      j0 = E.code.indexOf('sca *= u.x3.y', i),
      x = E.code.indexOf('var xl = kd - xvAx', i),
      j = x > i && x < j0 ? E.code.lastIndexOf('{', x) : j0;
    if (i < 0 || j < 0) return false;
    E.code = E.code.slice(0, i) + 'if (u.sh.z > 0.01) { sca += alb * li.rgb * ph; }\n        ' + E.code.slice(j);
    return true;
  }
  return false;
}
