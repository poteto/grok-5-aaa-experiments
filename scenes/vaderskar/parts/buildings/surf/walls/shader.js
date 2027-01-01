import { MODEL } from './model.js';

export const shader = () =>
  MODEL +
  /* wgsl */ `
const WALLS_K = 0.012;
const WALLS_GAP = 0.75;
fn wallsTakes(mat: u32) -> bool { return gVil && (mat == 1u || mat == 2u || mat == 3u || mat == 22u || mat == 32u); }

struct wallsG { a: vec4f, b: vec4f, uv: vec2f, dx: vec2f, dy: vec2f, l: i32, sg: vec2f, lod: f32 };

fn wallsLib(id: f32, off: f32, q: vec2f, dx: vec2f, dy: vec2f, hw: f32, shift: f32, full: bool) -> wallsG {
  var g: wallsG;
  let ii = i32(id + 0.5); let lib = ii & 31;
  g.sg = vec2f(select(1.0, -1.0, ii >= 32), select(1.0, -1.0, off > 0.5));
  let fit = min(1.0, 0.094 / max(hw, 0.01));
  let k = vec2f(1.0 / 2.048, fit / 1.024) * g.sg;
  let band = (f32(lib % 5) + 0.5) * 0.2;
  let across = clamp(q.y * fit + shift * max(0.094 - hw, 0.0), -0.097, 0.097);
  g.uv = vec2f(q.x * k.x + off * 7.13, band + across * g.sg.y / 1.024);
  g.dx = dx * k; g.dy = dy * k; g.l = lib / 5;
  let fp = max(length(g.dx), length(g.dy)) * 0.5 + min(length(g.dx), length(g.dy)) * 0.5;
  g.lod = log2(max(fp * 1024.0, 1.0));
  g.a = textureSampleGrad(wallsA, xRep, g.uv, g.l, g.dx, g.dy);
  g.b = vec4f(0.5, 0.5, 0.0, 0.0);
  if (full) { g.b = textureSampleGrad(wallsB, xRep, g.uv, g.l, g.dx, g.dy); }
  return g;
}
fn wallsFine(q: vec2f, dx: vec2f, dy: vec2f, off: f32) -> vec4f {
  if (gPx > 0.005) { return vec4f(0.0); }
  let k = vec2f(1.0 / 0.64, 1.0 / 0.32);
  let t = textureSampleGrad(wallsE, xRep, q * k + vec2f(off * 3.1, off * 5.7), 1, dx * k, dy * k);
  let a = 1.0 - smoothstep(0.002, 0.005, gPx);
  return vec4f((t.x - 0.5) / 0.18, t.w * 2.0 - 1.0, t.y * 2.0 - 1.0, t.z - 0.5) * a;
}
fn wallsLib2(g: wallsG) -> vec4f { return textureSampleGrad(wallsB, xRep, g.uv, g.l + 3, g.dx, g.dy); }
fn wallsSlope(g: wallsG) -> vec2f { return (g.b.xy * 2.0 - 1.0) * 2.0 * g.sg; }
fn wallsMicro(g: wallsG, l: vec3f, k: f32) -> f32 {
  let hz = select(g.b.w, g.b.z, l.y * g.sg.y > 0.0) * 2.0 * k;
  let el = l.z / max(abs(l.y), 0.05);
  return 1.0 - 0.75 * smoothstep(el * 0.8, el * 1.3 + 0.05, hz) * step(0.0, l.z);
}
fn wallsCav(g: wallsG) -> f32 { return clamp(1.0 - (g.b.z + g.b.w) * 0.9, 0.45, 1.0); }

fn wallsMask(r: f32, c: f32, w0: f32, lod: f32) -> f32 {
  let w = w0 + 0.012 * lod * lod * 0.5 + 0.01 * lod;
  let m = wallsCov(r, c, w);
  return mix(m, c, smoothstep(4.0, 7.0, lod));
}

fn wallsOld(c: vec3f, m: u32, age: f32, old: f32, x: f32) -> vec3f {
  let a = age - 0.6;
  let f0 = vec4f(1.0, a, old, x); let f1 = vec4f(a * a, a * old, old * x, a * x);
  let l = wallsLum(c);
  var o = vec3f(0.0);
  for (var i = 0u; i < 3u; i++) {
    let b = 1u + (m * 3u + i) * 6u;
    let s = dot(wallsD(b), f0) + dot(wallsD(b + 1u), f1);
    let t = dot(wallsD(b + 2u), f0) + dot(wallsD(b + 3u), f1);
    let u = dot(wallsD(b + 4u), f0) + dot(wallsD(b + 5u), f1);
    o[i] = s * c[i] + t * l + u * 0.05;
  }
  return max(o, vec3f(0.004));
}

fn wallsAtlas(q: vec2f, P0: vec4f, layer: i32) -> vec4f {
  let uv = P0.xy + clamp(q, vec2f(0.0), xSize()) * P0.zw;
  let fp = max(length(gQx * P0.zw), length(gQy * P0.zw)) * 2048.0;
  return textureSampleLevel(wallsC, xClamp, uv, layer, clamp(log2(max(fp, 1.0)), 0.0, 4.0));
}

fn wallsProud(p: f32, tw: f32, up: f32) -> f32 { return p * mix(1.0, 0.35 + 1.1 * (1.0 - bss(0.0, 2.2, up)), tw); }
fn wallsRun(y: f32, j: f32, s: f32) -> f32 {
  let p = fract(j * 0.618 + s * 7.0) * 40.0;
  let n = 0.5 + 0.3 * sin(y * 4.1 + p) + 0.25 * sin(y * 7.3 + p * 1.7);
  return 0.35 + 1.3 * bss(0.2, 0.8, n);
}
fn wallsAway() -> f32 { return max(bss(68.0, 110.0, xDist()), bss(0.05, 0.1, gPx)); }
fn wallsFarC(c: vec3f, q: vec2f, gb: u32, T: vec3f, away: f32) -> vec3f {
  if (away <= 0.0) { return c; }
  let g = clamp(q / max(xSize(), vec2f(0.01)) * 6.0 - 0.5, vec2f(0.0), vec2f(5.0));
  let i = min(vec2u(g), vec2u(4u)); let f = g - vec2f(i);
  let a = gb + (i.y * 6u + i.x) * 2u;
  let mn = mix(mix(wallsD(a).xyz, wallsD(a + 2u).xyz, f.x), mix(wallsD(a + 12u).xyz, wallsD(a + 14u).xyz, f.x), f.y);
  let gn = mix(mix(wallsD(a + 1u).xyz, wallsD(a + 3u).xyz, f.x), mix(wallsD(a + 13u).xyz, wallsD(a + 15u).xyz, f.x), f.y);
  let far = mix(c, mn * T, 0.45) * gn;
  return mix(c, far, away);
}
fn wallsAtlasB(q: vec2f, P0: vec4f, layer: i32, lo: f32, hi: f32, hold: f32) -> vec4f {
  let a = length(gQx * P0.zw) * 2048.0; let b = length(gQy * P0.zw) * 2048.0;
  let fp = max(sqrt(a * b), max(a, b) * 0.5);
  let lod = clamp(log2(max(mix(max(a, b), fp, hold), 1.0)), 0.0, 4.0);
  let inset = min((0.6 * exp2(lod)) / (P0.z * 2048.0), (hi - lo) * 0.5);
  let qq = vec2f(mix(q.x, clamp(q.x, lo + inset, max(hi - inset, lo + inset)), hold), q.y);
  let uv = P0.xy + clamp(qq, vec2f(0.0), xSize()) * P0.zw;
  return textureSampleLevel(wallsC, xClamp, uv, layer, lod);
}

fn wallsClad(c0: vec3f, mat: u32) -> BS {
  let P0 = wallsP(0u); let P1 = wallsP(1u);
  let fb = u32(P1.x); let layer = i32(P1.y);
  let F0 = wallsD(fb); let F1 = wallsD(fb + 1u); let F2 = wallsD(fb + 2u); let F3 = wallsD(fb + 3u);
  let T = F0.xyz; let sev = F0.w; let nrm = F1.xyz; let cls = F1.w; let kind = F2.w;
  let K = wallsK();
  var live = vec3f(1.0);
  if (mat == 1u) { live = gGain / max(F2.xyz, vec3f(1e-3)); gGainK = 0.0; }
  var s = bS(T, 0.9);
  gMean = vec4f(T * live, 1.0);
  s.rough = 0.92; s.spec = 0.2; s.sheen = 0.3;
  if (kind > 2.5) { s.rough = 0.88; s.spec = 0.6; s.sheen = 0.0; } else if (kind > 1.5) {
    s.rough = mix(0.45, 0.75, gAge); s.spec = 0.8; s.sheen = 0.0;
  }

  let P = gP; let pitch = P.prof.x; let bw = P.prof.y; let dep = P.prof.z; let sty = i32(P.prof.w + 0.5);
  let amt = P.misc.x; let sd = u32(P.misc.y + 0.5);
  let nb = i32(F3.y); let bb = u32(F3.x);
  let x = gQ.x; let y = gQ.y;
  let fa = max(abs(gQx.x) + abs(gQy.x), 1e-5); let fy = max(abs(gQx.y) + abs(gQy.y), 1e-5);
  let keep = bKeep(pitch, fa); let keepT = bKeep(pitch * 1.6, fa);
  let drawn = gMode == 1u;
  let L = hSunDir(); let lu = dot(L, P.u.xyz); let lv = dot(L, P.v.xyz); let ln = dot(L, P.n.xyz);
  let slope = -lu / max(ln, 0.12);
  let vs = clamp(-dot(gV, P.u.xyz) / max(dot(gV, P.n.xyz), 0.2), -3.0, 3.0) * dep;
  let gapW = max(pitch - bw, 0.01);
  let fl = min(abs(vs), gapW); let stM = min(abs(slope) * dep, gapW);
  let same = vs * slope > 0.0;
  let shM = select(min(stM, gapW - fl), max(stM - fl, 0.0), same) / pitch;
  let flL = clamp(select(lu, -lu, vs > 0.0) / max(ln, 0.05), 0.0, 1.6);
  let meanSh = 1.0 - 0.92 * shM + (flL - 1.0) * 0.85 * fl / pitch;

  let wb = u32(P1.z); let wxOn = P1.z > 0.5;
  var WH = vec4f(0.0);
  if (wxOn) { WH = wallsD(wb); }
  let W = WH.x; let W1 = min(W, 1.0);
  if ((drawn && keepT <= 0.0) || !xMain()) {
    let a = wallsAtlas(gQ, P0, layer);
    var c = wallsModel(T, kind, cls, a) * nrm * live;
    if (wxOn) {
      c = wallsModelW(T, kind, cls, vec4f(a.x * 2.0 - 1.0, a.y, a.z, a.w * 2.0), W, 0.0) * nrm;
      c = wallsFarC(c, gQ, u32(wallsD(wb + 1u).y), T, wallsAway()) * live;
    }
    if (sty == 2) { c *= 1.0 - WALLS_GAP * bw / pitch; } else { s.ao = 0.93; if (ln > 0.0) { s.sh = max(meanSh, 0.0); } }
    s.alb = c; return s;
  }

  var k = clamp(i32(floor(x / pitch)), 0, nb - 1);
  var A = vec3f(0.0); var B = vec3f(0.0);
  for (var vj = 0; vj < 3; vj++) {
    var jIdx = k + vj;
    var left = false;
    if (vj == 2) {
      if (x < A.x && k > 0) { k -= 1; B = A; jIdx = k; left = true; }
      else if (x >= B.x && k < nb - 1) { k += 1; A = B; jIdx = k; }
      else { break; }
    }
    let jv = vJoint(jIdx, y);
    if (vj == 0 || left) { A = jv; } else { B = jv; }
  }
  let inA = select(0.0, 1.0, k > 0); let inB = select(0.0, 1.0, k + 1 < nb);
  let ha = A.y * inA; let hb = B.y * inB;
  let da = x - (A.x + ha); let db = (B.x - hb) - x;
  let nearA = (x - A.x) < (B.x - x);
  let jk = select(k + 1, k, nearA); let Jn = select(B, A, nearA); let inN = select(inB, inA, nearA);
  let dj = x - Jn.x;
  let fw = max(fa, 0.0015);
  let side = !drawn && ((gAux > 0.1 && gAux < 0.4) || (gAux > 0.6 && gAux < 0.9));
  let endf = !drawn && gAux > 0.42 && gAux < 0.58;

  var id = k; var across = x - 0.5 * (A.x + B.x); var hw = 0.5 * (B.x - A.x); var edge = 1.0;
  var lo = A.x; var hi = B.x;
  var gap = 0.0; var dark = 1.0; var on = false; var nailX = 0.0;
  let kp = select(1.0, keep, drawn);
  let eb = wb + 2u; var WH2 = vec4f(0.0); var nearW = 1.0;
  if (wxOn) { WH2 = wallsD(wb + 1u); nearW = 1.0 - wallsAway(); }
  let fromA = select(lu > 0.0, slope > 0.0, ln > 0.0);
  let throwK = clamp(abs(slope) * 1.25, 0.8, 3.0);
  let rake = WH2.w;
  var stepSh = 0.0; var stepAo = 0.0;
  if (sty == 2) {
    edge = min(select(1.0, da, inA > 0.5), select(1.0, db, inB > 0.5));
    lo = A.x + ha; hi = B.x - hb; hw = 0.5 * (hi - lo);
    var jk2 = 1.0; var gapX = 0.0;
    if (wxOn) {
      let rk = min(WH.y, 1.2);
      jk2 = mix(1.0, wallsD(eb + u32(clamp(jk, 0, nb - 1)) * 3u).z * wallsRun(y, f32(jk), P.n.w), min(0.3 + rk, 1.0) * W1 * 0.8 * nearW);
      gapX = min(max(jk2 - 1.0, 0.0) * 0.6 * rk, 0.5) * Jn.y * nearW;
      if (WH.z > 0.0) {
        let up0 = y - wallsD(bb + u32(k) * 3u).z;
        let kn = select(min(k + 1, nb - 1), max(k - 1, 0), fromA);
        let pn = wallsProud(wallsD(eb + u32(kn) * 3u).x, wallsD(eb + u32(kn) * 3u + 1u).y, up0) - wallsProud(wallsD(eb + u32(k) * 3u).x, wallsD(eb + u32(k) * 3u + 1u).y, up0);
        let st2 = min(max(pn, 0.0) * throwK, hw * 1.2);
        let dd = select(db, da, fromA); let inn = select(inB, inA, fromA);
        stepSh = bPulse(dd, -1.0, st2, fw) * step(0.002, st2) * inn * kp;
        stepAo = clamp(pn * 40.0, 0.0, 1.0) * (1.0 - bss(0.0, 0.06, dd)) * inn * kp;
      }
    }
    if (drawn) { gap = mix(bw / pitch, bPulse(dj, -Jn.y - gapX, Jn.y + gapX, fw) * inN, keep); }
    else if (gapX > 0.0) { gap = bPulse(dj, -Jn.y - gapX, Jn.y + gapX, fw) * inN; }
    if (ln > 0.0) {
      let st = (0.004 + 0.008 * vH(k, 13u, sd)) * max(abs(slope), 0.8) * jk2;
      let d = select(db, da, slope > 0.0); let inn = select(inB, inA, slope > 0.0);
      s.sh = (1.0 - mix(0.75, 0.62, W1 * nearW) * (1.0 - bss(st - fw, st + fw, d)) * inn * kp) * (1.0 - 0.13 * W1 * nearW * min(st / pitch, 0.5) * kp);
    }
    s.ao = mix(1.0, 0.7 + 0.3 * bss(0.0, 0.02, edge), kp);
    let jw = 0.012 + 0.5 * fa;
    dark = mix(1.0, (1.0 - min(0.2 * jk2, 0.6) * (1.0 - bss(0.0, jw, edge))) / (1.0 - min(0.2 * jw, 0.2 * hw) / pitch), kp);
    nailX = select(-0.55, 0.55, across > 0.0) * hw;
  } else {
    var cov = 0.0; var flank = 0.0; on = gAux > 0.5;
    if (drawn) {
      cov = bPulse(dj, -Jn.y, Jn.y, fw) * inN;
      on = abs(dj) < Jn.y && inN > 0.5;
      let vz = vs * Jn.z / dep;
      flank = clamp(bPulse(dj, min(-Jn.y, -Jn.y - vz), max(Jn.y, Jn.y - vz), fw) - cov, 0.0, 1.0) * inN;
    }
    let e = max(min(select(1.0, da, inA > 0.5), select(1.0, db, inB > 0.5)), 0.0);
    var shL = 1.0; var jk2 = 1.0;
    if (wxOn) {
      let kc = select(k + 1, k, fromA);
      let ci = eb + u32(nb + kc) * 3u;
      let e = wallsD(ci);
      let rk = min(WH.y, 1.2);
      jk2 = mix(1.0, e.z * wallsRun(y, f32(kc), P.n.w), min(0.4 + rk, 1.0) * W1 * 0.8 * nearW * (1.0 - 0.6 * rake));
      if (e.x > 0.0) {
        let pr = wallsProud(e.x, wallsD(ci + 1u).y, y - wallsD(bb + u32(nb + kc) * 3u).z);
        let dd = select(db, da, fromA); let inn = select(inB, inA, fromA);
        let st2 = min(abs(slope) * dep + pr * throwK, gapW * mix(0.75, 0.9, rake));
        stepSh = bPulse(dd, -1.0, st2, fw) * inn * kp;
        stepAo = clamp(pr * 40.0, 0.0, 1.0) * (1.0 - bss(0.0, 0.07, dd)) * inn * kp;
      }
    }
    if (ln > 0.0) {
      let st = abs(slope) * select(B.z, A.z, slope > 0.0) * jk2;
      let sh0 = select(0.0, vs, drawn);
      let d = select(db - sh0, da + sh0, slope > 0.0); let inn = select(inB, inA, slope > 0.0);
      let soft = fw * 0.5 + 0.0015 + st * 0.03;
      shL = 1.0 - 0.92 * (1.0 - bss(st - soft, st + soft, d)) * inn;
    }
    let aoL = 0.5 + 0.5 * bss(0.0, 0.04, e);
    let crev = 1.0 - min(0.35 * jk2, 0.6) * (1.0 - bss(0.0, 0.014 + fa, e));
    if (on) {
      id = nb + jk; across = dj; hw = Jn.y; edge = Jn.y - abs(dj); lo = Jn.x - Jn.y; hi = Jn.x + Jn.y;
      nailX = select(0.0, select(-0.6, 0.6, across > 0.0) * hw, sty == 1);
    }
    else { edge = e; lo = A.x + ha; hi = B.x - hb; nailX = 99.0; }
    let crevK = 0.985 / (1.0 - min(0.35 * (0.014 + fa), 0.175 * gapW) / pitch);
    if (drawn) {
      if (ln > 0.0) { s.sh = max(mix(meanSh, shL * max(1.0 - cov - flank, 0.0) + cov + flank * flL, keep), 0.0); }
      s.ao = mix(0.93, mix(mix(aoL, 0.8, flank), 1.0, cov), keep);
      dark = mix(1.0, mix(crev, 1.0, cov) * crevK, keep);
      stepSh *= 1.0 - cov; stepAo *= 1.0 - cov;
    } else { dark = crevK; if (!on) { s.sh = shL; s.ao = aoL; dark *= crev; } else { stepSh = 0.0; stepAo = 0.0; } }
  }

  let mb = bb + u32(id) * 3u;
  let m0 = wallsD(mb); let m1 = wallsD(mb + 1u); let m2 = wallsD(mb + 2u);
  var E0 = vec4f(0.0, 0.0, 1.0, 0.0); var E1 = vec4f(0.0); var tint = 0.0; var hue = 0.0; var Z = 0.0; var lap = 0.0;
  if (wxOn) {
    E0 = wallsD(eb + u32(id) * 3u); E1 = wallsD(eb + u32(id) * 3u + 1u); let E2 = wallsD(eb + u32(id) * 3u + 2u);
    lap = E2.x;
    tint = select(E0.w, E1.x, y < m0.w); hue = select(E2.y, tint, tint != 0.0);
    Z = E1.z * step(y - m0.z, E1.w) * select(1.0, 0.0, tint != 0.0);
    stepSh *= nearW; stepAo *= nearW;
    let lit = bss(0.0, 0.15, ln);
    let back = min(WH.z * throwK * 2.5, 0.06) * kp * nearW;
    s.sh = min(s.sh, 1.0 - 0.75 * stepSh * lit) * (1.0 + back * lit);
    s.ao *= (1.0 - 0.35 * min(stepAo, 1.0)) * (1.0 + back * 0.5);
    dark *= 1.0 + select(0.0, 0.01 * min(WH.y, 1.2), sty == 2) * kp * nearW;
  }
  let fresh = m2.w > 7.0; let ph = m2.w - select(0.0, 8.0, fresh);
  var lib = m0.x; var off = m0.y; var up = y - m0.z; var dn = m1.z - y;
  var seam = 0.0;
  if (m0.w > -0.5) {
    if (y < m0.w) { lib = m1.x; off = m1.y; dn = m0.w - y; } else { up = y - m0.w; }
    seam = bPulse(y, m0.w - 0.003, m0.w + 0.003, max(fy, 0.002)) * kp;
    if (lap > 0.0) {
      let lk = nearW * kp; let fw2 = max(fy, 0.003);
      let st = clamp(lap * clamp(lv / max(ln, 0.15), 1.2, 2.2), 0.0, 0.06);
      let shd = bPulse(y, m0.w - st, m0.w, fw2) * lk;
      let lit = bss(0.0, 0.15, ln);
      s.sh *= 1.0 - 0.8 * shd * lit;
      s.ao *= 1.0 - 0.4 * (1.0 - bss(0.0, 0.08, m0.w - y)) * step(y, m0.w) * lk;
      seam = max(seam, bPulse(y, m0.w - 0.006, m0.w + 0.002, fw2) * lk);
      dark *= (1.0 - 0.25 * shd * (1.0 - 0.6 * lit)) * (1.0 + 0.012 * lk);
      dark *= 1.0 + 0.15 * bPulse(y, m0.w + 0.004, m0.w + 0.03, fw2) * lk;
    } else if (ln > 0.0) {
      let st = clamp(lv / max(ln, 0.15), 0.0, 4.0) * 0.008;
      s.sh *= 1.0 - 0.7 * bPulse(y, m0.w - st - 0.002, m0.w, max(fy, 0.003)) * kp;
    }
  }

  let inset = min(0.75 / (P0.z * 2048.0), (hi - lo) * 0.5);
  let ax = mix(x, clamp(x, lo + inset, max(hi - inset, lo + inset)), 1.0 - bss(0.01, 0.03, fa));
  var at: vec4f;
  if (wxOn) {
    at = wallsAtlasB(gQ, P0, layer, lo, hi, select(1.0, bss(2.5, 5.0, max(hi - lo, pitch * 0.5) / fa), drawn));
  } else { at = wallsAtlas(vec2f(ax, y), P0, layer); }

  let nearF = 1.0 - bss(0.006, 0.02, gPx);
  var lq = vec2f(y, across); var ldx = gQx.yx; var ldy = gQy.yx;
  if (side) {
    lq = vec2f(y, across * 0.8 + (gUV.y - across) * 0.7); ldx = vec2f(gDx.x, gDx.y); ldy = vec2f(gDy.x, gDy.y);
  }
  let g = wallsLib(lib, off, lq, ldx, ldy, hw, (fract(off * 13.7) - 0.5) * 1.6, gPx < 0.03 && !side);
  let fine = wallsFine(lq, ldx, ldy, off);
  let tone = (g.a.x - 0.5) / 0.16 + fine.x * 0.5;
  let chk = g.a.w;
  let kt = select(1.0, keepT, drawn);
  let raised = select(0.0, 1.0, on || sty == 2);
  let age = clamp(sev, 0.0, 1.2);

  var w = at.z * K.x;
  let ew = (1.0 - bss(0.0, 0.012 + 0.01 * age, edge)) * raised * (1.0 - bss(0.01, 0.04, fa));
  w += ew * (0.04 + 0.14 * age) * select(1.0, 0.2, fresh) * K.x;
  w = clamp(w, 0.0, 0.95);
  var f = (at.x * 2.0 - 1.0) * K.z;
  var d = at.y; var v = 1.0 + (at.w * 2.0 - 1.0) * K.z;

  let rk = g.a.y + fine.w * min(0.1, w * 0.6 + 0.01);
  var relief = 1.0; var post = 1.0;
  var gk = select(1.0, 0.45, fresh);
  if (wxOn) { gk = mix(gk, select(0.7 + 0.6 * Z, 0.35, tint != 0.0), W1); }
  let oil = kind > 1.5 && kind < 2.5;
  var bare = wallsMask(select(rk, g.a.z + fine.w * 0.04, oil), w, select(select(mix(0.025, 0.12, cls), 0.1, kind > 2.5), 0.012, oil), g.lod);
  var settle = min(bss(0.0015, 0.009, gPx) * mix(0.55, 0.9, cls) + 0.5 * cls, 0.92);
  if (wxOn) { settle = mix(settle, min(0.3 + bss(0.004, 0.03, gPx) * 0.45 + 0.2 * cls, 0.9), W1); }
  if (kind < 1.5) { bare = mix(bare, w, settle); }
  if (kind < 1.5) {
    let thinM = min(w * 1.6 + 0.1 * age * gk, 1.0);
    let thin = mix(wallsMask(rk, thinM, 0.1, g.lod), thinM, settle);
    f += (thin - thinM) * 0.3 * gk + tone * 0.05 * gk;
    let pt = (max(tone, -1.6) - 0.03) * mix(1.0, 0.9, bss(0.004, 0.015, gPx)) * mix(1.0, 0.7, cls);
    v *= max(1.0 + pt * (0.05 + 0.06 * age) * gk, 0.4);
    v *= (1.0 - (0.3 + 0.2 * age) * chk * gk) / (1.0 - (0.3 + 0.2 * age) * WALLS_K * gk);
    d = clamp(d + (tone * -0.05 + (g.a.y - 0.5) * 0.15) * d * (1.0 - d) * 4.0 * (1.0 - 0.6 * W1), 0.0, 1.0);
    post = max(1.0 + tone * 0.16 * bare, 0.4);
    relief = 0.45 + 0.3 * age + 0.4 * bare;
  } else if (oil) {
    v *= 1.0 + tone * 0.04; post = 1.0 + tone * 0.2 * bare;
    relief = 0.35 + 0.8 * bare;
  } else {
    v *= max(1.0 + tone * 0.34, 0.25) * (1.0 - 0.8 * chk) / (1.0 - 0.8 * WALLS_K);
    f += tone * 0.3;
    relief = 1.4;
  }
  let ma = mix(vec4f(at.x * 2.0 - 1.0, at.y, at.z, at.w * 2.0), vec4f(f, d, bare, v), kt);
  var c: vec3f;
  if (wxOn) {
    c = wallsModelW(T, kind, cls, ma, W, hue) * mix(1.0, post, kt);
    c = wallsFarC(c * nrm, gQ, u32(WH2.y), T, 1.0 - nearW) * live;
  } else { c = wallsModel4(T, kind, cls, ma) * mix(1.0, post, kt) * nrm * live; }

  var split = 0.0; var nail = 0.0; var rust = 0.0;
  if (gPx < 0.02 && !side) {
    let r = bH3(vec2f(f32(id), select(1.0, 2.0, y < m0.w)), P.n.w);
    if (r.x < 0.05 + 0.2 * age && up < 0.7) {
      let len = 0.1 + 0.4 * r.y * (0.5 + age);
      let t = clamp(up / len, 0.0, 1.0);
      let sx = (r.z - 0.5) * hw * 1.1 + 0.0008 * sin(up * 11.0 + r.y * 9.0) + 0.0004 * sin(up * 61.0 + r.z * 9.0);
      let sw = (0.0007 + 0.0012 * r.y) * (1.0 - t) * select(1.0, 0.6, hw < 0.04);
      split = bPulse(across, sx - sw, sx + sw, fw) * step(0.0, up) * step(up, len);
    }
    if (nailX < 9.0) {
      let row = floor((y - 0.25) / 1.05 + 0.5);
      let nr = bH3(vec2f(f32(id) * 2.0 + step(0.0, nailX), row), P.n.w);
      let ny = row * 1.05 + 0.25 + (nr.x - 0.5) * 0.025;
      let q = vec2f(across - nailX - (nr.y - 0.5) * 0.012, y - ny);
      let dist = length(q);
      let vis = 1.0 - bss(0.006, 0.016, gPx);
      nail = (1.0 - bss(0.002, 0.003 + gPx, dist)) * vis * min(1.0, 0.005 / max(gPx, 0.004));
      let rl = 0.04 + 0.22 * nr.z * nr.z;
      let rw = 0.003 + 0.02 * max(-q.y, 0.0);
      rust = step(select(0.85, 0.6, kind > 1.5), nr.z) * step(q.y, 0.0) * exp(q.y / rl * 2.5) * (1.0 - bss(rw * 0.3, rw * 1.6 + gPx, abs(q.x + (g.a.x - 0.5) * 0.01))) * vis * (0.4 + 0.6 * age);
      rust = max(rust, (1.0 - bss(0.003, 0.008, dist)) * 0.4 * vis);
    }
  }
  c = mix(c, c * vec3f(0.62, 0.48, 0.40), rust * 0.7);
  c = mix(c, mix(c * 0.4, vec3f(0.045, 0.03, 0.022), 0.5), nail * 0.8);
  c *= 1.0 - 0.75 * split;
  c *= 1.0 - 0.45 * seam;
  c *= dark * (1.0 - WALLS_GAP * gap);
  if (endf) { c *= 0.6; }

  let u = clamp(across / max(hw, 0.01), -1.0, 1.0);
  let tw = (m2.x + 0.03 * sin(y * m2.z + ph)) * amt;
  var bump = vec2f(0.025 * cos(y * m2.z * 0.8 + ph * 2.0) * amt, tw + u * m2.y * 0.2 * amt);
  if (wxOn && !side) {
    let key = select(-1.0, 1.0, lu >= 0.0);
    let tl = E0.y * (0.8 + 0.2 * sin(y * 1.3 + ph)) + select(0.0, u * 0.8 * sign(E0.x), E0.x != 0.0);
    let gain = clamp(1.0 + WH2.z * tl * key * kp * min(WH.w, 1.2) * W1 * nearW, 0.7, 1.35);
    let lit = bss(0.0, 0.15, ln);
    s.sh *= mix(1.0, gain, lit);
    c *= mix(1.0, gain, mix(0.6, 0.25, lit));
    bump.y += E0.y * 0.12;
  }
  bump.y += sign(across) * (1.0 - bss(0.0, 0.008, edge)) * 0.65 * raised;
  bump *= kp;
  var sl = (wallsSlope(g) + fine.yz * 0.5) * relief * K.y * gk;
  if (gPx < 0.03) {
    let mk = nearF * K.y;
    s.sh *= mix(1.0, wallsMicro(g, vec3f(lv, lu, ln), relief * gk), mk * select(0.6, 1.0, kind > 2.5));
    s.ao *= mix(1.0, wallsCav(g), 0.7 * mk * min(relief, 1.2));
    sl *= 1.0 - bss(0.015, 0.03, gPx);
  }
  if (kind > 1.5 && kind < 2.5) {
    if (gPx < 0.012) {
      let z = wallsLib2(g); let lip = (1.0 - bss(0.0, 0.06, abs(g.a.z - (1.0 - w)))) * (1.0 - bare) * step(0.01, w);
      sl += (z.zw * 2.0 - 1.0) * g.sg * lip * 0.8; c *= 1.0 - 0.2 * z.x * age * (1.0 - bare);
    }
    s.rough = mix(s.rough, 0.9, bare);
  } else if (kind < 1.5) { s.spec = mix(0.2, 0.3, bare * (1.0 - settle)); s.rough = mix(0.92, 0.88, bare); }
  if (side || endf) { s.n = gN; }
  else { let b2 = bump + sl; s.n = normalize(gN + P.v.xyz * b2.x + P.u.xyz * b2.y); }
  s.alb = max(c, vec3f(0.0));
  if (K.w > 0.5) { s.alb = select(at.xyz, vec3f(bare, d, f * 0.5 + 0.5), K.w > 1.5); }
  return s;
}

fn wallsPiece(c0: vec3f, mat: u32) -> BS {
  let K = wallsK();
  let door = gKind0 == 32u;
  var q = gUV; var dx = gDx; var dy = gDy; var T = xT(); var B = xB();
  var hw = gExt; var sd = gSeed; var gap = 0.0; var ao = 1.0; var sh = 1.0; var bump = vec2f(0.0);
  var edge = select(1.0, gExt - abs(gUV.y), gExt > 0.0);
  let isDeck = mat == 22u;
  let drawnDeck = gKind == 9u && gMode == 1u;
  let drawnDoor = door && gMode == 1u && gP.prof.x > 0.0;
  var endD = 9.0;
  if (gKind == 9u || gKind == 1u || gKind == 2u || drawnDoor) {
    let horiz = gKind == 9u || gKind == 2u || (door && gP.prof.y > 0.5);
    let pitch = gP.prof.x;
    let ac = select(gQ.x, gQ.y, horiz); let al = select(gQ.y, gQ.x, horiz);
    let fa = max(select(abs(gQx.x) + abs(gQy.x), abs(gQx.y) + abs(gQy.y), horiz), 1e-5);
    let bi = floor(ac / pitch); let f = ac - (bi + 0.5) * pitch;
    let keep = bKeep(pitch, fa);
    if (gMode == 1u) {
      sd = mix(0.5, bH2(vec2f(bi, 2.0), gP.n.w), bKeep(pitch * 1.6, fa));
      hw = pitch * 0.5; edge = hw - abs(f);
      q = vec2f(al, f);
      if (horiz) { dx = gQx; dy = gQy; T = gP.u.xyz; B = gP.v.xyz; } else { dx = gQx.yx; dy = gQy.yx; T = gP.v.xyz; B = gP.u.xyz; }
      let gw = select(0.06, 0.03, door);
      gap = bBand(ac / pitch + gw * 0.5, gw, fa / pitch);
      bump.y = (bH2(vec2f(bi, 5.0), gP.n.w) - 0.5) * 0.12 * keep;
      if (gKind == 9u) { endD = min(al, gP.o.w - al); }
      if (gKind == 2u) { bump.y += 0.18 * keep; }
    } else if (gKind == 9u) { endD = min(gQ.x, gP.o.w - gQ.x); }
    else if (gKind == 2u) { ao = 0.65 + 0.35 * bss(0.0, 0.04, hw - f); }
  } else if (gExt <= 0.0 || gExt > 0.16) {
    let pitch = select(0.16, 2.0 * gExt / max(round(2.0 * gExt / 0.15), 1.0), gExt > 0.0);
    let ac = q.y + gExt; let bi = floor(ac / pitch);
    let fa = max(abs(dx.y) + abs(dy.y), 1e-5);
    sd = fract(sd + bH2(vec2f(bi, 3.0), 0.21));
    q.y = ac - (bi + 0.5) * pitch; hw = pitch * 0.5;
    if (gExt > 0.0) { edge = hw - abs(q.y); gap = bBand(ac / pitch + 0.02, 0.04, fa / pitch) * 0.7; }
  }
  let r = bH3(vec2f(floor(sd * 255.0 + 0.5), 17.0), 0.43);
  let r2 = bH3(vec2f(floor(sd * 255.0 + 0.5), 29.0), 0.77);
  let age = gAge; let old = gOld;
  let cls = select(select(2u, 1u, mat == 2u), 0u, mat == 1u);
  let isPlank = (door && gP.prof.z > 0.5) || (!door && gKind == 0u && gAux > 0.5);
  var base = wallsOld(c0, cls, age, old, select(0.0, 1.0, isPlank && cls < 2u));
  if (mat == 1u) { base *= gGain; gGainK = 0.0; }
  var s = bS(base, 0.8);
  if (cls == 0u) { s.rough = 0.92; s.spec = 0.2; s.sheen = 0.3; }
  else if (cls == 1u) {
    s.rough = mix(0.38, 0.7, age); s.rough = max(s.rough, mix(s.rough, 0.8, old));
    s.spec = 0.9 * (1.0 - 0.4 * min(old, 1.0));
  }
  else { s.rough = 0.88; s.spec = 0.6; }
  if (!xMain()) { s.alb = base * (1.0 - 0.6 * gap); return s; }

  let sev = clamp((age - 0.25) * 1.1 + old * 0.45 + select(0.0, 0.2, isPlank), 0.0, 1.3);
  let full = gPx < 0.03;
  let g = wallsLib(floor(r.x * 14.99) + select(0.0, 32.0, r.y > 0.5), r.z, q, dx, dy, hw, (r2.x - 0.5) * 1.6, full);
  let fine = wallsFine(q, dx, dy, r.z);
  let tone = (g.a.x - 0.5) / 0.16 + fine.x * 0.5; let chk = g.a.w;
  let L = hSunDir(); let lt = vec3f(dot(L, T), dot(L, B), dot(L, gN));

  var low = 0.0; var hand = 0.0; var grime = 0.0; var wearX = gWear * 0.5; var runv = 0.5; var zone = 0.0;
  let mkq = vec2f(q.y * 0.6 + r.x * 3.0, -q.x * 0.3 + r.y * 3.0);
  let mk = textureSampleGrad(wallsE, xRep, mkq, 0, dx.yx * vec2f(0.6, 0.3), dy.yx * vec2f(0.6, 0.3));
  runv = mk.x; zone = (mk.z - 0.5) * 3.0;
  let vert = abs(T.y);
  if (door) {
    let dq = gQ; let W = gP.o.w; let H = gP.u.w;
    let dm = textureSampleGrad(wallsE, xRep, vec2f(dq.x / 2.5, dq.y / 2.5) + gP.n.w * 7.0, 0, gQx / 2.5, gQy / 2.5);
    let dm2 = textureSampleGrad(wallsE, xRep, vec2f(dq.x / 2.0, -dq.y / 3.0) + gP.n.w * 3.0, 0, gQx / 2.0, gQy / 3.0);
    low = 1.0 - bss(0.0, 0.15 + 0.55 * dm.y * (0.5 + sev), dq.y);
    let hx = select(W - 0.1, 0.1, gP.misc.x > 0.5);
    let hd = (dq - vec2f(hx, 1.03)) / vec2f(0.16, 0.24);
    hand = exp(-dot(hd, hd)) * gP.misc.y;
    if (gP.misc.z > 0.0 && gP.prof.y < 0.5) {
      let sx = select(dq.x, W - dq.x, gP.misc.x > 0.5);
      let hy = select(0.36, H - 0.34, dq.y > H * 0.5);
      let dd = hy - 0.02 - dq.y;
      let inS = (1.0 - bss(gP.misc.z * 0.7, gP.misc.z, sx)) * step(0.0, dd);
      grime = inS * (1.0 - bss(0.0, 0.02 + 0.25 * dm2.x * dm2.x * dm2.x, dd)) * (0.2 + 0.5 * sev) * bss(0.4, 0.8, dm2.x);
    }
    runv = mix(mk.x, dm2.x, 0.5 * vert);
    let dz = textureSampleGrad(wallsE, xRep, vec2f(dq.x / 2.5, dq.y / 6.0) + gP.n.w * 7.0, 0, gQx / 2.5, gQy / 2.5).z;
    zone = (dz - 0.5) * 2.0 * mix(0.4, 1.0, vert) + zone * 0.5;
    let rim = min(min(dq.x, W - dq.x), min(dq.y, H - dq.y));
    wearX += (1.0 - bss(0.0, 0.04, rim)) * 0.25 + low * 0.3 + hand * 0.15;
    grime = max(grime, low * 0.55 * (0.5 + sev));
    ao = mix(0.8, 1.0, bss(0.0, 0.08, min(min(dq.x, W - dq.x), H - dq.y))) ;
    ao = mix(1.0, ao, gP.misc.w);
  } else if (gKind == 1u || gKind == 2u) {
    low = max(gWx4.z, 1.0 - bss(0.0, 0.3 + 0.5 * mk.y, gQ.y)); grime = max(low * 0.6, gWx4.x * 0.6); wearX += low * 0.2;
  } else if (gKind0 == 1u) {
    let P1 = wallsP(1u);
    if (P1.x > 0.5) {
      let at = wallsAtlas(gQ, wallsP(0u), i32(P1.y));
      grime = at.y * 0.6; low = at.y; wearX += at.z * 0.4;
    }
  } else if (vert > 0.7 && gExt > 0.0) {
    let u0 = select(9.0, q.x, T.y > 0.0);
    low = (1.0 - bss(0.0, 0.1 + 0.4 * mk.y, u0)) * 0.8;
    grime = low * 0.4 * sev; wearX += low * 0.2;
  }
  let O0 = wallsO(0u); let O1 = wallsO(1u);
  var TW = 0.0;
  if (O0.z > 0.0 || O1.x > 0.0) { TW = select(O0.z, O1.x, door) * (1.0 - wallsAway()); }
  let TW1 = min(TW, 1.0);
  var clus = 0.0; var clus2 = 0.5; var footW = 0.0;
  if (TW > 0.0) {
    let lp = xLocal(); let hgt = gW.y - O1.y;
    let along = gUV.x; let hwid = max(gExt, 0.02);
    let across = clamp(gUV.y / hwid, -1.0, 1.0);
    let hs = select(1.0, -1.0, dot(cross(gWx, gWy), gN) < 0.0);
    let Tu = T * hs; let Bv = B * hs;
    let lt3 = xToLocal(Tu);
    var pk = floor(lp.xz * 2.0);
    if (abs(Tu.y) < 0.95) {
      let hz = normalize(lt3.xz + vec2f(1e-4, 0.0)) * select(1.0, -1.0, Tu.y < 0.0);
      pk = vec2f(floor(dot(lp.xz, vec2f(-hz.y, hz.x)) * 0.8), floor(atan2(hz.y, hz.x) * 1.27 + 0.5) + 40.0);
    }
    let pr = bH3(pk, O1.z);
    let nfg = clamp(round(hwid * 2.0 / 0.03), 2.0, 7.0);
    let fgu = (across * 0.5 + 0.5) * nfg;
    let fg = bH3(vec2f(floor(fgu) + floor(gSeed * 64.0) * 8.0, 5.0), 0.31);
    let rag = (fg.x - 0.5) * 0.8 + (g.a.y - 0.5) * 0.4 - abs(fract(fgu) * 2.0 - 1.0) * 0.2;
    let ce = max(0.02, gPx);
    let up1 = Tu.y;
    let lowEnd = select(99.0, max(along, 0.0), up1 > 0.15);
    let lowEdge = select(99.0, (across * sign(Bv.y) + 1.0) * hwid, abs(Bv.y) > 0.3 && gExt > 0.02);
    var endL = 0.0; var endD = lowEnd; var jD = 99.0; var edgeK = 0.0;
    let amtT = min(TW, 1.4);
    if (door) {
      let dq = gQ; let Wd = gP.o.w;
      let hx = select(Wd - 0.1, 0.1, gP.misc.x > 0.5);
      let hd = (dq - vec2f(hx, 1.05)) / vec2f(0.24, 0.4);
      hand = max(hand, exp(-dot(hd, hd)) * max(gP.misc.y, 0.5) * TW1);
      endD = dq.y; endL = 0.35;
      grime = max(grime, (1.0 - bss(0.1, 0.25 + 0.4 * fg.y, dq.y)) * 0.8 * TW1);
    } else if (gKind0 == 1u) {
      let P1 = wallsP(1u);
      let corner = min(gQ.x, gP.o.w - gQ.x) < 0.25;
      if (corner && vert > 0.7) {
        endL = 0.55 + 0.45 * pr.x;
        if (up1 <= 0.15) { endD = hgt; }
        if (pr.y > 0.7) { jD = abs(along - (1.6 + 0.3 * pr.z)) * 1.5; }
      } else {
        endL = 0.3 + 0.25 * pr.x; edgeK = 1.0;
        if (P1.z > 0.5) {
          let wb = u32(P1.z); let no = u32(wallsD(wb + 1u).x); let ob = wb + 2u + u32(wallsD(u32(P1.x) + 3u).z) * 3u;
          for (var i = 0u; i < min(no, 8u); i++) {
            let o = wallsD(ob + i);
            let dxo = max(o.x - gQ.x, gQ.x - o.z); let dyo = max(o.y - gQ.y, gQ.y - o.w);
            if (max(dxo, dyo) > 0.3) { continue; }
            let cxd = min(abs(gQ.x - o.x), abs(gQ.x - o.z));
            let lo2 = length(vec2f(cxd, gQ.y - o.y)); let hi2 = length(vec2f(cxd, gQ.y - o.w));
            jD = min(jD, min(lo2 * 0.9, hi2 * 2.5));
            if (vert > 0.7) {
              endD = max(gQ.y - o.y, 0.0); endL = 0.15 + 0.35 * fract(o.x * 3.7 + step(o.z - 0.2, gQ.x) * 0.37);
              edgeK = 0.5;
            }
            break;
          }
        }
      }
    } else if (abs(up1) > 0.15 && vert < 0.95) {
      endL = 0.5 + 0.45 * pr.x; edgeK = 1.0;
      let toTop = max(O1.w + 0.15 - gW.y, 0.0) / max(abs(up1), 0.2);
      jD = toTop * 1.2;
      if (pr.y > 0.55) { jD = min(jD, abs(along - (1.9 + 0.6 * pr.z)) * 1.4); }
    } else if (vert >= 0.95) { endL = 0.4 + 0.4 * pr.x; }
    else { endL = 0.0; edgeK = 0.8; jD = max(along, 0.0) * 1.2; }
    let L1 = endL * (0.4 + 0.65 * amtT) * max(1.0 + rag, 0.2);
    let e1 = (1.0 - bss(L1 - ce, L1 + ce, endD)) * step(0.01, endL) * mix(1.0, 0.65, clamp(endD / max(L1, 0.01), 0.0, 1.0));
    let L2 = (0.12 + 0.16 * amtT) * max(1.0 + rag * 1.4, 0.1);
    let e2 = 1.0 - bss(L2 - ce, L2 + ce, jD);
    let seg = along / 0.9 + pr.z * 10.0;
    let sr = bH2(vec2f(floor(seg), floor(gSeed * 64.0)), 0.57);
    let inSeg = step(0.8 - 0.5 * (1.0 - bss(1.0, 2.6, endD)), sr) * sqrt(max(sin(fract(seg) * BPI), 0.0));
    let L3 = (0.03 + 0.06 * amtT) * inSeg * (0.6 + 0.8 * g.a.z) * min(1.0, hwid / 0.06);
    let e3 = (1.0 - bss(L3 - ce * 0.5, L3 + ce * 0.5, lowEdge)) * edgeK * step(0.004, L3);
    clus = max(max(e1, e2 * 0.9), e3);
    if (door) { clus = max(clus * 0.8, bss(0.35, 0.6, hand + (fg.z - 0.5) * 0.4)); }
    clus2 = fg.y;
    footW = (1.0 - bss(0.0, L1 * 1.8 + 0.2, endD)) * step(0.01, endL);
  }
  let upF = bss(0.4, 0.9, gN.y);
  let ew = (1.0 - bss(0.0, clamp(hw * 0.5, 0.004, 0.02), edge)) * mix(0.5, 1.0, bss(0.004, 0.012, hw));
  var c = base; var bare = 0.0; var relief = 1.0;
  var sl = wallsSlope(g) + fine.yz * 0.5;
  let lum = wallsLum(base);
  let light = bss(0.15, 0.5, lum);

  if (cls == 1u) {
    let dk = mix(0.7, 1.0, bss(0.04, 0.2, lum)) * select(0.7, 1.0, door);
    let wm = clamp((0.01 + 0.06 * sev * sev) * K.x, 0.0, 0.4) * dk;
    var w = wm * clamp(0.6 + zone * 1.4 + (r2.y - 0.5) * 1.4, 0.0, 3.0) + (ew * 0.12 * sev * K.x + upF * 0.05 * sev + wearX * sev * 0.6) * dk;
    if (TW > 0.0) {
      let w2 = (clus * (0.7 + 0.3 * clus2) + ew * 0.3 * footW + upF * 0.06) * min(TW, 1.2) * mix(0.6, 1.0, light) * K.x;
      w = mix(w, max(w * 0.25, w2), TW1);
    }
    w = clamp(w, 0.0, 0.9);
    let fr = g.a.z + fine.w * 0.03;
    bare = wallsMask(fr, w, 0.008, g.lod);
    let film = clamp(0.3 + zone * 0.8 + (runv - 0.5) * 1.2 * (0.4 + vert) + (r.y - 0.5) * 0.4, 0.0, 1.0);
    let fk = (0.12 + 0.3 * sev) * mix(0.6, 1.0, light) * mix(0.6, 1.0, vert);
    c = base * (1.0 + tone * 0.025) * (1.0 + (r2.z - 0.5) * 0.06);
    c *= mix(vec3f(1.0), vec3f(0.70, 0.68, 0.64), film * fk * 2.0) / mix(vec3f(1.0), vec3f(0.70, 0.68, 0.64), 0.3 * fk * 2.0);
    var wood = mix(vec3f(0.135, 0.13, 0.122), vec3f(0.17, 0.13, 0.1), r2.x * 0.5) * max(1.0 + tone * 0.3, 0.3);
    let wk2 = mix(0.6, 0.85, bss(0.04, 0.3, lum));
    wood = mix(wood * wk2, base * 1.2 + 0.01, 0.3 * (1.0 - light));
    let under = wallsMask(fr, min(w * 1.3, 0.95), 0.01, g.lod) * step(0.5, r.z);
    let uc = mix(vec3f(0.42, 0.40, 0.36), vec3f(0.20, 0.22, 0.20), step(0.75, r.z)) * mix(0.35, 1.0, bss(0.04, 0.4, lum));
    let wmE = clamp(wm + 0.03 * sev, 0.0, 0.6);
    let woodM = mix(mix(vec3f(0.135, 0.13, 0.122), vec3f(0.17, 0.13, 0.1), 0.25) * wk2, base * 1.2 + 0.01, 0.3 * (1.0 - light));
    let comp = clamp(base / max(mix(base, woodM, wmE * 0.85), vec3f(0.01)), vec3f(0.6), vec3f(1.4));
    c *= comp;
    if (TW > 0.0) {
      let g1 = wallsSat(c, 0.7) * vec3f(0.8, 0.795, 0.78);
      let g2 = mix(c, vec3f(lum) * 1.4 + 0.008, 0.4);
      c = mix(c, mix(g2, g1, light), TW1 * mix(0.6, 1.0, light));
      c *= 1.0 - 0.25 * footW * TW1 * light;
      wood = mix(wood, vec3f(0.15, 0.145, 0.135) * max(1.0 + tone * 0.25, 0.4), TW1 * 0.8);
      bare = mix(bare, clamp(w * (0.6 + 0.8 * g.a.y), 0.0, 1.0), TW1 * bss(0.004, 0.016, gPx) * 0.85);
    }
    c = mix(c, mix(c, uc, 0.6), under * (1.0 - bare));
    relief = 0.22;
    if (gPx < 0.015) {
      let z = wallsLib2(g);
      let nf = 1.0 - bss(0.006, 0.015, gPx);
      let cz = clamp(sev * 1.2 - 0.35 + zone * 0.6 + w * 3.0, 0.0, 1.0) * nf * (1.0 - bare);
      let crack = bss(0.15, 0.8, z.x);
      c *= 1.0 - 0.3 * crack * cz;
      sl = sl * vec2f(relief * 0.3, relief) + vec2f(0.0, -(z.y * 2.0 - 1.0) * g.sg.y * 0.5 * cz);
      let t = 1.0 - w;
      let lip = (1.0 - bss(0.0, 0.05, t - fr)) * step(fr, t) * step(0.01, w) * nf;
      let gr = (z.zw * 2.0 - 1.0) * g.sg;
      sl += gr * lip * 1.0 + (wallsSlope(g) + fine.yz * 0.5) * bare * 0.9;
      let inner = (1.0 - bss(0.0, 0.05, fr - t)) * bare * nf;
      let facingL = clamp(dot(gr, lt.xy) * 3.0, -1.0, 1.0);
      sh *= 1.0 - 0.6 * inner * clamp(0.4 + facingL, 0.0, 1.0);
      ao *= 1.0 - 0.3 * inner;
      c *= 1.0 + 0.05 * lip;
    } else { sl *= relief + bare * 0.6; }
    c = mix(c, wood, bare * 0.9);
    c *= 1.0 - 0.25 * chk * sev * (1.0 - bare);
    s.rough = mix(s.rough + (film - 0.3) * 0.15, 0.9, bare);
    s.spec = mix(s.spec, 0.5, bare);
  } else if (cls == 0u) {
    let redK = bss(1.6, 3.0, base.r / max(base.g, 0.005));
    let wk0 = mix(0.2, 1.0, max(redK, bss(0.08, 0.2, lum)));
    let wm = clamp((0.01 + 0.06 * sev * sev) * K.x, 0.0, 0.4) * wk0;
    var w = clamp(wm * clamp(0.9 + zone * 0.8 + (r2.y - 0.5) * 0.7, 0.0, 2.5) + (ew * 0.1 * sev + wearX * sev * 0.55 + upF * 0.1 * sev) * wk0 * K.x, 0.0, 0.9);
    if (TW > 0.0) {
      w = clamp(mix(w, max(w * 0.6, clus * (0.35 + 0.35 * clus2) * min(TW, 1.3) * mix(0.35, 1.0, wk0) * K.x), TW1), 0.0, 0.9);
    }
    let far = bss(0.002, 0.01, gPx);
    bare = mix(wallsMask(g.a.y + fine.w * min(0.1, w * 0.6 + 0.01), w, 0.03, g.lod), w, mix(0.9, 0.55, wk0) * far);
    let tk = mix(1.0, 0.75, far) * mix(0.5, 1.0, wk0);
    let f = (clamp(zone * 0.5 + (r.y - 0.5) * 0.35 + (runv - 0.5) * 0.25, -1.0, 1.0) * (0.5 + 0.5 * sev) + tone * 0.06) * mix(0.25, 1.0, wk0);
    let v = (1.0 + (r2.z - 0.5) * mix(0.2, 0.12, wk0) * (0.5 + sev)) * max(1.0 + tone * (0.06 + 0.07 * sev) * tk, 0.4) * (1.0 - 0.45 * chk) / (1.0 - 0.45 * WALLS_K);
    let m0 = mix(base, wallsWood(base, 0.0), wm * 0.8);
    c = wallsPaint(base, 0.0, f, 0.0, bare, v) * clamp(base / max(m0, vec3f(1e-3)), vec3f(0.6), vec3f(1.5));
    c *= 1.0 + tone * 0.12 * bare;
    if (TW > 0.0) { c = mix(c, c * vec3f(0.95, 1.08, 1.12) + vec3f(0.012) * (1.0 - wk0) * clus, TW1); }
    relief = (0.7 + 0.4 * bare) * mix(0.6, 1.0, wk0); sl *= relief; grime *= mix(0.35, 1.0, wk0);
    hand *= mix(0.2, 0.8, wk0);
    s.spec = mix(0.2, 0.3, bare * (1.0 - far));
  } else {
    let sv = clamp(age * 1.1 + zone * 0.5 + (r.y - 0.5) * 0.6 - bss(0.2, 0.8, -gN.y) * 0.5, 0.0, 1.0);
    let svm = clamp(age * 1.1, 0.0, 1.0);
    let warm = vec3f(1.12, 0.97, 0.82); let cool = vec3f(0.97, 1.0, 1.04);
    c = base * mix(warm, cool, sv) / mix(warm, cool, svm);
    var v = 1.0 + (r2.z - 0.5) * (0.32 + 0.15 * old);
    if (r2.y > 0.94) { c *= vec3f(1.1, 1.0, 0.9); v *= 1.06; }
    c *= mix(vec3f(1.06, 0.99, 0.92), vec3f(0.95, 1.01, 1.07), clamp(0.5 + tone * 0.35, 0.0, 1.0));
    v *= max(1.0 + tone * mix(0.36, 0.22, bss(0.003, 0.015, gPx)), 0.22);
    v *= (1.0 - 0.8 * chk * bss(0.1, 0.6, age)) / (1.0 - 0.8 * WALLS_K * bss(0.1, 0.6, age));
    let st = bss(0.55, 0.9, runv) * (0.3 + 0.5 * sev);
    v *= (1.0 - 0.2 * st) / (1.0 - 0.2 * 0.27 * (0.3 + 0.5 * sev));
    c *= v;
    let hi = wallsMask(g.a.y, 0.3, 0.15, g.lod);
    c = mix(c, vec3f(wallsLum(c)) * 1.15, (hi - 0.3) * 0.5 + 0.15) / 1.02;
    if (gPar > 0.0) {
      c = mix(c, vec3f(0.035, 0.028, 0.022) * max(1.0 + tone * 0.3, 0.3), gPar * (1.0 - 0.5 * sv * hi));
      s.rough = mix(0.88, 0.6, gPar);
    }
    let p = gW - gOrg; let pq = vec2f(p.x + p.z * 0.37, p.z + p.y);
    let gm = textureSampleGrad(wallsE, xRep, pq * 0.35, 0, (gWx.xz + gWx.y) * 0.35, (gWy.xz + gWy.y) * 0.35);
    let grow = bss(0.58, 0.78, gm.z + (g.a.y - 0.5) * 0.12 + (r.x - 0.5) * 0.15 + (age - 0.6) * 0.3 + old * 0.05) * (0.35 + 0.65 * upF) * bss(0.3, 0.8, age);
    c = mix(c, mix(vec3f(0.07, 0.07, 0.05), vec3f(0.13, 0.12, 0.08), gm.x) * max(1.0 + tone * 0.3, 0.3), grow * 0.4);
    let lich = bss(0.4, 0.7, gm.w) * bss(0.5, 0.65, gm.z) * bss(0.5, 0.9, age) * upF;
    c = mix(c, vec3f(0.32, 0.32, 0.26), lich * 0.45);
    c *= 1.04;
    if (isDeck) {
      c *= 1.0 + 0.12 * gWear;
      if (gKind == 9u) { let mid = sin(clamp(gQ.x / gP.o.w, 0.0, 1.0) * BPI); c *= 0.9 + 0.16 * mid; }
      if (gPx < 0.012) {
        let jx = (fract(q.x / 0.6) - 0.5) * 0.6; let jy = abs(q.y) - hw * 0.55;
        let dd = length(vec2f(jx, jy));
        c *= 1.0 - 0.65 * (1.0 - bss(0.003, 0.0055, dd)) - 0.2 * (1.0 - bss(0.005, 0.025, dd));
      }
      let e0 = min(endD, select(q.x, 9.0, gKind == 9u));
      if (gPx < 0.015 && e0 < 0.5 && r.x < 0.6) {
        let len = 0.1 + 0.4 * r2.x; let t = clamp(e0 / len, 0.0, 1.0);
        let sw = 0.0015 * (1.0 - t);
        c *= 1.0 - 0.75 * bPulse(q.y, (r.z - 0.5) * hw - sw, (r.z - 0.5) * hw + sw, max(gPx, 0.0015)) * step(e0, len);
      }
    }
    relief = 1.5; sl *= relief;
    s.rough = 0.88 - 0.1 * hi;
  }
  c *= 1.0 - 0.25 * (1.0 - bss(0.0, 0.004, edge)) * (1.0 - bss(0.004, 0.015, gPx)) * select(0.5, 1.0, isPlank || isDeck);
  c = mix(c, wallsSat(c, 0.85) * vec3f(0.55, 0.52, 0.50), clamp(grime, 0.0, 1.0) * 0.8);
  c = mix(c, c * vec3f(0.62, 0.58, 0.54), hand * 0.6 * (0.4 + sev));
  if (TW > 0.0 && door && cls < 2u) {
    c = mix(c, vec3f(0.13, 0.115, 0.1) * max(1.0 + tone * 0.2, 0.5), clamp(hand * (0.5 + 0.6 * clus2) - 0.15, 0.0, 0.7) * TW1);
  }
  if (cls == 1u) { s.rough = mix(s.rough, 0.45, hand * 0.5); }
  c *= 1.0 - select(0.7, 0.6, door) * gap;
  let nf = 1.0 - bss(0.006, 0.02, gPx);
  if (full) {
    sh *= mix(1.0, wallsMicro(g, lt, relief), nf * K.y);
    ao *= mix(1.0, wallsCav(g), 0.6 * nf * min(relief, 1.2));
    sl *= (1.0 - bss(0.015, 0.03, gPx)) * K.y;
  }
  if (gExt > 0.0 || drawnDeck || drawnDoor) {
    let u = clamp(q.y / max(hw, 0.01), -1.0, 1.0);
    bump.y += u * (r2.x - 0.4) * 0.2 * select(0.4, 1.0, isPlank || isDeck || cls == 2u);
    if (drawnDeck || drawnDoor) { bump.y += sign(q.y) * (1.0 - bss(0.0, 0.008, edge)) * 0.5 * bKeep(hw * 2.0, gPx); }
  }
  let b2 = sl + bump;
  s.n = normalize(gN + T * b2.x + B * b2.y);
  s.alb = max(c, vec3f(0.005)); s.ao = ao; s.sh = sh;
  return s;
}

fn wallsIron(c0: vec3f) -> BS {
  var s = bS(c0, 0.55);
  bSetProj();
  let m = textureSampleGrad(wallsE, xRep, gPU * 1.3 + gSeed, 0, gPx2 * 1.3, gPy2 * 1.3);
  let n = textureSampleGrad(wallsA, xRep, gPU * vec2f(1.5, 3.0) + gSeed, 1, gPx2 * vec2f(1.5, 3.0), gPy2 * vec2f(1.5, 3.0));
  let rust = bss(0.72, 0.95, n.y * 0.6 + m.z * 0.5 + (gAge - 0.6) * 0.5 + gWear * 0.3);
  let rc = mix(vec3f(0.11, 0.055, 0.032), vec3f(0.065, 0.035, 0.024), n.x);
  s.alb = mix(c0 * (0.8 + 0.5 * n.x), rc, rust * 0.7);
  s.metal = 0.25 * (1.0 - rust); s.rough = mix(0.6 - 0.2 * gPar, 0.9, rust); s.spec = 0.7;
  s.n = normalize(gN + (gPT * (n.x - 0.5) + gPB * (n.z - 0.5)) * 0.5);
  return s;
}

fn wallsSurf(c: vec3f, mat: u32) -> BS {
  if (mat == 32u) { return wallsIron(c); }
  if (gKind == 1u && wallsP(1u).x > 0.5) { return wallsClad(c, mat); }
  return wallsPiece(c, mat);
}
`;
