const KN = [
  'foam',
  'churn',
  'bub',
  'light',
  'soft',
  'scale',
  'thread',
  'contrast',
  'deep',
  'warp',
  'debug',
  'refl',
  'tgain',
  'tcap',
  'tfresh',
  'twisp',
  'tplume',
  'thole',
  'twarp',
  'tkeep',
  'tthick',
  'tlight',
  'tveil',
  'tfib',
  'tscale',
  'tdet',
  'tx1',
  'chop',
  'lace',
  'pale',
  'reach',
  'clear',
];
const FN = /*wgsl*/ `
${KN.map((k, i) => `fn pr_${k}() -> f32 { return textureLoad(wField, vec2i(${i >> 2}, 0), 9, 0)[${i & 3}]; }`).join('\n')}
var<private> pgx: vec2f; var<private> pgy: vec2f; var<private> pqx: vec2f; var<private> pqy: vec2f;
fn pgL(q: vec2f, l: i32, w: f32, sec: f32, rate: f32) -> vec4f {
  let s = vec2f(1.0 / w, 1.0 / sec);
  return textureSampleGrad(wDet, wAniso, vec2f(q.x * s.x, (q.y - frameTime() * rate) * s.y), l, pgx * s, pgy * s);
}

fn pgFlow(q: vec2f, v: vec2f, len: f32, jit: f32, l: i32, size: vec2f, c: vec4f, seed: f32) -> vec4f {
  let x = frameTime() / len + jit + 64.0; let y = x + 0.5; let p0 = fract(x); let p1 = fract(y);
  var w = 1.0 - abs(2.0 * p0 - 1.0); w = w * w * (3.0 - 2.0 * w);
  let s = 1.0 / size;
  let a = textureSampleGrad(wDet, wAniso, (q - v * ((p0 - 0.5) * len)) * s + wH2(vec2f(floor(x) % 499.0, seed)), l, pqx * s, pqy * s);
  let b = textureSampleGrad(wDet, wAniso, (q - v * ((p1 - 0.5) * len)) * s + wH2(vec2f(floor(y) % 499.0, seed + 3.3)), l, pqx * s, pqy * s);
  return c + (mix(b, a, w) - c) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}

fn pgThick(v: f32, c: f32, w: f32) -> f32 { let x = max(v - (1.0 - c) + w, 0.0); return x * x / (x + w) * smoothstep(0.0, 0.1, c); }
fn pgSlab(tau: f32) -> f32 { let k = 0.8 * max(tau, 0.0); return k / (1.0 + k); }

var<private> pgClr: f32; var<private> pgChop: f32; var<private> pgChopH: f32;
var<private> pgT: vec4f; var<private> pgU: vec2f; var<private> pgS2: vec2f;
fn pgMap(uv: vec2f) -> vec4f {
  let dim = vec2f(textureDimensions(wField)); let U = dim.x - 2.0; let SH = floor(dim.y / 2.0);
  let c = clamp(uv, vec2f(0.0), vec2f(1.0)) * vec2f(2.0 * U, SH - 2.0);
  let s = select(0.0, 1.0, c.x >= U);
  return textureSampleLevel(wField, sLin, vec2f(c.x - s * U + 1.0, c.y + s * SH + 1.0) / dim, 10, 0.0);
}
fn pgCut(v: f32, c: f32, w: f32) -> f32 { return smoothstep(1.0 - c - w, 1.0 - c + w, v) * smoothstep(0.0, 0.08, c); }

fn pgHoles(q: vec2f, cell: f32, grow: f32, sd: f32) -> f32 {
  let g = q / cell; let b = floor(g); var o = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b + vec2f(f32(i), f32(j));
    let h = wH2(c + sd); let h2 = wH2(c + sd + 17.3);
    let r = (0.1 + 0.42 * h2.x * h2.x) * grow * step(0.4, h2.y);
    let d = length((g - (c + 0.2 + 0.6 * h)) * vec2f(1.0, 0.8));
    o = max(o, (1.0 - smoothstep(r * 0.4, r + 0.12, d)) * step(0.02, r));
  } }
  return o * step(0.01, grow);
}

fn pgWeb(q: vec2f, cell: f32, sd: f32) -> vec2f {
  let g = q / cell; let b = floor(g); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b + vec2f(f32(i), f32(j));
    let h = wH2(c + sd);
    let d = length(g - (c + 0.1 + 0.8 * h));
    if (d < d1) { d2 = d1; d1 = d; id = fract(h.x * 7.31 + h.y * 3.17); } else if (d < d2) { d2 = d; }
  } }
  return vec2f(d2 - d1, id);
}

fn pgSun() -> vec3f { return mix(frame.sunE.rgb, lum(frame.sunE.rgb) * vec3f(0.95, 1.0, 1.08), 0.85); }
fn pgKnee(c: vec3f) -> vec3f { let l = max(lum(c), 1e-4); let k = 1.8; let y = select(l, k + (l - k) / (1.0 + (l - k) * 1.0), l > k); return c * (y / l); }
`;

const HEAD = /*wgsl*/ `
  let pg9 = wF(i.uv.xy, 9); let pg8 = wF(i.uv.xy, 8); let pgK = saturate(pg8.w);
  let pgq = vec2f(pg9.x, pg9.y + i.uv.y * wu.grid.y / 3.0);
  pgx = dpdx(pgq); pgy = dpdy(pgq);
  { let lim = vec2f(4.0, 1.5); pgx = clamp(pgx, -lim, lim); pgy = clamp(pgy, -lim, lim); }

  let prq = i.uv.xy * wu.grid.xy; pqx = dpdx(prq); pqy = dpdy(prq);
`;
const CHOP = /*wgsl*/ `
  if (pgK > 0.0) {
    let ck2 = pgK * pr_chop() * exp(-max(pg9.w - 8.0, 0.0) / 15.0) * smoothstep(-10.0, 0.0, pg9.w) * smoothstep(0.0, 0.4, A.z);
    if (ck2 > 0.02) {
      let tt = frameTime();
      let w1 = pgL(pgq + vec2f(0.5 * tt, 0.0), 9, 13.0, 4.0, 1.25);
      let w2 = pgL(pgq + vec2f(7.0 - 0.6 * tt, 3.0), 0, 8.0, 3.0, 0.8);
      let w3 = pgL(pgq + vec2f(3.0 + 0.2 * tt, 1.0), 1, 17.0, 5.0, 0.5);
      let amp = 0.16 * ck2 * (0.6 + 0.8 * saturate(0.5 + (w3.w) * 0.5));
      let cs = (w1.xy * 1.0 + w2.xy * 0.8 + w3.xy * 0.7) * amp;
      micro = micro * (1.0 + 0.6 * ck2) + cs;
      vari += (wLost(w1) + wLost(w2) * 0.6) * amp * amp;
      hgt += (w1.w + w2.w * 0.6) * ck2;
      pgChop = ck2; pgChopH = dot(side * cs.x + cdir * cs.y, normalize(V.xz + 1e-4)) * 5.0 + (w1.w + w3.w) * 0.3;
    }
  }
`;

const FOAM = /*wgsl*/ `
  var pgA = 0.0; var pgBill = 0.5; var pgLit = 1.0; var pgCore = 0.0; var pgS = vec2f(0.0); var pgBub = 0.0; var pgBubD = 0.0; var pgCh = 0.0;
  if (pgK > 0.0) {
    let c0 = vec4f(0.5, 0.33, 0.5, 0.5); let cc = vec4f(0.5, 0.0, 0.0, 0.5);
    let pv = vec2f(dot(A.xy, side), dot(A.xy, cdir));

    let pj = 0.12 * sin(prq.x * 0.13 + sin(prq.y * 0.1) * 1.7) + 0.1 * sin(prq.y * 0.11 - prq.x * 0.09);
    let sc = pr_scale() * mix(1.0, 1.5, smoothstep(0.1, 0.3, footA));
    let dist0 = pg9.w;

    let big = pgL(pgq + vec2f(3.0, 1.0), 11, 34.0, 16.0, 1.0);
    let big2 = pgL(pgq + vec2f(17.0, 5.0), 11, 21.0, 11.0, 1.0);
    let big3 = pgL(pgq + vec2f(8.0, 2.0), 4, 40.0, 18.0, 1.0);
    let warp = vec2f(big.w - 0.5, big2.w - 0.5) * vec2f(1.5, 6.0) * pr_warp();
    let F8 = wF(i.uv.xy + warp / wu.grid.xy, 8);
    let far = smoothstep(0.1, 0.4, foot);

    let fk = max(pr_foam() / 1.2, 0.0);
    let gone = exp(-max(dist0 - 7.0 + (big.w - 0.5) * 10.0, 0.0) / max(pr_reach() * sqrt(fk), 1.0));

    let clr = saturate(pr_clear()) * (1.0 - gone);
    let stepK = smoothstep(26.0, 36.0, dist0);
    let ch = saturate(mix(pg8.x, F8.x, 0.8) * pr_churn() * max(mix(0.4, 1.0, gone), stepK));
    var fo = saturate(mix(pg8.y, F8.y, 0.8) * (0.55 + 0.9 * mix(big.w, big3.z, 0.5)) * pr_foam() * mix(1.0, 0.4, clr));
    var bu = saturate(mix(pg8.z, F8.z, 0.8) * pr_bub() * mix(1.0, 0.4, clr));
    pgClr = clr;

    let th1 = textureLoad(wField, vec2i(9, 0), 9, 0);
    let tOn = th1.z;
    var tFr = 0.0; var tAge = 0.0; var tWide = 0.0; var tRel = 0.0;
    if (tOn > 0.5) {
      let th0 = textureLoad(wField, vec2i(8, 0), 9, 0); pgS2 = textureLoad(wField, vec2i(10, 0), 9, 0).xy;
      let dw = p.xz - vec2f(th0.x * 64.0 + th0.y, th0.z * 64.0 + th0.w);
      let tl = vec2f(th1.y * dw.x - th1.x * dw.y, th1.x * dw.x + th1.y * dw.y);

      pgU = (tl + vec2f(big.w - 0.5, big2.w - 0.5) * vec2f(1.4, 2.2) * pr_twarp()) * pgS2;
      pgT = pgMap(pgU);
      let tg = pr_tgain();
      let dm = pgT.x * tg; let df = pgT.y * tg * pr_tfresh();
      tWide = 1.0 - exp(-pgT.w * tg * 1.5); tAge = pgT.z * 10.0;
      tFr = df / (1.0 + df);
      fo = max(smoothstep(0.05, 1.2, dm) * 0.6 + 0.4 * dm / (1.0 + dm), fo * pr_tkeep());
      fo = saturate(fo * min(fk, 1.5)); tFr *= min(fk, 1.5); tWide *= min(fk, 1.5);
      if (dm > 0.05) { let tl2 = pgMap(pgU + vec2f(0.6, 1.0) * pgS2).x * tg; tRel = clamp((dm - tl2) / (dm + tl2 + 0.5) * 2.0, -1.0, 1.0); }
      bu = max(bu, tWide * 0.25 * pr_tplume() * pr_bub());
    }

    let lq = pgq + vec2f((big2.w - 0.5) * 1.5, 0.0);
    let A1 = pgL(lq, 2, 14.0 * sc, 6.0 * sc, 1.0);
    let A2 = pgL(lq + vec2f(5.0, 1.7), 4, 16.0 * sc, 12.0 * sc, 1.0);
    let A3 = pgL(lq + vec2f(9.0, 3.1), 7, 10.0 * sc, 14.0 * sc, 1.0);
    let A4 = pgL(lq + vec2f(2.0, 4.4), 11, 24.0 * sc, 9.0 * sc, 1.0);
    let A5 = pgL(lq + vec2f(7.0, 2.2), 11, 10.0 * sc, 14.0 * sc, 1.0);
    let old = mix(smoothstep(12.0, 30.0, dist0), smoothstep(3.0, 11.0, tAge), tOn);
    let web = (A1.x - 0.5) * 0.45 + (A2.x - 0.5) * 0.6 + (A4.x - 0.5) * 0.5 + (A1.z - 0.5) * 0.6;
    let fib = (A3.x - 0.5) * 0.4 + (A3.y - 0.5) * 0.8 + (A5.w - 0.5) * 0.7 + (A1.x - 0.5) * 0.35;
    let v8 = 0.5 + mix(web, fib, saturate(0.35 + 0.5 * old * pr_thread())) * 1.2 + (big2.w - 0.5) * 0.3;
    let soft = (0.06 + 0.08 * far) * pr_soft();
    var tau = 0.0; var laceK = 1.0;
    var bl = saturate(0.55 + (A4.x - 0.5) * 0.4 + (A1.x - 0.5) * 0.3);
    if (tOn > 0.5) {
      if (fo + tFr + tWide > 0.02) {
        let ts = sc * pr_tscale();

        let L1 = pgL(lq + vec2f(1.3, 0.7), 2, 14.0 * ts, 5.0 * ts, 1.0);
        let L2 = pgL(lq + vec2f(6.1, 2.9), 2, 7.0 * ts, 2.5 * ts, 1.0);
        let L3 = pgL(lq + vec2f(3.7, 5.3), 11, 16.0 * ts, 6.0 * ts, 1.0);
        let L4 = pgL(lq + vec2f(8.3, 1.1), 7, 12.0 * ts, 5.0 * ts, 1.0);
        let L5 = pgL(lq + vec2f(4.9, 3.3), 11, 9.0 * ts, 3.5 * ts, 1.0);
        let L6 = pgL(lq + vec2f(2.2, 6.1), 10, 10.0 * ts, 5.0 * ts, 1.0);
        let wb = (L1.x - 0.5) * 0.7 + (L2.x - 0.5) * 0.45 + (L3.x - 0.5) * 0.6 + (L6.x - 0.5) * 0.3;
        let fb = (L4.x - 0.5) * 0.5 + (L5.x - 0.5) * 0.5 + (L4.y - 0.5) * 0.3 + (L1.x - 0.5) * 0.5;

        let hq = vec2f(pgq.x, (pgq.y - frameTime()) * 3.0) + vec2f(L3.w - 0.5, L1.z - 0.5) * 1.2 + vec2f(L2.x - 0.5, L6.x - 0.5) * 0.5;
        let grow = pr_thole() * mix(0.4, 1.2, smoothstep(0.5, 7.0, tAge));
        let hole = pgHoles(hq, 4.0, grow, 3.1);

        let L7 = pgL(lq + vec2f(frameTime() * 0.5, 9.1), 11, 13.0 * ts, 6.0 * ts, 1.35);
        let vt = 0.5 + (mix(wb, fb * pr_tfib(), saturate((0.05 + 0.6 * old) * pr_thread())) * 0.9 + (L7.x - 0.5) * 0.45 + (L7.w - 0.5) * 0.3) * pr_tdet() - hole * 0.5 + (L1.z - 0.5) * 0.25;

        let lev = min(fo * 1.25, pr_tcap() * min(fk, 1.1)) * mix(1.0, 0.85, clr);

        let wq = vec2f(hq.x, hq.y * 0.85) + vec2f(L5.w - 0.5, L4.x - 0.5) * 1.0;
        let cs1 = 2.8 * ts / 1.6;
        let W1 = pgWeb(wq, cs1, 5.3);
        
        let wall = mix(0.7, 0.32, max(smoothstep(0.8, 8.0, tAge), clr)) * (0.6 + 0.8 * lev) * (0.6 + 0.8 * W1.y) + (L2.x - 0.5) * 0.3;
        let aa = max(0.16, foot / cs1);
        let lace1 = 1.0 - smoothstep(wall - aa, wall + aa, W1.x);
        let lace2 = smoothstep(0.4, 0.7, L2.x);
        let lace = mix(1.0, 0.35 + 0.65 * max(lace1, lace2 * 0.6), saturate(pr_lace()) * (1.0 - 0.7 * smoothstep(0.12, 0.4, foot / cs1)));
        laceK = lace;
        tau = (pgThick(vt, min(lev * (1.0 + 0.15 * pr_lace()), 0.95), soft * 1.5) * (4.0 + 10.0 * fo) * (1.0 + 0.3 * pr_lace()) + 0.4 * pr_tveil() * (1.0 - clr) * smoothstep(0.4, 0.95, fo + (vt - 0.5) * 0.6)) * pr_tthick() * (1.0 - 0.85 * hole);
        let vr = 0.5 + (L6.x - 0.5) * 0.6 + wb * 0.7 - hole * 0.6;
        tau += pgThick(vr, saturate(tFr * 1.2), soft * 2.0) * (6.0 + 8.0 * tFr);

        let vs8 = 0.5 + (L2.x - 0.5) * 0.8 + (L4.x - 0.5) * 0.4 + (L5.x - 0.5) * 0.4 + ((1.0 - smoothstep(0.0, 0.3, W1.x)) - 0.3) * 0.6 * pr_lace();
        let zone = saturate(tWide * 1.3) * pgCut(big2.w + (L3.w - 0.5) * 0.4, 0.55, 0.25);
        tau = max(tau, min(pgThick(vs8, (0.2 + 0.25 * saturate(fo + tWide * 0.5)) * zone * pr_twisp() * (1.0 - 0.5 * clr), soft * 1.2) * (5.0 + 3.0 * fo), 3.0) * (1.0 - 0.7 * far) * (1.0 - hole));
        tau = mix(tau, fo * 5.0 * (1.0 - 0.7 * hole) * (1.0 - 0.7 * clr) + tFr * 5.0, far * 0.15);
        bl = saturate(0.55 + tRel * 0.35 + (L6.x - 0.5) * 0.5 + (L3.x - 0.5) * 0.4 + (L2.x - 0.5) * 0.3);
        pgLit = mix(0.95, 1.1, saturate(tFr * 1.5 + saturate(tau / 6.0) * 0.5)) * pr_tlight();
      }
    } else {

      let lev = min(fo * 1.15, 0.85);
      tau = pgThick(v8, lev, soft * 2.2) * (5.0 + 12.0 * fo) + 0.8 * smoothstep(0.35, 0.95, fo + (v8 - 0.5) * 0.6);
      tau = mix(tau, fo * 5.0, far * 0.5);
    }

    let under0 = exp(-max(dist0 - 1.0 + (big.w - 0.5) * 14.0, 0.0) / 6.0) * smoothstep(-8.0, 0.0, dist0);
    let wash = saturate(mix(pg8.y, F8.y, 0.8) * 1.4) * under0 * pr_tkeep() * min(fk, 1.5);
    if (wash > 0.01) {
      let wv = 0.5 + (A4.x - 0.5) * 0.9 + (A1.x - 0.5) * 0.6 + (A4.w - 0.5) * 0.5 + (big2.w - 0.5) * 0.5;
      let tw = pgThick(wv, min(wash, 0.9), 0.22) * 7.0;
      if (tw > tau) { pgLit = mix(pgLit, pr_tlight() * 0.95, saturate((tw - tau) / 3.0)); laceK = mix(laceK, 1.0, saturate((tw - tau) / 3.0)); }
      tau = max(tau, tw);
    }
    var cr = saturate(tau / 6.0);

    if (ch > 0.02) {
      let cv = pv * 0.9;
      let h1 = pgFlow(prq, cv, 1.5, pj * 2.0, 11, vec2f(11.0) * sc, c0, 2.3);
      let h2 = pgFlow(prq, cv * 1.1, 1.0, pj * 3.0 + 0.37, 10, vec2f(7.0) * sc, cc, 5.9);
      let h3 = pgL(pgq + vec2f(4.0, 0.3), 2, 12.0 * sc, 5.0 * sc, 1.0);
      let m = (h1.x - 0.5) * 0.8 + (h2.x - 0.5) * 0.5 + (h3.x - 0.5) * 0.6;
      let tc = pgThick(0.5 + m * 1.2 + (h3.z - 0.5) * 0.4, ch * 1.05, soft * 1.6) * 16.0;
      let mass = saturate(tc / 6.0);
      tau = max(tau, tc);
      let cb = saturate(0.65 + ((h1.x - 0.5) * 0.8 + (h2.x - 0.5) * 0.5 + (h3.x - 0.5) * 0.4) * pr_contrast());
      bl = mix(bl, cb, mass);
      cr = max(cr, mass);
      let s2 = h2.yz * 0.35 * mass * (1.0 - 0.5 * far);
      pgS = side * s2.x + cdir * s2.y;
      pgCh = mass; pgLit = mix(pgLit, pr_tx1(), mass);
    }
    pgA = saturate(pgSlab(tau) * 1.1) * mix(laceK, 1.0, pgCh) * wu.tune.y; pgBill = bl; pgCore = cr;

    let vy0 = saturate(V.y); let ct = sqrt(1.0 - 0.565 * (1.0 - vy0 * vy0));
    let under = -vec2f(dot(V.xz, side), dot(V.xz, cdir)) / ct;
    let b1 = pgFlow(prq + under * 0.6, pv * 0.75, 3.0, pj + 0.2, 11, vec2f(16.0, 16.0), c0, 9.7);
    let b2 = pgFlow(prq + under * 1.8, pv * 0.6, 4.5, pj + 0.8, 11, vec2f(24.0, 26.0), c0, 3.9);
    var bu2 = saturate(wF(i.uv.xy + (under * 1.8 + warp) / wu.grid.xy, 8).z * pr_bub() * mix(1.0, 0.4, clr));
    if (tOn > 0.5) { bu2 = max(bu2, (1.0 - exp(-pgMap(pgU + under * 1.5 * pgS2).w * pr_tgain() * 1.5)) * 0.3 * pr_tplume() * pr_bub()); }
    pgBub = saturate(bu * (0.7 + 0.7 * b1.w) + (b1.x - 0.5) * 0.25 * smoothstep(0.05, 0.4, bu) + ch * 0.5);
    pgBubD = saturate(bu2 * (0.5 + 1.0 * b2.w));

    fA *= 1.0 - pgK; cloud *= 1.0 - pgK; cn *= 1.0 - pgK * (1.0 - 0.6 * stepK);
  }
`;

const BODY = /*wgsl*/ `
  if (pgK > 0.0) {
    let E0 = mix(amb, vec3f(lum(amb)), 0.6) * wu.tune.z * pr_light() * 0.85 + pgSun() * sh * (0.08 + 0.4 * max(L.y, 0.0));

    let deepC = E0 * 0.42 * pr_pale() * exp(-vec3f(0.4, 0.22, 0.26) * 1.6 * pr_deep());
    let shalC = E0 * 0.65 * pr_pale() * exp(-vec3f(0.4, 0.22, 0.26) * mix(1.2, 0.3, pgBub) * pr_deep());
    var b = body;
    b = mix(b, deepC, (1.0 - exp(-pgBubD * 1.6)) * 0.8);
    b = mix(b, shalC, 1.0 - exp(-pgBub * (1.5 + 2.0 * pgBub)));

    let ck3 = saturate(pgChop);
    b = b * clamp(1.0 + pgChopH * 0.35 * ck3, 0.65, 1.6) + E0 * 0.12 * smoothstep(0.3, 1.1, pgChopH) * ck3;
    body = mix(body, b, pgK);
  }
`;

const LIGHT = /*wgsl*/ `
  if (pgA * pgK > 0.002) {
    let fs = clamp(B.xy, vec2f(-0.8), vec2f(0.8)) * 0.8 + pgS + ms * 0.5 * saturate(pgChop);
    let Nf = normalize(vec3f(-fs.x, 1.0, -fs.y));
    let bend = normalize(vec3f(i.ambD.x * 3.0 + cdir.x * 0.5, 0.8, i.ambD.z * 3.0 + cdir.y * 0.5));
    let shape = clamp(1.0 + 1.8 * (dot(Nf, bend) - bend.y), 0.6, 1.4);
    let cav = mix(0.85 + 0.3 * pgBill, 0.62 + 0.65 * pgBill, pgCh);
    let alb = mix(vec3f(0.8, 0.85, 0.9), vec3f(0.97, 0.98, 1.0), smoothstep(0.1, 1.0, pgCore * (0.7 + 0.6 * pgBill)));
    let shadeT = mix(vec3f(0.92, 0.98, 1.06), vec3f(1.0), smoothstep(0.2, 0.7, pgBill));
    let E0 = mix(amb, lum(amb) * vec3f(0.94, 1.0, 1.11), 0.85) * wu.tune.z * mix(pr_light(), 1.0, saturate(sh * 1.5));
    let dif = saturate((dot(Nf, L) + 0.3) / 1.3);
    let fc = alb * cav * pgLit * shadeT * (E0 * shape + pgSun() * (sh * dif * 0.5));
    col = mix(col, pgKnee(fc), pgA * pgK);
  }
  if (pgK > 0.0 && pr_debug() > 2.5) { col = vec3f(pgT.x, pgT.y, pgT.w) * 0.4 + 0.03; } else if (pgK > 0.0 && pr_debug() > 0.5) { col = select(pg8.xyz * 0.5, vec3f(fract(pgq.x / 4.0), fract(pgq.y), 0.0) * 0.5, pr_debug() > 1.5); }
`;

export function plungeShade(code) {
  let ok = true;
  const src = code;
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('plunge: shader anchor missing', a);
      ok = false;
      return;
    }
    code = code.replace(a, b);
  };
  rep('fn wSw(', FN + 'fn wSw(');
  rep('let cwOwn = ck * cx7.w;', 'let cwOwn = ck * cx7.w;' + HEAD);
  if (code.includes('let ms = side * micro.x + cdir * micro.y;'))
    code = code.replace(
      'let ms = side * micro.x + cdir * micro.y;',
      CHOP + 'let ms = side * micro.x + cdir * micro.y;',
    );
  rep(
    'let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));',
    FOAM + 'let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));',
  );
  rep(
    'let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);',
    BODY + 'let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);',
  );
  rep(
    'var col = body;',
    'if (pgK > 0.0) { F *= 1.0 - pgK * pr_refl() * saturate(pgBub * 1.2 + pgCh); F *= 1.0 + clamp(pgChopH, -0.8, 1.5) * 0.6 * saturate(pgChop); F = min(F * (1.0 + 0.35 * pgClr * pgK), 1.0); }\n  var col = body;',
  );
  rep('// soften the last centimetres toward wet gravel', LIGHT + '// soften the last centimetres toward wet gravel');
  if (code.includes('return makeOut(col, p, i.pw);'))
    code = code.replace(
      'return makeOut(col, p, i.pw);',
      'var pgw = i.pw; if (pgK > 0.0) { let mv = A.xy * wDt(); pgw = mix(i.pw, vec3f(p.x - mv.x, i.pw.y, p.z - mv.y), pgK * saturate(pgA * 1.5)); }\n  return makeOut(col, p, pgw);',
    );
  return ok ? code : src;
}
