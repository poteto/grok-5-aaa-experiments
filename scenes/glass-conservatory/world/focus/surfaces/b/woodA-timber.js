import { swap } from '../bkit.js';
import { STAGE } from '../../../gen/arch-wing-plan.js';
import { shapeTimber, BENCH } from './woodA-timber-geo.js';
import { POTS, BUCKET, START, IDX } from './woodA-timber-pots.js';
import { usable, f4, tight } from './woodA-util.js';

const ANCHOR = 's.model = vec4f(nm.z, nm.w, polish, 0.0);';
const f3 = (v) =>
  (+v)
    .toFixed(3)
    .replace(/^(-?)0\./, '$1.')
    .replace(/\.?0+$/, '')
    .replace(/^$/, '0') || '0';
const v4 = (a) => `vec4f(${a.map(f3).join(',')})`;

const HELP = /* wgsl */ `
var<private> srfWoodAFilm: f32;
const srfWoodAPots = array<vec4f, ${POTS.length}>(${POTS.map((p) => v4(p.slice(0, 4))).join(',')});
const srfWoodAPotK = array<vec2f, ${POTS.length}>(${POTS.map((p) => `vec2f(${f3(p[4])},${f3(p[5])})`).join(',')});
const srfWoodAPotS = array<i32, ${START.length}>(${START.join(',')});
const srfWoodAPotI = array<i32, ${IDX.length}>(${IDX.join(',')});
fn srfWoodAN(p: vec2f) -> vec4f { return tnoise4(p) - vec4f(0.552, 0.445, 0.529, 0.515); }

fn srfWoodAProf(t: f32, e: f32, duty: f32) -> f32 {
  let x = fract(t);
  return smoothstep(0.95 - duty - 0.3 - e, 0.95 - duty + 0.08 + e, x) * (1.0 - smoothstep(0.9 - e, 0.98, x));
}
fn srfWoodALate(t: f32, w: f32, duty: f32) -> f32 {
  let e = clamp(w, 0.03, 0.3);
  let a = (srfWoodAProf(t - w * 0.3, e, duty) + srfWoodAProf(t + w * 0.3, e, duty)) * 0.5;
  return mix(a, duty + 0.08, smoothstep(0.25, 0.8, w));
}

fn srfWoodAMarks(wp: vec3f, jit: vec2f, aa: f32) -> vec4f {
  var o = vec4f(0.0);
  let b = i32(floor((wp.z - ${f4(STAGE.z0)}) / ${f4(BUCKET)}));
  if (b < 0 || b >= ${START.length - 1}) { return o; }
  let i0 = srfWoodAPotS[b]; let i1 = srfWoodAPotS[b + 1];
  for (var i = 0; i < 10; i++) {
    if (i0 + i >= i1) { break; }
    let id = srfWoodAPotI[i0 + i]; let P = srfWoodAPots[id]; let K = srfWoodAPotK[id];
    let dy = wp.y - P.y; if (dy > 0.03 || dy < -0.16) { continue; }
    let rel = wp.xz - P.xz; let d = length(rel) - P.w;
    if (d > 0.1) { continue; }
    let ph = f32(id) * 1.7;
    if (K.y < 0.5) {
      let dd = length(rel * vec2f(1.0, 0.8)) - P.w + jit.x * 0.05;
      let fall = 1.0 - smoothstep(0.0, 0.14, -dy - 0.02 + jit.y * 0.1);
      let dm = (1.0 - smoothstep(0.01, 0.085, dd)) * K.x * fall;
      o.x = max(o.x, dm);
      o.y = max(o.y, (1.0 - smoothstep(0.005, 0.05, d + jit.y * 0.06)) * smoothstep(0.5, 0.8, K.x) * fall);
    } else if (dy > -0.012) {
      let ang = atan2(rel.y, rel.x);
      let wob = 0.006 * sin(ang * 2.0 + ph) + 0.003 * sin(ang * 5.0 + ph * 2.0) + jit.y * 0.012;
      let gap = smoothstep(-0.9, 0.5, sin(ang + ph) + 0.6 * sin(ang * 3.0 - ph * 1.3) + jit.x);
      let e = d + wob; let w = max(0.004, aa);
      let outerE = 1.0 - smoothstep(-w, w, e);
      let ring = outerE * exp(min(e, 0.0) / (0.014 + 0.014 * K.x + aa));
      let e2 = e + P.w * (0.25 + 0.2 * fract(ph));
      let ring2 = (1.0 - smoothstep(-w, w, e2)) * exp(min(e2, 0.0) / (0.01 + aa)) * (1.0 - gap * 0.7);
      o.z = max(o.z, saturate(ring * (0.4 + 0.6 * gap) + 0.45 * ring2) * (0.55 + 0.45 * K.x));
      o.w = max(o.w, outerE * K.x);
    }
  }
  return o;
}
`;

const G = {
  GS: 'vec3f(0.86, 0.885, 0.90)',
  GB: 'vec3f(0.867, 0.868, 0.864)',
  GT: 'vec3f(0.95, 0.93, 0.90)',
  GL: 'vec3f(0.951, 0.928, 0.903)',
  G0: 'vec3f(0.974, 0.947, 0.912)',
};

const BODY = /* wgsl */ `
let waK = clamp(srfWoodAK() * (1.0 + srfWoodAD(1)), 0.0, 2.0);
let waC = floor((-gVary.xz - 7.0) / 4.0); let waF = -gVary.xz - 8.0 - waC * 4.0;
let waG = vec3f(waF.x * 2.0 - 1.0, gVary.y, waF.y);
srfWoodAFilm = 0.0;
let waDx = dpdx(waG); let waDy = dpdy(waG); let waW1 = dpdx(wp); let waW2 = dpdy(wp);
if (waK > 0.0 && gVary.x < -3.0 && f.fp > 0.0) {
  let k1 = saturate(waK); let amp = max(1.0 + srfWoodAD(4) * 0.6 + (waK - k1), 0.0) * k1;
  let code = u32(round(gVary.w));
  let dim = vec3f(waC.x * 0.003, f32(code & 63u) * 0.0015, waC.y * 0.008);
  let role = (code >> 6u) & 3u;
  let q = waG * dim;
  let fpq = max(length(waDx * dim), length(waDy * dim));
  let fp = min(fpq, f.fp * 1.5);
  let sd = hash33(vec3f(rnd * 113.1, dim.x * 71.0, dim.z * 17.0));
  let sd2 = hash33(vec3f(rnd * 57.3 + 3.1, dim.z * 29.0, 7.7));
  let quarter = step(0.78, sd2.x);
  var pith = mix(vec2f((sd.x - 0.5) * dim.x * 2.4, -(dim.y + 0.03 + sd.y * 0.10)), vec2f((dim.x + 0.05 + sd.y * 0.1) * sign(sd.x - 0.5), (sd2.y - 0.5) * 0.04), quarter);
  pith += (sd2.yz - 0.5) * vec2f(0.025, 0.03) * (q.z - dim.z * 0.5);
  let nz = srfWoodAN(vec2f(q.x * 1.3 + q.y * 0.7, q.z * 0.16) + sd.xy * 5.0);
  let nz2 = srfWoodAN(vec2f(q.x * 5.0 + q.y * 3.0, q.z * 0.7) + sd.yz * 3.0);
  var rel = q.xy - pith;
  var knot = 0.0; var halo = 0.0; var swell = 0.0; var kr = 0.0;
  let cell = 0.55; let ci = floor(q.z / cell);
  let kh = hash33(vec3f(ci, rnd * 91.0, 4.2));
  let krad = min(0.008 + 0.010 * fract(kh.x * 7.3), dim.x * 0.32);
  let room = max(dim.x - krad * 1.3 - 0.012, 0.0);
  let kc = vec2f((kh.y - 0.5) * 2.0 * room, (ci + 0.3 + 0.4 * kh.z) * cell);
  if (kh.x < 0.6 && dim.x > 0.03 && dim.x > dim.y * 1.5 && kc.y > 0.15 && kc.y < dim.z - 0.15) {
    let kd = vec2f(q.x - kc.x - q.y * 0.15, (q.z - kc.y - q.y * 0.3) * 0.7);
    let kl = length(kd) / krad + nz2.x * 0.4;
    let ka = max(fp / krad, 0.15);
    let inside = smoothstep(0.004, 0.012, dim.x - abs(q.x));
    knot = (1.0 - smoothstep(1.0 - ka, 1.0 + ka, kl)) * inside;
    halo = exp(-max(kl - 0.8, 0.0) * 1.3) * inside;
    let w2 = max(1.0 - kl * kl / 12.0, 0.0);
    swell = w2 * w2 * w2 * krad * 0.75 * inside;
    kr = kl;
  }
  let r = length(rel) + nz.x * 0.005 + nz2.y * 0.0006 + swell;
  let rw = 0.005 + 0.005 * sd.z;
  let t0 = r / rw;
  let t = t0 + 1.3 * sin(t0 * 0.37 + sd.x * 9.0) + 0.6 * sin(t0 * 0.91 + sd.y * 5.0);
  let yr = hash11(floor(t) + sd.z * 50.0);
  let rd = normalize(rel + vec2f(1e-5));
  let fw = max(abs(dot(waDx.xy * dim.xy, rd)), abs(dot(waDy.xy * dim.xy, rd))) / rw;
  let late = srfWoodALate(t, fw, 0.15 + 0.25 * yr);
  let lateC = late - 0.355;
  let band = srfWoodAN(vec2f(t0 * 0.012 + sd.x, q.z * 0.05 + sd.y)).z;
  let isEnd = select(0.0, 1.0, srfWoodK == 2);

  let de = dim.x - abs(q.x); let dn = min(q.z, dim.z - q.z);
  let show = smoothstep(0.3, 0.8, waG.y);
  let arris = (1.0 - smoothstep(0.002, 0.012 + fp, de + nz2.z * 0.008)) * smoothstep(-0.2, 0.6, waG.y);

  var chk = 0.0;
  let side = step(dim.z * 0.5, q.z);
  for (var i = 0; i < 2; i++) {
    let ch = hash33(vec3f(f32(i) + side * 5.0, rnd * 77.0, dim.z));
    if (ch.x < 0.6) {
      let cl = (0.05 + 0.22 * ch.y) * min(1.0, dim.z * 1.5);
      let along = dn / cl;
      if (along < 1.0) {
        let cx = (ch.z - 0.5) * dim.x * 1.3 + nz.y * 0.01 + nz2.w * 0.002;
        let cw = (0.0018 + 0.0022 * ch.y) * (1.0 - along);
        let cwf = max(cw, fp * 0.7);
        chk = max(chk, (1.0 - smoothstep(cwf * 0.5, cwf * 1.2, abs(q.x - cx))) * saturate(cw / cwf * 1.5));
      }
    }
  }

  var seat = 0.0; var mk4 = vec4f(0.0); var gain = ${G.G0};
  if (role == 1u || role == 2u) {
    let bz = wp.z - ${f4(BENCH[2])};
    let sit = max(exp(-(bz - 0.2) * (bz - 0.2) / 0.035), 0.6 * exp(-(bz + 0.25) * (bz + 0.25) / 0.03));
    let reach = select(smoothstep(0.55, 0.75, wp.y) * 0.8, 0.55 + 0.45 * smoothstep(3.9, 3.55, wp.x), role == 1u);
    seat = smoothstep(0.25, 0.75, sit * reach + nz.z * 0.5 + lateC * 0.15) * show;
    gain = select(${G.GB}, ${G.GS}, role == 1u);
  } else if (role == 3u) {
    mk4 = srfWoodAMarks(wp, nz.xy + nz2.zw * 0.6, fp);
    gain = select(${G.GL}, ${G.GT}, wp.y > 0.8);
  }
  let worn = max(seat, arris * 0.7);

  let ma0 = min(amp, 1.5);
  let chr = f32(code >> 8u) / 15.0 * 2.0 - 1.0;
  let spread = select(select(0.0, 0.14, role == 3u), 0.16, role == 1u || role == 2u) * ma0;
  var c = alb / max(mix(vec3f(1.0), cm.rgb * 2.0, (0.8 - far * 0.3) * 0.5 * k1), vec3f(0.5)) * (1.0 - 0.02 * k1);
  c *= 1.0 + chr * spread;
  c = max(mix(c, vec3f(luma(c)), chr * spread), vec3f(0.0));
  let gr = (lateC * (0.6 + 0.9 * yr) * (1.0 - 0.4 * seat) + band * 1.4) * amp * mix(1.0, 1.3, isEnd);
  c *= exp(-vec3f(0.55, 0.70, 0.90) * clamp(gr, -1.0, 1.2) - 0.02 * amp);
  c = mix(c, vec3f(luma(c)), saturate(-lateC) * 0.5 * k1);
  c *= 1.0 + 0.03 * k1;
  let kring = 0.5 + 0.5 * sin(kr * 16.0 + nz2.y * 4.0);
  let kc3 = alb * vec3f(0.50, 0.36, 0.27) * (0.8 + 0.4 * mix(kring, 0.5, smoothstep(0.05, 0.25, fp / 0.01))) * (1.0 - 0.45 * smoothstep(0.6, 1.0, kr));
  c *= mix(vec3f(1.0), vec3f(0.80, 0.74, 0.70), halo * k1);
  c = mix(c, kc3, knot * 0.8 * k1);
  c *= 1.0 + 0.02 * k1;
  let lc = luma(c);
  c = mix(c, lc * vec3f(1.36, 0.96, 0.64) * 1.05, seat * 0.7 * min(amp, 1.3));
  c *= 1.0 + 0.15 * arris * k1;
  c *= mix(vec3f(1.0), gain, k1);
  c *= 1.0 - 0.65 * chk * k1;
  let ma = ma0;
  c *= mix(vec3f(1.0), vec3f(0.5, 0.48, 0.45), saturate(mk4.x * 1.2 * ma));
  let alg = saturate(mk4.y * ma * (0.7 + nz2.x * 2.5 - lateC * 0.6));
  c = mix(c, mix(c * vec3f(0.6, 0.72, 0.42), vec3f(0.048, 0.056, 0.025), 0.6) * (0.8 + 0.6 * late), alg * 0.75);
  let ringK = saturate(mk4.z * 1.3 * ma);
  c *= 1.0 - 0.6 * ringK - 0.18 * saturate(mk4.w * ma);
  alb = max(c, vec3f(0.0));

  let sl = (srfWoodAProf(t + 0.08, 0.1, 0.27) - srfWoodAProf(t - 0.08, 0.1, 0.27)) * (1.0 - smoothstep(0.1, 0.4, fw));
  let a1 = cross(waW2, si.n); let a2 = cross(si.n, waW1); let sg = select(1.0, -1.0, dot(waW1, a1) < 0.0);
  let gq = (a1 * dot(waDx.xy * dim.xy, rd) + a2 * dot(waDy.xy * dim.xy, rd)) * sg;
  let gdir = gq / max(length(gq), 1e-20);
  n = norm_safe(n - gdir * sl * 0.25 * (1.0 - worn * 0.8) * amp);
  srfWoodAFilm = -0.7 * saturate(ringK + alg + 0.5 * mk4.w * k1 + 0.4 * mk4.x * k1);
  rough = clamp(rough - seat * 0.14 * k1 + select(0.0, 0.05, role == 1u || role == 2u) * k1 - arris * 0.05 * k1 - knot * 0.1 * k1 + lateC * -0.08 * k1 + alg * 0.1, 0.3, 1.0);
  wet = max(wet, mk4.x * 0.4 * k1);
  ao *= 1.0 - 0.4 * chk * k1;
}`;

export default {
  materials(M, ctx) {
    const m = M.wood;
    if (!m?.wgsl?.includes('var<private> srfWoodK')) return false;
    const o = swap(m, ANCHOR, tight(BODY) + '\n    ' + ANCHOR);
    o.wgsl += '\n' + ctx.K.wgsl + tight(HELP);
    M.wood = swap(
      o,
      ANCHOR,
      `${ANCHOR}\n    if (srfWoodAFilm != 0.0) { s.model = vec4f(nm.z, nm.w, srfWoodAFilm, 6.0); }`,
    );
    return true;
  },
  prepare(parts, ctx) {
    ctx.engine.woodAOrig = new Map(parts.filter((p) => usable(p, 'wood')).map((p) => [p.name, p.geometry]));
  },
  late(parts, ctx) {
    const O = ctx.engine.woodAOrig,
      st = (ctx.engine.woodAStats = { added: 0, rebuilt: 0, verts: 0 });
    for (const p of parts) {
      if (!usable(p, 'wood')) continue;
      const o = O?.get(p.name);
      p.geometry = shapeTimber(
        p.geometry,
        o && o !== p.geometry && o.index.length === p.geometry.index.length ? o : null,
        st,
      );
    }
    ctx.engine.woodAOrig = null;
  },
};
