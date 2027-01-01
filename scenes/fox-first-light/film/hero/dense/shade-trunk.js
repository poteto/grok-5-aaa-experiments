export const FN = `
fn trK(o: f32) -> f32 { return max(1.0 + o, 0.0); }
struct TrSurf { alb: vec3f, tn: vec2f, h: f32, cav: f32, rough: f32, layer: i32, depth: f32, snow: f32, frost: f32, pale: f32, cm: f32 };
// The living-bark look of gWood, with the crust placed by the modeled plates.
fn trWood(uv: vec2f, gx: vec2f, gy: vec2f, base: vec3f, x: vec4f, e: vec4f, b: vec4f, c: vec4f, ng: vec3f, w: f32, scars: vec4f, warm: f32, lead: f32, spread: f32) -> TrSurf {
  var o: TrSurf;
  let hag = b.y * 2.0; let damp = b.z; let girth = c.x; let z1 = c.y; let z2 = c.z;
  let gl = gT(uv, 6, gx, gy); let gf = gT(uv + vec2f(0.31, 0.57), 7, gx, gy);
  let yg = x.w; let old = 1.0 - yg; let lich = e.y;
  let pa = gT(uv, 0, gx, gy); let pn = gT(uv, 1, gx, gy);
  let pc0 = pa.rgb * pa.rgb / vec3f(0.554, 0.529, 0.502);
  // where geometry leads, the broad painted marks give way and the dark lenticels stay
  let pm = gL(uv, 0, 4.0).rgb; let pcm = pm * pm / vec3f(0.554, 0.529, 0.502);
  let fine = clamp(pc0 / max(pcm, vec3f(0.2)), vec3f(0.06), vec3f(1.3));
  let pc = mix(pc0, pow(fine, vec3f(1.5)) * mix(vec3f(0.95), pcm, 0.5), lead * 0.65);
  var pap = base * pc * 0.97;
  let pl = dot(pc, vec3f(0.3, 0.6, 0.1));
  let pk = saturate(hwU.l.x) * old;
  let chalk = mix(base, vec3f(0.80, 0.78, 0.75), 0.75);
  let mark = pow(clamp(pc, vec3f(0.02), vec3f(1.3)), vec3f(1.0 + 0.5 * hwU.l.w));
  pap = mix(pap, chalk * mark * mix(vec3f(1.0), vec3f(0.86, 0.82, 0.78), smoothstep(0.35, 0.8, z2) * (0.4 + 0.6 * girth)), pk);
  pap = mix(pap, vec3f(0.07, 0.064, 0.06), saturate(scars.r * (0.5 + e.w)) * 0.7 * step(0.01, e.w) * (1.0 - 0.8 * lead));
  // inner bark where a sheet has lifted away
  pap = mix(pap, pap * vec3f(0.88, 0.70, 0.57), warm);
  o.alb = mix(pap, base * (0.75 + 0.5 * pa.a) + vec3f(0.05, 0.04, 0.03) * (1.0 - saturate(pl)), yg);
  o.tn = (pn.xy * 2.0 - 1.0) * 1.3 * (1.0 - 0.35 * lead); o.h = pa.a; o.cav = mix(1.0, pn.z, 0.8 * (1.0 - 0.5 * lead)); o.rough = 0.5; o.layer = 0; o.depth = 0.008;
  let cn = gT(uv, 3, gx, gy);
  let footH = hwU.l.z * (0.6 + 0.8 * z1) * (0.8 + 0.7 * girth);
  let climb = 1.0 - smoothstep(footH * 0.5, footH * 2.6, hag);
  let foot = 1.0 - smoothstep(footH * 0.4, footH * 1.1, hag);
  let cx = mix(x.x, min(x.x, mix((0.2 + 0.1 * girth) * climb, 1.0, foot)), pk) * (1.0 - lead);
  let ce0 = pow(cx, 0.6) * 1.25 - 0.1 - cn.a;
  let cm0 = select(select(smoothstep(-w, w, ce0), 1.0, cx >= 0.995), 0.0, cx <= 0.004);
  // modeled tears follow their own mask, softened with distance so that levels agree
  let mc = e.x;
  let ce1 = (mc - 0.5 + spread) * 2.0 + (0.5 - cn.a) * 0.25 * (1.0 - smoothstep(0.04, 0.12, w));
  let w1 = 0.1 + w * 2.5;
  let cm1 = select(smoothstep(-w1, w1, ce1), 0.0, mc <= 0.004) * smoothstep(-0.6, -0.35, spread);
  let cm = max(cm0, cm1);
  let halo = max(saturate(1.0 - abs(ce0 + 0.07) / 0.1) * step(0.004, cx), saturate(1.0 - abs(ce1 + 0.1) / 0.14) * step(0.004, mc)) * (1.0 - cm);
  o.alb *= mix(vec3f(1.0), vec3f(0.74, 0.69, 0.65), halo);
  o.alb *= mix(vec3f(1.0), vec3f(0.55, 0.51, 0.48), smoothstep(0.2, 0.7, cx) * (1.0 - 0.6 * pk));
  let mod_ = cm1;
  if (cm > 0.0) {
    let ca = gT(uv, 2, gx, gy);
    var cc = ca.rgb * ca.rgb * (0.17 / 0.054) * hwU.j.y * (hwU.d.w / 1.2);
    cc *= mix(vec3f(0.92, 0.95, 1.0), vec3f(1.1, 1.0, 0.9), z1) * (0.85 + 0.3 * z2);
    // on modeled plates the faces are flatter and the steps carry the contrast
    let hh = mix(ca.a, 0.55 + (ca.a - 0.5) * 0.4, mod_);
    let body = vec3f(0.30, 0.265, 0.23) * (0.25 + 1.25 * smoothstep(0.15, 0.85, hh)) * (0.85 + 0.3 * z2);
    cc = mix(cc, mix(cc, body, 0.65), pk);
    // warm grey-brown inner bark in the modeled tears
    cc = mix(cc, mix(cc, body * vec3f(1.2, 1.06, 0.95), 0.6), mod_);
    o.alb = mix(o.alb, cc, cm); o.tn = mix(o.tn, (cn.xy * 2.0 - 1.0) * mix(1.0, 0.4, mod_), cm); o.cav = mix(o.cav, mix(cn.z, 1.0, 0.7 * mod_), cm); o.rough = mix(o.rough, 0.92, cm);
    if (cm > 0.5) { o.h = hh; o.layer = 2; o.depth = 0.045 * mix(1.0, 0.2, mod_); }
  }
  var lsm = 0.0;
  if (x.y >= 0.004) {
    let wa = gT(uv, 4, gx, gy); let wn = gT(uv, 5, gx, gy);
    let le = x.y * 1.2 - 0.1 - (0.65 * (1.0 - wn.a) + 0.35 * (1.0 - gl.a));
    lsm = select(smoothstep(-w, w, le), 1.0, x.y >= 0.995);
    let rim = saturate(1.0 - abs(le + 0.04) / (0.05 + w));
    o.alb *= 1.0 - 0.4 * rim;
    let wc = wa.rgb * wa.rgb * (0.24 / 0.14) * hwU.j.z * mix(1.0, 0.5 + 0.5 * smoothstep(0.0, 0.12, le), step(x.y, 0.99));
    o.alb = mix(o.alb, wc, lsm); o.tn = mix(o.tn, wn.xy * 2.0 - 1.0, lsm); o.cav = mix(o.cav, wn.z, lsm); o.rough = mix(o.rough, 0.85, lsm);
    if (lsm > 0.5) { o.h = wa.a; o.layer = 4; o.depth = 0.025; }
  }
  o.cm = cm;
  o.cav = mix(o.cav, 1.0, 0.5 * pk * (1.0 - max(cm, lsm)));
  o.pale = pk * (1.0 - 0.25 * max(cm, lsm));
  let wet = saturate((1.0 - smoothstep(0.0, 0.25, hag + (z2 - 0.5) * 0.2)) * hwU.k.w);
  o.alb *= mix(vec3f(1.0), vec3f(0.8, 0.76, 0.72), wet * (0.4 + 0.6 * cm));
  o.rough = mix(o.rough, 0.55, wet * 0.5);
  let lw = mix(0.12, 0.5, cm * (1.0 - 0.5 * mod_)) * (1.0 - 0.6 * lsm) * (1.0 - 0.7 * yg);
  let la = lich * lw * (0.45 + 0.9 * damp) * hwU.i.z * (0.55 + 0.9 * o.h * cm + 0.45 * (1.0 - cm));
  let lm = gGrow(gl.r, la, w * 0.6);
  let edgeL = saturate(1.0 - (gl.r - (1.0 - saturate(la))) * 8.0);
  var lc = mix(vec3f(0.24, 0.27, 0.21), vec3f(0.40, 0.42, 0.36), smoothstep(0.2, 0.6, gl.b));
  lc = mix(lc, vec3f(0.42, 0.38, 0.20), smoothstep(0.82, 0.9, gl.b) * 0.7);
  lc *= (0.6 + 0.7 * gl.g) * (1.0 + 0.25 * edgeL);
  let ma = (damp * (1.0 - smoothstep(0.1, 0.7, hag)) * 0.3) * cm * hwU.i.z * (0.4 + 0.8 * z1);
  let mm = gGrow(gl.a, ma, w);
  o.alb = mix(o.alb, mix(vec3f(0.07, 0.085, 0.035), vec3f(0.16, 0.17, 0.07), gf.g * 0.5 + gl.g * 0.5), mm * 0.85);
  o.alb = mix(o.alb, lc, lm * 0.9);
  o.rough = mix(o.rough, 0.95, max(lm, mm));
  o.tn *= 1.0 - 0.4 * mm;
  let ledge = smoothstep(0.3, 0.7, ng.y) * (0.1 + 0.4 * z1) * (1.0 - mod_) * (1.0 - saturate(abs(b.w - 0.5) * 20.0));
  let sa = ledge * (1.0 - lead) * hwU.j.w;
  o.snow = gGrow(mix(gf.a, 0.5 * gf.a + 0.5 * (1.0 - o.h), 0.5 * cm), sa, 0.04 + w);
  o.snow = max(o.snow, 0.9 * smoothstep(0.15, 0.85, x.z + spread * 0.5 * step(0.05, x.z) + (gf.a - 0.5) * 0.45 * smoothstep(0.05, 0.4, x.z)) * step(0.01, x.z) * step(0.001, lead));
  let fa = (0.04 + 0.16 * damp + 0.12 * (1.0 - smoothstep(0.0, 0.6, hag))) * (0.3 + 1.0 * z2) * (0.3 + 1.0 * o.h) * hwU.i.w;
  o.frost = gGrow(gf.r, fa, 0.05 + w) * (0.35 + 0.65 * gf.g) * (1.0 - o.snow) * mix(1.0, 0.5, mod_);
  return o;
}
`;
export const BODY = `
  if (i.gu.x > 400.0 && hwU.lx.z > 0.5 && gk > 0.0) {
    let trS = trK(hwU.ly.y); let trR = trK(hwU.ly.z) * trS; let trT = trK(hwU.ly.w) * trS;
    let trL = i.gb.w * 2.0 - 1.0;
    let trF = 1.0 - 0.5 * smoothstep(0.012, 0.03, max(length(wx), length(wy)));
    if (mat == 0) {
      let trN = i.gb.x * 2.0 - 1.0;
      let gfoot = max(length(ux), length(uy)) * 1024.0; let glod = log2(max(gfoot, 1.0));
      let gw = 0.025 + 0.12 * smoothstep(1.5, 5.0, glod);
      let trD = abs(i.t.w); let trG = saturate((trD - 0.2) * 2.5 * trS);
      let trSp = clamp((trT - 1.0) * 0.35, -0.6, 0.3) - 0.3 * saturate(1.0 - trT * 2.0);
      let G = trWood(i.gu, ux, uy, i.c.rgb, i.x, i.e, i.gb, i.gc, ng, gw, hwA(i.uv, 3, gx, gy), saturate((trD - 0.6) * 2.5) * saturate(trS), trG, trSp);
      gPale = G.pale;
      alb = min(G.alb * hwU.a.w * mix(1.0, G.cav, 0.6), vec3f(0.9));
      ao = i.c.a * mix(1.0, G.cav, 0.8);
      rough = G.rough; snow = G.snow; gFrost = G.frost;
      let tn = G.tn * hwU.i.y * hwU.c.x * (1.0 - 0.8 * snow);
      n = normalize(ng + T * tn.x + B * tn.y);
      let near = 1.0 - smoothstep(3.0, 5.5, glod);
      vis = 1.0;
      if (near > 0.0 && hwU.c.y > 0.0 && dot(ng, L) > -0.1) {
        let lt = vec3f(dot(L, T), dot(L, B), dot(L, ng));
        vis = mix(1.0, gSelf(i.gu, G.layer, G.h, lt, G.depth * hwU.i.y, max(glod, 1.0), ignT(i.pos.xy)), hwU.c.y * near * (1.0 - snow) * (1.0 - 0.5 * trG));
      }
      let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8));
      gShade = clamp(1.0 + hwU.k.x * (dot(n, kd) - dot(ng, kd)), 0.45, 1.8) * mix(1.0, 0.8 + 0.4 * G.h, saturate(hwU.k.x) * select(0.3, 1.0, G.layer > 0));
      let trC = saturate(trS);
      alb = alb * exp2(clamp(trN * 0.8 * trR * trF, -1.2, 0.9));
      // the flank turned to the sun keeps its warm light
      let nh0 = normalize(vec3f(ng.x, 0.0, ng.z) + 1e-5); let lh0 = normalize(vec3f(L.x, 0.0, L.z) + 1e-5);
      let toSun = smoothstep(-0.5, 0.4, dot(nh0, lh0));
      let trLv = select(trL * (1.0 - 0.3 * toSun), trL * (1.0 - 0.4 * toSun), trL > 0.0);
      gShade *= exp2(clamp(trLv * 1.2 * trR * trF, -1.3, 1.1));
      alb = mix(alb, vec3f(0.78, 0.82, 0.88), gFrost * 0.5);
      alb = mix(alb, HW_SNOW * hwU.c.z, snow);
      rough = mix(rough, 0.6, snow); f0 = mix(0.04, 0.018, snow);
      cls = select(FL_BARK, FL_SNOW, snow > 0.5);
      let sh = i.gc.w * hwU.lx.y * trC; vis *= 1.0 - sh; gShade *= 1.0 - 0.1 * sh;
      // warm rim along the sunlit edge, and light off the snow onto lodged snow
      let rimK = toSun * (1.0 - saturate(dot(ng, V))) * trG;
      let snK = snow * trG;
      if (rimK + snK > 0.01) {
        let E = flSunColor() / PI;
        gThrough += alb * E * vec3f(1.0, 0.85, 0.7) * (rimK * rimK * 0.05 * flSunVisCheap(wp + L * 0.6 + vec3f(0.0, 0.1, 0.0)));
        gThrough += alb * (flAmbient(wp, vec3f(0.0, 1.0, 0.0), 1.0) * 0.3 + E * 0.04) * snK * gShade;
      }
    } else if (mat == 5) {
      gShade = gShade * exp2(clamp(trL * 0.8 * trR, -0.8, 0.7)) * mix(1.0, i.gb.z, saturate(trR));
      alb = mix(alb, min(i.c.rgb * hwU.a.w, vec3f(0.9)), (0.3 + 0.2 * i.x.x) * saturate(trS));
      trans = max(trans, 0.25 * saturate(trS));
    }
  }
`;
