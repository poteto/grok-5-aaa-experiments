import { ROWS, NK, DEF, packKnobs } from './shade-knobs.js';

let S = null,
  K = null,
  last = '',
  buf = null,
  dev = null;
const log = { hit: [], miss: [] };
const kn = (n) => {
  for (let i = 0; i < ROWS.length; i++) {
    const j = ROWS[i].indexOf(n);
    if (j >= 0) return `shK${i}.${'xyzw'[j]}`;
  }
  throw new Error(n);
};

function common() {
  return /* wgsl */ `
${ROWS.map((_, i) => `var<private> shK${i}: vec4f;`).join('\n')}
var<private> shTick: vec3f = vec3f(0.6, 0.5, 0.36);
var<private> shVar: vec4f = vec4f(0.05);
var<private> shOn: bool = false;
var<private> shHead: bool = false;
var<private> shB: f32 = 0.0;      // 1 on body, tail and legs: the host's stacked layers step aside
var<private> shW: f32 = 0.0;      // weight of this model here
var<private> shZ: vec4f = vec4f(0.0);   // white, dark, griz, back
var<private> shL: vec4f = vec4f(0.0);   // lock relief, stops from its lock, guard, stops of its lock from the fur around
var<private> shC: vec4f = vec4f(0.2);   // mean pigment of this hair, random of its small group
var<private> shM: vec3f = vec3f(0.2);   // mean pigment around
var<private> shR: vec4f = vec4f(0.5);   // per-hair randoms
var<private> shU: vec3f = vec3f(0.5);   // randoms shared by a small bundle of hairs
var<private> shLen: f32 = 0.03;
var<private> shT: f32 = 0.7;
var<private> shD: vec4f = vec4f(0.8, 0.5, 0.7, 0.5);
var<private> shFar: f32 = 0.0;
var<private> shSeg: f32 = 4.0;
var<private> shTail: f32 = 0.0;
var<private> shX: vec4f = vec4f(0.0);   // mixed locks, forequarters, haunch or top of tail, hollows
var<private> shPale: f32 = 0.0;
var<private> shDp: f32 = 0.0;
var<private> shRimK: f32 = 0.0;
var<private> shIn: vec3f = vec3f(0.2);  // pigment handed to the host's response
var<private> shDev: f32 = 0.0;    // stops this point stands off its surroundings
var<private> shHueG: vec3f = vec3f(1.0);
var<private> shSunR: f32 = -1.0;  // share of direct light before the hold

fn shLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn shHue(c: vec3f) -> vec3f { return c / max(shLum(c), 1e-5); }
fn shSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(shLum(c)), c, s), vec3f(0.0)); }
// Light reaching a point that sees v of its surroundings, with the light bounced among hairs of albedo a.
fn shMS(v: f32, a: vec3f) -> vec3f { return v / max(vec3f(1.0) - a * (1.0 - v), vec3f(0.05)); }
`;
}

function hostEdits(may, has) {
  may(
    'gZ0 = vec2f(g, s);',
    `if (shB > 0.0) { g = mix(g, mix(1.0, u.n0.y, saturate(${kn('even')})), shB); s = mix(s, 1.0, shB); }
  gZ0 = vec2f(g, s);`,
    'zone',
  );
  may(
    'let mott = (vnoise3(p * vec3f(6.0, 9.0, 8.0) + 21.0) - 0.5) * 2.6 * gBody;',
    'let mott = (vnoise3(p * vec3f(6.0, 9.0, 8.0) + 21.0) - 0.5) * 2.6 * gBody * (1.0 - shB);',
    'mott',
  );
  may(
    'let w = A.x * mix(B.z, 1.0, gBody)',
    `let w = A.x * mix(B.z, 1.0, gBody * (1.0 - shB * saturate(${kn('even')})))`,
    'seat',
  );
  may('let onLeg = saturate(Q.x)', 'let onLeg = (1.0 - shB) * saturate(Q.x)', 'sock');
  may('let pale = paleOf(C); let dn', 'let pale = mix(paleOf(C), shZ.x, shB); let dn', 'pale3');
  may(
    'env *= mix(mix(0.85 + 0.3 * key, k0, u.m8.w), 0.72 + 0.55 * key, white);',
    `let shKey = mix(u.m8.w, ${kn('key')}, shB);
  env *= mix(mix(0.85 + 0.3 * key, k0, shKey), 0.72 + 0.55 * key, white);`,
    'key',
  );
  may(
    'env *= mix(mix(1.0, 0.68 + 0.62 * saturate(N.y * 0.8 + 0.5), u.m8.w)',
    'env *= mix(mix(1.0, 0.68 + 0.62 * saturate(N.y * 0.8 + 0.5), shKey)',
    'key2',
  );
  may(
    'let pale = paleOf(C); let k = max(formKey(N, pale), 0.15);',
    'let pale = mix(paleOf(C), shZ.x, shB); let k = max(formKey(N, pale), 0.15);',
    'pale0',
  );
  may('let pl = paleOf(col);', 'let pl = mix(paleOf(col), shZ.x, shB);', 'pale1');
  may('let pw = paleOf(C0);', 'let pw = mix(paleOf(C0), shZ.x, shB);', 'pale2');
  may('tr *= ', `tr *= mix(1.0, ${kn('hostRim')}, shB) * `, 'rim0');
  may(
    'return sun * d * Cf * rel + tr + gl;',
    `return sun * d * Cf * rel * (1.0 - saturate(${kn('grazeSun')}) * shB * (1.0 - smoothstep(0.0, 0.45, nv))) * (1.0 - saturate(${kn('belly')}) * shB * shX.w * (1.0 - shZ.x)) + tr + gl;`,
    'graze',
  );
  may(
    '* (0.3 * low * low * dim',
    `* mix(1.0, ${kn('bounce')}, shB * saturate(0.3 + shX.w)) * (0.3 * low * low * dim`,
    'bounce',
  );
  may(
    'cr = coatRelief(cr, (min(tau, 8.0) - tauAvg) * 0.9',
    `cr = coatRelief(cr, mix(1.0, ${kn('relief')}, shB) * (min(tau, 8.0) - tauAvg) * 0.9`,
    'rel0',
  );
  may('(0.12 * u.fC.y *', '(0.12 * (1.0 - shB) * u.fC.y *', 'glow0');
  may('(lobe * 0.45 * u.fB.x *', '(lobe * 0.45 * (1.0 - shB) * u.fB.x *', 'sheen0');
  may(
    'o = o * (1.0 - ftt) + E / PI * sqrt(C) * (dv * ftt * 3.0 * bk * (1.0 - 0.7 * u.fA.y));',
    'o = o * (1.0 - ftt) + E / PI * sqrt(C) * (dv * ftt * 3.0 * bk * (1.0 - 0.7 * u.fA.y) * (1.0 - shB));',
    'tt0',
  );
  may('gLeg = u.n3.y * dk0', 'gLeg = (1.0 - 0.5 * shB) * u.n3.y * dk0', 'leg0');
  may(/let tot = ([^;]*dd \+ ab[^;]*);/, (m) => `shSunR = dot(dd, lw) / max(dot(dd + ab, lw), 1e-6); ${m}`, 'sunR');
  if (has('fn flcPost(')) {
    may('flcN = N;', 'flcN = N; flcPale = mix(flcPale, shZ.x, shB);', 'fpale');
    may('let g = R.x * flcZ.x * w * (1.0 - pale);', 'let g = R.x * flcZ.x * w * (1.0 - pale) * (1.0 - shB);', 'fgriz');
    may(
      'flcH = smoothstep(0.17, 0.27, p.x) * smoothstep(0.2, 0.28, p.y);',
      `flcH = smoothstep(0.17, 0.27, p.x) * smoothstep(0.2, 0.28, p.y); flcH = mix(flcH, max(flcH, saturate(${kn('even')})), shB);`,
      'fhead',
    );
    may(
      'let fh = saturate((flP(61).y - 1.0) * 5.0) * flcH;',
      `let fh = saturate((flP(61).y - 1.0) * 5.0) * mix(flcH, saturate(${kn('turn')}), shB);`,
      'fturn',
    );
    may(/let red = ([^;]*);/, (m, a) => `let red = mix(${a}, shRed(), shB);`, 'fred');
    may(/let pale = (m[^;]*flcPale[^;]*);/, (m, a) => `let pale = mix(${a}, shZ.x, shB);`, 'fpale2');
    may(
      /pow\(max\(x, 1\.0\), 1\.0 - H\.z([^)]*)\)/,
      (m, a) => `pow(max(x, 1.0), 1.0 - H.z${a} * mix(1.0, ${kn('hold')}, shB))`,
      'fhold',
    );
    may('* flP(48).x, w * red)', `* mix(flP(48).x, 1.0, shB * saturate(${kn('rich')})), w * red)`, 'frich');
    may('let shape = exp2(clamp(m, -1.0, 1.0) * R.z', `let shape = exp2(clamp(m, -1.0, 1.0) * R.z`, 'fshape');
    may(
      'let pc = mix(o / lp0, vec3f(1.0, 1.0, 1.0), 0.5) * lp0 * R.y * tex;',
      'let pc = mix(o / lp0, vec3f(1.0, 1.0, 1.0), 0.5) * lp0 * R.y * mix(tex, 1.0, shB);',
      'ftex',
    );
  }
  if (has('fn cfSetup(')) {
    may(
      'let rus = (1.0 - w) * smoothstep(0.04, 0.1, l0) * D17.z;',
      'let rus = (1.0 - w) * smoothstep(0.04, 0.1, l0) * D17.z * (1.0 - shB);',
      'crus',
    );
    may('let ww = w * D17.w;', 'let ww = w * D17.w * (1.0 - shB);', 'cww');
    may('if (E3.y <= 0.0 || r.x < 0.13', 'if (shB > 0.5 || E3.y <= 0.0 || r.x < 0.13', 'cedge');
  }
}

function snowEdits(may, has) {
  const nz = has('fn fxn(') ? 'fxn' : 'vnoise3';
  may(
    'return vec2f(c * S.w, z);',
    `let shg = 0.65 * ${nz}(r * 230.0 + 11.0) + 0.35 * ${nz}(r * 480.0 + 5.0);
  let shc = smoothstep(0.66 - 0.12 * c, 0.72 - 0.12 * c, shg + 0.06 * (rnd - 0.5)) * saturate(c * 3.0);
  return vec2f(shc * S.w, z);`,
    'grains',
  );
}

function model(has) {
  const fl = has('fn flcPost(');
  return /* wgsl */ `
fn shRed() -> f32 {
  let c = shM; let mx = max(max(c.r, c.g), max(c.b, 1e-4));
  let ch = (mx - min(min(c.r, c.g), c.b)) / mx;
  // grizzled fur of low chroma stays with the coloured coat
  return (1.0 - shZ.x) * max(smoothstep(0.08, 0.25, ch), shZ.z) * (1.0 - 0.6 * shZ.y);
}
fn shFlat(v: vec3f) -> vec3f { return normalize(vec3f(v.x + 1e-5, 0.0, v.z)); }
// how grizzled this fur is
fn shGriz() -> f32 { return smoothstep(0.25, 0.8, max(max(shZ.z * 0.95, shZ.w), ${kn('haunchGriz')} * shX.z * (1.0 - shTail))) * (1.0 - shZ.x) * (1.0 - shZ.y); }
// how much lock-scale contrast this fur carries: calmer where clean, full in grizzle and pale fur
fn shRough() -> f32 {
  let g = smoothstep(0.3, 0.85, max(max(shZ.z * 0.9, shZ.w), ${kn('haunchGriz')} * shX.z * (1.0 - shTail)));
  return mix(mix(${kn('clean')}, ${kn('grizDepth')}, g), ${kn('whiteDepth')}, shZ.x) * mix(1.0, ${kn('tailDepth')}, shTail);
}
// depth inside the coat, in stops about the mean of the visible coat
fn rk0(r: f32) -> f32 { return saturate((r - 0.4) / 1.2); }
fn shDep(t: f32, rough: f32) -> f32 {
  let dk1 = ${kn('depth')} * mix(0.4, 1.0, smoothstep(0.008, 0.03, shLen));
  var along = (smoothstep(0.1, 1.0, t) - 0.72 - ${kn('mid')}) * 0.9 * mix(0.6, 1.3, saturate(rough * 0.6));
  along = select(along, along * ${kn('tipLift')}, along > 0.0) + 0.06 * (1.0 - saturate(${kn('tipLift')}));
  let lck = shL.x * ${kn('locks')} * rough * 0.6 * (0.5 + 0.5 * t);
  let big = shX.x * mix(${kn('clumps')} * mix(0.7, 1.4, rk0(rough)), ${kn('whiteLock')}, shZ.x) * (0.4 + 0.6 * t) * mix(1.0, ${kn('tailClump')}, shTail);
  return clamp(dk1 * (along + lck + big), -2.2, 1.3);
}
fn shAlbM() -> vec3f { return clamp(shM * 1.2 * ${kn('scatter')}, vec3f(0.0), vec3f(0.9)); }
// light bounced among the hairs around takes their colour and fills the gaps of pale fur
fn shDeep(dep: f32, alb: vec3f) -> vec3f {
  let v0 = 0.6;
  let v = clamp(v0 * exp2(dep * 1.25), 0.08, 1.0);
  // pale fur keeps the depth asked of it, with a cooler cast inside
  return mix(shMS(v, alb) / shMS(v0, alb), exp2(vec3f(dep) * vec3f(1.1, 1.0, 0.85)), shZ.x * 0.8);
}
// sun on this part of the body, from its facing alone so that neighbouring hairs agree
fn shSun(N: vec3f) -> f32 { return saturate(smoothstep(-0.45, 0.3, dot(N, u.light.xyz)) * openSun * ${kn('sunK')}); }
// where the rim may show: only with the sun behind the fox, on the side the sun reaches
fn shRimAt(N: vec3f, V: vec3f) -> f32 {
  let L = u.light.xyz;
  let back = smoothstep(${kn('rimFrom')}, min(${kn('rimFrom')} + 0.12, 1.0), -dot(shFlat(L), shFlat(V)));
  let edge = 1.0 - smoothstep(0.0, max(0.4 * ${kn('rimW')}, 0.1), abs(dot(N, V)));
  let lit = smoothstep(-0.6, 0.0, dot(N, L)) * smoothstep(-0.6, -0.1, N.y) * openSun;
  return back * edge * lit;
}

// Before the shading call: the factor that belongs to this hair alone. Everything that differs from one hair to
// the next lives here, so that the light worked out inside the call can be shared among neighbours.
fn shGain(C0: vec3f, t: f32, T: vec3f, N: vec3f, V: vec3f) -> f32 {
  let wh = shZ.x; let fine = 1.0 - shFar; let keep = mix(0.75, 1.0, fine);
  let lng = smoothstep(0.006, 0.025, shLen);
  let rough = shRough(); let rk = saturate(rough * 0.6);
  let out1 = 0.4 + 0.6 * smoothstep(0.1, 0.7, t);
  let guard = 0.5 + 0.5 * shL.z;
  // small bundles of hairs, each with its own short lighter or darker stretch
  let at = 0.45 + 0.5 * shU.y;
  let e = (t - at) * 4.5;
  let fl = (shU.x - 0.5) * 2.0 * 0.3 + (shU.z - 0.5) * 2.0 * 2.2 * (saturate(1.0 - e * e) - 0.27) + (shR.x - 0.5) * 0.8;
  let gr = mix(${kn('grain')} * mix(0.7, 1.4, rk), ${kn('whiteGrain')}, wh) * keep * mix(0.6, 1.0, lng);
  let rel = select(2.0 * shD.y - 1.0, shL.w / 1.5, shHead);
  let fib = 0.5 * ${kn('fibre')} * ${kn('depth')} * rel * out1 * keep;
  var ev = gr * fl + fib;
  var vr = 0.25 * gr * gr + 0.04 * ${kn('fibre')} * ${kn('fibre')};
  shIn = C0; shPale = 0.0;
  if (!shHead) {
    let lc = max(shLum(C0), 0.004); let lh = max(shLum(shC.rgb), 0.004);
    let along = clamp(log2(lc / lh), -2.0, 2.0);
    let d0 = along + shL.y + shL.w;
    let kf = mix(${kn('detail')} * mix(0.75, 1.3, rk), ${kn('whiteDetail')}, wh) * mix(0.9, 1.0, fine);
    let kc = mix(${kn('calm')} * mix(0.5, 1.4, rk), max(${kn('calm')}, 1.2), wh);
    let ka = mix(${kn('bandKeep')}, 1.0 + 0.5 * (${kn('whiteDetail')} - 1.0), wh);
    let d1 = clamp(along * ka + shL.y * kf + shL.w * kc, -3.0, 3.0);
    // the pigment's own contrast leaves before the hold and returns after it
    let sp = saturate(${kn('split')}) * (1.0 - 0.7 * shZ.y);
    let cut = clamp(d0 * sp, -2.5, 2.5);
    shIn = max(mix(C0 * exp2(-cut), shM, 0.6 * sp * (1.0 - shZ.y)), vec3f(0.002));
    ev += d1 - (d0 - cut) + ${kn('tone')} * (2.0 * shD.w - 1.0);
    let vf = mix(shVar.x, shVar.w, wh);
    vr += vf * (kf * kf - 1.0) + shVar.y * (kc * kc - 1.0) * (1.0 - wh) + shVar.z * (ka * ka - 1.0) * (1.0 - wh);

    // grizzle in small groups: pale bands under dark tips, and darker groups between, kept at film size
    let g = shGriz() * mix(1.0, ${kn('tailTick')}, shTail) * smoothstep(0.01, 0.02, shLen);
    if (g > 0.0) {
      let q = fract(shC.w + 0.18 * (shR.z - 0.5));
      let share = saturate(${kn('bandShare')});
      let kb = ${kn('band')} * g * mix(0.5, 1.0, guard);
      let isB = step(q, share);
      let pos = 0.68 + 0.12 * fract(shC.w * 7.7);
      let bw = saturate(1.0 - abs(t - pos) * 4.0);
      let tw = smoothstep(pos + 0.1, 1.0, t);
      let band = (1.1 * bw - 1.0 * tw) * isB - share * (0.75 * smoothstep(0.45, 0.7, t) - 1.6 * smoothstep(0.8, 1.0, t));
      let tk = ${kn('tick')} * g;
      let tone = (fract(shC.w * 3.31 + 0.1 * shR.w) - 0.5) * 2.0;
      ev += kb * band + tk * tone * out1;
      vr += 0.12 * kb * kb + 0.25 * tk * tk;
      shPale = saturate(kb * bw * isB + 0.5 * tk * tone);
    }
  }
  ev = clamp(ev, -3.5, 3.0) * shW;

  // ---- depth, sun shadowing between locks, fibre lobes and rim
  let L = u.light.xyz; let nl = dot(N, L);
  let sun = shSun(N);
  let dep = shDep(t, rough);
  let ms = shDeep(dep, shAlbM());
  let ml = max(shLum(ms), 0.05);
  shHueG = ms / ml; shDp = dep;
  let outer = 0.6 * shL.x + 0.6 * shX.x + 0.4 * rel;
  let shd = ${kn('shadow')} * 0.5 * clamp(outer, -1.2, 1.2) * sun * smoothstep(-0.1, 0.4, nl) * lng * mix(0.6, 1.2, rk) * shB;
  let tl = dot(T, L);
  let kk = sqrt(max(0.0, 1.0 - tl * tl));
  let Kf = normalize(shFlat(L) * 0.8 + vec3f(0.0, 0.7, 0.0));
  let tf = dot(T, Kf); let kf2 = sqrt(max(0.0, 1.0 - tf * tf));
  let dif = mix(1.0, mix((0.55 + 0.45 * kf2) / 0.92, (0.45 + 0.55 * kk) / 0.9, sun), saturate(${kn('diffuse')}));
  let H = normalize(mix(Kf, L, sun) + V + vec3f(0.0, 1e-4, 0.0));
  let th = dot(T, H) - 0.1;
  let lobe = exp(-th * th * mix(5.0, 10.0, guard));
  let shn = (lobe - 0.33) * smoothstep(0.45, 0.95, t) * saturate(shD.z * 1.3) * (0.4 + 0.8 * guard) * ${kn('sheen')};
  var lit = log2(ml) + shd + log2(dif) + log2(max(0.6, 1.0 + 0.35 * shn * (1.0 - 0.5 * wh)));
  // the rim breaks into separate guard hairs and uneven locks
  shRimK = shRimAt(N, V) * shB;
  if (shRimK > 0.0) {
    let pick = smoothstep(0.45, 0.8, 0.55 * shR.y + 0.45 * shC.w) * mix(0.25, 1.3, guard) * mix(0.6, 1.3, saturate(0.5 + shX.x));
    let r = shRimK * pick * smoothstep(0.4, 0.9, t) * mix(0.5, 1.0, lng) * mix(1.0, 0.6, shTail);
    lit += min(1.8 * r * ${kn('rim')}, 2.5);
    shRimK = saturate(r * ${kn('rim')});
  }
  // seen edge on, the lift at the tips and in sun is held down
  let gz1 = (1.0 - smoothstep(0.05, 0.55, abs(dot(N, V)))) * shB * (1.0 - 0.5 * wh) * (1.0 - saturate(shRimK * 2.0));
  let gk = saturate(${kn('graze')} * 3.0);
  lit -= gz1 * (0.7 * gk * max(lit, 0.0) + ${kn('graze')} * sun * smoothstep(0.3, 0.9, t));
  ev -= gz1 * 0.5 * gk * max(ev, 0.0);
  let ns = 1.0 - saturate(gSnow * 2.0);
  shDev = ev * ns;
  // the ruff follows the body's hold when the camera sees the sunlit flank
  let tn = ${fl ? 'saturate(-log2(max(flP(43).x, 0.05)) / 1.65) * flcOn()' : '0.0'};
  let tev = tn * (1.0 - wh) * select(mix(${kn('bodyTurn')} + ${kn('backTurn')} * shZ.w, ${kn('tailTurn')}, shTail) * shB * (1.0 - shZ.y), ${kn('ruffTurn')} * shX.w, shHead);
  // hold the mean where it was
  return max(exp2((tev + select(0.0, ${kn('shape')} * shX.y * (1.0 - wh) * mix(0.7, 1.2, sun), shHead) + ev + lit * shW - 0.24 * clamp(vr, -0.5, 1.0) * shW * shW) * ns), 0.05);
}

// Inside the call: what neighbouring hairs share.
fn shFur(l0: Lit, T: vec3f, N: vec3f, V: vec3f, tau: f32, vis: vec2f) -> Lit {
  let L = u.light.xyz; let t = shT;
  let nl = dot(N, L);
  let wh = shZ.x; let dk = shZ.y; let gz = shZ.z;
  let c = l0.c;
  ${fl ? 'let hx = mix(1.0, flP(43).x, flcOn()); let expo = select(1.0, flP(43).y / 0.21, flcOn() > 0.0 && flP(43).y > 0.0);' : 'let hx = 1.0; let expo = 1.0;'}
  let sun = saturate(max(shSun(N) * mix(0.5, 1.0, max(vis.x, vis.y)), 2.5 * shSunR * ${kn('sunK')}));
  let fill = 1.0 - sun;
  let dep = shDp;

  // broad form of the body under the sky, drawn round so the near flank turns
  let lh = shFlat(L); let vh = shFlat(V);
  var side = lh - vh * dot(lh, vh); side = side / max(length(side), 0.35);
  let Km = normalize(side * 0.8 + vh * 0.5 + vec3f(0.0, 0.5, 0.0));
  let fm = clamp((dot(N, Km) - mix(0.4, 0.05, wh)) * 1.4 + 0.3 * clamp(gForm, -1.0, 1.0), -1.0, 1.0);
  var fev = ${kn('form')} * 0.45 * fm * mix(0.7, 1.0, fill);
  // firmer turn from the lit side into shade, and less sky reaching the underside
  let Kl = normalize(lh + vec3f(0.0, 0.6, 0.0));
  let turn = clamp(dot(N, Kl) * 0.8 + 0.25, -0.5, 0.8) + 0.6 * clamp(gForm, -1.0, 1.0);
  let under = 1.0 - smoothstep(-0.8, 0.1, N.y);
  fev += ${kn('model')} * (0.6 * turn - 0.8 * under + 0.05) * mix(1.0, 0.6, wh);
  fev -= ${kn('crease')} * shX.w * (1.0 - 0.5 * wh);
  // shade in the hollows stays warm
  let crw = mix(vec3f(1.0), vec3f(1.06, 0.99, 0.92), saturate(shX.w * ${kn('crease')}) * shB * (1.0 - wh));
  let form = exp2(clamp(fev, -1.6, 1.0) * shB * mix(1.0, 0.7, shTail));

  var o = c * shHueG * form * crw;

  // ---- colour and balance
  let col = (1.0 - wh) * shB;
  let bk = shZ.w;
  let sat = mix(${kn('sat')}, 1.1, shTail) * mix(1.0, ${kn('grizSat')}, gz) * mix(1.0, ${kn('backSat')}, bk) * mix(1.0, ${kn('tailSat')}, shTail) * mix(1.0, ${kn('haunchSat')}, shX.z * (1.0 - shTail)) * (1.0 - 0.12 * clamp(shDev, -1.0, 1.0)) * (1.0 - 0.6 * ${kn('tickPale')} * shPale);
  // muting leans toward warm grey
  let lo = shLum(o); let st = mix(1.0, sat, col);
  o = max(mix(lo * mix(vec3f(1.0), vec3f(1.12, 0.99, 0.86), saturate((1.0 - st) * 3.0)), o, st), vec3f(0.0));
  let hu = mix(${kn('hue')}, ${kn('tailHue')}, shTail) * col;
  o *= shHue(max(vec3f(1.0, 1.0 + hu, 1.0 - 0.5 * hu), vec3f(0.3)));
  // the tail keeps a warm brown under blue sky light
  let tw = saturate(${kn('tailWarm')}) * shTail * col * (1.0 - dk);
  if (tw > 0.0) { let lt = shLum(o); o = mix(o, lt * shHue(vec3f(1.9, 0.84, 0.5)), tw); }
  let ev = mix(${kn('ev')}, ${kn('tailBase')}, shTail) + mix(mix(${kn('sunEv')}, ${kn('fillEv')}, fill), mix(-0.1, 0.05, fill), shTail) + ${kn('tailEv')} * shTail + ${kn('grizEv')} * gz + ${kn('backEv')} * bk
    + ${kn('frontEv')} * shX.y + mix(${kn('haunchEv')}, ${kn('tailTop')}, shTail) * shX.z;
  o *= exp2(ev * col) * mix(1.0, ${kn('dark')}, dk * shB);

  // ---- pale fur: cream in sun, cooler in shade and in the gaps
  let wk = wh * select(shB, saturate(${kn('headWhite')}), shHead);
  var wt = vec3f(1.0);
  if (wk > 0.0) {
    let warm = max(mix(vec3f(1.0), shHue(vec3f(1.255, 0.97, 0.78)), ${kn('whiteWarm')}), vec3f(0.2));
    let rec = saturate(-dep * 1.2);
    let cool = max(mix(vec3f(1.0), shHue(vec3f(0.78, 0.98, 1.4)), ${kn('whiteCool')} * (0.7 + 0.8 * rec)), vec3f(0.2));
    let lit = smoothstep(0.15, 0.7, sun);
    let tint = shHue(mix(mix(warm, vec3f(1.0), 0.5) * cool, warm, lit));
    let lw = max(shLum(o), 1e-5);
    // sunlit pale fur is held below clipping before its locks are laid on
    let x = lw / expo; let kn0 = ${kn('whiteKnee')};
    let held = select(x, kn0 + (x - kn0) / (1.0 + 1.5 * (x - kn0) / max(kn0, 0.05)), x > kn0);
    let hold = mix(1.0, held / max(x, 1e-5), saturate(${kn('whiteHold')}) * shB * (1.0 - shTail));
    let wc = mix(o, lw * tint, 0.85) * exp2((${kn('whiteEv')} + ${kn('whiteSun')} * lit + ${kn('tipEv')} * shTail) * shB);
    if (shHead) { wt = mix(vec3f(1.0), wc / max(o, vec3f(1e-5)), wk); } else { o = mix(o, wc, wk) * mix(1.0, hold, smoothstep(0.25, 0.5, wh)); }
  }

  // dark legs show their form through a soft lobe
  let E1 = shLum(u.lightCol.rgb) / PI;
  let Kf = normalize(lh * 0.8 + vec3f(0.0, 0.7, 0.0));
  let legS = dk * ${kn('legSheen')} * shB * (0.4 + 0.6 * t) * 0.65;
  o += vec3f(1.0, 0.9, 0.82) * (legS * 0.01 * E1 * mix(hx, 0.5, fill) * saturate(dot(N, mix(L, Kf, fill)) + 0.4));

  // light through the rim takes the sun's colour
  let ra = shRimAt(N, V) * shB * saturate(${kn('rim')});
  if (ra > 0.0) { let lr = shLum(o); o = mix(o, lr * shHue(max(u.lightCol.rgb, vec3f(1e-4))) * mix(vec3f(1.0), shHue(sqrt(max(shM, vec3f(0.02)))), saturate(${kn('rimTint')})), 0.5 * ra * smoothstep(0.4, 0.9, t)); }

  if (${kn('dbg')} > 0.5) {
    let m = ${kn('dbg')}; var d = vec3f(0.5 + 0.4 * dep);
    if (m > 1.5) { d = vec3f(gz, wh, max(dk, bk * 0.5)); }
    if (m > 2.5) { d = vec3f(shRimAt(N, V), saturate(-dot(lh, vh)), 0.0); }
    if (m > 3.5) { d = vec3f(0.5 + 0.5 * shX.x, shX.w, shX.z); }
    if (m > 4.5) { d = vec3f(sun, saturate(shSunR * 3.0), 1.0 - hx); }
    if (m > 5.5) { d = vec3f(0.5 + 0.4 * shDev); }
    if (m > 6.5) { d = vec3f(shLum(c) / expo, shLum(c) / expo * 0.5, 0.0); }
    return Lit(max(d, vec3f(0.0)) * 0.5, 1.0);
  }
  let ns = 1.0 - saturate(gSnow);
  return Lit(max(mix(c, o, shW * ns) * mix(vec3f(1.0), wt, ns), vec3f(0.0)), l0.amb);
}
`;
}

const SIG =
  'fn shadeFur(C0: vec3f, T: vec3f, N: vec3f, V: vec3f, ao0: f32, tau: f32, vis: vec2f, gloss: f32, jit0: f32, whisk: bool, dep: vec4f) -> Lit {';

function strand(src) {
  let c = src;
  const has = (a) => c.includes(a);
  const may = (a, b, tag) => {
    const ok = typeof a === 'string' ? c.includes(a) : a.test(c);
    if (ok) {
      c = c.replace(a, typeof b === 'string' ? () => b : b);
      if (!log.hit.includes(tag)) log.hit.push(tag);
    } else if (!log.miss.includes(tag)) log.miss.push(tag);
    return ok;
  };
  const need = [
    SIG,
    'let sw = ',
    'let pix = ',
    'var vmul = vec3f(1.0);',
    'var qc = q.c.rgb * vmul;',
    'setZoneC(qc);',
    'let l = shadeFur(',
    'zoneAt(anr, Nr);',
    'var off = R * q.o',
    'var col = l.c;',
  ];
  for (const n of need)
    if (!has(n)) {
      log.miss.push('need ' + n);
      return src;
    }
  const B = S.base,
    F0 = B + ROWS.length;
  const load = ROWS.map((_, i) => `shK${i} = bitcast<vec4f>(pts[${B + i}u]);`).join(' ');
  const head =
    common() +
    `
fn shLoad(s: u32, len: f32) {
  if (s >= ${S.nc}u || u.fA.x <= 0.0 || u.light.w > 0.5) { return; }
  let e = pts[${B + NK}u + s];
  if (e.w == 0u) { return; }
  ${load}
  if (${kn('k')} <= 0.0) { return; }
  shTick = bitcast<vec4f>(pts[${F0}u]).rgb; shVar = bitcast<vec4f>(pts[${F0 + 1}u]);
  shOn = true; shLen = len;
  let zb = e.x >> 24u; let z = (zb & 3u) + 1u;
  shZ = vec4f(unpack4x8unorm(e.x).xyz, f32(zb >> 2u) / 63.0);
  shL = unpack4x8snorm(e.y) * vec4f(1.0, 1.5, 1.0, 1.5);
  let a = unpack4x8unorm(e.z); let b = unpack4x8unorm(e.w);
  shC = vec4f(a.rgb * a.rgb, a.w); shM = b.rgb * b.rgb;
  let x2 = pts[${B + NK + S.nc}u + (s >> 2u)][s & 3u]; shX = vec4f(unpack4x8snorm(x2).x, unpack4x8unorm(x2).yzw);
  shHead = z == 1u; shTail = select(0.0, 1.0, z == 3u);
  let k = saturate(${kn('k')});
  shB = select(k, 0.0, shHead);
  // on the head the longer fur of cheek and ruff takes most
  shW = select(k, k * saturate(${kn('head')}) * mix(0.35, 1.0, smoothstep(0.008, 0.025, len)), shHead);
  let h = hashU(s * 747796405u + 2891336453u);
  shR = vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0;
  shU = fract(vec3f(b.w) * vec3f(1.0, 7.31, 13.17) + vec3f(0.0, 0.37, 0.11));
}
// pigment averaged over the stretch of hair one drawn point stands for
fn shAlb(b: u32, t: f32, n: f32) -> vec3f {
  let h = 0.5 / n;
  return (shAt(b, t) * 2.0 + shAt(b, t - h) + shAt(b, t + h)) * 0.25;
}
fn shAt(b: u32, t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0) * 4.0; let i = min(u32(x), 3u);
  return mix(unC(pts[b + i].z).rgb, unC(pts[b + i + 1u].z).rgb, x - f32(i));
}
`;
  hostEdits(may, has);
  if (S.O.snow) snowEdits(may, has);
  c = c.replace(
    SIG,
    () =>
      head +
      model(has) +
      SIG +
      `
  var c1 = C0; var d1 = dep; var g1 = gloss;
  // the host's response on neutral inputs
  var j1s = jit0;
  if (shOn && !shHead) { c1 = shIn; d1 = vec4f(shD.x, 0.5, 0.5, dep.w); g1 = gloss * mix(1.0, 0.5, shB); j1s = jit0 * (1.0 - shB); }
  let l1 = shFur0(c1, T, N, V, ao0, tau, vis, g1, j1s, whisk, d1);
  if (shOn) { return shFur(l1, T, N, V, tau, vis); }
  return l1;
}
fn shFur0` +
      SIG.slice('fn shadeFur'.length),
  );
  may(
    /let sw = ([^;]*);/,
    (m, a) => `shLoad(s, wl.y);
  var sw = ${a};
  if (shOn) { let lim = max(${kn('lagMax')} * shLen, 1e-5); let sl0 = length(sw); sw *= lim / sqrt(lim * lim + sl0 * sl0); fol *= ${kn('follow')}; }`,
    'load',
  );
  may(
    /(var off = R \* q\.o[^;]*;)/,
    (m, a) => `${a}
    if (shOn) { let o0 = R * q.o; let l0 = length(o0); let l1 = length(off); off *= mix(1.0, l0 / max(l1, 1e-6), 0.85 * step(1e-5, l1)); }`,
    'keepLen',
  );
  may(
    'var vmul = vec3f(1.0);',
    `var vmul = vec3f(1.0);
  if (shOn) {
    shSeg = f32(max(Mm, 2u) - 1u);
    // fine detail settles into its mean as hairs shrink toward a few pixels or thin out
    shFar = saturate(max(smoothstep(0.002, 0.008, pix * ${kn('far')}), 0.5 * smoothstep(4.0, 10.0, j1.x) * saturate(${kn('far')})));
    ${
      has('var<private> fuWh') && has('var<private> fuG')
        ? `// of the older fur layer only the loosening of the tail's outline stays, as brush set it
    if (shB > 0.5 && fuOn) { fuB = vec4f(0.0); fuS = vec4f(0.0); fuF = vec4f(0.0); fuT = vec4f(0.0); fuWh = vec4f(1.0, 0.0, 0.0, 0.0); fuC = vec4f(1.0, 1.0, 1.0, fuC.w * shTail); fuG = vec4f(fuG.x * shTail, 1.0, 0.0, 0.0); }`
        : ''
    }
  }`,
    'setup',
  );
  if (has('if (ctUse && !whisk &&'))
    may('if (ctUse && !whisk &&', 'if ((shB < 0.5 || shTail > 0.5) && ctUse && !whisk &&', 'fu');
  may(
    'zoneAt(anr, Nr);',
    `if (shB > 0.5) { vmul = vec3f(1.0); gSeed = 0.5; faceK *= 1.0 - 0.7 * shB; }
  zoneAt(anr, Nr);${has('var<private> flcZ') ? ' if (shB > 0.5) { flcZ = vec4f(0.0, 0.0, 0.0, 1.0); }' : ''}`,
    'pre',
  );
  may(
    'var qc = q.c.rgb * vmul;',
    'var qc = q.c.rgb * vmul; if (shOn && !shHead && Mm < K) { qc = shAlb(h1.w, t, shSeg) * vmul; }',
    'alb',
  );
  may(/let fleck = select\(0\.0, /, (m) => 'let fleck = select(0.0, (1.0 - shB) * ', 'fleck');
  may(
    'let l = shadeFur(',
    `var shG = 1.0;
    if (shOn) { shT = t; shD = q.d; if (shHead) { shD = vec4f(q.d.x, 0.5, 0.4 + 0.5 * t, 0.5); } if (shB > 0.5) { grainK.y = 0.0; gH = 0.2 + 0.5 * mix(saturate(dot(q.o, Nr) / hTop), 0.85 * t, saturate(${kn('steady')})) * (0.5 + 0.5 * t) + 0.3 * q.d.x; } shG = shGain(qc, t, T, N, V); if (${kn('dbg')} > 0.5) { shG = 1.0; } }
    let l = shadeFur(`,
    'pt',
  );
  may('var col = l.c;', 'var col = l.c * shG;', 'gain');
  may(
    /(var|let) cov = no\.w \* wpx \/ draw;/,
    `var cov = no.w * wpx / draw;
    if (shOn) { cov *= 1.0 - saturate(${kn('edge')}) * shB * (1.0 - smoothstep(0.05, 0.4, abs(dot(N, V)))) * smoothstep(0.6, 1.0, t) * (1.0 - gSnow); cov = min(max(cov, 1.0), cov * (1.0 + ${kn('tailCore')} * shTail * shB * (1.0 - smoothstep(0.5, 0.9, t)))); }`,
    'cov',
  );
  return c;
}

function write() {
  if (!buf || !dev) return;
  const d = packKnobs(K, S.fixed),
    key = d.join();
  if (key !== last) {
    last = key;
    dev.queue.writeBuffer(buf, 16 * S.base, d);
  }
}

export const live = {
  prepare(P, spec, I) {
    S = spec?.fx?.foxaux?.shade || null;
    log.hit = [];
    log.miss = [];
    buf = null;
    dev = null;
    if (S && !(P?.pts?.byteLength >= 16 * (S.base + NK + S.nc + Math.ceil(S.nc / 4)))) {
      log.miss.push('data');
      S = null;
    }
    if (!S) return;
    K = {};
    for (const r of ROWS) for (const n of r) K[n] = S.O[n] ?? DEF[n];
    last = packKnobs(K, S.fixed).join();
  },
  code(src, label) {
    if (!S || typeof src !== 'string' || src.includes('fn shMS(')) return src;
    if (label === 'heroStrand') return strand(src);
    if (label === 'heroBody' && S.O.snow && src.includes('fn cfCake')) {
      let c = src;
      snowEdits(
        (a, b) => {
          if (c.includes(a)) c = c.replace(a, () => b);
        },
        (a) => c.includes(a),
      );
      return c;
    }
    return src;
  },
  attach(I) {
    if (!S) return;
    buf = I.bufs?.heroPts;
    dev = I.ctx?.renderer?.device;
    (I.world.tunables ||= {}).shade = K;
    I.world.foxShade = { K, log };
    const inf = I.spec.fx.foxaux.info;
    if (inf)
      inf.shade = {
        ...(typeof inf.shade === 'object' ? inf.shade : {}),
        live: log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : ''),
      };
    if (log.miss.length) console.warn('[shade] missing', log.miss.join(' '));
  },
  uniforms() {
    if (S) write();
  },
  inertia(t, inert) {
    if (!S) return;
    const g = Math.max(0, +K.lag || 0);
    for (let i = 0; i < inert.length; i += 12) {
      inert[i] *= g;
      inert[i + 1] *= g;
      inert[i + 2] *= g;
    }
  },
  needs: () => !!S,
};
