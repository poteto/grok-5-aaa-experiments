const X0 = -1.33,
  X1 = -0.775,
  Z0 = -4.62,
  Z1 = -3.27,
  DECK = 0.904,
  BX = -1.05,
  BZ = -3.6;
const MW = 1536,
  MH = 640,
  NM = 5,
  PW = 1536,
  PH = 320,
  PN = 3,
  CW = 2048,
  CH = 128,
  CN = 4;
const TZ = (Z1 - Z0) / MW,
  CT = 0.00065;
const f = (v) => (+v).toFixed(7);

const ROW = [0, 10, 16, 24, 38, 52, 57, 61, 69, 79, 83, 92, 108, 124];

async function image(buf) {
  const b = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const c = new OffscreenCanvas(b.width, b.height),
    g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0);
  return { w: b.width, h: b.height, d: g.getImageData(0, 0, b.width, b.height).data };
}
const chain = (w, h, n) => {
  const o = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    o.push({ at, w, h });
    at += w * h;
    w >>= 1;
    h >>= 1;
  }
  return { o, n: at };
};
const DC = chain(MW, MH, NM),
  PC = chain(PW, PH, PN),
  CC = chain(CW, CH, CN);
function fill(F, base, C, img, lo, span) {
  const a = C.o[0];
  for (let i = 0; i < a.w * a.h; i++) F[base + i] = (lo + (img.d[i * 4] / 255) * span) * 0.001;
  for (let m = 1; m < C.o.length; m++) {
    const s = C.o[m - 1],
      t = C.o[m];
    for (let y = 0; y < t.h; y++)
      for (let x = 0; x < t.w; x++) {
        const i = base + s.at + y * 2 * s.w + x * 2;
        F[base + t.at + y * t.w + x] = 0.25 * (F[i] + F[i + 1] + F[i + s.w] + F[i + s.w + 1]);
      }
  }
}

const BUILD = (K, ring, stat) => {
  const W = ring ? CW : MW,
    H = ring ? CH : MH,
    T = (ring ? CT : TZ) * 1000;
  return /* wgsl */ `
@group(0) @binding(0) var<uniform> U: vec4u; //
@group(0) @binding(1) var<storage, read> HF: array<f32>;
@group(0) @binding(2) var<storage, read> AX: array<u32>;
@group(0) @binding(3) var<storage, read_write> OV: array<u32>;
const W = ${W}; const H = ${H}; const T = ${f(T)};
fn cl(p: vec2i) -> vec2i { return ${ring ? 'vec2i(((p.x % W) + W) % W, clamp(p.y, 0, H - 1))' : 'clamp(p, vec2i(0), vec2i(W - 1, H - 1))'}; }
fn h(p: vec2i) -> f32 { let q = cl(p); return HF[q.y * W + q.x] * 1000.0; }
fn hs(p: vec2f) -> f32 { let i = vec2i(floor(p)); let w = fract(p); return mix(mix(h(i), h(i + vec2i(1, 0)), w.x), mix(h(i + vec2i(0, 1)), h(i + vec2i(1, 1)), w.x), w.y); }
fn a1(p: vec2i) -> vec4f { let q = clamp(p, vec2i(0), vec2i(W / 2 - 1, H / 2 - 1)); return unpack4x8unorm(AX[q.y * (W / 2) + q.x]); }
fn ax(p: vec2i) -> vec4f { let c = vec2f(p) * 0.5 - 0.25; let i = vec2i(floor(c)); let w = fract(c); return mix(mix(a1(i), a1(i + vec2i(1, 0)), w.x), mix(a1(i + vec2i(0, 1)), a1(i + vec2i(1, 1)), w.x), w.y); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.x || g.y >= U.y) { return; }
  let p = vec2i(g.xy); let c = h(p);
  let gx = ((h(p + vec2i(1, 0)) - h(p + vec2i(-1, 0))) * 0.5 + (h(p + vec2i(1, 1)) + h(p + vec2i(1, -1)) - h(p + vec2i(-1, 1)) - h(p + vec2i(-1, -1))) * 0.25) / (2.0 * T);
  let gy = ((h(p + vec2i(0, 1)) - h(p + vec2i(0, -1))) * 0.5 + (h(p + vec2i(1, 1)) + h(p + vec2i(-1, 1)) - h(p + vec2i(1, -1)) - h(p + vec2i(-1, -1))) * 0.25) / (2.0 * T);
  let A = ax(p); let fp = vec2f(p);
  //
  var occ = 0.0; var mean = 0.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.785398 + 0.3; let dir = vec2f(cos(a), sin(a)); var m = 0.0;
    for (var s = 0; s < 5; s++) { let r = 1.5 * pow(1.8, f32(s)); let dh = hs(fp + dir * r) - c; m = max(m, dh / (r * T)); if (s == 2) { mean += dh; } }
    occ += m / sqrt(1.0 + m * m); }
  occ /= 8.0; mean /= 8.0;
  let top = clamp(-mean / 1.0, -1.0, 1.0);
  let L0 = vec3f(${f(K.lx)}, ${f(K.ly)}, ${f(K.lz)});
  ${
    ring
      ? `
var tilt = -vec2f(gx, gy) * ${f(K.cbump)};
let cavK = ${f(K.ccav)}; let dirK = ${f(K.cdir)}; let gainK = ${f(K.clit)}; let wgt = 1.0; let lw = 1.0;
let ang = (fp.x / f32(W) - 0.5) * 6.2831853; let rd = vec3f(cos(ang), 0.0, sin(ang));
let lt = vec3f(-rd.z, 0.0, rd.x);
let wall = smoothstep(58.0, 68.0, fp.y) * (1.0 - smoothstep(80.0, 86.0, fp.y));
let nrm = normalize(mix(vec3f(0, 1, 0), rd, wall)); let lb = cross(nrm, lt);
let L = normalize(L0 - (vec3f(${f(BX)}, 0.92, ${f(BZ)}) + rd * 0.23));
let cav = clamp(1.0 - occ * ${f(K.ccav)}, 0.3, 1.0);
let nl = max(dot(L, nrm), 0.0); let l2 = vec2f(dot(L, lt), dot(L, lb));
let lh = normalize(l2 + 1e-4); let rise = clamp(nl / max(length(l2), 0.05), 0.3, ${f(K.rise)});
let alb = ${f(K.calb)} * (1.0 + ${f(K.cedge)} * (A.y * 1.2 + max(top, 0.0) * 0.6 * A.x));
let ro = 0.0;
let matte = ${f(K.cmatte)} * A.x;
let keep = ${f(K.ckeep)};
let shK = ${f(K.shadow)} * smoothstep(0.0, 0.2, nl);
`
      : `
var tilt = -vec2f(gy, gx) * ${f(K.bump)}; //
let cavK = ${f(K.cav)}; let dirK = ${f(K.dir)}; let gainK = ${f(K.lit)}; let wgt = A.x; let lw = A.w * A.w * A.x + 0.02 * A.x;
let cav = clamp(1.0 - occ * ${f(K.cav)}, 0.3, 1.0);
let wz = ${f(Z0)} + fp.x * ${f(TZ)}; let wx = ${f(X0)} + fp.y * ${f(TZ)};
let L = normalize(L0 - vec3f(wx, 0.904, wz));
let lh = normalize(vec2f(L.z, L.x)); let rise = min(L.y / max(length(L.xz), 0.05), ${f(K.rise)});
//
let undo = mix(1.0, 0.95 / clamp(A.z + 0.4, 0.5, 1.4), ${f(K.undo)} * A.x);
let alb = undo * mix(1.0, ${f(K.alb)} * (1.0 + ${f(K.edge)} * (A.y * 0.6 + max(top, 0.0) * 0.6)), A.x);
let ro = ${f(K.ro)} * A.x;
let matte = ${f(K.matte)} * A.x;
let keep = mix(1.0, ${f(K.keep)}, A.x);
let shK = ${f(K.shadow)};
`
  }
  let tl = length(tilt); tilt *= 1.0 / sqrt(1.0 + tl * tl / 2.0);
  //
  let sl = -vec2f(gx, gy); let sn = sl / sqrt(1.0 + dot(sl, sl) * 0.7);
  let form = exp(clamp(dirK * (dot(sn, lh) - 0.2 * (1.0 - 1.0 / sqrt(1.0 + dot(sl, sl)))), -1.1, 0.9));
  var sh = 0.0;
  for (var s = 1; s <= 12; s++) { let r = f32(s) * (0.8 + 0.12 * f32(s)); let dh = hs(fp + lh * r) - c - r * T * rise; sh = max(sh, dh / (0.25 + r * T * 0.3)); }
  let vis = 1.0 - clamp(sh, 0.0, 1.0) * shK;
  let lit = form * vis * clamp(1.0 - occ * cavK, 0.3, 1.0) * alb;
  let o = U.z + (g.y * U.x + g.x) * 2u;
  OV[o] = pack4x8unorm(vec4f(tilt / 3.2 + 0.5, mix(1.0, cav, 0.5), lit / 4.0));
  OV[o + 1u] = pack4x8unorm(vec4f(sqrt(lw), ro + 0.5, matte, keep));
}
//
var<workgroup> acc: array<vec2f, 64>;
@compute @workgroup_size(64) fn mean(@builtin(local_invocation_index) li: u32) {
  var a = vec2f(0);
  for (var i = li; i < u32(W * H); i += 64u * 7u) { let w0 = unpack4x8unorm(OV[U.z + i * 2u + 1u]).x; let w = w0 * w0; a += vec2f(unpack4x8unorm(OV[U.z + i * 2u]).w * 4.0 * w, w); }
  acc[li] = a; workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) { if (li < s) { acc[li] += acc[li + s]; } workgroupBarrier(); }
  if (li == 0u) { OV[${stat}u] = bitcast<u32>(select(1.0, acc[0].x / acc[0].y, acc[0].y > 1.0)); }
}
@compute @workgroup_size(8, 8) fn norm(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.x || g.y >= U.y) { return; }
  let o = U.z + (g.y * U.x + g.x) * 2u; var a = unpack4x8unorm(OV[o]); var b = unpack4x8unorm(OV[o + 1u]);
  let k = ${f(ring ? K.clit : K.lit)} / clamp(bitcast<f32>(OV[${stat}u]), 0.3, 2.0);
  a.w = clamp(a.w * 4.0 * mix(1.0, k, ${ring ? '1.0' : 'ax(vec2i(g.xy)).x'}), 0.15, 4.0) / 4.0;
  ${
    ring
      ? 'b.x = 0.0;'
      : `let p = vec2i(g.xy); let sl = length(vec2f(h(p + vec2i(1, 0)) - h(p + vec2i(-1, 0)), h(p + vec2i(0, 1)) - h(p + vec2i(0, -1)))) / (2.0 * T);
  b.x = smoothstep(1.3, 2.6, sl) * ax(p).x * ${f(K.wall)};`
  }
  OV[o] = pack4x8unorm(a); OV[o + 1u] = pack4x8unorm(b);
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.x || g.y >= U.y) { return; }
  let s = U.w + (g.y * 2u * U.x * 2u + g.x * 2u) * 2u; let o = U.z + (g.y * U.x + g.x) * 2u;
  for (var k = 0u; k < 2u; k++) { OV[o + k] = pack4x8unorm(0.25 * (unpack4x8unorm(OV[s + k]) + unpack4x8unorm(OV[s + 2u + k]) + unpack4x8unorm(OV[s + U.x * 4u + k]) + unpack4x8unorm(OV[s + U.x * 4u + 2u + k]))); }
}`;
};

const DEF = {
  bump: 0.7,
  cav: 0.9,
  dir: 1.7,
  lit: 1.9,
  shadow: 0.65,
  rise: 0.65,
  lx: -1.5,
  ly: 1.9,
  lz: -4.5,
  alb: 1.0,
  edge: 0.25,
  ro: 0.05,
  matte: 0.3,
  keep: 0.4,
  undo: 0.5,
  wall: 0.75,
  cbump: 0.9,
  ccav: 0.9,
  cdir: 1.4,
  clit: 1.6,
  calb: 1.0,
  cedge: 0.5,
  cmatte: 0.3,
  ckeep: 0.3,
};

const tab = (C, base, name) =>
  `fn ${name}(m: u32) -> vec3u { var t = array<vec3u, ${C.o.length}>(${C.o.map((o) => `vec3u(${base + o.at}u, ${o.w}u, ${o.h}u)`).join(', ')}); return t[m]; }`;

function rowsOf(S, tris) {
  const I = S.I,
    row = new Map();
  if (tris.length % 26) return null;
  for (let q = 0; q < tris.length / 2; q++) {
    const t = tris[q * 2],
      j = q % 13;
    if (q && t !== tris[q * 2 - 1] + 1) return null;
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2],
      d = I[t * 3 + 5];
    if (I[t * 3 + 3] !== c || I[t * 3 + 4] !== b) return null;
    row.set(a, j);
    row.set(b, j);
    row.set(c, j + 1);
    row.set(d, j + 1);
  }
  return row;
}

let loaded = null;
async function images(load) {
  const [hi, pi, ai, ci, ca, li] = await Promise.all(
    ['range-h.webp', 'range-p.webp', 'range-a.webp', 'collar-h.webp', 'collar-a.webp', 'range-l.webp'].map(async (n) =>
      image(await load(n)),
    ),
  );
  const F = new Float32Array(DC.n + PC.n + CC.n);
  for (let i = 3; i < ai.d.length; i += 4) ai.d[i] = li.d[i - 3];
  fill(F, 0, DC, hi, -1.5, 11.5);
  fill(F, DC.n, PC, pi, -3, 7);
  fill(F, DC.n + PC.n, CC, ci, -2.5, 8.5);
  const G = DC.o[4],
    E = new Float32Array(G.w * G.h),
    B = DC.o[1];
  for (let y = 0; y < B.h - 1; y++)
    for (let x = 0; x < B.w - 1; x++) {
      const i = B.at + y * B.w + x,
        d = Math.abs(F[i] - F[i + 1]) + Math.abs(F[i] - F[i + B.w]);
      E[(y >> 3) * G.w + (x >> 3)] += d / 64;
    }
  return { F, ai, ca, E, G };
}

export default {
  name: 'range',
  order: 0,
  bundle: 'range-heavy.bin',
  async select(S, load) {
    if (!S.skin) return [];
    const deck = S.tris([66]),
      panel = S.tris([67]),
      collar = S.tris([68]);
    if (!deck.length) return [];
    loaded = await images(load);
    const { E, G, F } = loaded;
    const o = S.opts.range || {},
      at = o.at || [3.4, 0.8];
    const flat = o.flat ?? 3;
    const out = [
      {
        name: 'range top',
        tris: deck,
        kind: 0,
        edge: o.edge || 0.0019,
        amp: 0.01,
        at,
        levels: 4,
        cell: 0.1,
        fade: 0,
        map: 1,
        domain: 'deck',
        density: (x, y, z) => {
          const i = Math.floor((z - Z0) / TZ / 16),
            j = Math.floor((x - X0) / TZ / 16);
          let e = 0;
          for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++) {
              const u = i + a,
                v = j + b;
              if (u >= 0 && v >= 0 && u < G.w && v < G.h) e = Math.max(e, E[v * G.w + u]);
            }
          return e > 0.0007 ? 1 : e > 0.0003 ? 1.7 : flat;
        },
      },
    ];
    const rows = rowsOf(S, collar);
    if (rows)
      out.push({
        name: 'collar',
        tris: collar,
        kind: 2,
        edge: o.cedge0 || 0.0024,
        amp: 0.006,
        at,
        levels: 4,
        cell: 0.1,
        fade: 0,
        smooth: 0.5,
        crease: 0.3,
        map: 2,
        domain: 'collar',
        g0: [o.cg ?? 1, 0, 0, 0],
        uvOf: (x, y, z, v) => [0, (ROW[rows.get(v) ?? 4] + 0.5) / CH],
      });
    const bits = S.tris(['food', 'produce', 'leaf'], (t) => {
      const c = S.centre(t);
      return c[0] > X0 && c[0] < X1 && c[2] > Z0 && c[2] < Z1 && c[1] > 0.895 && c[1] < 0.93;
    });
    const lift = new Map(),
      G2 = DC.o[2];
    const at2 = (x, z) => {
      const i = Math.min(G2.w - 1, Math.max(0, Math.floor((z - Z0) / TZ / 4))),
        j = Math.min(G2.h - 1, Math.max(0, Math.floor((x - X0) / TZ / 4)));
      return F[G2.at + j * G2.w + i];
    };
    for (const P of S.pieces(bits)) {
      if (Math.max(P.size[0], P.size[2]) > 0.09 || P.hi[1] > 0.925) continue;
      let m = at2(P.c[0], P.c[2]);
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        m = Math.max(m, at2(P.c[0] + a * P.size[0] * 0.35, P.c[2] + b * P.size[2] * 0.35));
      if (m > 0.0003) for (const t of P.tris) lift.set(t, m);
    }
    if (lift.size)
      out.push({
        name: 'scraps on the range',
        tris: [...lift.keys()],
        kind: 3,
        edge: 0.05,
        amp: 0.01,
        at,
        levels: 1,
        cell: 0.1,
        fade: 0,
        bump: 0,
        noShadow: 1,
        domain: 'scraps',
        tag: (t) => lift.get(t),
      });
    out.push({
      name: 'range panels',
      tris: panel,
      kind: 1,
      edge: 0.0034,
      amp: 0.003,
      at: [2.4, 0.8],
      levels: 3,
      cell: 0.15,
      fade: 0.008,
      bump: 1.0,
      shadow: 0.5,
      domain: 'panel',
      g0: [o.pg ?? 1, 0, 0, 0],
      density: (x, y, z) => {
        if (y > 0.86) return 1.2;
        const onX = x > -0.8 && z < -3.29;
        const u = Math.floor(((onX ? (z - Z0) / 0.00105 : 1300 + (x - X0) / 0.00105) * 0.8) / 4),
          v = Math.floor((((DECK - y) / 0.00105) * 0.8) / 4),
          P = PC.o[2];
        let e = 0;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const i = Math.min(P.w - 1, Math.max(0, u + a)),
              j = Math.min(P.h - 1, Math.max(0, v + b));
            e = Math.max(e, Math.abs(F[DC.n + P.at + j * P.w + i]));
          }
        return e > 0.0006 ? 1.3 : 4;
      },
    });
    return out;
  },
  async data(S, load) {
    const { F, ai, ca } = loaded || (await images(load));
    loaded = null;
    const K = { ...DEF, ...(S.opts.range || {}) };
    const map = {
      w: MW,
      h: MH,
      mips: NM,
      x0: X0,
      z0: Z0,
      texel: TZ,
      words: (DC.n + CC.n) * 2 + 4,
      gain: 1,
      ring: { at: DC.n * 2, w: CW, h: CH, mips: CN, cx: BX, cz: BZ, texel: CT },
      async build(d, vb, at, more) {
        const KK = { ...K, ...(more || {}) };
        const mk = (a, u) => {
          const b = d.createBuffer({ size: a.byteLength, usage: u | 8 });
          d.queue.writeBuffer(b, 0, a.buffer, a.byteOffset, a.byteLength);
          return b;
        };
        const L = d.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: 4, buffer: { type: 'uniform' } },
            { binding: 1, visibility: 4, buffer: { type: 'read-only-storage' } },
            { binding: 2, visibility: 4, buffer: { type: 'read-only-storage' } },
            { binding: 3, visibility: 4, buffer: { type: 'storage' } },
          ],
        });
        const layout = d.createPipelineLayout({ bindGroupLayouts: [L] });
        const jobs = [
          [DC, 0, ai, at, 0],
          [CC, DC.n + PC.n, ca, at + DC.n * 2, 1],
        ];
        const pipes = await Promise.all(
          jobs.map((j) => {
            const m = d.createShaderModule({
              code: BUILD(KK, j[4], at + (DC.n + CC.n) * 2 + j[4]),
              label: 'lodstall-map',
            });
            return Promise.all(
              ['main', 'down', 'mean', 'norm'].map((entryPoint) =>
                d.createComputePipelineAsync({ layout, compute: { module: m, entryPoint } }),
              ),
            );
          }),
        );
        const e = d.createCommandEncoder(),
          tmp = [];
        jobs.forEach(([C, src, aux, dst], k) => {
          const hb = mk(F.subarray(src, src + C.o[0].w * C.o[0].h), 128),
            ab = mk(new Uint8Array(aux.d.buffer, aux.d.byteOffset, aux.d.byteLength), 128);
          tmp.push(hb, ab);
          C.o.forEach((o, i) => {
            const u = mk(new Uint32Array([o.w, o.h, dst + o.at * 2, i ? dst + C.o[i - 1].at * 2 : 0]), 64);
            tmp.push(u);
            const g = d.createBindGroup({
              layout: L,
              entries: [u, hb, ab, vb].map((buffer, binding) => ({ binding, resource: { buffer } })),
            });
            const run = (p, x, y) => {
              const c = e.beginComputePass();
              c.setPipeline(pipes[k][p]);
              c.setBindGroup(0, g);
              c.dispatchWorkgroups(x, y);
              c.end();
            };
            const X = Math.ceil(o.w / 8),
              Y = Math.ceil(o.h / 8);
            run(i ? 1 : 0, X, Y);
            if (!i) {
              run(2, 1, 1);
              run(3, X, Y);
            }
          });
        });
        d.queue.submit([e.finish()]);
        d.queue.onSubmittedWorkDone().then(() => tmp.forEach((b) => b.destroy()));
      },
    };
    return { floats: F, map };
  },
  wgsl: /* wgsl */ `
${tab(DC, 0, 'range_dt')}
${tab(PC, DC.n, 'range_pt')}
${tab(CC, DC.n + PC.n, 'range_ct')}
fn range_bil(t: vec3u, p: vec2f) -> f32 {
  let c = clamp(p - 0.5, vec2f(0), vec2f(f32(t.y - 1u), f32(t.z - 1u)) - 0.001); let i = vec2u(c); let w = c - vec2f(i);
  let k = t.x + i.y * t.y + i.x;
  return mix(mix(range_f(k), range_f(k + 1u), w.x), mix(range_f(k + t.y), range_f(k + t.y + 1u), w.x), w.y);
}
fn range_wrap(t: vec3u, p: vec2f) -> f32 {
  let c = vec2f(p.x - 0.5 + f32(t.y), clamp(p.y - 0.5, 0.0, f32(t.z - 1u) - 0.001)); let i = vec2u(c);
  let w = c - vec2f(i);
  let x0 = i.x % t.y; let x1 = (i.x + 1u) % t.y; let k = t.x + i.y * t.y;
  return mix(mix(range_f(k + x0), range_f(k + x1), w.x), mix(range_f(k + t.y + x0), range_f(k + t.y + x1), w.x), w.y);
}
fn range_deck(p: vec3f, sp: f32) -> f32 {
  let q = vec2f(p.z - (${f(Z0)}), p.x - (${f(X0)})) / ${f(TZ)};
  let l = clamp(log2(max(sp / ${f(TZ)}, 1.0)) - 0.3, 0.0, ${NM - 1}.0); let m = u32(l); let s = exp2(-f32(m));
  let a = range_bil(range_dt(m), q * s); let w = l - f32(m);
  if (w < 0.02 || m >= ${NM - 1}u) { return a; }
  return mix(a, range_bil(range_dt(m + 1u), q * s * 0.5), w);
}
fn range_ring(q: vec2f, sp: f32) -> f32 {
  let l = clamp(log2(max(sp / ${f(CT)}, 1.0)) - 0.3, 0.0, ${CN - 1}.0); let m = u32(l); let s = exp2(-f32(m));
  let a = range_wrap(range_ct(m), q * s); let w = l - f32(m);
  if (w < 0.02 || m >= ${CN - 1}u) { return a; }
  return mix(a, range_wrap(range_ct(m + 1u), q * s * 0.5), w);
}
fn range_pan(p: vec3f, onX: bool, sp: f32) -> f32 {
  let k = 0.8 / 0.00105;
  var u = (1300.0 + clamp((p.x - (${f(X0)})) / 0.00105, 2.0, 526.0)) * 0.8;
  if (onX) { u = clamp((p.z - (${f(Z0)})) / 0.00105, 2.0, 1286.0) * 0.8; }
  let q = vec2f(u, clamp((${f(DECK)} - p.y) * k, 1.0, ${PH - 2}.0));
  let m = u32(clamp(log2(max(sp / 0.0013, 1.0)), 0.0, ${PN - 1}.0));
  return range_bil(range_pt(m), q * exp2(-f32(m)));
}
fn range_relief(q: LQ) -> LR {
  var r = lr0();
  if (q.kind == 3u) { r.off = vec3f(0, q.tag, 0); return r; }
  if (q.kind == 0u) { r.h = range_deck(q.p, q.sp * 0.6); return r; }
  if (q.kind == 1u) {
    let onX = abs(q.n.x) > abs(q.n.z) || (q.p.x > -0.79 && q.p.z < -3.285 && q.p.z > -4.6);
    let s = select(q.p.x, q.p.z, onX);
    let base = range_pan(q.p, onX, q.sp);
    //
    let lip = lss(0.85, 0.87, q.p.y);
    var knock = 0.0;
    if (lip > 0.0) {
      let cx = s / 0.07;
      let ci = vec2i(i32(floor(cx)), select(3, 9, onX)); let rnd = lh22(ci);
      let dx = (fract(cx) - 0.3 - 0.4 * rnd.x) * 0.07 / (0.008 + 0.012 * rnd.y);
      let dy = (q.p.y - 0.875 - 0.025 * fract(rnd.x * 7.0)) / (0.008 + 0.01 * rnd.x);
      knock = select(0.0, exp(-(dx * dx + dy * dy)), rnd.y > 0.35) * lip * (0.001 + 0.0015 * rnd.x);
    }
    r.h = (base * 1.1 - knock) * q.g0.x;
    r.cav = 1.0 - 0.2 * lsat(knock / 0.002);
    r.keep = mix(1.0, 0.6, lss(0.0003, 0.0012, abs(base)));
    return r;
  }
  //
  let rel = q.p.xz - vec2f(${f(BX)}, ${f(BZ)}); let rad = length(rel);
  let cq = vec2f((atan2(rel.y, rel.x) / 6.2831853 + 0.5) * ${CW}.0, q.uv.y * ${CH}.0);
  var h = range_ring(cq, q.sp * 0.6) * q.g0.x;
  //
  let room = max(0.9275 - q.p.y, 0.0) / max(q.n.y, 0.3);
  h = min(h, room) * lss(2.0, 12.0, cq.y);
  r.h = h;
  //
  let sk = lss(96.0, 120.0, cq.y);
  if (sk > 0.0) { r.off = vec3f(0, max(range_deck(q.p, q.sp), 0.0) * sk, 0); }
  return r;
}
`,
};
