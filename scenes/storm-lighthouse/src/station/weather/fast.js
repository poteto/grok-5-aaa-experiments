import { WX_COMMON } from './shaders.js';

export function showerTable(src = WX_COMMON) {
  const body = src.slice(src.indexOf('const SHOWERS'), src.indexOf(');', src.indexOf('const SHOWERS')));
  const rows = [...body.matchAll(/vec4f\(([^)]*)\)/g)].map((m) => m[1].split(',').map(Number));
  return rows.map(([deg, dist, R, H], k) => {
    const a = (deg * Math.PI) / 180,
      h = hash33(k + 3, 5, 73);
    return [Math.cos(a) * dist, Math.sin(a) * dist, R, H, h[1], h[2]];
  });
}
function hash33(x, y, z) {
  const f = new Float32Array([x, y, z]);
  let [a, b, c] = Array.from(new Uint32Array(f.buffer), (v) => (Math.imul(v, 1664525) + 1013904223) >>> 0);
  const mix = () => {
    a = (a + Math.imul(b, c)) >>> 0;
    b = (b + Math.imul(c, a)) >>> 0;
    c = (c + Math.imul(a, b)) >>> 0;
  };
  mix();
  a = (a ^ (a >>> 16)) >>> 0;
  b = (b ^ (b >>> 16)) >>> 0;
  c = (c ^ (c >>> 16)) >>> 0;
  mix();
  return [a, b, c].map((v) => v / 4294967295);
}

const EXTRA = (n) => /* wgsl */ `
struct FU { vm: vec4f, vd: vec4f, q: vec4f, /**/
  lean: vec4f, /**/
  sc: array<vec4f, ${n}>, sh: array<vec4f, ${n}> };
@group(2) @binding(2) var backTex: texture_2d<f32>;
@group(2) @binding(3) var<uniform> fu: FU;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn volDepth(px: vec2i) -> f32 { let d = textureLoad(sceneDepthCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0); return select(60000.0, min(linearDepth(d), 60000.0), d > 0.0); }
`;

export const plainNoise = (src) =>
  src.replace('textureSampleLevel(nTex, sampRepeat, p, 0.0)', 'textureSampleLevel(nTex, nsmp, p, 0.0)');
export const fastMarch = (vol, n, { keyReuse = 0 } = {}) =>
  plainNoise(WX_COMMON) +
  '@group(2) @binding(4) var nsmp: sampler;\nconst KEYREUSE: f32 = ' +
  keyReuse.toFixed(1) +
  ';\n' +
  EXTRA(n) +
  vol.marchWGSL +
  vol.intervalWGSL +
  /* wgsl */ `
struct MOut { @location(0) near: vec4f, @location(1) far: vec4f };
fn lift(c: vec3f, k: f32) -> vec3f { return c * mix(1.0 + k, 1.0, smoothstep(0.05, 0.22, luminance(c))) + vec3f(0.010, 0.012, 0.016) * k; }
const EMPTY = vec2f(1e9, -1e9);
fn backdrop(uv: vec2f, fb: vec3f) -> vec3f { let b = textureSampleLevel(backTex, sampClamp, uv, 0.0); return mix(fb, b.rgb / max(b.a, 1e-3), smoothstep(0.02, 0.3, b.a)); }

fn shower(k: i32, q: vec2f, y: f32) -> vec3f {
  let S = fu.sc[k]; let R = S.z; let H = S.w; let d = (q - S.xy) / R; let r = length(d);
  if (r > 1.8 || y > H * 1.16) { return vec3f(0.0); }
  let t = wu.wind.z; let s = f32(k) * 0.173; let h2 = fu.sh[k];
  let wob = nz(vec3f(d.x * 0.18 + s, y / 700.0, d.y * 0.18)).ra - 0.5;
  let flare = 1.0 + 0.15 * exp(-y / 30.0);
  let r0 = r + wob.y * 0.45;
  if (r0 - 0.45 >= 1.1 * flare) { return vec3f(0.0); }
  let f = nz(vec3f(d.x * 0.9 + s + wob.x * 0.1, (y + t * 12.0) / 2400.0 + s, d.y * 0.9)).r;
  var e = 1.0 - smoothstep(0.0, 1.1 * flare, r0 + (f - 0.5) * 0.9);
  if (e <= 0.0) { return vec3f(0.0); }
  e *= 1.0 - smoothstep(1.5, 1.8, r);
  let g = nz(vec3f(d.x * 0.3, (y + t * 10.0) / 1800.0, d.y * 0.3 + s)).g;
  e *= 1.0 - smoothstep(H * 0.4, H, y + (g - 0.5) * H * 0.3);
  let st = smoothstep(0.32, 0.7, f * 0.7 + g * 0.3);
  return vec3f(e * (0.3 + 1.3 * st) * (0.8 + 0.4 * h2.x) * 130.0 / R * step(50.0, H) * 1.3, mix(h2.y * 0.5, 1.0 - st, 0.6), y / H);
}
fn bankN(p: vec2f) -> f32 { return smoothstep(0.38, 0.66, nz(vec3f((p.x - wu.wind.z * 15.0) / 4000.0, 0.31, p.y / 4000.0)).a); }

@fragment fn fs(@builtin(position) pos: vec4f) -> MOut {
  var o: MOut;
  let sm = volSample(pos.xy, fu.vm, fu.vd, frame.resolution.xy);
  let uv = sm.uv; let jit = sm.jitter;
  let ro = frame.camPos.xyz; let rd = viewRay(uv);
  let cv = max(dot(rd, frame.camFwd.xyz), 0.1);
  let tEnd = sm.depth / cv;
  if (tEnd <= 8.0) { return o; }
  let G = wu.light2.y; let D = wu.subj.w;

  var n1 = min(tEnd, 520.0);
  if (rd.y < -1e-3) { n1 = min(n1, (-8.0 - ro.y) / rd.y); }
  if (rd.y > 1e-3) { n1 = min(n1, (340.0 - ro.y) / rd.y); }
  let all_ = vec2f(8.0, n1);
  var iR = EMPTY; var iS = EMPTY; var iC = EMPTY; var iV = EMPTY;
  if (wu.dens.x > 0.0) { iR = volIsect(volIsect(all_, volSlab(ro.y, rd.y, -1e5, 90.0)), vec2f(8.0, 3.0 * D / cv)); }
  if (wu.dens.y > 0.0) { iS = volIsect(all_, volSlab(ro.y, rd.y, -1e5, 45.0)); }
  if (wu.dens2.x > 0.0) { iC = volIsect(volIsect(vec2f(4.0, n1), volSlab(ro.y, rd.y, wu.light2.z - 26.6, wu.light2.z + 26.6)), volDisc(ro.xz - wu.subj.xz, rd.xz, 240.0)); }
  if (wu.dens.z > 0.0) { iV = volIsect(volIsect(all_, volSlab(ro.y, rd.y, -1e5, 105.0)), vec2f(1.05, 3.2) * D / cv); }
  let I = volUnion(volUnion(iR, iS), volUnion(iC, iV));

  let F1 = 2400.0; var fEnd = min(tEnd, F1);
  if (rd.y < -1e-4) { fEnd = min(fEnd, max(ro.y, 1.0) / -rd.y + 20.0); }
  var fAll = volIsect(vec2f(300.0, fEnd), volSlab(ro.y, rd.y, -1e5, 560.0));
  var iB = EMPTY; var iQ = EMPTY; var mask = 0u;
  let tv = wu.wind.z;
  let qo = ro.xz - wu.wind.xy * 6.0 * tv;
  if (fAll.x < fAll.y) {
    if (wu.dens2.z > 0.0) { iB = fAll; }
    if (wu.dens.w > 0.0) {
      let qAll = volIsect(fAll, volSlab(ro.y, rd.y, -1e5, fu.lean.z));
      if (qAll.x < qAll.y) {
        let ya = max(ro.y + rd.y * qAll.x, 0.0); let yb = max(ro.y + rd.y * qAll.y, 0.0);
        let a = qo + rd.xz * qAll.x - fu.lean.xy * (ya - 0.0006 * ya * ya);
        let b = qo + rd.xz * qAll.y - fu.lean.xy * (yb - 0.0006 * yb * yb);
        let len = qAll.y - qAll.x; let v = (b - a) / len;
        let pad = length(fu.lean.xy) * 0.00015 * (yb - ya) * (yb - ya) + 1.0;
        for (var k = 0; k < ${n}; k++) {
          let S = fu.sc[k];
          var iv = volIsect(volDisc(a - S.xy - v * qAll.x, v, 1.8 * S.z + pad), qAll);
          iv = volIsect(iv, volSlab(ro.y, rd.y, -1e5, S.w * 1.16));
          if (iv.x < iv.y) { mask |= 1u << u32(k); iQ = volUnion(iQ, iv); }
        }
      }
    }
  }
  let J = volUnion(iB, iQ);

  var accN = vec3f(0.0); var TN = 1.0; var accF = vec3f(0.0); var TF = 1.0;
  if (I.x < I.y || J.x < J.y) {
    let air = airlight(rd);
    let here = backdrop(uv, air);
    let hc = frame.viewProjNJ * vec4f(ro + normalize(vec3f(rd.x, 0.004, rd.z)) * 1000.0, 1.0);
    let hor = backdrop(clamp(hc.xy / max(hc.w, 1e-3) * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0)), air);
    let keyC = frame.keyColor.rgb * keyPhase(dot(rd, frame.keyDir.xyz)) * wu.light.y;
    let clearGap = mix(1.0, 0.35, smoothstep(0.12, 0.3, luminance(hor)));

    if (I.x < I.y) {
      let tone = mix(here, hor, 0.25);
      let base = lift(tone, 0.7) * wu.light.x; let baseC = lift(tone, 1.0) * wu.light.x;
      let baseV = lift(mix(tone, hor, 0.3), 0.8) * wu.light2.x;
      let sideOn = mix(1.0, 0.55, smoothstep(0.75, 0.98, abs(dot(normalize(rd.xz + 1e-4), wu.wind.xy))));
      let gR = wu.dens.x * mix(1.0, clearGap, 0.8) * sideOn; let gV = wu.dens.z * mix(1.0, clearGap, 0.6);
      let pe = ro + rd * tEnd;
      let guard = mix(1.0, 0.25, (1.0 - smoothstep(45.0, 65.0, distance(pe.xz, wu.subj.xz))) * smoothstep(4.0, 10.0, pe.y)) * mix(1.0, 0.4, step(285.0, stackFieldAt(pe.xz).a) * (1.0 - smoothstep(220.0, 420.0, length(pe.xz))) * smoothstep(2.0, 8.0, pe.y));
      let ax = normalize(wu.subj.xz - ro.xz + 1e-4); let dq = rd.xz;
      let latK = abs(dq.x * ax.y - dq.y * ax.x);
      let NN = fu.q.x; let eK = 19.085537; let grow = exp(3.0 / NN);
      let i0 = floor(NN * log(1.0 + (I.x - 4.0) / 516.0 * eK) / 3.0);
      let i1 = i32(min(ceil(NN * log(1.0 + (I.y - 4.0) / 516.0 * eK) / 3.0) - i0, 96.0));
      var E = exp(3.0 * i0 / NN); var kv = 1.0; var kt = -1e9; var ta = 4.0 + 516.0 * (E - 1.0) / eK;
      for (var i = 0; i < 96; i++) {
        if (i >= i1 || ta >= tEnd || ta >= n1) { break; }
        E *= grow; let tb = 4.0 + 516.0 * (E - 1.0) / eK;
        let dt0 = (tb - ta) * fu.q.w; let dt = min(tb, tEnd) - ta; let tm = ta + dt * jit; ta = tb;
        let p = ro + rd * tm; let zz = tm * cv / D;
        let fine = 1.0 - smoothstep(8.0, 20.0, dt0);
        let edge = 1.0 - smoothstep(312.0, 520.0, tm);
        var sR = 0.0; var sS = 0.0; var sC = 0.0; var sV = vec2f(0.0);
        if (tm > iR.x && tm < iR.y) { sR = sheets(p, fine); }
        var gustS = 0.0;
        if (tm > iS.x && tm < iS.y) {
          let c = wc(p) - vec3f(SPEED * 1.25 * tv, 0.0, 0.0);
          let g = nz(vec3f(c.x / 270.0, 0.77, c.z / 180.0)).ar;
          gustS = smoothstep(0.5, 0.7, g.x * 0.6 + g.y * 0.4);
          if (gustS * exp(-max(p.y - 14.0, 0.0) / (2.0 + 6.0 * gustS)) < 0.03) { gustS = 0.0; }
        }
        if (tm > iC.x && tm < iC.y) {
          sC = scud(p, fine);
          if (sC > 0.0) { sC *= wu.dens2.x * (1.0 - smoothstep(120.0, 240.0, distance(p.xz, wu.subj.xz))) * mix(0.1, 1.0, smoothstep(8.0, 35.0, distance(p, frame.beamOrigin.xyz))); }
        }
        if (sR + sC + gustS > 0.0) {
          let corr = mix(0.15, 1.2, smoothstep(18.0, 60.0, latK * tm / clamp(zz, 0.25, 1.0)));
          let fg = mix(wu.dens2.y * corr, 1.0, smoothstep(0.95, 1.4, zz)) * smoothstep(8.0, 30.0, tm) * guard;
          sR *= gR * fg * edge * (1.0 - smoothstep(1.8, 3.0, zz)); sC *= fg;
          if (gustS > 0.0) {
            var sea = 0.0; if (tm < 300.0) { sea = oceanDisplaceAt(p.xz).y * (1.0 - smoothstep(150.0, 300.0, tm)); }
            let hs = max(p.y - max(sea, min(stackFieldAt(p.xz).y, 12.0)), 0.0);
            let prof = exp(-hs / (2.0 + 6.0 * gustS)) * gustS;
            if (prof * wu.dens.y * G * dt > 2e-5) {
            var c = wc(p); c.x -= SPEED * 1.25 * tv;
            let warp = nz(vec3f(c.x / 135.0, hs / 40.0, c.z / 90.0)).a - 0.5;
            let q = vec3f(c.x - hs * 2.5, hs + warp * 8.0, c.z + warp * 20.0);
            var v = nz(q / vec3f(108.0, 30.0, 54.0) + vec3f(0.5)).r;
            if (fine > 0.0) { v = mix(v, v * 0.7 + 0.3 * nz(q / vec3f(45.0, 16.0, 24.0)).g, fine); }
            sS = prof * (0.05 + 1.7 * smoothstep(0.42, 0.72, v)) * wu.dens.y * smoothstep(8.0, 40.0, tm) * edge * mix(1.0, fg, 0.6); }
          }
        }
        if (tm > iV.x && tm < iV.y) { sV = veil(p); sV.x *= gV * edge * smoothstep(1.05, 1.6, zz) * (1.0 - smoothstep(2.0, 3.2, zz)); }
        let sig = (sR + sS + sC + sV.x) * G;
        if (sig < 1e-6) { continue; }
        var key = vec3f(0.0);
        if (wu.light.y > 0.0) { if (tm - kt > KEYREUSE) { kv = keyVis(p); kt = tm; } key = keyC * kv; }
        var L = sR * (base + key) + sS * (base * 1.2 + key) + sV.x * (baseV * (0.92 + 0.16 * sV.y) + key * 0.3);
        if (sC > 1e-5) {
          let up = saturate(scudBase(p + frame.keyDir.xyz * 14.0 + vec3f(0.0, 7.0, 0.0)) * 2.2) * wu.light2.w;
          L += sC * (baseC * mix(1.1, 0.72, up) + key * 1.5 * exp(-up * 1.5));
        }
        L *= G;
        let lv = p - frame.beamOrigin.xyz; let l2 = dot(lv, lv);
        if (l2 < 250000.0) { L += frame.beamColor.rgb * wu.tone.w * 4.0 / (l2 + 100.0) * exp(-sqrt(l2) / 40.0) * sig; }
        L += flashAt(p, rd) * sig;
        let tr = exp(-sig * dt);
        let Ic = L * ((1.0 - tr) / sig);
        if (zz < 0.7) { accN += TN * Ic; TN *= tr; } else { accF += TF * Ic; TF *= tr; }
      }
    }

    if (J.x < J.y) {
      let cBase = lift(mix(here, hor, 0.6) * wu.cap.w, 1.1) * wu.light2.x;
      let bBase = mix(here, hor, 0.85) * 1.02 * wu.light2.x;
      let gQ = wu.dens.w * mix(1.0, clearGap, 0.7);
      let NF = fu.q.y; let grow = pow(8.0, 1.0 / NF);
      let i0 = floor(NF * log(J.x / 300.0) / log(8.0)); var fa = 300.0 * pow(grow, i0);
      for (var i = 0; i < 48; i++) {
        if (fa >= J.y) { break; }
        let tb = fa * grow; let dt = min(tb, fEnd) - fa; let tm = fa + dt * jit; fa = tb;
        let p = ro + rd * tm; let y = max(p.y, 0.0);
        var cu = vec3f(0.0);
        if (tm > iQ.x && tm < iQ.y && dot(p.xz, p.xz) > 62500.0) {
          let q = p.xz - wu.wind.xy * 6.0 * tv - fu.lean.xy * (y - 0.0006 * y * y);
          var mk = mask; for (var k = 0; k < ${n}; k++) { if (mk == 0u) { break; } let v = shower(i32(firstTrailingBit(mk)), q, y); mk &= mk - 1u; if (v.x > cu.x) { cu = v; } }
        }
        let pn = bankN(p.xz);
        let ob = exp(-y / (8.0 + 22.0 * pn)) * (0.5 + 1.3 * pn) * wu.dens2.z * smoothstep(300.0, 900.0, tm);
        let oc = cu.x * gQ * smoothstep(300.0, 450.0, tm);
        let sig = (oc + ob) * G * (1.0 - smoothstep(1800.0, 2400.0, tm)); if (sig < 1e-7) { continue; }
        let key = keyC * sunGate(p) * 0.2;
        let cc = cBase * mix(1.3, 0.85, cu.y * wu.tone.x) * mix(1.05, 0.85, saturate(cu.z)) + key;
        let tr = exp(-sig * dt); accF += TF * ((oc * cc + ob * (bBase + key * 0.5)) / (oc + ob) + flashAt(p, rd) * 1.5) * (1.0 - tr); TF *= tr;
      }
    }
  }
  accF *= wu.cap.y; TF = 1.0 - (1.0 - TF) * wu.cap.y; accN *= wu.cap.x; TN = 1.0 - (1.0 - TN) * wu.cap.x;
  if (wu.light.z > 0.0 && frame.beamOrigin.w > 0.0) {
    let NB = i32(fu.lean.w); let bo = frame.beamOrigin.xyz;
    for (var bi = 0; bi < 2; bi++) {
      let ax = beamDirI(bi);
      let w0 = ro - bo; let bb = dot(rd, ax); let den = max(1.0 - bb * bb, 1e-3);
      let s = clamp((dot(ax, w0) - bb * dot(rd, w0)) / den, 0.0, 320.0);
      let tc = dot(bo + ax * s - ro, rd);
      let R = (1.2 + s * 0.045 * wu.tone.y) * 1.7;
      let miss = ro + rd * tc - (bo + ax * s);
      if (dot(miss, miss) > R * R) { continue; }
      let hw = min(R / sqrt(den), 60.0);
      let c0 = max(tc - hw, 1.0); let c1 = min(tc + hw, tEnd);
      if (c1 <= c0) { continue; }
      let h = (c1 - c0) / f32(NB); var sum = 0.0;
      for (var k = 0; k < 12; k++) {
        if (k >= NB) { break; }
        let p = ro + rd * (c0 + (f32(k) + jit) * h);
        let e = beamAt(p, wu.tone.y);
        if (e < 0.002) { continue; }
        sum += e * h * (scud(p, 1.0) * min(wu.dens2.x / 0.06, 2.0) + 0.3 * sheets(p, 0.0) * min(wu.dens.x / 0.03, 2.0));
      }
      let Lc = knee(frame.beamColor.rgb * sum * mix(phaseHG(-bb, 0.5), 0.08, 0.5) * 12.0 * 0.04 * wu.light.z * G, 0.35);
      if (tc * cv < wu.wind.w) { accN += Lc * sqrt(TN); } else { accF += Lc * sqrt(TF); }
    }
  }
  o.near = vec4f(accN, 1.0 - TN); o.far = vec4f(accF, 1.0 - TF);
  return o;
}`;

export const BACK_CS =
  WX_COMMON.replace(/@group\(2\) @binding\(1\) var nTex: texture_3d<f32>;/, '').replace(
    'fn nz(p: vec3f) -> vec4f { return textureSampleLevel(nTex, sampRepeat, p, 0.0); }',
    'fn nz(p: vec3f) -> vec4f { return vec4f(0.0); }',
  ) +
  /* wgsl */ `
@group(2) @binding(1) var colTex: texture_2d<f32>;
@group(2) @binding(2) var stA: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 4) fn down(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(64.0, 36.0); var acc = vec4f(0.0);
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let px = vec2i((uv + (vec2f(f32(i), f32(j)) - 1.5) / vec2f(256.0, 144.0)) * frame.resolution.xy);
    let d = textureLoad(sceneDepthCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0);
    let w = smoothstep(wu.subj.w * 1.5, wu.subj.w * 2.5, select(60000.0, min(linearDepth(d), 60000.0), d > 0.0));
    acc += vec4f(min(textureLoad(colTex, px, 0).rgb, vec3f(0.5)) * w, w);
  } }
  textureStore(stA, id.xy, acc / 16.0);
}`;
export const BLUR_CS = /* wgsl */ `
@group(0) @binding(0) var srcB: texture_2d<f32>;
@group(0) @binding(1) var dstB: texture_storage_2d<rgba16float, write>;
const N = vec2i(64, 36);
@compute @workgroup_size(8, 4) fn blur(@builtin(global_invocation_id) id: vec3u) {
  var acc = vec4f(0.0); var ws = 0.0;
  var k = array<f32, 6>(1.0, 0.8825, 0.6065, 0.3247, 0.1353, 0.0439);
  for (var j = -5; j <= 5; j++) { for (var i = -5; i <= 5; i++) {
    let w = k[abs(i)] * k[abs(j)]; acc += w * textureLoad(srcB, clamp(vec2i(id.xy) + vec2i(i, j), vec2i(0), N - 1), 0); ws += w;
  } }
  textureStore(dstB, id.xy, acc / ws);
}`;

export function asCompute(src) {
  return (
    src
      .replace('@fragment fn fs(@builtin(position) pos: vec4f) -> MOut {', 'fn marchAt(pos: vec4f) -> MOut {')
      .replace(
        'struct MOut { @location(0) near: vec4f, @location(1) far: vec4f };',
        'struct MOut { near: vec4f, far: vec4f };',
      ) +
    `
@group(2) @binding(5) var outN: texture_storage_2d<rgba16float, write>;
@group(2) @binding(6) var outF: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(outN))) { return; }
  let o = marchAt(vec4f(vec2f(id.xy) + 0.5, 0.0, 1.0));
  textureStore(outN, id.xy, o.near); textureStore(outF, id.xy, o.far);
}`
  );
}
