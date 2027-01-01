export async function bakeRelief(G, W, lib, heightMap, coreMap, slopeGain, out) {
  const N = 2048,
    ext = W.extent;
  const hv = (m) => m.tex.view || m.view || m.tex.t?.createView() || m.tex.createView();
  const hc = heightMap.center || [0, 0],
    hs = heightMap.size || ext;
  let cc = coreMap?.center,
    cs = Math.min(coreMap?.size || 2048, 2048);
  if (!cc) {
    const f = W.perch?.position || W.vent || [0, 0, 0];
    cc = [f[0], f[2]];
  }
  if (cc.length > 2) cc = [cc[0], cc[2]];
  const doms = [
    { c: cc, s: cs, tiles: [70, 190] },
    { c: [0, 0], s: ext, tiles: [380, 900] },
  ];
  const smp = G.d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const rep = G.d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const meta = lib.meta.slope;
  const body = /* wgsl */ `
fn H(p: vec2f, fp: f32) -> f32 {
  return textureSampleLevel(tH, sL, (p - vec2f(${hc[0].toFixed(1)}, ${hc[1].toFixed(1)})) / ${hs.toFixed(1)} + 0.5, max(log2(fp / ${hs.toFixed(1)} * f32(textureDimensions(tH).x)), 0.0)).x;
}
struct Acc { g: vec2f, h: f32, hold: f32 };
fn tile(p: vec2f, size: f32, texel: f32, seed: i32) -> Acc {
  let R = size * 0.7; let q = p / R;
  let sk = vec2f(q.x - 0.57735 * q.y, 1.1547 * q.y); let b = floor(sk); let f = sk - b; let z = 1.0 - f.x - f.y;
  let up = z < 0.0;
  var acc = Acc(vec2f(0), 0.0, 0.0); var ws = 0.0; var wq = 0.0;
  let lod = max(log2(texel / size * 1024.0), 0.0);
  for (var k = 0; k < 3; k++) {
    var c = b + select(select(vec2f(0, 1), vec2f(1, 0), k == 1), vec2f(0), k == 0);
    var w = select(select(f.y, f.x, k == 1), z, k == 0);
    if (up) {
      c = b + select(select(vec2f(1, 0), vec2f(0, 1), k == 1), vec2f(1), k == 0); w = 1.0 - w; if (k == 0) { w = -z; }
    }
    let ctr = vec2f(c.x + 0.5 * c.y, c.y * 0.8660254) * R;
    let r = m_r4(vec2i(c), seed);
    let e = R * 0.6;
    var d = vec2f(H(ctr - vec2f(e, 0), e) - H(ctr + vec2f(e, 0), e), H(ctr - vec2f(0, e), e) - H(ctr + vec2f(0, e), e)) / (2.0 * e) + (r.zw - 0.5) * 0.12;
    d = normalize(d + vec2f(1e-4, 0));
    let t = vec2f(d.y, -d.x);
    let l = (p - ctr) / size; let uv = vec2f(dot(l, t), dot(l, d)) + r.xy;
    let a = textureSampleLevel(tL, sR, uv, 8, lod);
    let g = a.xy * 4.0 - 2.0;

    var ww = max(w, 0.0) + 0.3 * (a.z - 0.5) * step(0.001, w);
    ww = pow(max(ww, 0.0) * smoothstep(0.0, 0.15, w), 5.0) + 1e-6 * max(w, 0.0);
    acc.g += (t * g.x + d * g.y) * ww; acc.h += (a.z - 0.5) * ww;
    acc.hold += ((a.w - ${meta.am.toFixed(3)}) * 1.2 + (0.5 - a.z) * 1.4) * ww;
    ws += ww; wq += ww * ww;
  }
  let k = 1.0 / max(ws, 1e-12); let kc = clamp(1.0 / max(wq * k * k, 0.4), 1.0, 1.6);
  return Acc(acc.g * k * sqrt(kc), acc.h * k * sqrt(kc), acc.hold * k * sqrt(kc));
}`;
  for (let i = 1; i >= 0; i--) {
    const D = doms[i],
      texel = D.s / N;
    const kern = await G.kernel(
      'relief' + i,
      [
        ['tH', 'tex'],
        ['tL', 'arr'],
        ['sL', 'smp'],
        ['sR', 'smp'],
        ['O', '[]rgba8unorm'],
      ],
      body +
        `
@main { let p = vec2f(${D.c[0].toFixed(1)}, ${D.c[1].toFixed(1)}) + ((vec2f(id.xy) + 0.5) / ${N}.0 - 0.5) * ${D.s.toFixed(1)};
  let a = tile(p, ${D.tiles[0].toFixed(1)}, ${texel.toFixed(3)}, ${i * 7 + 1}); let b = tile(p, ${D.tiles[1].toFixed(1)}, ${texel.toFixed(3)}, ${i * 7 + 2});
  let g = clamp((a.g * 0.7 + b.g * 0.8) * ${slopeGain.toFixed(3)}, vec2f(-1.5), vec2f(1.5));
  textureStore(O, id.xy, ${i + 5}, vec4f(g / 3.0 + 0.5, clamp(0.5 + (a.h * 0.7 + b.h * 0.8) * 1.2, 0.0, 1.0), clamp(0.5 + (a.hold * 0.6 + b.hold * 0.8) * 0.7, 0.0, 1.0))); }`,
    );
    kern.run([hv(heightMap), lib.lib, smp, rep, out], N, N);
  }
  await G.mips(out);
  return { tex: out, doms };
}
