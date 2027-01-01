import { clamp, smooth, mix, hash } from './util.js';
export const BURST = { kScale: 1.0, kTau: 0.16, kWind: 0.35, kWake: 0.5, kLife: 1.3, kErode: 0.2 };
export async function loadBursts(ctx) {
  let buf = await ctx.loadAsset('fx-bursts.bin', true);
  if (!buf) return null;
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  const [X, Y, Z] = meta.res,
    K = meta.keys.length,
    n = meta.takes.length * K;
  const d = ctx.device,
    tex = d.createTexture({
      size: [X, Y, Z * n],
      dimension: '3d',
      format: 'r8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  const off = Math.ceil((hl + 4) / 4) * 4;
  const data = u8.subarray(off, off + X * Y * Z * n);
  d.queue.writeTexture({ texture: tex }, data, { bytesPerRow: X, rowsPerImage: Y }, [X, Y, Z * n]);
  meta.takes.forEach((t, i) => {
    t.i = i;
    t.pk0 = Math.max(...t.frames.map((f) => f.pk));
    t.frames.forEach((F, k) => {
      const b = (i * K + k) * X * Y * Z;
      let s1 = 0,
        s2 = 0;
      for (let y = 0; y < Y; y++)
        for (let x = 0; x < X; x++) {
          let c = 0;
          for (let z = 0; z < Z; z++) {
            const v = data[b + (z * Y + y) * X + x] / 255;
            c += v * v;
          }
          s1 += c;
          s2 += c * c;
        }
      F.col = Math.max(1e-3, (s2 / Math.max(s1, 1e-6) / Z) * (F.hi[2] - F.lo[2]));
    });
  });
  return { ...meta, tex, view: tex.createView(), n, of: (k) => meta.takes.filter((t) => t.kind === k) };
}
function keyAt(L, a) {
  const K = L.keys;
  let i = 0;
  while (i < K.length - 2 && K[i + 1] < a) i++;
  return [i, clamp((a - K[i]) / (K[i + 1] - K[i]), 0, 1)];
}
const lerp3 = (a, b, f) => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];
function prim(L, T, a, xf, o) {
  const [i, f] = keyAt(L, a),
    F0 = T.frames[i],
    F1 = T.frames[i + 1];
  const lo = xf(lerp3(F0.lo, F1.lo, f)),
    hi = xf(lerp3(F0.hi, F1.hi, f));
  const pk = mix(F0.pk, F1.pk, f) / T.pk0,
    c = xf(lerp3(F0.c, F1.c, f));
  const gain = (o.tau / (mix(F0.col, F1.col, f) * o.sc)) * Math.pow(Math.min(1, pk * 1.5), o.dil);
  return {
    kind: 10,
    o: o.o,
    x: o.x,
    y: o.y,
    z: o.z,
    seed: o.seed,
    age: o.age,
    fr0: o.fr0,
    side: o.side,
    k: o.k,
    sim: true,
    lo,
    hi,
    A: [...lo, T.i * L.keys.length + i],
    B: [1 / (hi[0] - lo[0]), 1 / (hi[1] - lo[1]), 1 / (hi[2] - lo[2]), f],
    C: [gain, o.erode, o.wisp, o.rough],
    D: [...c, 1 / L.n],
    E: [o.tex || 0.5, o.floor ?? -1e3, o.hyb || 0, o.st || 0],
    adv: o.adv,
    F: o.jet || [0, 0, 0, 0, 0, 0, 0, 0],
  };
}
const drift = (w, a, tau) => w * (a - tau * (1 - Math.exp(-a / tau)));
export function makeSimDust(ctx, W, L, events) {
  const S = L.of('dust'),
    P = (k) => ctx.param('fx.' + k, BURST[k]);
  return (t, out, fr0) => {
    const gain = ctx.param('fx.dust', 1) * ctx.param('fx.puff', 1);
    if (gain <= 0 || !S.length) return;
    for (const e of events) {
      if (t < e.t) break;
      const Q = e.puff,
        a = t - Q.t,
        life = Math.min(3.5, Q.life * P('kLife'));
      if (a < 0 || a > life) continue;
      const T = S[Math.floor(hash(e.id, 950) * S.length)],
        sc = P('kScale') * Q.sc,
        u = a / life;
      const wake = Q.wk * P('kWake') * Math.exp(-Math.max(0, e.d - 1) / 2);
      const dx = drift((e.fx / 0.85) * P('kWind'), a, 0.4) + wake * 0.8 * (1 - Math.exp(-a / 0.8)),
        dz = drift((e.fz / 0.85) * P('kWind'), a, 0.4);
      const fl = hash(e.id, 951) < 0.5 ? 1 : -1;
      out.push(
        prim(L, T, a, (v) => [v[0] * sc + dx, v[1] * sc - 0.15, v[2] * sc + dz], {
          o: Q.o,
          x: Q.X,
          y: [0, 1, 0],
          z: Q.Z.map((v) => v * fl),
          seed: e.seed,
          age: a,
          fr0,
          k: gain * smooth(0, 0.3, a) * smooth(1, 0.35, u),
          sc,
          tau: P('kTau') * Q.w,
          dil: 0.3,
          erode: P('kErode') * u,
          wisp: 0.5,
          rough: 0.3,
          tex: 0.3,
        }),
      );
      if (fl < 0) {
        const p = out[out.length - 1];
        p.A[2] -= 2 * dz;
        p.lo = [p.lo[0], p.lo[1], p.lo[2] - 2 * dz];
        p.hi = [p.hi[0], p.hi[1], p.hi[2] - 2 * dz];
        p.D[2] -= 2 * dz;
      }
    }
    if (out.length > 40) out.splice(0, out.length - 40);
  };
}
export const BURST_WGSL = `
fn simTap(q: vec3f, k: f32) -> f32 {
  let dm = vec3f(textureDimensions(SIMT)); let rz = D.w * dm.z;
  let z = (k + clamp(q.z, 0.5 / rz, 1.0 - 0.5 / rz)) * D.w;
  return textureSampleLevel(SIMT, SLN, vec3f(q.xy, z), 0.0).r;
}
// 10 simulated burst. A=(box lo, key) B=(1/size, blend) C=(gain, erosion, wisp, rough) D=(centre, 1/keys) E=(texture scale, floor)
fn fSim(p: vec3f) -> vec4f {
  let q = (p - A.xyz) * B.xyz;
  var c = 0.0;
  if (all(q > vec3f(0.0)) && all(q < vec3f(1.0))) { let s = mix(simTap(q, A.w), simTap(q, A.w + 1.0), B.w); c = s * s; }
  var j = 0.0;
  if (F.w > 0.0) {
    let E2 = P[BASE + 12u]; let ab = E2.xyz - F.xyz; let h = saturate(dot(p - F.xyz, ab) / max(dot(ab, ab), 1e-3));
    let rr = mix(0.06, E2.w, h); let dd = (p - F.xyz - ab * h) / rr;
    j = F.w * exp(-dot(dd, dd) * 1.5) * (1.0 - 0.6 * h) * 1.4;
  }
  if (c < 0.004 && j < 0.02) { return vec4f(-0.3, C.x, C.z, 0.0); }
  // sub-grid fluctuation of the mixture, carried with the cloud; condensate exists above a rising threshold
  let tc = (p - D.xyz) * E.x * vec3f(0.7, 1.0, 1.0) + seedv();
  let n = nz(tc); let n2 = nz(tc * 2.3 + (n.arg - 0.5) * 0.3);
  let fl = ((n.r - 0.5) * 1.2 + (n.g - 0.5) * 0.8 + (n2.r - 0.5) * 0.6) * C.w;
  let n3 = nz(tc * vec3f(0.6, 1.3, 1.3) * 1.7 + (n.rga - 0.5) * 0.5 + 0.3);
  let fib = fl + ((n3.b - 0.45) * 1.4 + (n3.r - 0.5) * 0.8) * C.w * C.z;
  let m = c * exp2(clamp(fib * 3.0, -2.5, 1.3)) - C.y;
  let v = max(max(m, 0.0) * (1.0 + C.y), j * exp2(fib)) * ss(E.y - 0.1, E.y + 0.1, p.y);
  return vec4f(select(-0.3, v, v > 0.0), C.x, C.z, min(c * 1.5 + j, 1.5));
}
`;
