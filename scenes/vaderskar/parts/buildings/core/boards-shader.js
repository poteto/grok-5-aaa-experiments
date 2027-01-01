export const BOARDS = /* wgsl */ `
fn vH(k: i32, c: u32, s: u32) -> f32 {
  return f32(bHu((u32(k + 1024) * 0x9E3779B1u) ^ (c * 0x85EBCA77u + s * 0x27d4eb2fu)) >> 8u) / 16777216.0;
}
fn vJoint(k: i32, y: f32) -> vec3f {
  let P = gP; let pitch = P.prof.x; let amt = P.misc.x; let s = u32(P.misc.y + 0.5);
  let nb = i32(P.o.w / pitch + 0.5);
  let yy = clamp(y, 0.0, 3.5) - 1.2;
  let c = vH(k, 2u, s); let q = vH(k, 6u, s);
  var x = f32(k) * pitch;
  if (k > 0 && k < nb) {
    x += amt * pitch * ((vH(k, 0u, s) - 0.5) * 0.2 + (vH(k, 1u, s) - 0.5) * 0.03 * yy + 0.022 * sin(y * (1.3 + 1.4 * c) + c * 40.0));
  }
  return vec3f(x, P.prof.y * 0.5 * (1.0 + amt * ((vH(k, 3u, s) - 0.5) * 0.24 + (vH(k, 4u, s) - 0.5) * 0.06 * yy)),
    P.prof.z * (1.0 + amt * ((vH(k, 5u, s) - 0.5) * 0.4 + 0.2 * sin(y * (1.4 + 1.2 * q) + q * 50.0))));
}
var<private> vTone: vec3f; var<private> vDark: f32; var<private> vOn: bool; var<private> vNail: f32;
var<private> vRough: f32; var<private> vR: vec3f; var<private> vK: f32;

fn vBoardTone(r: vec3f, amt: f32) -> vec3f {
  var v = 1.0 + (r.x - 0.5) * 0.36 * amt;
  if (r.z > 0.94) { v *= 1.0 + 0.14 * amt; } else if (r.z < 0.07) { v *= 1.0 - 0.14 * amt; }
  let h = (r.y - 0.5) * amt;
  return v * vec3f(1.0, 1.0 + h * 0.4, 1.0 + h * 0.45 + (r.z - 0.5) * 0.2 * amt);
}

fn vBoards(o0: BBoard) -> BBoard {
  var o = o0;
  let P = gP; let pitch = P.prof.x; let bw = P.prof.y; let dep = P.prof.z; let sty = i32(P.prof.w + 0.5);
  let amt = P.misc.x; let s = u32(P.misc.y + 0.5); let tone = P.misc.z;
  let nb = i32(P.o.w / pitch + 0.5);
  let x = gQ.x; let y = gQ.y;
  let fa = max(abs(gQx.x) + abs(gQy.x), 1e-5);
  let keep = bKeep(pitch, fa);
  let keepT = bKeep(pitch * 1.6, fa);
  let drawn = gMode == 1u;
  let L = hSunDir(); let lu = dot(L, P.u.xyz); let ln = dot(L, P.n.xyz);
  let slope = -lu / max(ln, 0.12);
  let vs = clamp(-dot(gV, P.u.xyz) / max(dot(gV, P.n.xyz), 0.2), -3.0, 3.0) * dep;
  let gapW = max(pitch - bw, 0.01);
  let fl = min(abs(vs), gapW);
  let stM = min(abs(slope) * dep, gapW);
  let same = vs * slope > 0.0;
  let shM = select(min(stM, gapW - fl), max(stM - fl, 0.0), same) / pitch;
  let flL = clamp(select(lu, -lu, vs > 0.0) / max(ln, 0.05), 0.0, 1.6);
  let meanSh = 1.0 - 0.92 * shM + (flL - 1.0) * 0.85 * fl / pitch;
  vOn = true; vTone = vec3f(1.0); vDark = P.misc.w; vRough = amt; vR = vec3f(0.5); vK = 0.0;
  o.T = P.v.xyz; o.B = P.u.xyz; o.dx = gQx.yx; o.dy = gQy.yx;
  if (drawn && keepT <= 0.0) {
    o.sd = 0.5; o.edge = 1.0; o.q = vec2f(y, x); o.onBat = 0.0;
    if (sty == 2) { o.gap = bw / pitch; } else {
      o.ao = 0.93; o.cover = bw / pitch;
      if (ln > 0.0) { o.sh = max(meanSh, 0.0); }
      vDark *= 1.0 - 0.02;
    }
    return o;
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
  var id = k;
  var bump = vec2f(0.0);
  let side = !drawn && ((gAux > 0.1 && gAux < 0.4) || (gAux > 0.6 && gAux < 0.9));
  vK = select(1.0, keepT, drawn);
  if (sty == 2) {
    let r = vec3f(vH(k, 10u, s), vH(k, 11u, s), vH(k, 12u, s));
    let r2 = vec3f(vH(k, 13u, s), vH(k, 14u, s), vH(k, 15u, s));
    let e = min(select(1.0, da, inA > 0.5), select(1.0, db, inB > 0.5));
    o.edge = e; o.sd = r.x; vNail = mix(A.x, B.x, 0.3); vR = vec3f(vH(k, 30u, s), vH(k, 31u, s), vH(k, 32u, s));
    let f = (x - A.x) / (B.x - A.x) - 0.5;
    let tw = (r.y - 0.5) * 0.16 + (r2.x - 0.5) * 0.12 * sin(y * 1.3 + r2.y * 30.0);
    bump = vec2f((r2.z - 0.5) * 0.06 + 0.03 * cos(y * 1.7 + r.x * 30.0), (tw + f * (r2.y - 0.4) * 0.5) * amt);
    bump.y += select(1.0, -1.0, da < db) * (1.0 - bss(0.0, 0.008, e)) * 0.6;
    if (drawn) {
      let g = bPulse(dj, -Jn.y, Jn.y, fw) * inN;
      o.gap = mix(bw / pitch, g, keep);
      o.sd = mix(0.5, r.x, keepT);
      bump *= keep;
    }
    if (ln > 0.0) {
      let st = (0.004 + 0.008 * r2.x) * abs(slope);
      let d = select(db, da, slope > 0.0); let inn = select(inB, inA, slope > 0.0);
      o.sh = 1.0 - 0.8 * (1.0 - bss(st - fw, st + fw, d)) * inn * select(1.0, keep, drawn);
    }
    o.ao = mix(1.0, 0.7 + 0.3 * bss(0.0, 0.02, e), select(1.0, keep, drawn));
    vTone = mix(vec3f(1.0), vBoardTone(r2, tone), select(1.0, keepT, drawn));
  } else {
    var cov = 0.0; var on = gAux > 0.5;
    var flank = 0.0;
    if (drawn) {
      cov = bPulse(dj, -Jn.y, Jn.y, fw) * inN;
      on = abs(dj) < Jn.y && inN > 0.5;
      o.cover = mix(bw / pitch, cov, keep);
      let vz = vs * Jn.z / dep;
      flank = clamp(bPulse(dj, min(-Jn.y, -Jn.y - vz), max(Jn.y, Jn.y - vz), fw) - cov, 0.0, 1.0) * inN;
    }
    o.onBat = select(0.0, 1.0, on);
    vNail = Jn.x;
    let e = max(min(select(1.0, da, inA > 0.5), select(1.0, db, inB > 0.5)), 0.0);
    var shL = 1.0;
    if (ln > 0.0) {
      let st = abs(slope) * select(B.z, A.z, slope > 0.0);
      let sh0 = select(0.0, vs, drawn);
      let d = select(db - sh0, da + sh0, slope > 0.0); let inn = select(inB, inA, slope > 0.0);
      let soft = fw * 0.5 + 0.0015 + st * 0.03;
      shL = 1.0 - 0.92 * (1.0 - bss(st - soft, st + soft, d)) * inn;
    }
    let aoL = 0.5 + 0.5 * bss(0.0, 0.04, e);
    let crev = 1.0 - 0.3 * (1.0 - bss(0.0, 0.012 + fa, e));
    if (on) {
      id = jk + 500;
      let r = vec3f(vH(jk, 20u, s), vH(jk, 21u, s), vH(jk, 22u, s));
      let f = clamp(dj / Jn.y, -1.0, 1.0);
      o.edge = Jn.y - abs(dj); o.sd = vH(jk, 9u, s); vR = vec3f(vH(jk, 33u, s), vH(jk, 34u, s), vH(jk, 35u, s));
      let tw = (vH(jk, 7u, s) - 0.5) * 0.2 + (r.x - 0.5) * 0.14 * sin(y * 1.5 + r.y * 30.0);
      bump = vec2f((r.z - 0.5) * 0.06, (tw + f * (r.y - 0.3) * 0.3) * amt);
      bump.y += sign(dj) * (1.0 - bss(0.0, 0.007, o.edge)) * 0.7;
      vTone = vBoardTone(r, tone);
    } else {
      let r = vec3f(vH(k, 13u, s), vH(k, 14u, s), vH(k, 15u, s));
      let f = (x - A.x) / (B.x - A.x) - 0.5;
      o.edge = e; o.sd = vH(k, 10u, s); vR = vec3f(vH(k, 30u, s), vH(k, 31u, s), vH(k, 32u, s));
      let tw = (vH(k, 11u, s) - 0.5) * 0.16 + (r.x - 0.5) * 0.12 * sin(y * 1.2 + r.y * 30.0);
      bump = vec2f((r.z - 0.5) * 0.05, (tw + f * (r.y - 0.4) * 0.5) * amt);
      vTone = vBoardTone(r, tone);
    }
    if (drawn) {
      let shD = shL * max(1.0 - cov - flank, 0.0) + cov + flank * flL;
      if (ln > 0.0) { o.sh = max(mix(meanSh, shD, keep), 0.0); }
      o.ao = mix(0.93, mix(mix(aoL, 0.8, flank), 1.0, cov), keep);
      vDark *= mix(0.98, mix(crev, 1.0, cov), keep);
      vTone = mix(vec3f(1.0), vTone, keepT);
      o.sd = mix(0.5, o.sd, keepT);
      bump *= keep;
    } else if (!on) { o.sh = shL; o.ao = aoL; vDark *= crev; }
  }
  if (side) { bump = vec2f(0.0); o.T = gT; o.B = gB; o.edge = 0.0; }
  o.q = vec2f(y, x - f32(select(k, jk, id >= 500)) * pitch);
  if (side) { o.q = gUV; o.dx = gDx; o.dy = gDy; }
  o.bump = bump;
  return o;
}

fn vFinish(c0: vec3f, s0: BS, W: BWood, o: BBoard, oil: bool) -> BS {
  var s = s0;
  if (vOn) {
    let r = bH3(vec2f(o.sd * 255.0, 31.0), 0.53);
    let gk = vec2f(0.45, 0.3);
    let gr = bT(9, vec2f(o.q.y, o.q.x) * gk + r.xy * 4.0, o.dx.yx * gk, o.dy.yx * gk);
    let k = gP.misc.z * select(1.0, 0.4, oil);
    let along = bT(8, vec2f(o.q.x * 0.12, r.z * 3.0), vec2f(o.dx.x * 0.12, 0.0), vec2f(o.dy.x * 0.12, 0.0)).g;
    let m = (gr.r - 0.5) * 0.3 + (gr.g - 0.5) * 0.4 + (along - 0.5) * 0.35;
    s.alb *= vDark * max(1.0 + m * k, 0.4);
    s.n = normalize(s.n + o.B * (gr.g - 0.5) * 0.25 * k);
    if (gOld > 0.0 && !oil) { s = vWeather(c0, s, W, o, gr); }
  } else if (gKind == 0u) {
    var twAmt = 1.0;
    if (gAux > 0.05) { s = vDoor(c0, s, W, o, oil); twAmt = 0.7; }
    if (gOld > 0.0) { s = vTrimWeather(c0, s, W, o, twAmt); }
  }
  return s;
}

fn vWeather(c0: vec3f, s0: BS, W: BWood, o: BBoard, gr: vec4f) -> BS {
  var s = s0;
  let k = gOld; let q = gQ; let off = vec2f(gP.n.w * 13.0, gP.n.w * 7.0);
  let expo = gWx4.y; let damp = gWx4.z; let stain = gWx4.x;
  let br = (vR - 0.5) * vK;
  let zk = vec2f(0.07, 0.045);
  let z = bT(8, q * zk + off, gQx * zk, gQy * zk);
  let zk2 = vec2f(0.3, 0.12);
  let z2 = bT(8, q * zk2 + off.yx, gQx * zk2, gQy * zk2);
  let rk = vec2f(0.2, 0.13);
  let rn = bT(9, vec2f(q.x, -q.y) * rk + off, gQx * rk, gQy * rk);
  let lum = bLum(c0);
  var c = s.alb;
  let zone = (z.g - 0.5) * 2.8 + (z2.g - 0.5) * 1.2 + (rn.x - 0.5) * 0.8 + br.x * 0.7 + (expo - 0.6) * 0.8;
  let fade = clamp(zone, 0.0, 1.0) * k;
  let deep = clamp(-zone, 0.0, 1.0) * k;
  let pale = mix(c, vec3f(bLum(c)) * vec3f(1.3, 0.97, 0.88), 0.25) * 1.4;
  c = mix(c, pale, fade * 0.7);
  c = mix(c, c * vec3f(0.74, 0.68, 0.68), deep * 0.8);
  c = mix(c, mix(c, vec3f(bLum(c)) * vec3f(1.4, 0.95, 0.8), 0.5), 0.18 * k);
  let dk = clamp(damp * 1.25 + (z2.r - 0.5) * 0.9 + (rn.y - 0.5) * 0.8 + br.y * 0.7 - 0.25, 0.0, 1.0) * step(0.01, damp);
  let dm = bss(0.1, 0.8, dk) * k;
  c = mix(c, bSat(c, 0.85) * vec3f(0.55, 0.52, 0.52), dm * 0.75);
  let run = (bss(0.55, 0.75, rn.x) * 0.6 + rn.z * 0.8) * (0.4 + rn.w) * k;
  c *= 1.0 - 0.22 * clamp(run, 0.0, 1.0);
  let pk = vec2f(0.28, 0.55);
  let pl = bT(11, (o.q + vR.xy * 9.0) * pk, o.dx * pk, o.dy * pk);
  let pick = bss(0.25, 0.45, br.z + (z.r - 0.5) * 0.5 + damp * 0.25 + (k - 0.8) * 0.3);
  let fld = pl.r + (gr.r - 0.5) * 0.4 + damp * 0.12 + clamp(zone, 0.0, 1.0) * 0.08 + (1.0 - bss(0.0, 0.02, o.edge)) * 0.05;
  let th = 0.66 - 0.1 * k;
  let fw = 0.02 + gPx * 1.5;
  let nearW = 1.0 - bss(0.02, 0.07, gPx);
  let worn = mix(0.05 * k, bss(th, th + fw, fld) * pick, nearW * vK);
  let wood = mix(vec3f(0.12, 0.105, 0.09), c0 * 1.6 + 0.015, 0.55) * (0.75 + 0.5 * gr.g) * (1.0 - 0.35 * dm);
  c = mix(c, wood, worn * 0.55 * min(k, 1.0));
  let rep = step(0.44, br.z * -1.0) * step(0.0, br.x) * min(k, 1.0);
  c = mix(c, c0 * vec3f(0.95, 0.85, 0.85) * (0.9 + 0.2 * W.mot), rep * 0.7);
  c *= 1.0 + 0.06 * k;
  s.alb = c;
  return s;
}

fn vTrimWeather(c0: vec3f, s0: BS, W: BWood, o: BBoard, amt: f32) -> BS {
  var s = s0;
  let k = gOld * amt;
  let r = bH3(vec2f(o.sd * 255.0, 41.0), 0.29);
  let gk = vec2f(0.35, 0.5);
  let gr = bT(9, vec2f(o.q.y, o.q.x) * gk + r.xy * 5.0, o.dx.yx * gk, o.dy.yx * gk);
  let mk = vec2f(0.25, 1.2);
  let m = bT(8, o.q * mk + r.yz * 3.0, o.dx * mk, o.dy * mk);
  let lum = bLum(c0);
  let light = bss(0.15, 0.5, lum);
  var c = s.alb;
  let film = clamp(0.35 + (m.g - 0.5) * 2.0 + (gr.r - 0.5) * 1.4 + (r.x - 0.5) * 0.5 + gWx4.z * 0.8 + gWx4.x * 0.5, 0.0, 1.0) * k;
  c = mix(c, c * vec3f(0.66, 0.64, 0.60), film * mix(0.5, 0.85, light));
  c *= 1.0 + (gr.g - 0.5) * 0.25 * k;
  let pk = vec2f(0.35, 0.9);
  let pl = bT(11, (o.q + r.zx * 7.0) * pk, o.dx * pk, o.dy * pk);
  let e = 1.0 - bss(0.0, 0.03, o.edge);
  let fld = pl.r + e * 0.1 + (m.r - 0.5) * 0.5 + (r.y - 0.5) * 0.12 + gWx4.z * 0.15 + max(gN.y, 0.0) * 0.06;
  let th = 0.84 - 0.1 * k;
  let nearW = 1.0 - bss(0.02, 0.07, gPx);
  let fl = mix(0.06 * k, bss(th, th + 0.015 + gPx * 1.5, fld), nearW) * min(k, 1.0);
  let wood = mix(c0 * 1.3 + 0.02, vec3f(0.17, 0.155, 0.135), 0.4 + 0.5 * light) * (0.8 + 0.4 * gr.g);
  c = mix(c, wood, fl * 0.6);
  s.alb = c; s.rough = max(s.rough, mix(s.rough, 0.8, k)); s.spec *= 1.0 - 0.4 * min(k, 1.0);
  return s;
}

fn vDeckWeather(c0: vec3f, s0: BS, W: BWood, o: BBoard) -> BS {
  var s = s0; let k = gOld;
  let r = bH3(vec2f(o.sd * 255.0, 51.0), 0.61);
  let gk = vec2f(0.4, 0.5);
  let gr = bT(9, vec2f(o.q.y, o.q.x) * gk + r.xy * 5.0, o.dx.yx * gk, o.dy.yx * gk);
  let p = gW - gOrg; let pq = vec2f(p.x + p.z * 0.37, p.z + p.y);
  let m = bT(8, pq * 0.3, gWx.xz * 0.3 + gWx.y * 0.3, gWy.xz * 0.3 + gWy.y * 0.3);
  var c = s.alb * (1.0 + ((r.x - 0.5) * 0.45 + (gr.r - 0.5) * 0.6 + (gr.g - 0.5) * 0.5) * k);
  c = mix(c, c * vec3f(1.12, 1.0, 0.86), step(0.85, r.y) * 0.8 * min(k, 1.0));
  let up = bss(0.5, 0.9, gN.y);
  let li = bT(10, pq * 0.9, gWx.xz * 0.9, gWy.xz * 0.9);
  let grow = bss(0.52, 0.68, m.g + (r.z - 0.5) * 0.15 + (li.b - 0.5) * 0.3) * k * up;
  c = mix(c, mix(vec3f(0.10, 0.09, 0.05), vec3f(0.17, 0.14, 0.07), li.b), grow * 0.55);
  c *= 1.0 - 0.3 * bss(0.55, 0.75, m.r) * k;
  s.alb = max(c, vec3f(0.01));
  return s;
}

fn vSheet(c0: vec3f) -> BS {
  var s = bS(c0, 0.7);
  let P = gP; let U = P.u.xyz; let V = P.v.xyz; let N = P.n.xyz;
  let pw = P.prof.x; let dep = P.prof.z; let sd = P.n.w; let H = P.u.w; let Wd = P.o.w;
  let q = gQ; let qx = gQx; let qy = gQy;
  let fx = max(abs(qx.x) + abs(qy.x), 1e-5); let fy = max(abs(qx.y) + abs(qy.y), 1e-5);
  let k = clamp(gOld * P.misc.w, 0.0, 1.3);
  let off = vec2f(sd * 17.0, sd * 5.0);
  let corr = gKind == 5u;
  let sw = select(pw, pw * 12.0, corr);
  let si = floor(q.x / sw); let sf = fract(q.x / sw) * sw;
  let keepS = bKeep(sw, fx);
  let r0 = bH3(vec2f(si, 3.0), sd);
  let nl = max(1.0, round(H / 2.2));
  let lh = H / nl;
  let ly = q.y / lh + (fract(si * 0.5) - 0.25) * 0.5 * step(1.5, nl);
  let li0 = clamp(floor(ly), 0.0, nl - 1.0);
  let lf = (ly - li0) * lh;
  let r = mix(vec3f(0.5), bH3(vec2f(si, li0 + 11.0), sd), keepS);
  let hasLap = step(0.5, li0);
  let hasTop = step(li0, nl - 1.5);
  let belowLap = select(9.0, lh - lf, hasTop > 0.5);
  let down = 1.0 - clamp(q.y / H, 0.0, 1.0);
  let nearW = 1.0 - bss(0.02, 0.08, gPx);

  let m1 = bT(8, q * vec2f(0.16, 0.11) + off, qx * 0.14, qy * 0.14);
  let m2 = bT(8, q * vec2f(0.45, 0.25) + off.yx + r.xy, qx * 0.4, qy * 0.3);
  let rk = vec2f(0.3, 0.16);
  let rn = bT(9, vec2f(q.x, -q.y) * rk + off + vec2f(r0.y, 0.0), qx * rk, qy * rk);
  let rk2 = vec2f(0.13, 0.09);
  let rn2 = bT(9, vec2f(q.x, -q.y) * rk2 + off.yx, qx * rk2, qy * rk2);
  let gr = bT(12, q * 1.1 + off, qx * 1.1, qy * 1.1);
  let mt = bT(14, q * vec2f(0.4, 0.25) + r.xy, qx * 0.4, qy * 0.25);
  let lum = bLum(c0);

  let chalk = clamp(0.5 + (m1.g - 0.5) * 2.0 + (r.x - 0.5) * 0.45 + (rn2.x - 0.5) * 1.2 + (m2.g - 0.5) * 0.5, 0.0, 1.0);
  let rich = bSat(c0, 1.12) * 0.86;
  let dull = mix(c0, vec3f(lum) * vec3f(1.15, 0.98, 0.92), 0.35) * 1.18 + 0.01;
  var c = mix(c0, mix(rich, dull, chalk), min(k, 1.0));
  c *= 1.0 + (r.y - 0.5) * 0.1 * k;
  let rep = step(0.92, r.z) * min(k, 1.0);
  c = mix(c, bSat(c0, 1.2) * 0.85, rep * 0.5);

  let seamD = min(sf, sw - sf);
  let nearSeam = (1.0 - bss(0.0, 0.08, seamD)) * keepS;
  let dirt = clamp((rn.x - 0.5) * 2.2 + (rn2.x - 0.5) * 1.6 + (r.y - 0.5) * 0.6 + down * 0.5 + gWx4.x * 0.6 + nearSeam * 0.3, 0.0, 1.0) * k;
  c = mix(c, bSat(c, 0.8) * vec3f(0.66, 0.63, 0.6), dirt * 0.7);
  c *= 1.0 - 0.25 * rn.z * k;

  let pk = vec2f(0.5, 0.7);
  let pl = bT(11, vec2f(q.y, q.x) * pk + r.yz * 3.0 + off, qx.yx * pk, qy.yx * pk);
  let lapRun = exp(-belowLap / (0.2 + 0.6 * r.y)) * (rn.y * 1.6 - 0.2);
  let eave = (1.0 - bss(0.0, 0.4 + 0.6 * m1.r, q.y));
  let verge = 1.0 - bss(0.0, 0.25, min(q.x, Wd - q.x));
  let rf = pl.r * 0.45 + m2.r * 0.2 + rn.y * 0.35 + (m1.r - 0.5) * 0.5 + lapRun * 0.16 + eave * 0.16 + nearSeam * 0.06 + verge * 0.08 + (r.z - 0.5) * 0.08 - rep * 0.2;
  let th = 0.80 - 0.1 * k;
  let fw = 0.02 + gPx * 1.2;
  let halo = bss(th - 0.12, th, rf);
  let rust = mix(0.08 * k, bss(th, th + fw, rf), nearW) * min(k, 1.0);
  let rustC = mix(vec3f(0.17, 0.075, 0.035), vec3f(0.085, 0.042, 0.025), clamp(gr.a * 1.5 - 0.3 + (pl.g - 0.5), 0.0, 1.0));
  c = mix(c, mix(c, rustC * 1.3, 0.5), halo * 0.5 * min(k, 1.0));
  c = mix(c, rustC, rust * 0.75);

  let li = bT(10, q * 0.9 + off, qx * 0.9, qy * 0.9);
  let gate = bss(0.55, 0.7, m1.g * 0.5 + m2.g * 0.5 + down * 0.12 + (1.0 - P.col.w) * 0.05);
  let lich = mix(0.1, bss(0.5, 0.58, li.r), nearW) * gate * min(k, 1.0);
  c = mix(c, vec3f(0.30, 0.30, 0.25) * (0.8 + 0.4 * gr.r), lich * 0.4);

  let lapL = bPulse(lf, -0.01, 0.035, max(fy, 0.01)) * hasLap;
  c *= 1.0 - 0.3 * lapL;
  c *= 1.0 - 0.12 * (1.0 - bss(0.0, 0.08, belowLap)) * keepS;

  var b = bSl(mt) * vec2f(0.16, 0.12) * (0.6 + 0.6 * k) + (r.xy - 0.5) * 0.03;
  var n = gN;
  let L = hSunDir();
  if (corr) {
    let keep = bKeep(pw, fx); let a = fract(q.x / pw) * 2.0 * BPI;
    b.x += sin(a) * 0.7 * keep; s.ao = mix(0.92, 0.85 + 0.15 * cos(a), keep); n = N;
  } else {
    let lu = dot(L, U); let ln = max(dot(L, N), 0.1);
    let w = 0.03 / pw;
    let seam = bBand(q.x / pw + w * 0.5, w, fx / pw);
    let so = clamp(-lu / ln * dep / pw, -0.4, 0.4);
    let s0 = min(0.0, so) - w * 0.5;
    let onSeam = select(step(0.5, gAux), seam, gMode == 1u);
    if (gMode == 1u) {
      n = N;
      s.sh = 1.0 - 0.8 * clamp(bBand(q.x / pw - s0, abs(so) + w, fx / pw) - seam, 0.0, 1.0);
    }
    c = mix(c, c * 1.25 + 0.01, onSeam * 0.6);
    s.ao = 1.0 - 0.25 * nearSeam * (1.0 - onSeam);
    b.x += (sf / sw - 0.5) * -0.12 * keepS * (1.0 - onSeam);
  }
  s.alb = c; s.rough = mix(mix(0.55, 0.78, chalk), 0.92, max(rust, lich)); s.spec = mix(0.7, 0.4, max(rust, dirt));
  s.n = normalize(n + U * b.x + V * b.y);
  return s;
}

fn vLichen(q: vec2f, qx: vec2f, qy: vec2f, off: vec2f, amt: f32, f: vec2f, r: vec3f, pan: f32, keepT: f32, bias: f32) -> vec2f {
  let ck = vec2f(0.13, 0.11);
  let c1 = bT(8, q * ck + off * 1.3, qx * ck, qy * ck);
  let ck2 = vec2f(0.42, 0.36);
  let c2 = bT(8, q * ck2 + off.yx * 0.7, qx * ck2, qy * ck2);
  let fld = 0.5 + (c1.g - 0.5) * 1.0 + (c2.g - 0.5) * 0.8 + (r.y - 0.5) * 0.14 * keepT + bias;
  let th = 0.80 - amt * 0.52;
  let col = bss(th - 0.03, th + 0.09, fld);
  let halo = bss(th - 0.16, th, fld);
  let lk = 0.8;
  let li = bT(10, q * lk + off + r.xz * 0.21, qx * lk, qy * lk);
  let li2 = bT(10, q * 1.9 + off.yx + r.zx * 0.5, qx * 1.9, qy * 1.9);
  let grow = li.r * 0.75 + li2.r * 0.35 + (li.b - 0.5) * 0.5 + (1.0 - f.y) * 0.08 * keepT + pan * 0.04;
  let t = 1.0 - 0.26 * halo - 0.36 * col;
  let w = 0.04 + gPx * 3.0;
  let nearC = bss(t, t + w, grow);
  let farC = 1.0 - bss(0.13, 0.77, t + 0.05);
  let nearL = 1.0 - bss(0.012, 0.05, gPx);
  return vec2f(mix(farC, nearC, nearL) * step(0.01, amt), li.g);
}

fn vDoor(c0: vec3f, s0: BS, W: BWood, o: BBoard, oil: bool) -> BS {
  var s = s0;
  let r = bH3(vec2f(o.sd * 255.0, 23.0), 0.41);
  let age = clamp(gAge + 0.25, 0.0, 1.0);
  let near = 1.0 - bss(0.012, 0.05, gPx);
  let full = step(0.5, gAux); let amt = select(gAux * 2.0, (gAux - 0.5) * 2.0, gAux > 0.5);
  let gk = vec2f(0.5, 0.9);
  let gq = vec2f(o.q.y, o.q.x) + r.xy * 3.0;
  let gr = bT(9, gq * gk, o.dx.yx * gk, o.dy.yx * gk);
  let pk = vec2f(0.45, 1.3);
  let pl = bT(11, (o.q + r.yz * 5.0) * pk, o.dx * pk, o.dy * pk);
  let chroma = clamp((max(c0.r, max(c0.g, c0.b)) - min(c0.r, min(c0.g, c0.b))) / max(max(c0.r, max(c0.g, c0.b)), 0.01) * 1.5 - 0.3, 0.0, 1.0);
  let bt = vBoardTone(r, 1.1);
  var c = s.alb * mix(vec3f(1.0), mix(vec3f(bt.r), bt, chroma), amt);
  c *= max(1.0 + ((gr.r - 0.5) * 0.4 + (gr.g - 0.5) * 0.5 + (W.mot - 0.5) * 0.4 - W.late * 0.12) * amt, 0.5);
  let low = (1.0 - bss(0.0, 0.7, o.q.x)) * full;
  let hq = (o.q.x - 1.05) / 0.25; let hand = exp(-hq * hq) * full;
  let edgeW = 1.0 - bss(0.0, 0.018, o.edge);
  let fld = pl.r * 0.7 + gr.g * 0.3 + W.late * 0.06 + edgeW * 0.12 + low * 0.12 + hand * 0.05 + (r.z - 0.5) * 0.14;
  let th = 0.90 - age * 0.16 + (1.0 - amt) * 0.15;
  let fw = 0.012 + gPx * 1.5;
  let bare = mix(0.07 * age * amt, bss(th, th + fw, fld), near) * amt;
  let wood = mix(vec3f(0.11, 0.10, 0.088) * clamp(0.45 + bLum(c0) * 6.0, 0.6, 1.0), c0 * 1.3 + 0.015, 0.4) * (0.7 + 0.6 * gr.g) * (0.85 + 0.3 * W.fib);
  let thin = bss(th - 0.08, th, fld) * near * amt;
  c = mix(c, mix(c, wood, 0.35), thin * 0.5);
  c = mix(c, wood, bare * 0.75);
  c *= 1.0 - 0.6 * W.chk * amt;
  c *= 1.0 - 0.45 * (1.0 - bss(0.0, 0.006 + gPx, o.edge)) * amt * near;
  c *= 1.0 - 0.25 * low * (0.5 + gr.r) * amt;
  s.alb = c;
  s.rough = mix(s.rough, 0.88, max(bare, amt * 0.6));
  s.spec = mix(s.spec, 0.4, amt);
  s.n = normalize(s.n + o.T * W.sl.x * 0.8 * amt + o.B * (W.sl.y * 1.4 + (gr.g - 0.5) * 0.5) * amt);
  return s;
}
`;
