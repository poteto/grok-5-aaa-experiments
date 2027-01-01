const omega = (k) => Math.sqrt(9.81 * k + 7.3e-5 * k * k * k);
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rippleCode(sources, loop = 0, center = sources[0]) {
  const LR = (w) => (loop > 0 ? (Math.max(1, Math.round((w * loop) / (2 * Math.PI))) * 2 * Math.PI) / loop : w);
  const LT = (s) => (loop > 0 ? Math.max(1, Math.round(s * loop)) / loop : s);
  const R = rng(21),
    F = (x) => x.toFixed(5);
  let rings = '',
    chop = '';
  const src = sources.slice(0, 2);
  src.forEach((S, i) => {
    const nW = i === 0 ? 4 : 2;
    rings += `{ let dv = q - vec2f(${F(S[0])}, ${F(S[1])}); let r = length(dv) + 1e-4; let dir = dv / r;
      let pk = textureSampleLevel(noiseT, rep, vec3f(dir * 0.45 + ${F(i * 0.37)}, (r - 0.3 * t) * 1.3), 1.0);
      let pk2 = textureSampleLevel(noiseT, rep, vec3f(dir * 1.3 + ${F(i * 0.61 + 0.2)}, (r - 0.25 * t) * 3.5), 1.0);\n`;
    for (let k = 0; k < nW; k++) {
      const fk = k / (nW - 1),
        lam = (0.13 + 0.12 * fk) * (0.92 + 0.16 * R()),
        kk = (2 * Math.PI) / lam;
      const reach = 0.5 + lam * 7,
        ch = 'xyzw'[k % 4],
        g = fk < 0.5 ? 'pk2' : 'pk';
      const amp = S[2] * (i ? 0.6 : 0.8) * 0.36;
      rings += `{ let e = exp(-r * ${F(1 / reach)}) * smoothstep(0.03, ${F(0.06 + lam)}, r) / (1.0 + r * 1.5) * (0.4 + 0.85 * smoothstep(0.35, 0.65, ${k % 2 ? `1.0 - ${g}.${ch}` : `${g}.${ch}`})) * ${F(amp)};
        let ph = ${F(kk)} * r - ${F(LR(omega(kk)))} * t + ${F(R() * 6.28)} + wq.z * 6.0 + wq2.x * 5.0;
        s += dir * (cos(ph) + 0.35 * cos(2.0 * ph) + 0.12 * cos(3.0 * ph)) * e; h += sin(ph) * e * ${F(1 / kk)}; }\n`;
    }
    rings += '}\n';
  });
  const nC = 16;
  for (let k = 0; k < nC; k++) {
    const fk = k / (nC - 1),
      lam = (0.05 + 0.2 * Math.pow(fk, 1.3)) * (0.9 + 0.2 * R()),
      kk = (2 * Math.PI) / lam,
      a = k * 2.4 + R();
    const g = fk < 0.5 ? 'g2' : 'g1',
      ch = 'xyzw'[k % 4];
    chop += `{ let dir = vec2f(${F(Math.cos(a))}, ${F(Math.sin(a))}); let ph = ${F(kk)} * dot(q, dir) - ${F(LR(omega(kk)))} * t + ${F(R() * 6.28)} + wq2.y * 3.0;
      let e = (smoothstep(0.3, 0.7, ${k & 4 ? `1.0 - ${g}.${ch}` : `${g}.${ch}`}) * 0.9 + 0.15) * mix(0.08 + near * near * 1.5, 0.2 + 0.9 * near, ${F(fk)}) * 0.075 * P.k.y;
      s += dir * (cos(ph) + 0.3 * cos(2.0 * ph)) * e; h += sin(ph) * e * ${F(1 / kk)}; }\n`;
  }
  const S0 = sources[0];
  return /* wgsl */ `
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var poolT: texture_2d<f32>;
@group(0) @binding(3) var noiseT: texture_3d<f32>;
@group(0) @binding(4) var clp: sampler;
@group(0) @binding(5) var rep: sampler;
@group(0) @binding(6) var oR: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var pool2T: texture_2d<f32>;
@group(0) @binding(8) var nrmT: texture_3d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= vec2f(f32(RN)))) { return; }
  let uv = (vec2f(id.xy) + 0.5) / f32(RN);
  let xz = PORG + uv * PSIZE; let t = P.t.x;
  let pl = textureSampleLevel(poolT, clp, uv, 0.0);
  let p2 = textureSampleLevel(pool2T, clp, uv, 0.0);
  let wq = textureSampleLevel(noiseT, rep, vec3f(xz * 1.1, t * ${F(LT(0.28))}), 1.0) - 0.5;
  let wq2 = textureSampleLevel(noiseT, rep, vec3f(xz * 0.45 + 0.3, t * ${F(LT(0.28))}), 1.0) - 0.5;
  let q = xz + wq.xy * 0.06 + wq2.xy * 0.15;
  var s = vec2f(0.0); var h = 0.0;
  let near = saturate(pl.w * 1.3);
  ${rings}
  let g1 = textureSampleLevel(noiseT, rep, vec3f(xz * 1.3, t * 0.2), 1.0);
  let g2 = textureSampleLevel(noiseT, rep, vec3f(xz * 2.7 + 0.5, t * 0.35), 1.0);
  ${chop}
  let dv0 = xz - vec2f(${F(center[0])}, ${F(center[1])});
  let out_ = dv0 / (length(dv0) + 0.05) * 0.35 + p2.xy * 0.5;
  let per = ${F(1 / LT(1.4))}; let pa = fract(t / per); let pb = fract(t / per + 0.5); let wb = abs(1.0 - 2.0 * pa);
  let ncyc = ${F(loop > 0 ? Math.round(loop * LT(1.4)) : 1e6)}; let ia = floor(t / per) % ncyc; let ib = floor(t / per + 0.5) % ncyc;
  let qa = xz - out_ * (pa - 0.5) * per + fract(ia * vec2f(0.37, 0.71));
  let qb = xz - out_ * (pb - 0.5) * per + fract(ib * vec2f(0.53, 0.29)) + 0.4;
  let nrm = inverseSqrt(wb * wb + (1.0 - wb) * (1.0 - wb));
  let c1 = mix(textureSampleLevel(nrmT, rep, vec3f(qa * 2.2, t * 0.25), 0.0), textureSampleLevel(nrmT, rep, vec3f(qb * 2.2, t * 0.25 + 0.5), 0.0), wb) - 0.5;
  let c2 = mix(textureSampleLevel(nrmT, rep, vec3f(qa.yx * 5.0, t * 0.5), 0.0), textureSampleLevel(nrmT, rep, vec3f(qb.yx * 5.0, t * 0.5 + 0.5), 0.0), wb) - 0.5;
  let stir = saturate(pl.z * 1.2 + near * near * 0.8) * P.k.z;
  s += (c1.xy * 0.5 + c2.yx * 0.4 * saturate(near * 1.5)) * nrm * stir;
  var boil = 0.0;
  let rr = length(dv0);
  if (rr < 1.0) {
    let od = dv0 / (rr + 0.03);
    let ob = od * 0.7;
    let ba = xz - ob * (pa - 0.5) * per + fract(ia * vec2f(0.37, 0.71));
    let bb = xz - ob * (pb - 0.5) * per + fract(ib * vec2f(0.53, 0.29)) + 0.4;
    let tz = t * ${F(LT(1.1))};
    let b1 = mix(textureSampleLevel(noiseT, rep, vec3f(ba * 0.7, tz), 2.5), textureSampleLevel(noiseT, rep, vec3f(bb * 0.7, tz + 0.5), 2.5), wb) - 0.5;
    let b2 = mix(textureSampleLevel(noiseT, rep, vec3f(ba * 1.5, tz * 2.0), 2.5), textureSampleLevel(noiseT, rep, vec3f(bb * 1.5, tz * 2.0 + 0.5), 2.5), wb) - 0.5;
    boil = 0.5 + (b1.z * 1.8 + b1.x * 2.6 + b2.z * 0.8 + b2.x * 1.0) * nrm;
  }
  let e = min(uv, 1.0 - uv);
  let fade = smoothstep(0.0, 0.15, min(e.x, e.y));
  s *= 1.0 - 0.5 * smoothstep(0.9, 2.4, length(dv0));
  textureStore(oR, id.xy, vec4f(s * P.k.x * fade, h * fade, boil));
}`;
}
