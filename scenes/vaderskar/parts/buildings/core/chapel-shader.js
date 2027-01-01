export const CHAPEL = /* wgsl */ `
fn bIsChapel() -> bool { return !VILONLY && gP.misc.w < -6.5 && gP.misc.w > -7.5; }

fn bChapelBoard(c0: vec3f) -> BS {
  var s = bS(c0, 0.92);
  let P = gP; let L = hSunDir();
  let lu = dot(L, P.u.xyz); let ln = dot(L, P.n.xyz);
  let r = bH3(vec2f(gSeed * 255.0, 11.0), 0.71);
  let drawn = gMode == 1u;
  let fa = max(abs(gQx.x) + abs(gQy.x), 1e-5);
  let q = gUV; let off = r.xy * 9.0;
  let grain = P.misc.x; let dark = P.misc.y;
  let expo = gWx4.y; let damp = gWx4.z; let stain = gWx4.x;
  let near = 1.0 - bss(0.012, 0.05, gPx);

  let k1 = vec2f(0.4, 1.3); let k2 = vec2f(0.8, 0.45);
  let st1 = bT(9, vec2f(q.y, q.x) * k1.yx + off, gDx.yx * k1.yx, gDy.yx * k1.yx);
  let st2 = bT(9, vec2f(q.y, q.x) * k2.yx + off.yx * 1.7, gDx.yx * k2.yx, gDy.yx * k2.yx);
  let wk = vec2f(0.25, 0.6);
  let wa = bT(i32(min(r.x * 3.0, 2.99)) * 2, (q + off) * wk, gDx * wk, gDy * wk);
  let wb = bT(i32(min(r.x * 3.0, 2.99)) * 2 + 1, (q + off) * wk, gDx * wk, gDy * wk);
  let mk = vec2f(0.3, 0.9);
  let mo = bT(8, (q + off * 0.7) * mk, gDx * mk, gDy * mk);
  let broad = bTq(8, gQ + P.n.w * 9.0, vec2f(0.11, 0.09)).r;

  let lum = bLum(c0);
  let faded = mix(c0, vec3f(lum) * vec3f(1.25, 0.95, 0.85), 0.28) * 1.35 + vec3f(0.012, 0.008, 0.006);
  let deep = c0 * vec3f(0.82, 0.72, 0.72);
  let fade = clamp((gAge * (0.35 + 0.9 * expo)) * 0.9 + (broad - 0.5) * 0.7, 0.0, 1.0);
  var c = mix(mix(deep, c0, bss(0.0, 0.5, expo + 0.25 * (1.0 - gAge))), faded, fade * 0.75);

  let g1 = (st1.r - 0.5) * 2.2 + (st2.g - 0.5) * 1.6 + (wa.g - 0.5) * 1.2;
  let g2 = (mo.g - 0.5) * 2.0 + (mo.r - 0.5) * 1.0;
  let amt = grain * (0.6 + 0.8 * r.z);
  let v = g1 * 0.7 * amt + g2 * 0.3 * grain;
  let pale = clamp(v, 0.0, 1.0); let dk = clamp(-v, 0.0, 1.0);
  c = c * (1.0 + v * 0.55) ;
  c = mix(c, mix(c, vec3f(bLum(c)) * vec3f(1.5, 0.9, 0.8), 0.35), pale * 0.7);
  c *= mix(vec3f(1.0), vec3f(0.97, 0.88, 0.85), dk);
  let k3 = vec2f(0.9, 0.7);
  let st3 = bT(9, vec2f(q.y, -q.x) * k3 + off * 2.3, gDx.yx * k3, gDy.yx * k3);
  let streak = bss(0.3, 0.7, st3.b) * grain;
  c = mix(c, c * vec3f(1.1, 1.3, 1.45) + vec3f(0.0, 0.004, 0.003), streak * 0.8);
  c *= 1.0 + (wa.a - 0.5) * 0.3 - wa.r * 0.12;
  c *= 1.0 - 0.3 * wb.r * near;
  let kc = vec2f(q.x / 0.7 + r.x * 5.0, q.y / 0.2 + 0.5);
  let kr = bH3(floor(kc), gSeed);
  let kd = (fract(kc) - vec2f(0.2 + 0.6 * kr.x, 0.25 + 0.5 * kr.y)) * vec2f(0.7, 0.2);
  let ke = length(kd / vec2f(1.5, 1.0)) / (0.015 + 0.015 * kr.x);
  let kn = step(0.6, kr.z) * near * select(0.0, 1.0, gAux > 0.75);
  c *= 1.0 - kn * (0.3 * (1.0 - bss(0.6, 1.2, ke)) + 0.1 * (1.0 - bss(1.0, 3.0, ke)));
  c *= 1.0 - 0.5 * wa.b;
  let edge = gExt - abs(q.y);
  let isGap = gAux < 0.25 && !drawn;
  let wear = select(gWear, 0.0, isGap);
  let pl = bT(11, (q + off) * vec2f(0.3, 1.0), gDx * vec2f(0.3, 1.0), gDy * vec2f(0.3, 1.0));
  let th = 0.95 - wear * 0.6 - (1.0 - bss(0.0, 0.015, edge)) * 0.08;
  let bare = mix(wear * 0.3, bss(th, th + 0.03 + gPx * 2.0, pl.r), near);
  c = mix(c, mix(vec3f(0.17, 0.14, 0.12), c, 0.3), bare * 0.8);

  c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.58), clamp(stain * (0.45 + 0.9 * st2.r) * (0.4 + 0.8 * gAge), 0.0, 1.0));
  let grime = clamp(damp * (0.5 + mo.r * 0.8) * (0.35 + 0.8 * gAge), 0.0, 1.0);
  c = mix(c, c * vec3f(0.55, 0.52, 0.5) + vec3f(0.012, 0.011, 0.008), grime * 0.75);
  c *= mix(0.7, 1.0, bss(0.0, 0.06 + 0.08 * r.x, gQ.y));
  c *= P.misc.z;

  var sh = 1.0; var ao = 1.0;
  let slope = abs(lu) / max(ln, 0.12);
  if (isGap) {
    let dep = gWear * 0.1; let gw = gPar * 0.2;
    let fromSun = gw * 0.5 - q.y * sign(lu);
    let len_ = dep * slope;
    let cov = clamp((len_ - fromSun) / fa + 0.5, 0.0, 1.0);
    sh = 1.0 - 0.68 * cov;
    let cav = 1.0 - bss(0.0, 0.03, gw * 0.5 - abs(q.y));
    ao = 0.75 - 0.3 * cav;
    c *= mix(vec3f(1.0), vec3f(0.62, 0.42, 0.4), dark);
    sh *= 1.0 - 0.3 * dark;
  } else if (drawn && gExt > 0.0) {
    let gw = gPar * 0.2; let dep = 0.03;
    let w = max(fa, 0.004);
    let gap = bPulse(q.y, gExt - gw, gExt + w, w);
    let len_ = min(dep * slope, gw);
    let a0 = select(gExt - gw, gExt - len_, lu > 0.0);
    let shadow = bPulse(q.y, a0, a0 + len_ + select(0.0, w, lu > 0.0), w);
    sh = (1.0 - 0.68 * shadow) * (1.0 - 0.3 * dark * gap);
    c *= mix(vec3f(1.0), vec3f(0.62, 0.42, 0.4), dark * gap);
    ao = 1.0 - 0.35 * gap;
  } else if (drawn) {
    let f = 0.14;
    sh = 1.0 - 0.68 * min(0.03 * slope / P.prof.x, f);
    c *= mix(vec3f(1.0), vec3f(0.62, 0.42, 0.4), dark * f);
    ao = 0.93;
  } else if (gAux < 0.75) {
    c *= vec3f(0.85, 0.75, 0.72); ao = 0.8;
  } else {
    c *= 1.0 - 0.18 * (1.0 - bss(0.0, 0.012, edge)) * near;
  }
  s.alb = max(c, vec3f(0.0)); s.sh = sh; s.ao = ao;
  s.rough = 0.92; s.spec = 0.2; s.sheen = 0.3;
  s.n = normalize(gN + gT * (bSl(wb).x * 0.5) + gB * (bSl(wb).y * 0.8 + (st1.r - 0.5) * 0.25 * grain));
  return s;
}

fn bChapelDoor(c0: vec3f) -> BS {
  var s = bS(c0, 0.85);
  let P = gP;
  let r = bH3(vec2f(gSeed * 255.0, 5.0), 0.13);
  let q = gUV; let off = r.xy * 11.0;
  let near = 1.0 - bss(0.015, 0.06, gPx);
  let wk = vec2f(0.35, 0.7);
  let li = i32(min(r.x * 3.0, 2.99)) * 2;
  let wa = bT(li, (q + off) * wk, gDx * wk, gDy * wk);
  let wb = bT(li + 1, (q + off) * wk, gDx * wk, gDy * wk);
  let k1 = vec2f(0.45, 0.7);
  let f1 = bT(9, vec2f(q.y, q.x) * k1 + off, gDx.yx * k1, gDy.yx * k1);
  let k2 = vec2f(0.45, 0.8);
  let pl = bT(11, (q + off.yx) * k2, gDx * k2, gDy * k2);
  let k3 = vec2f(0.7, 2.6);
  let br = bT(8, (q + off * 1.3) * k3, gDx * k3, gDy * k3);
  let edge = gExt - abs(q.y);
  let edgeW = (1.0 - bss(0.0, 0.02, edge)) * 0.18;

  let fld = (f1.g - 0.5) * 1.3 + (pl.r - 0.5) * 0.9 + (br.g - 0.5) * 0.75 + (wa.g - 0.5) * 0.7 + (wa.a - 0.5) * 0.6 + wa.r * 0.1;
  let amt = gWear * P.misc.x + edgeW;
  let th = 0.45 - amt * 0.75;
  let fw = 0.03 + gPx * 5.0;
  var worn = bss(th - fw, th + fw, fld);
  worn = mix(clamp(amt * 0.6, 0.0, 0.8), worn, near);
  let half_ = bss(th - 0.25, th, fld) * near;

  var c = c0 * (0.85 + 0.3 * wa.g) * (0.88 + 0.24 * f1.r) * (0.9 + 0.2 * br.g);
  c = mix(c, c * 1.5 + P.col.rgb * 0.06, half_ * 0.7);
  let silver = P.col.rgb * (0.6 + 0.8 * f1.g) * (0.75 + 0.5 * pl.g) * (0.8 + 0.4 * wa.a);
  c = mix(c, silver, worn * 0.9);
  c *= 1.0 - 0.6 * wa.b;
  c *= 1.0 - 0.4 * wb.r;
  c *= 1.0 - 0.2 * (1.0 - bss(0.0, 0.006, edge));
  s.alb = c * P.misc.y;
  s.rough = mix(0.75, 0.92, worn); s.spec = 0.5;
  s.n = normalize(gN + gT * bSl(wb).x * 1.2 + gB * (bSl(wb).y * 1.6 + (f1.g - 0.5) * 0.5));
  return s;
}

fn bChapelTile(c0: vec3f) -> BS {
  var s = bS(c0, 0.8);
  let P = gP; let L = hSunDir();
  let U = P.u.xyz; let V = P.v.xyz; let N = P.n.xyz;
  let pw = P.prof.x; let ch = P.prof.y; let dep = P.prof.z; let sd = P.n.w;
  let drawn = gMode == 1u;
  let q = gUV; let qx = gQx; let qy = gQy;
  let fx = max(abs(qx.x) + abs(qy.x), 1e-5); let fy = max(abs(qx.y) + abs(qy.y), 1e-5);
  let tc = q / vec2f(pw, ch); let cell = floor(tc); let f = fract(tc);
  let keep = bKeep(pw, fx) * bKeep(ch, fy);
  let keepT = bKeep(pw * 1.5, fx) * bKeep(ch * 1.5, fy);
  let near = 1.0 - bss(0.02, 0.08, gPx);
  let r = bH3(cell, sd); let r2 = bH3(cell + 71.0, sd + 0.11);
  let off = vec2f(sd * 17.0, sd * 5.0);
  let ctr = (cell + 0.5) * vec2f(pw, ch);
  let prof = bPan(f.x, 1.0);

  let ka = vec2f(0.11, 0.2); let kb = vec2f(0.4, 0.65);
  let A = bT(8, q * ka + off, qx * ka, qy * ka);
  let Ac = bL(8, ctr * ka + off, 2.0);
  let B = bT(8, q * kb + off.yx * 1.3, qx * kb, qy * kb);
  let gr = bT(12, q * 1.3 + off, qx * 1.3, qy * 1.3);
  let mk = vec2f(0.5, 0.7); let mt = bT(13, q * mk + r2.xy * 3.0, qx * mk, qy * mk);
  let lk = vec2f(0.35, 0.5);
  let li = bT(10, q * lk + off + r.xy * 0.21, qx * lk, qy * lk);
  let lk2 = vec2f(0.9, 1.2);
  let li2 = bT(10, q * lk2 + off.yx + r.yx * 0.5, qx * lk2, qy * lk2);

  var c = c0 * P.misc.z;
  let tv = (r.x - 0.5) * 0.5 * keepT;
  c *= (1.0 + tv) * (0.85 + 0.3 * B.r) * (0.88 + 0.24 * mt.g);
  c = mix(c, c * vec3f(1.0, 1.3, 1.2), clamp((r.y - 0.4) * 1.5, 0.0, 1.0) * keepT);
  c = mix(c, bSat(c, 0.7) * 1.1, bss(0.45, 0.7, A.r * 0.6 + mt.g * 0.4) * 0.35);

  let agedF = (Ac.r - 0.5) * 1.8 + (r.z - 0.5) * 0.8 + (B.g - 0.5) * 0.4;
  let aged = mix(0.25, bss(0.14, 0.26, agedF), keepT);
  let grime = bss(0.45, 0.65, mt.g + (1.0 - prof) * 0.1 - f.y * 0.12) * near;
  let darkC = bSat(c, 0.75) * vec3f(0.45, 0.45, 0.44);
  c = mix(c, darkC, aged * (0.6 + 0.4 * grime));
  c = mix(c, darkC, grime * 0.3 * (1.0 - aged));

  let Z = bT(8, q * 0.05 + off * 0.37, qx * 0.05, qy * 0.05);
  let zone = (mix(A.g, Ac.g, 0.3 * keepT) - 0.5) * 2.6 + (Z.g - 0.5) * 1.2 * bss(2.5, 4.0, P.u.w) + (B.r - 0.5) * 0.8 + (r2.z - 0.5) * 0.25 * keepT + P.misc.x;
  let colony = bss(-0.2, 0.25, zone);
  let rag = (li2.b - 0.6) * 0.6 + (B.b - 0.5) * 0.6 + (mt.g - 0.5) * 0.6;
  let fw = 0.04 + gPx * 3.0;
  let body = bss(0.02 - fw, 0.1 + fw, zone + rag * 0.7);
  let th = mix(0.85, 0.1, colony);
  let ros = max(bss(th - fw, th + fw, li.r + rag * 0.3), bss(th + 0.05 - fw, th + 0.05 + fw, li2.r) * 0.8);
  let holes = bss(0.52, 0.68, li2.b * 0.45 + mt.g * 0.65 + (1.0 - colony) * 0.15);
  var lich = max(body * (1.0 - 0.7 * holes), ros);
  lich = mix(clamp(colony * 0.8 + 0.04, 0.0, 1.0), lich, near);

  let warm = vec3f(0.62, 0.43, 0.345);
  let tan_ = vec3f(0.48, 0.40, 0.27);
  let grey = vec3f(0.42, 0.38, 0.35);
  var lc = mix(warm, tan_, bss(0.45, 0.65, A.r + (r2.x - 0.5) * 0.25 * keepT));
  lc = mix(lc, grey, bss(0.5, 0.7, B.g + (r.y - 0.5) * 0.25 * keepT) * 0.8);
  let core = bss(0.1, 0.5, li.r);
  lc *= mix(1.0, (0.8 + 0.4 * li.g) * (1.08 - 0.2 * core) * (0.8 + 0.35 * li2.b) * (0.85 + 0.3 * mt.g), near);
  lc *= P.misc.y;
  c = mix(c, mix(lc, c * 1.6, 0.12), lich * 0.9);
  c *= 0.9 + 0.2 * gr.r;

  let lu = dot(L, U); let lv = dot(L, V); let ln = max(dot(L, N), 0.08);
  let lapW = clamp(0.035 * max(lv, 0.0) / ln / ch + 0.16, 0.16, 0.3);
  let lapS = bBand(tc.y + lapW, lapW, max(fy / ch, 0.08));
  let side = bBand(tc.x + 0.03, 0.08, max(fx / pw, 0.04));
  let joint = 0.3 + 0.7 * mix(0.5, bss(0.3, 0.9, r2.y), keepT);
  c *= 1.0 - 0.25 * side * joint;
  c *= 1.0 - 0.55 * lapS * joint;
  s.sh = 1.0 - 0.45 * lapS * joint;
  s.rough = mix(0.8, 0.92, lich); s.spec = 0.4;

  let tilt = (r.xy - 0.5) * 0.12 * keepT;
  if (drawn) {
    let e = 0.02;
    let d = (bPan(f.x + e, 1.0) - bPan(f.x - e, 1.0)) / (2.0 * e) * dep / pw;
    s.n = normalize(N - U * (d * keep + tilt.x) + V * (0.08 + tilt.y));
    let ln0 = dot(L, N);
    if (ln0 > 0.0) {
      let mean = bPanMean(vec3f(lu, lv, ln0), vec3f(dot(gV, U), dot(gV, V), max(dot(gV, N), 0.02)), dep / pw, keep);
      let have = dot(s.n, L);
      if (mean.x > mean.y) {
        let w2 = clamp(have + mean.x - mean.y, -0.99, 0.999);
        let t = normalize(s.n - L * have + vec3f(1e-5));
        s.n = L * w2 + t * sqrt(1.0 - w2 * w2);
      } else { s.sh *= mean.x / max(mean.y, 1e-3); }
    }
    s.ao = mix(0.85, 0.85 + 0.15 * prof, keep);
  } else {
    s.n = normalize(gN + U * (bSl(gr).x * 0.25 + tilt.x) + V * (bSl(gr).y * 0.25 + tilt.y));
    if (gAux > 0.75) { c = c * 0.9; s.sh = 1.0; s.n = normalize(mix(gN, N, 0.5)); }
  }
  s.sh *= bss(0.0, 0.12, dot(L, N));
  s.alb = c;
  return s;
}
`;
