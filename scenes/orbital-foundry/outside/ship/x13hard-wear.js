import { OPENINGS, radius, OGIVE, HULL } from './profile.js';
import { textures } from '../../lib/texkit.js';
const ST = (globalThis.__x13hard ||= { on: false, tagged: 0 });
if (!ST.on && typeof fetch !== 'undefined' && !globalThis.__texkitReg?.sealed) {
  try {
    textures('x13hard', {
      wear: {
        width: 1024,
        height: 1024,
        format: 'rgba8',
        compress: false,
        wrap: 'repeat',
        fallback: [0, 0, 0, 0],
        src: new URL('../x13/hard/assets/wear.bin', import.meta.url),
      },
    });
    ST.on = true;
  } catch {}
}

const SIZE = 0.768,
  CELL = 0.384,
  RAIL = [0.048, 0.144],
  RIM = 0.352,
  GEN = 0.48;
const MARK = -1300,
  OFF = 512;
export const X13 = { rail: 1, rim: 2, gen: 3, foot: 4 };
/*                                                                            */
export function x13hardTag(model, kind) {
  if (!model?.parts) return model;
  for (const p of model.parts) {
    if (!p.user || !p.extra || p.shipSkin || p.user[0] >>> 24 !== 23 || p.extra[1]) continue;
    const u = p.user[0] >>> 0,
      k = u & 15,
      md = (u >>> 22) & 3,
      met = ((u >>> 4) & 63) / 63;
    if (!(k === 0 && md === 0) && !(k === 14 && md <= 1)) continue;
    if (met < 0.3) continue;
    p.extra = [p.extra[0], MARK - X13[kind], p.extra[2], p.extra[3]];
    ST.tagged++;
  }
  return model;
}
/*                                                                                                  */
export function x13hardBar(xa, xb, grips, seed = 0) {
  const out = [],
    H = 0.23,
    G = [...grips].sort((a, b) => a - b).filter((g) => g > xa + 0.04 && g < xb - 0.04);
  if (!G.length) for (let g = xa + 0.3; g < xb - 0.15; g += 0.55 + 0.2 * ((seed * 7 + g * 13) % 1)) G.push(g);
  const all = [];
  let last = xa;
  for (const g of [...G, xb + 0.2]) {
    const gap = g - last;
    if (gap > 0.95) {
      const n = Math.floor(gap / 0.65) - 1;
      for (let i = 1; i <= Math.max(1, n); i++)
        all.push([last + (gap * i) / (Math.max(1, n) + 1) + 0.08 * Math.sin(i * 3 + seed), 1]);
    }
    if (g < xb) all.push([g, 0]);
    last = g;
  }
  let x = xa,
    n = seed;
  const calm = (a, b) => {
    if (b - a > 1e-4) out.push({ a, b, u: 0.384 + 0.02, k: 0.1 / (b - a), v: RAIL[1] });
  };
  const free = (l) => xb - xa > 0.4 && !all.some(([g]) => Math.abs(g - l) < 0.1);
  const lab = (l) => {
    calm(x, l - 0.03);
    out.push({ a: l - 0.03, b: l + 0.03, u: 1.5 * CELL - 0.03, k: 1, v: RAIL[1] });
    x = l + 0.03;
  };
  let L1 = null;
  if (free(xa + 0.1)) lab(xa + 0.1);
  else if (free(xb - 0.12)) L1 = xb - 0.12;
  else if (xb - xa > 0.4) {
    lab(xa + 0.1);
  }
  all.forEach(([g, weak], i) => {
    const a = Math.max(x, g - H, i ? (all[i - 1][0] + g) / 2 : -1e9),
      b = Math.min(L1 ? L1 - 0.03 : xb, g + H, i < all.length - 1 ? (all[i + 1][0] + g) / 2 : 1e9);
    if (b - a < 0.05) return;
    calm(x, a);
    n++;
    const pick = weak ? 1 : [0, 2, 1, 0, 2][n % 5],
      lane = pick === 2 ? 1 : 0,
      c = (pick === 1 ? 1.5 : 0.5) * CELL,
      dir = (n * 7) % 3 ? -1 : 1;
    out.push({ a, b, u: c + dir * (a - g) * 0.8, k: dir * 0.8, v: RAIL[lane] });
    x = b;
  });
  if (L1) lab(L1);
  calm(x, xb);
  return out;
}
export const X13_OFF = OFF;
const f = (v) => (+v).toFixed(5);
const o = OPENINGS[0],
  th = (o.th * Math.PI) / 180,
  R0 = radius(o.x);
const A = o.len / 2 - o.corner,
  B = o.w / 2 - o.corner;
export const X13HARD_WGSL = /* wgsl */ `
fn x13hard_tex(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ${ST.on ? `tx_sample(TX_x13hard_wear, p / ${f(SIZE)}, dx / ${f(SIZE)}, dy / ${f(SIZE)})` : 'vec4f(0.0)'}; }
//                                                                   
fn x13hard_rim(p: vec3f) -> vec3f {
  let d = vec2f(${f(Math.cos(th))}, ${f(Math.sin(th))});
  let rr = length(p.yz); let ang = atan2(dot(p.yz, vec2f(-d.y, d.x)), dot(p.yz, d));
  let nx = max(p.x - ${f(OGIVE.x0)}, 0.0);
  let rs = sqrt(${f(OGIVE.rho * OGIVE.rho)} - nx * nx) + ${f(HULL.r - OGIVE.rho)};
  return vec3f(p.x - ${f(o.x)}, rr - rs, ang * ${f(R0)});
}
//                                                                                
fn x13hard_sw(q: vec3f) -> vec2f {
  let e = abs(q.xz) - vec2f(${f(A)}, ${f(B)});
  let d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0) - ${f(o.corner)};
  let s = atan2(q.z * ${f(o.len / o.w)}, q.x) * ${f((13 * 0.384) / (2 * 3.14159265))};
  let dep = 0.02 - q.y;
  return vec2f(s, select(d, -max(dep, 0.0) - max(-d, 0.0) * 0.5, d < 0.004 || dep > 0.03));
}
fn x13hard_ship(o0: MkOut, i: MkIn, x: MkExtra, f: f32, cav: f32) -> MkOut {
  var o = o0;
  let id = ${f(MARK)} - x.extra.y;
  if (id < 0.5 || id > 4.5 || f > 0.02) { return o; }
  let fade = 1.0 - mk_ss(0.006, 0.016, f);
  var t = vec4f(0.0);
  var p = vec2f(0.0); var gx = i.duvx; var gy = i.duvy; var w = 1.0; var md = 0;
  if (id < 1.5 && i.uv.y > ${f(OFF - 1)}) {
    p = vec2f(i.uv.x, i.uv.y - ${f(OFF)}); md = 1;
  } else if (id > 1.5 && id < 2.5) {
    let q = x13hard_sw(x13hard_rim(i.pos));
    gx = x13hard_sw(x13hard_rim(i.pos + i.dpx)) - q; gy = x13hard_sw(x13hard_rim(i.pos + i.dpy)) - q;
    gx = clamp(gx, vec2f(-0.02), vec2f(0.02)); gy = clamp(gy, vec2f(-0.02), vec2f(0.02));
    let c = floor(q.x / ${f(CELL)}); let h = mk_h2v(vec2i(i32(c), 3), 131u);
    var l = q.x - c * ${f(CELL)};
    w = mix(0.8, 1.0, h.x) * mk_ss(0.0, 0.05, l) * mk_ss(${f(CELL)}, ${f(CELL - 0.05)}, l) * mk_ss(-0.155, -0.1, q.y) * mk_ss(0.12, 0.095, q.y);
    if (h.y > 0.5) { l = ${f(CELL)} - l; }
    p = vec2f(l + select(0.0, ${f(CELL)}, fract(h.y * 2.0) > 0.55), ${f(RIM)} + clamp(q.y, -0.155, 0.123)); md = 2;
  } else {
    let an = abs(i.ng);
    var a = vec3f(1.0, 0.0, 0.0); var b = vec3f(0.0, 1.0, 0.0);
    if (an.x > an.y && an.x > an.z) { a = vec3f(0.0, 0.0, 1.0); } else if (an.y > an.z) { b = vec3f(0.0, 0.0, 1.0); }
    let k = select(1.0, 0.8, id > 3.5);
    if (id > 3.5 && an.y > an.x && an.y > an.z) { a = vec3f(0.0, 0.0, 1.0); b = vec3f(1.0, 0.0, 0.0); }
    p = vec2f(dot(i.pos, a), dot(i.pos, b)) * k + 0.37;
    gx = vec2f(dot(i.dpx, a), dot(i.dpx, b)) * k; gy = vec2f(dot(i.dpy, a), dot(i.dpy, b)) * k;
    let row = floor(p.y / 0.25);
    p = vec2f(p.x + row * 0.291, ${f(GEN + 0.02)} + p.y - row * 0.25); md = 3; w = select(0.7, 1.0, id > 2.5);
  }
  if (w * fade <= 0.0) { return o; }
  t = x13hard_tex(p, gx, gy);
  let base = o.s.albedo; let lum = mk_lum(base);
  let warm = saturate((base.r - base.b) * 4.0);
  let keep = w * fade * (1.0 - 0.7 * cav);
  var c = base;
  if (md == 1 && t.a > 0.02) {
    //                                   
    let lab = mix(vec3f(0.62, 0.62, 0.6), vec3f(0.03), saturate(t.b / max(t.a, 0.05)));
    o.s.albedo = mix(base, lab, t.a * fade); o.s.metal = mix(o.s.metal, 0.0, t.a * fade); o.s.rough = mix(o.s.rough, 0.6, t.a * fade);
    return o;
  }
  let bare = vec3f(0.66, 0.66, 0.67);
  let pale = mk_ss(0.2, 0.4, lum) * (1.0 - warm);
  //                                                                                      
  c *= 1.0 - saturate(t.b * 1.4) * keep * mix(0.4, select(0.6, 0.58, md == 2), pale);
  let lit = mix(bare, min(base * 1.45 + 0.06, vec3f(0.9)), pale);
  c = mix(c, lit, saturate(t.r * keep * mix(select(0.85, 1.0, md == 1), 0.6, pale)));
  let chipc = mix(bare * 1.1, base * 0.6, pale);
  c = mix(c, chipc, saturate(t.g * keep * 0.9));
  o.s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  return o;
}
`;
