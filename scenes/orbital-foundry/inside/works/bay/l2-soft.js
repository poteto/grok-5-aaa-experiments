import { off } from '../l2/kit.js';
import { MID, AW, NB, DEPTH as TD, layoutRows, table, pieces } from './l2-soft-atlas.js';
import { GEN, SLOPE, FT, FINE } from './l2-soft-gen.js';
const f = (v) => (+v).toFixed(4),
  SIG =
    '(s0: S, kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S',
  SIG2 = SIG.replace(') -> S', ', q: vec2f, mac: vec4f, mid: vec4f) -> S'),
  live = () => !off('soft') && globalThis.__l2?.surfaces?.['soft.mid'],
  STREAM = {
    'soft.mid': {
      tile: AW,
      texel: MID,
      far: 0,
      pack: 'raw',
      detail: GEN,
      layout: layoutRows,
      fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
      relief: { depth: 0.01, channel: 'w', reach: 0.04, maxPx: 10, steps: 0.6 },
    },
    'soft.fine': {
      tile: FT,
      texel: FT / 2560,
      far: 0,
      layers: FINE,
      pack: 'raw',
      detail: GEN,
      layout: [0, 0, 0, 0],
      fallback: { raw: [0.5, 0.5, 0.5, 0] },
    },
  },
  BUDGET = {
    kind: 'texture',
    cost: [
      [0, 0],
      [1, 0.6],
    ],
    weight: 1,
    min: 0,
    max: 1,
  };
async function bakes(device, mips, bake) {
  const G = globalThis;
  if (!live() || G.__cfg?.stream?.off || !G.__texkit?.texPass) return bake(device, mips);
  try {
    await G.__stream?.ready?.();
  } catch {
    return bake(device, mips);
  }
  if (!G.__texkitReg?.live?.sb && !G.__streamReg?.live) return bake(device, mips);
  const t = device.createTexture({
    size: [1, 1, 9],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  return (
    device.queue.writeTexture(
      { texture: t },
      new Uint8Array(36).fill(128),
      { bytesPerRow: 4, rowsPerImage: 1 },
      [1, 1, 9],
    ),
    t
  );
}
const cases = (src) =>
  src.replace(
    /case\s+[\d u,]+:\s*\{/g,
    (m) => `${m}
      if (l2sOn()) { s = l2sShade(s, kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N, q, mac, mid); break; }`,
  );
function softWgsl({ stream }) {
  if (!stream || !live())
    return `fn l2sOn() -> bool { return false; }
fn l2sShade${SIG2} { return s0; }
fn l2sCapOn() -> bool { return false; }
fn l2sCap(s: S, c0: vec3f, uv: vec2f) -> S { return s; }`;
  const { idx, flat } = table(),
    v4 = (a) => `vec4f(${a.map(f).join(',')})`,
    rows = flat.map((p) => v4([p.ox, p.oy, p.w, p.h]) + ',' + v4([...p.c, p.r + p.seed * 4])).join(`,
`),
    tiles = pieces()
      .slice(0, 15)
      .map((p) => v4([p.ox, p.oy, p.w, p.h]))
      .join(',');
  return `
fn l2sH(x: f32, y: f32, s: u32) -> f32 {
  var h = (u32(i32(x) + 4096) * 0x8da6b343u) ^ (u32(i32(y) + 4096) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
const L2S_I = array<u32, ${NB}>(${idx.map((v) => v + 'u').join(',')});
const L2S_T = array<vec4f, ${flat.length * 2}>(${rows});
const L2S_S = array<vec4f, 15>(${tiles});
fn l2sOn() -> bool { return true; }
//                                                         
fn l2sCapOn() -> bool { return true; }
fn l2sCap(s0: S, c0: vec3f, uv: vec2f) -> S {
  var s = s0; let k = 1.0 - smoothstep(0.0008, 0.0016, fp);
  s.alb = c0; s.bump = vec2f(0.0);
  if (k > 0.0) {
    let D = tx_layer(TX_soft_fine, uv, 3u, gdx, gdy);
    s.alb *= mix(1.0, 1.0 + (D.z * 2.0 - 1.0) * 1.6, k); s.bump = (D.xy * 2.0 - 1.0) * ${f(SLOPE)} * k;
    s.rough += (D.z - 0.5) * 0.3 * k;
  }
  return s;
}
fn l2sMir(x: f32, n: f32) -> f32 { return abs(fract(x / (2.0 * n)) * 2.0 - 1.0) * n; }
//                                            
fn l2sFind(sd: f32, ext: vec2f, P: vec3f) -> vec3f {
  let id = u32(round(sd * 4095.0)); let e = L2S_I[id % ${NB}u]; let b = e >> 4u;
  for (var i = 0u; i < min(e & 15u, ${TD}u + u32(max(-u.k.x, 0.0))); i++) {
    let A = L2S_T[(b + i) * 2u]; let C = L2S_T[(b + i) * 2u + 1u]; let sid = floor(C.w / 4.0);
    if (u32(sid) == id && all(abs(A.zw - ext) < vec2f(0.002)) && distance(P, C.xyz) < C.w - sid * 4.0) { return vec3f(A.xy, 1.0); }
  }
  return vec3f(0.0);
}
fn l2sShade${SIG2} {
  var s = s0;
  let qq = saturate(l2Q());
  let hasE = ext.x > 0.0; let wk = u.k2.y;
  let lum = dot(c0, vec3f(0.3, 0.6, 0.1));
  let geo = (l2Slot & 256u) != 0u;  //                                                   
  let sharp = 1.0 - 0.2 * qq * (1.0 - smoothstep(0.0006, 0.0012, fp));
  var dx = gdx * sharp; var dy = gdy * sharp;
  let la = length(gdx); let lb = length(gdy);
  let farK = smoothstep(0.0015, 0.003, max(min(la, lb), max(la, lb) / 3.0));
  let off = fract(sd * 7.31) * 0.4;
  let w = select(0.04, ext.y, hasE);
  var ed = vec2f(9.0); if (hasE) { ed = min(uv, ext - uv); }
  let e = max(min(ed.x, ed.y), 0.0);
  var sc = vec2f(1.0);
  let grimeC = vec3f(0.62, 0.58, 0.52);

  if (kind == 2u || kind == 10u) {
    let quilt = kind == 10u; let coat = !quilt && ex > 1.5 && ex < 2.5; let plain = !quilt && ((ex > 0.5 && ex < 1.5) || ex > 4.5);
    let dark = lum < 0.2;
    var F = vec3f(0.0); if (hasE) { F = l2sFind(sd, ext, P); }
    var a = uv + F.xy;
    let pick = u32(h1(floor(sd * 4095.0) + floor(ext.x * 300.0) * 7.0) * 64.0);
    if (F.z < 0.5) {
      var k = 0u;
      if (quilt) { k = select(7u, 8u, dark); }
      else if (coat) { k = select(5u, 14u, ext.x > 0.65); }
      else if (plain) { k = 6u; }
      else if (ext.y > ext.x * 1.2) { k = select(12u, 13u, dark); }
      else if (ext.x > 0.7) { k = select(select(9u, 11u, (pick & 1u) == 1u), 10u, dark); }
      else { k = select(pick % 3u, 3u + pick % 2u, dark); }
      let S = L2S_S[k];
      if (quilt) { a = S.xy + vec2f(f32(pick % 2u), f32((pick >> 1u) % 2u)) * 0.2 + fract(uv); }
      else if (!hasE) { a = S.xy + vec2f(l2sMir(uv.x, S.z), l2sMir(uv.y, S.w)); }
      else { sc = S.zw / ext; a = S.xy + clamp(uv, vec2f(0.0), ext) * sc; dx *= sc; dy *= sc; }
    }
    //                                                                                          
    let fg = exp2(0.8 * farK);
    dx *= fg; dy *= fg;
    var D: vec4f; var sh = 1.0; var shift = vec2f(0.0);
    if (qq > 0.05 && !geo && fp < 0.0025) { let R = tx_relief(TX_soft_mid, a, 0u, dx, dy, tx_reliefTS(l2V, hdT, hdB, N), tx_reliefTS(l2L, hdT, hdB, N)); D = vec4f(R.s.color, R.s.rough); sh = R.shadow; shift = (R.uv - a) / sc; } else { D = tx_sample(TX_soft_mid, a, dx, dy); }
    var g = (D.xy * 2.0 - 1.0) * ${f(SLOPE)}; var c = max(1.0 + (D.z * 2.0 - 1.0) * 1.3, 0.3);
    //                                                                  
    if (geo && !quilt) { g *= 0.7 * select(0.85, 1.0, F.z > 0.5); c = mix(1.0, c, select(0.85, 1.0, F.z > 0.5)); }
    g *= select(1.4, 1.0, quilt);
    var thr = 0.0;
    //                                                 
    let near = 0.0022 * (0.7 + 0.6 * qq);
    let kf = 1.0 - smoothstep(near * 0.6, near, fp);
    if (kf > 0.0) {
      let p = uv + shift;
      var fa = p + vec2f(off, off * 1.7); var L = select(0u, 1u, ((pick & 4u) != 0u && !plain) || (ex > 2.5 && ex < 3.5));
      if (quilt) { fa = p; L = 2u; }
      let E = tx_layer(TX_soft_fine, fa, L, gdx * sharp, gdy * sharp);
      let kk = kf * select(1.0, 0.6, coat);
      g += (E.xy * 2.0 - 1.0) * 2.2 * kk;
      c *= mix(1.0, E.z * 2.0, kk); thr = E.w * kf;
    }
    //                                         
    let kn = 1.0 - smoothstep(0.0015, 0.003, fp);
    var hole = 0.0;
    let dirE = sdEdge(uv, ext, ed); let along = select(uv.x, uv.y, ed.x < ed.y);
    if (!quilt && hasE) {
      let minsz = min(ext.x, ext.y); let cs = select(vec2f(1.0), vec2f(-1.0), uv > ext * 0.5);
      let kc = select(1.0, 0.8, plain) * smoothstep(0.015, 0.03, e);
      if (qq > 0.05 || kn > 0.0) {
        var tc = sdCorner(ed - min(0.04, minsz * 0.08), min(0.3, minsz * 0.5), fp, floor(sd * 500.0) + dot(cs, vec2f(1.0, 3.0))) * cs * 0.8;
        tc += sdSpan(uv, ext, fp, floor(sd * 700.0) + floor(ext.x * 97.0)) * 0.5;
        g += tc * kc * max(kn, qq * 0.8) * select(1.0, 0.5, geo);
      }
      let es = sd + select(0.0, 0.5, ed.x < ed.y) + dot(dirE, vec2f(0.13, 0.29));
      if (e < 0.1 && !coat && kn > 0.0) {
        let pu = sdPucker(along, e - 0.018, 0.05, 0.08, fp, es) * smoothstep(0.4, 0.6, mid.z + 0.05);
        g += sdMap(vec2f(pu.x * 0.5, 0.0), dirE) * kc * kn;
      }
      if (e < 0.03 && ex < 4.5 && kn > 0.0) {
        let bound = !coat && !plain;
        let d1 = e - select(select(0.012, 0.02, coat), 0.011, bound); let d2 = select(9.0, e - 0.0055, bound);
        let st = sdStitch(along + select(0.0, 0.002, abs(d2) < abs(d1)), select(d1, d2, abs(d2) < abs(d1)), 0.005, 0.0008, fp, es);
        let lip = (e - 0.0165) / max(0.0022, fp);
        g = g * (1.0 - 0.7 * (1.0 - smoothstep(0.016, 0.02, e)) * kn) + sdMap(st.g + vec2f(0.0, -exp(-lip * lip) * 0.6 * select(0.0, 1.0, bound)), dirE) * kn;
        thr = st.cov * kn; hole = (st.hole * 0.5 + st.groove * 0.12) * kn;
      }
    }
    let cl = T(2, q, 1.3);
    var alb = c0 * (0.96 + 0.07 * sd) * (0.96 + 0.08 * cl.w) * 0.974;
    let dirt = smoothstep(0.48, 0.8, mac.w * 0.6 + mid.w * 0.4) * wear * (0.6 + 0.8 * wk);
    alb = mix(alb, alb * vec3f(0.76, 0.745, 0.72), saturate(dirt) * 0.5) * 0.997;
    let soil = (1.0 - smoothstep(0.0, 0.12, e)) * smoothstep(0.35, 0.7, mid.y) * wear * wk;
    alb = mix(alb, alb * vec3f(0.72, 0.71, 0.69), saturate(soil) * 0.6);
    alb *= 1.0 - (fract(sd * 7.7) - 0.5) * 0.16 * wk;
    alb *= 1.0 - saturate(0.5 - cl.z) * 0.15;
    var b = g2(cl) * select(0.15, 0.1, quilt);
    if (coat) { b = g2(cl) * 0.3; }
    var fine = g * (1.0 + aux * 0.5);
    if (quilt) {
      //                                                                                  
      let p = vec2f(uv.x + uv.y, uv.x - uv.y) / 0.2; let fq = fract(p) - 0.5;
      let d = (0.5 - max(abs(fq.x), abs(fq.y))) * 0.2;
      let cellv = h2(floor(p) + floor(sd * 100.0));
      let gq = fq * 2.0; let g3 = gq * gq * gq; let pp = max(1.0 - g3 * gq, vec2f(0.0)); let o2 = 1.0 - gq * gq;
      let dome = sqrt(pp.x * pp.y) * 0.4 + sqrt(max(o2.x * o2.y, 0.0)) * 0.6;
      let sl = -(g3 * pp.yx * 0.8 + gq * o2.yx * 0.9) / max(dome, 0.45) * 0.21 * (0.7 + 0.6 * cellv);
      let kq = sdVis(0.05, fp); let kc = 1.55;
      let val = exp(-d / 0.009); let grv = ln(d, 0.0022);
      alb *= 0.975 + (dome - 0.676) * 0.22 * kc * mix(0.6, 1.0, kq) + (cellv - 0.5) * 0.06;
      alb *= 1.0 + (0.035 - grv * 0.28 - val * 0.14) * kc;
      s.ao = 0.95 + ((dome - 0.676) * 0.2 - grv * 0.15 - val * 0.12) * kc;
      //                             
      let sx = (fract(p + 0.5) - 0.5) * 0.14142;
      let pin = sign(sx) * exp(-abs(sx) / max(0.006, fp)) * select(0.5, 0.4, geo) * sdVis(0.012, fp);
      let pl = sl * kq * select(1.3, 0.7, geo) + pin;
      fine += vec2f(pl.x + pl.y, pl.x - pl.y) * 0.7071;
    } else if (ex > 3.5 && ex < 4.5) {
      let cx = (fract(uv.x / 0.1 + 0.5) - 0.5) * 0.1; let ch = fract(uv.x / 0.1); let kc = sdVis(0.05, fp);
      fine.x += cos(ch * 3.14159) * 0.5 * kc * select(1.0, 0.5, geo);
      alb *= 1.02 + (sqrt(max(sin(ch * 3.14159), 0.0)) - 0.763) * 0.2 * kc - ln(cx, 0.0015) * 0.25;
    }
    if (!quilt && (ex < 0.5 || ex > 2.5)) {
      //                                                                        
      let bind = 1.0 - smoothstep(0.016, 0.018 + fp, e);
      alb = mix(alb, c0 * vec3f(0.86, 0.84, 0.8), bind * 0.8);
      let lip = ln(e - 0.019, 0.003);
      b = b * (1.0 - bind * 0.6) + dirE * lip * 0.6;
      s.ao -= lip * 0.3;
      alb *= 1.0 - ln(e - 0.011, 0.0009) * 0.3 * (1.0 - kn * 0.7) - lip * 0.1;
      fine *= 1.0 - bind * 0.8 * (1.0 - kn);
    } else if (plain && ex < 1.5) { alb *= 1.0 - ln(e - 0.012, 0.0012) * 0.15; }
    //                                            
    alb *= c * select(1.005, 0.96, quilt) * sdFill(fine, select(1.0, 0.7, quilt));
    alb *= 1.0 - hole;
    alb = mix(alb, select(sdThread(c0) * select(0.85, 1.0, lum < 0.15), sdThread(c0) * 1.25, quilt), saturate(thr * 1.1) * 0.9);
    let cav = saturate((1.0 - c) * 2.5);
    s.ao *= 1.0 - cav * 0.3;
    s.ao *= mix(1.0, 0.8 + 0.25 * sh, qq * step(fp, 0.0025) * select(1.0, 0.0, geo));
    s.bump = b + fine; s.alb = alb * (1.0 - aux * 0.3); s.ao *= 1.0 - aux * 0.4;
    s.rough = r0 + (c - 1.0) * 0.1; s.sheen = select(0.6, 0.2, coat);
    return s;
  }

  var strip = -1; var L = 6u; var a = vec2f(uv.x + off, uv.y);
  let foam = kind == 4u && ex > 0.5 && ex < 1.5;
  if (kind == 18u) { L = 7u; a = uv; }
  else if (kind == 3u) {
    L = 4u; strip = 0; sc.y = 0.04 / max(w, 0.012);
    if (ex > 0.5 && ex < 1.5) { strip = 2; sc.y = 0.022 / max(w, 0.01); }
    else if (ex > 1.5 && ex < 2.5 && w > 0.012) { strip = 1; }
    a.y = f32(strip) * 0.1 + 0.05 + clamp((uv.y - w * 0.5) * sc.y, -0.04, 0.04);
  } else if (foam) { L = 5u; a = 0.22 + vec2f(l2sMir(uv.x, 0.16), l2sMir(uv.y, 0.16)); }
  else if (kind == 21u) {
    L = 5u; a = vec2f(uv.x + off, 0.02 + l2sMir(uv.y, 0.16));
    if (ex > 0.5) { a = 0.02 + vec2f(l2sMir(uv.x, 0.16), 0.2 + l2sMir(uv.y, 0.16)); }
  } else if (kind == 22u) {
    let circ = select(0.096, ext.y, hasE);
    if (ex > 1.5) { strip = 9; sc.y = 0.08 / circ; a.y = uv.y * sc.y; }
    else { L = 3u; let want = select(0.1, 0.05, ex > 0.5); sc = vec2f(0.0177 / (circ / max(1.0, round(circ / want)))); }
  }
  let tf = exp2(0.5 * farK);
  var D = vec4f(0.5, 0.5, 0.5, 0.0);
  let near2 = kind == 21u || foam; let kr = select(1.0, 1.0 - smoothstep(0.0014, 0.002, fp), near2);
  //                                               
  if (L == 3u) {
    //                                   
    let R = mat2x2f(1.0, 1.0, -1.0, 1.0) * sc.x;
    D = tx_layer(TX_soft_fine, R * a, L, R * dx * tf, R * dy * tf);
    let gb = transpose(R) * (D.xy - 0.5) / (sc.x * 1.414); D = vec4f(gb + 0.5, D.zw);
  } else if (kr > 0.0 && (kind != 4u || foam)) { D = tx_layer(TX_soft_fine, a, L, dx * sc * tf, dy * sc * tf); }
  let g = (D.xy * 2.0 - 1.0) * ${f(SLOPE)} * kr; let c = mix(1.0, D.z * 2.0, kr); let m = D.w * kr;
  if (kind == 18u) {
    s.bump = g + g2(T(2, q, 2.0)) * 0.2;
    s.alb = c0 * 0.85 * c * (0.9 + 0.2 * mac.y);
    s.ao = 0.7 + 0.3 * m; s.rough = r0 + (mid.y - 0.5) * 0.2;
    return s;
  }
  if (kind == 3u) {
    let v = uv.y / w;
    var alb = c0 * (0.9 + 0.15 * mid.y) * 0.974 * c;
    let edge = 1.0 - smoothstep(0.0, 0.12, min(v, 1.0 - v));
    alb *= 1.0 - edge * 0.25;
    var b = vec2f(0.0, (v - 0.5) * 0.5 * edge) + g;
    if (hasE && w > 0.012) {
      let vc = clamp(v, 0.0, 1.0) * 2.0 - 1.0;
      b.y -= vc * 0.2; alb *= 1.04 - 0.12 * vc * vc;
      if (!geo && strip != 2) {
        let r = l2sH(floor(uv.x / 0.25), 5.0, u32(round(sd * 4095.0)));
        let env = sin(fract(uv.x / 0.25) * 3.14159) * select(0.0, 1.0, r > 0.55) * sdVis(0.04, fp) * select(1.0, 0.3, strip == 1);
        let ph = uv.x / 0.05 * 6.2832 + (vc * 0.5 + 0.5) * 1.5 + r * 6.0;
        b.x += cos(ph) * 0.2 * env; alb *= 1.0 + sin(ph) * 0.06 * env;
      }
    }
    let dirt = smoothstep(0.45, 0.75, mid.w * 0.6 + mac.w * 0.4) * (wear + 0.5 * wk); alb = mix(alb, alb * grimeC, saturate(dirt) * 0.7);
    var rgh = r0;
    if (strip == 2) {
      let zw = min(0.0035, w * 0.2); let band = sdBox(uv.y - w * 0.5, zw, fp);
      let zc = mix(c0, vec3f(0.4), 0.5);
      alb = mix(alb, zc * 1.02 * c, max(band, m)); rgh = mix(rgh, 0.45, band);
    } else if (strip == 1) {
      alb = mix(alb, sdThreadW(c0), m * 0.9); rgh -= m * 0.1;
    }
    if (ex > 2.5 && hasE) {
      let gx = (uv.x / ext.x - 0.5) * 4.0; alb *= 1.04 - exp(-gx * gx) * 0.12 * wk;
      let hs = vec2f(min(w * 0.4, ext.x * 0.5 - 0.005), w * 0.5 - 0.005);
      let ctr = select(hs.x + 0.006, ext.x * 0.5, ext.x < w * 1.8); let bx = min(uv.x, ext.x - uv.x);
      if (bx < ctr + hs.x + 0.005) { let bt = sdBartack(vec2f(bx - ctr, uv.y - w * 0.5), hs, fp, sd); alb = mix(alb, sdThreadW(c0), bt * 0.95); b = mix(b, vec2f(0.3), bt); }
    }
    s.alb = alb * sdFill(b, 0.8); s.bump = b; s.rough = rgh; s.sheen = 0.5;
    return s;
  }
  if (kind == 21u) {
    let n = T(0, q, 30.0);
    var alb = c0 * (0.8 + 0.4 * n.z) * c; var b = (n.yz - 0.5) * 0.5 + g * 0.6; var rgh = 0.95;
    if (ex > 0.5) { alb = c0 * (0.9 + 0.2 * n.z) * c; b = g * 0.6; rgh = r0; }
    if (hasE && min(ext.x, ext.y) > 0.015 && e < 0.008) {
      let dirE = sdEdge(uv, ext, ed); let st = sdStitch(select(uv.x, uv.y, ed.x < ed.y), e - 0.003, 0.004, 0.0006, fp, sd);
      alb = mix(alb * (1.0 - st.groove * 0.15), sdThread(c0), st.cov * 0.5); b += sdMap(st.g, dirE);
    }
    s.alb = alb; s.bump = b; s.rough = rgh; s.sheen = 0.4;
    return s;
  }
  if (kind == 22u) {
    if (strip == 9) {
      s.alb = mix(c0 * 0.85 * c, mix(vec3f(0.5, 0.45, 0.36), c0 * 0.6, 0.3), m); s.bump = g; s.rough = mix(r0, 0.8, m); s.ao = 1.0 - saturate(1.0 - c) * 0.5;
      return s;
    }
    s.alb = c0 * 0.85 * (1.0 + (c - 1.0) * 1.3); s.bump = g * 1.2; s.rough = r0 - (c - 1.0) * 0.2; s.ao = 1.0 - saturate(1.0 - c) * 0.6;
    if (m0 <= 0.5) { s.sheen = 0.3; }
    return s;
  }
  //                    
  let wr = T(4, q, 2.0);
  var alb = c0 * (0.9 + 0.2 * mid.y);
  var r = r0 + (mid.y - 0.5) * 0.15 + (mac.x - 0.5) * 0.1;
  let dust = smoothstep(0.5, 0.8, wr.z) * wear;
  alb = mix(alb, vec3f(0.2, 0.19, 0.18), dust * (0.12 + 0.15 * wk)); r += dust * 0.15 + wr.y * 0.1;
  alb = mix(alb, alb * grimeC, smoothstep(0.5, 0.75, mac.w) * 0.5 * wk * step(0.2, c0.x));
  alb *= c;
  if (ex > 2.5) {
    let lay = (uv.x / 0.12 + uv.y / w * 2.0) * 6.283; let k = sdVis(0.02, fp);
    s.bump = vec2f(cos(lay) * 0.04 * k, 0.0); alb *= 1.0 + sin(lay) * 0.03 * k;
  } else if (foam) {
    let n = T(0, q, 25.0); s.bump = (n.yz - 0.5) * 0.8 + g * 0.5; alb *= 0.8 + 0.4 * n.z;
  } else {
    let n = T(3, q, 5.0); s.bump = (vec2f(n.w, mid.z) - 0.5) * 0.06;
    if (ex > 1.5) { let ph = uv.x / 0.005 * 6.283; let k = sdVis(0.003, fp); s.bump += vec2f(cos(ph) * 0.6 * k, 0.0); alb *= 1.0 + sin(ph) * 0.2 * k; }
  }
  s.alb = alb; s.rough = r;
  return s;
}
`;
}
function wgsl({ stream }) {
  return !stream || !live()
    ? ''
    : `fn l2soft${SIG} {
  var s = s0;
  if (kind != 6u) { return s; }
  let k = 1.0 - smoothstep(0.00025, 0.0005, fp);
  if (k <= 0.0) { return s; }
  let px = 1.0 / 3072.0; let lw = vec3f(0.3, 0.59, 0.11);
  let c = textureSampleLevel(at, smc, uv, 0.0).rgb;
  var lo = c; var hi = c; var l0 = dot(c, lw); var l1 = l0; var avg = vec3f(0.0);
  for (var j = 0; j < 8 + i32(max(-u.k.x, 0.0)); j++) {
    let an = f32(j) * 0.785398; let d = vec2f(cos(an), sin(an)) * px;
    let t = textureSampleLevel(at, smc, uv + d * 1.1, 0.0).rgb; let l = dot(t, lw);
    if (l < l0) { l0 = l; lo = t; } if (l > l1) { l1 = l; hi = t; }
    avg += textureSampleLevel(at, smc, uv + d * 0.5, 0.0).rgb;
  }
  let x = (dot(mix(c, avg / 8.0, 0.5), lw) - l0) / max(l1 - l0, 1e-3);
  let wd = clamp(fp / px * 0.6, 0.12, 0.5);
  let o = mix(c, mix(lo, hi, smoothstep(0.5 - wd, 0.5 + wd, x)), smoothstep(0.15, 0.35, l1 - l0));
  let G = tx_layer(TX_soft_fine, uv, 0u, gdx, gdy);
  let n = textureSampleLevel(tx, sm, (P.xy + P.z * 0.7) * 3.0, 0, 2.0);
  let t = o * o * 0.85 * (0.93 + 0.1 * n.y) * mix(vec3f(1.0), vec3f(0.8, 0.77, 0.72), smoothstep(0.45, 0.75, n.w) * 0.8 * u.k2.y);
  s.alb = mix(s.alb, t * mix(1.0, G.z * 2.0, 0.15), k);
  s.rough += (G.z - 0.5) * 0.3 * k;
  return s;
}`;
}
export { BUDGET, STREAM, bakes, cases, softWgsl, wgsl };
