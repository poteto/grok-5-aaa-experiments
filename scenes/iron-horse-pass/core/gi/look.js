//
//
//
//
//
import world from './world.js';
import near from './near.js';
import canopy from './canopy.js';
import train from './train.js';
import { GI, shotOf } from './state.js';

//
//
//
//
//
//
//
//
//
//
export const LK = {
  deck: 0.06,
  thru: 0.08,
  alb: 0.16,
  nl: 0.55,
  rock: 0.2,
  deep: 0.8,
  ind: 1.0,
  away: 0.3,
  ease: 0.6,
  dbg: 0,
  sun: 1.0,
  gilt: 0.7,
  keep: 0,
  bias: 1.0,
  gate: 0.6,
  warm: 0.55,
  blue: 0.8,
  chroma: 1.2,
  top: 8,
  leaf: 0.8,
  toe: 0.012,
  con: 1.0,
  lo: 0.3,
  sat: 1.05,
  split: 0.7,
  shape: 0.6,
  hi: 0.2,
  skyK: 1.0,
  bK: 1.0,
  amin: 0.08,
  achroma: 0.7,
  sep: 0.6,
  sharp: 0.6,
  pivot: 1.2,
  fine: 1.0,
  //
  //
  roll: 0,
  knee: 0.3,
  trim: 0,
  keepW: 0,
  zone: [20, -45, 10, 170, 90, 100],
  wet: 1,
};
//
export const PER = {
  0: { leaf: 1.1, deck: 0.09, sep: 0.4 },
  1: { away: 0.0, warm: 0.4, blue: 0.7, chroma: 1.0 },
  2: { warm: 0.4, chroma: 1.1, away: 0.45 },
  4: { warm: 0.4, chroma: 1.1 },
  5: { ease: 0.4, leaf: 1.0, sep: 0.5, deck: 0.07, roll: 0.45, knee: 0.5, trim: 0.3, keepW: 0.3 },
  6: { warm: 0.4, away: 0.6, ease: 0.2, blue: 0.9, deck: 0.02, sep: 0.6, pivot: 1.3, chroma: 1.1 },
  7: {
    leaf: 1.2,
    ease: 0.4,
    amin: 0.1,
    sep: 0.4,
    deck: 0.07,
    skyK: 1.2,
    away: 0.2,
    roll: 0.4,
    knee: 0.55,
    trim: 0.2,
    keepW: 0.3,
  },
  8: { leaf: 1.2, ease: 0.6, amin: 0.1, sep: 0.3, deck: 0.1, skyK: 1.2, away: 0.2 },
};
//
export const EV = [-0.15, 0.15, -0.12, 0.1, -0.2, 0.35, 0, -0.05, 0.12];

//
const OFF = ['bounce', 'form', 'grove', 'sink', 'gilt', 'crag', 'loco', 'body', 'deep', 'low'];
const HOOKS = [
  ['Near', near],
  ['Canopy', canopy],
  ['Train', train],
];
const W = /*wgsl*/ `
var<private> giP: vec3f; var<private> giN: vec3f; var<private> giInd: f32;
var<private> giSky: vec3f; var<private> giI0: vec3f; var<private> giI1: vec3f; var<private> giV: f32; var<private> giDeep: f32; var<private> giRay: vec3f;
fn giSunC() -> vec3f { return mix(vec3f(1.0), vec3f(1.16, 0.99, 0.78), giU[19].w); }
GI_FINE
fn giGeo(p: vec3f, n: vec3f, ray: vec3f, t: f32, vis: f32, ovis: f32, onTrain: f32) {
  giP = p; giN = n; giRay = ray;
  let q = p + n * (1.5 + t * 0.004) + vec3f(0.0, 1.0, 0.0);
  let S = giSplit(q, n);
  let k = giU[17];
  var i0 = max(S.sky + S.full * S.held, vec3f(0.004));
  var sk = S.sky;
  var sh = S.shot;
  let K6 = giU[23];
  if (S.w <= 0.0) { sh = S.full * mix(1.0, 0.45, giCloud); }
  // on bridges and near rock the fine cache gives the split between sky and this shot's bounce, face by face
  if (K6.w > 0.0 && onTrain < 0.99) {
    let F = giFine(p + n * (0.4 + t * 0.002), n);
    let w = F.z * K6.w * (1.0 - onTrain);
    if (w > 0.0) {
      let y0 = lum(i0); let ys = lum(S.sky); let yf = lum(S.full);
      let sc0 = select(vec3f(0.8, 1.0, 1.5), S.sky / max(ys, 1e-5), ys > 1e-4);
      let bc0 = select(frame.sunE.rgb / max(lum(frame.sunE.rgb), 1e-4), S.full / max(yf, 1e-5), yf > 1e-3);
      let ks = 1.0 - F.y;
      i0 = mix(i0, max((sc0 * ks + bc0 * F.y) * y0, vec3f(0.004)), w);
      sk = mix(sk, sc0 * (ks * y0), w);
      sh = mix(sh, bc0 * (max(F.x - ks, 0.0) * y0), w);
    }
  }
  let i1 = max((sk + sh) * k.z, vec3f(0.002));
  giI0 = i0; giI1 = i1; giSky = sk * k.z;
  giV = vis * ovis;
  giDeep = 0.0;
}
fn giApply(c0: vec3f, G: BG) -> vec3f {
  let t = G.t; var s = G.s;
  var c = max(c0, vec3f(0.0));
  let y = max(lum(c), 1e-5);
  let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.b, c.g)); let im = 1.0 / max(mx, 1e-4); let sat = (mx - mn) * im;
  let green = smoothstep(0.0, 0.10, (c.g - c.r) * im) * smoothstep(0.0, 0.15, (c.g - c.b) * im);
  let gold = smoothstep(0.62, 0.80, sat) * smoothstep(0.0, 0.1, (c.r - c.g) * im) * smoothstep(0.35, 0.5, c.g / max(c.r, 1e-4));
  let fol = max(green, gold) * (1.0 - G.works);
  let rock = (1.0 - smoothstep(0.55, 0.75, sat)) * (1.0 - green) * (1.0 - G.works) * G.near;
  let gm = bk_gm();
  let K0 = giU[16]; let K1 = giU[17]; let K2 = giU[18]; let K3 = giU[19]; let K4 = giU[20];
  let rk = rock * bk_rock() * K1.x;
  if (rk > 0.0) {
    let e = log2(y / 0.16);
    let de = select(-e * 0.3 * rk, -e * bk_rockHi() * 0.5 * rk, e > 0.0);
    c *= exp2(clamp(de, -1.5, 1.6) * mix(1.0, smoothstep(-5.5, -3.0, e), gm * select(1.0, 0.6, frame.camPos.w > 18.5)));
  }
  let yc = max(lum(c), 1e-5);
  let sunE = frame.sunE.rgb;
  let i0 = max(lum(giI0), 1e-4);
  let K5 = giU[22];
  // direct light this pixel was drawn with: geometry says how much could arrive, brightness says how much did
  let nl = mix(saturate(dot(giN, frame.sunDir.xyz) * 0.8 + 0.25), K0.w, 0.5 + 0.4 * fol);
  let Dmax = sunE * nl;
  let dm = max(lum(Dmax), 1e-4);
  let alb = K0.z * mix(1.0, 1.5, rock);
  let seen = max(yc / alb - i0 * K3.y, 0.0);
  let guess = saturate(seen / dm);
  let geo = mix(0.1, 1.0, giV);
  let lit = saturate(mix(geo, guess, 0.6) * smoothstep(0.0, K3.z, guess + 0.25 * geo));
  let D0 = Dmax * lit;
  let flag = 1.0 - s * (1.0 - K0.y);
  let sc = giSunC();
  // the same strength the tracer gives this sun
  let key = flag * mix(bk_sun() * K2.z, 1.0, s) * exp2(clamp(G.boost, -2.0, 1.5));
  let skyL = lum(giSky);
  let sky = mix(giSky, skyL * vec3f(0.62, 1.0, 1.85), mix(K4.x, min(K4.x, 0.7), G.onTrain)) * K5.x;
  let deck = skyL * (K0.x * s * 4.0) * (sky / max(lum(sky), 1e-4));
  var bnc = max(giI1 - giSky, vec3f(0.0)) * sc * K5.y;
  bnc = max(mix(vec3f(lum(bnc)), bnc, K4.y), vec3f(0.0));
  // firmer separation between bounce near the sun and open shade away from it
  let K6 = giU[23];
  let br = lum(bnc) / max(skyL, 0.02);
  bnc *= mix(clamp(pow(max(br, 0.02) / K6.z, K6.x), 0.4, 1.3), 1.0, G.onTrain);
  // faces turned away from the sun keep less bounce, so members show a cooler, darker side
  let away = K1.w * (1.0 - G.onTrain) * (1.0 - smoothstep(-0.5, 0.5, dot(giN, frame.sunDir.xyz) - 0.6 * giN.y));
  bnc *= 1.0 - away;
  let I1 = (sky + bnc + deck * (1.0 - 0.5 * away)) * mix(1.0, K4.w, fol);
  let E0 = max(giI0 + D0, vec3f(1e-4));
  // albedo read back from the drawn colour, eased toward a typical value so that dark surfaces still answer
  let a0 = c / E0;
  let ay = max(lum(a0), 1e-4);
  let aT = clamp(ay, K5.z, 0.6);
  let a1 = mix(vec3f(ay), a0, mix(K5.w, 1.0, fol)) * (mix(ay, aT, K2.x * (1.0 - 0.5 * fol)) / ay);
  // sunlit larch keeps its gold under the stronger sun
  let dir = c * (D0 / E0) * key * sc * mix(vec3f(1.0), vec3f(1.04, 0.93, 0.62), gold * (1.0 - G.works) * K2.w);
  // vehicles carry their own traced light and expect the plain ratio
  let ind = mix(c * (I1 / E0), a1 * I1, K1.y * (1.0 - G.onTrain));
  var o = dir + ind;
  o = clamp(o, c * 0.04, c * K4.z + 0.002);
  o = mix(o, c * clamp((I1 + D0 * key * sc) / E0, vec3f(0.05), vec3f(5.0)), G.onTrain);
  giInd = saturate(lum(ind) / max(lum(dir + ind), 1e-5));
  c = o;
  let fg = smoothstep(700.0, 2500.0, t) * bk_farG();
  if (fg > 0.0) {
    let e3 = clamp(log2(y / 0.3) * 0.4, -1.0, 0.5);
    c *= exp2(e3 * fg) * mix(vec3f(1.0), vec3f(0.9, 0.98, 1.12), fg * saturate(-e3 + 0.3));
  }
  c = giCanopyComp(c, giP, giN, t, s, giInd); c = giTrainComp(c, giP, giN, t, s, giInd);
  {
    var H = G; H.boost = 0.0; H.head = 0.0; H.arch = 0.0;
    let lit = G.lit * smoothstep(0.02, 0.15, y);
    GI_MORE
  }
  // Highlights on the timber and rock around the crossing roll off softly, so that grain survives in the brightest sun.
  let K7 = giU[4];
  if (K7.x > 0.0) {
    let Z0 = giU[5]; let Z1 = giU[6];
    let zone = 1.0 - smoothstep(0.7, 1.2, length((giP - Z0.xyz) * Z1.xyz));
    // white water and snow stay as they are
    let dry = mix(1.0, smoothstep(0.06, 0.2, sat), Z1.w);
    let w = zone * dry * (1.0 - fol) * (1.0 - G.onTrain);
    if (w > 0.0) {
      let ex = max(Z0.w, 1e-3);
      let v = max(lum(c), 1e-5) * ex;
      let h = max(log2(v / K7.y), 0.0);
      let ev = (K7.x * h * h / (h + 0.7) + K7.z * smoothstep(0.1, 0.6, v / K7.y)) * w;
      c *= exp2(-ev) * mix(vec3f(1.0), vec3f(1.06, 1.0, 0.9), K7.w * saturate(ev));
    }
  }
  if (K2.y > 0.5) {
    if (K2.y < 1.5) { return I1; } if (K2.y < 2.5) { return vec3f(lit); } if (K2.y < 3.5) { return bnc * 2.0; }
    if (K2.y < 4.5) { return vec3f(1.0 - s); } if (K2.y < 5.5) { return vec3f(giV); } if (K2.y < 6.5) { return c0; } if (K2.y < 7.5) { return sky * 2.0; } return giI0 * 2.0;
  }
  return mix(c0, c, bk_on());
}
`;
//
const FINE = /*wgsl*/ `fn giFine(q: vec3f, n: vec3f) -> vec3f {
  if (giU[47].w < 0.5) { return vec3f(0.0); }
  var F = vec3f(1.0, 0.0, 0.0);
  if (giU[41].x > 0.0) { let e = gnAt(0, q); if (e > 0.0) { F = gnShot(n); F.z *= e * giU[41].x; } }
  if (F.z < 0.99 && giU[41].y > 0.0) { let e = gnAt(1, q); if (e > 0.0) { let G = gnShot(n); let kr = e * giU[41].y * G.z; if (kr > F.z) { F = vec3f(G.xy, kr); } } }
  return F;
}`;
const NOFINE = 'fn giFine(q: vec3f, n: vec3f) -> vec3f { return vec3f(0.0); }';
function comp(s, swap) {
  if (!s.includes('fn bd_apply(')) return s;
  const extra = HOOKS.map(
    ([n, m]) =>
      m.comp || `fn gi${n}Comp(c: vec3f, p: vec3f, n: vec3f, t: f32, s: f32, ind: f32) -> vec3f { return c; }`,
  ).join('\n');
  const R = (a, b, tag) => {
    s = swap(s, a, typeof b === 'string' ? b : b, 'look.' + tag);
  };
  R('struct BG {', 'var<private> giCloud: f32;\n' + world.comp + '\n' + extra + '\nstruct BG {', 'head');
  const i0 = s.indexOf('fn bd_apply(c0: vec3f, G: BG) -> vec3f {'),
    i1 = s.indexOf('return mix(c0, c, bk_on());', i0);
  const body = i0 >= 0 && i1 > i0 ? s.slice(i0, i1) : '';
  const m = body.match(/\n([^\n]*bm_gain\([^\n]*)\n\s*$/);
  if (!m && body.includes('bm_gain(')) GI.stats.missed.push('look.more');
  R(
    'fn bd_apply(c0: vec3f, G: BG) -> vec3f {',
    W.replace('GI_FINE', (near.comp || '').includes('fn gnShot(') ? FINE : NOFINE).replace(
      'GI_MORE',
      m ? m[1].replace(/\bG\b/g, 'H') : '',
    ) + 'fn bd_apply(c0: vec3f, G: BG) -> vec3f { return giApply(c0, G); }\nfn bd_apply0(c0: vec3f, G: BG) -> vec3f {',
    'apply',
  );
  R(
    /return G;\s*\}\s*(?=var<private> giP)/,
    'giCloud = G.s; giGeo(p, n, ray.xyz, t, vis, ovis, G.onTrain);\n  return G;\n}\n',
    'geo',
  );
  //
  R('if (near > 0.0) {\n    // warm bounce', 'if (false) {\n    // warm bounce', 'skip');
  R('G.s = bd_cloud(p) * bk_shade() * (1.0 - G.onTrain);', 'G.s = bd_cloud(p) * bk_shade();', 'train');
  R('G.boost = bmBoost * (1.0 - select(1.0, 0.6, bmBoost > 0.0) * G.onTrain);', 'G.boost = bmBoost;', 'boost');
  R('let F = fieldCoarse(p + n * 2.0 + up * 2.0);', 'var F: Field;', 'skipF');
  R('if (near > 0.0) { G.wv =', 'if (false) { G.wv =', 'skipW');
  //
  R(
    'fn cl_surf(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f { return sdl_deep(cl_surf0(c0, uv, ray), uv, ray); }',
    `fn cl_surf(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f {
  return c0;
}`,
    'deep',
  );
  return s;
}
export default {
  patch: (c, l, swap) => comp(c, swap),
  look(B, eng) {
    GI.LK = LK;
    GI.EV = EV;
    GI.PER = PER;
    GI.orig = { K: { ...B.K }, KO: JSON.parse(JSON.stringify(B.KO)) };
    GI.relook = () => {
      const fix = (o, src) => {
        for (const k of OFF) o[k] = 0;
        o.toe = src.toe + LK.toe;
        o.con = src.con * LK.con;
        o.leLo = src.leLo + LK.lo;
        o.leHi = src.leHi + LK.hi;
        o.sat = src.sat * LK.sat;
        o.split = src.split * LK.split;
        o.shape = src.shape * LK.shape;
      };
      Object.assign(B.K, GI.orig.K);
      for (const k in B.KO) B.KO[k] = { ...GI.orig.KO[k] };
      fix(B.K, GI.orig.K);
      for (const k in B.KO) fix(B.KO[k], { ...GI.orig.K, ...GI.orig.KO[k] });
    };
    GI.relook();
  },
  finalUniform(u, info) {
    if (!info.clean && u[20] > 0 && !GI.noEV) u[2] *= 2 ** ((EV[shotOf(info.fr.t)] || 0) + GI.K.ev);
    if (GI.U[16] > 0 && GI.ub && GI.U[23] !== Math.fround(u[2])) {
      GI.U[23] = u[2];
      GI.dev.queue.writeBuffer(GI.ub, 80, GI.U, 20, 4);
    }
  },
  init(eng) {
    GI.dev = eng.device;
    return {
      frameUniform(U, fr) {
        const p = PER[shotOf(fr.t)];
        put(p ? { ...LK, ...p } : LK);
      },
    };
  },
};
function put(LK) {
  GI.U.set(
    [
      LK.deck,
      LK.thru,
      LK.alb,
      LK.nl,
      LK.rock,
      LK.deep,
      LK.ind,
      LK.away,
      LK.ease,
      LK.dbg,
      LK.sun,
      LK.gilt,
      LK.keep,
      LK.bias,
      LK.gate,
      LK.warm,
      LK.blue,
      LK.chroma,
      LK.top,
      LK.leaf,
    ],
    64,
  );
  GI.U.set([LK.skyK, LK.bK, LK.amin, LK.achroma], 88);
  GI.U.set([LK.sep, LK.sharp, LK.pivot, LK.fine], 92);
  const z = LK.zone;
  GI.U.set(
    [LK.roll, LK.knee, LK.trim, LK.keepW, z[0], z[1], z[2], GI.U[23] || 1, 1 / z[3], 1 / z[4], 1 / z[5], LK.wet],
    16,
  );
}
