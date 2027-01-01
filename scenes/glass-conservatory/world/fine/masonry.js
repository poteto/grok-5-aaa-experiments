import { brick, mortar } from './masonry-brick.js';
import { TABLE } from './masonry-table.js';
import { age, CAN, canFrame } from './masonry-age.js';

const BW = 0.2275,
  BH = 0.075;
const SUN = [0.7431, 0.6691, 0.0];

const END_SHIFT = -92 * BW;
const OX = -2.20283,
  OZ = -23.9375,
  CS = Math.SQRT1_2;

export function wallTable() {
  const s = atob(TABLE),
    W = 128 * 3,
    H = 96,
    D = new Float32Array(W * H * 4);
  const at = (i) => s.charCodeAt(i);
  for (let o = 0; o + 10 <= s.length; o += 10) {
    const c = at(o),
      r = at(o + 1);
    if (c >= 128 || r >= H) continue;
    const i = (r * W + c * 3) * 4,
      ch = at(o + 8);
    D.set(
      [
        at(o + 2) * 0.001 - 0.04,
        at(o + 4) * 0.00025,
        BW - (at(o + 3) * 0.001 - 0.04),
        BH - at(o + 5) * 0.00025,
        at(o + 6) / 255,
        at(o + 7) / 255,
        ch >> 6,
        ((ch & 63) / 63) * 0.05,
        at(o + 9) / 255,
        0,
        0,
        0,
      ],
      i,
    );
  }
  return { data: D, width: W, height: H };
}

const afterStmt = (H, code, a, add, opt) => {
  const i = code.indexOf(a);
  if (i < 0) {
    if (!opt) H.miss.push(a);
    return code;
  }
  const j = code.indexOf(';', i) + 1;
  return code.slice(0, j) + '\n' + add + '\n' + code.slice(j);
};
const inFn = (H, code, name, fn) => {
  const F = H.fns(code).get(name);
  if (!F) {
    H.miss.push(name);
    return code;
  }
  return code.slice(0, F.o + 1) + fn(F.body) + code.slice(F.c);
};

const HELP = /* wgsl */ `
var<private> ftmS: FtS;
var<private> ftmK: f32;
var<private> ftmMoss: f32;
var<private> ftmCut: f32;
var<private> ftmRank: f32;
var<private> ftmAx: vec2f;
var<private> ftmTw: f32;

fn ftmNear(id: i32, fp: f32) -> f32 {
  let G = ftG(0); let r = ftQ().z;
  return saturate(G.x) * (1.0 - smoothstep(0.0012 * r, 0.004 * r, fp)) * saturate(1.0 + ftK(16));
}
fn ftmPick(id: i32, q: vec2f, fp: f32, mort: f32) {
  var a: FtS;
  if (mort > 0.5) { a = ftTile(FT_masonryMortar, q, fp); }
  else {
    let f = ftmFpQ(fp); let o = ftmAx * (0.25 * ftmTw);
    a = ftSample(id, q - o, f);
    if (ftmTw > 0.0) { a = ftmMix(a, ftSample(id, q + o, f), 0.5 * ftmTw); }
  }
  ftmS = a; ftmK = a.k * saturate(1.0 + ftK(16));
  let r = ftQ().z;
  ftmCut = saturate(ftmK) * (1.0 - smoothstep(0.0015 * r, 0.004 * r, fp));
  let x = a.rough / max(a.k, 1e-3) * 6.0; ftmRank = clamp(1.0 / (1.0 + exp(-x)), 0.04, 0.96);
}

fn ftmRe(c: f32, w: f32, keep: f32) -> f32 {
  let t = 0.5 + (ftmRank - 0.5) * 0.8;
  let hard = smoothstep(t - w, t + w, c);
  return mix(c, mix(hard, c, keep), ftmCut);
}
fn ftmJit(a: f32) -> f32 { return (ftmRank - 0.5) * a * ftmCut; }
`;

const QUAL = /* wgsl */ `
fn ftmFpQ(fp: f32) -> f32 { let b = max(ftG(0).y, 0.0); return fp * exp2(-b * smoothstep(0.0015, 0.005, fp)); }

fn ftmTwo(dx: vec2f, dy: vec2f) -> f32 {
  let a = length(dx); let b = length(dy); return ftQ().y * smoothstep(1.5, 3.0, max(a, b) / max(min(a, b), 1e-7));
}
fn ftmAxis(dx: vec2f, dy: vec2f) -> vec2f { return select(dy, dx, dot(dx, dx) > dot(dy, dy)); }
fn ftmMix(a: FtS, b: FtS, w: f32) -> FtS {
  var o = a; let t = w * saturate(b.k * 2.0);
  o.color = mix(a.color, b.color, t); o.rough = mix(a.rough, b.rough, t); o.slope = mix(a.slope, b.slope, t);
  o.cavity = mix(a.cavity, b.cavity, t); o.extra = mix(a.extra, b.extra, t);
  return o;
}
`;

const GAIN_AT = 'gInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);';
const litGain = (code) => {
  const keep =
    (code.includes('botHam = am;') ? ' botHcol = col; botHam = am;' : '') +
    (code.includes('spdAm = am;') ? ' spdCol = col; spdAm = am;' : '');
  return (
    code
      .replaceAll(
        GAIN_AT,
        `{ let fg0 = 1.0 + ftmGain; col *= fg0; am.ind *= fg0; am.sp *= 1.0 + ftmSpec;${keep} }\n` + GAIN_AT,
      )
      .replace(
        /\bfn materialSurface\s*\([^)]*\)\s*->\s*Surface\s*\{/,
        (m) => m + ' ftmGain = vec3f(0.0); ftmSpec = vec3f(0.0);',
      ) + '\nvar<private> ftmGain: vec3f;\nvar<private> ftmSpec: vec3f;\n'
  );
};

const recut = (H, c, name, f, pre = '') => {
  const a = `let ${name} = `,
    i = c.indexOf(a + pre);
  if (i < 0) {
    H.miss.push(a + pre);
    return c;
  }
  const j = c.indexOf(';', i);
  return `${c.slice(0, i)}${a}${f.replace('$', () => `(${c.slice(i + a.length, j)})`)}${c.slice(j)}`;
};

const WALL_HELP = /* wgsl */ `
var<private> ftmMoss: f32;
var<private> ftmM0: f32;
var<private> ftmV0: f32;
var<private> ftmAx: vec2f;
var<private> ftmTw: f32;

fn ftmWall(q: vec2f, fp: f32, mort: f32, amt: f32) -> FtS {
  var a: FtS;
  var g = 1.0; let far = smoothstep(0.001, 0.003, fp);
  if (mort > 0.5) { a = ftTile(FT_masonryMortar, q, fp); a.color *= mix(1.0, a.cavity * 1.02, a.k); }
  else {
    let f = ftmFpQ(fp); let o = ftmAx * (0.25 * ftmTw);
    a = ftSample(FT_masonryWall, q - o, f);
    if (ftmTw > 0.0) { a = ftmMix(a, ftSample(FT_masonryWall, q + o, f), 0.5 * ftmTw); }
    g = mix(2.4, 5.0, far) * amt * (1.0 + ftK(18));
  }
  let k = a.k * saturate(1.0 + ftK(16)) * (1.0 - saturate(ftmMoss));
  let w = k / max(a.k, 1e-3);
  let dv = (a.color - 1.0) * w * g;
  a.color = max(1.0 + dv / (1.0 + (max(dv, vec3f(0.0)) * 0.5 + max(-dv, vec3f(0.0)) * 0.6) * (1.0 - far)), vec3f(0.25));
  a.slope *= (1.0 + ftK(17)) * w * amt;
  a.rough = select(a.rough / 0.48, 0.0, mort > 0.5) * w * amt;
  a.cavity = select(saturate((1.0 - (1.0 - a.cavity) / max(a.k, 1e-3) - 0.5) * 2.0), 0.0, mort > 0.5) * k * amt * mix(0.6, 1.0, far);
  a.extra *= w; a.k = k;
  return a;
}
fn ftmLook(dx: vec2f, dy: vec2f) { ftmTw = ftmTwo(dx, dy); ftmAx = ftmAxis(dx, dy); }

fn ftmLit(g: vec2f, L: vec2f) -> f32 { return exp2(clamp(-dot(g, L) * 2.6 / (1.0 + 0.5 * length(g)), -1.2, 1.0)); }
`;
const mossOnly = (H, c) => {
  c = afterStmt(H, c, 'let gr = max(srfNaveStoneCov(', 'ftmMoss = saturate(gr * k1);', true);
  return afterStmt(H, c, 'let mk = (1.0 - 0.7 * nbMoss)', 'ftmMoss = max(ftmMoss, mk);');
};

const WALLK = {
  FTM_SLG: '0.25',
  FTM_SL: '1.0',
  FTM_OWN: '0.9',
  FTM_UP: '0.6',
  FTM_TILT: '0.4',
  FTM_JOINT: '0.45',
  FTM_SAT: '0.8',
};

function patchWall(H, code) {
  const M = H.fns(code);
  let main = null;
  for (const F of M.values()) if (F.body.includes('var s = srfNaveBrickGeoPrev(')) main = F.name;
  if (!main) return code;
  code = inFn(H, code, 'srfNaveBrickGeoPrev', (c) =>
    afterStmt(H, mossOnly(H, c), 'let mortar = select(mortar0,', 'ftmM0 = mortar;'),
  );
  code = inFn(H, code, main, (c) => {
    const plain = (at, amt) =>
      `{ let fa = ftmWall(${at}, ftFoot(srfNaveBrickGeoDx, srfNaveBrickGeoDy), ftmM0, ${amt});
      if (fa.k > 0.0) { let fl = ftmLit(fa.slope, vec2f(0.45, 0.7)) * (1.0 + (FTM_END + ftK(19)) * fa.k);
        let tn2 = srfNaveBrickGeoTone;
        let fv = exp2(((tn2.x - 0.5) * 0.8 - 0.4 * step(0.84, tn2.y) + 0.06 + (tn2.w - 0.5) * 0.8) * 1.6 * (1.0 + ftK(18)) * fa.cavity);
        srfNaveBrickGeoTint *= fa.color * fv; srfNaveBrickGeoInd *= fl;
        srfNaveBrickGeoSun *= fl * fv * dot(fa.color, vec3f(0.3, 0.6, 0.1));
}
}`.replace('FTM_END', '-0.05');
    const ret = plain('si.uv + vec2f(round((si.wp.z + 5.45) / 0.455) * 0.455, 0.0)', '0.3');
    const end = (at) => plain(`${at} + vec2f(${END_SHIFT.toFixed(4)}, 0.0)`, '0.5');
    if (c.includes('fxGeoPost(')) {
      c = H.sub(c, /if \(ret\) \{\s*return s;\s*\}/, `if (ret) { ${ret} return s; }`);
      c = H.sub(
        c,
        /if \(sheet\) \{\s*return (fxGeoPost\([^;]*\));/,
        (_, call) => `if (sheet) { s = ${call}; ${end('fxGeo.q')} return s;`,
      );
    } else {
      c = H.sub(c, /return (srfNaveBrickGeoPrev\(si\));/, (_, call) => `{ let fs = ${call}; ${ret} return fs; }`, true);
      c = H.sub(
        c,
        /return (srfNaveBrickGeoEnd\([^;]*\));/,
        (_, call) => `{ let fs = ${call}; ${end('si.uv')} return fs; }`,
        true,
      );
    }
    c = H.after(
      c,
      'let bk = select(1.0, 0.3, side);',
      `ftmLook(srfNaveBrickGeoDx, srfNaveBrickGeoDy); var fq = q; if (side) { fq = q - gVary.xy * (si.extra.x + 0.02); }
      let fa = ftmWall(fq, ftFoot(srfNaveBrickGeoDx, srfNaveBrickGeoDy), gVary.z, select(1.0, mix(0.35, 0.8, smoothstep(0.001, 0.003, ftFoot(srfNaveBrickGeoDx, srfNaveBrickGeoDy))), side)); let fg = fa.slope;`,
    );
    c = H.sub(
      c,
      's.n = normalize(T * (gn.x + bump.x * bk) + B * (gn.y + bump.y * bk) + N * max(gn.z, 0.2));',
      's.n = normalize(T * (gn.x + bump.x * bk - fg.x * 0.6) + B * (gn.y + bump.y * bk - fg.y * 0.6) + N * max(gn.z, 0.2));',
    );
    return H.before(
      c,
      's.ao = mix(s.ao, si.col.a,',
      `if (fa.k > 0.0) {
      let ffp = ftFoot(srfNaveBrickGeoDx, srfNaveBrickGeoDy);
      let ffar = smoothstep(0.001, 0.003, ffp);
      let fsl = smoothstep(1.3, 2.4, max(la, lb) / max(min(la, lb), 1e-6)) * smoothstep(0.0025, 0.0045, ffp);
      let ft = 1.0 + (mix(0.1, FTM_WALL + 0.06 * far, ffar) + ftK(19)) * fa.k;
      let fv = exp2(clamp(vary + 0.35 * (stops - occ), -1.2, 1.2) * mix(2.0, FTM_WIDE, ffar) * (1.0 + ftK(18)) * fa.cavity);
      let ftn = dot(fa.color, vec3f(0.3, 0.6, 0.1)); let fx = clamp(log2(max(ftn, 0.25)), -1.0, 0.8) * ffar;
      if (fsl > 0.0) {
        let fown = clamp(((tn.x - 0.5) * 0.55 - 0.35 * dark + 0.06 + (tn.w - 0.5) * 0.8) * 2.8, -1.2, 1.2) * on;
        let fcl = clamp(fa.rough * 1.4, -1.0, 1.0);
        let fup = (o.l.y / 0.075 - 0.5) * face * select(1.0, 0.0, side) * (0.5 + tn.x);
        let ftilt = clamp((stops - occ) * 3.0, -1.0, 1.0);
        let fjoint = select(mort, 1.0, side);
        let fk2 = fsl * (1.0 + ftK(18));
        let fst = clamp((fcl * FTM_SL + (fown * FTM_OWN + fup * FTM_UP + ftilt * FTM_TILT - fjoint * FTM_JOINT) * fa.k) * fk2, -2.2, 0.4) + FTM_SLG * fa.k * fsl;
        let fred = clamp(-(fcl + 0.5 * fown), -1.2, 1.2) * fsl * FTM_SAT;
        ftmGain = exp2(vec3f(fst) + vec3f(0.25, -0.1, -0.4) * fred) - 1.0;
        ftmSpec = vec3f(exp2(fst * 1.2) - 1.0);
      }
      srfNaveBrickGeoTint *= fa.color;
      let fsh = 0.45 + 0.3 * ftQ().y * (1.0 - ffar);
      srfNaveBrickGeoSun *= ftn * exp2(fx * 0.3) * (1.0 + clamp(-dot(fg, l.xy) / max(l.z, 0.3) * 1.6, -0.6, 0.8)) * (1.0 - fsh * fa.extra) * ft * fv;
      srfNaveBrickGeoInd *= ftmLit(fg, key.xy) * ft * fv * exp2(fx * 1.0);
    }`
        .replace('FTM_WALL', '0.21')
        .replace('FTM_WIDE', '2.6')
        .replace(/FTM_[A-Z]+/g, (k) => WALLK[k]),
    );
  });
  return litGain(code + QUAL + WALL_HELP);
}

function patchBond(H, code) {
  let name = null;
  for (const F of H.fns(code).values()) if (F.body.includes('let nbW = srfNaveStoneWall(')) name = F.name;
  if (!name) return code;
  code = inFn(H, code, name, (c) => {
    c = afterStmt(H, mossOnly(H, c), 'let mortar = max(', 'ftmM0 = mortar;');
    c = afterStmt(
      H,
      c,
      'let r2 = hash12(id * 1.7 + 9.2);',
      'ftmV0 = (r1 - 0.5) * 0.8 - 0.4 * step(0.86, r2) + 0.056;',
      true,
    );
    return H.before(
      c,
      's.albedo = alb;',
      `let ffp = ftFoot(dpdx(uv), dpdy(uv));
if (abs(si.n.y) < 0.7) {
  let fa = ftmWall(uv + vec2f(select(0.0, ${END_SHIFT.toFixed(4)}, wp.z < -9.25 && abs(si.n.x) <= abs(si.n.z)), 0.0), ffp, ftmM0, 1.0);
  if (fa.k > 0.0) {
    alb *= fa.color * ftmLit(fa.slope, vec2f(0.12, 0.8)) * exp2(ftmV0 * 1.6 * (1.0 + ftK(18)) * fa.cavity) * (1.0 + (0.16 + ftK(19)) * fa.k);
    n = bsBumpW(n, si.n, fa.slope);
  }
}`,
    );
  });
  return code + QUAL + WALL_HELP;
}

function patchPaver(H, code) {
  code = H.before(code, 'let fdamp = W4.x', 'ftmMoss = max(ftmMoss, mk);', true);
  code = afterStmt(H, code, 'let gk = saturate(grow * H)', 'ftmMoss = max(ftmMoss, gk);', true);
  code = afterStmt(H, code, 'let moss = smoothstep(0.1, 0.4 + fp * 10.0, mv)', 'ftmMoss = max(ftmMoss, moss);', true);
  code = afterStmt(H, code, 'cov = saturate((M3.y * 1.25', 'ftmMoss = max(ftmMoss, cov * 0.7);', true);
  code = H.sub(
    code,
    'let kd = kD * (1.0 - 0.6 * pool);',
    'let kd = kD * (1.0 - 0.6 * pool) * (1.0 - 0.35 * ftmOld);',
    true,
  );
  code = H.sub(code, 'let gw = transpose(toL) * sl;', 'let gw = transpose(toL) * sl * (1.0 - 0.4 * ftmOld);', true);
  code = H.sub(code, 'srfAdd(&s, max(sh * 0.6 * dry', 'srfAdd(&s, max(sh * 0.6 * (1.0 - 0.7 * ftmOld) * dry', true);
  code = H.sub(
    code,
    'let g = k * near * (1.0 - 0.5 * worn) * (1.0 - pool);',
    'let g = k * near * (1.0 - 0.5 * worn) * (1.0 - pool) * (1.0 - 0.4 * ftmOld);',
    true,
  );
  code = afterStmt(
    H,
    code,
    'let fp = length(fwidth(si.wp.xz));',
    'let ftmDx = dpdx(si.wp.xz); let ftmDy = dpdy(si.wp.xz); ftmFp = ftFoot(ftmDx, ftmDy); ftmOld = ftmNear(FT_masonryPave, ftmFp); ftmTw = ftmTwo(ftmDx, ftmDy); ftmAx = srfNaveBrickPGrid(ftmAxis(ftmDx, ftmDy)) - srfNaveBrickPGrid(vec2f(0.0));',
  );
  code = H.before(
    code,
    'let s = srfNaveBrickPPrev(q);',
    `if (${code.includes('fxSkip') ? '!fxSkip && ' : ''}fp > 0.0 && !held) {
      var gq = u.id * srfNaveBrickPU + srfNaveBrickPSw(clamp(l, vec2f(0.001), vec2f(2.0, 1.0) * srfNaveBrickPU - 0.001), u.dir);
      if (isFill) { gq = si.wp.xz; }
      ftmPick(FT_masonryPave, gq, ftmFp, select(0.0, 1.0, isFill));
}`,
  );
  code = H.sub(code, '(walkK - 0.3) * 0.3);', '(walkK - 0.3) * 0.3 + ftmJit(0.12));');
  code = H.sub(
    code,
    'let soilP = smoothstep(0.02, 0.25,',
    'let soilP = smoothstep(mix(0.02, 0.07, ftmCut), mix(0.25, 0.2, ftmCut), ftmJit(-0.14) +',
  );
  code = H.sub(
    code,
    '((cm.r - 0.5) * 1.5 + (cm.g - 0.5) * 1.0) * amt * dryK',
    '((cm.r - 0.5) * 1.5 + (cm.g - 0.5) * 1.0) * amt * dryK * (1.0 - 0.3 * ftmOld)',
  );
  code = recut(H, code, 'bloom', 'ftmRe($, 0.1, 0.4)', 'smoothstep(0.55, 0.8, M.g');
  code = H.sub(
    code,
    '(1.0 - smoothstep(bite * 0.8, bite + fp, cn + (H.z - 0.5) * 0.04))',
    '(1.0 - smoothstep(mix(bite * 0.8, bite * 0.9 - fp, ftmCut), mix(bite, bite * 0.9, ftmCut) + fp, cn + (H.z - 0.5) * 0.04 * (1.0 - 0.6 * ftmCut) + ftmJit(0.03)))',
  );
  code = recut(H, code, 'soil', 'ftmRe($, 0.08, 0.15)', 'smoothstep(0.7, 0.85 + fp * 5.0');
  code = H.sub(
    code,
    'c *= 1.0 - 0.25 * cav * min(kR, 1.0) * dry;',
    'c *= 1.0 - 0.25 * cav * min(kR, 1.0) * dry * (1.0 - 0.6 * ftmOld);',
  );
  code = inFn(H, code, 'srfNaveBrickPShade', (c) => {
    c = H.sub(
      c,
      '(1.0 - smoothstep(-jw, jw + 0.004, e))',
      '(1.0 - smoothstep(-jw, jw + 0.004 * (1.0 - ftmCut), e + ftmJit(0.008)))',
    );
    const i = c.lastIndexOf('return s;');
    return (
      c.slice(0, i) +
      `{
      let fk = ftmK * (1.0 - ftmMoss) * (1.0 - 0.4 * under) * (1.0 - 0.7 * side);
      if (fk > 0.0) {
        let g = ftmS.slope * 1.5 * (1.0 + ftK(17)) * fk / max(ftmK, 1e-3);
        let w = select(srfNaveBrickPWorld(g), g, isFill) * (1.0 - side);
        let ffar = smoothstep(0.0012, 0.003, ftmFp);
        let amp = select(mix(2.8, 4.6, ffar) * (1.0 + ftK(18)), 1.0, isFill);
        let fc = max(1.0 + (ftmS.color - 1.0) * fk * amp, vec3f(0.25));
        let ftn = clamp(dot(fc, vec3f(0.3, 0.6, 0.1)) - 1.0, -0.6, 1.0);
        s.albedo *= fc * (1.0 + (FTM_PAV * mix(0.3, 1.0, ffar) + ftK(20)) * fk);
        s.n = normalize(s.n - vec3f(w.x, 0.0, w.y));
        let fr2 = -ftmS.rough * 0.15;
        s.roughness = clamp(s.roughness + fr2 * fk, 0.2, 1.0);
        let cv = mix(1.0, ftmS.cavity * 1.03, fk);
        let fi = clamp(dot(-w, key) * 2.0, -0.4, 0.4);
        s.albedo *= 1.0 + 0.5 * fi;
        ftAdd(&s, ftmS.extra * (0.6 + 0.3 * ftQ().y * (1.0 - ffar)) * fk * (1.0 - side), (1.0 + 0.6 * fi) * cv - 1.0 + ftn * 0.5, clamp(-fr2 * 2.0, -0.3, 0.3) * fk + ftn * 0.8);
      } }
    `.replace('FTM_PAV', 'vec3f(-0.1, -0.07, 0.0)') +
      c.slice(i)
    );
  });
  return code + QUAL + HELP + 'var<private> ftmOld: f32; var<private> ftmFp: f32;\n';
}

const CAN_HELP = /* wgsl */ `
${canFrame}
fn ftmCan(s: ptr<function, Surface>, si: SurfaceIn) {
  let r = si.wp - ftmCanO;
  if (dot(r.xz, r.xz) > 0.4 || r.y > 0.4 || r.y < -0.01) { return; }
  let Z = vec2f(-ftmCanX.y, ftmCanX.x);
  let l = vec3f(dot(r.xz, ftmCanX), r.y, dot(r.xz, Z));
  let e = vec2f(l.x / 1.35, l.z); let rad = length(e);
  let ang = atan2(e.y, e.x);
  let A = ftSample(FT_masonryCan, vec2f(0.5 + ang * ${CAN.r}, 0.1 + clamp(l.y, 0.0, 0.3)), 0.001);
  let k = A.k * saturate(1.0 + ftK(21));
  if (k <= 0.0) { return; }
  let m = A.color * (0.5 / max(A.k, 1e-3));
  let n0 = si.n; let nl = vec3f(dot(n0.xz, ftmCanX), n0.y, dot(n0.xz, Z));
  let outw = dot(normalize(nl.xz + 1e-5), normalize(vec2f(l.x / 1.8, l.z) + 1e-5));
  let body = (1.0 - smoothstep(0.108, 0.118, rad)) * (1.0 - smoothstep(0.238, 0.25, l.y)) * smoothstep(0.2, 0.5, outw);
  let handle = max(smoothstep(0.25, 0.27, l.y) * step(l.x, 0.1), 1.0 - smoothstep(-0.15, -0.14, l.x));
  let spout = smoothstep(0.13, 0.16, l.x) * (1.0 - body);
  let hood = smoothstep(0.228, 0.236, l.y) * (1.0 - smoothstep(0.1, 0.11, rad)) * step(0.5, n0.y);
  var alb = (*s).albedo; var rough = (*s).roughness;
  let lum = dot(alb, vec3f(0.3, 0.6, 0.1));
  //
  let far = smoothstep(1.4, 3.4, length(si.wp - F.camPos.xyz)); let ease = mix(0.5, 1.0, far);
  let tin = mix(vec3f(0.12, 0.12, 0.115), vec3f(0.26, 0.26, 0.25), far);
  let cq = vec2f(ang * 0.1, l.y);
  let grit = (tnoise(cq * vec2f(160.0, 420.0)) + tnoise(cq * 700.0) - 1.0) * (1.0 - far);
  let ww = mix(0.12, 0.33, far);
  let cut = smoothstep(0.5 - ww, 0.5 + ww, m.r + grit * 0.9 * step(0.02, m.r)) * mix(0.75 + 0.5 * grit, 1.0, far);
  let st = A.extra / max(A.k, 1e-3) - 0.5;
  //
  let gq = vec2f((l.x + 0.05) / 0.06, (l.y - 0.15) / 0.05); let grip = handle * max(exp(-gq.x * gq.x) * step(0.3, l.y), exp(-gq.y * gq.y));
  let worn = saturate((cut * body + grip * 0.8 + spout * smoothstep(0.1, 0.3, st + (l.x - 0.3)) * 0.6) * k);
  let fade = saturate((m.g * body + hood * 0.7 + spout * 0.3 * saturate(n0.y)) * k);
  let mud = saturate(m.b * max(body, spout * 0.6) * k);
  let rust = saturate(A.rough / 0.48 * body * k);
  let kk = saturate(k);
  alb = mix(alb, mix(alb, vec3f(lum), 0.45) * 1.6 + 0.01, fade * 0.8);
  alb = mix(alb, vec3f(0.11, 0.05, 0.025), rust * 0.8);
  alb = mix(alb, tin, worn * mix(0.6, 0.85, far));
  alb = mix(alb, vec3f(0.04, 0.03, 0.02), mud * 0.85);
  rough = mix(rough, 0.75, max(fade, max(mud, rust)) * 0.8);
  rough = mix(rough, 0.35, worn);
  //
  let t = normalize(vec2f(-e.y * 1.35, e.x) + 1e-5);
  let tw = ftmCanX * t.x + Z * t.y;
  let g = A.slope * body * 1.4 * kk * mix(0.4, 1.0, far);
  (*s).n = normalize((*s).n - vec3f(tw.x, 0.0, tw.y) * g.x - vec3f(0.0, g.y, 0.0));
  (*s).albedo = alb; (*s).roughness = rough;
  (*s).metalness = max((*s).metalness, worn * mix(0.2, 0.4, far));
  //
  let dl = clamp(-g.y * 1.8 + g.x * 0.5, -0.9, 0.9);
  let tone = ((-0.35) * kk + (fade * 0.7 + worn * 0.8 - mud * 1.0 - rust * 0.3)) * ease + dl;
  ftmGain = exp2(tone) * mix(vec3f(1.0), vec3f(0.85, 1.04, 1.0), kk) - 1.0;
  ftmSpec = vec3f(exp2(((-0.35) * kk + worn * 1.0 - (fade + mud + rust) * 1.0) * ease + dl) - 1.0);
}
`;

function patchIron(H, code) {
  const at = 's = srfNaveIronPrev(si);';
  return code.includes(at) ? litGain(H.after(code, at, 'if (f.fp > 0.0) { ftmCan(&s, si); }') + CAN_HELP) : code;
}

function wallSamples(objs, cell, keep) {
  const seen = new Map();
  for (const o of objs) {
    const g = o.geometry,
      P = g.position,
      N = g.normal,
      I = g.index,
      U = g.uv;
    for (let t = 0; t < I.length; t += 3) {
      const i0 = I[t],
        i1 = I[t + 1],
        i2 = I[t + 2];
      if (keep && !keep(g, i0)) continue;
      const nx = Math.abs(N[i0 * 3]),
        ny = Math.abs(N[i0 * 3 + 1]),
        nz = Math.abs(N[i0 * 3 + 2]);
      if (ny > 0.7) continue;
      const A = [P[i0 * 3], P[i0 * 3 + 1], P[i0 * 3 + 2]],
        B = [P[i1 * 3], P[i1 * 3 + 1], P[i1 * 3 + 2]],
        C = [P[i2 * 3], P[i2 * 3 + 1], P[i2 * 3 + 2]];
      const len = Math.max(
        Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]),
        Math.hypot(C[0] - A[0], C[1] - A[1], C[2] - A[2]),
        Math.hypot(C[0] - B[0], C[1] - B[1], C[2] - B[2]),
      );
      const n = Math.min(200, Math.ceil(len / (cell * 0.5)));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const a = n ? i / n : 0,
            b = n ? j / n : 0;
          const x = A[0] + (B[0] - A[0]) * a + (C[0] - A[0]) * b,
            y = A[1] + (B[1] - A[1]) * a + (C[1] - A[1]) * b,
            z = A[2] + (B[2] - A[2]) * a + (C[2] - A[2]) * b;
          if (y > 6) continue;
          const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
          if (seen.has(key)) continue;
          let u = nx > nz ? z : x,
            v = y;
          if (keep) {
            u = U[i0 * 2] + (U[i1 * 2] - U[i0 * 2]) * a + (U[i2 * 2] - U[i0 * 2]) * b;
            v = U[i0 * 2 + 1] + (U[i1 * 2 + 1] - U[i0 * 2 + 1]) * a + (U[i2 * 2 + 1] - U[i0 * 2 + 1]) * b;
          }
          seen.set(key, [x, y, z, u, v, cell * 0.4]);
        }
    }
  }
  return Float32Array.from([...seen.values()].flat());
}

const TEX = 0.0002;

export default {
  name: 'masonry',
  gens: [
    {
      name: 'masonryBrick',
      wgsl: brick(
        [0.957, 0.955, 0.956].map((v) => v.toFixed(3)),
        [0.972, 0.979, 0.986].map((v) => v.toFixed(3)),
      ),
      slope: 2.0,
      gain: 1.0,
      cav: 0.4,
      cavR: 0.004,
      fourth: 'shadow',
      cost: 1.5,
      base: [0.16, 0.075, 0.05],
      maps: [wallTable()],
    },
    {
      name: 'masonryMortar',
      wgsl: mortar('vec3f(1.02, 1.035, 1.045)'),
      slope: 2.0,
      cav: 0.5,
      cavR: 0.003,
      base: [0.15, 0.14, 0.12],
    },
    { name: 'masonryAge', wgsl: age, slope: 1.5, gain: 1.0, cav: 0.0, cost: 0.5, base: [0.3, 0.3, 0.3] },
  ],
  charts: [
    {
      name: 'masonryWall',
      gen: 'masonryBrick',
      part: 0,
      texel: TEX,
      levels: 7,
      win: [10, 10, 10, 12, 12, 14, 12],
      bias: 0.0,
      budget: 320,
      sun: [SUN[2], SUN[1], SUN[0]],
    },
    {
      name: 'masonryPave',
      gen: 'masonryBrick',
      part: 2,
      texel: TEX,
      levels: 7,
      win: [10, 10, 10, 10, 12, 12, 10],
      bias: 0.0,
      budget: 320,
      sun: [(SUN[0] + SUN[2]) * CS, (SUN[2] - SUN[0]) * CS, SUN[1]],
    },
    { name: 'masonryCan', gen: 'masonryAge', texel: 0.0015, levels: 1, win: 8, whole: [0.9, 0.45] },
    { name: 'masonryMortar', gen: 'masonryMortar', tile: 0.3, levels: 4 },
  ],
  patch(code, H) {
    if (code.includes('fn srfNaveIronColumn(')) return patchIron(H, code);
    if (code.includes('srfNaveBrickGeoInd = exp2(')) return patchWall(H, code);
    if (code.includes('fn srfNaveBrickPShade(')) return patchPaver(H, code);
    if (code.includes('let nbW = srfNaveStoneWall(') && !code.includes('srfNaveBrickGeo')) return patchBond(H, code);
    return code;
  },
  async setup({ r, S, pointsOf, sun }) {
    if (sun) {
      S.chart('masonryWall').sun = [sun[2], sun[1], sun[0]];
      S.chart('masonryPave').sun = [(sun[0] + sun[2]) * CS, (sun[2] - sun[0]) * CS, sun[1]];
    }
    const cc = S.chart('masonryCan');
    cc.pts = Float32Array.from([CAN.x, CAN.y + 0.15, CAN.z, 0.5]);
    cc.scale = 1;
    const objs = r.objects.filter((o) => o.geometry?.position && o.geometry.index);
    const pav = objs.find((o) => o.material?.name === 'nave_brick_paver');
    const pc = S.chart('masonryPave');
    if (pav) {
      const P = pav.geometry.position,
        E = pav.geometry.extra,
        U = pav.geometry.uv,
        occ = new Map(),
        T = new Uint8Array(128 * 128 * 4),
        cell = 0.15;
      for (let i = 0; i < P.length / 3; i++) {
        const x = P[i * 3] - OX,
          z = P[i * 3 + 2] - OZ;
        const ia = Math.floor(((x + z) * CS) / cell),
          ib = Math.floor(((z - x) * CS) / cell),
          key = ia * 1000 + ib;
        if (!occ.has(key)) {
          const a = (ia + 0.5) * cell,
            b = (ib + 0.5) * cell;
          occ.set(key, [OX + (a - b) * CS, -0.01, OZ + (a + b) * CS, a, b, 0.08]);
        }
        const cd = Math.floor((U[i * 2] - 100) * 0.5 + 0.01),
          ci = Math.floor(cd / 128),
          cj = cd - ci * 128;
        if (ci >= 0 && ci < 128 && U[i * 2 + 1] < 1.5) {
          const k = (cj * 128 + ci) * 4,
            cut = Math.min(1, Math.max(0, U[i * 2] - 100 - cd * 2));
          T[k] = Math.min(255, E[i * 4] * 255);
          T[k + 1] = Math.max(T[k + 1], cut * 255);
          T[k + 3] = 255;
        }
      }
      pc.samples = Float32Array.from([...occ.values()].flat());
      S.setInput('masonryBrick', { maps: [wallTable(), { data: T, width: 128, height: 128 }] });
      S.invalidate('masonryBrick');
    } else pc.on = 0;
    const geo = objs.filter((o) => o.material?.name === 'nave_brick_geo');
    const plain = objs.filter((o) => o.material?.name === 'brick' && !/far|back|old/.test(o.name || ''));
    const mode = (g, i) => Math.floor((g.wind[i * 4 + 2] + 0.5) / 8);
    const parts = [
      wallSamples(geo, 0.25, (g, i) => mode(g, i) !== 3 && mode(g, i) !== 1 && mode(g, i) !== 2),
      wallSamples(geo, 0.25, (g, i) => mode(g, i) === 3),
      wallSamples(plain, 0.25),
      wallSamples(geo, 0.25, (g, i) => mode(g, i) === 2),
    ];
    for (let i = 0; i < parts[3].length; i += 6) parts[3][i + 3] += END_SHIFT;
    const P2 = parts[2];
    for (let i = 0; i < P2.length; i += 6) if (P2[i + 2] < -9.25 && P2[i + 3] === P2[i]) P2[i + 3] += END_SHIFT;
    const R2 = parts[1];
    for (let i = 0; i < R2.length; i += 6) R2[i + 3] += Math.round((R2[i + 2] + 5.45) / 0.455) * 0.455;
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      all.set(p, o);
      o += p.length;
    }
    S.chart('masonryWall').samples = all;
    S.chart('masonryMortar').pts = pointsOf(
      (o) => /brick/.test(o.material?.name || '') && !/far|back|old/.test(o.name || ''),
      1.0,
    );
  },
};
