//
//
//
import { WISP_STRENGTH, WISP_STRONG } from './wisp-strength.js';
export const WISP = { strength: WISP_STRENGTH, strong: WISP_STRONG };
globalThis.WISP = WISP;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = seed >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

//
export const WISP_DELTA = {
  //
  flTr: 0.03,
  flBounce: 0.1,
  flCrispN: 0,
  flSoft: 0,
  flVary: 0.4,
  flCool: 0.1,
  flRim: 0.1,
  flRelM: 0.2,
  flRelF: 0.2,
  flRelA: 0.08,
  flShade: 0,
  flBias: 0,
  kMidT: -0.1,
  kMeltM: 0.15,
  kThinM: 0.25,
  kMeltN: 0,
  //
  fwM1: -0.1,
  fwP1: -0.05,
  fwPeelN: 0.4,
  fwPeelM: 0.25,
  fwPeelF: 0.2,
  fwTrailM: 0.1,
  fwReach: 0.15,
  fwSpread: 0.06,
  fwFeath: 0.25,
  fwFeathR: 0.1,
  fwSoft: 0,
  fwGauze: 0,
  fwOpenM: 0.2,
  fwOpenF: 0.15,
  fwGlow: 0,
  fwForm: 0.12,
  fwMass: 0.2,
  fwGrad: 0.15,
  fwBias: 0,
};
//
export const WISP_TUNE = {
  burst: 0.35, //
  keep: 0.9, //
  sheet: 1.25, //
  veil: 0.45, //
  count: 0.85, //
  off: 1.18, //
  size: 0.65, //
  edge: 1.7, //
  halo: 0.12, //
  reach: 0.28, //
  open: 2.8, //
  openN: 0.25, //
  thru: 0.18, //
  form: 1.3, //
  tone: 0.12, //
  front: 0.04, //
  young: 0.2, //
  far: 1.0, //
  early: 0.8, //
  light: 0.27, //
};
WISP.delta = WISP_DELTA;
WISP.tune = WISP_TUNE;

//
function bursts(seed, gap) {
  const R = rng(seed),
    T0 = -60,
    DT = 0.1,
    N = 1400,
    A = new Float32Array(N),
    B = [];
  let t = T0 - 5,
    since = 0;
  while (t < T0 + N * DT + 5) {
    const weak = since >= 2 && (since >= 3 || R() < 0.6);
    since = weak ? 0 : since + 1;
    const lead = since === 1;
    B.push([t, weak ? -1 + 0.3 * R() : lead ? 0.7 + 0.3 * R() : 0.05 + 0.5 * R()]);
    t += gap * (0.7 + 0.6 * R());
  }
  for (let i = 0, j = 0; i < N; i++) {
    const x = T0 + i * DT;
    while (B[j + 1][0] <= x) j++;
    A[i] = mix(B[j][1], B[j + 1][1], smooth(B[j][0], B[j + 1][0], x));
  }
  let m = 0;
  for (const v of A) m += v;
  m /= N;
  for (let i = 0; i < N; i++) A[i] -= m;
  return (te) => {
    const f = clamp((te - T0) / DT, 0, N - 1.001),
      i = f | 0;
    return mix(A[i], A[i + 1], f - i);
  };
}

//
export const wispK = () => {
  const k = clamp(+WISP.strength || 0, 0, 2);
  return k <= 1 ? k : 1 + (k - 1) * 0.67;
};

export function wispView(V, P, S, ctx) {
  const v0 = ctx?.param ? ctx.param('pl_wisp', WISP_STRENGTH) : WISP_STRENGTH;
  if (Number.isFinite(v0)) WISP.strength = v0;
  ctx?.engine?.params?.watch?.('pl_wisp', WISP_STRENGTH, (v) => {
    if (Number.isFinite(v)) WISP.strength = v;
  });
  const base = {};
  let last = -1;
  const apply = () => {
    const k = wispK();
    if (k === last && !WISP.dirty) return;
    last = k;
    WISP.dirty = false;
    for (const n in WISP.delta) {
      if (!(n in P)) continue;
      if (!(n in base)) base[n] = P[n];
      P[n] = base[n] + WISP.delta[n] * k;
    }
  };
  WISP.apply = () => {
    WISP.dirty = true;
    apply();
  };
  const b1 = bursts((P.take || 1) * 71 + 5, 0.7),
    b2 = bursts((P.take || 1) * 71 + 9, 1.6);
  V.burst = (te) => mix(b1(te), b2(te), V.k || 0);
  //
  V.ageing = (age) => {
    const a = age / WISP.tune.early;
    return mix(mix(smooth(0.6, 1.8, a), smooth(1.0, 3.0, a), V.mid || 0), smooth(2.5, 7, a), V.k || 0);
  };
  const set0 = V.set,
    adj0 = V.adj,
    keep0 = V.keep,
    size0 = V.size;
  let K = 0;
  V.set = (fr, head, t) => {
    apply();
    set0(fr, head, t);
    K = wispK() * (1 - (V.tight || 0));
    V.wispK = K * mix(1, WISP.tune.far, V.k || 0);
  };
  const swell = (age) => K * V.ageing(age) * mix(0.5, 1, Math.max(V.mid || 0, V.k || 0));
  V.adj = (q, age) => {
    adj0(q, age);
    if (K <= 0) return q;
    const e = swell(age);
    if (e <= 0) return q;
    const s = Math.exp(WISP.tune.burst * e * V.burst(V.now - age)),
      up = 0.8 * (s - 1) * Math.min(q[3], 5);
    q[1] += up;
    q[3] *= s;
    if (V.fsQ) {
      V.fsQ[0] += up;
      V.fsQ[1] *= s;
    }
    return q;
  };
  if (keep0)
    V.keep = (te) => (K > 0 ? clamp(keep0(te) + WISP.tune.keep * swell(V.now - te) * V.burst(te), -1, 1) : keep0(te));
  if (size0)
    V.size = (h, age, r, rf) => {
      const z = size0(h, age, r, rf);
      return K > 0 && V.k > 0 && h.gen ? z * Math.exp(WISP.tune.burst * 0.8 * V.k * swell(age) * V.burst(h.t)) : z;
    };
  return V;
}

//
export const WISP_G = [
  'wk',
  'wSheet',
  'wVeil',
  'wOff',
  'wSize',
  'wEdge',
  'wHalo',
  'wReach',
  'wOpen',
  'wThru',
  'wForm',
  'wTone',
  'wFront',
  'wYoung',
  'wRx',
  'wRy',
  'wRz',
];
export function wispFill(g, V, ref) {
  const T = WISP.tune,
    k = V.wispK || 0,
    k1 = Math.min(k, 1.5);
  g('wk', k);
  const cl = Math.max(V.mid || 0, V.k || 0),
    pm = mix(0.56, 0.75, cl),
    ce = mix(0.47, 1, cl);
  g('wSheet', T.sheet * k1 * pm);
  g('wVeil', T.veil * k1 * pm);
  g('wOff', T.off);
  g('wSize', T.size);
  g('wEdge', T.edge * k * ce);
  g('wHalo', T.halo * k1 * ce);
  g('wReach', T.reach * (0.8 + 0.2 * k));
  g('wOpen', T.open * k * mix(T.openN, 1, Math.max(V.mid || 0, V.k || 0)));
  g('wThru', Math.min(1, T.thru * k));
  g('wForm', T.form * k1 * mix(0.77, 1, cl));
  g('wTone', T.tone * k1 * mix(0.5, 1, cl));
  g('wFront', Math.min(0.8, T.front * k1));
  g('wYoung', T.young);
  g('wRx', ref[0]);
  g('wRy', ref[1]);
  g('wRz', ref[2]);
}
//
export const wispParcelW = (V, age, stage) => smooth(0, 0.5, V.ageing(age)) * (1 - smooth(2.6, 3.3, stage));

export const wispCommon = (NS) => /*wgsl*/ `
fn fwSb(u: f32) -> vec4f { let f = clamp(u * ${NS}.0 - 0.5, 0.0, ${NS - 1}.0 - 0.002); let i = u32(f); return mix(fw.sb[i], fw.sb[i + 1u], f - f32(i)); }
`;

//
export const wispParcel = /*wgsl*/ `
  if (li >= 4u) {
    var o2: FWP; o2.col = vec4f(0.0); o2.c = vec4f(C, 1.0); o2.t = vec4f(1.0, 0.0, 0.0, 1.0);
    let veil = li == 5u;
    let h4 = fwR3(u32(A.k.x) * 613u + li * 71u); let h5 = fwR3(u32(A.k.x) * 389u + li * 29u + 5u);
    let amt = select(g_wSheet(), g_wVeil(), veil) * A.e.w;
    let sg2 = A.k.w;
    let bst = A.v.w;
    let grow2 = saturate((sg2 + 1.0) / 3.0);
    var wt = select(1.0 - smoothstep(1.8, 2.7, sg2), smoothstep(0.25, 0.6, grow2), veil);
    wt *= select(clamp(0.7 + 0.9 * bst, 0.1, 1.3), clamp(0.7 - 0.6 * bst, 0.2, 1.4), veil);
    if (amt * wt < 0.004) { outp[wg.x * 6u + li] = o2; return; }
    let nrm2 = vec2f(-d2.y, d2.x) * select(1.0, -1.0, d2.x < 0.0);
    let len2 = A.m.x;
    // fixed placement around the anchor: the per-frame outline fit (env2) would make these jump
    let hhS = min(clamp(mix(1.1, 1.1, 1.0 - g_near()) * R, R * 0.8, R * 1.6), len2 * mix(1.0, 0.75, g_near()) * (1.0 - 0.2 * g_far()));
    let md2 = 0.0; let hh2 = hhS;
    var c2: vec2f; var t2: vec2f; var rad2: f32; var st2: f32; var ero2: f32; var kind2: u32;
    if (!veil) {
      // sheet wrapped over the crown, rolling off downwind as it ages
      let low = h5.y < 0.25;
      let ang = mix(2.0, 0.6, h4.x) - 0.5 * grow2;
      let n2 = normalize(d2 * cos(ang) + nrm2 * sin(ang) * select(1.0, -0.8, low));
      let erS = min(mix(mix(1.3, 1.1, 1.0 - g_near()), 1.1, g_far()), len2 * 1.6 / R); let er = erS;
      c2 = n2 * R * er * (g_wOff() + 0.3 * grow2) + d2 * len2 * 0.2 * grow2;
      let tg2 = vec2f(-n2.y, n2.x) * select(1.0, -1.0, dot(vec2f(-n2.y, n2.x), d2) < 0.0);
      t2 = normalize(tg2 + d2 * 0.5 + n2 * 0.25);
      rad2 = len2 * g_wSize() * mix(0.8, 1.2, h4.y); st2 = mix(1.2, 1.6, h4.z); ero2 = 0.1 + 0.45 * grow2; kind2 = u32(h5.x * 2.99);
    } else {
      let lv2 = mix(0.0, 1.1, h4.x);
      c2 = vec2f(0.0, md2 * 0.7) + nrm2 * lv2 * hh2 + d2 * len2 * mix(0.2, 0.8, h4.y) * (0.5 + 0.5 * grow2);
      t2 = normalize(d2 + nrm2 * (0.1 + 0.3 * (h4.z - 0.3)));
      rad2 = len2 * g_wSize() * mix(1.0, 1.4, h5.y); st2 = mix(1.5, 2.0, h4.z); ero2 = 0.35 + 0.4 * grow2; kind2 = select(2u, 1u, h5.x > 0.5);
    }
    var p2 = C + VB[0] * c2.x + VB[1] * c2.y + VB[2] * (h5.z - 0.6) * 1.2 * R;
    p2.y = max(p2.y, C.y + md2 * 0.7 - hh2 * (g_low() + 0.5));
    p2 += fwCurl((p2 - A.v.xyz * A.d.w) / mix(mix(160.0, 50.0, g_near()), 400.0, g_far())) * 0.5 * len2 * g_turb();
    let toP2 = p2 - frame.camPos.xyz; let dist2 = length(toP2);
    let rel2 = dot(p2 - C - VB[1] * md2, VB[1]) / max(hh2, 0.5);
    let col2 = mix(pal[0].rgb, vec3f(lum(pal[0].rgb)), 0.5) * vec3f(1.02, 1.0, 0.98) * g_gain();
    let sh2 = mix(mix(pal[1].rgb, vec3f(lum(pal[1].rgb)), 0.5), lum(col2) * g_shade() * vec3f(0.9, 0.98, 1.12), 0.6);
    let tau2 = amt * wt * g_dens() * mix(0.7, 1.3, h5.y) * smoothstep(1.0, 4.0, dist2 - rad2) * mix(0.6, 1.0, saturate(dl * 2.0));
    let flip2 = select(0.0, 1.0, (t2.x * nrm2.y - t2.y * nrm2.x) > 0.0);
    o2.c = vec4f(p2, rad2); o2.col = vec4f(col2, tau2); o2.t = vec4f(VB[0] * t2.x + VB[1] * t2.y, st2);
    o2.s = vec4f(f32(kind2 * 4u) + 2.0 * floor(h5.x * 1.99) + flip2, saturate(ero2), select(3.0, 4.0, veil), (h5.z - 0.5) * 0.3);
    o2.l = vec4f(sh2, g_bias() - 0.03 + g_form() * 1.5 * clamp(rel2 - 0.3, -1.2, 1.0) + (h4.z - 0.5) * 0.3);
    outp[wg.x * 6u + li] = o2; return;
  }
`;

//
//
export const wispComp = /*wgsl*/ `
struct WLO { b: vec4f, z: vec4f, edge: f32 };
fn wlLin(v: f32) -> f32 { let y = pow(clamp(v, 0.02, 0.985), 2.2); let z = pow(max(pow(y, -0.85) - 1.0, 1e-4), -1.17647); return pow(z, 0.68966) / 1.6; }
fn wlVal(x: f32) -> f32 { let z = pow(max(x, 1e-5) * 1.6, 1.45); let y = z * pow(1.0 + pow(z, 0.85), -1.17647); return pow(y, 0.4545); }
fn wlBody(b0: vec4f, b: vec4f, z: vec4f, uv: vec2f) -> WLO {
  var o: WLO; o.b = b; o.z = z; o.edge = 0.0;
  let m = frame.viewProj; let fwd = normalize(vec3f(m[0].w, m[1].w, m[2].w));
  let inside = b.a > 0.003 && z.z > 0.0;
  var cz = dot(vec3f(g_wRx(), g_wRy(), g_wRz()) - frame.camPos.xyz, fwd);
  if (inside) { cz = 1.0 / z.z; }
  if (cz < 0.5) { return o; }
  var p = fwAt(uv, cz);
  let rd = normalize(p - frame.camPos.xyz);
  let dn0 = dot(rd, fw.az.xyz);
  let oc = dot(frame.camPos.xyz - fw.o.xyz, fw.az.xyz);
  if (!inside && abs(dn0) > 0.3) {
    for (var i = 0; i < 2; i++) {
      let s0 = fwSp(fwU(fwLoc(p).x));
      let tz = (s0.y - oc) / dn0;
      if (tz > 0.5) { p = frame.camPos.xyz + rd * tz; }
    }
    cz = max(dot(p - frame.camPos.xyz, fwd), 0.5);
  }
  let l = fwLoc(p); let u = fwU(l.x); let sb = fwSb(u); let sa = fwSa(u);
  let ag = sb.x; let gate = max(ag, g_wYoung() * sb.z);
  if (gate <= 0.002) { return o; }
  let R = max(sa.y, 0.6);
  let sp = fwSp(u);
  let hgt = (l.y - sp.x) / R;
  if (!inside && (abs(hgt) > 6.0 || abs(l.z - sp.y) / R > 8.0)) { return o; }
  let rp = clamp(R * g_wReach() * (0.6 + 0.6 * ag) / (cz * fw.res.z), 1.5, 24.0);
  let key = vec2f(g_kx(), g_ky()); let lee = vec2f(g_lx(), g_ly());
  let sh = -(lee * 0.7 + vec2f(0.0, -0.3)) * rp;
  var acc = vec4f(0.0); var cov = 0.0; var up = 0.0; var dn = 0.0; var iz = 0.0; var zw = 0.0; var vel = vec2f(0.0);
  for (var i = 0; i < 12; i++) {
    let a = f32(i) * 2.39996; let dir = vec2f(cos(a), sin(a)); let r = rp * sqrt((f32(i) + 0.5) / 12.0);
    let q = textureSampleLevel(fB, sLin, uv + dir * r / fw.res.xy, 0.0);
    cov += q.a;
    let dk = dot(dir, key); up += q.a * max(dk, 0.0); dn += q.a * max(-dk, 0.0);
    let uv2 = uv + (dir * r * 1.2 + sh) / fw.res.xy;
    let q2 = textureSampleLevel(fB, sLin, uv2, 0.0);
    acc += q2 + q;
    if (!inside && i % 3 == 0 && q2.a > 0.05) {
      let zz = textureLoad(fZ, clamp(vec2i(uv2 * fw.res.xy), vec2i(0), vec2i(fw.res.xy) - 1), 0);
      if (zz.z > 0.0) { iz += zz.z * q2.a; zw += q2.a; vel = zz.xy; }
    }
  }
  cov /= 12.0;
  if (acc.a < 0.02) { return o; }
  let avg = acc.rgb / acc.a; let wide = acc.a / 24.0;
  // pattern fixed in the carried air on a steady sheet, drawn out along the trail
  var ps = p;
  if (inside && abs(dn0) > 0.25) { let t0 = distance(p, frame.camPos.xyz); ps = frame.camPos.xyz + rd * clamp((sp.y - oc) / dn0, t0 - 3.0 * R, t0 + 3.0 * R); }
  let ch = (ps - vec3f(g_wx(), 0.5, g_wz()) * fw.o.w) / (g_ptile() * 1.3);
  let ch2 = vec3f(dot(ch, fw.ax.xyz) * 0.5 + 0.15 * ch.y, ch.y, dot(ch, fw.az.xyz) * 0.7);
  let n1 = textureSampleLevel(fS, sRep, ch2 + 0.41, 2.0);
  let n2 = textureSampleLevel(fS, sRep, ch2 * 2.1 + (n1.wxy - 0.5) * 0.5 + 0.7, 1.5);
  let nz = clamp((n1.x * 0.6 + n1.w * 0.2 + n2.x * 0.3 - 0.55) * 5.0, -1.5, 1.5);
  let ex = max(frame.tm.y, 0.05);
  let form = clamp((dn - up) / (dn + up + 0.8), -1.0, 1.0);
  let warm = vec3f(1.03, 1.0, 0.97);
  let cool = vec3f(0.9, 0.98, 1.14);
  // broken fringe outside, mostly off the top and lee
  let leeK = mix(0.4, 1.2, smoothstep(-1.0, 0.8, hgt));
  let ha = min(saturate(wide * 1.6 * g_wHalo() * gate * leeK * smoothstep(-0.8, 1.0, nz + 0.3) * 1.4), 0.5);
  let ay = max(lum(avg), 1e-4);
  let av = wlVal(ay * ex);
  let hv = clamp(mix(av, max(av, 0.84), g_wThru() * 0.6) + g_wForm() * 0.15 * form, 0.3, 0.92);
  let hc = mix(avg / ay, mix(cool, warm, saturate(0.6 + form)), 0.5) * wlLin(hv) / ex;
  var col = hc; var al = 0.0;
  if (inside) {
    let rel = cov / max(b0.a, 0.35);
    let edge = saturate((1.0 - rel) * 2.0 + 0.25 * nz) * smoothstep(0.02, 0.25, 1.0 - rel);
    o.edge = edge * gate;
    let side = mix(0.6, 1.4, saturate(0.5 - 0.8 * form));
    let weak = smoothstep(0.1, 1.2, -sb.y * 1.1 + 0.5 * nz + 0.4 * edge - 0.1);
    let fall = g_wEdge() * gate * edge * side + g_wOpen() * ag * weak;
    let tau0 = -log(max(1.0 - b.a, 0.04));
    al = mix(b.a, min(b.a, 1.0 - exp(-tau0 * exp(-fall))), smoothstep(0.0, 0.25, fall));
    let c0 = b.rgb / b.a;
    let y = max(lum(c0), 1e-4);
    // sunlight carried through thin vapor on the lit side; thick cores keep their shade
    let thin = saturate(max(1.0 - smoothstep(0.3, 0.85, al), 0.7 * edge));
    let th = g_wThru() * thin * gate * mix(0.25, 1.0, saturate(0.5 + 1.2 * form));
    let v = wlVal(y * ex);
    var v2 = mix(v, max(v, 0.87), th * 0.7);
    let dv = g_wForm() * 0.12 * form * ag + g_wTone() * (0.7 * sb.y + 0.4 * nz) * ag;
    v2 += dv * (1.0 - smoothstep(0.84, 0.92, v2) * step(0.0, dv)) * (0.4 + 0.6 * smoothstep(0.4, 0.55, v2 + 0.2 * step(0.0, dv)));
    col = mix(c0 / y, warm, 0.5 * th) * wlLin(v2) / ex;
  }
  let hz = select(1.0 / cz, iz / max(zw, 1e-4), zw > 0.0);
  let hb = ha * (1.0 - al) * select(smoothstep(0.9, 1.0, z.w * hz), 1.0, inside);
  let a2 = al + hb;
  if (a2 < 0.002) { return o; }
  o.b = vec4f(col * al + hc * hb, a2);
  if (!inside) { o.z = vec4f(vel, select(1.0 / cz, iz / max(zw, 1e-4), zw > 0.0), z.w); }
  return o;
}
`;
