export const HARBOUR_WGSL = /* wgsl */ `
fn marineHbLine(d: f32, w: f32, px: f32, hold: f32) -> f32 {
  let ww = max(w, px * 1.2);
  return saturate((ww * 0.5 - abs(d)) / max(px, 1e-4) + 0.5) * mix(w / ww, 1.0, hold);
}
fn marineHb(s0: BS, c0: vec3f, mat: u32, timber: bool) -> BS {
  var s = s0;
  let reach = 1.0 - marineFade;
  let bf = marineBox();
  let m = marineE1(marineMACRO, marineBroad(), vec2f(0.35), marineOff());
  let up = bss(0.5, 0.9, gN.y);
  let hs = select(1.0, -1.0, dot(cross(gWx, gWy), gN) < 0.0);
  var c = s.alb;
  if (timber && (mat == 3u || mat == 22u) && (marinePc.fl & 4u) == 0u) {
    let w = marinePc; let r = w.r;
    let fx = max(abs(w.f.dx.x) + abs(w.f.dy.x), 1e-4); let fy = max(abs(w.f.dx.y) + abs(w.f.dy.y), 1e-4);
    let board = marineHas(w, 1u);
    let keep = select(w.keep, bKeep(w.hw * 3.0, min(fy, gPx * 2.0)), board);
    let fine = bKeep(w.hw * 2.0, fy);
    let D = marineDeck();
    let deck = mat == 22u;
    let fib = marineE1(marineMACRO, w.f, vec2f(0.3, 3.0), r.xy * 3.0);
    let fib2 = marineE1(marineMACRO, w.f, vec2f(0.7, 7.0), r.yz * 5.0);
    let grain = (fib.r - 0.5) * 1.8 + (fib2.g - 0.5) * 1.4;
    let l = bLum(c);
    let silver = vec3f(l) * vec3f(1.03, 1.0, 0.965);
    c = mix(c, silver, select(0.4, 0.65, deck) * (0.6 + 0.4 * up));
    c *= 1.0 + (r.x - 0.5) * 0.3 * keep + grain * select(0.4, 0.6, deck);
    c *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.94), r.z * keep);
    var nrm = vec2f(0.0, grain * 0.2);
    if (board) {
      let e = (1.0 - bss(0.0, 0.016 + fy * 0.5, w.edge)) * fine;
      c *= 1.0 - 0.3 * e;
      s.ao *= 1.0 - 0.25 * e;
      nrm.y += sign(w.across) * e * 0.5 + w.across * (r.z - 0.4) * 0.14 * fine;
      nrm.x += (r.y - 0.5) * 0.05 * keep;
      let seg = (w.f.q.x + r.x * 7.0) / 1.1; let si = floor(seg); let sf = seg - si;
      let cr = marineRnd(si + floor(r.y * 613.0), 0.29);
      let len = 0.3 + 0.6 * cr.z; let t = sf / len;
      let ck = marineHbLine(w.f.q.y - (cr.x - 0.5) * w.hw * 1.1 - (fib.b - 0.5) * 0.02, 0.008 * sin(saturate(t) * 3.1416) + 1e-4, fy, 0.3) * step(t, 1.0) * step(0.45, cr.y) * fine;
      c *= 1.0 - 0.6 * ck; s.ao *= 1.0 - 0.4 * ck;
      let ks = (w.f.q.x + r.z * 5.0) / 0.8; let kr = marineRnd(floor(ks) + floor(r.x * 311.0), 0.61);
      let kd = length(vec2f((fract(ks) - 0.5) * 0.8 * 0.7, w.f.q.y - (kr.x - 0.5) * w.hw));
      let kn = (1.0 - bss(0.01, 0.022 + fy * 0.5, kd)) * step(0.6, kr.y) * fine * step(0.04, w.hw);
      c *= 1.0 - 0.4 * kn;
    } else if (marineHas(w, 8u)) {
      let ck = marineCov(fib2.r, 0.12, 0.05, marineFar(0.03));
      c *= 1.0 - 0.4 * ck; s.ao *= 1.0 - 0.3 * ck;
    }
    if (deck) {
      let damp = saturate((D.g - 0.3) * 1.8 + (fib.b - 0.5) * 0.8 + (r.y - 0.5) * 0.4) * (1.0 - D.r * 0.7);
      c = mix(c, c * vec3f(0.72, 0.73, 0.66), damp * 0.7);
      c *= 1.1 + 0.1 * D.r;
      c *= 1.0 - 0.3 * (1.0 - bss(0.0, 0.06 + 0.12 * fib.g, w.end));
    }
    if (marineHas(w, 2u)) {
      let a = (w.f.q.x + w.ph) / 0.6; let ni = floor(a + 0.5);
      let dx = (a - ni) * 0.6;
      let nr = marineRnd(ni * 2.0 + sign(w.f.q.y) + floor(r.y * 777.0), 0.19);
      let d = vec2f(dx + (nr.x - 0.5) * 0.015, abs(w.f.q.y) - w.hw * 0.55);
      let rad = 0.007; let rr = max(rad, max(fx, fy) * 0.7);
      let head = (1.0 - bss(rr * 0.6, rr * 1.2, length(d))) * mix(rad * rad / (rr * rr), 1.0, 0.35);
      let bleed = exp(-length(d * vec2f(0.3, 1.3)) / (0.02 + 0.03 * nr.z)) * (0.4 + 0.6 * nr.z);
      let row = exp(-abs(dx) / max(0.04, fx * 0.7)) * min(1.0, 0.08 / max(fx, 0.01));
      c = mix(c, c * vec3f(0.55, 0.47, 0.42), saturate(mix(row * 0.6, bleed, fine)) * 0.75);
      c = mix(c, vec3f(0.05, 0.04, 0.035), head * 0.85 * fine);
    }
    if (marineHas(w, 128u)) {
      let sp = 1.2; let a = (w.f.q.x - 0.2) / sp; let ni = floor(a + 0.5);
      let d = vec2f((a - ni) * sp, w.f.q.y);
      let nr = marineRnd(ni + floor(r.x * 555.0), 0.53);
      let Tu = w.f.T * hs; let Bv = w.f.B * hs;
      let down = -(Tu.y * d.x + Bv.y * d.y); let side = abs(Bv.y) * d.x + abs(Tu.y) * d.y;
      let px = max(fx, fy);
      let run = select(0.0, exp(-down / (0.1 + 0.15 * nr.x)), down > 0.0) * (1.0 - bss(0.008, 0.03 + down * 0.08 + px * 0.5, abs(side)));
      let halo = exp(-length(d) / 0.05);
      c = mix(c, c * vec3f(0.6, 0.45, 0.35), saturate(run * 0.9 + halo * 0.8) * (0.5 + 0.5 * nr.y));
      let wash = (1.0 - bss(0.022, 0.022 + px, max(abs(d.x), abs(d.y)))) * min(1.0, 0.05 / px);
      c = mix(c, marineRustC(0.15 + nr.z * 0.5), wash * 0.9);
      nrm += d / 0.02 * wash * 0.4;
    }
    if (up < 0.5) {
      let rn = marineE1(marineRUN, marineFlipY(bf), vec2f(0.5, 0.35), marineOff() + r.xy);
      c *= 1.04 - saturate(rn.r * 2.0 + (rn.b - 0.5) * 0.6) * 0.25;
    }
    s.n = normalize(s.n + w.f.T * nrm.x + w.f.B * nrm.y);
    s.rough = max(s.rough, 0.8);
  } else if (mat == 0u && bLum(c0) < 0.05) {
    let tr = marineRnd(floor(gSeed * 255.0), 0.83);
    let sc = marineB1(marineSCUFF, bf, vec2f(1.2), tr.xy);
    let chalk = saturate(0.3 + 0.4 * tr.x + (m.g - 0.5) * 1.2 + gN.y * 0.5);
    c = mix(vec3f(0.026, 0.025, 0.024), vec3f(0.07, 0.067, 0.062), chalk * 0.75);
    c += vec3f(0.03, 0.028, 0.025) * saturate(sc.g * 3.0);
    if (gExt > 0.25) {
      let v = gUV.y - 0.2016; let px = max(gPx, 0.002);
      let on = 1.0 - bss(0.05, 0.075, abs(v));
      let lug = bBand((gUV.x + abs(v) * 0.8) / 0.035, 0.3, px / 0.035);
      let circ = bBand(v / 0.04, 0.3, px / 0.04);
      let gr = max(lug, circ) * on;
      c *= 1.0 - 0.25 * gr; s.ao *= 1.0 - 0.25 * gr;
      let ring = marineHbLine(abs(v) - 0.12, 0.014, px, 0.4);
      c *= 1.0 + 0.3 * ring;
      s.n = normalize(s.n + xT() * (lug - 0.3) * on * 0.15 + xB() * ring * 0.4 * sign(v));
    }
    s.rough = mix(0.65, 0.85, chalk); s.spec = 0.8;
  }
  if (gW.y < 0.7 && mat != 14u && mat != 13u && mat != 22u) {
    let rn = marineE1(marineRUN, marineFlipY(bf), vec2f(0.8, 0.4), marineOff());
    let fo = marineE1(marineFOUL, marineFlipY(bf), vec2f(1.0), marineOff());
    let h = gW.y + (m.r - 0.5) * 0.14 + (rn.b - 0.5) * 0.14 - rn.r * 0.2;
    let soft = 0.025 + gPx;
    let wet = (1.0 - bss(0.3 - soft, 0.3 + soft * 2.0, h)) * (1.0 - 0.5 * up);
    let tide = (1.0 - bss(0.0, 0.03 + gPx, abs(h - 0.36))) * 0.2;
    let k = select(1.0, 0.6, mat == 0u || mat == 12u || mat == 5u);
    c = mix(c, c * vec3f(0.6, 0.6, 0.56), wet * 0.85 * k);
    c *= 1.0 - tide * k;
    let alg = (1.0 - bss(0.04, 0.14 + gPx, h + (fo.g - 0.5) * 0.12));
    c = mix(c, mix(vec3f(0.03, 0.036, 0.016), vec3f(0.06, 0.062, 0.028), fo.b), alg * 0.7 * k);
    s.rough = mix(s.rough, 0.38, wet * 0.8 * reach);
    s.spec = mix(s.spec, 0.9, wet * 0.7 * reach);
  }
  s.alb = mix(s0.alb, max(c, vec3f(0.0)), reach);
  s.n = normalize(mix(s0.n, s.n, reach)); s.ao = mix(s0.ao, s.ao, reach);
  return s;
}
`;
