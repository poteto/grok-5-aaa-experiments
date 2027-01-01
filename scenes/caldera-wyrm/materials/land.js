import LOOK from './look.js';
export const loadLand = async (W) => {
  const M = W.groundAux;
  if (!M) return null;
  const n = M[0].length,
    o = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) o[i * 4 + c] = Math.max(0, Math.min(255, M[c][i] * 255));
  return o;
};
const f = (x) => (+x).toFixed(3);

export async function bakeLand(G, W, heightMap, out, baked, alb) {
  const K = { mantle: 0.0, ox: 0.0, gully: 1.0, streak: 1.0, young: 1.0, ...LOOK.land };
  const N = 2048,
    ext = W.extent;
  const hv = heightMap.tex.view || heightMap.view || heightMap.tex.t?.createView() || heightMap.tex.createView();
  const smp = G.d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const cones = (W.cones || [])
    .slice(0, 10)
    .map((c) => `vec4f(${f(c.position[0])}, ${f(c.position[2])}, ${f(c.radius || 150)}, ${f(c.age ?? 0.5)})`);
  const wind = W.wind || [0.8, 0.6],
    perch = W.perch?.position || [320, 90, 250];
  const n = W.n,
    src = new Uint8Array(n * n * 4),
    L = W.layers;
  for (let i = 0; i < n * n; i++) {
    src[i * 4] = Math.min(255, (Math.max(0, L.lavaDist[i]) / 1000) * 255);
    src[i * 4 + 1] = Math.min(255, L.drain[i] * 255);
    src[i * 4 + 2] = Math.min(255, L.debris[i] * 255);
    src[i * 4 + 3] = Math.min(255, L.oldFlow[i] * (1 - L.age[i] * 0.6) * 255);
  }
  const S = G.tex(n, n, 'rgba8unorm', { storage: false });
  G.upload(S, src, 4);
  let B = S;
  if (baked) {
    B = G.tex(512, 512, 'rgba8unorm', { storage: false });
    G.upload(B, baked, 4);
  }
  const kern = await G.kernel(
    'land',
    [
      ['tH', 'tex'],
      ['tS', 'tex'],
      ['tB', 'tex'],
      ['sL', 'smp'],
      ['O', '[]rgba8unorm'],
      ['tA', 'tex'],
    ],
    `
const EXT = ${f(ext)}; const VNT = vec2f(${f(W.vent[0])}, ${f(W.vent[2])}); const WD = vec2f(${f(wind[0])}, ${f(wind[1])}); const PRC = vec2f(${f(perch[0])}, ${f(perch[2])});
const CONES = array<vec4f, ${cones.length}>(${cones.join(',')});
fn H(p: vec2f, fp: f32) -> f32 {
  return textureSampleLevel(tH, sL, p / EXT + 0.5, max(log2(fp / EXT * f32(textureDimensions(tH).x)), 0.0)).x;
}
fn grad(p: vec2f, e: f32) -> vec2f {
  return vec2f(H(p + vec2f(e, 0), e) - H(p - vec2f(e, 0), e), H(p + vec2f(0, e), e) - H(p - vec2f(0, e), e)) / (2.0 * e);
}
fn nz(p: vec2f, s: i32) -> f32 { return m_gn(p, vec2i(100000), s); }
fn fb(p: vec2f, o: i32, s: i32) -> f32 {
  var r = 0.0; var a = 0.5; var q = p;
  for (var i = 0; i < 6; i++) {
    if (i >= o) { break; } r += a * nz(q, s + i); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 3.1; a *= 0.5;
  }
  return r;
}

fn ero(p: vec2f, dir: vec2f, s: i32) -> vec3f {
  let ip = floor(p); let fp = p - ip; var va = vec3f(0); var wt = 0.0;
  for (var i = -1; i <= 2; i++) { for (var j = -1; j <= 2; j++) {
    let o = vec2f(f32(i), f32(j)); let h = m_r2(vec2i(ip + o), s) - 0.5; let pp = fp + o * -1.0 - h;
    let d = dot(pp, pp);
    let w = max(0.0, exp(-d * 2.0) - 0.01111); wt += w; let m = dot(pp, dir);
    va += vec3f(cos(m), -sin(m) * (pp + dir)) * w; } }
  return va / wt;
}
@main {
  let uv = (vec2f(id.xy) + 0.5) / ${f(N)}; let p = (uv - 0.5) * EXT;
  let s0 = textureSampleLevel(tS, sL, uv, 0.0);
  let h = H(p, 6.0);
  let g1 = grad(p, 14.0); let g2 = grad(p, 60.0); let g3 = grad(p, 220.0);
  let sl = length(g1); let slb = length(g2);
  let cav = (h - H(p, 50.0)) / 6.0; let cav2 = (H(p, 40.0) - H(p, 300.0)) / 45.0;

  var dir = g2 * 1.0; var amp = 0.5; var fr = 1.0 / 150.0; var E = vec3f(0);
  let wob = vec2f(nz(p / 300.0, 71), nz(p / 300.0, 72)) * 0.25;
  for (var i = 0; i < 4; i++) {
    let d = dir + wob * f32(i) * 0.5;
    let e = ero(p * fr + f32(i) * 7.3, vec2f(d.y, -d.x) * 5.0, 500 + i);
    E += e * vec3f(1.0, fr * 150.0 * 0.6, fr * 150.0 * 0.6) * amp; dir += e.yz * amp * 0.35; amp *= 0.55; fr *= 2.1;
  }
  let steep = smoothstep(0.12, 0.5, slb);

  var q = p; var acc = 0.0; var acc2 = 0.0; var ws = 0.0; var src2 = 0.0; var up = 0.0;
  for (var i = 0; i < 14; i++) {
    let gg = grad(q, 40.0); let l = length(gg); let w = 1.0 - f32(i) / 16.0;
    acc += (nz(q / 38.0, 11) * 0.6 + nz(q / 110.0, 12)) * w; acc2 += nz(q / 260.0, 13) * w; ws += w;
    q += gg / max(l, 0.15) * 22.0;
  }
  up = H(q, 40.0) - h;
  let st = clamp(acc / ws * 3.2, -1.0, 1.0) * ${f(K.streak)}; let st2 = clamp(acc2 / ws * 2.6, -1.0, 1.0);

  let big = fb(p / 1500.0 + 3.3, 3, 21); let big2 = fb(p / 1100.0 + 9.1, 3, 31); let mid = fb(p / 320.0, 4, 41);
  let rv = p - VNT; let along = dot(rv, WD); let across = dot(rv, vec2f(-WD.y, WD.x));
  let fall = exp(-across * across / (2.0 * pow(350.0 + max(along, 0.0) * 0.45, 2.0))) * smoothstep(-500.0, 200.0, along);

  var young = (1.0 - smoothstep(60.0, 420.0, s0.x * 1000.0 + mid * 300.0 + st2 * 120.0)) * 0.9;
  var ox = 0.0;
  for (var i = 0; i < ${cones.length}; i++) {
    let c = CONES[i]; let d = length(p - c.xy) / c.z + mid * 0.5 + st * 0.15;
    let inside = 1.0 - smoothstep(0.5, 1.15, d);
    ox = max(ox, inside * smoothstep(0.05, 0.3, c.w) * (0.55 + 0.6 * st2 + 0.3));
    young = max(young, (1.0 - smoothstep(0.8, 1.6, d)) * (1.0 - smoothstep(0.1, 0.35, c.w)) * 0.8);
  }
  let tongue = smoothstep(0.02, 0.12, st2 * 0.5 + fb(p / 700.0, 3, 51) * 1.2 - cav2 * 0.25) * (1.0 - smoothstep(0.5, 0.9, slb));
  young = saturate(max(max(young, s0.w), tongue * 0.7 * smoothstep(-0.1, 0.25, big2)) * ${f(K.young)});

  let apron = smoothstep(60.0, 250.0, up) * (1.0 - smoothstep(0.55, 0.9, sl));
  var man = 0.42 + ${f(K.mantle)} + big * 1.3 + st2 * 0.22 + st * 0.18 + mid * 0.25 - clamp(cav, -1.5, 1.5) * 0.16 - clamp(cav2, -1.0, 1.0) * 0.2
    - smoothstep(1.1, 2.4, sl) * 0.4 - (1.0 - smoothstep(0.1, 0.4, slb)) * 0.15 + apron * 0.2 + fall * 0.15 + s0.z * 0.2 - E.x * 0.25 * steep - young * 0.5;
  man = smoothstep(0.25, 0.7, man);
  ox = saturate(max(ox, smoothstep(0.12, 0.4, fb(p / 900.0 + 4.4, 3, 61) + st2 * 0.18 + st * 0.12 + ${f(K.ox)}) * 0.85) * (1.0 - young * 0.6));
  var tone = 0.5 + st * 0.3 + big2 * 0.5 + mid * 0.2 - E.x * 0.15 * steep;
  var o = vec4f(man, saturate(tone), ox, young);
  ${
    baked
      ? `o = textureSampleLevel(tB, sL, uv, 0.0);

  let away = smoothstep(300.0, 500.0, length(p - vec2f(150.0, -230.0)));
  let slopeK = smoothstep(0.15, 0.5, slb);
  o.y = saturate(o.y + away * (st * 0.16 * slopeK + st2 * 0.12 * slopeK + big2 * 0.35));
  o.z = saturate(max(o.z, away * smoothstep(0.05, 0.35, fb(p / 900.0 + 4.4, 3, 61) + st2 * 0.2 + st * 0.12) * 0.7 * (1.0 - o.w)));
  o.x = saturate(o.x + away * (st * 0.15 + mid * 0.2) * saturate(o.x * 3.0));`
      : ''
  }

  let keep = smoothstep(50.0, 140.0, length(p - PRC));
  o = mix(vec4f(0.0, 0.5, 0.0, 0.0), o, keep);
  textureStore(O, id.xy, 7, o);
  let gk = steep * ${f(K.gully)} * mix(0.35, 1.2, smoothstep(-0.3, 0.3, big2 + mid * 0.5));
  let eg = clamp(E.yz * 0.22 * gk, vec2f(-1.5), vec2f(1.5));
  textureStore(O, id.xy, 3, vec4f(eg / 3.0 + 0.5, saturate(0.5 + E.x * 0.6 * gk), textureLoad(tA, id.xy, 0).a));
}`,
  );
  kern.run([hv, S, B, smp, out, alb], N, N);
  await G.mips(out);
  await G.d.queue.onSubmittedWorkDone();
  S.destroy();
  if (B !== S) B.destroy();
}
