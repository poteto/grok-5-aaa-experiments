import { unpackAB } from '../engine/zstd.js';

const SIZE = 512,
  MAXB = 32,
  TILEPX = 220;

const EYES = [
  [90, -210, -0.47, 0.88, -0.8, -0.36],
  [-95, 140, 0.5, -0.86, -0.82, 0.12],
];

const S = { q: 1, k: 1, ok: true };

export const FAR_CTL = (globalThis.STREAMTEX_FAR = {
  name: 'farRock',
  kind: 'texture',
  min: -1,
  max: 1,
  weight: 0.4,
  cost: [
    [-1, -0.04],
    [0, 0],
    [1, 0],
  ],
  get q() {
    return S.q;
  },
  apply(q) {
    q = Math.min(1, Math.max(-1, Number(q) || 0));
    S.q = q;
    S.k = q >= 0 ? 1 : 1 + q;
  },
});
export function farK(engine) {
  if (!S.ok || !engine?.services?.volume || engine.hidden?.has?.('volume')) return 0;
  return S.k;
}

export function farBodies(D) {
  const list = [],
    id = new Uint32Array(Math.ceil(D.NV / 4) + 4),
    id8 = new Uint8Array(id.buffer),
    F = D.F;
  for (let h = 17; h < D.heads.length; h++) {
    const H = D.heads[h];
    if (!H.nv || !H.nc || D.CU[H.c0 * 12 + 11] === 21) continue;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      top = 0;
    for (let i = H.v0 * 6, e = (H.v0 + H.nv) * 6; i < e; i += 6) {
      const x = F[i],
        y = F[i + 1],
        z = F[i + 2];
      if (y < -1) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (y > top) top = y;
    }
    if (top <= 0 || list.length >= MAXB - 1) continue;
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    let E = EYES[0],
      bs = -1e9;
    for (const e of EYES) {
      const dx = cx - e[0],
        dz = cz - e[1],
        s = (dx * e[2] + dz * e[3]) / Math.hypot(dx, dz);
      if (s > bs) {
        bs = s;
        E = e;
      }
    }
    const dist = Math.hypot(cx - E[0], cz - E[1]),
      fx = (cx - E[0]) / dist,
      fz = (cz - E[1]) / dist,
      tx = -fz,
      tz = fx;
    let ra = 1,
      rb = 1;
    for (let i = H.v0 * 6, e = (H.v0 + H.nv) * 6; i < e; i += 18) {
      if (F[i + 1] < top * 0.25) continue;
      const dx = F[i] - cx,
        dz = F[i + 2] - cz;
      ra = Math.max(ra, Math.abs(dx * tx + dz * tz));
      rb = Math.max(rb, Math.abs(dx * fx + dz * fz));
    }
    const tile = Math.min(Math.max(dist * 0.00062 * TILEPX, 24), 150),
      j = list.length;
    const gain = Math.min(1, Math.max(0.65, top / 28));
    const side = E[4] * tx + E[5] * tz > 0 ? 1 : -1,
      at = side * (0.15 + 0.3 * ((j * 0.7548) % 1));
    list.push([cx, cz, Math.max(top, 6), tile, tx, tz, (j * 0.618) % 1, gain, ra, rb, (j * 0.382 + 0.2) % 1, at]);
    id8.fill(list.length, H.v0, H.v0 + H.nv);
  }
  return { list, id };
}

const loadTiles = async () => {
  try {
    const r = await fetch(new URL('./far.bin', import.meta.url));
    return r.ok ? await unpackAB(await r.arrayBuffer()) : null;
  } catch (e) {
    return null;
  }
};

let tiles = typeof document !== 'undefined' ? loadTiles() : null;

export async function farInit(ctx, B) {
  const d = ctx.device,
    px = await (tiles || loadTiles());
  tiles = null;
  S.ok = hooked && !!px && px.byteLength === SIZE * SIZE * 8;
  const n = S.ok ? SIZE : 1;
  const t = d.createTexture({
    label: 'farRock',
    size: [n, n, 2],
    format: 'rgba8unorm',
    mipLevelCount: S.ok ? 10 : 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  d.queue.writeTexture(
    { texture: t },
    S.ok ? new Uint8Array(px) : new Uint8Array(8).fill(128),
    { bytesPerRow: n * 4, rowsPerImage: n },
    [n, n, 2],
  );
  if (S.ok) {
    const enc = d.createCommandEncoder();
    ctx.engine.mipGen.generate(enc, t, 2);
    d.queue.submit([enc.finish()]);
  }
  const tab = new Float32Array(MAXB * 12);
  B.list.forEach((b, i) => tab.set(b, (i + 1) * 12));
  const buf = (a, usage) => {
    const b = d.createBuffer({ size: a.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(b, 0, a);
    return b;
  };
  const u = buf(tab, GPUBufferUsage.UNIFORM),
    ib = buf(B.id, GPUBufferUsage.STORAGE);
  return {
    res: [t.createView({ dimension: '2d-array' }), u, ib],
    dispose() {
      t.destroy();
      u.destroy();
      ib.destroy();
    },
  };
}
export const FARROCK_LAYOUT = ['a', 'u', 's'];

const WGSL = /* wgsl */ `
@group(2) @binding(8) var frT: texture_2d_array<f32>;
@group(2) @binding(9) var<uniform> frB: array<vec4f, ${MAXB * 3}>;
@group(2) @binding(10) var<storage, read> frId: array<u32>;
@vertex fn vsF(v: VI, @builtin(instance_index) ii: u32, @builtin(vertex_index) vi: u32) -> VO {
  var o = frVs(v, ii);
  if (ii == 0u) { o.fb = (frId[vi >> 2u] >> ((vi & 3u) * 8u)) & 255u; }
  return o;
}
var<private> frA: f32 = 1.0;
fn frLit(n: vec3f, L: vec3f) -> f32 { return 0.4 + 0.3 * n.y + saturate(dot(n, L) * 0.75 + 0.25); }

fn frShade(o: CragOut, C: CragIn, bi: u32, k: f32) {
  if (bi == 0u || k <= 0.0) { return; }
  let A = frB[bi * 3u]; let B = frB[bi * 3u + 1u]; let R = frB[bi * 3u + 2u];
  let P = C.P; let N = C.N; let s = A.w; let tg = B.xy; let fw = vec2f(tg.y, -tg.x);
  let q = P.xz - A.xy; let lq = vec2f(dot(q, tg), dot(q, fw));
  //
  let dir = normalize(lq / (R.xy * R.xy) + vec2f(0.0, -1e-4)) * 0.8 + vec2f(dot(N.xz, tg), dot(N.xz, fw)) * 0.3;
  let rel = P.y / A.z; let v = (P.y + 0.05 * lq.x) / s + R.z;
  let dx = vec3f(dot(C.dx.xz, tg), C.dx.y, dot(C.dx.xz, fw)) / s; let dy = vec3f(dot(C.dy.xz, tg), C.dy.y, dot(C.dy.xz, fw)) / s;
  let T3 = vec3f(tg.x, 0.0, tg.y); let F3 = vec3f(fw.x, 0.0, fw.y);
  var uv = vec2f(lq.x / s + B.z, v); var gx = dx.xy; var gy = dy.xy; var U = T3; var W = vec3f(0.0, 1.0, 0.0); var lay = 0; var amp = vec2f(1.0);
  if (N.y > 0.75) { uv = lq / s + B.z; gx = dx.xz; gy = dy.xz; W = F3; lay = 1; amp = vec2f(0.5, 0.6); }
  else if (abs(dir.x) > 2.0 * abs(dir.y)) { uv.x = lq.y / s + B.z + 0.37; gx = dx.zy; gy = dy.zy; U = F3; }
  let t = textureSampleGrad(frT, sampRepeat, uv, lay, gx, gy); let e = t.xyz * 2.0 - 1.0;
  let pert = (U * e.x + W * e.y) * amp.x; let cv = e.z * amp.y; let wf = t.w - 0.5;
  //
  let sg = sign(R.w); let x = lq.x / R.x - R.w + 0.25 * (rel - 0.5) * sg;
  let lobe = max(1.0 - smoothstep(0.25, 0.75, abs(x)), smoothstep(1.2, 2.5, R.x / A.z) * (1.0 - smoothstep(0.1, 0.4, abs(x + 1.1 * sg))));
  let face = mix(0.35, 1.0, lobe) * mix(0.55, 1.0, smoothstep(0.1, 0.45, rel));
  let L = normalize(mix(stKey(frame.keyDir.xyz), frame.keyDir.xyz, 0.3));
  let n0 = normalize(mix(N, o.n, 0.5)); let l0 = frLit(n0, L);
  let rock = 1.0 - o.turf;
  //
  let wet = 1.0 - smoothstep(0.2, 0.36, rel + wf * 0.25);
  let pale = smoothstep(0.5, 0.85, rel + wf * 0.5) * smoothstep(14.0, 24.0, A.z);
  var m = (frLit(normalize(n0 + pert * 0.8 * face), L) - l0) / (0.45 + 0.5 * l0) + cv * 0.3 * face;
  m = m * mix(0.35, 1.0, rock) * mix(0.6, 1.0, smoothstep(0.5, 0.9, C.ao)) + (pale * 0.09 - wet * 0.13) * rock + 0.015;
  frA = -3.0 - clamp(m * k * B.w, -0.6, 0.8);
}
`;

const EDITS = [
  ['struct VO { ', 'struct VO { @location(8) @interpolate(flat) fb: u32, '],
  ['@vertex fn vsU(v: VI, @builtin(instance_index) ii: u32) -> VO {', 'fn frVs(v: VI, ii: u32) -> VO {'],
  ['@fragment fn fs(i: VO)', WGSL + '@fragment fn fs(i: VO)'],
  [
    '  if (isFar) { c = farLight(c, o, C, V, i.fq); }\n',
    '  if (isFar) { c = farLight(c, o, C, V, i.fq); }\n  frShade(o, C, i.fb, farTune[1].y);\n',
  ],
  [
    '    c = mix(c, fc, f * 0.9);\n',
    '    c = mix(c, fc, f * 0.9);\n    if (frA < 0.0) { frA = mix(frA, -3.0, saturate(f * 0.9)); }\n',
  ],
  ['r.color = vec4f(c, 1.0);', 'r.color = vec4f(c, frA);'],
];
let hooked = false;
export function farHook(code) {
  if (!EDITS.every(([a]) => code.split(a).length === 2)) return code;
  for (const [a, b] of EDITS) code = code.replace(a, () => b);
  hooked = true;
  return code;
}
export const farEntry = () => (hooked ? 'vsF' : 'vsU');
