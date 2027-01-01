export const LOOK = {
  open: 1.0,
  openBed: 0.7,
  minPx: 0.6,
  round: 0.95,
  dough: [0.8, 0.6, 0.24],
  absorb: [0.5, 0.95, 2.4],
  film0: 0.25,
  film1: 1.9,
  run: 0.35,
  toast: 0.8,
  toastAt: 0.49,
  char: 0.8,
  charAt: 0.64,
  occ: 0.3,
  gap: 0.6,
  soft: 0.25,
  sharp: 0.5,
  sss: [0.4, 0.26, 0.12],
  thru: 0.4,
  coat: 0.6,
  form: 0.85,
  deep: 0.4,
  oil: 5.5,
  oilW: 0.17,
  oilAt: 0.57,
  oilF: 20,
  oilTop: 2.2,
  oilAir: 0.75,
  oilTint: 0.45,
  sheen: 0.05,
  oilRun: 0.45,
  oilRunW: 4.0,
  glossTop: 3.0,
  glossTopAir: 1.1,
  bedGap: 0.7,
  bedFilm: 0.2,
  vegSauce: 0.45,
  vegSat: 1.0,
  vegThru: 0.8,
  vegGlow: 0.025,
  vegSoft: 0.4,
  vegOil: 1.0,
  green: [0.95, 1.0, 0.85],
  cabbage: 0.5,
  red: [1.0, 0.5, 0.5],
  scallion: 1.0,
  vegAir: 0.95,
  meatThru: 0.3,
  meatAir: 0.95,
  meatTop: 0.5,
  beef: [0.1, 0.055, 0.032],
  beefK: 0.9,
  leaf: [0.13, 0.24, 0.06],
  leafK: 0.8,
  cabTop: 0.7,
  paleTop: 0.75,
  onion: [1.0, 0.95, 0.85],
  onionK: 0.8,
  beefVar: 1.6,
  sprout: [1.0, 1.02, 1.08],
  sproutK: 1.1,
  glossTint: 0.4,
  bedK: 0.92,
  airK: 0.88,
  hueK: [1.0, 1.2, 0.8],
  vegForm: 0.6,
  bedGloss: 0.8,
  thruK: 0.9,
  pieceGloss: 1.2,
};

export const NEUTRAL = {
  hueK: [1, 1, 1],
  airK: 1,
  bedK: 1,
  thruK: 1,
  bedGloss: 1,
  glossTint: 0,
  vegForm: 0,
  vegGlow: 0,
  beefK: 0,
  leafK: 0,
  vegSauce: 1,
  sprout: [1, 1, 1],
  sproutK: 1,
  red: [1, 1, 1],
  deep: 0,
  bedGap: 0,
  pieceGloss: 6,
};

export const GRADE = {
  sheen: 0.35,
  halo: 0.3,
  sheenTint: 0.8,
  vegGloss: 0.7,
  even: 0.0,
  sat: 1.25,
  soy: [1, 1, 0.6],
  alb: 1.0,
  spread: 0.3,
  char: 0.4,
  sat2: 1.2,
  bed: 1.0,
  air: 1.1,
  fillAir: 0.75,
  core: 0.7,
  coreCol: [0.65, 0.52, 0.36],
  darkAir: 1.1,
  contrast: 1.3,
  pivot: 0.28,
  floor: 0.02,
  ceilAir: 0.8,
  crev: 0.6,
  inner: 0.12,
  glintAir: 0.5,
  scatter: 2.0,
  glint: 26,
  gloss: 0.4,
  sheenCol: [1.0, 0.86, 0.66],
  glow: 0.2,
  rim: 0.15,
  thru: 0.5,
  vegHue: 0.65,
  veg: 1.05,
  vegSat: 1.1,
  vegFill: 0.7,
  carrot: 0.8,
  chili: 0.85,
  pale: 0.72,
  meat: 0.8,
  meatCol: [1.0, 0.93, 0.8],
  meatGloss: 0.8,
  meatSat: 0.95,
};

const lit = (x) => {
  const v = Number.isFinite(+x) ? +(+x).toFixed(5) : 0,
    t = String(v);
  return /[.e]/.test(t) ? t : t + '.0';
};
const consts = (L) =>
  Object.entries(L)
    .map(([k, v]) =>
      Array.isArray(v) ? `const fx_${k} = vec3f(${v.map(lit).join(', ')});` : `const fx_${k} = ${lit(v)};`,
    )
    .join('\n');

const PLACE = /* wgsl */ `
var<private> fxSide: f32; var<private> fxOn: f32; var<private> fxCov: f32;
fn fxAir() -> f32 { return FR[FXA + 1u].w; }
fn place(i: u32) -> VOut {
  let A = V[i*5u]; let B = V[i*5u+1u]; let C = V[i*5u+2u];
  let fa = u32(A.w); let fb = u32(B.w);
  fxOn = 0.0; fxSide = 0.0; fxCov = 1.0;
  if (C.w > 0.5 || fa == fb) { return place0(i); }
  var o: VOut;
  let a0 = FR[fa*3u]; let a1 = FR[fa*3u+1u]; let a2 = FR[fa*3u+2u]; let b0 = FR[fb*3u]; let b1 = FR[fb*3u+1u]; let b2 = FR[fb*3u+2u];
  let pa = vec3f(a0.w, a1.w, a2.w); let pb = vec3f(b0.w, b1.w, b2.w); let ta = vec3f(a0.z, a1.z, a2.z); let tb = vec3f(b0.z, b1.z, b2.z);
  let s = C.z; let s2 = s*s; let s3 = s2*s;
  let c = (2*s3-3*s2+1)*pa + (s3-2*s2+s)*ta + (-2*s3+3*s2)*pb + (s3-s2)*tb;
  let t = normalize((6*s2-6*s)*pa + (3*s2-4*s+1)*ta + (-6*s2+6*s)*pb + (3*s2-2*s)*tb + 1e-9);
  var sd = mix(vec3f(a0.x,a1.x,a2.x), vec3f(b0.x,b1.x,b2.x), s); sd = normalize(sd - t*dot(sd,t) + 1e-9);
  let up = cross(t, sd);
  let op = mix(fx_openBed, fx_open, fxAir());
  var p = c + (sd*A.x + up*A.y)*op + t*A.z;
  let T = normalize(t + (sd*B.z + up*C.y)*op);
  p = ladleGuard(p, mix(pa, pb, s));
  let q = vec4f(p, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz);
  let gap = l.y - 2.6077*r2;
  if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) { p += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (0.003 - gap); }
  let ev = u.eye.xyz - p; let dist = length(ev); let v = ev / dist;
  var X = cross(T, v); let xl = length(X); X = select(sd, X / max(xl, 1e-5), xl > 1e-3);
  //
  let fy = length(vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y));
  let px = 2.0 * dist / max(fy * u.res.y, 1e-3);
  let r = max(B.y, px * fx_minPx * min(1.0, B.y / 0.0009));
  fxCov = B.y / r;
  let F = cross(X, T);
  o.p = p + X * (B.x * r) + F * (B.y * 0.5);
  o.n = X; o.t = T; fxSide = B.x; fxOn = 1.0;
  return o;
}
`;

const MAT = /* wgsl */ `
var<private> fxX: f32; var<private> fxFilm: f32; var<private> fxChar: f32; var<private> fxFine: vec3f; var<private> fxWet: f32; var<private> fxThin: f32; var<private> fxRun: f32;

fn fxNoodle(s0: S, i: VO, n0: vec3f, v: vec3f, det: f32) -> S {
  var s = s0;
  let seed = i.q.z; let along = i.uv.x; let x = fxX;
  let fr = fs_frame(n0, i.t);
  let A = N(vec3f(along*5.0, seed*17.0, 0.3));
  let B = N(vec3f(along*16.0, seed*5.3 + x*0.05, 0.6 + seed*3.0));
  let C = N(vec3f(along*45.0, seed*11.0 + x*0.08, 0.2 + seed*7.0));
  //
  let f = ss(0.1, 0.9, i.q.w + (A.r-0.5)*fx_run*2.0 + (B.a-0.5)*fx_run*0.8);
  fxFilm = f;
  let th = mix(fx_film0, fx_film1, f) + fx_bedFilm*(1.0-AH(1u).w);
  //
  var alb = fx_dough * exp(-fx_absorb * th * (1.0 + 0.25*x*x));
  //
  let tv = i.c.r*0.55 + A.a*0.25 + B.r*0.2 + (C.g-0.5)*0.08;
  let toast = ss(fx_toastAt-0.12, fx_toastAt+0.15, tv) * fx_toast;
  alb = mix(alb, alb*vec3f(0.62, 0.46, 0.32), sat(toast));
  let ends = max(1.0-ss(0.0, 0.06, i.q.x), ss(0.94, 1.0, i.q.x));
  let ch = ss(fx_charAt-0.05, fx_charAt+0.08, tv + (C.r-0.5)*0.08 + ends*0.06) * fx_char;
  fxChar = sat(ch);
  alb = mix(alb, vec3f(0.07, 0.035, 0.018), fxChar);
  //
  let fine = (0.95 + 0.10*C.a) * (0.95 + 0.10*B.g);
  let fl = (1.0-ss(0.10, 0.17, C.b)) * ss(0.5, 0.7, A.g + (f-0.5)*0.4) * (0.4+0.6*det);
  let fineC = mix(vec3f(fine), vec3f(0.55, 0.4, 0.3), sat(fl)*0.35);
  alb *= mix(fineC, vec3f(1), fx_sharp);
  fxFine = mix(vec3f(1), fineC, fx_sharp);
  let gap = fs_gap(i, n0);
  let occ = mix(vec3f(1), vec3f(0.45, 0.38, 0.32), sat((1.0-gap)*fx_gap*1.4)) * (1.0 + 0.3*fx_gap);
  let cl = mix(vec3f(1), vec3f(0.62, 0.52, 0.44), i.c.g*fx_occ*1.5);
  s.alb = alb * occ * cl;
  s.n = fs_bump(n0, fr, (vec2f(B.g, C.g)-0.5)*0.15);
  s.sss = fx_sss;
  s.trans = s.alb*vec3f(1.0, 0.78, 0.45)*fx_thru*(1.0-fxChar)*(1.0-0.5*sat(toast));
  s.rough = 0.6; s.f0 = vec3f(0.02);
  //
  let O = N(vec3f(along*fx_oilF, seed*11.0 + x*0.06, seed*3.0 + 0.5));
  let zone = ss(0.3, 0.65, A.g*0.5 + f*0.35 + B.a*0.3);
  fxWet = ss(fx_oilAt, fx_oilAt+0.1, O.r*0.6 + O.a*0.4) * (0.2 + 0.8*zone) * (1.0-fxChar) * (1.0-0.5*sat(toast));
  fxRun = ss(0.4, 0.7, B.a*0.6 + O.g*0.4) * (0.3 + 0.7*zone) * (1.0-fxChar);
  s.coat = fx_coat*(0.1 + fxWet)*u.k1.x*mix(0.5, 1.0, gap);
  s.crough = mix(0.25, 0.12, fxWet);
  s.cn = fs_bump(n0, fr, (vec2f(O.g, B.g)-0.5)*0.3);
  return s;
}

fn fxPiece(s0: S, i: VO, n0: vec3f, v: vec3f) -> S {
  var s = s0; let m = i.m;
  let l = max(lum(s.alb), 1e-4);
  var a = max(mix(vec3f(l), s.alb, fx_vegSat), vec3f(0));
  let edge = max(ss(0.6, 1.0, abs(i.q.y)), max(1.0-ss(0.0, 0.12, i.q.x), ss(0.88, 1.0, i.q.x)));
  var thin = 0.5;
  switch m {
    case 1u: { thin = 0.9; a *= fx_sprout; }
    case 2u: { a *= fx_green; thin = 0.7; }
    case 3u: { //
      let rib = (1.0-ss(0.05, 0.3, abs(i.q.y))) * (1.0-0.6*i.q.x);
      let lf = mix(fx_leaf, vec3f(0.40, 0.42, 0.24), rib) * (0.6 + 1.6*l);
      a = mix(a, lf, fx_leafK) * fx_green; thin = 1.0 - 0.6*rib; }
    case 4u: { //
      thin = fx_meatThru*(0.3 + 0.7*edge);
      let bf = fx_beef * clamp(pow(l/0.1, fx_beefVar), 0.3, 2.0);
      a = mix(s.alb, bf, fx_beefK); }
    case 5u: { a *= fx_red; thin = 0.45; }
    case 6u: { thin = 0.6; }
    default: { thin = 0.8; a *= fx_onion; }
  }
  fxThin = thin * (0.6 + 0.6*edge);
  s.alb = a;
  //
  let hue = a / max(max(a.r, max(a.g, a.b)), 0.03);
  s.trans = a * mix(vec3f(1), hue, 0.5) * thin * fx_vegThru * 1.5;
  s.sss = s.sss * 1.3 + vec3f(0.08);
  s.n = normalize(mix(s.n, n0, fx_vegSoft*0.6));
  s.coat *= fx_vegOil;
  return s;
}
`;

const POST = /* wgsl */ `
var fxAdd = vec3f(0);
if (i.l.z > 0.5 && noodle) {
  let T = normalize(i.t);
  let open = sat(1.2 - dp*1.0) * mix(0.5, 1.0, ao);
  let lit = sat(dot(mn, AH(2u).xyz)*0.6 + 0.5);
  //
  let h1v = normalize(v + normalize(i.a2.xyz + vec3f(0, 1e-4, 0)));
  let kl = normalize(u.L[0].p.xyz - i.w);
  let h2v = normalize(v + kl);
  let cn2 = normalize(s.cn);
  let w2 = fx_oilW*fx_oilW*2.0;
  let t1 = dot(T, h1v); let t2 = dot(T, h2v);
  let k1 = exp(-(t1*t1)/w2) * ss(0.6, 0.97, dot(cn2, h1v));
  let k2 = exp(-(t2*t2)/w2) * ss(0.6, 0.97, dot(cn2, h2v));
  let sh2 = exp(-(t1*t1)/(w2*6.0)) * ss(0.3, 1.0, dot(n0, h1v)) + exp(-(t2*t2)/(w2*6.0)) * ss(0.3, 1.0, dot(n0, h2v));
  let oc = mix(g_sheenCol(), g_sheenCol()*albN, fx_oilTint);
  let gain = open * mix(0.35, 1.0, lit) * mix(1.0, fx_oilAir, air);
  //
  let r1 = exp(-(t1*t1)/(w2*fx_oilRunW)) * ss(0.75, 0.98, dot(cn2, h1v)) + 0.7*exp(-(t2*t2)/(w2*fx_oilRunW)) * ss(0.75, 0.98, dot(cn2, h2v));
  fxAdd = aCeil(oc * (k1 + 0.7*k2) * fxWet * fx_oil * gain + mix(oc, oc*albN, 0.5)*r1*fxRun*fx_oilRun*gain, fx_oilTop) + oc*albN*sh2*fx_sheen*gain*(0.3+0.7*fxFilm)*(1.0-fxChar);
} else if (!noodle && i.q.w > 9.5) {
  //
  let hue = albN * mix(vec3f(1), albN, 0.4);
  let bk = 0.4 + 0.6*sat(dot(-n0, AH(4u).xyz)*0.5 + 0.5);
  let rimk = 1.0 - sat(dot(n0, v));
  fxAdd = hue * fx_vegGlow * fxThin * bk * (0.6 + 0.8*rimk) * mix(0.5, 1.0, air) * (0.4 + 0.8*edge) * coreT;
  //
  let fm = sat(dot(n0, AH(2u).xyz)*0.6 + 0.5);
  body *= mix(1.0, mix(0.6, 1.25, fm), fx_vegForm);
}
`;

export function patch(code, L, altBase, k = 1) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('foodfx shader: missing ' + a);
    code = code.replace(a, () => b);
  };
  rep('fn place(i: u32) -> VOut {', `const FXA = ${altBase}u;\n${consts(L)}\nfn place0(i: u32) -> VOut {`);
  rep('@group(1) @binding(0) var nz', PLACE + '@group(1) @binding(0) var nz');
  rep(
    'o.l = V[i*5u].xyz; o.uv = V[i*5u+2u].xy;',
    'o.l = V[i*5u].xyz; o.uv = V[i*5u+2u].xy; if (fxOn > 0.5) { o.l = vec3f(fxSide, fxCov, 1.0); o.uv.y = fxSide*0.0015; } else if (V[i*5u+2u].w < 0.5) { o.l.z = 0.0; }',
  );
  rep(
    'let v = normalize(u.eye.xyz - i.w); var n0 = normalize(i.n);',
    `let v = normalize(u.eye.xyz - i.w); var n0 = normalize(i.n);
  fxX = 0.0; fxFilm = 0.5; fxChar = 0.0; fxFine = vec3f(1); fxWet = 0.0; fxThin = 0.0; fxRun = 0.0;
  var fxN = n0;
  if (i.m == 0u && i.l.z > 0.5) { let T = normalize(i.t); let X = normalize(i.n - T*dot(i.n, T)); let F = cross(X, T); let x = clamp(i.l.x, -1.0, 1.0)*fx_round; fxX = x;
    n0 = normalize(X*x + F*sqrt(max(0.0, 1.0-x*x)));
    //
    fxN = normalize(X*x*0.35 + F); }`,
  );
  rep('fn foodMat(', MAT + 'fn foodMat(');
  rep(
    'if (i.m == 0u) { return fs_noodle(s0, i, n0, v, det); }',
    'if (i.m == 0u) { if (i.l.z > 0.5) { return fxNoodle(s0, i, n0, v, det); } return fs_noodle(s0, i, n0, v, det); }',
  );
  rep(
    'if (i.q.w > 9.5) { return fs_piece(s0, i, n0, v, det); }',
    'if (i.q.w > 9.5) { return fxPiece(fs_piece(s0, i, n0, v, det), i, n0, v); }',
  );
  rep('let sauce = u.k17.z*u.k0.x;', 'let sauce = u.k17.z*u.k0.x*fx_vegSauce;');
  rep(
    'let w = s.sss; let dl = max((vec3f(ndl)+w)/((1.0+w)*(1.0+w)), vec3f(0));',
    `let w = s.sss; var dl = max((vec3f(ndl)+w)/((1.0+w)*(1.0+w)), vec3f(0));
    if (i.m == 0u && i.l.z > 0.5) { let dn2 = dot(fxN, l); let w3 = w*1.6 + 0.15; dl = mix(dl, max((vec3f(dn2)+w3)/((1.0+w3)*(1.0+w3)), vec3f(0)) * 1.1, fx_soft); }`,
  );
  rep(
    'if (m == 3u) { k *= 0.55; }',
    'if (m == 3u) { k *= fx_cabbage; } if (m == 2u) { k *= fx_scallion; } if (m == 7u) { k *= fx_onionK; } if (m == 1u) { k *= fx_sproutK; } k *= mix(1.0, fx_vegAir / g_air(), air);',
  );
  rep('if (m == 3u) { vs = 1.1; top = g_ceil() * 0.6; }', 'if (m == 3u) { vs = 1.15; top = g_ceil() * fx_cabTop; }');
  rep('if (pale) { top = g_ceil() * 0.85; }', 'if (pale) { top = g_ceil() * fx_paleTop; }');
  rep('g_pivot() * 0.6) * expo, g_ceil() * 0.45);', 'g_pivot() * 0.6) * expo, g_ceil() * fx_meatTop);');
  rep('if (m == 3u) { kg *= vec3f(0.95, 1.0, 0.75); }', '');
  rep('aOwn = own;', 'aOwn = select(own, fxFilm*2.0-1.0, i.l.z > 0.5);');
  rep(
    'let tk = select(select(select(0.6, 1.0, noodle), 0.1, meat), 1.1, pale);',
    'let tk = select(select(select(0.8, 1.0, noodle), 0.3, meat), 1.0, pale);',
  );
  rep(
    'body = aCeil(aCon(aSat(body, g_meatSat()), 1.2, g_pivot() * 0.6) * expo,',
    'body = aCeil(aCon(aSat(body, g_meatSat()), 1.2, g_pivot() * 0.6) * expo * mix(1.0, fx_meatAir / g_air(), air),',
  );
  rep(
    'body = aCeil(body, g_ceil() * mix(1.0, g_ceilAir(), air));',
    `if (i.l.z > 0.5) {
      //
      let Ls = AH(2u).xyz; let fm = sat(dot(n0, Ls)*0.6 + 0.45);
      let rimd = 1.0 - 0.35*fxX*fxX*fxX*fxX;
      body *= mix(vec3f(1), mix(vec3f(0.55, 0.45, 0.38), vec3f(1.35, 1.3, 1.2), fm)*rimd, fx_form);
      //
      let behind = (vox(i.w + v*0.012) + vox(i.w + v*0.03) + vox(i.w + v*0.06)) * u.voxs.x;
      body *= mix(vec3f(1), mix(vec3f(0.5, 0.4, 0.32), vec3f(1.08), exp(-behind*0.03)), fx_deep*air);
      //
      let over = (vox(i.w + vec3f(0, 0.008, 0)) + vox(i.w + vec3f(0, 0.018, 0)) + vox(i.w + v*0.01)) * u.voxs.x;
      body *= mix(vec3f(1), mix(vec3f(0.45, 0.36, 0.3), vec3f(1.1), exp(-over*0.012)), fx_bedGap*(1.0-air));
    }
    body = aCeil(body, g_ceil() * mix(1.0, g_ceilAir(), air));
    if (i.l.z > 0.5) { body *= fx_hueK * mix(fx_bedK, fx_airK, air); }
`,
  );
  rep(
    'let o = body + through * expo + fire * g_fire() + warm + gloss;',
    POST +
      '  if (noodle) { gloss = aCeil(gloss * mix(vec3f(1), albN, fx_glossTint), mix(fx_glossTop, fx_glossTopAir, air)); } else { gloss = aCeil(gloss, fx_pieceGloss); }\n  var fxT = through * expo; var fxG = gloss + fxAdd; if (i.l.z > 0.5) { fxT *= fx_thruK * fx_hueK; fxG *= mix(fx_bedGloss, 1.0, air); } let o = body * fxFine + fxT + fire * g_fire() + warm + fxG;',
  );
  return code;
}
