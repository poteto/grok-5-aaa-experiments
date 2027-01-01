export const MARINE = /* wgsl */ `
fn bIsMarine() -> bool { return !VILONLY && gAux > 0.08 && gAux < 0.42 && (gKind == 0u || gKind == 9u) && !gVil; }
fn bMVal(mat: u32) -> f32 { return select(gRoughIn, gExt / 0.51, mat == 17u); }
fn bMLoc(d: vec3f) -> vec3f { return vec3f(d.x * gRot.x - d.z * gRot.y, d.y, d.x * gRot.y + d.z * gRot.x); }
fn bMz(x: f32) -> f32 { return (x - 0.5) * 8.0; }
fn bMMean(th: f32) -> f32 { return 1.0 / (1.0 + exp(1.7 * th)); }
fn bMCov(f: f32, th: f32, w: f32, size: f32) -> f32 {
  let keep = bKeep(size, gPx);
  let ww = w + (1.0 - keep) * 0.8;
  return mix(bMMean(th), smoothstep(th - ww, th + ww, f), keep);
}

fn bMarineWet(s0: BS, amt: f32) -> BS {
  var s = s0;
  if (gW.y > 1.0) { return s; }
  let q = vec2f(gW.x + gW.z * 0.7, gW.y + gW.z * 0.4);
  let qx = vec2f(gWx.x + gWx.z * 0.7, gWx.y + gWx.z * 0.4); let qy = vec2f(gWy.x + gWy.z * 0.7, gWy.y + gWy.z * 0.4);
  let n = bT(8, q * 0.2, qx * 0.2, qy * 0.2);
  let rk = vec2f(0.35, 0.5);
  let rn = bT(9, vec2f(q.x, -gW.y) * rk, qx * rk, qy * rk);
  let h = gW.y + bMz(n.g) * 0.05 + bMz(rn.r) * 0.06 + bMz(n.b) * 0.02;
  let up = bss(0.5, 0.9, gN.y);
  let damp = (1.0 - bss(0.18, 0.62, h)) * amt * (1.0 - 0.5 * up);
  let alg = (1.0 - bss(0.08, 0.30, h + bMz(n.b) * 0.03)) * amt;
  var c = mix(s.alb, s.alb * vec3f(0.62, 0.6, 0.55), damp);
  let ac = mix(vec3f(0.045, 0.052, 0.022), vec3f(0.075, 0.068, 0.03), clamp(0.5 + bMz(n.g) * 0.4, 0.0, 1.0));
  c = mix(c, ac * (0.8 + 0.4 * n.b), alg * 0.85);
  c = mix(c, vec3f(0.035, 0.04, 0.02), (1.0 - bss(-0.1, 0.05, h)) * 0.6);
  s.alb = c; s.rough = mix(s.rough, 0.5, (1.0 - bss(0.0, 0.35, h)) * 0.8);
  return s;
}

fn bMarineWood(c0: vec3f, deck: bool) -> BS {
  var s = bS(c0, 0.9);
  let o = bBoards();
  let W = bWood(o.q, o.dx, o.dy, o.sd);
  let r = bH3(vec2f(o.sd * 255.0, 5.0), 0.13);
  let r2 = bH3(vec2f(o.sd * 255.0, 23.0), 0.61);
  let age = gAge; let old = bss(0.25, 0.8, age);
  let drawn = gKind == 9u && gMode == 1u;
  let walk = select(0.0, gWear, deck);
  let lichA = gRoughIn;
  let off = r.xy * 11.0 + r2.xy * 3.0;

  let p = bMLoc(gW - gOrg); let px = bMLoc(gWx); let py = bMLoc(gWy);
  let up = bss(0.4, 0.8, gN.y);
  let q = vec2f(p.x + p.y * 0.6, p.z + p.y * 0.8);
  let qx = vec2f(px.x + px.y * 0.6, px.z + px.y * 0.8); let qy = vec2f(py.x + py.y * 0.6, py.z + py.y * 0.8);
  let k1 = 0.13;
  let m1 = bT(8, q * k1, qx * k1, qy * k1);
  let k2 = 0.31;
  let m2 = bT(8, q.yx * k2 + 0.37, qx.yx * k2, qy.yx * k2);
  let sk = vec2f(0.45, 0.35);
  let st = bT(9, (o.q.yx) * sk + off, o.dx.yx * sk, o.dy.yx * sk);
  let bk = vec2f(0.22, 0.6);
  let bm = bT(8, o.q * bk + off * 0.7, o.dx * bk, o.dy * bk);

  let bv = select(0.22, 0.75, drawn) * (0.5 + 0.5 * old);
  var c = c0 * (1.0 + (r.y - 0.5) * bv);
  if (drawn) { c *= mix(vec3f(1.0), vec3f(1.1, 0.98, 0.86), (r2.x - 0.3) * 1.2); }
  let grain = bMz(W.mot) * 0.08 + bMz(st.r) * 0.07 + bMz(st.g) * 0.06 + bMz(bm.g) * 0.07;
  c *= max(1.0 + grain * (0.6 + 0.5 * old), 0.4);
  c *= mix(1.04, 0.86, W.late) * (0.85 + 0.3 * W.fib);
  c *= 1.0 - 0.4 * W.knot;
  c *= 1.0 - 0.6 * W.chk * bss(0.15, 0.6, age);

  let f = bMz(m1.r) * 0.6 + bMz(m1.g) * 0.45 + bMz(m2.g) * 0.25 + bMz(bm.r) * 0.5 + bMz(st.r) * 0.35 + (r2.y - 0.5) * 0.8 - walk * 0.6;
  let th = 0.8 - 0.55 * old;
  let dk = bMCov(f, th, 0.6, 0.3);
  let gain = 1.0 / (1.0 - 0.27 * bMMean(th + walk * 0.6));
  c = mix(c * gain, c * gain * vec3f(0.68, 0.66, 0.64), dk * 0.85);
  let bl = bMCov(-(bMz(m1.g) * 0.6 + bMz(bm.g) * 0.6 + bMz(st.g) * 0.3) + walk * 0.8, 0.9, 0.5, 0.3);
  c = mix(c, vec3f(bLum(c)) * vec3f(1.25, 1.23, 1.2), bl * 0.5 * old);
  c *= 1.0 - 0.06 * old;

  if (gPar > 0.0) {
    c = mix(c, vec3f(0.035, 0.03, 0.026) * (0.6 + 0.8 * W.mot), gPar * (1.0 - 0.4 * bl)); s.rough = mix(0.9, 0.7, gPar);
  }

  let lk = 1.1;
  let li = bT(10, q * lk + r.xy * 0.21, qx * lk, qy * lk);
  let lf = bMz(m2.r) * 0.6 + bMz(m1.g) * 0.4 + bMz(bm.g) * 0.5 + bMz(st.r) * 0.3 + (r2.z - 0.5) * 0.7 - walk * 1.2;
  let lth = 2.0 - 1.5 * lichA;
  let gate = bMCov(lf, lth, 0.6, 0.2) * step(0.02, lichA) * (0.3 + 0.7 * up) * old;
  let nearL = 1.0 - bss(0.006, 0.03, gPx);
  let ros = max(bss(0.25, 0.45, li.r + (gate - 0.5) * 0.5), bss(0.55, 0.75, li.b) * 0.6);
  let lich = gate * mix(0.5, ros, nearL);
  let lc = mix(vec3f(0.25, 0.175, 0.075), vec3f(0.23, 0.23, 0.19), bss(0.55, 0.7, m1.b * 0.6 + r2.x * 0.4));
  c = mix(c, lc * (0.8 + 0.4 * li.b), lich * 0.7);
  let moss = bMCov(f + (li.a - 0.6) * 2.0, 1.5, 0.3, 0.2) * old * (1.0 - walk);
  c = mix(c, vec3f(0.065, 0.066, 0.04), moss * 0.35);

  let edge = select(1.0, o.edge, gExt > 0.0 || drawn);
  let ew = 1.0 - bss(0.0, 0.025 + gPx, edge);
  c *= 1.0 - 0.25 * ew * (1.0 - bss(0.01, 0.04, gPx));
  if (deck && gPx < 0.012 && gExt > 0.0) {
    let jx = (fract(gUV.x / 0.6) - 0.5) * 0.6; let jy = abs(gUV.y) - gExt * 0.55;
    let d = length(vec2f(jx, jy));
    c *= 1.0 - 0.6 * (1.0 - bss(0.003, 0.007, d)) - 0.25 * (1.0 - bss(0.005, 0.035, d));
  }
  var gap = o.gap;
  if (drawn) {
    let fa = max(abs(gQx.y) + abs(gQy.y), 1e-5);
    gap = bBand(gQ.y / gP.prof.x + 0.05, 0.1, fa / gP.prof.x);
  }
  c *= 1.0 - 0.75 * gap;
  s.alb = max(c, vec3f(0.0)); s.ao = o.ao; s.sh = o.sh; s.spec = 0.45;
  s.rough = mix(s.rough, 0.8, walk * 0.5);
  let tilt = (r2.yz - 0.5) * 0.07 * old;
  s.n = normalize(gN + o.T * (W.sl.x * 0.8 + tilt.x) + o.B * (W.sl.y * 1.1 + tilt.y + bMz(st.r) * 0.03));
  return s;
}

fn bHull(c0: vec3f, mat: u32) -> BS {
  var s = bS(c0, 0.8);
  let woody = mat != 17u; let bare = mat == 3u;
  let inner = gAux > 0.31 && gAux < 0.37; let fit = gAux > 0.37; let ashore = gAux > 0.25 && gAux < 0.31;
  let val = bMVal(mat);
  let age = gAge; let wear = gWear;
  let p = bMLoc(gW - gOrg); let px = bMLoc(gWx); let py = bMLoc(gWy);
  let nl = bMLoc(gN);
  let endOn = abs(nl.x) > 0.8;
  let zs = select(-1.0, 1.0, p.z >= 0.0);
  let q = select(vec2f(p.x + p.z * 0.2, p.y - abs(p.z) * 0.8), vec2f(p.z + 3.1, p.y), endOn);
  let qx = select(vec2f(px.x + px.z * 0.2, px.y - px.z * zs * 0.8), px.zy, endOn);
  let qy = select(vec2f(py.x + py.z * 0.2, py.y - py.z * zs * 0.8), py.zy, endOn);
  let off = vec2f(gOrg.x * 0.013, gOrg.z * 0.017);
  let k1 = vec2f(0.16, 0.3);
  let m1 = bT(8, q * k1 + off, qx * k1, qy * k1);
  let k2 = vec2f(0.4, 0.6);
  let m2 = bT(8, q * k2 + off.yx + 0.5, qx * k2, qy * k2);
  let rq = vec2f(q.x, -q.y);
  let rx = vec2f(qx.x, -qx.y); let ry = vec2f(qy.x, -qy.y);
  let rk = vec2f(0.4, 0.4);
  let rn = bT(9, rq * rk + off, rx * rk, ry * rk);
  let vert = 1.0 - bss(0.55, 0.9, abs(gN.y));
  let up = bss(0.3, 0.9, gN.y);

  let lum = bLum(c0);
  let pale = bss(0.2, 0.45, lum);
  var c = c0;
  var W = BWood(0.0, 0.5, 0.0, 0.5, 0.0, vec2f(0.0), 0.5);
  if (woody) { W = bWood(gUV, gDx, gDy, gSeed); }

  let ch = clamp(age * (0.75 + 0.3 * bMz(m1.r) + 0.15 * bMz(m1.g)) + up * 0.15, 0.0, 1.2);
  let chalked = mix(bSat(c0, 0.75) * 1.12 + vec3f(0.008), c0 * vec3f(0.97, 0.96, 0.93), pale);
  c = mix(c0, chalked, clamp(ch, 0.0, 1.0) * 0.6);
  c *= 1.0 + (bMz(m1.g) * 0.035 + bMz(m2.g) * 0.025) * (0.4 + age);
  if (woody) {
    c *= 1.0 + bMz(W.mot) * select(0.06, 0.14, bare) + (W.fib - 0.5) * 0.2;
    c *= 1.0 - 0.4 * W.chk * age;
    if (bare && gPar > 0.0) { c = mix(c, vec3f(0.04, 0.034, 0.03) * (0.6 + 0.8 * W.mot), gPar); }
  }
  let run = clamp(bMz(rn.r) * 0.7 - 0.2, 0.0, 1.5) * (0.5 + 0.5 * clamp(0.5 + bMz(rn.w) * 0.5, 0.0, 1.0)) + rn.b * 0.6;
  let runA = clamp(run, 0.0, 1.0) * vert * age * select(1.0, 0.6, fit);
  let dirtC = vec3f(0.66, 0.63, 0.58);
  c *= mix(vec3f(1.0), dirtC, runA * 0.6);

  let sk = vec2f(0.3, 0.4);
  let sc = bT(9, vec2f(q.y, q.x) * sk + off, qx.yx * sk, qy.yx * sk);
  let pk = vec2f(0.5, 0.9);
  let pl = bT(11, (select(q, gUV, woody) + off) * pk, select(qx, gDx, woody) * pk, select(qy, gDy, woody) * pk);
  let sf = bMz(sc.r) * 0.6 + bMz(sc.g) * 0.4 + bMz(m2.r) * 0.6 + bMz(pl.r) * 0.4;
  let sth = 2.5 - 2.0 * wear * (0.4 + 0.6 * age);
  let scuff = bMCov(sf, sth, 0.25, 0.08) * step(0.01, wear);
  if (woody) {
    let pth = 2.2 - 1.6 * wear * age - 0.3 * age;
    let pf = bMz(pl.r) * 0.8 + bMz(m2.r) * 0.5 + bMz(m1.g) * 0.3;
    let peel = bMCov(pf, pth, 0.15, 0.08);
    let under = vec3f(0.13, 0.115, 0.098) * (0.75 + 0.5 * W.fib) * (1.0 + bMz(W.mot) * 0.15);
    if (bare) { c = mix(c, vec3f(bLum(c)) * 1.5 + 0.01, scuff * 0.5); }
    else { c = mix(c, mix(under, c, 0.25), peel * 0.8); }
  } else {
    let scc = mix(mix(c, vec3f(0.32, 0.31, 0.29), 0.5), c * vec3f(0.55, 0.54, 0.52), pale);
    c = mix(c, scc, scuff * 0.6);
  }

  var rough = mix(0.55, 0.85, clamp(ch, 0.0, 1.0));
  if (woody) { rough = mix(0.7, 0.9, age); }
  if (inner) {
    let f = bMz(m1.g) * 0.6 + bMz(m2.g) * 0.5 + bMz(m2.b) * 0.25 + bMz(m1.r) * 0.4;
    let d = clamp(val * (0.75 + 0.35 * f), 0.0, 1.0);
    let dc = mix(vec3f(0.13, 0.115, 0.085), vec3f(0.09, 0.095, 0.06), clamp(0.5 + bMz(m1.r) * 0.5, 0.0, 1.0));
    c = mix(c, mix(c * vec3f(0.55, 0.52, 0.46), dc, 0.45), d * 0.85);
    rough = mix(rough, 0.92, d);
  } else if (!fit) {
    let h = val * 1.5 - 0.5 + bMz(m1.g) * 0.025 + bMz(m2.g) * 0.02 + bMz(rn.r) * 0.025;
    let soft = 0.015 + gPx;
    let amt = 0.35 + 0.65 * age;
    let scum = (1.0 - bss(0.06, 0.24 + soft, h)) * amt;
    let alg = (1.0 - bss(0.03, 0.11 + soft, h)) * amt;
    let tide = (1.0 - bss(0.0, 0.025 + soft, abs(h - 0.17))) * amt * 0.5;
    if (ashore) {
      let pt = clamp(0.6 + 0.3 * bMz(m1.r) + 0.2 * bMz(m2.g), 0.0, 1.0);
      let below = (1.0 - bss(-0.04, 0.1 + soft, h)) * amt * pt;
      c = mix(c, c * vec3f(0.84, 0.81, 0.74), scum * 0.7);
      c = mix(c, mix(c * vec3f(0.74, 0.72, 0.64), vec3f(0.2, 0.19, 0.14), 0.2), below * 0.7);
    } else {
      c = mix(c, c * vec3f(0.68, 0.62, 0.48), clamp(scum * 0.85 + tide, 0.0, 1.0));
      let ac = mix(vec3f(0.07, 0.075, 0.03), vec3f(0.12, 0.10, 0.045), clamp(0.5 + bMz(m2.g) * 0.5, 0.0, 1.0));
      c = mix(c, mix(ac, c * 0.4, 0.25), alg * 0.9);
    }
    rough = mix(rough, 0.9, scum);
  }
  if (ashore) {
    let f = bMz(m1.r) * 0.6 + bMz(m1.g) * 0.5 + bMz(m2.g) * 0.4;
    let d = bMCov(f, 1.3 - 0.8 * age, 0.8, 0.25) * (0.4 + 0.6 * up);
    c = mix(c, c * vec3f(0.8, 0.79, 0.75), d * 0.7 * age);
  }
  s.alb = max(c, vec3f(0.0));
  s.rough = mix(rough, 0.9, scuff * 0.5);
  s.spec = mix(0.8, 0.45, clamp(ch, 0.0, 1.0));
  if (woody) { s.n = bBump(W.sl * select(0.3, 0.8, bare)); s.spec = 0.35; s.rough = max(s.rough, 0.85); }
  return s;
}

fn bMarine(c: vec3f, mat: u32) -> BS {
  var s: BS;
  if (gAux > 0.19) {
    if (mat == 17u || mat == 2u || mat == 3u) { return bHull(c, mat); }
  }
  switch mat {
    case 3u, 22u: { s = bMarineWood(c, mat == 22u); }
    case 2u: { s = bSiding(c, true); }
    case 7u: { s = bStone(c); }
    case 8u: { s = bConcrete(c, false); }
    case 16u: { s = bMasonry(c, false); }
    case 5u, 12u, 17u: { s = bMetal(c, mat); }
    default: { s = bOther(c, mat); }
  }
  if (gAux < 0.19 && mat != 15u && mat != 13u && mat != 14u) { s = bMarineWet(s, 1.0); }
  return s;
}
`;
