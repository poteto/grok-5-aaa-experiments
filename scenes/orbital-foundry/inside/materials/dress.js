//
import { finishIndex, ROLES } from '../lib/api.js';

const PAINT = 1,
  CLOTH = 2,
  FOIL = 3,
  METAL = 4,
  RUBBER = 5,
  CARBON = 6,
  TURNED = 7;
//
const HAND = 1,
  HEAT = 2,
  SKIN = 4,
  BIG = 8,
  WRAP = 16,
  PLAIN = 32,
  SCORCH = 64,
  WORN = 128;

const F = (k, c, r, m = 0, w = 0.3, fl = 0) => ({ k, c, r, m, w, fl });
const mul = (f, s) => ({ ...f, c: f.c.map((v) => v * s) });
const add = (f, fl, w) => ({ ...f, fl: f.fl | fl, w: w ?? f.w });

const LOOKS = {
  //
  flight: {
    white: F(PAINT, [0.6, 0.595, 0.575], 0.55),
    cloth: F(CLOTH, [0.6, 0.595, 0.575], 0.85, 0, 0.3),
    alloy: F(METAL, [0.64, 0.65, 0.67], 0.4, 0.95),
    titanium: F(METAL, [0.5, 0.5, 0.52], 0.4, 0.9),
    steel: F(METAL, [0.3, 0.31, 0.33], 0.42, 0.9),
    gold: F(FOIL, [0.8, 0.5, 0.18], 0.4, 0.95),
    silver: F(FOIL, [0.6, 0.61, 0.63], 0.4, 0.95),
    collar: F(TURNED, [0.4, 0.41, 0.43], 0.4, 1, 0.4),
    brass: F(METAL, [0.85, 0.62, 0.3], 0.32, 1),
    bright: F(TURNED, [0.88, 0.88, 0.89], 0.24, 1),
    nozzle: F(TURNED, [0.42, 0.38, 0.36], 0.4, 0.9),
    accent: F(PAINT, [0.3, 0.055, 0.02], 0.55),
    gear: F(METAL, [0.4, 0.37, 0.33], 0.44, 1, 0.9, HAND),
    body: F(PAINT, [0.05, 0.075, 0.12], 0.5, 0, 0.5, HAND),
    coat: F(METAL, [0.3, 0.32, 0.35], 0.4, 0.95),
    body2: F(METAL, [0.2, 0.21, 0.23], 0.42, 0.9),
    carriage: F(METAL, [0.46, 0.47, 0.49], 0.38, 0.9, 0.6, HAND),
    frame: F(METAL, [0.34, 0.36, 0.39], 0.38, 1),
    frame2: F(METAL, [0.24, 0.25, 0.27], 0.42, 1),
    rig: F(PAINT, [0.09, 0.1, 0.115], 0.5, 0, 0.5, HAND),
    rig2: F(METAL, [0.5, 0.51, 0.53], 0.38, 0.9, 0.6, HAND),
    saddle: F(METAL, [0.36, 0.35, 0.34], 0.46, 1, 0.9, HAND),
    shell: F(PAINT, [0.6, 0.6, 0.59], 0.55),
    shellBare: F(METAL, [0.62, 0.64, 0.67], 0.36, 1),
    rubber: F(RUBBER, [0.05, 0.05, 0.052], 0.62),
    char2: F(CLOTH, [0.05, 0.05, 0.055], 0.8),
    carbon: F(CARBON, [0.035, 0.036, 0.04], 0.5),
    arrive: ['alloy', 'cloth', 'goldT', 'white', 'alloy'],
    seated: {
      a0: 'titanium',
      a1: 'silver',
      a2: 'titanium',
      b0: 'steel',
      b1: 'goldT',
      b2: 'cloth',
      b3: 'alloy',
      c0: 'steel',
      c1: 'titanium',
      c2: 'cloth',
      c3: 'white',
    },
    wear: 0.8,
  },
};

const b = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n);

export function makeDress(look) {
  const L = LOOKS[look];
  const get = (k) => (k.endsWith('T') && L[k.slice(0, -1)] ? add(L[k.slice(0, -1)], WRAP) : L[k]);
  let gate = 0;
  const pack = (f, e) => ({
    user: [
      (f.k | (gate << 24) | (f.fl << 4) | (b(f.m, 63) << 12) | (b((f.w * L.wear) / 1.5, 63) << 18)) >>> 0,
      (b(f.c[0], 255) | (b(f.c[1], 255) << 8) | (b(f.c[2], 255) << 16) | (b(f.r, 255) << 24)) >>> 0,
    ],
    extra: e,
  });
  function hull(n, f, t, lo, hi, bay) {
    const x = (lo[0] + hi[0]) / 2,
      az = bay ? 40 : 0,
      span = hi[0] - lo[0];
    const skinE = [lo[0], hi[0], 0, az];
    const rel = t[1];
    if (/^(quilt-blanket|skin-backing|shield-panel|hull-plate)$/.test(n)) {
      let key,
        base = f === 4 ? 1.1 : f === 1 ? 1.6 : f === 7 ? 0.95 : 0.85;
      if (!bay) key = L.arrive[x < -5.2 ? 0 : x < -2.1 ? 1 : x < 1.4 ? 2 : x < 4.3 ? 3 : 4];
      else {
        const s = L.seated;
        key =
          x < -91.2
            ? s.a0
            : x < -81.7
              ? s.a1
              : x < -79
                ? s.a2
                : x < -76.2
                  ? s.b0
                  : x < -71.6
                    ? s.b1
                    : x < -66.7
                      ? s.b2
                      : x < -64
                        ? s.b3
                        : x < -61.2
                          ? s.c0
                          : x < -59.4
                            ? s.c1
                            : x < -53.6
                              ? s.c2
                              : s.c3;
      }
      let o = get(key);
      if (n === 'skin-backing' && o.fl & WRAP) return [mul(o, 0.92), [lo[0], hi[0], 0, az + (bay ? 100 : 0)]];
      if (n === 'skin-backing') return [mul(add(o, PLAIN, 0), o.k === FOIL ? 0.7 : o.k === METAL ? 0.6 : 0.75), skinE];
      if (f === 5 && !(o.fl & WRAP)) return [L.gold, skinE];
      const v = o.fl & WRAP ? 1 : 1 + Math.max(-0.08, Math.min(0.08, (rel / base - 1) * 0.6));
      o = mul(o, v);
      //
      return [add(o, SKIN), [lo[0], hi[0], 0, az + (bay ? 100 : 0)]];
    }
    if (n === 'livery-band')
      return span < 0.6 ? [add(L.accent, SKIN, 0.4), skinE] : [add(mul(L.steel, 0.9), SKIN), skinE];
    if (n === 'mating-collar') {
      //
      const joints = bay ? [-94, -79, -64, -49] : [7];
      const j = joints.reduce((p, q) => (Math.abs(q - x) < Math.abs(p - x) ? q : p));
      return [add(L.collar, HEAT), [j, bay ? 0.75 : 0.32, bay ? 0.85 : 0.45, az]];
    }
    if (n === 'weld-land') return [add(L.steel, HEAT), [x, 0.5, bay ? 1 : 0.3, az]];
    if (bay && /bulkhead-web|receiver-(seat|hatch)/.test(n) && f !== 1) return [{ ...L.steel, r: 0.5 }];
    if (/collar-root-flange|load-ring|skirt-ring|joint-strap|closing-strap/.test(n))
      return [add(n === 'collar-root-flange' ? L.alloy : L.steel, HAND)];
    if (/bulkhead|collar-back|receiver-backwall|interstage/.test(n) && f === 1)
      return [add({ ...mul(L.titanium, /throat|back|interstage/.test(n) ? 0.5 : 0.7), r: 0.5 }, PLAIN, 0)];
    if (
      /thrust-collar|collar-ribs|berth-barrel|receiver-throat|receiver-trunk|keel-spine|power-conduit|line-clamp/.test(
        n,
      )
    )
      return [n === 'thrust-collar' ? add(L.steel, HAND, 0.8) : L.body2];
    //
    if (/latch-(keeper|drive|arm|toe)|grapple-saddle|handling-lug|berth-latch|hatch-lever|tow-boss/.test(n))
      return [/drive|arm|boss/.test(n) ? add(L.carriage, HAND, 1) : add(L.gear, HAND, 1), [x, 0.5, x, 0.5]];
    if (/pad|wearplate|-pin|slide-rail|berth-ring|receiver-ring/.test(n) && !/saddle-pad/.test(n))
      return [add(L.bright, HAND, 0.8)];
    if (/grip-doubler|manway-(doubler|flange)|hatch-(doubler|coaming)|grapple-base|thrust-ring/.test(n))
      return [add(L.titanium, WORN, 0.9)];
    if (/rcs-pod/.test(n)) return [add(L.nozzle, SCORCH)];
    if (/service-hatch|port-hatch|transfer-hatch|berth-hatch$|receiver-hatch$|access-cover|manway-cover/.test(n))
      return [add(mul(L.white, 0.8), HAND, 0.5)];
    if (bay) {
      if (/rail-girder|web-stiffener|spine-girder|frame-chord|lower-chord/.test(n)) return [L.rig];
      if (/cross-bearer|stay-frame|brace|thrust-strut|stay-ribs|main-bracket/.test(n)) return [L.rig2];
      if (/^saddle$|saddle-flange|hold-down|tensioner|end-stop|lead-in|latch-pedestal/.test(n))
        return [
          n === 'saddle' || n === 'saddle-flange' || n === 'lead-in' || n === 'hold-down'
            ? L.saddle
            : add(L.gear, HAND),
          [x, 0.8, x, 0.8],
        ];
      if (/saddle-seat/.test(n)) return [add(L.alloy, HAND, 1), [x, 0.5, x, 0.5]];
    }
    return null;
  }
  function loader(n, f, t, lo, hi) {
    const c = [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2);
    if (/fender.*-body/.test(n)) return [L.rubber, [lo[0], hi[0] - lo[0], c[1], c[2]]];
    if (/jaw-chord|jaw-strut|shoe-head|jaw-band/.test(n)) return [add(L.gear, HAND, 1.2), [7.0, 0.9, 10.6, 1.0]]; //
    if (/deck-blanket|keel-blanket|bay-blanket/.test(n)) return [n === 'keel-blanket' ? L.char2 : L.cloth];
    if (/yoke$|yoke-rib/.test(n)) return [add(L.coat, HAND, 0.6)];
    if (
      /jaw-eye|knuckle|forging-boss|jaw-ram-lug|lug-web|swivel$|shoe-carrier|ram-anchor|jaw-nosecap|chord-pocket/.test(
        n,
      )
    )
      return [add(L.steel, HAND, 0.9)];
    if (/jaw-web/.test(n)) return [add(L.alloy, HAND, 0.7)];
    if (/drive-pod|pod-chine-upper|yoke$|yoke-rib/.test(n)) return [L.body];
    if (/pod-chine-lower|shield-plate|keel-panel/.test(n)) return [L.body2];
    if (/carriage-(girder|tie|rib|post|head)|striker-buttress|guide-|anchor-post|crosshead|bearing-arm/.test(n))
      return [L.carriage];
    if (/fender-striker|fender-flange|jaw-shoe|bearing-shoe|contact-platen|tow-eye/.test(n))
      return [add(L.titanium, HAND, 1), [c[0], 0.5, c[0], 0.5]];
    if (/crew-shell/.test(n)) return [mul(L.white, 0.8)];
    if (/dish/.test(n)) return [add(L.white, PLAIN, 0)];
    if (/bell$|nozzle/.test(n) || f === 11)
      return n === 'engine-bell' ? [add(L.nozzle, HEAT), [lo[0], hi[0] - lo[0], 1, c[2]]] : [add(L.nozzle, SCORCH)];
    if (/bell-stiffener/.test(n)) return [add(L.titanium, SCORCH)];
    if (/tank-blanket|tank-dome/.test(n)) return [L.gold];
    if (/gas-bottle/.test(n)) return [{ ...L.alloy, k: TURNED }];
    if (/bay-liner/.test(n)) return [mul(L.gold, 0.7)];
    return null;
  }
  function vessel(n, f, t, lo, hi) {
    if (/^ring-frames$|^fab-knees$|^core-webs$|^flank-ribs$|^row-header$/.test(n)) return [L.frame];
    if (/^stringers$|^secondary-frames$|^fab-band$/.test(n)) return [L.frame2];
    if (/receiver-girders|cradle-saddles|receiver-pads|flank-sills/.test(n)) return [L.steel];
    if (/^hull-primer/.test(n))
      return [/-bed$/.test(n) ? mul(L.shellBare, 0.6) : mul(L.shellBare, 0.92 + (t[1] - 1.33) * 0.6)];
    if (/^hull-fresh-plate/.test(n)) return [/-bed$/.test(n) ? mul(L.alloy, 0.6) : mul(L.alloy, t[1])];
    if (/^hull-(paint|blankets)/.test(n)) {
      const o = f === 4 ? L.cloth : L.shell;
      return [/-bed$/.test(n) ? mul(o, 0.7) : { ...o, c: o.c.map((v, j) => v * (0.9 + (t[j] - 0.85) * 0.8)) }];
    }
    if (/row-stop$/.test(n)) return [add(mul(L.shellBare, 0.8), PLAIN, 0)];
    if (/temporary-works|row-hoist/.test(n)) return [L.gear];
    if (/^pressure-core$/.test(n)) return [add(mul(L.shell, 0.8), PLAIN)];
    if (/^keel-fairing$/.test(n)) return [add(mul(L.shellBare, 0.85), PLAIN)];
    if (/^fwd-bulkhead$/.test(n)) return [add(mul(L.shell, 0.85), PLAIN)];
    if (/^row-stop-ribs$/.test(n)) return [L.steel];
    if (/^bay-decks$/.test(n)) return [add(mul(L.shell, 0.75), PLAIN)];
    return null;
  }
  const common = (n, f, t) => {
    const s = Math.min(1.3, Math.max(0.5, t[1]));
    if (f === 4) return mul(L.cloth, Math.min(1.1, 0.85 + (s - 0.8) * 0.5));
    if (f === 5) return s < 0.8 ? mul(L.gold, 0.85) : L.gold;
    if (f === 6) return L.silver;
    if (f === 7) return mul(L.titanium, s);
    if (f === 8) return L.brass;
    if (f === 9) return /rod|ram|pin/.test(n) ? L.bright : L.alloy;
    if (f === 10) return mul(L.steel, s);
    if (f === 11) return add(L.nozzle, SCORCH);
    if (f === 13) return L.carbon;
    if (f === 1) return mul(L.body2, Math.min(1.6, 0.6 + s * 0.8));
    if (f === 0) return mul(L.white, Math.min(1, 0.5 + s * 0.5));
    if (f === 2) return L.gear;
    return null;
  };
  return function prepareModel(model) {
    const mn = String(model.name || '');
    const isV = mn === 'vessel',
      isH = mn === 'hull-section',
      isL = mn === 'loader';
    if (!isV && !isH && !isL) return model.parts.map(() => null);
    gate = isV ? 1 : 0; //
    return model.parts.map((p) => {
      if (!p.bounds?.min || (typeof p.role === 'number' ? p.role : ROLES[p.role] || 0) > 0) return null;
      const f = finishIndex(p.finish ?? p.finishId ?? 1) & 15;
      if (f === 3 || f === 14 || f === 15 || f === 12) return null;
      const n = String(p.name || '').toLowerCase(),
        t = p.tint || [1, 1, 1],
        lo = p.bounds.min,
        hi = p.bounds.max;
      let r = null,
        fin,
        e;
      if (isH) r = hull(n, f, t, lo, hi, false);
      else if (isL) r = loader(n, f, t, lo, hi);
      else if (n.startsWith('bay.')) r = hull(n.slice(4), f, t, lo, hi, true);
      else {
        r = vessel(n, f, t, lo, hi);
        if (r) r = [add(r[0], BIG), r[1]];
        else return null;
      }
      if (r) [fin, e] = r;
      else fin = common(n, f, t);
      if (!fin) return null;
      return pack(fin, e);
    });
  };
}

export const DRESS_WGSL = /* wgsl */ `
fn dr_band(d: f32, a: f32, c: f32, f: f32) -> f32 { return mk_line(d - (a + c) * 0.5, (c - a) * 0.5, f); }
fn dr_fall(d: f32, r: f32) -> f32 { return 1.0 - mk_ss(0.0, r, max(d, 0.0)); }

const DR_ROWS = array<f32, 5>(-6.2, -5.2, -0.5, 4.3, 6.1);
fn dr_ring(row: u32, a: f32) -> vec3f { let k = a * 96.0; let k0 = u32(floor(k)) % 96u; let k1 = (k0 + 1u) % 96u; return mix(gkU.sec[row * 96u + k0].xyz, gkU.sec[row * 96u + k1].xyz, fract(k)); }
//                                                       
fn dr_smooth(lx: f32, q: vec2f) -> vec3f {
  var rows = DR_ROWS; var r = 0u; for (var k = 1u; k < 4u; k++) { if (lx > rows[k]) { r = k; } }
  let t = saturate((lx - rows[r]) / (rows[r + 1u] - rows[r])); let a = fract(atan2(q.x, q.y) / 6.2831853 + 0.5);
  return normalize(mix(dr_ring(r, a), dr_ring(r + 1u, a), t));
}

fn dr_eval(i0: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  let u = x.user.x; let kind = u & 15u; let fl = (u >> 4u) & 255u;
  let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb; var r = pk.a; var met = f32((u >> 12u) & 63u) / 63.0;
  let wear = f32((u >> 18u) & 63u) / 63.0 * 1.5;
  let big = (fl & 8u) != 0u; let plain = (fl & 32u) != 0u;
  var i = i0;
  let wrap = (fl & 16u) != 0u;
  var wuv = vec2f(0.0); var wex = 0.0; var wen = 0.0;
  if (wrap) {
    //                                                   
    let seated = x.extra.w > 50.0; let q = vec2f(i.pos.y, i.pos.z - select(0.0, 40.0, seated));
    var lx = i.pos.x; if (seated) { lx = lx + 86.0 - 15.0 * floor((lx + 94.0) / 15.0); }
    let ns = dr_smooth(lx, q); i.ng = normalize(mix(ns, i0.ng, 0.06));
    let ang = atan2(q.x, q.y / 1.5);
    i.uv = vec2f(i.pos.x, ang * 4.6); i.duvx = vec2f(length(i.dpx), 0.0); i.duvy = vec2f(0.0, length(i.dpy)); i.ext = vec2f(0.0); i.flags = 2u; i.ao = max(i.ao, 0.9);
    i.tangent = vec3f(1.0, 0.0, 0.0); i.btan = vec3f(0.0, i.ng.z, -i.ng.y);
    wuv = i.uv; wex = x.extra.x; wen = x.extra.y;
  }
  let an = abs(i.ng);
  //                                                                                             
  if ((i.flags & 1u) != 0u || plain) {
    var a0 = 0u; if (an.y > an.x && an.y >= an.z) { a0 = 1u; } else if (an.z > an.x) { a0 = 2u; }
    i = mk_project(i, a0);
  }
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 2e-5, 50.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-5) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let off = select(vec2f(fract(i.seed * 7.31), fract(i.seed * 3.17)) * 9.0, vec2f(0.0), wrap);
  let known = i.ext.x > 0.0 && i.ext.y > 0.0 && !plain;
  var e2 = vec2f(1e3); if (known) { e2 = max(min(i.uv, i.ext - i.uv), vec2f(0.0)); }
  let ed = min(e2.x, e2.y);
  let geo = select(1e3, i.edge, i.edge < 50.0);
  var s = mk_default_surf(i.ng);
  s.anisoDir = T;
  var sl = vec2f(0.0); var cav = 1.0;
  let sc = select(1.0, 6.0, big);
  let ms = 5.0 * sc;
  let M = textureSampleGrad(mk_tU, mk_s, (i.uv + off) / ms, 1, gx / ms, gy / ms) - 0.5;
  let ws = 3.5 * sc;
  let W = textureSampleGrad(mk_tU, mk_s, (i.uv + off * 1.7) / ws, 0, gx / ws, gy / ws);
  let farM = mk_ss(0.01 * sc, 0.05 * sc, f);
  let E = x.extra;

  if (kind == 1u) {
    let ts = 3.0 * sc; let tb = textureSampleGrad(mk_tB, mk_s, (i.uv + off) / ts, 1, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[1].d.w * 0.5; r += (tb.z - mk_fin[1].e.y) * 0.3 + M.x * 0.04;
    c *= 1.0 + M.y * 0.03;
  } else if (kind == 2u) {
    let ts = 2.4 * sc; let q = (i.uv + off) / ts;
    let tb = textureSampleGrad(mk_tB, mk_s, q, 4, gx / ts, gy / ts);
    let tc = textureSampleGrad(mk_tC, mk_s, q, 4, gx / ts, gy / ts);
    let ta = textureSampleGrad(mk_tA, mk_s, q, 4, gx / ts, gy / ts).rgb;
    sl = tb.xy * mk_fin[4].d.w * 0.8; cav = mix(1.0, tc.y, 0.7);
    c *= clamp(0.5 + 0.5 * dot(ta, vec3f(0.333)) / 0.66, 0.85, 1.1);
    s.sheen = select(0.7, 0.12, c.g < 0.2); s.f0 = 0.03;
    c *= 1.0 + M.y * select(0.04, 0.4, c.g < 0.2);
    if (known && !big) { //                                                         
      let hs = i.ext * 0.5; let ctr = i.uv - hs;
      let hem = mk_line(ed - 0.02, 0.018, f); c *= 1.0 - 0.22 * hem;
      let stitch = mk_line(ed - 0.06, 0.005, f); c *= 1.0 - 0.2 * stitch;
      let dd = select(i.uv, i.uv - i.ext, i.uv > hs);
      sl += sign(dd) * (1.0 - smoothstep(vec2f(0.0), vec2f(0.25), abs(dd))) * 0.16 * (1.0 - mk_ss(0.05, 0.2, f));
    }
  } else if (kind == 3u) {
    let ts = 2.6 * sc; let q = (i.uv + off) / ts;
    let tb = textureSampleGrad(mk_tB, mk_s, q, 5, gx / ts, gy / ts);
    let tc = textureSampleGrad(mk_tC, mk_s, q, 5, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[5].d.w * 0.65; r = mix(r, tb.z, 0.3); cav = mix(1.0, tc.y, 0.5);
    s.coat = 0.35; s.coatRough = 0.3; s.f0 = 0.05;
    if (wrap) {
      //                                                                                                          
      let len = wen - wex; let cols = max(round(len / 2.6), 1.0); let cw = len / cols; let cx = clamp((wuv.x - wex) / cw, 0.0, cols - 0.001); let ci = floor(cx);
      let hh = ofm_h2(vec2i(i32(ci), 3), 11u); let gw = 2.0 + 1.4 * hh; let g = (wuv.y + hh * 7.0) / gw; let gi = floor(g);
      let sh = ofm_h2(vec2i(i32(ci), i32(gi)), 5u);
      let rot = mat2x2f(cos(sh * 3.0), sin(sh * 3.0), -sin(sh * 3.0), cos(sh * 3.0)); let t2 = 4.3;
      let tc2 = textureSampleGrad(mk_tB, mk_s, rot * wuv / t2 + sh * 5.0, 6, rot * gx / t2, rot * gy / t2);
      let sh2 = ofm_h2(vec2i(i32(ci), i32(gi)), 9u); let gg = vec2f(fract(cx), fract(g)) - 0.5;
      sl = sl * 0.75 + (transpose(rot) * tc2.xy) * mk_fin[6].d.w * 0.8 + (vec2f(sh, sh2) - 0.5) * 0.16 + gg * 0.18;
      c *= 0.94 + 0.1 * sh; r += (sh - 0.5) * 0.06;
      let dx = (min(fract(cx), 1.0 - fract(cx))) * cw; let dy = min(fract(g), 1.0 - fract(g)) * gw;
      let tp = mk_line(min(dx, dy), 0.03, f);
      c = mix(c, c * vec3f(0.8, 0.66, 0.55), tp * 0.8); sl *= 1.0 - 0.8 * tp; r = mix(r, 0.42, tp);
    }
  } else if (kind == 4u) {
    let ts = 2.5 * sc; let tb = textureSampleGrad(mk_tB, mk_s, (i.uv + off) / ts, 7, gx / ts, gy / ts);
    r += (tb.z - mk_fin[7].e.y) * 0.4 + M.x * 0.07; c *= 1.0 + M.y * 0.06;
    sl = tb.xy * mk_fin[7].d.w * 0.4 + M.zw * 0.025; s.aniso = 0.3;
  } else if (kind == 7u) {
    //                                                                           
    let ts = 1.7; let q = vec2f(i.uv.x * 0.15, i.uv.y) + off;
    let tb = textureSampleGrad(mk_tB, mk_s, q / ts, 7, gx * vec2f(0.15, 1.0) / ts, gy * vec2f(0.15, 1.0) / ts);
    r += (tb.z - mk_fin[7].e.y) * 0.5 + M.x * 0.04; c *= 1.0 + M.y * 0.05; s.aniso = 0.45;
  } else if (kind == 6u) {
    let ts = 1.0; let tb = textureSampleGrad(mk_tB, mk_s, (i.uv + off) / ts, 13, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[13].d.w * 0.6; r = mix(r, tb.z, 0.3); c *= 1.0 + M.y * 0.2;
  } else if (kind == 5u) {
    //                                                                                            
    let t = (i.pos.x - E.x) / E.y; let q = i.pos.yz - E.zw; let R = E.y * 0.464; let ft = f / E.y;
    let tb = textureSampleGrad(mk_tB, mk_s, (i.uv + off) / 1.3, 12, gx / 1.3, gy / 1.3);
    let near = 1.0 - mk_ss(0.02, 0.08, f);
    sl = tb.xy * mk_fin[12].d.w * 0.12 * near;
    c *= 1.0 + M.y * 0.25 + (W.y - 0.5) * 0.2 * near; r += M.x * 0.1;
      //                                                                                                            
    let rad = length(q) - R; let crest = mk_ss(-0.055, -0.005, rad);
    let body = mk_ss(0.1, 0.14, min(t, 1.0 - t)); let cr = mix(0.5, crest, body);
    c *= mix(0.3, 2.0, cr); cav = mix(0.6, 1.0, cr); r += 0.14 * (1.0 - cr) - 0.2 * cr;
    //                                                                                                                       
    var mark = dr_band(t, 0.225, 0.26, ft) + dr_band(t, 0.48, 0.515, ft) + dr_band(t, 0.735, 0.77, ft);
    let ang = atan2(q.y, q.x); let arc = (fract(ang / 6.28318 * 6.0 + 0.25) - 0.5) * 1.0472 * R;
    let stripe = mk_line(arc, 0.06, f) * dr_band(t, 0.15, 0.85, ft);
    mark = saturate(max(mark, stripe));
    if (an.x > 0.9) { mark = 0.0; }
    let chip = mk_cover(W.x, 0.06 + 0.1 * crest, 0.05, farM);
    c = mix(c, vec3f(0.5, 0.47, 0.41) * (0.85 + 0.3 * W.y), mark * (1.0 - 0.5 * chip) * 0.85);
    r = mix(r, 0.6, mark);
  }

  //             
  var touch = 0.0; var film = 0.0; var heat = 0.0;
  if ((fl & 1u) != 0u) {
    let w = (0.01 + 0.015 * wear) * sc; touch = dr_fall(geo, max(w, f) * (0.5 + W.z)) * min(1.0, w * 2.0 / f) * 0.6; film = (1.0 - i.ao) * 0.5;
    //                                                        
    if (E.y > 0.0) { let z = max(dr_fall(abs(i.pos.x - E.x), E.y), dr_fall(abs(i.pos.x - E.z), E.w)); touch = max(touch, z * (0.4 + 1.0 * (M.y + 0.5))); film = max(film, z * 0.6); }
  }
  if ((fl & 128u) != 0u) { touch = max(touch, 0.4 + M.x); }
  if ((fl & 4u) != 0u) {
    let seated = E.w > 50.0; let az = E.w - select(0.0, 100.0, seated);
    let px = i.pos.x; let q = vec2f(i.pos.y - E.z, i.pos.z - az);
    //                      
    var joints = array<f32, 4>(-94.0, -79.0, -64.0, -49.0);
    if (!seated) {
      let g = vec2f(px + 4.7, (q.x + 0.5) * 0.75); let gd = length(vec2f(max(abs(g.x) - 0.5, 0.0), max(abs(g.y) - 0.9, 0.0)));
      let near = dr_fall(gd, 0.7 + 0.6 * W.y) * mk_ss(3.0, 4.5, abs(q.y));
      film = max(film, near * 0.9); touch = max(touch, near * 0.5);
      //                                                                                     
      var pd = 1e3; pd = min(pd, length(i.pos - vec3f(-4.8, 2.8, 2.9))); pd = min(pd, length(i.pos - vec3f(-4.8, 2.9, -5.0)));
      pd = min(pd, length(i.pos - vec3f(-4.8, -3.4, -5.1))); pd = min(pd, length(i.pos - vec3f(-4.8, -3.2, 4.5)));
      film = max(film, dr_fall(pd - 0.3, 1.3 + M.x) * 0.9);
      var ld = length(i.pos - vec3f(5.6, 3.6, 2.6)); ld = min(ld, length(i.pos - vec3f(5.6, 3.6, -3.0)));
      ld = min(ld, length(i.pos - vec3f(-3.6, 3.5, 0.1))); ld = min(ld, length(i.pos - vec3f(3.5, 3.6, 0.8)));
      touch = max(touch, dr_fall(ld - 0.3, 0.7) * 0.8); film = max(film, dr_fall(ld - 0.3, 1.0) * 0.7);
      heat = dr_fall(6.2 - px, 0.45 + 0.3 * M.x) * 0.5;
      film = max(film, dr_fall(abs(px + 5.2), 0.5 + 0.4 * M.x) * 0.5);
    } else {
      var jd = 1e3; for (var k = 0; k < 4; k++) { jd = min(jd, abs(px - joints[k])); }
      heat = dr_fall(jd - 0.8, 1.3 + 1.2 * (M.x + 0.5)) * 0.9;
      film = max(film, dr_fall(jd - 0.8, 2.5) * 0.5);
    }
    // scratches from the cradle shoes along the underside
    let under = mk_ss(-2.4, -3.6, q.x); film = max(film, under * 0.6); touch = max(touch, under * 0.15);
  }
  if ((fl & 2u) != 0u) { heat = dr_fall(abs(i.pos.x - E.x) + M.x * 0.25 * E.y, E.y) * E.z; }
  if ((fl & 64u) != 0u) { heat = 0.45 + M.x * 0.3; }
  heat = max(heat, saturate(i.heat) * 0.8);
  film = max(film, (1.0 - i.ao) * 0.5 * wear);

  if (touch > 0.0 && wear > 0.0 && kind != 2u && kind != 3u && kind != 5u) {
    let cc = touch * wear * 0.16;
    if (met > 0.5) { let k = saturate(touch * wear) * (0.5 + W.y); c = mix(c, max(c, vec3f(0.72, 0.72, 0.73)), saturate(k) * 0.4); r = mix(r, 0.28, saturate(k) * 0.6); }
    else { let fs = 0.9 * sc; let G2 = textureSampleGrad(mk_tU, mk_s, (i.uv + off) / fs, 0, gx / fs, gy / fs); let k = mk_cover(G2.x * 0.75 + W.x * 0.25, min(cc, 0.08), 0.03, mk_ss(0.006, 0.02, f / sc)) * 0.75; c = mix(c, mix(c, select(vec3f(0.5, 0.5, 0.51), vec3f(0.3, 0.3, 0.31), c.g > 0.5), 0.8), k); met = mix(met, 0.8, k); r = mix(r, 0.4, k); }
  }
  if (kind != 5u) {
    let fk = saturate(film) * (0.6 + 0.8 * W.y) * min(wear + 0.4, 1.2);
    c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.57), saturate(fk) * select(1.0, 0.5, kind == 3u));
    r += 0.1 * fk;
    if (heat > 0.0) {
      let tc = c * mk_temper(heat) * (1.0 - 0.25 * heat);
      let burnt = mix(c, c * vec3f(0.72, 0.6, 0.48), mk_ss(0.0, 0.5, heat)) ; let burnt2 = mix(burnt, vec3f(0.07, 0.06, 0.055), mk_ss(0.45, 1.0, heat) * 0.7);
      c = mix(burnt2, tc, met); r += 0.1 * heat;
    }
  }
  //                                                                       
  let fm = saturate((met - 0.4) * 3.0);
  let lm = max(c.r, max(c.g, c.b));
  let cap = select(0.45, 0.62, kind == 3u); let dk = 0.86;
  let held = select(1.0, 1.0 - (1.0 - cap / max(lm, 1e-3)) * 0.7, lm > cap) * dk;
  c *= mix(1.0, held, fm);
  r = mix(r, r + 0.16, fm);
  s.coat *= 0.3;
  
  s.albedo = clamp(c, vec3f(0.0), vec3f(1.0));
  //                                                                       
  s.rough = clamp(max(r, mix(0.2, 0.42, mk_ss(0.03, 0.3, f))), 0.15, 1.0);
  s.metal = saturate(met); s.cavity = cav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  return s;
}
`;

//
export const DRESS_SEC = [
  -0.713, 0.018, -0.701, -0.714, 0, -0.701, -0.715, -0.019, -0.699, -0.718, -0.037, -0.696, -0.721, -0.052, -0.691,
  -0.725, -0.064, -0.686, -0.729, -0.072, -0.681, -0.735, -0.09, -0.672, -0.756, -0.404, -0.515, -0.74, -0.507, -0.441,
  -0.715, -0.594, -0.368, -0.658, -0.712, -0.245, -0.507, -0.862, -0.015, -0.505, -0.863, -0.015, -0.503, -0.864,
  -0.013, -0.501, -0.865, -0.012, -0.5, -0.866, -0.01, -0.499, -0.867, -0.008, -0.498, -0.867, -0.007, -0.497, -0.867,
  -0.005, -0.497, -0.868, -0.003, -0.497, -0.868, -0.001, -0.497, -0.868, 0.001, -0.498, -0.867, 0.003, -0.498, -0.867,
  0.004, -0.499, -0.867, 0.006, -0.5, -0.866, 0.008, -0.501, -0.865, 0.009, -0.502, -0.865, 0.01, -0.504, -0.864, 0.012,
  -0.505, -0.863, 0.013, -0.507, -0.862, 0.014, -0.509, -0.861, 0.015, -0.51, -0.86, 0.015, -0.537, -0.842, 0.043,
  -0.712, -0.65, 0.267, -0.741, -0.593, 0.316, -0.759, -0.549, 0.349, -0.77, -0.518, 0.372, -0.779, -0.489, 0.392,
  -0.791, -0.445, 0.421, -0.804, -0.372, 0.464, -0.81, -0.168, 0.562, -0.801, -0.152, 0.579, -0.793, -0.104, 0.6,
  -0.787, -0.025, 0.616, -0.785, 0.059, 0.617, -0.787, 0.128, 0.604, -0.793, 0.166, 0.586, -0.797, 0.248, 0.551, -0.786,
  0.343, 0.514, -0.776, 0.396, 0.491, -0.767, 0.435, 0.472, -0.758, 0.466, 0.456, -0.751, 0.489, 0.444, -0.745, 0.507,
  0.433, -0.74, 0.521, 0.425, -0.735, 0.535, 0.417, -0.729, 0.55, 0.408, -0.722, 0.567, 0.397, -0.714, 0.585, 0.385,
  -0.704, 0.605, 0.371, -0.692, 0.629, 0.354, -0.677, 0.656, 0.335, -0.657, 0.687, 0.31, -0.631, 0.724, 0.278, -0.588,
  0.775, 0.229, -0.438, 0.895, 0.08, -0.43, 0.9, 0.078, -0.42, 0.904, 0.075, -0.411, 0.909, 0.071, -0.4, 0.914, 0.064,
  -0.39, 0.919, 0.057, -0.381, 0.923, 0.049, -0.372, 0.927, 0.038, -0.366, 0.93, 0.028, -0.36, 0.933, 0.016, -0.357,
  0.934, 0.002, -0.357, 0.934, -0.012, -0.359, 0.933, -0.025, -0.364, 0.93, -0.039, -0.373, 0.926, -0.052, -0.384,
  0.921, -0.064, -0.399, 0.914, -0.073, -0.414, 0.907, -0.079, -0.456, 0.882, -0.117, -0.57, 0.776, -0.269, -0.644,
  0.662, -0.384, -0.693, 0.539, -0.478, -0.724, 0.4, -0.561, -0.736, 0.241, -0.632, -0.725, 0.075, -0.685, -0.721,
  0.072, -0.689, -0.718, 0.063, -0.693, -0.716, 0.052, -0.696, -0.714, 0.036, -0.699, -0.01, 0.025, -1, -0.01, 0, -1,
  -0.01, -0.024, -1, -0.01, -0.048, -0.999, -0.01, -0.069, -0.998, -0.01, -0.086, -0.996, -0.01, -0.097, -0.995, -0.011,
  -0.108, -0.994, -0.012, -0.62, -0.785, -0.012, -0.762, -0.647, -0.011, -0.864, -0.504, -0.006, -0.987, -0.161, -0.004,
  -1, -0.016, -0.004, -1, -0.015, -0.004, -1, -0.014, -0.004, -1, -0.012, -0.004, -1, -0.01, -0.004, -1, -0.009, -0.004,
  -1, -0.007, -0.004, -1, -0.005, -0.004, -1, -0.003, -0.004, -1, -0.001, -0.004, -1, 0, -0.004, -1, 0.002, -0.004, -1,
  0.004, -0.004, -1, 0.005, -0.004, -1, 0.007, -0.004, -1, 0.008, -0.004, -1, 0.01, -0.004, -1, 0.011, -0.004, -1,
  0.013, -0.004, -1, 0.014, -0.005, -1, 0.015, -0.005, -1, 0.016, -0.005, -1, 0.016, -0.018, -0.96, 0.28, -0.024,
  -0.905, 0.425, -0.027, -0.86, 0.51, -0.028, -0.822, 0.568, -0.028, -0.789, 0.614, -0.029, -0.736, 0.676, -0.028,
  -0.633, 0.773, -0.024, -0.252, 0.967, -0.021, -0.224, 0.974, -0.018, -0.154, 0.988, -0.018, -0.049, 0.999, -0.021,
  0.065, 0.998, -0.026, 0.164, 0.986, -0.032, 0.23, 0.973, -0.037, 0.263, 0.964, -0.052, 0.531, 0.846, -0.057, 0.62,
  0.783, -0.059, 0.676, 0.734, -0.06, 0.715, 0.696, -0.061, 0.743, 0.667, -0.061, 0.763, 0.643, -0.061, 0.78, 0.623,
  -0.061, 0.795, 0.603, -0.06, 0.812, 0.581, -0.059, 0.83, 0.555, -0.058, 0.851, 0.522, -0.056, 0.872, 0.487, -0.053,
  0.893, 0.447, -0.05, 0.917, 0.396, -0.045, 0.943, 0.331, -0.029, 0.992, 0.124, -0.024, 0.997, 0.076, -0.024, 0.997,
  0.073, -0.023, 0.997, 0.07, -0.023, 0.998, 0.065, -0.022, 0.998, 0.06, -0.021, 0.998, 0.053, -0.021, 0.999, 0.046,
  -0.02, 0.999, 0.037, -0.02, 0.999, 0.028, -0.019, 1, 0.019, -0.019, 1, 0.009, -0.018, 1, -0.002, -0.018, 1, -0.013,
  -0.018, 1, -0.025, -0.018, 0.999, -0.036, -0.018, 0.999, -0.047, -0.018, 0.998, -0.057, -0.019, 0.998, -0.066, -0.019,
  0.997, -0.073, -0.02, 0.997, -0.076, -0.024, 0.962, -0.271, -0.026, 0.889, -0.458, -0.026, 0.773, -0.634, -0.024,
  0.602, -0.798, -0.019, 0.368, -0.929, -0.013, 0.102, -0.995, -0.012, 0.096, -0.995, -0.012, 0.085, -0.996, -0.011,
  0.069, -0.998, -0.011, 0.048, -0.999, -0.007, 0.017, -1, -0.006, -0.006, -1, -0.006, -0.028, -1, -0.006, -0.049,
  -0.999, -0.006, -0.068, -0.998, -0.006, -0.083, -0.997, -0.006, -0.093, -0.996, -0.007, -0.097, -0.995, -0.008,
  -0.613, -0.79, -0.008, -0.763, -0.647, -0.007, -0.87, -0.493, 0, -1, -0.019, 0, -1, -0.015, 0, -1, -0.014, 0, -1,
  -0.013, 0, -1, -0.012, 0, -1, -0.01, 0, -1, -0.009, 0, -1, -0.007, 0, -1, -0.005, 0, -1, -0.004, 0, -1, -0.002, 0, -1,
  -0.001, 0, -1, 0.001, 0, -1, 0.002, 0, -1, 0.004, 0, -1, 0.005, 0, -1, 0.007, 0, -1, 0.008, -0.001, -1, 0.009, -0.001,
  -1, 0.011, -0.001, -1, 0.012, -0.001, -1, 0.013, -0.001, -1, 0.014, -0.001, -1, 0.015, -0.001, -1, 0.015, -0.029,
  -0.94, 0.339, -0.038, -0.875, 0.483, -0.041, -0.822, 0.568, -0.041, -0.78, 0.624, -0.04, -0.72, 0.693, -0.038, -0.591,
  0.806, -0.027, -0.189, 0.982, -0.023, -0.169, 0.985, -0.02, -0.128, 0.992, -0.019, -0.069, 0.997, -0.021, -0.002, 1,
  -0.025, 0.065, 0.998, -0.031, 0.121, 0.992, -0.038, 0.163, 0.986, -0.044, 0.187, 0.981, -0.075, 0.43, 0.9, -0.091,
  0.573, 0.815, -0.099, 0.651, 0.752, -0.103, 0.702, 0.705, -0.105, 0.739, 0.666, -0.106, 0.766, 0.634, -0.106, 0.789,
  0.605, -0.104, 0.814, 0.571, -0.102, 0.84, 0.533, -0.097, 0.869, 0.486, -0.091, 0.899, 0.428, -0.082, 0.933, 0.35,
  -0.047, 0.993, 0.105, -0.041, 0.997, 0.066, -0.04, 0.997, 0.063, -0.039, 0.997, 0.06, -0.038, 0.998, 0.057, -0.037,
  0.998, 0.052, -0.036, 0.998, 0.047, -0.035, 0.999, 0.04, -0.035, 0.999, 0.034, -0.034, 0.999, 0.028, -0.033, 0.999,
  0.021, -0.032, 0.999, 0.012, -0.032, 0.999, 0.005, -0.031, 1, -0.003, -0.031, 0.999, -0.012, -0.031, 0.999, -0.02,
  -0.031, 0.999, -0.028, -0.031, 0.999, -0.036, -0.031, 0.999, -0.045, -0.031, 0.998, -0.052, -0.032, 0.998, -0.059,
  -0.033, 0.997, -0.064, -0.034, 0.997, -0.066, -0.04, 0.954, -0.299, -0.041, 0.858, -0.511, -0.037, 0.711, -0.702,
  -0.029, 0.505, -0.863, -0.016, 0.207, -0.978, -0.01, 0.095, -0.995, -0.01, 0.087, -0.996, -0.009, 0.075, -0.997,
  -0.008, 0.058, -0.998, -0.007, 0.039, -0.999, -0.005, 0.011, -1, -0.004, -0.011, -1, -0.004, -0.031, -1, -0.005,
  -0.05, -0.999, -0.005, -0.067, -0.998, -0.006, -0.08, -0.997, -0.007, -0.089, -0.996, -0.008, -0.093, -0.996, -0.01,
  -0.609, -0.793, -0.01, -0.761, -0.648, -0.009, -0.876, -0.482, -0.001, -1, -0.014, -0.001, -1, -0.014, -0.001, -1,
  -0.013, -0.001, -1, -0.012, -0.001, -1, -0.011, -0.001, -1, -0.01, -0.001, -1, -0.008, 0, -1, -0.007, 0, -1, -0.006,
  0, -1, -0.004, 0, -1, -0.003, 0, -1, -0.001, 0, -1, 0, 0, -1, 0.001, -0.001, -1, 0.003, -0.001, -1, 0.004, -0.001, -1,
  0.005, -0.001, -1, 0.006, -0.001, -1, 0.008, -0.001, -1, 0.009, -0.001, -1, 0.01, -0.001, -1, 0.011, -0.001, -1,
  0.012, -0.002, -1, 0.013, -0.002, -1, 0.014, -0.002, -1, 0.014, -0.026, -0.907, 0.42, -0.032, -0.826, 0.562, -0.033,
  -0.768, 0.64, -0.032, -0.698, 0.716, -0.029, -0.533, 0.846, -0.019, -0.147, 0.989, -0.016, -0.133, 0.991, -0.013,
  -0.107, 0.994, -0.012, -0.071, 0.997, -0.012, -0.028, 1, -0.013, 0.015, 1, -0.015, 0.057, 0.998, -0.019, 0.095, 0.995,
  -0.023, 0.124, 0.992, -0.027, 0.142, 0.99, -0.031, 0.149, 0.988, -0.065, 0.524, 0.849, -0.073, 0.631, 0.772, -0.077,
  0.7, 0.71, -0.079, 0.747, 0.66, -0.078, 0.785, 0.614, -0.076, 0.821, 0.565, -0.072, 0.862, 0.501, -0.065, 0.905, 0.42,
  -0.053, 0.955, 0.293, -0.027, 0.998, 0.058, -0.026, 0.998, 0.057, -0.025, 0.998, 0.054, -0.024, 0.998, 0.051, -0.023,
  0.999, 0.046, -0.022, 0.999, 0.042, -0.021, 0.999, 0.037, -0.021, 0.999, 0.032, -0.02, 0.999, 0.027, -0.019, 1, 0.021,
  -0.019, 1, 0.015, -0.018, 1, 0.01, -0.018, 1, 0.003, -0.018, 1, -0.004, -0.018, 1, -0.01, -0.018, 1, -0.017, -0.018,
  1, -0.023, -0.018, 0.999, -0.03, -0.018, 0.999, -0.036, -0.019, 0.999, -0.042, -0.019, 0.999, -0.048, -0.02, 0.998,
  -0.053, -0.021, 0.998, -0.057, -0.022, 0.998, -0.058, -0.028, 0.942, -0.334, -0.029, 0.82, -0.572, -0.026, 0.635,
  -0.772, -0.02, 0.376, -0.927, -0.011, 0.092, -0.996, -0.009, 0.088, -0.996, -0.008, 0.079, -0.997, -0.007, 0.066,
  -0.998, -0.006, 0.049, -0.999, -0.005, 0.031, -1, -0.005, 0, -1, -0.005, 0, -1, -0.006, 0, -1, -0.008, 0, -1, -0.01,
  0, -1, -0.012, 0, -1, -0.015, 0, -1, -0.018, -0.004, -1, -0.023, -0.539, -0.842, -0.023, -0.768, -0.64, -0.016,
  -0.938, -0.346, -0.005, -1, 0, -0.004, -1, 0, -0.004, -1, 0, -0.003, -1, 0, -0.003, -1, 0, -0.003, -1, 0, -0.002, -1,
  0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002,
  -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.002, -1, 0, -0.003, -1, 0,
  -0.003, -1, 0, -0.003, -1, 0, -0.004, -1, 0, -0.004, -1, 0, -0.005, -1, 0, -0.029, -0.935, 0.354, -0.043, -0.778,
  0.626, -0.042, -0.555, 0.831, -0.023, -0.005, 1, -0.019, 0, 1, -0.016, 0, 1, -0.012, 0, 1, -0.01, 0, 1, -0.008, 0, 1,
  -0.007, 0, 1, -0.007, 0, 1, -0.007, 0, 1, -0.008, 0, 1, -0.01, 0, 1, -0.012, 0, 1, -0.016, 0, 1, -0.019, 0, 1, -0.024,
  0.005, 1, -0.086, 0.586, 0.805, -0.09, 0.793, 0.602, -0.07, 0.93, 0.362, -0.019, 1, 0, -0.017, 1, 0, -0.015, 1, 0,
  -0.014, 1, 0, -0.013, 1, 0, -0.012, 1, 0, -0.011, 1, 0, -0.01, 1, 0, -0.01, 1, 0, -0.009, 1, 0, -0.009, 1, 0, -0.009,
  1, 0, -0.009, 1, 0, -0.008, 1, 0, -0.008, 1, 0, -0.009, 1, 0, -0.009, 1, 0, -0.009, 1, 0, -0.009, 1, 0, -0.01, 1, 0,
  -0.011, 1, 0, -0.011, 1, 0, -0.012, 1, 0, -0.013, 1, 0, -0.015, 1, 0, -0.017, 1, 0, -0.019, 1, 0, -0.034, 0.938,
  -0.345, -0.037, 0.767, -0.64, -0.034, 0.539, -0.842, -0.018, 0.004, -1, -0.015, 0, -1, -0.012, 0, -1, -0.01, 0, -1,
  -0.008, 0, -1, -0.006, 0, -1, -0.005, 0, -1,
];

export const DRESS_LOOK = 'flight';
export const DRESS_SHOTS = /^(seat|press)$/;
