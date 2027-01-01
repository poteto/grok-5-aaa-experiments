import { FS_I } from './crests.js';

import { LK, XK, STK } from './swell.js';

import { M_I } from './crests.js';
export const SHADE_FN = /* wgsl */ `
fn fxS(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f, o: vec2f) -> vec4f { return textureSampleGrad(fxTex, fxSmp, q / m + o, gx / m, gy / m); }
fn fxThick(v: f32, c: f32, w: f32) -> f32 { let x = max(v - (1.0 - c) + w, 0.0); return x * x / (x + w) * smoothstep(0.0, 0.1, c); }
fn fxSlab(tau: f32) -> f32 { let k = 0.8 * max(tau, 0.0); return k / (1.0 + k); }
fn fxCut(v: f32, c: f32, w: f32) -> f32 { return smoothstep(1.0 - c - w, 1.0 - c + w, v) * smoothstep(0.0, 0.08, c); }
fn fxChopL(q: vec2f, gx: vec2f, gy: vec2f, b: i32, a: f32, m: f32, o: f32) -> vec2f {
  let r = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
  let toW = mat2x2f(WIND, ACROSS);
  let M = toW * r;
  let L = BL[b] * m;
  let s = textureSampleGrad(slopeT, rep, toB(M * q, b) / L + o, b, toB(M * gx, b) / L, toB(M * gy, b) / L);
  return fromB(s.xy, b) * M;
}
fn fxWander(q: vec2f) -> vec2f {
  let a = sin(q.x * 0.21 + 1.3 * sin(q.y * 0.13 + 0.7)) + 0.6 * sin(q.x * 0.47 - q.y * 0.29 + 2.1);
  let b = sin(q.y * 0.19 + q.x * 0.08 + 1.1 * sin(q.x * 0.11)) + 0.6 * sin(q.y * 0.41 + q.x * 0.33 + 4.0);
  return vec2f(b, a);
}
fn fxTurn(v: vec2f) -> vec2f { return vec2f(0.9 * v.x - 0.3 * v.y, 0.3 * v.x + 0.9 * v.y); }
fn fxSkip8() -> bool { return false; }
fn fxW(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f, o: f32) -> vec4f { return textureSampleGrad(webT, rep, q / m + o, gx / m, gy / m) - 0.5; }
`;
export const MAP_FN = /* wgsl */ `
fn fxMapUV(p: vec2f) -> vec2f { return (p - ${LK(4)}.xy) / ${LK(4)}.z * 0.5 + 0.5; }
fn fxInMap(p: vec2f) -> f32 { if (${LK(4)}.w <= 0.0) { return 0.0; } let r = abs(p - ${LK(4)}.xy) / ${LK(4)}.z; return (1.0 - smoothstep(select(0.75, 0.88, ${XK()}.y > 0.5), 0.95, max(r.x, r.y))) * ${LK(4)}.w; }
fn fxDisp(uv: vec2f) -> vec3f { return textureSampleLevel(fxMap2, clp, uv, 0.0).xyz; }
fn fxMapL(p: vec2f, l: f32) -> vec4f { return textureSampleLevel(fxMap, clp, fxMapUV(p), l); }
fn fxHeap(p: vec2f) -> f32 { let k = fxInMap(p) * ${LK(5)}.y; if (k <= 0.0) { return 0.0; } let hm = fxMapL(p, 3.0).y * ${LK(5)}.x; return 0.8 * hm / (1.0 + hm) * k; }
`;

export const VS_DECL = `
  @location(7) fx0: vec4f, // roller, wake, face, thin
  @location(8) fx1: vec4f, // plume, -, -, lane
  @location(9) fx2: vec4f, // body, own foam kept, roller, all foam kept
`;

export const VS_BODY = /* wgsl */ `
  {
    var mv = cC(p).xyz;
    o.fx0 = vec4f(0.0); o.fx1 = vec4f(0.0); let sup = fxSup(p);
    o.fx2 = vec4f(0.0, sup.y, 0.0, sup.z);
    if (sp < 12.0 && fxT[0].y + fxT[0].z + fxT[0].w > 0.0) {
      let cs = shoreAt(p).x;
      let F = fxSea(p, cs, true);
      let fl = fxFlank(p, cs);
      o.gd *= fl;
      let foc = view.rings[15].x > 0.0;
      let S = fxStrike(p, view.cam.w, foc);
      var SF = fxStrikeFoam(S, cs, foc) * fl * sup.y;
      var run9 = vec2f(0.0);
      if (foc && ${XK()}.z > 0.0) {
        let Rn = fxRunAt(p, view.cam.w);
        if (Rn.w > 0.0) {
          let G9 = fxRunBody(Rn); let L9 = fxRunLift(Rn, G9, 0.0);
          run9 = L9.zw;
          o.gd.w *= G9.w;
          o.gd.w = max(o.gd.w, L9.z * 0.9);
          SF.x *= G9.w; SF.y = max(SF.y, L9.w);
        }
      }
      o.fx2 = vec4f(F.body, sup.y, F.roll, sup.z);
      if (${STK(1)}.z > 0.0 && fxSince() > 0.0) { o.fx2.z = F.mat; }
      o.fx0 = max(vec4f(F.roll, F.wake, F.face, F.thin), SF);
      o.fx1 = vec4f(max(F.plume, SF.y * 0.9), run9.x, run9.y, (1.0 - fxKeep(p, cs)) * 2.0);
      if (fxT[0].w > 0.0) {
        if (cC(p).w > 0.01) {
          var G: Guide;
          if (foc) { G = focusAt(p, view.cam.w, cs, view.rings[15], true); } else { G = guideAt(p, view.cam.w, cs); }
          let fix = WIND * (0.4 * G.h * fl); mv = vec3f(mv.x - fix.x, mv.y + G.vy * fl, mv.z - fix.y);
        }
        mv.y += F.vy;
        let im = fxInMap(p);
        if (im > 0.0) {
          let Tv = fxMapL(p, 3.0);
          var tv = Tv.zw / max(Tv.x, 0.02) * 10.0;
          tv = tv / (1.0 + length(tv) / 14.0) * im;
          mv += vec3f(tv.x, 0.0, tv.y);
        }
      }
    }
    o.prev = frame.prevViewProjNJ * vec4f(w - mv * view.clip.z, 1.0);
  }
`;

export const FOAM_BODY = /* wgsl */ `
  {
    let k0 = ${LK(0)}; let k1 = ${LK(1)}; let k2 = ${LK(2)}; let k3 = ${LK(3)}; let k5 = ${LK(5)};
    let lay8 = ${LK(7)}.w;
    let ln = fxLn();
    let lim = select(0.1, 0.2, ln) * fraw;
    let ex = dx * max(1.0, lim / max(length(dx), 1e-5)); let ey = dy * max(1.0, lim / max(length(dy), 1e-5));
    let gx = windF(ex); let gy = windF(ey);
    let sc = k2.x;
    let qw = windF(p) - vec2f(0.9 * t, 0.0);
    let farF = smoothstep(1.0, 6.0, foot);
    let nearF = 1.0 - smoothstep(0.4, 1.6, foot);
    let M0 = fxS(qw, gx, gy, vec2f(330.0, 260.0), vec2f(0.13, 0.41));
    let M1 = fxS(qw, gx, gy, vec2f(110.0, 90.0) * sc, vec2f(0.57, 0.19));
    spread = (M0.g - 0.5) * 0.5 + (M1.g - 0.5) * 0.6;
    patchW = (M1 - 0.5) * 0.7;
    let lane = saturate(i.fx1.w);
    let inM = fxInMap(p);

    if (shore.x < 90.0) {
      let wide = mix(1.0, 1.8, smoothstep(200.0, 800.0, dist));
      let past = cB(p + shore.yz * 20.0).w / HSD;
      let push = smoothstep(-0.8, 1.4, max(hN, past * 0.9));
      let expo = 0.55 + 0.7 * shore.w;
      let reach = view.k[4].x * expo * wide * (0.75 + 0.5 * push) * clamp(0.85 + spread * 1.8, 0.35, 1.6);
      coast = (1.0 - smoothstep(0.1, 1.0, sd / max(reach, 1.0))) * (1.0 - smoothstep(60.0, 90.0, sd));
      var touch = 1.0 - smoothstep(0.5, 5.0 * wide * (0.8 + 0.5 * push), sd);
      if (shore.x < 25.0) {
        let z = textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0);
        let gap = select(1e4, max(linearDepth(z) - linearDepth(i.pos.z), 0.0), z > 0.0);
        touch = max(touch, (1.0 - smoothstep(0.3, 2.5 + 3.0 * push, gap)) * (1.0 - smoothstep(150.0, 500.0, dist)));
      }
      lip = touch * view.k[4].y;
      coast *= view.k[4].y;
    }
    let cragS = cragSurf(p, hN, spread, dist, t);
    coast = max(coast, cragS.x); lip = max(lip, cragS.y * 1.15);
    let foc8 = view.rings[15].x > 0.0;
    let cycF = saturate(Dd.w) * (1.0 - select(0.0, 0.85, foc8) * smoothstep(10.0, 40.0, sd));
    let rp = fxRp() > 0.5;
    var wnd = vec2f(0.0);
    var main8 = select(0.0, saturate(max(Dd.w, saturate(i.gd.w) * 0.8) * 1.3) * smoothstep(10.0, 40.0, sd) * 0.75, foc8);
    if (rp) {
      wnd = fxWander(qw);
      main8 = select(0.0, saturate(max(mix(Dd.w, Dm.w, 0.8), saturate(i.gd.w) * 0.8) * 1.3 + (M1.g - 0.5) * 0.5 * saturate(Dd.w * 3.0)) * smoothstep(10.0, 40.0, sd) * 0.75, foc8);
    }
    let off8 = 1.0 - 0.8 * max(i.fx0.z, i.fx2.x) * smoothstep(15.0, 30.0, sd);
    let surfA = max(coast * 0.5, cycF * 0.6) * k5.w * off8;

    let runF = select(vec2f(0.0), i.fx1.yz, ${XK()}.z > 0.0);
    let shK = ${XK()}.w; let soK = ${XK(1)}.x;
    var S1 = vec4f(0.5);
    if (!ln || surfA + Dd.x + Dd.y + main8 > 0.03) { S1 = fxS(qw + wnd * 0.8, gx, gy, select(vec2f(24.0, 20.0), vec2f(14.3, 24.0), rp && foc8) * sc, vec2f(0.21, 0.63)); }
    let laceC = 0.5 + (S1.r - 0.5) * 1.1;
    let torn = 0.5 + (M1.g * 0.6 + S1.g * 0.4 - 0.5) * 1.3;
    let soft = (0.08 + 0.25 * farF) * k3.w * (1.0 + 0.5 * soK);

    let hostK = k3.x * (1.0 - 0.7 * lane) * 0.5;
    let hostF = saturate((Dd.x - 0.2) * 1.4) * hostK * mix(0.55, 1.0, smoothstep(150.0, 400.0, dist));
    let hostR = saturate(Dd.y) * hostK * 0.7;
    var fresh = hostF;
    var wake = hostR;
    var amt = saturate(max(wake, surfA) * k0.z);
    if (shK > 0.0) { amt *= mix(1.0, mix(1.0, 0.35, smoothstep(15.0, 50.0, sd)), saturate(shK)); fresh *= mix(1.0, 0.4, saturate(shK) * smoothstep(15.0, 50.0, sd)); }
    let body = fxCut(torn, amt, 0.15);
    let cov = body * (0.3 + 0.5 * amt);
    var tau = fxThick(laceC, cov, soft) * (3.0 + 6.0 * amt * body);
    let roll = saturate(max(max(max(fresh, max(lip * 0.9, (cycF - 0.5) * 1.4) * k5.w * off8), main8), runF.x * 0.85) * k0.z);
    var rv = 0.5 + (S1.g * 0.3 + S1.b * 0.2 + S1.r * 0.5 - 0.5) * 1.3 ;
    if (rp && main8 > 0.01 && !(ln && fxSkip8())) {
      let S8 = fxS(qw + wnd * 1.6 + (M1.gb - 0.5) * 3.0, gx, gy, vec2f(18.0, 32.0) * sc, vec2f(0.4, 0.1));
      rv = mix(rv, 0.5 + (S8.a - 0.5) * 0.35 + (S8.r - 0.5) * 0.45 + (S1.r - 0.5) * 0.6 + (S8.g - 0.5) * 0.5, saturate(main8 * 3.0));
    } else if (main8 > 0.01) { let S8 = fxS(qw, gx, gy, vec2f(50.0, 22.0) * sc, vec2f(0.4, 0.1)); rv = mix(rv, 0.5 + (S8.a - 0.5) * 0.8 + (S1.r - 0.5) * 0.6 + (S8.g - 0.5) * 0.5, saturate(main8 * 3.0)); }
    tau = max(tau, fxThick(rv, roll * 1.1, soft * 2.0) * 14.0);
    tau = mix(tau, amt * 1.6 + roll * 5.0, farF * 0.8);
    var bump = (S1.b - 0.5) * 0.6;
    var plumeT = 0.0;

    let inv = 0.5 / ${LK(4)}.z;
    let uv = fxMapUV(p);
    let lod = max(log2(foot * inv * 1024.0), 0.0);
    let T = textureSampleLevel(fxMap, clp, uv, lod);
    let Tb = textureSampleLevel(fxMap, clp, uv, lod + 2.0);
    let Tw = textureSampleLevel(fxMap, clp, uv, lod + 4.0);
    let gain = k5.x * k0.z;
    var dm = mix(T.x, Tb.x, select(0.45, 0.6, ln)) * gain;
    var df = mix(T.y, Tb.y, select(0.25, 0.4, ln)) * gain;
    if (${XK()}.z > 0.0) { let o9 = -dot(p - vec2f(-27.5, -6.6), ACROSS); let k9 = smoothstep(50.0, 85.0, o9) * saturate(${XK()}.z); df = df * mix(1.0, 0.5 + 0.8 * saturate(runF.x * 1.5), k9) + runF.x * runF.x * 1.0; dm *= mix(1.0, 0.6 + 0.5 * fxTongue(o9), k9 * smoothstep(8.6, 9.8, t)); }
    var sheet = 0.0;
    if (shK > 0.0) {
      let big9 = (M0.g - 0.5) * 1.3 + (M1.g - 0.5) * 0.9 + (M0.a - 0.5) * 0.8;
      let near9 = exp(-sd / (30.0 * (0.7 + 0.6 * shore.w)));
      let open9 = 0.22 * smoothstep(0.55, 0.8, M0.b * 0.6 + M1.b * 0.4);
      let clear9 = 1.0 - 0.75 * saturate(i.fx0.z * 1.3 + i.gd.y) * smoothstep(10.0, 30.0, sd);
      sheet = smoothstep(0.22, 0.8, (near9 * 1.0 + open9) * clear9 + big9 * 0.6) * shK * mix(1.0, 0.6, smoothstep(7.5, 9.5, t));
      dm = dm * mix(1.0, mix(0.55, 1.0, saturate(sheet * 2.0 + runF.y * 2.0 + df)), saturate(shK)) + sheet * 0.55;
    }
    if (runF.y > 0.0) { dm += runF.y * 1.0 * smoothstep(0.3, 0.75, M1.g * 0.7 + M0.g * 0.3) * 1.5; }
    plumeT = (1.0 - exp(-Tw.x * gain * 1.5)) * inM;
    let wide8 = 1.0 - exp(-Tw.x * gain * 2.0);
    let face8 = max(i.fx0.z, 0.5 * i.fx2.x);
    if (dm + df > 0.02 || (lay8 > 0.0 && face8 + wide8 > 0.1)) {
      let D0 = fxDisp(uv);
      let e8 = 2.0;
      var Dx = vec2f(0.0); var Dz = vec2f(0.0);
      if (!ln) {
      Dx = (fxDisp(uv + vec2f(e8 * inv, 0.0)).xy - D0.xy) / e8;
      Dz = (fxDisp(uv + vec2f(0.0, e8 * inv)).xy - D0.xy) / e8; }
      let pm = p - WIND * 0.9 * t - D0.xy;
      let mx = ex - (Dx * ex.x + Dz * ex.y); let my = ey - (Dx * ey.x + Dz * ey.y);
      let cx8 = fxCF(mx); let cy8 = fxCF(my);
      let q8 = fxCF(pm);
      let amtT = dm / (1.0 + dm);
      let frA = df / (1.0 + df);
      let A0 = fxS(q8, cx8, cy8, select(vec2f(70.0, 40.0), vec2f(60.0, 48.0), rp) * sc, vec2f(0.4, 0.15));
      var wn8 = vec2f(0.0); var qf = q8; var qt = q8; var tx8 = cx8; var ty8 = cy8;
      let st = select(vec2f(1.2247, 0.8165), vec2f(1.0247, 0.9759), foc8); let sw8 = st * vec2f(1.1, 0.909);
      if (rp) { wn8 = fxWander(q8 + 17.0); qf = q8 + wn8 * 0.9 + (A0.g - 0.5) * vec2f(0.36, 0.84); qt = fxTurn(qf); tx8 = fxTurn(cx8); ty8 = fxTurn(cy8); }
      let A1 = fxS(qf, cx8, cy8, select(vec2f(28.0, 14.0), vec2f(20.0) * st, rp) * sc, vec2f(0.1, 0.3));
      var A2 = vec4f(0.5); var W2 = vec4f(0.0);
      if (nearF > 0.0) {
        A2 = mix(vec4f(0.5), fxS(qt, tx8, ty8, select(vec2f(11.0, 6.5), vec2f(8.5) * st, rp) * sc, vec2f(0.6, 0.8)), nearF);
        if (ln) { W2 = vec4f(A2.r - 0.5, A1.g - 0.5, A2.b - 0.5, 0.0) * 0.7 * nearF; } else { W2 = fxW(qf, cx8, cy8, select(vec2f(20.0, 10.0), vec2f(14.0) * sw8, rp) * sc, 0.3) * nearF; }
      }
      let W1 = fxW(qf, cx8, cy8, select(vec2f(50.0, 24.0), vec2f(35.0) * sw8, rp) * sc, 0.6);
      let old8 = smoothstep(0.5, 3.0, D0.z);
      let fib8 = (A1.a - 0.5) * 0.75 + (A2.a - 0.5) * 0.6 + W1.r * 0.5 + W2.r * 0.5;
      let wk8 = select(vec4f(0.55, 0.8, 0.12, 0.2), vec4f(0.5, 0.88, 0.14, 0.12), rp);
      let web8 = (A1.r - 0.5) * wk8.x + (A2.r - 0.5) * wk8.x + W1.r * wk8.y + W2.r * wk8.y;
      let fm8 = select(0.35 + 0.35 * old8, (0.27 + 0.3 * old8) * (0.65 + 0.7 * smoothstep(0.25, 0.75, A0.b)), rp);
      var v8 = 0.5 + mix(web8, fib8, fm8) * 1.4 + (A0.g - 0.5) * wk8.z + (A0.a - 0.5) * wk8.w + W2.r * 0.35;
      var lev = min(amtT * 1.1, 0.78);
      if (shK > 0.0) {
        let grp9 = (A0.g - 0.5) * 0.9 + (A0.b - 0.5) * 0.6 + (A1.g - 0.5) * 0.35;
        v8 = mix(v8, 0.5 + mix(web8, fib8, fm8) * 0.95 + grp9 * 0.55 + W2.r * 0.15, saturate(shK));
        lev = mix(lev, min(amtT * 1.2, 0.85), saturate(shK));
      }
      var tt = fxThick(v8, lev, soft * 1.5) * (2.6 + 6.0 * amtT) + 0.25 * smoothstep(0.5, 0.95, amtT + (v8 - 0.5) * 0.6);
      if (shK > 0.0) { tt += 0.4 * saturate(sheet) * smoothstep(0.3, 0.7, v8 + 0.4 * (amtT - 0.4)); }
      let vr = 0.5 + (A1.b - 0.5) * 0.25 + W1.b * 0.5 + mix(web8, fib8, select(0.4, 0.3, rp)) * 0.9 + (A0.g - 0.5) * 0.3;
      tt += fxThick(vr, saturate(frA * 1.2), soft * 2.0) * (5.0 + 6.0 * frA);
      var zone9 = 1.0;
      if (ln) { zone9 = saturate(i.fx0.z + 0.4 * i.fx2.x + wide8 * 0.9) * fxCut(A0.g + select((A0.a - 0.5) * 0.4, (A1.b - 0.5) * 0.8, rp), 0.55, 0.25); }
      if (lay8 > 0.0 && zone9 > 0.03) {
        let qs = qf + wn8.yx * 0.8 + vec2f(1.5 * t, (A0.g - 0.5) * 6.0 + (M1.g - 0.5) * 6.0);
        let F1 = fxS(qs, cx8, cy8, select(vec2f(36.0, 11.0), vec2f(16.0, 17.0), rp) * sc, vec2f(0.2, 0.7));
        var F2 = vec4f(W1.r * 0.8 + (F1.g - 0.5) * 0.4, F1.b - 0.5, 0.0, 0.0);
        if (!ln) { F2 = fxW(qs, cx8, cy8, select(vec2f(50.0, 18.0), vec2f(27.0, 24.0), rp) * sc, 0.7); }
        let vs8 = 0.5 + select((F1.a - 0.5) * 0.8 + (A2.a - 0.5) * 0.4, (F1.a - 0.5) * 0.4 + (F1.r - 0.5) * 0.5 + (A2.r - 0.5) * 0.35, rp) + F2.r * 0.9 + F2.g * 0.3 + W2.r * 0.75;
        let steep8 = select(0.0, 0.4 * smoothstep(0.25, 0.6, length(B.xy)), rp);
        let zone8 = saturate(i.fx0.z * (1.0 - steep8) + 0.4 * i.fx2.x + wide8 * 0.9) * fxCut(A0.g + select((A0.a - 0.5) * 0.4, (A1.b - 0.5) * 0.8, rp), 0.55, 0.25);
        let st8 = fxThick(vs8, (0.2 + 0.25 * saturate(amtT + wide8 * 0.5)) * zone8 * k1.w, soft * select(1.0, 1.3, rp));
        tt = max(tt, min(st8 * (5.0 + 3.0 * amtT), 3.0) * lay8 * (1.0 - 0.7 * farF));
      }
      tt = mix(tt, amtT * 3.0 + frA * 6.0, farF * 0.7);
      tau = max(tau, tt * inM);
      let fr9 = saturate(Tb.y * gain * 2.0 / (1.0 + Tb.y * gain * 2.0) * 1.3);
      let o8 = Lh * inv * (1.5 + 1.5 * foot);
      let Tc = Tb; var Tl = Tw; if (!ln) { Tl = textureSampleLevel(fxMap, clp, uv + o8 * 2.0, lod + 2.0); }
      let tb = clamp((Tc.x - Tl.x) / (Tc.x + Tl.x + 0.5 / gain) * 2.0 + ((A1.b - 0.5) * 0.5 + W1.b * 0.8 + (select(A1.a, A1.r, rp) - 0.5) * 0.5 + (A2.r - 0.5) * 0.7) * (0.5 + fr9), -1.0, 1.0);
      bump = mix(bump, tb, inM * saturate(tt));
      fresh = max(fresh, fr9 * inM);
      wake = max(wake, (1.0 - exp(-Tb.x * gain)) * inM);
      fcore = fr9 * inM;
    }
    alpha = saturate(fxSlab(tau) * 1.1);
    if (${STK(1)}.z > 0.0 && i.fx2.z > 0.01 && fxSince() > 0.0) {
      let D5 = fxDisp(uv);
      let q5 = fxCF(p - WIND * 0.9 * t - D5.xy) - vec2f(fxSince(), 0.0);
      let cx5 = fxCF(ex); let cy5 = fxCF(ey);
      let B5 = fxS(q5, cx5, cy5, vec2f(64.0, 40.0) * sc, vec2f(0.71, 0.33));
      let C5 = fxS(q5 + (B5.gb - 0.5) * 3.0, cx5, cy5, vec2f(26.0, 15.0) * sc, vec2f(0.23, 0.57));
      let W5 = fxW(q5, cx5, cy5, vec2f(44.0, 24.0) * sc, 0.45);
      let v5 = 0.5 + ((B5.g - 0.5) * 0.6 + (B5.a - 0.5) * 0.3 + (C5.g - 0.5) * 0.4 + (C5.r - 0.5) * 0.45 + W5.r * 0.6) * 1.5;
      let m5 = i.fx2.z * k0.z;
      let c5 = min(m5 * 0.9, 0.85);
      let core5 = fxCut(v5, c5, 0.12 + 0.2 * farF);
      let veil5 = fxCut(v5, min(c5 * 1.5, 0.95), 0.2 + 0.2 * farF);
      let t5 = core5 * (3.0 + 8.0 * saturate((v5 - (1.0 - c5)) * 2.5 + m5 * 0.5)) + veil5 * 0.8 * saturate(m5 * 2.0);
      tau = max(tau, t5 * inM);
      alpha = saturate(fxSlab(tau) * 1.1);
      bump = mix(bump, clamp((C5.b - 0.5) * 1.2 + W5.b * 0.8 + (B5.b - 0.5) * 0.6, -1.0, 1.0), saturate(t5 * 0.5) * inM);
      fresh = max(fresh, core5 * saturate(m5 * 1.2) * 0.4 * inM);
      wake = max(wake, saturate(m5) * inM);
    }
    thick = saturate(tau / 6.0);
    fcore = max(fcore, thick * 0.6);
    fh = bump * 0.5;
    fmot = (S1.g - 0.5) * 0.6;
    rel = clamp(1.0 + bump * 0.8 * k2.y * saturate(thick * 1.5), 0.55, 1.45);
    cap = fresh; rest = max(wake, surfA); Fm = max(max(amt, roll), wake);
    fxFresh = saturate(fresh);
    fxPlume = mix(max(i.fx1.x, Dd.z * 0.5 * (1.0 - 0.6 * lane)) * (0.4 + 1.2 * M1.g), plumeT, inM);
  }
`;

export const WATER_EDITS = [
  [
    '  mid *= 1.0 - 0.35 * fgK; fine *= 1.0 + 0.1 * fgK;',
    `  mid *= 1.0 - 0.35 * fgK; fine *= 1.0 + 0.1 * fgK;
  let lay9 = ${LK(7)}.w * select(1.0 - smoothstep(250.0, 600.0, dist), 1.0 - smoothstep(220.0, 380.0, dist), fxLn()) * i.fx2.y;
  var chop9 = vec2f(0.0);
  if (lay9 > 0.0) {
    let fc9 = max(i.fx0.z, i.fx2.x * 0.7);
    let on9 = (0.35 + 0.9 * fc9) * (1.0 - 0.1 * fxRp());
    let bc9 = bendC * mix(0.3, 0.8, fxRp());
    //
    let d9 = fxDir(); let x9 = vec2f(-d9.y, d9.x);
    let un9 = 1.0 + 0.5 * abs(dot(B.xy, d9));
    let pc9 = vec2f(dot(p + bc9, d9) - 2.0 * t, dot(p + bc9, x9));
    let ux9 = vec2f(dot(fx_, d9) * un9, dot(fx_, x9)); let uy9 = vec2f(dot(fy_, d9) * un9, dot(fy_, x9));
    var c9: vec2f;
    if (fxLn()) { c9 = (fxChopL(pc9, ux9, uy9, 1, 0.5, 0.4, 0.1) * 1.3 + fxChopL(pc9, ux9, uy9, 2, -0.7, 0.9, 0.4) * 1.75) * on9 * lay9; }
    else { c9 = (fxChopL(pc9, ux9, uy9, 1, 0.5, 0.4, 0.1) * 1.2 + fxChopL(pc9, ux9, uy9, 2, -0.7, 0.9, 0.4) * 1.5 + fxChopL(pc9, ux9, uy9, 3, 0.9, 1.8, 0.2) * 1.0) * on9 * lay9; }
    chop9 = d9 * c9.x + x9 * c9.y;
    let keep9 = 1.0 - 0.4 * fc9 * saturate(lay9);
    mid = mid * keep9 + chop9 * 0.75; fine = fine * keep9 + chop9 * 0.35;
  }
  if (${LK(0)}.y > 0.0) { mid *= mix(1.0, ${LK(3)}.z, ${LK(0)}.y); fine *= mix(1.0, ${LK(3)}.z, ${LK(0)}.y); }`,
  ],
  [
    '  let chopL = clamp(1.0 + view.k[1].z * frame.ev4.y * (1.0 - 0.35 * fgK) * dot(-chopS, cdir), max(0.3, 1.0 - 0.4 * frame.ev4.y), 1.0 + 0.55 * frame.ev4.y);',
    `  var chopL = clamp(1.0 + view.k[1].z * frame.ev4.y * (1.0 - 0.35 * fgK) * dot(-chopS, cdir), max(0.3, 1.0 - 0.4 * frame.ev4.y), 1.0 + 0.55 * frame.ev4.y);
  if (lay9 > 0.0) { chopL = mix(chopL, clamp(exp2(2.2 * dot(-chopS, normalize(Lh + 0.8 * Vh))), 0.6, 1.9), saturate(lay9)); }`,
  ],
  [
    '  if (frame.ev8.x > 0.5) { wb = max(mix(vec3f(luminance(wb)), wb * evSeaTint() * vec3f(0.9, 1.04, 1.05), frame.ev4.w), vec3f(0.0)); }',
    `  if (frame.ev8.x > 0.5) { wb = max(mix(vec3f(luminance(wb)), wb * evSeaTint() * vec3f(0.9, 1.04, 1.05), frame.ev4.w), vec3f(0.0)); }
  var fxGlow = vec3f(0.0);
  if (${LK(0)}.y > 0.0) {
    let kw = ${LK(0)}.y; let k1 = ${LK(1)};
    //
    let mu9 = fxT[${M_I}].x; let sat9 = max(1.0 - 0.4 * mu9, 0.0); let gl9 = max(1.0 - 0.4 * mu9, 0.0);
    let aw = vec3f(0.24, 0.08, max(0.15 - 0.06 * mu9, 0.08)); let bbw = vec3f(0.010, 0.011, 0.012);
    let faceW = max(i.fx0.z, 0.6 * saturate(length(big) * 2.5 - 0.4));
    //
    let Rd = 0.33 * bbw / (aw + bbw);
    let hue = Rd / luminance(Rd);
    let deep = wb * mix(vec3f(1.0), mix(vec3f(1.0), hue, (0.35 - 0.04 * fxRp()) * sat9) * 1.0, k1.x) * mix(1.0, 0.85, i.fx0.z);
    //
    let thinW = max(i.fx0.w * i.fx0.w, 0.3 * saturate(i.info.y * 0.5 + hN * 0.25 - 0.2) * saturate(length(big) * 2.5 - 0.3));
    let path = mix(14.0, 3.0, thinW);
    let bgw = 0.6;
    let Tr8 = exp(-(aw + 0.15 * bgw) * path) * (1.0 - exp(-bgw * path));
    let thruL = amb + sunC * (0.05 + 0.4 * min(phaseHG(cs, 0.6), 1.0)) * view.t2.x;
    fxGlow = mix(vec3f(luminance(Tr8)), Tr8, (0.5 - 0.07 * fxRp()) * gl9) * thruL * 0.16 * thinW * (0.5 + 0.5 * sideV) * k1.y * mix(1.0, chopL, 0.5);
    //
    let plW = saturate(fxPlume);
    let Rp = aeratedR(1.0 + 5.0 * plW, 1.5 + 1.5 * plW);
    let plumeW = mix(vec3f(luminance(Rp)), Rp, (0.5 - 0.07 * fxRp()) * gl9) * Ein * 0.10 * plW * ${LK(3)}.y * chopL;
    wb = mix(wb, deep + fxGlow + plumeW, kw);
    fxGlow *= kw;
  }`,
  ],
  [
    '  let Fg = clamp(Fm2, 0.0, 0.85) * mix(1.0, 0.6 + 0.5 * saturate(i.info.x / 8.0), faceG) * (1.0 - 0.4 * lipG);',
    `  var Fg = clamp(Fm2, 0.0, 0.85) * mix(1.0, 0.6 + 0.5 * saturate(i.info.x / 8.0), faceG) * (1.0 - 0.4 * lipG);
  if (${LK(0)}.y > 0.0) {
    //
    let sigW = sqrt(0.5 * (0.003 + 0.00512 * 20.0));
    let Fr = fres(max(mu, 0.03), sigW);
    let Fm8 = mix(Fg, clamp(Fr * view.k[7].w, 0.0, 0.85), 0.5) * ${LK(1)}.z;
    Fg = mix(Fg, mix(Fm8, Fg, smoothstep(200.0, 800.0, dist)) * (1.0 - 0.3 * i.fx0.w) * (1.0 - 0.2 * i.fx0.z), ${LK(0)}.y);
  }`,
  ],
  [
    '  // ---- foam light\n  var col = water;\n  if (alpha > 0.0) {',
    `  alpha *= i.fx2.w;
  // ---- foam light
  var col = water;
  let fxL = fxMix * ${LK(5)}.z;
  if (alpha > 0.0 && fxL < 0.999) {`,
  ],
  [
    '    col = mix(water, foamKnee(fc * frame.ev3.z, dist), alpha);\n  }',
    `    col = mix(water, foamKnee(fc * frame.ev3.z, dist), alpha);
  }
  if (alpha > 0.0 && fxL > 0.0) {
    let fs_ = big * 1.3 + mid * 0.8 + fine * 0.3;
    let Nf = normalize(vec3f(-fs_.x, 1, -fs_.y));
    let dense = saturate(0.2 + thick * 0.9);
    let sh8 = mix(0.3, 1.0, shadow * mix(0.25, 1.0, waveVis)) * view.k[11].x * view.t3.w;
    var fc = aeroLight(i.w, Nf, V, 0.5 + 0.5 * dense, (1.0 + 0.15 * back9) * mix(0.8, 1.08, saturate((ao - 0.6) * 1.6)), sh8);
    //
    let form = clamp(1.0 + 1.2 * dot(-big, normalize(Lh + 0.5 * Vh)) + 0.1 * clamp(hN, -1.5, 1.5), 0.6, 1.4);
    fc *= form * mix(1.0, rel, 0.6 + 0.4 * waveVis) * mix(1.0, chopL, 0.6 * (1.0 - 0.4 * thick));
    //
    fc *= mix(0.75, 1.05, saturate(dense * 0.45 + fxFresh * 0.7)) * view.t1.x * ${LK(0)}.w;
    if (${XK(1)}.x > 0.0) { fc *= mix(1.0, 0.93 * clamp(1.0 + 0.9 * dot(-big, normalize(Lh + 0.5 * Vh)), 0.75, 1.2), saturate(${XK(1)}.x) * thick); }
    fc *= mix(vec3f(0.86, 0.94, 0.96), vec3f(1.0), smoothstep(0.2, 0.9, dense));
    fc += (trans + fxGlow) * 0.3 * (1.0 - thick);
    //
    let Tr9 = 1.0 - alpha;
    col = mix(col, water * Tr9 * mix(1.0, Tr9, 0.5) + foamKnee(fc * frame.ev3.z, dist) * alpha, fxL);
  }`,
  ],
  [
    '  var o: SceneOut; o.color = vec4f(col, 1.0);',
    `  if (${LK(2)}.w > 0.5) { col = vec3f(i.fx0.x, i.fx0.y, i.fx0.z) * 0.5 + vec3f(saturate(i.info.x / 10.0)) * 0.2; if (${LK(2)}.w > 1.5) { col = vec3f(alpha, fxFresh, fxInMap(p) * 0.2) * 0.5; } }
  //
  let react8 = select(select(1.0, 8.0, fxT[${FS_I}].x > 0.0 && dist > 450.0), 200.0, fxT[0].w > 0.0 && dist < ${LK(2)}.z);
  var o: SceneOut; o.color = vec4f(col, react8);`,
  ],
];
