const f = (v) => (+v).toFixed(5);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const MARK = 2097152;
export const MIDMARK = 1048576;
export const HAND = {
  shots: ['wide'],
  offer: 0.0095,
  reach: 0.0135,
  fade: [0.008, 0.012],
  slantCap: [0.016, 0.026],
  gap: 0.004,
  felt: 0.17,
  knot: 1.5,
  hot: 1,
  taper: 0.08,
  lip: 0.004,
  ease: 0.005,
  round: 0.0012,
  roundDrop: 0.0012,
  corner: 0.022,
  knotCorner: 0.026,
  knotR: 0.0045,
  tilt: [0.2, 0.5],
  odd: 0.07,
  shoulder: [0, 0],
  shoulder2: [0, 0],
  shW: 0,
  shD: 0,
  shGain: 1,
  shLift: 0.04,
  shSheen: 3,
  hotW: 1,
  deep: 1,
  open: 0,
  k: 1,
  more: 0,
  depth: [0.0002, 0.0008],
  thr: [0.4, 0.6, 0.85],
  openAt: [0.45, 0.75],
  tone: [0.55, 1.35],
  burnt: 0.35,
  feltGain: 1,
  widthK: 1,
  paintAt: [1.6, 2.7],
  gain: 1.12,
  width: 1.15,
  soft: 1.2,
  hold: 1.6,
  sub: 0.4,
  subAt: [1.5, 4],
  side: 0.8,
  cheap: false,
  noSmear: false,
  noFan: false,
};
let wx = null,
  smears = null,
  TS = null,
  DS = null;
/*                                                                                */
export function handOf(env, S) {
  if (S.hand === false) return null;
  const m = env.mods?.['dense-tiles'];
  if (!m || m.legacy) return null;
  const G = globalThis.__cfg || {},
    c = isObj(env.ctx?.cfg) ? env.ctx.cfg : {};
  const O = Object.assign(
    {},
    m.defaults || {},
    ...[
      env.all?.['dense-tiles'],
      G.outside?.['dense-tiles'],
      G.outside?.parts?.['dense-tiles'],
      c['dense-tiles'],
      G['dense-tiles'],
      G.denseTiles,
      G.lod?.tiles,
    ].filter(isObj),
  );
  if (!isObj(O.seat) || O.pass === false || O.dense === false || O.seat.on === false) return null;
  const H = { ...HAND };
  const k = TS ? TS.tileStrength(env) : 1,
    more = TS ? TS.stronger(k) : 0,
    lo = Math.min(1, k);
  H.k = k;
  H.more = more;
  let Q = null,
    Q1 = null;
  try {
    if (DS?.seatAt && m.defaults?.pass !== undefined) {
      Q = DS.seatAt(k, O.seat);
      Q1 = DS.seatAt(1, O.seat);
    }
  } catch {
    Q = Q1 = null;
  }
  const src = Q || O.seat;
  const theirs = Array.isArray(src.shots) ? src.shots : Array.isArray(src.shot) ? src.shot : null;
  if (theirs) H.shots = H.shots.filter((n) => theirs.includes(n));
  const given = isObj(O.seat.hand) ? O.seat.hand : {};
  const mix = (a, b) => a + (b - a) * more,
    num = (v) => typeof v === 'number' && isFinite(v);
  const pair = (v) => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]);
  const second = (n) =>
    given[n + '2'] ?? given[n + 'Strong'] ?? given[n + 'Stronger'] ?? given.stronger?.[n] ?? given.strong?.[n];
  const pick = (d, ...names) => {
    const qn = names.find((n) => num(Q?.[n])),
      q = qn && Q[qn];
    for (const n of names) {
      const v = given[n],
        v2 = second(n);
      if (num(v) && num(v2)) return mix(v, v2);
      if (pair(v)) return mix(v[0], v[1]);
      if (num(v)) return qn && num(Q1?.[qn]) && Math.abs(Q1[qn] - v) < 1e-9 ? q : v;
    }
    return qn ? q : d;
  };
  const list = (len, ...names) => {
    for (const o of [given, Q || {}])
      for (const n of names) {
        const v = o[n];
        if (!Array.isArray(v) || v.length !== len || !v.every(num)) continue;
        const v2 = o === given ? second(n) : null;
        return Array.isArray(v2) && v2.length === len ? v.map((x, i) => mix(x, v2[i])) : v;
      }
  };
  for (const key of ['gap', 'felt', 'knot', 'hot', 'taper', 'odd']) H[key] = pick(H[key], key);
  H.hotW = pick(mix(1, 1.3), 'spread', 'hotW');
  H.deep = pick(mix(1, 1.35), 'deep');
  H.open = pick(mix(0.001, 0.0025) * lo, 'open');
  H.round = H.roundDrop = pick(H.round, 'rim');
  const sh = given.shoulder,
    sh2 = pair(second('shoulder')) ? second('shoulder') : sh;
  const mx = given.shoulderMax ?? given.max,
    mx2 = second('shoulderMax') ?? second('max') ?? mx;
  const near = (a, b) => Math.abs(a - b) <= Math.abs(b) * 0.06 + 1e-5;
  if (pair(mx)) {
    H.shW = mix(mx[0], mx2[0]);
    H.shD = mix(mx[1], mx2[1]) * lo;
  } else if (pair(sh)) {
    const w = mix(sh[0], sh2[0]),
      d = mix(sh[1], sh2[1]);
    if (Q && num(Q.shoulder) && (near(w, Q.shoulder) || (near(w, Q.shoulder * 0.7875) && near(d, Q.drop * 0.744)))) {
      H.shW = Q.shoulder;
      H.shD = Q.drop;
    } else {
      H.shW = (w / 0.7875) * (0.5 + 0.5 * lo);
      H.shD = (d / 0.744) * lo;
    }
  } else {
    H.shW = pick(0, 'shoulder');
    H.shD = pick(0, 'drop');
  }
  H.shGain = pick(1, 'gain', 'shGain');
  H.shLift = pick(Q ? 0.02 : 0.04, 'lift', 'shLift');
  H.shSheen = pick(Q ? 1.5 : 3, 'sheen', 'shSheen');
  const fd = list(2, 'feltDepth', 'jointDepth', 'depths') || list(4, 'feltDepth', 'jointDepth', 'depths');
  if (fd) H.depth = [fd[0], fd[fd.length - 1]];
  else {
    const d1 = pick(0, 'feltDepth', 'jointDepth');
    if (d1 > 0) H.depth = [d1 * 0.4, d1 * 1.6];
  }
  H.thr = list(3, 'thresholds', 'thr', 'hotAt', 'classes') || H.thr;
  H.tone = list(2, 'tone', 'contrast', 'each') || H.tone;
  H.burnt = pick(H.burnt, 'burnt', 'burntTone');
  const oa = list(2, 'openAt');
  H.openAt = oa || [pick(H.openAt[0], 'openAt'), pick(H.openAt[0], 'openAt') + 0.3];
  H.feltGain = pick(1, 'feltGain');
  H.widthK = pick(1, 'widthK');
  if (Array.isArray(Q?.errors) && Q.errors[3] > 0)
    H.fade = [Math.min(0.009, Math.max(0.006, Q.errors[3] - 0.001)), 0.012];
  for (const key of ['fade', 'slantCap', 'paintAt']) H[key] = list(2, key) || H[key];
  for (const key of ['corner', 'knotCorner', 'knotR']) H[key] = pick(H[key], key);
  const rich = TS?.tileRich ? TS.tileRich(env) : 0;
  if (rich > 0) {
    H.RS = TS.richShoulder(rich);
    H.open *= H.RS.open;
    H.shW *= H.RS.w;
    H.shD *= H.RS.d;
    H.shLift *= H.RS.lift;
    H.rich = rich;
  }
  if (rich > 0 && TS.tileMid && TS.tileMacro(env) > 0 && TS.tileMid(env) > 0) H.mid = true;
  if (isObj(S.hand)) Object.assign(H, S.hand);
  return H;
}
export async function loadSmears() {
  if (!TS)
    try {
      TS = await import('../tile-strength.js');
    } catch {
      TS = null;
    }
  if (!DS)
    try {
      DS = await import('../dense-tiles/seat.js');
    } catch {
      DS = null;
    }
  if (wx) return;
  try {
    wx = (await import('../weathering/fields.js')).layout;
  } catch {
    wx = null;
  }
}
/*                                                                                             */
export function smearsOf(env) {
  if (!wx) return [];
  const key = [env.profile.R, env.profile.x0, env.wear].join();
  if (smears?.key === key) return smears.L;
  const L = [];
  try {
    const W = wx({ ...env, cfg: { seed: 41 } });
    for (const s of W.smears) {
      const th = W.pr.centre - ((s.b / W.R) * 180) / Math.PI;
      if (s.x < 2 || s.x - s.run > 16 || th < 60 || th > 140 || s.g < 0.1) continue;
      L.push({ x: s.x, b: Math.abs(s.b), run: s.run, k: s.k, wid: s.wid });
    }
  } catch (e) {
    console.warn('tiles: no smears for the hand-over', e?.message || e);
  }
  smears = { key, L };
  return L;
}
export function handCode(H, list = []) {
  const W = H.taper - H.ease,
    drop = 0.035 - H.lip,
    n = list.length;
  const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
  const box = n
    ? [
        Math.min(...list.map((s) => s.x - s.run)) - 0.1,
        Math.max(...list.map((s) => s.x)) + 0.6,
        Math.min(...list.map((s) => s.b)) - 0.7,
        Math.max(...list.map((s) => s.b + (s.run * s.k) / 0.55)) + 0.7,
      ]
    : [];
  const hot =
    n && H.hot > 0 && !H.noSmear
      ? `
const th_sm: array<vec4f, ${n}> = array<vec4f, ${n}>(${list.map((s) => v4([s.x, s.b, 1 / s.run, s.k / 0.55])).join(', ')});
const th_sw: array<vec2f, ${n}> = array<vec2f, ${n}>(${list.map((s) => `vec2f(${f(s.wid * 1.1 * H.hotW)}, ${f(1 / Math.hypot(1, s.k / 0.55))})`).join(', ')});
//                                                                                                           
fn th_hot(x: f32, b: f32) -> f32 {
  if (x < ${f(box[0])} || x > ${f(box[1])} || b < ${f(box[2])} || b > ${f(box[3])}) { return 0.0; }
  var h = 0.0;
  for (var i = 0; i < ${n}; i++) {
    let s = th_sm[i];
    let t = (s.x - x) * s.z;
    if (t < -0.3 || t > 0.95) { continue; }
    let tc = max(t, 0.0);
    let dd = select(abs(b - s.y - (s.x - x) * s.w) * th_sw[i].y, length(vec2f(x - s.x, b - s.y)), t < 0.0);
    if (dd > ${f(0.9 * H.hotW)}) { continue; }
    let w = ${f(0.06 * H.hotW)} + th_sw[i].x * (0.35 + 1.4 * sqrt(tc));
    h = max(h, (1.0 - mk_ss(w * 0.6, w * 1.4, dd)) * (1.0 - mk_ss(0.55, 0.95, tc)));
  }
  return h * ${f(H.hot)};
}`
      : 'fn th_hot(x: f32, b: f32) -> f32 { return 0.0; }';
  return /* wgsl */ `
const th_HW = ${f(H.gap / 2)};
const th_FELT = vec3f(1.0, 0.985, 0.955) * ${f(H.felt * H.gain * H.feltGain)};
${hot}
//                                    
fn th_h2(i: vec2i, s: u32) -> f32 { return f32(mk_pcg((bitcast<u32>(i.x) * 0x27d4eb2du) ^ (bitcast<u32>(i.y) * 0x85ebca6bu) ^ (s * 0x165667b1u))) / 4294967296.0; }
fn th_n2(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let fr = fract(p); let u = fr * fr * (3.0 - 2.0 * fr);
  return mix(mix(th_h2(i, s), th_h2(i + vec2i(1, 0), s), u.x), mix(th_h2(i + vec2i(0, 1), s), th_h2(i + vec2i(1, 1), s), u.x), u.y) * 2.0 - 1.0;
}
//                                                                                                           
//                                                                                        
fn th_ref() -> f32 { return select(1.0, OF.res.y / 1080.0, OF.res.y > 0.0); }
//                                                                              
fn th_px(c: SkCtx) -> f32 { return sqrt(max(abs(dot(cross(c.dpx, c.dpy), c.V)), 1e-10)) * th_ref(); }
//                                                             
fn th_k(px: f32, fpm: f32) -> f32 { return (1.0 - mk_ss(${f(H.fade[0])}, ${f(H.fade[1])}, px)) * (1.0 - mk_ss(${f(H.slantCap[0])}, ${f(H.slantCap[1])}, fpm * th_ref())); }
//                                           
fn th_tilt(id: vec2i, seed: u32) -> vec2f {
  let q = skn_r4(skn_h(id, seed + 2501u));
  let an = q.z * 6.2832;
  return vec2f(cos(an), sin(an)) * radians(select(${f(H.tilt[0])}, 0.7, q.x < ${f(H.odd)}) + 0.3 * q.y);
}
fn th_ramp(d: f32) -> f32 { return ${f(drop / W)} * (1.0 - saturate((d - ${f(W - H.ease)}) / ${f(2 * H.ease)})); }
//                                                                                 
fn th_joint(mid: vec2f, seed: u32, hot: f32, drift: f32) -> vec2f {
  let key = vec2i(round(mid * 40.0));
  let er = f32((skn_h(key, seed + 31u) >> 16u)) / 65535.0; let e2 = skn_r4(skn_h(key, seed + 977u));
  let hv = ${H.rich ? 'min(0.55, hot * 0.45 + (e2.x - 0.5) * 0.4)' : 'hot + (e2.x - 0.5) * 0.3'};
  let v = min(3.0, floor(er * 4.0));
  var dep = ${f(H.depth[0])} + ${f((H.depth[1] - H.depth[0]) / 3)} * clamp(floor((0.5 + 0.6 * drift + 0.7 * (er - 0.5)) * 4.0), 0.0, 3.0);
  if (hv > ${f(H.thr[2])}) { dep = (0.0075 + 0.0008 * v) * ${f(H.deep)}; } else if (hv > ${f(H.thr[1])}) { dep = (0.0045 + 0.0007 * v) * ${f(H.deep)}; } else if (hv > ${f(H.thr[0])}) { dep = (0.0026 + 0.0003 * v) * ${f(H.deep)}; }
  return vec2f(dep, mix(${f(H.tone[0])}, ${f(H.tone[1])}, saturate(0.5 + 0.9 * (e2.z - 0.5) - 0.6 * drift)));
}
struct ThJ { cov: f32, dark: f32, col: vec3f, sh: f32, cav: f32 };
//                                                                                                                 
fn th_cover(d: f32, n: vec2f, J: vec2f, V2: vec3f, L2: vec3f, fj: f32, ex: f32) -> ThJ {
  var o: ThJ;
  let dep = J.x; let g = th_HW + ex;
  //                                                                      
  let u = saturate(dep / ${f(H.roundDrop)});
  let open = g + ${f(H.round)} * (1.0 - sqrt(max(1.0 - u * u, 0.0)));
  let across = abs(dot(V2.xy, n)) / max(V2.z, 0.06);
  let seen = max(2.0 * open - max(dep - 0.0006, 0.0) * across, 0.0) * ${f(H.width * H.widthK)};
  let fw = fj * ${f(H.soft)};
  let cap = g * ${f(H.hold)};
  let hw = max(seen * 0.5, min(fw * 0.5, cap));
  o.cov = select(0.0, mk_line(d, hw, fw) * min(1.0, seen * 0.5 / hw), seen > 1e-5);
  let hid = max(2.0 * open - seen, open) * mk_ss(0.0025, 0.005, dep);
  let hd = max(open, min(fw * 0.5, cap));
  o.dark = mk_line(d, hd, fw) * min(1.0, hid * 0.5 / hd);
  let sky = th_HW / sqrt(th_HW * th_HW + dep * dep);
  o.col = th_FELT * J.y * mix(1.0, ${f(H.burnt)}, mk_ss(0.0018, 0.006, dep)) * mix(0.5, 1.0, sky);
  //                                                
  let lit = (g * 2.0 + 0.0015) - max(dep - 0.0006, 0.0) * abs(dot(L2.xy, n)) / max(L2.z, 0.02);
  o.sh = select(0.0, (1.0 - saturate((lit - 0.0015) / (g * 2.0))) * 0.85, L2.z > 0.0);
  o.cav = mix(0.3, 1.0, sky) * mix(0.4, 1.0, sky);
  return o;
}
`;
}
