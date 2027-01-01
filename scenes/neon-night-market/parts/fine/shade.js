import { TILES, TL } from './tiles.js';

export const MK = {
  gain: 1.0,
  cloth: 1.3,
  tarp: 1.6,
  sack: 1.3,
  wood: 1.3,
  tile: 1.4,
  paint: 1.2,
  metal: 1.2,
  panel: 1.2,
  near: 1.0,
};
export const ROW = 1;

const f = (v) => (+v).toFixed(4);

function lib(first, K, live) {
  const names = Object.keys(MK);
  const k = (n) => (live ? `(textureLoad(tM, vec2i(${1 + names.indexOf(n)}, 0), ${first}, 0).x * 3.0)` : f(K[n]));
  const S = (n) => f(TILES[TL[n]].size);
  return /* wgsl */ `
${TILES.map((t) => `const MD_${t.name.toUpperCase()} = ${first + 1 + TL[t.name]};`).join(' ')}
//
struct MdO { n: vec2f, col: vec3f, rough: f32, cav: f32, keep: f32 };
fn mdOn() -> f32 { if (textureNumLayers(tM) < ${first + 1 + TILES.length}u) { return 0.0; } return textureLoad(tM, vec2i(0, 0), ${first}, 0).x; }
fn mdF(i: u32) -> f32 { let b = vec4u(textureLoad(tM, vec2i(i32(i & 1023u), ${ROW} + i32(i >> 10u)), ${first}, 0) * 255.0 + 0.5); return bitcast<f32>(b.x | (b.y << 8u) | (b.z << 16u) | (b.w << 24u)); }
fn mdR(id: u32, j: u32) -> vec4f { let i = id * 16u + j * 4u; return vec4f(mdF(i), mdF(i + 1u), mdF(i + 2u), mdF(i + 3u)); }
fn mdFoot(a: f32, b: f32) -> f32 { return max(max(min(a, b), max(a, b) * 0.3), 1e-5); }
//
fn mdL(l: i32, p: vec2f, size: f32, fp: f32) -> vec4f { let a = textureSampleLevel(tM, sRep, p / size, l, log2(max(fp / size * 1024.0, 1.0))); return vec4f(a.xy * 2.0 - 1.0039, (a.z - 0.502) * 4.0, a.w); }
fn mdH(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn mdH3(p: vec2f) -> vec3f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
fn mdVn(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mdH(i), mdH(i + vec2f(1, 0)), w.x), mix(mdH(i + vec2f(0, 1)), mdH(i + vec2f(1, 1)), w.x), w.y) * 2.0 - 1.0; }
fn mdLine(d: f32, w: f32, fp: f32) -> f32 { let W = max(w, fp); return sat((W * 0.5 + fp * 0.5 - abs(d)) / fp) * (w / W); }
fn mdHold(size: f32, fp: f32) -> f32 { return smoothstep(1.5, 4.0, size / fp); }
//
fn mdGroove(d: f32, w: f32, fp: f32) -> f32 { let W = max(w, fp); let q = d / W; return -1.6 * q * exp(-q * q) * (w / W); }
//
fn mdX(x: f32, warm: f32) -> vec3f { let v0 = clamp(x, -1.5, 1.2); let v = v0 - 0.15 * v0 * v0; return exp2(v * vec3f(1.0 - warm, 1.0, 1.0 + warm * 1.2)); }
fn mdNone() -> MdO { return MdO(vec2f(0), vec3f(1), 0.0, 0.0, 1.0); }
fn mdOut(n: vec2f, x: f32, rough: f32, cav: f32, warm: f32, k: f32) -> MdO { return MdO(n * k, mdX(x * k, warm), rough * k, cav * k, 1.0); }
//
fn mdBack(layer: i32, tuv: vec2f, lod: f32, k: f32) -> f32 {
  let a0 = textureSampleLevel(tA, sRep, tuv, layer, 0.0).g; let a1 = textureSampleLevel(tA, sRep, tuv, layer, lod).g;
  return mix(1.0, clamp((a1 + 0.03) / (a0 + 0.03), 0.6, 1.7), k);
}

//
fn mdDrape(x: f32, y: f32, pitch: f32, seed: f32) -> vec2f {
  let w = mdVn(vec2f(x / (pitch * 3.0), y / (pitch * 6.0) + seed)) * 0.9;
  let ph = (x / pitch + w) * 6.2831853;
  let env = 0.4 + 0.6 * smoothstep(-0.6, 0.5, mdVn(vec2f(x / (pitch * 2.2) + 3.0, y / (pitch * 4.0) + seed)));
  let s = sin(ph * 0.5); let a = abs(s);
  return vec2f(pow(a, 0.7) * 2.0 - 1.25, -cos(ph * 0.5) * sign(s) / max(sqrt(a), 0.45) * 0.8) * env;
}

//
fn mdFar(fp: f32) -> f32 { return mix(1.0, 1.5, smoothstep(0.0003, 0.0012, fp)); }
fn mdEval(id: u32, mat: u32, w: vec3f, n0: vec3f, uv: vec2f, fp: f32, m: vec4f, aux: f32, seed: f32, G0: f32) -> MdO {
  //
  let G = G0 * ${k('gain')} * (1.0 - smoothstep(0.012, 0.03, fp)) * mix(1.0, 1.6, smoothstep(0.0008, 0.0025, fp));
  if (G <= 0.0) { return mdNone(); }
  let off = fract(vec2f(seed * 7.31 + 0.13, seed * 3.17 + 0.71) * vec2f(1.0, 1.618));
  let near = (1.0 - smoothstep(0.0005, 0.0012, fp)) * ${k('near')};
  if (mat == 14u) {
    //
    let q = uv / 0.1 + floor(off * 6.0); let tq = floor(q); let c = q - tq - 0.5;
    let R = mdH3(tq + 3.7);
    let e = (0.5 - abs(c)) * 0.1; let ed = min(e.x, e.y);
    let batch = mdH(floor((tq + vec2f(1.0, 2.0)) / vec2f(3.0, 2.0)) + 8.0) - 0.5;
    let ga = R.y * 6.28; let run = dot(c, vec2f(cos(ga), sin(ga)));
    let face = smoothstep(0.003, 0.008, ed);
    let bev = (1.0 - smoothstep(0.003, 0.012, ed)) * face * mdHold(0.008, fp);
    let out2 = select(vec2f(0.0, sign(c.y)), vec2f(sign(c.x), 0.0), e.x < e.y);
    let n = ((R.yz - 0.5) * 0.07 + c * 0.06) * face + out2 * bev * 0.25;
    return mdOut(n, ((R.x - 0.5) * 0.5 + batch * 0.25 + run * 0.5 - 0.02) * face, (R.z - 0.5) * 0.12 * face, 0.0, 0.12, ${k('tile')} * G);
  }
  var kind = 0u; var C = vec4f(0);
  if (id > 0u) { C = mdR(id, 0u); kind = u32(C.w + 0.5); }

  if (mat >= 20u && mat <= 22u) {
    let isT = mat == 21u; let isS = mat == 22u; let terry = mat == 20u && abs(aux - 3.0) < 0.5;
    var p = uv; var ext = vec2f(100.0); var sd = seed; var edgeOK = 0.0; var hang = 0.0; var swap = false; var flip = 1.0;
    if (kind == 1u) {
      let R = mdR(id, 1u); let Q = mdR(id, 2u);
      let up = u32(Q.x + 0.5); sd = Q.w; var us = Q.z;
      var q = uv - R.xy; ext = R.zw;
      if (Q.y > 1.5) { us *= 1.414; }
      if (up == 1u || up == 2u || (up == 0u && ext.x < ext.y * select(0.77, 1.0, isT))) { q = q.yx; ext = ext.yx; swap = true; }
      if (up == 2u || up == 4u) { q.y = ext.y - q.y; flip = -1.0; }
      p = q * us; ext *= us;
      edgeOK = smoothstep(0.55, 0.75, Q.y);
      hang = select(0.0, 1.0, up > 0u || !isT);
    }
    let small = min(ext.x, ext.y); let sid = floor(sd * 997.0);
    let e2 = min(p, ext - p); let d = min(e2.x, select(e2.y, p.y, hang > 0.5));
    let inward = select(vec2f(0.0, select(1.0, -1.0, p.y > ext.y * 0.5 && hang < 0.5)), vec2f(select(1.0, -1.0, p.x > ext.x * 0.5), 0.0), e2.x < select(e2.y, p.y, hang > 0.5));
    var n = vec2f(0); var x = 0.0; var cav = 0.0; var ro = 0.0; var kk = 1.0;
    if (isT) {
      let valance = ext.y < 0.35 && edgeOK > 0.0;
      kk = ${k('tarp')} * select(mix(0.6, 1.2, smoothstep(1.2, 1.6, w.y)), 0.9, valance);
      let ts = select(clamp(small / 2.0, 0.5, 1.0), 0.5, valance);
      let A = mdL(MD_TARP, p + sd * 3.0, ${S('tarp')} * ts, fp);
      n = A.xy * 1.3; x = A.z * 0.6;
      if (small > 0.08) {
        let tagged = edgeOK > 0.0;
        let np = select(vec2f(1000.0), max(floor(ext / vec2f(select(1.5, 0.9, valance), 1.2) + 0.5), vec2f(1.0)), tagged);
        let bs = select(vec2f(1.2, 0.9), ext / np, tagged);
        let cell = floor(p / bs); let b = p / bs - cell;
        x += (mdH(cell + sid) - 0.5) * 0.3 * step(1.5, np.x * np.y);
        //
        let sw = sin(b * 3.14159); let cw = cos(b * 3.14159);
        let arc = (b.y - 0.3 - 0.25 * (1.0 - 4.0 * (b.x - 0.5) * (b.x - 0.5))) * 8.0;
        let fold = 1.6 * arc * exp(-arc * arc) * sw.x;
        n += vec2f(cw.x * sw.y, cw.y * sw.x) * 0.3 + vec2f((b.x - 0.5) * 2.0, 1.0) * fold * 0.3;
        x += (sw.x * sw.y - 0.4) * 0.3;
        let s2 = (fract(p / bs + 0.5) - 0.5) * bs; let si = floor(p / bs + 0.5);
        let lw = max(0.03 * max(ts, 0.7), fp * 2.0);
        let ok = select(vec2f(1), step(vec2f(0.5), si) * step(si, np - 0.5), tagged);
        let lap = max(mdLine(s2.x, lw * 2.0, fp) * ok.x, mdLine(s2.y, lw * 2.0, fp) * ok.y);
        let gr = max(mdLine(s2.x + lw * 1.3, lw * 0.5, fp) * ok.x, mdLine(s2.y + lw * 1.3, lw * 0.5, fp) * ok.y);
        n = n * (1.0 - 0.7 * lap) + vec2f(mdGroove(s2.x + lw * 1.3, lw * 0.6, fp) * ok.x, mdGroove(s2.y + lw * 1.3, lw * 0.6, fp) * ok.y) * 0.35;
        x = mix(x, x * 0.3, lap) + lap * 0.25 - gr * 0.8; cav = gr * 0.25;
      }
      if (edgeOK > 0.0) {
        let hem = mdLine(d - 0.05, 0.008, fp) * edgeOK;
        n += inward * mdGroove(d - 0.05, 0.012, fp) * 0.35 * edgeOK; x -= hem * 0.4; cav = max(cav, hem * 0.15);
      }
      ro = -x * 0.08;
    } else {
      kk = select(${k('cloth')}, ${k('sack')}, isS) * mdFar(fp);
      let sc = clamp(small / 0.45, 0.6, 1.8);
      let A = mdL(MD_CLOTH, p + sd * 3.0, ${S('cloth')} * clamp(sc, 0.7, 1.6), fp);
      let soft = select(select(1.0, 0.6, isS), 0.7, terry);
      n = A.xy * 1.1 * soft; x = A.z * 0.7 * soft; cav = sat(0.45 - A.w) * 0.5 * soft;
      if (isS) { let V = mdL(MD_WEAVE, p, 0.36, fp) * vec4f(vec3f(1.0 - near), 1.0); n += V.xy * 0.5; x += V.z * 0.5; cav += (1.0 - V.w) * 0.12 * (1.0 - near); x += 0.03 * (1.0 - near); }
      if (edgeOK > 0.0) {
        if (!isS) {
          let pitch = clamp(ext.x / 5.0, 0.06, 0.16);
          let D = mdDrape(p.x + sd * 3.0, p.y, pitch, sd * 20.0) * soft * mdHold(pitch * 0.3, fp) * edgeOK;
          n = n * 0.7 + vec2f(D.y * 0.35, 0.0); x = x * 0.7 + D.x * 0.2;
          let npan = max(floor(ext.x / 0.36 + 0.4), select(0.0, 3.0, ext.x > 0.55));
          if (npan >= 2.0 && !terry) {
            let pw = ext.x / npan; let si = floor(p.x / pw + 0.5); let s3 = p.x - si * pw;
            x += (mdH(vec2f(floor(p.x / pw), sid)) - 0.5) * 0.25;
            if (si > 0.5 && si < npan - 0.5) { let g = mdLine(s3, 0.006 * sc, fp); n.x += mdGroove(s3, 0.01 * sc, fp) * 0.4; x -= g * 0.7; cav = max(cav, g * 0.3); }
          }
        } else {
          //
          let cn = step(ext * 0.5, p); let v = mix(p, ext - p, cn); let r = length(v);
          let ph = atan2(v.y, max(v.x, 1e-4)) * 9.0 + sd * 30.0;
          let g = (1.0 - smoothstep(0.0, small * 0.5, r)) * smoothstep(0.0, 0.05, r) * edgeOK;
          n += vec2f(-v.y, v.x) / max(r, 1e-3) * (1.0 - 2.0 * cn) * cos(ph) * 0.3 * g;
          x += sin(ph) * 0.25 * g;
        }
        if (terry) { let b = e2.y - 0.06; x -= mdLine(b - 0.018, 0.036, fp) * 0.2 * edgeOK; }
        else { let hd = 0.03 * sc; let hem = mdLine(d - hd, 0.005 * sc, fp) * edgeOK;
          n += inward * mdGroove(d - hd, 0.008 * sc, fp) * 0.3 * edgeOK; x -= hem * 0.4; cav = max(cav, hem * 0.2); }
      }
      x += select(0.07, 0.04, isS);
    }
    n.y *= flip; if (swap) { n = n.yx; }
    var o = mdOut(n, x, ro, cav, 0.0, kk * G);
    if (near > 0.0 && !isT && !terry) {
      //
      let jute = isS && abs(aux - 1.0) < 0.5;
      var l = MD_YARN; var sz = ${S('yarn')}; var old = 20; var os = 0.2; var back = 0.6; var ck = vec2f(0.8, 1.0);
      if (isS) { l = select(MD_SACK, MD_JUTE, jute); sz = select(${S('sack')}, ${S('jute')}, jute); old = select(22, 40, jute); os = 0.3; back = 0.7; ck = vec2f(0.8, 0.9); }
      let w1 = near * sat(G);
      let V = mdL(l, uv + off * os, sz, fp);
      o.n += V.xy * ck.x * w1;
      o.col *= mdX(V.z * ck.y * w1, 0.08) * mdBack(old, uv / os + off, 4.0, back * w1);
      o.keep = 1.0 - back * w1;
    }
    return o;
  }

  let isW = mat == 8u; let isP = mat == 6u || mat == 7u || mat == 16u || mat == 25u; let isM = mat >= 1u && mat <= 4u;
  if (!(isW || isP || isM)) { return mdNone(); }
  var d = 1.0; var sd = seed; var halfW = 0.1; var halfL = 0.2; var lq = uv; var thin = false; 
  if (kind >= 2u) {
    let X = mdR(id, 1u); let Y = mdR(id, 2u); let Z = mdR(id, 3u);
    let Zx = cross(X.xyz, Y.xyz); sd = Z.y;
    let r = w - C.xyz; let l = vec3f(dot(r, X.xyz), dot(r, Y.xyz), dot(r, Zx)); let e = vec3f(X.w, Y.w, Z.x);
    if (kind == 2u) {
      let an = abs(vec3f(dot(n0, X.xyz), dot(n0, Y.xyz), dot(n0, Zx)));
      var a = l.xy; var h = e.xy;
      if (an.x > an.y && an.x > an.z) { a = l.yz; h = e.yz; } else if (an.y > an.z) { a = l.xz; h = e.xz; }
      if (h.x < h.y) { a = a.yx; h = h.yx; }
      let g = max(h - abs(a), vec2f(0));
      d = min(g.x, g.y); lq = a; halfL = h.x; halfW = h.y; thin = e.z < 0.05;
    } else if (kind == 3u) {
      let rr = length(l.yz); let isCap = abs(dot(n0, X.xyz)) > 0.7;
      d = select(max(e.x - abs(l.x), 0.0), max(e.y - rr, 0.0), isCap);
      lq = vec2f(atan2(l.z, l.y) * e.y, select(l.x, rr, isCap)); halfW = e.x; halfL = e.y;
    }
  }
  let R = mdH3(vec2f(sd * 613.0, 5.0));
  if (isW) {
    var pl = 0.0; var jx = 0.0;
    if (kind == 2u && halfW > 0.11 && thin) {
      let np = floor(halfW * 2.0 / 0.13 + 0.5); let pw = halfW * 2.0 / np; let a = lq.y + halfW;
      pl = clamp(floor(a / pw), 0.0, np - 1.0); let ji = floor(a / pw + 0.5);
      if (ji > 0.5 && ji < np - 0.5) { jx = mdLine(a - ji * pw, max(0.003, fp) * 1.2, fp); }
    }
    let PR = mdH(vec2f(sd * 613.0 + pl * 7.0, 11.0));
    let A = mdL(MD_GRAIN, uv + off * 0.5 + pl * vec2f(0.17, 0.23), 0.5, fp);
    var n = A.xy * 1.2; var x = A.z * 1.3;
    let rub = smoothstep(0.0, 0.6, mdVn(vec2f(lq.x * 7.0, lq.y * 20.0) + sd * 50.0 + pl * 3.0) + 0.35 * (1.0 - smoothstep(0.0, 0.04, d)) + (m.x - 0.3) * 0.5);
    x = x * (1.0 - 0.3 * rub) + (PR - 0.5) * 0.4 + (rub - 0.3) * 0.3 - jx * 1.2 - 0.01;
    var o = mdOut(n, x, (A.w - 0.55) * 0.15 - (rub - 0.3) * 0.1, jx * 0.4 + sat(A.w - 0.6) * 0.4, 0.2, ${k('wood')} * G * mdFar(fp));
    if (near > 0.0) {
      let w1 = near * sat(G) * (1.0 - 0.4 * rub);
      let V = mdL(MD_FIBRE, uv + off * 0.37 + A.xy * 0.002, ${S('fibre')}, fp);
      o.n += V.xy * 1.0 * w1; o.col *= mdX(V.z * 1.0 * w1 + 0.02 * w1, 0.25); o.rough += V.w * 0.12 * w1;
    }
    return o;
  }
  if (isP) {
    //
    var x = (R.x - 0.5) * 0.3; var jx = 0.0;
    let A = mdL(MD_SCOUR, uv + off * 2.0, 0.8, fp);
    x += A.z * 0.35;
    if (kind == 2u && halfW > 0.1 && mat <= 7u) {
      let np = max(1.0, floor(halfW * 2.0 / 0.3 + 0.5)); let pw = halfW * 2.0 / np; let a = lq.y + halfW;
      let ji = floor(a / pw + 0.5);
      x += (fract(floor(a / pw) * 0.5 + sd) - 0.5) * 0.4;
      if (ji > 0.5 && ji < np - 0.5) { jx = mdLine(a - ji * pw, 0.008, fp); }
    }
    return mdOut(A.xy * 0.6, x - jx * 1.0, -A.z * 0.08 + (R.y - 0.5) * 0.08, jx * 0.3, 0.0, ${k('paint')} * G);
  }
  //
  let pot = kind == 3u && halfL > 0.05;
  let A = mdL(MD_METAL, uv + sd * 3.0, select(${S('metal')}, 0.6, pot), fp);
  var x = A.z * select(0.8, 0.5, pot) + (R.x - 0.5) * 0.15; var jx = 0.0;
  if (kind == 2u && halfW > 0.08) {
    let np = max(1.0, floor(halfL * 2.0 / 0.45 + 0.5)); let pw = halfL * 2.0 / np; let a = lq.x + halfL; let ji = floor(a / pw + 0.5);
    x += (mdH(vec2f(floor(a / pw), sd * 77.0)) - 0.5) * 0.25 * step(1.5, np);
    if (ji > 0.5 && ji < np - 0.5) { jx = mdLine(a - ji * pw, 0.006, fp); }
  }
  let fade = 1.0 - 0.5 * smoothstep(0.0035, 0.007, fp);
  return mdOut(A.xy * select(1.0, 0.6, pot), x - jx, -A.z * 0.06, jx * 0.3, 0.06, ${k('metal')} * G * fade);
}

//
//
fn mdPut(s0: Surf, o: MdO) -> Surf {
  var s = s0;
  let c = o.col * (1.0 - 0.6 * sat(o.cav));
  s.alb = min(s.alb * c, max(s.alb, vec3f(0.95)));
  s.f0 = min(s.f0 * mix(vec3f(1), c, s.metal), max(s.f0, vec3f(0.95)));
  s.nts = normalize(vec3f(s.nts.xy / max(s.nts.z, 0.3) * o.keep + o.n / max(u.k8.x, 0.3), 1.0));
  s.rough = clamp(s.rough + o.rough, min(s.rough, 0.05), 1.0);
  s.coatRough = clamp(s.coatRough + o.rough * 0.6, min(s.coatRough, 0.03), 1.0);
  return s;
}
var<private> g_mdId: u32; var<private> g_mdX: vec3f; var<private> g_mdY: vec3f; var<private> g_mdM: vec4f;
fn mdSurf(s: Surf, si: SurfIn) -> Surf {
  let mat = si.mat;
  if (u.k3.z > 0.5 || !((mat >= 1u && mat <= 8u) || mat == 14u || mat == 16u || (mat >= 20u && mat <= 22u) || mat == 25u)) { return s; }
  let on = mdOn(); if (on <= 0.0) { return s; }
  return mdPut(s, mdEval(g_mdId, mat, si.wp, si.wn, si.uv, mdFoot(length(g_mdX), length(g_mdY)), g_mdM, si.aux, si.seed, on));
}
//
fn mdPanel(s0: Surf, si: SurfIn) -> Surf {
  var s = s0;
  if (u.k3.z > 0.5 || si.mat != 67u) { return s; }
  let fp = mdFoot(length(g_mdX), length(g_mdY));
  let pk = mdOn() * ${k('gain')} * ${k('panel')} * (1.0 - smoothstep(0.006, 0.015, fp));
  if (pk <= 0.0) { return s; }
  let w = si.wp; let n0 = si.wn;
  let onX = abs(n0.x) > abs(n0.z) || (w.x > -0.79 && w.z < -3.285 && w.z > -4.6);
  let ex = select(vec3f(1, 0, 0), vec3f(0, 0, 1), onX);
  let mu = select(w.x + 1.33, w.z + 4.62, onX); let mv = 0.904 - w.y;
  let np = select(1.0, 3.0, onX); let pw = select(0.555, 1.345, onX) / np;
  let pc = clamp(floor(mu / pw), 0.0, np - 1.0);
  let S = mdL(MD_SCOUR, vec2f(mu, mv) + pc * 0.17, 0.45, fp);
  var x = S.z * 0.9 - 0.04 + (mdH(vec2f(pc, select(4.0, 9.0, w.x < -1.05))) - 0.5) * 0.3 * step(1.5, np);
  var n = S.xy * 0.6;
  let sj = floor(mu / pw + 0.5); let s3 = mu - sj * pw;
  if (sj > 0.5 && sj < np - 0.5) {
    x -= 1.0 * mdLine(s3, 0.005, fp); n.x += mdGroove(s3, 0.008, fp) * 0.4;
    let rv = vec2f(s3 - 0.014, (fract(mv / 0.07) - 0.5) * 0.07) / 0.006;
    n += rv * (1.0 - smoothstep(0.7, 1.1, length(rv))) * step(0.04, mv) * 0.8 * mdHold(0.006, fp);
  }
  let t = mdX(x * pk, 0.1);
  s.alb *= t; s.f0 = min(s.f0 * t, max(s.f0, vec3f(0.95))); s.rough = clamp(s.rough - S.z * 0.06 * pk, 0.05, 1.0);
  s.nts = normalize(s.nts + (ex * n.x - vec3f(0, n.y, 0)) * pk);
  return s;
}
`;
}

export function shade(code, first, K = MK, live = false) {
  if (code.includes('fn mdSurf(')) return code;
  let c = code;
  const rep = (a, b) => {
    if (!c.includes(a)) throw new Error('anchor ' + a.slice(0, 50));
    c = c.replace(a, () => b);
  };
  const call = c.includes('var s = surfAll(si);') ? 'surfAll' : 'surfEval';
  rep('@location(10) ex: vec2f,', '@location(10) ex: vec2f, @location(15) @interpolate(flat) mdId: u32,');
  rep(
    'r.vis = unpack4x8unorm(VB[o + 12u]);',
    'r.vis = unpack4x8unorm(VB[o + 12u]); r.mdId = select(0u, VB[o + 13u], (cw >> 24u) < 40u && VB[o + 13u] <= 16000u);',
  );
  const pre = 'g_mdId = i.mdId; g_mdX = dpx; g_mdY = dpy; g_mdM = i.m;\n  ';
  if (call === 'surfAll') {
    rep('var s = surfAll(si);', pre + 'var s = surfAll(si);');
    rep('if (si.mat < 66u) { return surfEval(si); }', 'if (si.mat < 66u) { return mdSurf(surfEval(si), si); }');
    rep(
      's.nts = select(si.wn, normalize(g_wn), dot(g_wn, g_wn) > 0.1);\n  return s;',
      's.nts = select(si.wn, normalize(g_wn), dot(g_wn, g_wn) > 0.1);\n  return mdPanel(s, si);',
    );
  } else rep('var s = surfEval(si);', pre + 'var s = surfEval(si);\n  s = mdSurf(s, si);');
  rep('@fragment fn fs(', lib(first, K, live) + '@fragment fn fs(');
  return c;
}
