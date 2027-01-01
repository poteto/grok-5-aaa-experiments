const of = (I) => I?.spec?.fx?.foxaux?.eyesLive || globalThis.__foxInst?.current?.spec?.fx?.foxaux?.eyesLive || null;
const M0 = 400,
  SOCK = 440;
let S = null,
  eased = false;
const log = { hit: [], miss: [] };

function ease(I) {
  const C = I?.world?.coatfin?.params;
  if (!S || !C || eased) return;
  eased = true;
  const G = I.spec.fx.foxaux.groom;
  if (C.ring != null) C.ring *= G?.ring > 0 ? Math.min(1, S.ring / G.ring) : S.ring;
  if (C.tear != null) C.tear *= S.hostTear ?? 1;
}

const f = (v) => {
  const s = (Number.isFinite(v) ? v : 0).toFixed(6);
  return s.includes('.') ? s : s + '.0';
};
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

function probe(G, hold) {
  return `
var<private> fxeD: vec3f = vec3f(0.0);
var<private> fxeA: vec3f = vec3f(0.0);
fn fxeLight(e: Eye, Rh: mat3x3f, sp: vec3f, Lh: vec3f) {
  let Aw = normalize(Rh * e.axis.xyz); let rp = e.center.xyz + e.axis.xyz * (e.center.w * 1.6);
  let wv = sunVisWorld(sp); let vis = bodyVis(sp, Aw, 0.003) * wv;
  let tau = select(0.0, coatTau(rp, Lh) * 0.75, wv > 0.003);
  let pr = vec3f(0.44, 0.175, 0.06);
  openSun = wv; faceK = u.tune3.w; gForm = 0.0; gTail = 0.0; gView = Aw; gBody = 0.0; gH = 0.62; gSnow = 0.0; earMode = 0u;
  seatAt(rp, Aw, pr, 0.0); setZone(rp, e.axis.xyz, pr);
  let Tp = normalize(Rh * normalize(e.tang.xyz + e.axis.xyz * 0.3));
  let pl = shadeFur(pr, Tp, Aw, Aw, 0.85, tau, vis, 0.0, 0.0, false, vec4f(0.9, 0.5, 0.5, 1.0));
  gCoat = 0.0; gSeat = vec4f(1.0, 1.0, 0.0, 1.0); gLeg = 0.0;
  var a0 = saturate(pl.amb);
  ${
    hold
      ? `if (flcOn() > 0.0 && flP(43).y > 0.0) { let Hh = flP(43); let l1 = max(dot(pl.c, LW), 1e-5); let xh = l1 / Hh.y;
    let lu = select(l1, Hh.y * pow(max(xh, 1.0), 1.0 / max(1.0 - Hh.z, 0.2)), xh > 1.0) / max(Hh.x, 0.2); a0 = saturate(a0 * l1 / lu); }`
      : ''
  }
  let l0 = max(dot(pl.c, LW), 0.0) / dot(pr, LW);
  let raw = ambAt(Aw); let ha = mix(vec3f(1.0), raw / max(dot(raw, LW), 1e-5), ${f(G.lightHue)});
  let hd = mix(vec3f(1.0), u.lightCol.rgb / max(dot(u.lightCol.rgb, LW), 1e-5), ${f(G.lightHue)});
  fxeD = hd * (l0 * (1.0 - a0) * ${f(G.sun)}); fxeA = ha * (l0 * a0 * ${f(G.amb)});
}
`;
}

function helpers(G) {
  const n = G.top.length;
  return `
var<private> fxeP: vec2f = vec2f(0.0);
var<private> fxeT = array<f32, ${n}>(${G.top.map(f).join(', ')});
var<private> fxeB = array<f32, ${n}>(${G.bot.map(f).join(', ')});
// point on the globe in the plane of the opening (x outward, y up), in globe radii
fn fxeLoc(e: Eye, q: vec3f) -> vec2f {
  let m = vec3f(q.x, q.y, select(q.z, -q.z, e.center.z < 0.0));
  return vec2f(dot(m, ${v3(G.X)}), dot(m, ${v3(G.Y)}));
}
// (place along the opening -1..1, height between the lids 0..1, metres-in-radii below the upper lid, above the lower)
fn fxeLid(p: vec2f, bl: f32) -> vec4f {
  let u = (p.x - ${f(G.xc)}) / ${f(G.hw)};
  let s = clamp((u + 1.0) * 0.5, 0.0, 1.0) * ${f(n - 1)};
  let i = min(u32(s), ${n - 2}u); let t = s - f32(i);
  var top = mix(fxeT[i], fxeT[i + 1u], t); var bot = mix(fxeB[i], fxeB[i + 1u], t);
  let c = mix(bot, top, 0.3); top = mix(top, c, bl); bot = mix(bot, c, bl);
  let out = max(abs(u) - 1.0, 0.0) * ${f(G.hw)};
  return vec4f(u, (p.y - bot) / max(top - bot, 0.05), top - p.y - out, p.y - bot - out);
}
fn fxeOcc(l: vec4f) -> f32 {
  let H = ${f(G.H)};
  let hood = mix(${f(Math.max(0.15, 1 - 0.65 * G.shade))}, 1.0, ss(-0.05 * H, ${f(0.6 * G.shade + 0.05)} * H, l.z));
  let low = mix(${f(1 - 0.3 * G.shade)}, 1.0, ss(-0.02 * H, 0.18 * H, l.w));
  // the inner corner runs out into a dark wedge; the outer one closes softly
  let side = select(mix(${f(1 - 0.45 * G.shade)}, 1.0, ss(1.05, 0.72, l.x)), mix(${f(Math.max(0.1, 1 - 0.8 * G.wedge))}, 1.0, ss(-0.95, -0.6, l.x)), l.x < 0.0);
  return hood * low * side;
}
// where the catchlight sits: over the upper edge of the pupil, kept inside the opening
fn fxeGlint(e: Eye, q: vec3f, bl: f32, wd: f32) -> f32 {
  let p = fxeLoc(e, q);
  var g = p + vec2f(${f(G.glintSide)}, 0.0);
  g.x = clamp(g.x, ${f(G.xc - 0.5 * G.hw)}, ${f(G.xc + 0.5 * G.hw)});
  let l = fxeLid(vec2f(g.x, 0.0), bl);
  let top = l.z; let bot = -l.w; let m = min(wd + 0.08, 0.5 * max(top - bot, 0.0));
  g.y = clamp(mix(bot, top, ${f(G.glintUp)}), bot + m, max(top - m, bot + m));
  return 1.0 - smoothstep(0.35 * wd, wd, length(fxeP - g));
}
`;
}

function edit(src) {
  const G = S.sh;
  let c = src;
  const A = 'fn shadeEye(e: Eye, pw: vec3f, V: vec3f, ao: f32, fp: f32) -> vec4f {';
  if (!c.includes(A) || c.includes('fn fxeLoc(') || !c.includes('fn ss(')) {
    if (!c.includes('fn fxeLoc(')) log.miss.push('shadeEye');
    return src;
  }
  const canProbe =
    G.probe &&
    [
      'fn shadeFur(C0: vec3f, T: vec3f, N: vec3f, V: vec3f, ao0: f32, tau: f32, vis: vec2f, gloss: f32, jit0: f32, whisk: bool, dep: vec4f) -> Lit',
      'fn seatAt(',
      'fn setZone(',
      'var<private> gCoat',
      'var<private> gSeat',
      'var<private> gLeg',
      'var<private> gH',
      'var<private> gSnow',
      'var<private> openSun',
      'var<private> faceK',
      'var<private> gView',
      'var<private> gBody',
      'var<private> gForm',
      'var<private> gTail',
      'var<private> earMode',
    ].every((s) => c.includes(s));
  const hold = ['fn flcOn()', 'fn flcPost(', 'fn flP('].every((s) => c.includes(s));
  c = c.replace(A, () => helpers(G) + (canProbe ? probe(G, hold) : '') + A);
  const may = (a, b, tag) => {
    const ok = typeof a === 'string' ? c.includes(a) : a.test(c);
    if (ok) {
      c = c.replace(a, typeof b === 'string' ? () => b : b);
      if (!log.hit.includes(tag)) log.hit.push(tag);
    } else if (!log.miss.includes(tag)) log.miss.push(tag);
    return ok;
  };
  const occ = may(
    'let lidOcc = mix(0.2, 1.0, ss(1.1, 0.5, lr.x)) * (1.0 - 0.6 * brow);',
    'fxeP = fxeLoc(e, toH * (Nb * r)) / r; let fxeL = fxeLid(fxeP, bl); let lidOcc = fxeOcc(fxeL);',
    'occ',
  );
  may(
    'let scl = vec3f(0.035, 0.022, 0.017) * lidOcc;',
    `let scl = vec3f(0.05, 0.028, 0.018) * ${f(G.sclera)} * lidOcc;`,
    'scl',
  );
  may(
    'let rr = length(ip); let rn = rr / ir;',
    `let rr = length(ip * vec2f(${f(1 / G.wide)}, 1.0)); let rn = rr / ir;`,
    'wide',
  );
  may('let im = ss(ir + aa, ir - aa, rr)', `let im = ss(ir + max(aa, ir * 0.05), ir - max(aa, ir * 0.05), rr)`, 'edge');
  may(
    'var col = mix(e.iris.rgb, e.outer.rgb, ss(0.25, 1.0, rn)) * (0.6 + 0.85 * fib);',
    `var col = mix(e.iris.rgb, e.outer.rgb, ss(0.15, 1.0, mix(rn, s, 0.5))) * (0.72 + 0.6 * fib);`,
    'grad',
  );
  may(
    'col = mix(col, e.outer.rgb * 0.45, ss(0.8, 1.0, rn)) * mix(0.6, 1.0, ss(0.0, 0.12, s));',
    `col = mix(col, e.outer.rgb * 0.4, ss(${f(0.98 - 0.24 * G.limbus)}, 1.03, rn)) * mix(0.65, 1.0, ss(0.0, 0.12, s));`,
    'limbus',
  );
  if (occ)
    may(
      'let k = col * mix(0.55, 1.0, lidOcc) * (1.0 - pm);',
      'let k = col * pow(vec3f(lidOcc), vec3f(0.85, 1.0, 1.15)) * (1.0 - pm);',
      'k',
    );
  let lit = false;
  const LC = /lc = mix\(lc, k \* EoP \* \(0\.9 \* [^;]*\) \+ 0\.002 \* pm, im\);/,
    LA = /la = mix\(la, kr \* [^;]*, im\);/;
  if (canProbe && LC.test(c) && LA.test(c) && c.includes('let E = u.lightCol.rgb; let EoP = E / PI;')) {
    const g = `${f((1 / 0.62) * G.cal)} * mix(1.0, ${f(G.far)}, smoothstep(0.08, 0.3, fp / r))`,
      cf = c.includes('mix(1.0, cfP(5).y, cfOn())') ? ' / max(mix(1.0, cfP(5).y, cfOn()), 0.1)' : '';
    may(
      'let E = u.lightCol.rgb; let EoP = E / PI;',
      'let E = u.lightCol.rgb; let EoP = E / PI; fxeLight(e, Rh, sp, normalize(Lh));',
      'probe',
    );
    may(
      LC,
      `lc = mix(lc, k * ${g} * fxeD / max(u.flags.w, 0.05)${cf} * (caus * mix(0.7, 1.0, lsh) * mix(0.7, 1.0, saturate((Le.z + 0.4) / 1.0))) + 0.0005 * pm, im);`,
      'sun',
    );
    may(LA, `la = mix(la, k * ${g} * fxeA, im);`, 'amb');
    may(
      'var lc = scl * EoP * (saturate(dot(Nb, Le)) * key * mix(0.3, 1.0, admit));',
      `var lc = scl * fxeD / max(u.flags.w, 0.05)${cf};`,
      'sclD',
    );
    may('var la = scl * ambAt(toW * Nb) * ao;', 'var la = scl * fxeA;', 'sclA');
    lit = true;
  } else {
    may('lc = mix(lc, k * EoP * (0.9 *', `lc = mix(lc, k * EoP * (${f(0.9 * G.sun)} *`, 'sun');
    may('la = mix(la, kr * ', `la = mix(la, kr * ${f(G.amb)} * `, 'amb');
  }
  if (lit && occ) {
    may(
      /let rv = [^;]*;/,
      'let rv = ss(-0.02, 0.3 * ' +
        f(G.H) +
        ', fxeL.z) * ss(-0.02, 0.1 * ' +
        f(G.H) +
        ', fxeL.w) * ss(1.0, 0.7, abs(fxeL.x));',
      'rv',
    );
    may('* key * rv * wetk * mix(0.3, 1.0, admit))', `* key * rv * wetk * ${f(G.spec)})`, 'spec');
    may(
      'la * (1.0 - F) + env(Rf, ro * 0.5) * F * rv);',
      `la * (1.0 - F) + env(Rf, max(ro * 0.5, 0.06)) * F * rv * ${f(G.mirror)} * clamp(dot(fxeA, LW) / max(dot(ambAt(normalize(Rh * e.axis.xyz)), LW), 1e-4), 0.25, 4.0));`,
      'mirror',
    );
  } else
    may(
      'la * (1.0 - F) + env(Rf, ro * 0.5) * F * rv);',
      `la * (1.0 - F) + env(Rf, ro * 0.5) * F * rv * ${f(G.mirror)});`,
      'mirror',
    );
  if (occ) {
    may('if (u.fB.y > 0.0 && cw > 0.0) {', 'if (u.fB.y > 0.0) {', 'glint0');
    may(
      /let gz = Rb \* e\.axis\.xyz; let cl = [^;]*;\s*let wdt = clamp\(1\.0 \* fp \/ r, 0\.05, 0\.3\); let ang = length\(N - normalize\(cl \+ V\)\);/,
      `let wdt = clamp(0.9 * fp / r, ${f(0.05 * G.glintSize)}, 0.2); let ic = toH * vec3f(0.0, 0.0, zi); let vh = transpose(Rh) * V; let ib = dot(ic, vh);
    let ang = fxeGlint(e, (ic + vh * (-ib + sqrt(max(ib * ib - dot(ic, ic) + r * r, 0.0)))) / r, bl, wdt);`,
      'glint',
    );
    may(
      'let glint = (1.0 - smoothstep(0.3 * wdt, wdt, ang)) * mix(0.25, 0.9, smoothstep(0.08, 0.25, fp / r)) * cw * (1.0 - bl);',
      `let glint = ang * mix(${f(G.glintNear)}, 0.8, smoothstep(0.08, 0.25, fp / r)) * (1.0 - smoothstep(0.4, 0.8, bl));`,
      'glint2',
    );
    if (lit)
      may(
        /la \+= skyC \* \(glint \* [^;]*;/,
        `la += mix(vec3f(1.0), skyC / max(dot(skyC, LW), 1e-5), 0.5) * (glint * ${f(3.2 / 1.5)} * u.m0.w * min(u.fB.y, 1.5) * dot(fxeA + 0.5 * fxeD, LW));`,
        'glint3',
      );
  }
  return c;
}

export const live = {
  prepare(P, spec, I) {
    S = spec?.fx?.foxaux?.eyesLive || null;
    eased = false;
    log.hit = [];
    log.miss = [];
  },
  code(src, label) {
    if (!S?.sh || label !== 'heroBody' || !src.includes('fn shadeEye(')) return src;
    return edit(src);
  },
  attach(I) {
    S ||= of(I);
    ease(I);
    const inf = I?.spec?.fx?.foxaux?.info?.eyes;
    if (inf && S?.sh) inf.live = log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : '');
  },
  uniforms(uf, t, I) {
    const s = S || of(I);
    if (!s || uf.length < SOCK + 4) return;
    if (!eased) ease(I);
    if (uf[19] > 0.5) return;
    uf[M0] *= s.gain ?? 1;
    uf[M0 + 1] = s.sat;
    uf[M0 + 3] *= s.glint;
    const g = I.spec.fx.foxaux.groom?.sock;
    uf[SOCK] *= g > 0 ? Math.min(1, (s.sock ?? 1) / g) : (s.sock ?? 1);
  },
};
