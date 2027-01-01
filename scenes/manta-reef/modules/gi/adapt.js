export const RV = {
  fishAlb: 0.68,
  reefAlb: 0.72,
  fishF0: 0.68,
  reefF0: 0.5,
  fishK: 4.5,
  fishLow: 2.0,
  fishBlur: 0.35,
  fishPeak: 0.6,
  fishVert: 1.0,
  fishLowV: 1.0,
  fishCurve: 0.3,
  fishBelly: 0.8,
  fishBack: 0.6,
  fishGraze: 0.9,
  fishLean: 0.08,
  fishRough: 0.55,
  fishSpec: 0.35,
  fishGlint: 0.4,
  fishSheen: 0.12,
  fishSoft: 0.4,
  fishSun: 0.6,
  fishHue: 0.4,
  fishOcc: 0.6,
  fishVar: 0.75,
  fishUp: 0.5,
  fishGam: 1.22,
  fishMid: 0.21,
  fishCeil: 0.38,
  surgeAlb: 1.35,
  surgeTrans: 1.0,
  surgeScat: 0.4,
  surgeOcc: 1.3,
  surgeLo: 0.3,
  surgeSelf: 2.0,
  surgeDir: 0.7,
  surgeMass: 0.9,
  surgeRelief: 1.2,
  growAlb: 1.0,
  growTrans: 0.7,
  softAlb: 1.0,
  softTrans: 0.9,
  fanAlb: 1.0,
  growBack: 0.7,
  growSplit: 0.2,
  growDeep: 0.5,
  growTint: 0.3,
  growFuzz: 0.6,
  occ: 1.1,
  sunOcc: 0.3,
};

const knobWGSL = () =>
  Object.entries(RV)
    .map(([k, v]) => `const RV_${k}: f32 = ${Number(v).toFixed(4)};`)
    .join('\n') + '\n';

const COMMON = () =>
  knobWGSL() +
  `
//
struct RVL { g: GI, k: vec3f };
fn rvAt(p: vec3f, n: vec3f) -> RVL {
  let g = giAt(p); let e = giEval(g, n);
  return RVL(g, clamp((giLive(p, n, e) + 1e-4) / (e + 1e-4), vec3f(0.0), vec3f(4.0)));
}
fn rvE(l: RVL, n: vec3f) -> vec3f { return giEval(l.g, n) * clamp(l.k, vec3f(0.0), vec3f(4.0)); }
fn rvN(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); return select(f, v * inverseSqrt(max(l, 1e-20)), l > 1e-10); }
fn rvHue(c: vec3f) -> vec3f { return c / max(max(c.r, max(c.g, c.b)), 1e-3); }
fn rvCap(c: vec3f, top: f32) -> vec3f { let m = max(c.r, max(c.g, c.b)); return c * min(1.0, top / max(m, 1e-4)); }
//
fn rvSat(c: vec3f, k: f32) -> vec3f { let l = max(luminance(c), 1e-5); let o = pow(max(c / l, vec3f(1e-3)), vec3f(k)); return o * (l / max(luminance(o), 1e-5)); }
//
fn rvWrap(nl: f32, w: f32) -> f32 { return max((nl + w) / ((1.0 + w) * (1.0 + w)), 0.0); }
//
fn rvFwd(ct: f32, g: f32) -> f32 { let h = max(1.0 + g * g - 2.0 * g * ct, 0.01); return min((1.0 - g * g) / (h * sqrt(h)), 5.0); }
//
//
fn rvDeep(a: f32, alb: vec3f) -> vec3f { return a * rvSat(max(alb, vec3f(1e-3)) / max(luminance(alb), 1e-3), RV_growDeep * (1.0 - a)); }
fn rvOcc(ao: f32, alb: vec3f) -> vec3f { return rvDeep(pow(clamp(ao, 0.0, 1.0), RV_occ), alb); }
//
fn rvMicro(occ: vec3f) -> vec3f { return mix(vec3f(1.0), occ, RV_sunOcc); }
//
fn rvThru(alb: vec3f) -> vec3f { return rvSat(alb, 1.0 + RV_growTint); }
`;

const MIRROR = `
fn rvAxis(g: GI) -> vec3f {
  let x = luminance(giEval(g, vec3f(1.0, 0.0, 0.0))) - luminance(giEval(g, vec3f(-1.0, 0.0, 0.0)));
  let y = luminance(giEval(g, vec3f(0.0, 1.0, 0.0))) - luminance(giEval(g, vec3f(0.0, -1.0, 0.0)));
  let z = luminance(giEval(g, vec3f(0.0, 0.0, 1.0))) - luminance(giEval(g, vec3f(0.0, 0.0, -1.0)));
  return rvN(vec3f(x, y, z), vec3f(0.0, 1.0, 0.0));
}
fn rvVMF(k: f32, c: f32) -> f32 { return 2.0 * k / (1.0 - exp(-2.0 * k)) * exp(k * (c - 1.0)); }
//
fn rvVMFE(k: f32) -> vec2f {
  let e1 = exp(-k); let e2 = e1 * e1;
  return vec2f(k - 1.0 + e1, e1 - (1.0 + k) * e2) * (4.0 / (k * (1.0 - e2)));
}
fn rvRad(l: RVL, ax: vec3f, R: vec3f, rough: f32) -> vec3f {
  let cu = rvE(l, ax); let cd = rvE(l, -ax);
  let eu = max(luminance(cu), 1e-5); let ed = max(luminance(cd), 1e-5);
  let k = clamp(1.0 / (1.0 / RV_fishK + rough * rough * RV_fishBlur), 1.5, 12.0);
  let kb = mix(0.3, RV_fishLow, smoothstep(0.1, 0.6, (eu - ed) / (eu + ed)));
  let v = rvVMFE(k); let u = rvVMFE(kb).yx;
  let det = max(v.x * u.y - v.y * u.x, 1e-3);
  let A = max((eu * u.y - ed * u.x) / det, 0.0);
  let B = max((ed * v.x - eu * v.y) / det, 0.0) * RV_fishUp;
  let c = dot(R, ax);
  //
  let la = A * rvVMF(k, c);
  let top = RV_fishPeak * eu; let over = max(la - top, 0.0);
  let ls = min(la, top) + over / (1.0 + over / top);
  return (cu * (ls / eu) + cd * (B * rvVMF(kb, -c) / ed)) / PI;
}
//
//
fn rvSpec(N: vec3f, V: vec3f, L: vec3f, rough: f32) -> f32 {
  let H = rvN(V + L, N);
  let nl = max(dot(N, L), 0.0); let nv = max(dot(N, V), 0.1);
  let a = max(rough * rough, 0.01);
  let obl = mix(0.05, 1.0, smoothstep(0.4, 0.9, dot(V, H)));
  return min(dGGX(max(dot(N, H), 0.0), a) * vSmith(nv, nl, a) * nl, RV_fishGlint) * (obl * RV_fishSpec);
}
//
//
//
fn rvPlate(N: vec3f, Nv: vec3f, upB: vec3f, fwd: vec3f, vert: f32, h: f32, lean: f32) -> vec3f {
  let mid = smoothstep(0.1, 0.5, dot(N, Nv)) * (1.0 - smoothstep(0.325, 1.38125, abs(h))) * mix(RV_fishLowV, 1.0, smoothstep(-0.5, 0.1, h));
  let Nu = rvN(Nv + fwd * (dot(N, fwd) * RV_fishCurve), Nv);
  return rvN(mix(N, Nu, clamp(vert * RV_fishVert * mid, 0.0, 1.0)) + upB * lean, N);
}
//
fn rvSkin(l: RVL, N: vec3f, ax: vec3f) -> vec3f {
  let e = rvE(l, N);
  let m = 0.25 * (rvE(l, ax) + rvE(l, -ax)) + 0.5 * rvE(l, rvN(N - ax * dot(N, ax), vec3f(1.0, 0.0, 0.0)));
  return mix(e, m, RV_fishSoft);
}
fn rvSilver(silver: f32, h: f32) -> f32 { return silver * mix(RV_fishBelly, 1.0, smoothstep(-0.95, -0.3, h)) * mix(1.0, RV_fishBack, smoothstep(0.3, 0.9, h)); }
//
fn rvOwn(r: f32) -> f32 {
  let x = r * 2.0 - 1.0;
  return exp2(sign(x) * sqrt(abs(x)) * RV_fishVar);
}
//
fn rvOut(c: vec3f) -> vec3f {
  let l = max(luminance(c), 1e-5);
  var o = RV_fishMid * pow(l / RV_fishMid, RV_fishGam);
  let over = max(o - RV_fishCeil, 0.0);
  o = min(o, RV_fishCeil) + over / (1.0 + over / (0.5 * RV_fishCeil));
  return max(c, vec3f(0.0)) * (o / l);
}
fn rvFace(Np: vec3f, V: vec3f) -> vec3f { let d = dot(Np, V); return select(Np, rvN(Np + V * (0.05 - d), V), d < 0.05); }
//
fn rvPackAx(v: vec3f) -> f32 {
  var o = v.xz / (abs(v.x) + abs(v.y) + abs(v.z));
  if (v.y < 0.0) { o = (1.0 - abs(o.yx)) * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)); }
  let q = floor(clamp(o * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 1023.0 + 0.5);
  return q.x + q.y * 1024.0;
}
fn rvUnpackAx(f: f32) -> vec3f {
  let y = floor(f / 1024.0); var o = vec2f(f - y * 1024.0, y) / 1023.0 * 2.0 - 1.0;
  let h = 1.0 - abs(o.x) - abs(o.y);
  if (h < 0.0) { o = (1.0 - abs(o.yx)) * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)); }
  return normalize(vec3f(o.x, h, o.y));
}
`;

class Miss extends Error {}
class Ed {
  constructor(s) {
    this.s = s;
  }
  at(a, from = 0) {
    const i = this.s.indexOf(a, from);
    if (i < 0) throw new Miss(a);
    return i;
  }
  sub(a, b) {
    if (a instanceof RegExp) {
      if (!a.test(this.s)) throw new Miss(String(a));
      this.s = this.s.replace(a, typeof b === 'function' ? b : () => b);
      return this;
    }
    const i = this.at(a);
    if (this.s.indexOf(a, i + a.length) >= 0) throw new Miss('twice: ' + a);
    this.s = this.s.slice(0, i) + b + this.s.slice(i + a.length);
    return this;
  }
  opt(a, b) {
    try {
      this.sub(a, b);
    } catch (e) {
      if (!(e instanceof Miss)) throw e;
    }
    return this;
  }
  cut(a, b, r) {
    const i = this.at(a),
      j = this.at(b, i + a.length);
    this.s = this.s.slice(0, i) + r + this.s.slice(j);
    return this;
  }
  body(name, r) {
    const m = new RegExp(`fn ${name}\\s*\\([^)]*\\)[^{]*\\{`).exec(this.s);
    if (!m) throw new Miss('fn ' + name);
    const i = m.index + m[0].length;
    let j = i,
      d = 1;
    for (; j < this.s.length && d; j++) {
      const c = this.s[j];
      if (c === '{') d++;
      else if (c === '}') d--;
    }
    this.s = this.s.slice(0, i) + '\n' + r + '\n' + this.s.slice(j - 1);
    return this;
  }
  has(a) {
    return this.s.includes(a);
  }
  pre(c) {
    this.s = c + this.s;
    return this;
  }
}

const MARK = '// rv adapted\n';
const RULES = [];
const rule = (re, fn, group) => RULES.push({ re, fn, group });
const log = (globalThis.giReceivers = { done: [], missed: [] });
const find = (label) => RULES.find((r) => r.re.test(label));
function run(r, label, src) {
  const e = new Ed(src);
  try {
    r.fn(e, label);
  } catch (err) {
    log.missed.push(label + ': ' + (err && err.message));
    console.warn('gi receivers: kept ' + label + ' (' + (err && err.message) + ')');
    return null;
  }
  log.done.push(label);
  return MARK + e.s;
}
const hasGI = (shared) => /fn\s+giUnpack3\s*\(/.test(shared || '');
const live = new Set();

export function adaptOther(label, wgsl, desc) {
  if (typeof wgsl !== 'string' || wgsl.startsWith(MARK)) return wgsl;
  const r = find(String(label || ''));
  if (!r || (r.group && !live.has(r.group))) return wgsl;
  return run(r, label, wgsl) ?? wgsl;
}

export function adaptGroup(shared, srcs, later, engine) {
  if (!hasGI(shared)) return srcs;
  const out = {};
  for (const k in srcs) {
    const r = find(k),
      w = r && run(r, k, srcs[k]);
    if (!w) {
      if (later) live.delete(later);
      return srcs;
    }
    out[k] = w;
  }
  if (later) live.add(later);
  if (later && engine && !engine.rvHooked) {
    engine.rvHooked = true;
    const make = engine.createPipeline;
    engine.createPipeline = function (desc) {
      if (desc && desc.perVertex && desc.label === 'growth.stars' && typeof desc.wgsl === 'string') {
        const w = adaptOther(desc.label, desc.wgsl, desc);
        if (w !== desc.wgsl) desc = { ...desc, wgsl: w };
      }
      return make.call(this, desc);
    };
  }
  return out;
}
export const adaptPass = (label, src, shared) => adaptGroup(shared, { [label]: src })[label];

const FISH_CTX = `
fn rvCtx(fl: FishLight) -> LightCtx { return LightCtx(fl.sun.xyz, RVL(giUnpack3(fl.up, fl.dn, fl.veil), fl.gain.xyz), fl.back.xyz); }
fn rvMir(c: LightCtx, R: vec3f, rough: f32) -> vec3f { return rvRad(c.l, c.d, R, rough); }
`;
function fishCommon(e) {
  e.cut(
    'struct LightCtx {',
    '// Surface radiance at p',
    `struct LightCtx { sun: vec3f, l: RVL, d: vec3f };
fn ctxAmb(c: LightCtx, N: vec3f) -> vec3f { return rvE(c.l, N); }
${FISH_CTX}
`,
  );
  e.body('lkApply', '  return max(c, vec3f(0.0));');
  if (e.has('fn waterField(')) e.body('waterField', '  return rvE(lc.l, vec3f(0.0, 1.0, 0.0)) / PI;');
  e.pre(COMMON() + MIRROR);
}

rule(/^fish\.light$/, (e) => {
  fishCommon(e);
  e.sub('let lc = lightCtx(p);', 'let lc = rvAt(p, vec3f(0.0, 1.0, 0.0));');
  e.cut(
    '  let FW = wFishAt(p);',
    '\n}',
    `  fishOut[idx] = FishLight(vec4f(rvAxis(lc.g), sh.x), vec4f(sunIrradiance(p), sh.y), giPack0(lc.g), giPack1(lc.g), vec4f(lc.k, sh.z), giPack2(lc.g));`,
  );
});

const FISH_BODY = `  let nlRaw = dot(Ns, lt.L);
  let diffNL = rvWrap(nlRaw, RV_fishSoft);
  let isFin = part >= PART_CAUDAL;
  let amb = rvSkin(lt.c.l, Ns, lt.c.d);
  let ind = rvOwn(fract(I.anim2.w * 3.71 + 0.37));
  let albF = m.albedo * (RV_reefAlb * ind);
  let E = lt.sun * lt.caus * RV_fishSun;
  //
  let tF = m.trans * select(0.15, 0.4, isFin);
  var col = albF * (E * diffNL + amb) * (1.0 - 0.5 * tF);
  if (tF > 0.0) {
    col += albF * tF * (E * max(-nlRaw, 0.0) * mix(1.0, rvFwd(dot(V, -lt.L), 0.5), 0.3) + ctxAmb(lt.c, -Ns));
  }
  col /= PI;
  //
  let silv = rvSilver(clamp(m.silver + RV_fishSheen * m.sheen, 0.0, 1.0), select(b.h, 0.0, isFin));
  if (silv > 0.001) {
    let sgn = select(-1.0, 1.0, dot(N, sideV) >= 0.0);
    let Nv = sideV * sgn;
    let own = (fract(I.anim2.w * 7.13) - 0.5) * 2.0 * RV_fishLean;
    let Np = rvFace(safeNormalize(rvPlate(N, Nv, upB, fwdV, m.vert, b.h, own) + tilt * 1.1, Ns), V);
    let cosT = clamp(dot(Np, V), 0.0, 1.0);
    var F0 = m.silverF0 * (RV_reefF0 * ind);
    if (m.irid > 0.0) {
      let ir = iridescence(cosT, m.thick + (var_ - 0.5) * 0.05);
      F0 = clamp(mix(F0, F0 * (0.35 + 1.3 * ir), m.irid), vec3f(0.0), vec3f(1.0));
    }
    //
    let F = F0 * mix(RV_fishGraze, 1.0, smoothstep(0.35, 0.85, cosT));
    let a = sqrt(sq(m.rough * m.rough + 0.02) + nVar);
    let rough = max(sqrt(a), RV_fishRough);
    let R = reflect(-V, Np);
    let mirror = F * (rvMir(lt.c, R, rough) + E * rvSpec(Np, V, lt.L, rough)) * mix(1.0, max(glintK, 0.0), 0.3);
    col = col * (1.0 - silv) + mirror * silv;
  }
  col = rvOut(col);
  if (flag > 1.5) { col *= vec3f(0.62, 0.45, 0.25); }
`;

function fishDraw(e) {
  fishCommon(e);
  e.body('envRadiance', '  return rvMir(lc, R, rough);');
  e.sub('o.back = fl.back.xyz; o.sunE = fl.sun.xyz; o.ambUp = fl.up.xyz; o.ambDn = fl.dn.xyz;', '');
  e.opt('if (fl.up.w < 0.5) {', 'if (fl.gain.w < 0.5) {');
  e.sub('l.c = LightCtx(i.sunE, i.ambUp, i.ambDn);', 'l.c = rvCtx(fishLights[i.inst]);');
  e.sub(
    'let e = mix(i.ambDn, i.ambUp, N.y * 0.5 + 0.5) + i.sunE * (i.light.x * max(dot(N, frame.sunDir.xyz), 0.0));',
    'let lc = rvCtx(fishLights[i.inst]); let e = (ctxAmb(lc, N) + lc.sun * (i.light.x * max(dot(N, frame.sunDir.xyz), 0.0))) * RV_reefAlb;',
  );
  e.sub('/ PI * 0.7 + env * 0.6);', '/ PI * 0.8 + env * 0.2);');
  e.sub('c += vec3f(0.004, 0.006, 0.008) * pupil;', '');
  e.sub('c = mix(c, i.back * 0.8, 0.2 * LK_k);', '');
  e.sub(/let farW = smoothstep\(2\.5, 8\.0, [^;]*;/, 'let farW = 0.0;');
  e.cut('  let nlRaw = dot(Ns, lt.L);', '  // mucus coat over the skin', FISH_BODY);
  e.sub('(amb * form + lt.sun * diffNL)', '(amb + lt.sun * diffNL)');
  e.cut('  // soften hard silhouettes into the water', '  var out: Shaded;', '');
  e.sub(
    'let fl = fishLights[i.inst];\n  return vec4f(applyMedium(lkApply(s.col, fl.gain, fl.veil, i.back), i.wpos), 1.0);',
    'return vec4f(applyMedium(max(s.col, vec3f(0.0)), i.wpos), 1.0);',
  );
  e.sub(
    'let fl = fishLights[i.inst];\n  let c = applyMediumForward(lkApply(s.col, fl.gain, fl.veil, i.back), i.wpos);',
    'let c = applyMediumForward(max(s.col, vec3f(0.0)), i.wpos);',
  );
}

rule(/^fish\.(opaque|fin|body\d+)$/, fishDraw, 'fish');
rule(/^fish\.core$/, (e) => {
  fishDraw(e);
  e.sub('@location(5) @interpolate(flat) dn: vec3f,', '@location(5) @interpolate(flat) dn: vec4f,');
  e.sub('@location(8) @interpolate(flat) back: vec3f,', '@location(8) @interpolate(flat) back: vec4f,');
  e.sub(
    'o.dn = fl.dn.xyz; o.gain = fl.gain; o.veil = fl.veil; o.back = fl.back.xyz;',
    'o.dn = fl.dn; o.gain = fl.gain; o.veil = fl.veil; o.back = fl.up;',
  );
  e.sub(
    'let e = mix(i.dn, i.up.xyz, N.y * 0.5 + 0.5) + i.sunV.xyz * max(dot(N, frame.sunDir.xyz), 0.0);',
    'let e = (giEval(giUnpack3(i.back, i.dn, i.veil), N) * i.gain.xyz + i.sunV.xyz * max(dot(N, frame.sunDir.xyz), 0.0)) * RV_reefAlb;',
  );
  e.sub('lkApply(m.albedo * e / PI, i.gain, i.veil, i.back)', 'max(m.albedo * e / PI, vec3f(0.0))');
});

rule(
  /^fish\.hero(Skin)?(Fin)?$/,
  (e) => {
    fishDraw(e);
    e.body('heroFill', '  return vec3f(0.0);');
    e.cut('  let E = heroFill(lt, near', '  if (part == PART_EYE) {', `  let Es = lt.sun * lt.caus;\n\n`);
    e.cut(
      '    var c = iris * (1.0 - pupil) * E',
      '  let fin = part >= PART_CAUDAL;',
      `    var c = iris * (1.0 - pupil) * (Es * max(dot(N, lt.L), 0.0) + ctxAmb(lt.c, N)) / PI;
    let R = reflect(-V, N);
    let F = 0.02 + 0.3 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
    c += F * (rvMir(lt.c, R, 0.15) + Es * rvSpec(N, V, lt.L, 0.15));
    return Shaded(clamp(c, vec3f(0.0), vec3f(64.0)), 1.0);
  }

`,
    );
    e.sub(
      /m\.alb = mix\(m\.alb, vec3f\(dot\(m\.alb, FISH_LW\)\), min\(0\.1 \+ 0\.3[^;]*;/,
      'm.alb = mix(m.alb, vec3f(dot(m.alb, FISH_LW)), 0.2);',
    );
    const fd = e.has('col *= clamp(fdT, 0.5, 1.5);');
    e.cut(
      '  let nl = dot(Ns, lt.L);',
      '\n}\n',
      `  let nl = dot(Ns, lt.L);
  let albF = m.alb * RV_reefAlb;
  let amb = ctxAmb(lt.c, Ns);
  var col: vec3f;
  if (fin) {
    col = albF * (0.75 * (Es * max(nl, 0.0) + amb) + 0.25 * (Es * max(-nl, 0.0) + ctxAmb(lt.c, -Ns))) / PI * ao;
  } else {
    col = albF * (Es * max(nl, 0.0) + amb) / PI * ao;
    let sgn = select(-1.0, 1.0, dot(N, sideV) >= 0.0);
    let metal = m.gloss * 0.35 * smoothstep(0.03, 0.15, dot(m.alb, FISH_LW)) * ao;
    let Ng = safeNormalize(mix(Ns, sideV * sgn, 0.3) + (Ns - N) * bold, Ns);
    let rough = clamp(0.42 + 0.2 * grain.z + srough, 0.25, 0.8);
    let F0 = mix(m.refl, m.refl * rvHue(m.alb), 0.6) * RV_reefF0;
    let refl = F0 * (rvMir(lt.c, reflect(-V, Ng), rough) + Es * rvSpec(Ng, V, lt.L, rough));
    col = col * (1.0 - metal * F0) + refl * metal${fd ? ' * clamp(glint, 0.3, 1.5)' : ''};
  }
${fd ? '  col *= clamp(fdT, 0.5, 1.5);\n' : ''}  return Shaded(clamp(col, vec3f(0.0), vec3f(64.0)), m.alpha);`,
    );
  },
  'fish',
);

const SCHOOL_LIGHT = `  if (g.x >= cnt.x) { return; }
  let F = fishes[g.x];
  let p = F.pos.xyz; let len = F.pos.w;
  let L = frame.sunDir.xyz;
  let fr = frame8(F.fwd);
  let o = p + L * (0.03 + 0.25 * len);
  let vis = 0.5 * (sunShadow(o + fr.Z * 0.25 * len, L) + sunShadow(o - fr.Z * 0.25 * len, L));
  let caus = clamp(volumeCaustic(p), 0.6, 1.6);
  //
  let occ = clamp(F.look.y, 0.0, 1.0);
  var G = rvAt(p, vec3f(0.0, 1.0, 0.0));
  let sun = sunIrradiance(p) * (vis * mix(1.0, caus, 0.5) * (1.0 - RV_fishOcc * occ));
  G.k *= 1.0 - RV_fishOcc * occ;
  let FW = wFishAt(p).xyz;
  let wh = clamp(FW / max(dot(FW, LW8), 1e-4), vec3f(0.3), vec3f(2.2));
  let hue = mix(vec3f(1.0), wh / max(dot(wh, LW8), 1e-3), RV_fishHue);
  lights[g.x] = XtrLight(vec4f(sun, vis), giPack0(G.g), giPack1(G.g), vec4f(FW, rvPackAx(rvAxis(G.g))), vec4f(G.k * hue, 0.0), giPack2(G.g));`;

const SCHOOL_SHADE = (fin) => `  let F = fishes[i.id.x];
  let Lt = lights[i.id.x];
  let fm = forms[i32(F.misc.x)];
  let part = i.id.y;
  let V = nz8(frame.camPos.xyz - i.wpos, vec3f(0.0, 0.0, 1.0));
  let L = frame.sunDir.xyz;
  let lat = nz8(i.lat, vec3f(1.0, 0.0, 0.0));
  let tan = nz8(i.tan, vec3f(0.0, 0.0, 1.0));
  let upB = cross(tan, lat);
  let Nv = lat * select(-1.0, 1.0, dot(lat, V) >= 0.0);
  var N = nz8(i.nrm, Nv);
  let px = F.misc.z;
  var alb = A.rgb * A.rgb;
  var silver = A.a;
  var op = 1.0;
  if (part == 4u) { alb = fm.pf.rgb; op = fm.pf.a * mix(1.0, 0.5, i.uvh.w); silver = 0.0; }
  else if (part == 5u) { alb = vec3f(0.44, 0.45, 0.45); silver = 0.0; }
  else if (part > 0u) { op = B.z; }
  let tr = F.look.z - 0.5; let tr2 = fract(F.misc.y * 5.17) - 0.5;
  alb *= vec3f(1.0 + 0.16 * tr2, 1.0, 1.0 - 0.16 * tr2) * (1.0 + 0.25 * tr);
  alb = max(mix(vec3f(dot(alb, LW8)), alb, K_sat()), vec3f(0.0)) * RV_fishAlb;
  let G = RVL(giUnpack3(Lt.up, Lt.dn, Lt.env), Lt.gain.xyz);
  let h = clamp(i.uvh.z, -1.0, 1.0);
  let sun = Lt.sun.xyz;
  let ind = rvOwn(fract(F.misc.y * 3.71 + 0.37));
  alb *= ind;
  var col: vec3f;
  if (part == 0u) {
    //
    N = rvFace(N, V);
    let near = smoothstep(60.0, 160.0, px);
    let tl = (B.xy - 0.5) * 2.0 * K_scale() * near;
    let Ns = nz8(N - tan * tl.x * 0.5 + upB * tl.y * 0.5, N);
    let ax = rvUnpackAx(Lt.back.w);
    col = alb * (sun * (RV_fishSun * rvWrap(dot(Ns, L), RV_fishSoft)) + rvSkin(G, Ns, ax)) / PI;
    //
    let own = (fract(F.misc.y * 7.13) - 0.5) * 2.0 * RV_fishLean;
    let Np = rvFace(rvPlate(Ns, Nv, upB, tan, 1.0, h, own), V);
    silver = rvSilver(silver, h);
    let R = reflect(-V, Np);
    let F0 = mix(vec3f(0.9), rvHue(alb) * 0.9, 0.45) * (RV_fishF0 * ind);
    let refl = F0 * mix(RV_fishGraze, 1.0, smoothstep(0.35, 0.85, clamp(dot(Np, V), 0.0, 1.0)));
    let rough = max(RV_fishRough, mix(0.45, 0.3, smoothstep(15.0, 80.0, px)));
    let m = refl * (rvRad(G, ax, R, rough) + sun * rvSpec(Np, V, L, rough));
    col = col * (1.0 - silver) + m * silver;
  } else {
    op = clamp(op * ${fin}, 0.0, 1.0);
    let nl = dot(Nv, L);
    col = alb * (0.75 * (sun * max(nl, 0.0) + rvE(G, Nv)) + 0.25 * (sun * max(-nl, 0.0) + rvE(G, -Nv))) / PI;
  }
  return vec4f(rvOut(clamp(col, vec3f(0.0), vec3f(32.0))), op);`;

rule(/^fish\.xtr(skin)?light$/, (e) => {
  e.body('cs', SCHOOL_LIGHT);
  e.pre(COMMON() + MIRROR);
});
rule(
  /^fish\.xtr(fin)?$/,
  (e) => {
    e.body('shade8', SCHOOL_SHADE('K_finOp()'));
    e.pre(COMMON() + MIRROR);
  },
  'never',
);
rule(
  /^fish\.xtrskin(fin)?$/,
  (e) => {
    e.body('shade8', SCHOOL_SHADE('K_finOp()'));
    e.pre(COMMON() + MIRROR);
  },
  'never',
);

rule(/^lifecast\.light$/, (e) => {
  e.pre(COMMON() + MIRROR);
  e.cut(
    '  hlO[i * 4u] =',
    '\n}',
    `  let G = rvAt(A.xyz, vec3f(0.0, 1.0, 0.0));
  hlO[i * 4u] = vec4f(sunIrradiance(A.xyz) * (0.5 * (s0 + s1)), luminance(G.k));
  hlO[i * 4u + 1u] = giPack0(G.g);
  hlO[i * 4u + 2u] = giPack1(G.g);
  hlO[i * 4u + 3u] = giPack2(G.g);`,
  );
});
rule(
  /^lifecast\.(body|fin)$/,
  (e) => {
    e.pre(COMMON() + MIRROR);
    e.cut(
      '  let vis = clamp(mix(l1.w, l0.w',
      '  let q = vec2f(0.5 - i.rest.z, i.rest.y);',
      `  let G = RVL(giUnpack3(l1, l2, hfL[idx * 4u + 3u]), vec3f(l0.w));\n  let ax = rvAxis(G.g);\n  let sun = l0.xyz * clamp(i.caus, 0.6, 1.5);\n`,
    );
    e.sub(/let top = EL[^;]*;/, '');
    e.cut(
      '    c = iris * (1.0 - pupil) * E',
      '  } else {',
      `    c = iris * (1.0 - pupil) * (sun * max(dot(N, L), 0.0) + rvE(G, N)) / PI;
    let R = reflect(-V, N);
    let F = 0.02 + 0.3 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
    c += F * (rvRad(G, ax, R, 0.15) + sun * rvSpec(N, V, L, 0.15));
`,
    );
    e.sub(/ \+ 0\.2 \* \(1\.0 - near\) \+ 0\.15 \* far, 0\.0, 0\.85\)/, ' + 0.1, 0.0, 0.85)');
    e.sub('let ao = tM.z;', 'alb *= RV_fishAlb; let ao = tM.z;');
    e.cut(
      '      // fin roots take the body',
      '      alpha = tM.y;',
      `      let Ef = 0.75 * (sun * max(nl, 0.0) + rvE(G, Ns));
      let Eb = 0.25 * (sun * max(-nl, 0.0) + rvE(G, -Ns));
      c = (alb * Ef + alb * alb * 2.0 * Eb * (1.3 - tM.y)) / PI * ao;
`,
    );
    e.sub('c = vec3f(0.62, 0.62, 0.6) * E / PI * 0.7 * shade;', 'c = vec3f(0.5, 0.5, 0.48) * (Ef + Eb) / PI;');
    e.sub('c = vec3f(0.6, 0.58, 0.5) * E / PI * 0.6 * shade;', 'c = vec3f(0.5, 0.48, 0.42) * (Ef + Eb) / PI;');
    e.cut(
      '      let Nr = hnz(',
      '  return HS(c, alpha);',
      `      c = alb * (sun * max(nl, 0.0) + rvE(G, Ns)) / PI * ao;
      let metal = clamp(tM.x * 0.5 * ao, 0.0, 1.0);
      if (metal > 0.01) {
        let sg = select(-1.0, 1.0, i.rest.x >= 0.0);
        let Ng = hnz(mix(N, lat * sg, 0.3) + tilt, Ns);
        let rough = clamp(tN.z + nvar, 0.25, 0.85);
        let F0 = mix(vec3f(0.8, 0.9, 1.0), rvHue(alb), 0.6) * RV_fishF0;
        let refl = F0 * (rvRad(G, ax, reflect(-V, Ng), rough) + sun * rvSpec(Ng, V, L, rough));
        c = c * (1.0 - metal * F0) + refl * metal;
      }
    }
  }
  c = clamp(c, vec3f(0.0), vec3f(64.0));
`,
    );
  },
  'never',
);

rule(/^growth\.fish$/, (e) => {
  e.pre(COMMON());
  e.sub(/fn fishSun\(p: vec3f\) -> vec3f \{[^}]*\}/, '');
  e.sub(
    '@location(5) li: vec4f };',
    '@location(5) @interpolate(perspective, centroid) li: vec4f, @location(6) @interpolate(perspective, centroid) ge: vec4f, @location(7) @interpolate(perspective, centroid) gs: vec4f, @location(8) @interpolate(perspective, centroid) gb: vec4f };',
  );
  e.sub(
    /o\.li = vec4f\([^;]*;/,
    `let G = rvAt(A.xyz, vec3f(0.0, 1.0, 0.0));
  o.li = giPack1(G.g); o.ge = giPack0(G.g); o.gb = giPack2(G.g);
  o.gs = vec4f(sunIrradiance(A.xyz) * (0.5 * (sunShadowTap(A.xyz + L * 0.3) + sunShadowTap(A.xyz + L * 0.6))), luminance(G.k));`,
  );
  e.cut(
    '  let sun = sunIrradiance(i.w)',
    '  return vec4f(applyMedium(c / PI, i.w), 1.0);',
    `  let G = RVL(giUnpack3(i.ge, i.li, i.gb), vec3f(i.gs.w));
  let sun = i.gs.xyz;
  let nl = dot(N, L);
  //
  let ao = 1.0 - 0.5 * clamp(i.q.z, 0.0, 1.0) * smoothstep(0.15, -0.17, y);
  let t = trans * 0.3;
  let albF = col * RV_fishAlb;
  var c = albF * ((sun * max(nl, 0.0) + rvE(G, N)) * (1.0 - 0.5 * t) + (sun * max(-nl, 0.0) + rvE(G, -N)) * t) * ao;
  c += sun * pow(max(dot(N, normalize(V + L)), 0.0), 30.0) * 0.04 * max(nl, 0.0);
`,
  );
});

rule(/^surge\.growth(\.film)?$/, (e) => {
  e.pre(COMMON());
  e.sub(/fn gFill\([^}]*\}/, '');
  e.cut(
    '  let sun = sunIrradiance(p);',
    '  o.lit = lit / PI;',
    `  let sheet = (mat == 1u && body < 0.5) || mat == 5u;
  //
  let G = rvAt(p + select(Gm * 0.08, vec3f(0.0), sheet), Ns);
  let sun = sunIrradiance(p);
  let sp = p + L * (0.08 + 0.2 * thin + select(select(0.0, 0.3, mat == 5u), 0.45, mat == 1u)) + Gm * 0.05;
  let sh = 0.5 * (sunShadowTap(sp) + sunShadowTap(sp + select(vec3f(0.04, 0.03, -0.03), vec3f(0.12, 0.06, -0.1), mat == 1u)));
  //
  alb = rvCap(rvSat(alb * RV_surgeAlb, 0.85), 3.0);
  let tw = clamp(trans, 0.0, 1.0) * RV_surgeTrans;
  let tc = rvThru(alb) * tw;
  let rc = alb * (1.0 - RV_growSplit * tw);
  //
  let sv = pow(clamp(selfV, 0.0, 1.0), RV_surgeSelf);
  let occ = rvDeep(pow(clamp((ao - RV_surgeLo) / (1.0 - RV_surgeLo), 0.0, 1.0), RV_surgeOcc), alb);
  //
  let Nb = rvN(mix(N, Gm, RV_surgeMass), Gm);
  //
  let Ef = rvE(G, Nb);
  let key = max(Ef - rvE(G, -L), vec3f(0.0));
  let amb = (Ef - key * (RV_surgeDir * (1.0 - sv))) * occ;
  let E = sun * sh * sv * rvMicro(occ);
  let fwd = mix(1.0, rvFwd(dot(-V, L), 0.5), 0.5);
  let nl = dot(Nb, L);
  let gz = 1.0 - clamp(abs(dot(Nb, V)), 0.0, 1.0);
  let fz = select(fuzz, 0.0, mat == 1u) * RV_growFuzz * gz * gz;
  var lit = rc * amb * (1.0 + fz) + tc * rvE(G, -Nb) * occ * RV_growBack;
  var dir: vec3f;
  if (mat == 1u || mat == 5u) {
    //
    //
    let cyl = 0.15 + 0.7 * max(nl, 0.0) + 0.15 * abs(nl);
    dir = E * (rc * cyl + tc * (0.15 + 0.85 * max(-nl, 0.0)) * fwd);
  } else {
    dir = E * (rc * (rvWrap(nl, 0.05) + fz * max(nl + 0.3, 0.0)) + tc * (clamp(0.2 - 0.8 * nl, 0.0, 1.0) * fwd + RV_surgeScat));
  }
`,
  );
  e.sub(
    'let col = (i.lit * (1.0 + 0.5 * bump * k) + i.dir.rgb * c * max(1.0 + 1.2 * bump * k, 0.2)) * cav;',
    'let kr = k * RV_surgeRelief;\n  let col = (i.lit * max(1.0 + 0.5 * bump * kr, 0.2) + i.dir.rgb * c * max(1.0 + 1.2 * bump * kr, 0.2)) * max(1.0 + (cav - 1.0) * RV_surgeRelief, 0.2);',
  );
});

rule(/^growth\.pose$/, (e) => {
  e.pre(COMMON());
  e.sub(/fn gFill\([^}]*\}/, '');
  e.cut(
    '  let amb = ambientIrradiance(pm,',
    '  let T0 =',
    `  let G = rvAt(pm + Ng * 0.08, Ng);
  PL[vi * 3u] = vec4f(sun * (ext * gCaus(pm) * U.e.x), luminance(G.k));
  PL[vi * 3u + 1u] = giPack0(G.g);
  PL[vi * 3u + 2u] = giPack1(G.g);
  PL[arrayLength(&PL) / 4u * 3u + vi] = giPack2(G.g);
`,
  );
});

const FEATHER = (out) => `    let Nf = normalize(N * 0.8 + Ng * 0.5);
    let core = mix(0.5, 1.0, smoothstep(0.0, 0.5, al));
    let occF = ao * core * mix(0.75, 1.0, pv);
    let visF = mix(0.2, 1.0, sv) * mix(0.5, 1.0, smoothstep(0.0, 0.5, al));
    let fa = rvCap(alb * mix(1.0, 0.6, spine) * mix(0.8, 1.1, pv) * RV_growAlb, 0.9);
    let tr = clamp(trans, 0.0, 1.0) * (0.4 + 0.6 * pv) * (1.0 - spine);
    let nf = dot(Nf, L);
    ${out} = fa * (i.sun * visF * (rvWrap(nf, 0.3) * (1.0 - 0.5 * tr) + max(-nf, 0.0) * tr) + (rvE(G, Nf) * (1.0 - 0.5 * tr) + rvE(G, -Nf) * (tr * RV_growBack)) * rvOcc(occF, fa));
`;
const GROW_TAIL = `  col *= U.b.z;
  col = max(mix(vec3f(luminance(col)), col, U.c.y), vec3f(0.0));
  if (U.c.x > 0.5) { return vec4f(4.0, 0.0, 4.0, 1.0); }
  return vec4f(applyMedium(col / PI, i.w), 1.0);`;

const CARRY = 'RVL(giUnpack3(i.amb, i.fill, i.gb), vec3f(i.gk))';
function growCarry(e, n) {
  e.sub('@location(5) amb: vec3f,', '@location(5) @interpolate(perspective, centroid) amb: vec4f,');
  e.sub(
    '@location(6) fill: vec3f,',
    `@location(6) @interpolate(perspective, centroid) fill: vec4f,\n  @location(${n}) @interpolate(perspective, centroid) gk: f32, @location(${n + 1}) @interpolate(perspective, centroid) gb: vec4f,`,
  );
}
const READ = [
  'o.sun = PL[ii * 3u].rgb; o.amb = PL[ii * 3u + 1u].rgb; o.fill = PL[ii * 3u + 2u].rgb;',
  'o.sun = PL[ii * 3u].rgb; o.gk = PL[ii * 3u].w; o.amb = PL[ii * 3u + 1u]; o.fill = PL[ii * 3u + 2u]; o.gb = PL[arrayLength(&PL) / 4u * 3u + ii];',
];
function growShade(e) {
  e.pre(COMMON());
  growCarry(e, 11);
  e.sub(/let settle = select\([^;]*;/, 'let settle = 0.0;');
  e.cut(
    '  let nl = dot(N, L); let nv',
    '\n}\n@fragment fn fs',
    `  let G = ${CARRY};
  alb = rvCap(alb * RV_growAlb, 0.9);
  let nl = dot(N, L); let nv = clamp(dot(N, V), 0.0, 1.0); let gz = 1.0 - nv;
  let tint = m4.rgb;
  let vis = mix(tint * 0.05, vec3f(1.0), sv * sv * (1.5 - 0.5 * sv));
  let occ = rvOcc(mix(U.e.y, 1.0, ao), tint);
  let soft = kind > 0.5 && kind < 1.5;
  let thin = clamp(trans * select(0.45 + 0.75 * tip, 0.3 + 1.2 * max(tip, smoothstep(0.5, 1.0, clamp(i.ng.w, 0.0, 1.0)) * 0.6), soft), 0.0, 1.0) * RV_growTrans;
  //
  let path = mix(1.6, 0.6, tip) * mix(1.25, 0.55, gz);
  let T = exp(-path * (vec3f(1.0) - tint * 0.8) * 2.2);
  let refl = alb * (1.0 - RV_growSplit * thin * T);
  let thru = alb * T * thin;
  let Nb = rvN(mix(N, Ng, 0.5), Ng);
  let nb = dot(Nb, L);
  let Ef = rvE(G, Nb) * occ;
  var col = refl * (i.sun * vis * rvMicro(occ) * rvWrap(nb, min(wrap, 0.5)) + Ef);
  col += alb * (Ef + i.sun * vis * 0.35) * (fuzz * gz * gz * RV_growFuzz);
  col += thru * (i.sun * (mix(0.1, 1.0, sv) * clamp(0.3 - 0.7 * nb, 0.0, 1.0) * mix(1.0, rvFwd(dot(-L, V), 0.55), 0.35)) + rvE(G, -Nb) * occ * RV_growBack);
  if (m3.z > 0.0) {
    col += i.sun * vis * (pow(max(dot(N, normalize(V + L)), 0.0), 10.0) * m3.z * 0.04 * max(nl, 0.0));
  }
  if (kind > 4.5) {
    let al = clamp(i.ng.w, 0.0, 1.0); let pv = clamp(i.tc.x, 0.0, 1.0); let spine = step(i.tc.y, -0.5);
${FEATHER('col')}  }
${GROW_TAIL}`,
  );
}
rule(
  /^growth\.tube$/,
  (e) => {
    growShade(e);
    e.sub(...READ);
  },
  'never',
);
rule(/^growth\.body$/, (e) => {
  growShade(e);
  e.sub(/fn gFill\([^}]*\}/, '');
  e.cut(
    '  o.sun = sun * (',
    '  o.li =',
    `  let G = rvAt(w + N * 0.08, N);\n  o.sun = sun * (gExt(w + N * 0.1, L) * gCaus(w) * U.e.x);\n  o.amb = giPack0(G.g); o.fill = giPack1(G.g); o.gb = giPack2(G.g); o.gk = luminance(G.k);\n`,
  );
});
rule(
  /^growth\.stars$/,
  (e) => {
    e.pre(COMMON());
    growCarry(e, 12);
    e.sub(...READ);
    e.cut('  let Nf = normalize(N * 0.7', '\n}', '  let G = ' + CARRY + ';\n' + FEATHER('var col') + GROW_TAIL);
  },
  'growth',
);

const SOFT_COMMON = `
var<private> rvGI: RVL;
fn rvTissue(alb: vec3f, N: vec3f, V: vec3f, E: vec3f, Eb: vec3f, amb: vec3f, ambB: vec3f, tr: vec3f, wrap: f32, occ: vec3f) -> vec3f {
  let nl = dot(N, frame.sunDir.xyz);
  let T = tr * RV_softTrans;
  let R = alb * (1.0 - RV_growSplit * T);
  let C = T * rvThru(alb);
  let fwd = mix(1.0, rvFwd(dot(-frame.sunDir.xyz, V), 0.5), 0.35);
  return R * (E * rvMicro(occ) * rvWrap(nl, wrap) + amb * occ) + C * (Eb * clamp(0.2 - 0.8 * nl, 0.0, 1.0) * fwd + ambB * occ * RV_growBack);
}
`;
const CORAL_HEAD = `  let L = frame.sunDir.xyz;
  let nl = dot(s.N, L);
  let far = smoothstep(2.5, 12.0, distance(wp, frame.camPos.xyz));
  let alb = rvCap(mix(s.albedo, vec3f(dot(s.albedo, vec3f(0.3, 0.5, 0.2))), 0.3 * far) * RV_softAlb, 0.9);
  let occ = rvOcc(s.ao, alb);
  let tr = exp(-vec3f(s.thickMM) / s.ldMM) * s.trans;
  let E = sunC * sh;
`;
const CORAL_STALK =
  CORAL_HEAD +
  `  let nv = clamp(dot(s.N, s.V), 0.0, 1.0);
  let flank = mix(smoothstep(0.9, 0.2, nv), 0.35, clamp(s.fine, 0.0, 1.0));
  return rvTissue(alb, s.N, s.V, E * s.cav, E, amb, ambB, tr * mix(0.7, 1.1, flank), s.wrap, occ);`;
const CORAL_SHEET =
  CORAL_HEAD +
  `  if (mode < 6.5) {
    //
    let thin = clamp(0.5 * (1.0 - smoothstep(1.6, 3.4, s.thickMM)) + 0.6 * (1.0 - sheetDens), 0.0, 1.0);
    return rvTissue(alb, s.N, s.V, E, E, amb, ambB, tr * mix(0.6, 1.1, thin), s.wrap, occ);
  }
  //
  let T = tr * RV_softTrans;
  let cyl = 0.15 + 0.7 * max(nl, 0.0) + 0.15 * abs(nl);
  return alb * (E * cyl + amb * occ) * (1.0 - RV_growSplit * T) + rvThru(alb) * (E * (0.15 + 0.85 * max(-nl, 0.0)) + ambB * occ * RV_growBack) * T;`;
const ANEM = `  let L = frame.sunDir.xyz;
  let E = sunC * sh;
  let alb = rvCap(s.albedo * RV_softAlb, 0.9);
  if (mode > 4.5) {
    let N = s.N; let V = s.V;
    let nl = dot(N, L); let nv = clamp(dot(N, V), 0.0, 1.0);
    if (s.trans > 0.0) { return rvTissue(alb, N, V, E, E, amb, ambB, vec3f(s.trans), 0.2, vec3f(s.ao)); }
    var c = alb * (E * rvWrap(nl, 0.2) + amb) * s.ao;
    let nh = max(dot(N, normalize(V + L)), 0.0);
    let lobe = pow(nh, mix(mix(90.0, 30.0, s.rough), 12.0, s.fine)) * mix(4.0, 1.2, s.fine);
    let F = 0.02 + 0.2 * pow(1.0 - nv, 5.0);
    c += s.spec * (E * lobe * smoothstep(0.0, 0.2, nl) + rvE(rvGI, reflect(-V, N)) * F) * s.ao;
    return c;
  }
  let fine = clamp(s.fine, 0.0, 1.0);
  //
  let own = mix(s.rough, s.rough * 0.65, fine);
  let C = rvN(s.fluorExc * vec3f(1.0, 1.5, 1.0) + vec3f(0.0, 0.6, 0.0), vec3f(0.0, 1.0, 0.0));
  let N = rvN(mix(C, s.N, own), C);
  let e = s.ao;
  let along = clamp(s.thickMM, 0.0, 1.0);
  let nv = clamp(dot(s.N, s.V), 0.0, 1.0);
  let flank = mix(smoothstep(0.95, 0.3, nv), 0.5, max(fine * 0.65, 0.7 * smoothstep(0.88, 1.0, along)));
  let occ = rvOcc(mix(0.25, 1.0, e), alb);
  let tr = s.ldMM / 2.8 * (s.trans * s.sheen * mix(0.3, 0.9, smoothstep(0.3, 1.0, along)) * mix(0.7, 1.2, flank));
  return rvTissue(alb, N, s.V, E * mix(0.3, 1.0, e), E * mix(0.4, 1.0, e), rvE(rvGI, N), rvE(rvGI, -N), min(tr, vec3f(1.0)), 0.4, occ);`;

function softHooks(e, sheet) {
  if (e.has('fn coralShade(')) e.body('coralShade', sheet ? CORAL_SHEET : CORAL_STALK);
  if (e.has('fn anemShade(')) e.body('anemShade', ANEM);
}

rule(/^soft\.draw$/, (e) => {
  e.pre(COMMON() + SOFT_COMMON);
  softHooks(e, false);
  e.sub(
    'cov: vec3f,\n  @location(7) @interpolate(flat) seed: u32,',
    'cov: vec3f,\n  @location(7) @interpolate(flat) seed: u32,\n  @location(8) @interpolate(perspective, centroid) ge: vec4f, @location(9) @interpolate(perspective, centroid) gd: vec4f, @location(10) @interpolate(perspective, centroid) gk: f32, @location(11) @interpolate(perspective, centroid) gb: vec4f,',
  );
  e.sub(
    '@vertex fn vsSoft(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> UOut {',
    `@vertex fn vsSoft(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> UOut {
  var o = rvSoftV(vi, ii);
  let n = rvN(o.nrm, vec3f(0.0, 1.0, 0.0));
  let g = rvAt(o.wp + n * 0.04, n);
  o.ge = giPack0(g.g); o.gd = giPack1(g.g); o.gb = giPack2(g.g); o.gk = luminance(g.k);
  return o;
}
fn rvSoftV(vi: u32, ii: u32) -> UOut {`,
  );
  e.sub(
    'let fp = footprint(i.uv.x, i.along, i.lp);',
    'rvGI = RVL(giUnpack3(i.ge, i.gd, i.gb), vec3f(i.gk));\n  let fp = footprint(i.uv.x, i.along, i.lp);',
  );
  e.sub(
    'col += tcol * sunC * mix(sh, 1.0, 0.15) * back * mix(1.0, hg, mix(0.6, 0.35, fine)) * (1.0 + 0.8 * flank) * mix(0.1, 1.0, open);',
    'col += tcol * sunC * sh * back * mix(1.0, hg, mix(0.6, 0.35, fine)) * (0.8 + 0.4 * flank) * mix(0.1, 1.0, open) * RV_softTrans;',
  );
  e.sub(
    'col += tcol * ambB * (0.38 + 0.8 * flank) * (0.05 + 0.95 * open) * s.sheen * 2.0;',
    'col += tcol * ambB * (0.8 + 0.4 * flank) * (0.05 + 0.95 * open) * min(s.sheen * 1.5, 1.0) * RV_softTrans * RV_growBack;',
  );
  e.s = e.s.replace(
    /ambientIrradiance\(wp, N\), ambientIrradiance\(wp, normalize\(vec3f\(0\.0, 0\.9, 0\.0\) - V \* 0\.8\)\)/g,
    'rvE(rvGI, N), rvE(rvGI, -N)',
  );
  e.sub('let ambA = ambientIrradiance(wp, N);', 'let ambA = rvE(rvGI, N);');
  e.sub(/let dirA = [^;]*;/, '');
  e.sub('ambA * dirA * 1.25)', 'ambA)');
  e.sub(/let ambT = ambientIrradiance\([^;]*;/, 'let ambT = rvE(rvGI, -N);');
  softGeneric(e);
});
function softGeneric(e) {
  e.sub(
    'let tr = exp(-vec3f(s.thickMM) / max(s.ldMM, vec3f(0.05)));',
    's.albedo = rvCap(s.albedo * RV_softAlb, 0.9);\n  let tr = exp(-vec3f(s.thickMM) / max(s.ldMM, vec3f(0.05)));',
  );
  e.sub(
    'let tcol = T * mix(vec3f(1.0), s.albedo / max(max(s.albedo.r, max(s.albedo.g, s.albedo.b)), 1e-3), 0.75);',
    'let tcol = T * s.albedo * mix(vec3f(1.0), rvHue(s.albedo), 0.4);',
  );
  e.sub(
    'col += tcol * sunE * mix(shB, 1.0, 0.15) * caus * back * mix(1.0, hg, 0.4) * 1.6;',
    'col += tcol * sunE * shB * caus * back * mix(1.0, hg, 0.4) * RV_softTrans;',
  );
  e.sub('let amb = ambientIrradiance(wp, N);', 'let amb = rvE(rvGI, N);');
  e.sub('let ambB = ambientIrradiance(wp, -N);', 'let ambB = rvE(rvGI, -N);');
  e.sub('col += tcol * ambB * 0.5 * s.ao;', 'col += tcol * ambB * RV_softTrans * s.ao;');
  e.sub(
    'col += s.sheen * s.albedo * amb * pow(1.0 - nv, 3.0) * s.ao;',
    'col += s.sheen * s.albedo * amb * pow(1.0 - nv, 3.0) * s.ao * 0.3;',
  );
}
rule(/^soft\.sheet$/, (e) => {
  e.pre(COMMON() + SOFT_COMMON);
  softHooks(e, true);
  if (e.has('var<private> sheetSun')) {
    e.sub(
      '@location(9) amb: vec3f, @location(10) ambB: vec3f,',
      '@location(9) @interpolate(perspective, centroid) amb: vec4f, @location(10) @interpolate(perspective, centroid) ambB: vec4f, @location(11) @interpolate(perspective, centroid) gk: f32, @location(12) @interpolate(perspective, centroid) gb: vec4f,',
    );
    e.sub(
      'o.amb = ambientIrradiance(lp, N);',
      'let G = rvAt(lp, N);\n  o.amb = giPack0(G.g); o.gb = giPack2(G.g); o.gk = luminance(G.k);',
    );
    e.sub(/o\.ambB = ambientIrradiance\([^;]*;/, 'o.ambB = giPack1(G.g);');
    e.sub(
      'sheetAmb = i.amb; sheetAmbB = i.ambB;',
      'rvGI = RVL(giUnpack3(i.amb, i.ambB, i.gb), vec3f(i.gk)); sheetAmb = rvE(rvGI, N); sheetAmbB = rvE(rvGI, -N);',
    );
  } else {
    e.s = e.s.replace(
      /ambientIrradiance\(wp, N\), ambientIrradiance\(wp, normalize\(vec3f\(0\.0, 0\.9, 0\.0\) - V \* 0\.8\)\)/g,
      'rvE(rvGI, N), rvE(rvGI, -N)',
    );
    e.sub('let mode = i.fade.z;', 'rvGI = rvAt(i.wp, vec3f(0.0, 1.0, 0.0));\n  let mode = i.fade.z;');
    softGeneric(e);
  }
});

rule(/^hero\.draw$/, (e) => {
  e.pre(COMMON());
  e.cut(
    '  // mean light over the visible half',
    '  return o;',
    `  let sh = O.k2.z * Ma * 0.6;
  let n0 = normalize(F + sh);
  let n1 = normalize(F * 0.5 + Sd * sg * 0.866 + sh); let n2 = normalize(F * 0.5 - Sd * sg * 0.866 + sh);
  let cone = smoothstep(0.6, 2.2, r) * O.k2.x;
  let w = mix(vec3f(0.5, 0.25, 0.25), vec3f(0.3, 0.7, 0.0), cone);
  let q = vec3f(dot(n0, L), dot(n1, L), dot(n2, L));
  let tv = g.y - 0.5; let age = g.x + tv * 0.5;
  var alb = mix(O.pal[0].rgb, O.pal[1].rgb, smoothstep(0.05, 0.55, age));
  alb = mix(alb, O.pal[2].rgb, smoothstep(0.7, 1.05, age) * 0.8) * (0.97 + tv * O.k2.y);
  let thin = 1.0 - smoothstep(0.0015, 0.008, P.w * select(1.0, min(1.0, 0.013 / max(O.center.w, 1e-3)), O.k3.z > 0.5));
  let keep = 1.0 - 0.5 * O.k1.x * smoothstep(3.0, 13.0, dist);
  let tint = mix(vec3f(luminance(O.pal[3].rgb)), O.pal[3].rgb, keep);
  let pig = rvCap(mix(vec3f(luminance(alb)), alb, keep) * RV_fanAlb, 0.9);
  let trans = min(mix(0.15, 0.9, thin) * O.k0.z * 1.5, 1.0);
  let wr = 0.15 + 0.35 * trans;
  let wd = rvWrap(q.x, wr) * w.x + rvWrap(q.y, wr) * w.y + rvWrap(q.z, wr) * w.z;
  let G = rvAt(wp, n0);
  let ab = rvE(G, n0) * w.x + rvE(G, n1) * w.y + rvE(G, n2) * w.z;
  let direct = mix(1.0, g.z, O.k2.w);
  let occ = rvOcc(clamp(g.w * 1.15, 0.0, 1.0) * m4.w, tint);
  let Es = probe(s.p);
  let rc = pig * (1.0 - RV_growSplit * trans);
  let tc = pig * tint * trans;
  let bk = clamp(0.4 - 0.6 * dot(q, w), 0.0, 1.0);
  let col = rc * (Es * direct * wd + ab * occ) + tc * (Es * mix(direct, 1.0, 0.15) * bk * mix(1.0, rvFwd(dot(-L, Vd), 0.55), 0.35) + rvE(G, -n0) * occ * RV_growBack);
  o.c = applyMediumForward(max(col, vec3f(0.0)) / PI, wp);
`,
  );
});
rule(/^hero\.probe$/, (e) => {
  e.body('warm', '  return c;');
});

const SAND = `
fn rvSurface(s: Surface, p: vec3f, g: RVL) -> vec3f {
  let N = normalize(s.normal); let V = normalize(frame.camPos.xyz - p); let L = frame.sunDir.xyz;
  let nl = max(dot(N, L), 0.0); let nv = max(dot(N, V), 1e-3); let H = normalize(V + L);
  let rough = clamp(s.roughness, 0.08, 1.0); let a = rough * rough;
  let f0 = 0.08 * s.specular; let f90 = clamp(f0 * 25.0, 0.0, 1.0);
  let F = fSchlickF90(vec3f(f0), f90, max(dot(V, H), 0.0));
  let kd = (1.0 - F) * s.albedo / PI;
  let ao = clamp(s.ao, 0.0, 1.0);
  var col = vec3f(0.0);
  if (nl > 0.0) {
    let sun = sunIrradiance(p) * causticFactor(p, N) * sunShadow(p, N);
    col = (kd + dGGX(max(dot(N, H), 0.0), a) * vSmith(nv, nl, a) * F) * sun * nl;
  }
  col += kd * rvE(g, N) * ao;
  let fs = f0 + (max((1.0 - rough) * f90, f0) - f0) * pow(1.0 - nv, 5.0);
  col += rvE(g, reflect(-V, N)) / PI * fs * ao * (1.0 - rough * 0.7);
  return applyMedium(col, p);
}
`;
const vary = (e, n, at) => {
  e.sub(
    at,
    `${at}\n  @location(${n}) @interpolate(perspective, centroid) ge: vec4f, @location(${n + 1}) @interpolate(perspective, centroid) gd: vec4f, @location(${n + 2}) @interpolate(perspective, centroid) gk: f32, @location(${n + 3}) @interpolate(perspective, centroid) gb: vec4f,`,
  );
};
rule(/^sandFloor(Detail)?$/, (e) => {
  e.pre(COMMON() + SAND);
  e.sub('let ao = clamp(i.ao, 0.0, 1.0) * rShade', 'let ao = rShade');
  e.body('sandRippleShade', '  return 1.0 - 0.25 * clamp(troughIn, 0.0, 1.0);');
  e.opt(/let lit = clamp\(1\.0 - dot\(rsl, frame\.sunDir\.xz\)[^;]*;/, 'let lit = 1.0;');
  e.opt(' * clamp(1.0 - dot(s2, frame.sunDir.xz) * (0.3 + 0.4 * farR), 0.65, 1.25)', '');
  e.opt('alb *= 1.0 - 0.6 * shade * (1.0 - cover);', '');
  e.opt(
    /alb \*= 1\.0 - 0\.5 \* \(1\.0 - clamp\(n2\.w, 0\.0, 1\.0\)\) \* k2 \* \(1\.0 - c2\);/,
    'rubAO *= 1.0 - 0.5 * (1.0 - clamp(n2.w, 0.0, 1.0)) * k2 * (1.0 - c2);',
  );
  e.opt(/alb \*= 1\.0 - smL\.z \* [0-9.]+;/, '');
  e.sub(
    'return vec4f(shadeSurface(surf, i.wpos), 1.0);',
    'return vec4f(rvSurface(surf, i.wpos, rvAt(i.wpos + s.n * 0.08, s.n)), 1.0);',
  );
});
rule(/^sandRubble$/, (e) => {
  e.pre(COMMON() + SAND);
  vary(e, 9, '@location(8) @interpolate(flat) kind: f32,');
  e.sub(
    'o.uv = v.uv;\n  return o;',
    `o.uv = v.uv;
  let ng = normalize(rSafeNorm(o.n) + vec3f(0.0, 0.5, 0.0));
  let G = rvAt(o.wpos + ng * 0.08, ng); o.ge = giPack0(G.g); o.gd = giPack1(G.g); o.gb = giPack2(G.g); o.gk = luminance(G.k);
  return o;`,
  );
  e.opt(/if \(kind == 1\) \{ alb \*= mix\([^;]*; \}/, '');
  e.sub(
    /s\.ao = clamp\(vcol\.a \* i\.e\.w[^;]*;/,
    's.ao = clamp(vcol.a * mix(0.8, 1.0, smoothstep(-0.2, 0.6, n.y + 0.3)), 0.35, 1.0);',
  );
  e.cut(
    '  let away = 1.0 - saturate(dot(n, frame.sunDir.xyz));',
    '\n}',
    '  return vec4f(rvSurface(s, i.wpos, RVL(giUnpack3(i.ge, i.gd, i.gb), vec3f(i.gk))), 1.0);',
  );
});
rule(/^sandChips$/, (e) => {
  e.pre(COMMON() + SAND);
  vary(e, 4, '@location(3) @interpolate(perspective, centroid) l: vec4f,');
  e.sub(
    'o.l = vec4f(loc / I.p.w + sd, y);',
    'o.l = vec4f(loc / I.p.w + sd, y);\n  let G = rvAt(I.p.xyz + vec3f(0.0, 0.08, 0.0), vec3f(0.0, 1.0, 0.0)); o.ge = giPack0(G.g); o.gd = giPack1(G.g); o.gb = giPack2(G.g); o.gk = luminance(G.k);',
  );
  e.opt(/alb \*= mix\([0-9.]+, 1\.08, smoothstep\(0\.0, 0\.9, y\)\);/, '');
  e.cut(
    '  let away = 1.0 - saturate(dot(n, frame.sunDir.xyz));',
    '\n}',
    '  return vec4f(rvSurface(s, i.w, RVL(giUnpack3(i.ge, i.gd, i.gb), vec3f(i.gk))), 1.0);',
  );
});

const MEAN =
  'fn rvMean(p: vec3f) -> vec3f { let g = giAt(p); let u = vec3f(0.0, 1.0, 0.0); return giLive(p, u, 0.5 * (giEval(g, u) + giEval(g, -u))); }\n';
rule(/^particles\.sim$/, (e) => {
  e.pre(MEAN);
  e.sub('let amb = ambientIrradiance(wp, vec3f(1.0, 0.0, 0.0)) / PI;', 'let amb = rvMean(wp) / PI;');
  e.opt('rad *= 1.0 + 0.6 * stirred;', '');
});

rule(/^f9\.sim$/, (e) => {
  e.pre(MEAN);
  e.sub(
    'return vec4f(colAt(uv).x, uv.y, w * mix(1.0, 0.2, rw), rw);',
    'return vec4f(log(max(luminance(rvMean(dyn[k * 2u].xyz)), 1e-4)), uv.y, w * mix(1.0, 0.2, rw), rw);',
  );
  e.sub(
    'lightGain(vec4f(col.x, uv.y, 1.0, bk.w), map[2])',
    'lightGain(vec4f(log(max(luminance(rvMean(p)), 1e-4)), uv.y, 1.0, bk.w), map[2])',
  );
});
