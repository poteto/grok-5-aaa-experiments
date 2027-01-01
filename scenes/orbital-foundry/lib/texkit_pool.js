// Plugs into lib/texkit_stream.js as its backend and exposes globalThis.__streamCore to the host adapter.
import { streamReg } from './texkit_stream.js';
import { reliefPool } from './texkit_relief.js';
import { createResidency as standIn } from './texkit_pool_res.js';
import { sizePool } from './texkit_mem.js';
import { createQuality, controls, override, Q_WGSL } from './texkit_budget.js';
const HAS_RES = true;
const PAGE = 128,
  GUT = 4,
  CELL = PAGE + 2 * GUT,
  ANISO = 4,
  HEAD = 16,
  MB = 1048576,
  SPARSE = 8,
  BAND = 0.4,
  BIAS = 0.35,
  SEL = 3;
const F = (v) => {
  const s = String(+(+v).toPrecision(9));
  return /[.e]/.test(s) ? s : s + '.0';
};
const now = () => performance.now();
const warn = (...a) => {
  const m = a.join(' ');
  streamReg.errors?.push(m);
  console.warn('stream pool: ' + m);
};

function pyramid(W, H) {
  const L = [];
  for (let v = 0; v < 24; v++) {
    const w = W / 2 ** v,
      h = H / 2 ** v,
      up = L[v - 1];
    L.push({
      nx: up ? (up.nx + 1) >> 1 : Math.max(1, Math.ceil(w / PAGE)),
      ny: up ? (up.ny + 1) >> 1 : Math.max(1, Math.ceil(h / PAGE)),
      w,
      h,
    });
    if (Math.max(w, h) <= 64) break;
  }
  return L;
}
const count = (L, from = 0, to = L.length) => {
  let n = 0;
  for (let v = from; v < to; v++) n += L[v].nx * L[v].ny;
  return n;
};

const SC = CELL + 2,
  BATCH = 32;
const JOBS = `
struct TxPlJob { a: vec4f, b: vec4f, c: vec4u, d: vec4u, e: vec4f };
@group(0) @binding(0) var<storage, read> tx_plJobs: array<TxPlJob>;
@group(0) @binding(1) var tx_plDst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read_write> tx_plScr: array<vec4u>;
`;
const store = (n) =>
  ['a', 'b', 'c']
    .slice(0, n)
    .map((c, i) => `textureStore(tx_plDst, o + vec2i(${i * CELL}, 0), i32(J.c.z), p.${c});`)
    .join(' ');

const SF = (v) => {
  const s = String(+(+v).toPrecision(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
function shared(S) {
  const code = S.bake.code;
  const at = code.lastIndexOf('\nfn tx_gen(uv: vec2f, texel: f32, layer: u32) -> TxP {');
  if (at < 0) return { code, own: false };
  const o = `vec2f(${SF(S.origin[0])}, ${SF(S.origin[1])})`,
    z = `vec2f(${SF(S.size[0])}, ${SF(S.size[1])})`;
  const fix =
    S.wrap === 'repeat'
      ? `(${o} + fract((uv - ${o}) / ${z}) * ${z})`
      : `clamp(uv, min(${o}, ${o} + ${z}), max(${o}, ${o} + ${z}))`;
  let tail = code.slice(at);
  if (!tail.includes(`let u0 = ${fix};`)) return { code, own: false };
  if (S.twoPass) {
    const k = tail.indexOf('\nfn tx_one(');
    if (k < 0) return { code, own: false };
    tail = tail.slice(k);
  } else if (tail.includes('let u1 =')) return { code, own: false };
  return { code: code.slice(0, at) + tail.split(`let u0 = ${fix};`).join('let u0 = uv;'), own: true };
}
function bakeCode(S) {
  const { code, own } = shared(S);
  const uvOf = (off) =>
    own ? `tx_plFix(J.a.xy + (vec2f(g.xy) ${off}) * J.a.zw, J)` : `J.a.xy + (vec2f(g.xy) ${off}) * J.a.zw`;
  const fix = !own
    ? ''
    : S.wrap === 'repeat'
      ? 'fn tx_plFix(uv: vec2f, J: TxPlJob) -> vec2f { return J.e.xy + fract((uv - J.e.xy) / J.e.zw) * J.e.zw; }'
      : 'fn tx_plFix(uv: vec2f, J: TxPlJob) -> vec2f { return clamp(uv, min(J.e.xy, J.e.xy + J.e.zw), max(J.e.xy, J.e.xy + J.e.zw)); }';
  return (
    code +
    JOBS +
    fix +
    (S.twoPass
      ? `
@compute @workgroup_size(8, 8, 1) fn tx_plBake(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${SC}u || g.y >= ${SC}u) { return; }
  let J = tx_plJobs[g.z];
  let d = tx_one(${uvOf('- 0.5')}, J.b.x, J.c.w);
  let p = tx_enc(d, d.slope);
  let i = ((g.z * ${SC}u + g.y) * ${SC}u + g.x) * 2u;
  tx_plScr[i] = vec4u(pack4x8unorm(p.a), pack4x8unorm(p.b), pack4x8unorm(p.c), bitcast<u32>(d.height));
  tx_plScr[i + 1u] = vec4u(bitcast<u32>(d.slope.x), bitcast<u32>(d.slope.y), 0u, 0u);
}
`
      : `
@compute @workgroup_size(8, 8, 1) fn tx_plBake(@builtin(global_invocation_id) g: vec3u) {
  let J = tx_plJobs[g.z];
  let p = tx_gen(${uvOf('+ 0.5')}, J.b.x, J.c.w);
  let o = vec2i(J.c.xy + g.xy);
  ${store(S.planes)}
}
`)
  );
}

const SLOPE =
  JOBS +
  `
fn tx_plH(i: u32) -> f32 { return bitcast<f32>(tx_plScr[i * 2u].w); }
@compute @workgroup_size(8, 8, 1) fn tx_plSlope(@builtin(global_invocation_id) g: vec3u) {
  let J = tx_plJobs[g.z];
  let i = (g.z * ${SC}u + g.y + 1u) * ${SC}u + g.x + 1u;
  let q = tx_plScr[i * 2u]; let w = tx_plScr[i * 2u + 1u];
  let gr = vec2f((tx_plH(i + 1u) - tx_plH(i - 1u)) / (2.0 * J.a.z), (tx_plH(i + ${SC}u) - tx_plH(i - ${SC}u)) / (2.0 * J.a.w));
  let n = normalize(vec3f(-(gr + bitcast<vec2f>(w.xy)), 1.0)).xy * 0.5 + 0.5;
  let o = vec2i(J.c.xy + g.xy); let z = i32(J.c.z);
  let a = unpack4x8unorm(q.x);
  if (J.d.x == 1u) { textureStore(tx_plDst, o, z, vec4f(n, a.zw)); return; }
  textureStore(tx_plDst, o, z, a);
  textureStore(tx_plDst, o + vec2i(${CELL}, 0), z, vec4f(n, unpack4x8unorm(q.y).zw));
  if (J.d.x > 2u) { textureStore(tx_plDst, o + vec2i(${2 * CELL}, 0), z, unpack4x8unorm(q.z)); }
}
`;

const GATHER = `
@group(0) @binding(0) var<storage, read_write> fb: array<u32>;
@group(0) @binding(1) var<storage, read_write> got: array<u32>;
@compute @workgroup_size(64) fn tx_plGather(@builtin(global_invocation_id) g: vec3u) {
  let base = fb[5]; let n = fb[6];
  let w = g.x; if (w * 32u >= n) { return; }
  var bits = 0u;
  for (var j = 0u; j < 32u; j++) {
    let i = w * 32u + j;
    if (i < n && fb[base + i] != 0u) { fb[base + i] = 0u; bits |= 1u << j; }
  }
  got[w] = bits;
}
`;

function sampleCode({ AW, AH, fbOff, fadeBase, maxP, minP, band, aniso }) {
  const tap = (n) => {
    const uv = n ? `uv + vec2f(${F((n * CELL) / AW)}, 0.0)` : 'uv';
    return aniso > 1
      ? `textureSampleGrad(tx_plAtlas, tx_plSmp, ${uv}, z, gx * k, gy * k)`
      : `textureSampleLevel(tx_plAtlas, tx_plSmp, ${uv}, z, 0.0)`;
  };
  const G = (v) => String(+(+v).toPrecision(7)).replace(/^(-?\d+)$/, '$1.');
  const acc = (c, n) => {
    const st = `o.${c} = mix(o.${c}, ${tap(n)}, m);`;
    return n && minP <= n ? `if ((S.w & 3u) > ${n}u) { ${st} }` : st;
  };
  // [4] tx_q, [7] tx_qRelief, [8] tx_qDetail, [9] quality bias, [10] anisotropy
  const lowA = aniso > 2;
  return (
    Q_WGSL +
    `
fn tx_plAt(S: vec4u, c: vec2u, l: u32) -> u32 { let d = S.x + l * 2u; let e = c >> vec2u(l); return tx_fb[d] + S.y + e.y * tx_fb[d + 1u] + e.x; }
fn tx_plGet(S: vec4u, size: vec2f, bias: f32, q: vec2f, dx: vec2f, dy: vec2f) -> TxQ {
  var gx = dx * size; var gy = dy * size;
  let la = dot(gx, gx); let lc = dot(gy, gy); let hi = max(max(la, lc), 1e-12);
  var raw = 0.5 * log2(max(max(min(la, lc), hi * ${G(1 / (SEL * SEL))}), 1e-12)) + bias;
  let qb = bitcast<f32>(tx_fb[9]);${lowA ? ` let qa = bitcast<f32>(tx_fb[10]); var sel = ${G(1 / (SEL * SEL))};` : ''}
  if (qb != 0.0) {${lowA ? ` if (qa < ${F(aniso)}) { let e = ${F(SEL)} - (${F(aniso)} - qa) * ${G(1 / (aniso - 2))}; sel = 1.0 / (e * e); raw = 0.5 * log2(max(max(min(la, lc), hi * sel), 1e-12)) + bias; }` : ''} raw += qb; }
  let top = S.z; let t0 = q * size;
  let c = min(vec2u(t0 * ${F(1 / PAGE)}), vec2u(ceil(size * ${F(1 / PAGE)})) - 1u);
  let sh = tx_fb[0];
  if (sh != 0u) {
    let want = min(u32(max(raw, 0.0)), top);
    if (want < (S.w >> 2u) && (((bitcast<u32>(q.x) ^ (bitcast<u32>(q.y) * 2891336453u) ^ tx_fb[3]) * 2246822519u) >> 24u) < sh) {
      let i = tx_plAt(S, c, want) + ${fbOff}u;
      if (tx_fb[i] == 0u) { tx_fb[i] = 1u; }
    }
  }
  let lod = clamp(raw + bitcast<f32>(tx_fb[2]), 0.0, f32(top));
  var l = u32(lod);
  var w = saturate((lod - f32(l)) * ${G(1 / band)} - ${G((1 - band) / band)});
  let fl = tx_fb[1];
  var o: TxQ; var m = 1.0; var shown = 0.0;
  for (var it = 0u; it < 2u; it++) {
    let e = tx_fb[tx_plAt(S, c, l)];
    let a = e >> 14u; let f = f32(1u << a);
    if (it == 0u) {
      if (a > l) { w = 0.0; }
      if (fl > 1u) { w = max(w, f32(tx_fb[${fadeBase}u + (e & 0x3fffu)]) * ${G(1 / 255)}); }
      if (a >= top || w < 0.02) { w = 0.0; }
      ${aniso > 1 ? `let s = min(1.0, f * ${G(ANISO)} * inverseSqrt(hi)); gx *= s; gy *= s;` : ''}
      ${lowA ? `if (qa < ${F(aniso)}) { let r = min(1.0, qa * sqrt(max(max(min(la, lc), hi * sel), 1e-12) / hi)); if (la > lc) { gx *= r; } else { gy *= r; } }` : ''}
    }
    let inv = vec2f(${G(1 / AW)}, ${G(1 / AH)});
    let uv = (vec2f(f32(e & 15u), f32((e >> 4u) & 7u)) * ${F(CELL)} + ${F(GUT)} + t0 / f - vec2f(c >> vec2u(a)) * ${F(PAGE)}) * inv;
    let z = i32((e >> 7u) & 127u);${aniso > 1 ? ' let k = inv / f;' : ''}
    ${[acc('a', 0), maxP > 1 ? acc('b', 1) : '', maxP > 2 ? acc('c', 2) : ''].filter(Boolean).join('\n    ')}
    shown = mix(shown, f32(a), m);
    if (w == 0.0) { break; }
    l = a + 1u; m = w;
  }
  if ((fl & 1u) != 0u) { o.dbg = tx_levelTint(shown); }
  return o;
}
`
  );
}

const RES = !HAS_RES
  ? Promise.resolve(standIn)
  : import('./texkit_res.js').then(
      (m) => (typeof m.createResidency === 'function' ? m.createResidency : standIn),
      (e) => {
        warn('residency unavailable:', e.message);
        return standIn;
      },
    );

function blank(S) {
  const f = S.fb || {},
    c = f.color || [1, 1, 1],
    b = (v) => Math.round(255 * Math.max(0, Math.min(1, v || 0)));
  const ec = (v) => (S.mul ? v * 0.5 : Math.sqrt(Math.max(0, v))),
    er = S.mul ? (f.rough || 0) + 0.5 : (f.rough ?? 0.5);
  const P =
    S.pack === 3
      ? [f.raw || [0.5, 0.5, 0.5, 0.5]]
      : S.pack === 1
        ? [[0.5, 0.5, ec(c[1]), er]]
        : [
            [ec(c[0]), ec(c[1]), ec(c[2]), er],
            [0.5, 0.5, 0, f.cavity ?? 1],
            [f.extra || 0, 0.5, 0, 1],
          ];
  return P.slice(0, S.planes).map((v) => {
    const w = new Uint8Array(v.map(b)),
      a = new Uint32Array(CELL * CELL);
    a.fill(new Uint32Array(w.buffer)[0]);
    return a;
  });
}

const KSPAN = 2 ** 32,
  SSPAN = 65536;
function composite(make, classes, perFrame, fadeFrames) {
  const where = [];
  classes.forEach((C, ci) => {
    const share = Math.max(2, Math.round(perFrame * C.share));
    C.R = make({
      surfaces: C.surfs.map((q, j) => ({
        id: j,
        layers: q.layers,
        levels: q.L.map((l) => ({ nx: l.nx, ny: l.ny })),
        pinned: q.pin,
      })),
      capacity: C.cap,
      perFrame: share,
      fadeFrames,
      moves: true,
      keepSlots: true,
    });
    C.surfs.forEach((q, j) => {
      where[q.i] = [ci, j];
    });
    C.ci = ci;
  });
  const cls = (k) => classes[Math.floor(k / KSPAN)],
    loc = (k) => k % KSPAN;
  const split = (keys) => {
    const A = classes.map(() => []);
    for (const k of keys || []) {
      const c = Math.floor(k / KSPAN);
      if (A[c]) A[c].push(loc(k));
    }
    return A;
  };
  return {
    key(s, l, v, x, y) {
      const [c, j] = where[s];
      return c * KSPAN + classes[c].R.key(j, l, v, x, y);
    },
    page(k) {
      const C = cls(k),
        p = C?.R.page(loc(k));
      if (!p) return null;
      return { s: C.surfs[p.s].i, layer: p.layer, level: p.level, x: p.x, y: p.y };
    },
    slot(k) {
      const C = cls(k),
        s = C ? C.R.slot(loc(k)) : -1;
      return s >= 0 ? C.ci * SSPAN + s : -1;
    },
    fade(k) {
      const C = cls(k);
      return C.R.fade ? C.R.fade(loc(k)) : 1;
    },
    own: typeof classes[0].R.bias === 'function',
    update(keys, { exact = false, ahead = [], budget, rush = false } = {}) {
      const A = split(keys),
        B = split(ahead),
        load = [],
        evict = [],
        move = [];
      let bias = 0;
      let left = budget;
      for (const C of classes) {
        const o = { exact, ahead: B[C.ci] };
        if (left !== undefined)
          o.budget = classes.length > 1 && !rush ? Math.max(1, Math.ceil(left * Math.max(C.share, 0.5))) : left;
        const r = C.R.update(A[C.ci], o) || {};
        if (left !== undefined) left = Math.max(1, left - (r.load?.length || 0));
        bias = Math.max(bias, +r.bias || 0);
        for (const e of r.move || [])
          move.push({ key: C.ci * KSPAN + e.key, from: C.ci * SSPAN + e.from, to: C.ci * SSPAN + e.to });
        for (const e of r.load || [])
          load.push({ key: C.ci * KSPAN + e.key, slot: C.ci * SSPAN + e.slot, now: e.ahead && e.fade >= 1 });
        for (const e of r.evict || []) evict.push({ key: C.ci * KSPAN + e.key, slot: C.ci * SSPAN + e.slot });
      }
      return { load, evict, move, bias };
    },
    pending() {
      let n = 0;
      for (const C of classes) n += +(typeof C.R.pending === 'function' ? C.R.pending() : C.R.stats?.().pending) || 0;
      return n;
    },
    remember(s, k) {
      const A = split(k);
      for (const C of classes) C.R.remember?.(s, A[C.ci]);
    },
    recall(s) {
      const out = [];
      for (const C of classes) for (const k of C.R.recall?.(s) || []) out.push(C.ci * KSPAN + k);
      return out;
    },
  };
}

export async function createPool(device, list, cfg = {}, slots = 8, ctx = null) {
  const t0 = now(),
    TU = GPUTextureUsage,
    BU = GPUBufferUsage;
  if (slots < 1) throw new Error('no texture slot');
  const live = list.filter((s) => s.bake);
  if (!live.length) throw new Error('no surface to stream');
  const ec = ctx?.config,
    inside = !!(cfg.interior ?? streamReg.interior ?? (ec && ec.cleared && !ec.stage));
  let poolMB = Math.max(8, Math.min(600, +cfg.poolMB || (inside ? 160 : 224)));
  const wholeTiles = Math.floor(((cfg.residentMB ?? 4) * MB) / (CELL * CELL * 4));
  const tileBytes = CELL * CELL * 4;
  const band = Math.max(0.05, Math.min(1, +cfg.blend || BAND)),
    aniso = Math.max(1, Math.min(ANISO, (cfg.aniso ?? ANISO) | 0));
  const jobL = device.createBindGroupLayout({
    label: 'stream pool jobs',
    entries: [
      { binding: 0, visibility: 4, buffer: { type: 'read-only-storage' } },
      {
        binding: 1,
        visibility: 4,
        storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d-array' },
      },
      { binding: 2, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
  const comp = (code, entryPoint, label, layout = 'auto') =>
    device.createComputePipelineAsync({
      label,
      layout,
      compute: { module: device.createShaderModule({ code, label }), entryPoint },
    });
  const slopeP = live.some((S) => S.twoPass)
    ? comp(
        SLOPE,
        'tx_plSlope',
        'stream pool slope',
        device.createPipelineLayout({ label: 'stream pool slope', bindGroupLayouts: [jobL] }),
      )
    : null;
  slopeP?.catch(() => {});
  const gatherP = comp(GATHER, 'tx_plGather', 'stream pool gather');
  gatherP.catch(() => {});
  const made = new Map();
  const surfs = live.map((S, i) => {
    let P;
    try {
      const code = bakeCode(S);
      P = made.get(code);
      if (!P)
        made.set(
          code,
          (P = comp(
            code,
            'tx_plBake',
            'stream pool bake ' + S.name,
            device.createPipelineLayout({ label: 'stream pool bake', bindGroupLayouts: [jobL, S.bake.layout] }),
          )),
        );
    } catch (e) {
      P = Promise.reject(e);
    }
    const q = {
      S,
      i,
      pipe: null,
      W: Math.max(1, S.W),
      H: Math.max(1, S.H),
      layers: Math.max(1, S.layers | 0),
      planes: S.planes,
      rep: S.wrap !== 'clamp',
      cut: 0,
    };
    q.built = P.then(
      (p) => {
        if (q.S.late?.waiting()) {
          q.held = p;
          if (q.S.late.blank) q.blank = q.S.late.blank(CELL * CELL);
        } else q.pipe = p;
      },
      (e) => {
        warn(`${S.name}: ${e.message || e}`);
        q.blank = blank(S);
      },
    );
    return q;
  });
  let slope = null,
    gather = null,
    gotG = null,
    up = false;
  const size = (q) => count(q.L) * q.layers,
    total = () => surfs.reduce((n, q) => n + size(q), 0);
  const limitB = Math.min(
    device.limits.maxStorageBufferBindingSize || 128 * MB,
    device.limits.maxBufferSize || 256 * MB,
  );
  const maxEntries = Math.max(4096, Math.min(cfg.maxPages || 6 << 20, Math.floor(limitB / 12)));
  const est = (w, h, n) => Math.ceil(w / PAGE) * Math.ceil(h / PAGE) * n * 1.34 + 8 * n;
  for (const q of surfs) {
    q.W0 = q.W;
    q.H0 = q.H;
    if (!Number.isFinite(q.W) || !Number.isFinite(q.H)) {
      q.W = q.H = 1024;
    }
    let k = Math.min(1, 2 ** 20 / Math.max(q.W, q.H));
    const e = est(q.W * k, q.H * k, q.layers);
    if (e > maxEntries) k *= Math.sqrt(maxEntries / e);
    q.W = Math.max(1, Math.round(q.W * k));
    q.H = Math.max(1, Math.round(q.H * k));
    q.L = pyramid(q.W, q.H);
  }
  while (total() > maxEntries) {
    const q = surfs.reduce((a, b) => (size(b) > size(a) ? b : a));
    if (q.L.length < 2 || Math.max(q.W, q.H) < 64) break;
    q.W = Math.max(1, Math.floor(q.W * 0.85));
    q.H = Math.max(1, Math.floor(q.H * 0.85));
    q.L = pyramid(q.W, q.H);
  }
  for (const q of surfs) {
    q.cut = Math.max(0, Math.round(Math.log2(q.W0 / q.W)) || 0);
    q.shrunk = q.W < q.W0 * 0.999;
  }
  const needTiles = surfs.reduce((n, q) => n + size(q) * q.planes, 0);
  const sized =
    +cfg.poolMB || cfg.fit === false
      ? null
      : sizePool(
          surfs.map((q) => {
            let v = q.L.length - 1;
            while (v > 0 && q.L[v - 1].nx * q.L[v - 1].ny <= 1) v--;
            return {
              name: q.S.name,
              spec: q.S.spec,
              pages: size(q),
              layers: q.layers,
              planes: q.planes,
              rep: q.rep,
              pinned: count(q.L, v) * q.layers,
            };
          }),
          cfg,
          inside,
        );
  if (sized) poolMB = sized.mb;
  const budget = Math.min(Math.floor((poolMB * MB) / tileBytes), 16380);
  let tiles = Math.min(budget, needTiles);
  const cols = 12,
    rows = Math.max(1, Math.min(8, Math.ceil(tiles / cols)));
  const per = cols * rows,
    maxL = Math.min(120, device.limits.maxTextureArrayLayers || 256);
  const layersA = Math.max(1, Math.min(needTiles <= budget ? Math.ceil(tiles / per) : Math.floor(tiles / per), maxL));
  tiles = Math.min(per * layersA, 16380);
  const AW = cols * CELL,
    AH = rows * CELL;
  const classes = [1, 2, 3]
    .map((p) => ({ p, surfs: surfs.filter((q) => q.planes === p) }))
    .filter((C) => C.surfs.length);
  const all = needTiles <= budget && needTiles <= tiles && needTiles <= wholeTiles;
  for (const C of classes) {
    C.need = C.surfs.reduce((n, q) => n + size(q), 0);
    for (const q of C.surfs) {
      let v = q.L.length - 1;
      while (v > 0 && q.L[v - 1].nx * q.L[v - 1].ny <= 1) v--;
      q.pin = all ? 0 : v;
    }
    C.pinned = () => C.surfs.reduce((n, q) => n + count(q.L, q.pin) * q.layers, 0);
    C.weight = C.surfs.reduce((n, q) => n + Math.min(size(q), 4000) * q.planes, 0);
  }
  if (all)
    for (const C of classes) {
      C.cap = C.need;
      C.share = (C.need * C.p) / needTiles;
    }
  else if (sized) {
    for (const C of classes) {
      C.cap = Math.min(C.need, sized.byClass[C.p] || 64);
      C.share = (C.cap * C.p) / tiles;
      for (const q of C.surfs.slice().sort((a, b) => size(a) - size(b)))
        if (q.rep && size(q) <= 8 && C.pinned() - count(q.L, q.pin) * q.layers + size(q) <= Math.floor(C.cap * 0.25))
          q.pin = 0;
    }
  } else {
    let left = tiles,
      open = classes.slice();
    for (;;) {
      const W = open.reduce((n, C) => n + C.weight, 0);
      const fits = open.filter((C) => C.need * C.p <= Math.min((left * C.weight) / W, wholeTiles / 2));
      if (!fits.length) {
        const floorN = (C) => C.surfs.reduce((n, q) => n + q.layers, 0) * 2;
        const held = open.reduce((n, C) => n + floorN(C) * C.p, 0),
          spare = Math.max(0, left - held);
        for (const C of open) C.cap = Math.min(C.need, floorN(C) + Math.floor((spare * C.weight) / W / C.p));
        break;
      }
      for (const C of fits) {
        C.cap = C.need;
        C.whole = true;
        left -= C.need * C.p;
        for (const q of C.surfs) q.pin = 0;
      }
      open = open.filter((C) => !fits.includes(C));
      if (!open.length) break;
    }
    for (const C of classes) {
      C.share = (C.cap * C.p) / tiles;
      if (C.whole) continue;
      const pinCap = Math.floor(C.cap * 0.25);
      while (C.pinned() > pinCap) {
        const q = C.surfs
          .filter((q) => q.pin < q.L.length - 1)
          .sort((a, b) => count(b.L, b.pin) * b.layers - count(a.L, a.pin) * a.layers)[0];
        if (!q) break;
        q.pin++;
      }
      if (C.pinned() > C.cap) throw new Error('pool too small for the coarsest pages');
      for (const q of C.surfs.slice().sort((a, b) => size(a) - size(b)))
        if (q.rep && size(q) <= 8 && C.pinned() - count(q.L, q.pin) * q.layers + size(q) <= pinCap) q.pin = 0;
    }
  }
  let cur = 0;
  for (const C of classes) {
    C.tile = new Int32Array(C.cap);
    for (let s = 0; s < C.cap; s++) {
      if ((cur % cols) + C.p > cols) cur += cols - (cur % cols);
      C.tile[s] = cur;
      cur += C.p;
    }
  }
  const nLayers = Math.max(1, Math.ceil(cur / per));
  let at = HEAD;
  for (const q of surfs) {
    q.d = at;
    at += q.L.length * 2;
  }
  const tA = at;
  let fb = 0;
  for (const q of surfs) {
    q.t = at;
    q.stride = count(q.L);
    q.f = at - tA;
    q.fbs = count(q.L, 0, q.pin);
    let o = 0;
    q.off = q.L.map((l) => {
      const r = o;
      o += l.nx * l.ny;
      return r;
    });
    q.res = Array.from({ length: q.layers }, () => new Map());
    at += q.stride * q.layers;
    if (q.fbs) fb = at - tA;
  }
  const fadeBase = at,
    fbBase = at + 16384,
    fbN = Math.max(4, fb);
  const tab = new Uint32Array(fbBase),
    tabF = new Float32Array(tab.buffer);
  for (const q of surfs) q.L.forEach((l, v) => tab.set([q.t + q.off[v], l.nx], q.d + v * 2));
  const WORDS = Math.ceil(fb / 32);
  tab[5] = fbBase;
  tab[6] = fb;
  const perFrame = cfg.perFrame || 10,
    fadeFrames = cfg.fadeFrames ?? 15;
  const open = (mk) => {
    const r = composite(mk, classes, perFrame, fadeFrames);
    r.update([], { exact: true });
    for (const q of surfs)
      for (let l = 0; l < q.layers; l++) {
        const sl = r.slot(r.key(q.i, l, q.L.length - 1, 0, 0));
        if (!(sl >= 0 && sl % SSPAN < classes[Math.floor(sl / SSPAN)].cap))
          throw new Error('residency gave no slot for a pinned page');
      }
    return r;
  };
  let make = await RES,
    R;
  try {
    R = open(make);
  } catch (e) {
    if (make === standIn) throw e;
    warn('residency fallback:', e.message);
    make = standIn;
    R = open(make);
  }
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  const atlas = device.createTexture({
    label: 'stream pool atlas',
    size: [AW, AH, nLayers],
    format: 'rgba8unorm',
    usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_SRC | TU.COPY_DST,
  });
  const buf = device.createBuffer({
    label: 'stream pool table',
    size: (fbBase + fbN) * 4,
    usage: BU.STORAGE | BU.COPY_DST | BU.COPY_SRC,
  });
  Promise.all([device.popErrorScope(), device.popErrorScope()]).then(
    ([a, b]) => {
      if (a || b) warn('pool memory:', (a || b).message);
    },
    () => {},
  );
  const view = atlas.createView({ dimension: '2d-array' });
  const smp = device.createSampler({
    label: 'stream pool',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: aniso,
  });
  const jobBuf = device.createBuffer({ label: 'stream pool jobs', size: BATCH * 80, usage: BU.STORAGE | BU.COPY_DST });
  const scr = device.createBuffer({
    label: 'stream pool scratch',
    size: slopeP ? BATCH * SC * SC * 32 : 32,
    usage: BU.STORAGE,
  });
  const jobG = device.createBindGroup({
    layout: jobL,
    entries: [
      { binding: 0, resource: { buffer: jobBuf } },
      { binding: 1, resource: view },
      { binding: 2, resource: { buffer: scr } },
    ],
  });
  const owner = new Map();
  for (const C of classes) {
    C.free = [];
    for (let i = C.cap - 1; i >= 0; i--) C.free.push(i);
    for (const q of C.surfs) q.C = C;
  }
  let baked = 0,
    lastBaked = 0;
  const changed = [],
    freed = [];
  const fading = new Set();
  const idx = (q, p) => q.off[p.level] + p.y * q.L[p.level].nx + p.x;
  const place = (p, at) => {
    const tile = p.C.tile[at],
      r = tile % per;
    p.at = at;
    p.tile = tile;
    p.code = (r % cols) | (Math.floor(r / cols) << 4) | (Math.floor(tile / per) << 7);
  };
  function release(slot) {
    const o = owner.get(slot);
    if (!o) return;
    owner.delete(slot);
    fading.delete(o);
    if (o.at >= 0) {
      o.C.free.push(o.at);
      tab[fadeBase + o.code] = 0;
    }
    const q = surfs[o.s];
    q.res[o.layer].delete(idx(q, o));
    changed.push(o);
  }
  function admit(list, exact) {
    const J = [];
    for (const { key, slot, now: at1 } of list) {
      release(slot);
      const pg = R.page(key),
        q = pg && surfs[pg.s];
      if (!q) continue;
      const p = { ...pg, key, slot, C: q.C, at: -1, fade: 1, id: q.t + pg.layer * q.stride + idx(q, pg) };
      if (!exact) {
        if (!p.C.free.length) continue;
        place(p, p.C.free.pop());
      }
      owner.set(slot, p);
      q.res[p.layer].set(idx(q, p), p);
      changed.push(p);
      if (!exact && !at1 && p.level < q.pin && fadeFrames > 1) {
        const up = q.res[p.layer].get(q.off[p.level + 1] + (p.y >> 1) * q.L[p.level + 1].nx + (p.x >> 1));
        p.born =
          up && fading.has(up)
            ? Math.min(clock + fadeFrames, Math.max(clock, up.born + Math.round(fadeFrames * 0.6)))
            : clock;
        fading.add(p);
      }
      J.push(p);
    }
    return J;
  }
  let hold = null,
    holdN = 0;
  const xy = (tile) => {
    const r = tile % per;
    return [(r % cols) * CELL, Math.floor(r / cols) * CELL, Math.floor(tile / per)];
  };
  /*hitch5s*/
  let h5 = false,
    h5q = null,
    h5t = null;
  const h5S = (globalThis.__hitch5s ||= { fills: 0, moved: 0, baked: 0, slices: 0, forced: 0, ms: 0 });
  //
  function h5order(moves) {
    const into = new Map(),
      from = new Set(),
      out = [];
    for (const m of moves) {
      into.set(m[1], m);
      from.add(m[0]);
    }
    const pull = (m, stop) => {
      for (; m; m = into.get(m[0])) {
        into.delete(m[1]);
        out.push(m);
        if (m[0] === stop) break;
      }
    };
    for (const m of moves) if (!from.has(m[1])) pull(m, -1);
    for (const m of moves)
      if (into.get(m[1]) === m) {
        into.delete(m[1]);
        out.push([m[0], -1, m[2]]);
        pull(into.get(m[0]), m[1]);
        out.push([-1, m[1], m[2]]);
      }
    return out;
  }
  //
  const H5N = 128;
  const h5xy = (k) => [(k % 8) * CELL, (Math.floor(k / 8) % 8) * CELL, Math.floor(k / 64)];
  function h5copy(q, max) {
    h5t ||= device.createTexture({
      label: 'stream pool hold',
      size: [CELL * 8, CELL * 8, H5N / 64 + 1],
      format: 'rgba8unorm',
      usage: TU.COPY_SRC | TU.COPY_DST,
    });
    const L = [];
    let n = 0,
      parked = false;
    while (q.m < q.M.length) {
      const [a, b, w] = q.M[q.m];
      if (L.length && (n + w > max || n + w > H5N || ((a < 0 || b < 0) && parked))) break;
      if (a < 0 || b < 0) parked = true;
      L.push([a, b, w, a < 0 || b < 0 ? H5N : n]);
      if (a >= 0 && b >= 0) n += w;
      q.m++;
    }
    const enc = device.createCommandEncoder({ label: 'stream pool move' });
    const run = (t, k, w, back) => {
      for (let i = 0; i < w;) {
        const r = Math.min(w - i, cols - (((t + i) % per) % cols), 8 - ((k + i) % 8));
        const A = { texture: atlas, origin: xy(t + i) },
          S = { texture: h5t, origin: h5xy(k + i) };
        enc.copyTextureToTexture(back ? S : A, back ? A : S, [CELL * r, CELL]);
        i += r;
      }
    };
    for (const [a, , w, k] of L) if (a >= 0) run(a, k, w, false);
    for (const [, b, w, k] of L) if (b >= 0) run(b, k, w, true);
    device.queue.submit([enc.finish()]);
  }
  function h5run(all) {
    const q = h5q;
    if (!q) return;
    if (q.m < q.M.length) {
      do h5copy(q, all ? H5N : q.k);
      while (all && q.m < q.M.length);
      if (!all) return;
    }
    if (q.j < q.J.length) {
      const e = all ? q.J.length : Math.min(q.J.length, q.j + q.b);
      bake(q.J.slice(q.j, e));
      q.j = e;
    }
    if (q.m >= q.M.length && q.j >= q.J.length) {
      lastBaked = q.J.length;
      h5q = null;
      h5t?.destroy();
      h5t = null;
    }
  }
  function h5done() {
    if (h5q) {
      h5S.forced++;
      h5run(true);
    }
  }
  function h5start(moves, J) {
    J.sort((a, b) => a.s - b.s || a.slot - b.slot);
    h5S.fills++;
    h5S.moved += moves.length;
    h5S.baked += J.length;
    if (moves.length || J.length) h5q = { M: h5order(moves), m: 0, J, j: 0, k: 16, b: 4 };
    else lastBaked = 0;
  }
  async function h5drain() {
    const q = h5q,
      t0 = performance.now();
    while (q && h5q === q && !dead) {
      if (performance.now() - t0 > 3000) {
        h5done();
        break;
      }
      const moving = q.m < q.M.length,
        a = performance.now();
      h5run(false);
      h5S.slices++;
      await device.queue.onSubmittedWorkDone();
      const ms = performance.now() - a;
      if (moving) q.k = ms > 30 ? Math.max(16, q.k >> 1) : Math.min(48, Math.round(q.k * 1.25));
      else q.b = ms > 30 ? Math.max(2, q.b >> 1) : Math.min(16, q.b + 1);
      await new Promise((r) => setTimeout(r, 4));
    }
    h5S.ms = Math.round(performance.now() - t0);
  }
  /*/hitch5s*/
  function settleExact() {
    const J = [],
      moves = [];
    for (const C of classes) {
      const mine = [...owner.values()].filter((p) => p.C === C).sort((a, b) => a.id - b.id);
      const used = new Uint8Array(C.cap);
      const order = [...mine.filter((p) => p.level >= surfs[p.s].pin), ...mine.filter((p) => p.level < surfs[p.s].pin)];
      for (const p of order) {
        let h = Math.imul(p.id ^ 0x9e3779b9, 0x85ebca6b);
        h ^= h >>> 13;
        h = Math.imul(h, 0xc2b2ae35);
        h ^= h >>> 16;
        let a = (h >>> 0) % C.cap;
        while (used[a]) a = (a + 1) % C.cap;
        used[a] = 1;
        if (p.at === a) continue;
        if (p.at >= 0) moves.push([p.tile, C.tile[a], C.p]);
        else J.push(p);
        place(p, a);
        changed.push(p);
      }
      C.free = [];
      for (let i = C.cap - 1; i >= 0; i--) if (!used[i]) C.free.push(i);
    }
    if (h5) {
      h5start(moves, J);
      return null;
    }
    if (moves.length) {
      const n = moves.reduce((s, m) => s + m[2], 0);
      if (n > holdN) {
        hold?.destroy();
        holdN = Math.max(64, Math.ceil(n / 64) * 64);
        hold = device.createTexture({
          label: 'stream pool hold',
          size: [CELL * 8, CELL * 8, holdN / 64],
          format: 'rgba8unorm',
          usage: TU.COPY_SRC | TU.COPY_DST,
        });
      }
      const enc = device.createCommandEncoder({ label: 'stream pool move' });
      for (const dir of [0, 1]) {
        let k = 0;
        for (const [a, b, w] of moves)
          for (let i = 0; i < w; i++, k++) {
            const H = { texture: hold, origin: [(k % 8) * CELL, (Math.floor(k / 8) % 8) * CELL, Math.floor(k / 64)] };
            if (dir) enc.copyTextureToTexture(H, { texture: atlas, origin: xy(b + i) }, [CELL, CELL]);
            else enc.copyTextureToTexture({ texture: atlas, origin: xy(a + i) }, H, [CELL, CELL]);
          }
      }
      device.queue.submit([enc.finish()]);
      if (holdN > 256) {
        hold.destroy();
        hold = null;
        holdN = 0;
      }
    }
    return J;
  }
  function bake(J) {
    lastBaked = J.length;
    if (!J.length) return;
    if (J.some((p) => !surfs[p.s].pipe)) {
      for (const p of J) {
        const q = surfs[p.s];
        if (!q.pipe)
          (q.blank ||= blank(q.S)).forEach((d, i) =>
            device.queue.writeTexture({ texture: atlas, origin: xy(p.tile + i) }, d, { bytesPerRow: CELL * 4 }, [
              CELL,
              CELL,
            ]),
          );
      }
      J = J.filter((p) => surfs[p.s].pipe);
    }
    J.sort((a, b) => a.s - b.s || a.slot - b.slot);
    const jf = new Float32Array(BATCH * 20),
      ju = new Uint32Array(jf.buffer);
    for (let i = 0; i < J.length;) {
      const q = surfs[J[i].s],
        S = q.S;
      let n = 1;
      while (i + n < J.length && J[i + n].s === q.i && n < BATCH) n++;
      for (let j = 0; j < n; j++) {
        const p = J[i + j],
          l = q.L[p.level],
          o = j * 20,
          z = Math.floor(p.tile / per),
          r = p.tile % per;
        const du = S.size[0] / l.w,
          dv = S.size[1] / l.h;
        jf[o] = S.origin[0] + (p.x * PAGE - GUT) * du;
        jf[o + 1] = S.origin[1] + (p.y * PAGE - GUT) * dv;
        jf[o + 2] = du;
        jf[o + 3] = dv;
        jf[o + 4] = Math.max(Math.abs(du), Math.abs(dv));
        ju[o + 8] = (r % cols) * CELL;
        ju[o + 9] = Math.floor(r / cols) * CELL;
        ju[o + 10] = z;
        ju[o + 11] = p.layer;
        ju[o + 12] = q.planes;
        jf[o + 16] = S.origin[0];
        jf[o + 17] = S.origin[1];
        jf[o + 18] = S.size[0];
        jf[o + 19] = S.size[1];
      }
      device.queue.writeBuffer(jobBuf, 0, jf, 0, n * 20);
      const enc = device.createCommandEncoder({ label: 'stream pool bake' });
      const pass = enc.beginComputePass({ label: 'stream pool bake' });
      pass.setBindGroup(0, jobG);
      pass.setBindGroup(1, S.bake.bindGroup);
      pass.setPipeline(q.pipe);
      const g1 = Math.ceil((S.twoPass ? SC : CELL) / 8);
      pass.dispatchWorkgroups(g1, g1, n);
      if (S.twoPass) {
        pass.setPipeline(slope);
        pass.dispatchWorkgroups(CELL / 8, CELL / 8, n);
      }
      pass.end();
      device.queue.submit([enc.finish()]);
      i += n;
    }
    baked += J.length;
  }
  const entry = (p) => (p.code | (p.level << 14)) >>> 0;
  const CH = 1024,
    dirty = new Uint8Array(Math.ceil(at / CH));
  let anyDirty = false;
  const mark = (a, b) => {
    for (let c = a >> 10, e = b >> 10; c <= e; c++) dirty[c] = 1;
    anyDirty = true;
  };
  function put(q, l, v, x, y, e) {
    const base = q.t + l * q.stride,
      i0 = base + q.off[v] + y * q.L[v].nx + x;
    const old = tab[i0];
    if (old === e) return;
    tab[i0] = e;
    mark(i0, i0);
    let x0 = x,
      x1 = x + 1,
      y0 = y,
      y1 = y + 1;
    for (let lv = v - 1; lv >= 0; lv--) {
      const { nx, ny } = q.L[lv],
        o = base + q.off[lv];
      x0 *= 2;
      y0 *= 2;
      x1 = Math.min(x1 * 2, nx);
      y1 = Math.min(y1 * 2, ny);
      let hit = false;
      for (let yy = y0; yy < y1; yy++) {
        const r = o + yy * nx;
        for (let i = r + x0, end = r + x1; i < end; i++)
          if (tab[i] === old) {
            tab[i] = e;
            hit = true;
          }
      }
      if (!hit) break;
      mark(o + y0 * nx + x0, o + (y1 - 1) * nx + x1 - 1);
    }
  }
  function fillAll(q, l) {
    const base = q.t + l * q.stride,
      res = q.res[l],
      by = q.L.map(() => []);
    for (const p of res.values()) by[p.level].push(p);
    for (let v = q.L.length - 1; v >= 0; v--) {
      const { nx, ny } = q.L[v],
        o = base + q.off[v];
      if (v < q.L.length - 1) {
        const up = base + q.off[v + 1],
          ux = q.L[v + 1].nx;
        for (let y = 0; y < ny; y++) {
          const r = up + (y >> 1) * ux,
            w = o + y * nx;
          for (let x = 0; x < nx; x++) tab[w + x] = tab[r + (x >> 1)];
        }
      }
      for (const p of by[v]) tab[o + p.y * nx + p.x] = entry(p);
    }
  }
  let fadeOn = false;
  function flush(exact) {
    if (fading.size || fadeOn) {
      for (const p of fading) {
        const fd = exact ? 1 : Math.max(0, Math.min(1, (clock - p.born + 1) / fadeFrames));
        tab[fadeBase + p.code] = fd >= 1 ? 0 : Math.round((1 - fd) * 255);
        if (fd >= 1) fading.delete(p);
      }
      if (exact || !fading.size) tab.fill(0, fadeBase, fbBase);
      device.queue.writeBuffer(buf, fadeBase * 4, tab, fadeBase, fbBase - fadeBase);
      const on = fading.size > 0;
      if (on !== fadeOn) {
        fadeOn = on;
        tab[1] = (tab[1] & 1) | (on ? 2 : 0);
        head();
      }
    }
    if (!changed.length) return false;
    changed.sort((a, b) => b.level - a.level);
    for (const p of changed) {
      const q = surfs[p.s],
        own = q.res[p.layer].get(idx(q, p));
      let e;
      if (own) e = entry(own);
      else if (p.level + 1 < q.L.length)
        e = tab[q.t + p.layer * q.stride + q.off[p.level + 1] + (p.y >> 1) * q.L[p.level + 1].nx + (p.x >> 1)];
      else continue;
      put(q, p.layer, p.level, p.x, p.y, e);
    }
    changed.length = 0;
    if (!anyDirty) return false;
    anyDirty = false;
    for (let c = 0; c < dirty.length;) {
      if (!dirty[c]) {
        c++;
        continue;
      }
      let e = c + 1,
        gap = 0;
      for (let j = c + 1; j < dirty.length && gap < 16; j++) {
        if (dirty[j]) {
          e = j + 1;
          gap = 0;
        } else gap++;
      }
      dirty.fill(0, c, e);
      const a = c * CH,
        b = Math.min(at, e * CH);
      device.queue.writeBuffer(buf, a * 4, tab, a, b - a);
      c = e;
    }
    return true;
  }
  const head = () => device.queue.writeBuffer(buf, 0, tab, 0, HEAD);
  const streamed = surfs.filter((q) => q.fbs > 0);
  const got = fb
    ? device.createBuffer({
        label: 'stream pool gathered',
        size: WORDS * 4,
        usage: BU.STORAGE | BU.COPY_SRC | BU.COPY_DST,
      })
    : null;
  function keyAt(i) {
    let lo = 0,
      hi = streamed.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (streamed[m].f <= i) lo = m;
      else hi = m - 1;
    }
    const q = streamed[lo],
      r = i - q.f,
      l = Math.floor(r / q.stride),
      o = r - l * q.stride;
    let v = 0;
    while (v + 1 < q.pin && q.off[v + 1] <= o) v++;
    const c = o - q.off[v],
      nx = q.L[v].nx,
      x = c % nx;
    return R.key(q.i, l, v, x, (c - x) / nx);
  }
  const reads = [];
  let dead = false;
  async function read() {
    if (!fb) return [];
    if (!gotG) {
      const b = device.createBuffer({ label: 'stream pool read', size: fbN * 4, usage: BU.MAP_READ | BU.COPY_DST });
      const enc = device.createCommandEncoder({ label: 'stream pool read' });
      enc.copyBufferToBuffer(buf, fbBase * 4, b, 0, fbN * 4);
      enc.clearBuffer(buf, fbBase * 4, fbN * 4);
      device.queue.submit([enc.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const A = new Uint32Array(b.getMappedRange()),
        keys = [];
      for (let i = 0; i < fb; i++) if (A[i]) keys.push(keyAt(i));
      b.destroy();
      return keys;
    }
    const b =
      reads.pop() ||
      device.createBuffer({ label: 'stream pool read', size: got.size, usage: BU.MAP_READ | BU.COPY_DST });
    const enc = device.createCommandEncoder({ label: 'stream pool read' });
    const pass = enc.beginComputePass({ label: 'stream pool gather' });
    pass.setPipeline(gather);
    pass.setBindGroup(0, gotG);
    pass.dispatchWorkgroups(Math.ceil(WORDS / 64));
    pass.end();
    enc.copyBufferToBuffer(got, 0, b, 0, got.size);
    device.queue.submit([enc.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const A = new Uint32Array(b.getMappedRange()),
      keys = [];
    for (let w = 0; w < WORDS; w++) {
      let m = A[w];
      while (m) {
        const j = 31 - Math.clz32(m & -m);
        keys.push(keyAt(w * 32 + j));
        m = (m & (m - 1)) >>> 0;
      }
    }
    b.unmap();
    if (dead) b.destroy();
    else reads.push(b);
    return keys;
  }
  const clearFb = () => {
    const enc = device.createCommandEncoder({ label: 'stream pool clear' });
    enc.clearBuffer(buf, fbBase * 4, fbN * 4);
    device.queue.submit([enc.finish()]);
  };
  const room = classes.map((C) => C.cap - C.pinned());
  function fit(keys) {
    const n = classes.map(() => 0);
    for (const k of keys) n[Math.floor(k / KSPAN)]++;
    if (classes.every((C, c) => n[c] * 1.5 + 8 <= room[c])) return { keys, b: 0 };
    const P = keys
      .filter((k) => R.page(k))
      .map((k) => {
        const p = R.page(k),
          q = surfs[p.s];
        return { q, l: p.layer, v: p.level, x: p.x, y: p.y };
      });
    const grow = (b, c) => {
      const all = new Set(),
        out = [];
      for (const p of P) {
        if (p.q.C.ci !== c) continue;
        const q = p.q;
        let v = p.v + b,
          x = p.x >> b,
          y = p.y >> b;
        const first = v;
        while (v < q.pin) {
          const id = q.t + p.l * q.stride + q.off[v] + y * q.L[v].nx + x;
          if (all.has(id)) break;
          all.add(id);
          if (v === first) out.push(R.key(q.i, p.l, v, x, y));
          v++;
          x >>= 1;
          y >>= 1;
        }
      }
      return { out, n: all.size };
    };
    let b = 0,
      sets;
    for (;;) {
      sets = classes.map((C, c) => grow(b, c));
      if (b >= 6 || sets.every((S, c) => S.n <= room[c])) break;
      b++;
    }
    return b ? { keys: sets.flatMap((S) => S.out), b } : { keys, b: 0 };
  }
  const fixed = !!cfg.perFrame,
    paceMs = +cfg.paceMs || 0.5,
    costs = [];
  let pace = 4,
    timing = false;
  function timed(J) {
    timing = true;
    const n = J.length,
      t0 = now();
    let t1 = t0;
    device.queue.onSubmittedWorkDone().then(
      () => {
        t1 = now();
      },
      () => {},
    );
    bake(J);
    device.queue.onSubmittedWorkDone().then(
      () => {
        timing = false;
        const t2 = now();
        costs.push((t2 - t1 > 0.05 ? t2 - t1 : t2 - t0) / n);
        if (costs.length > 10) costs.shift();
        if (costs.length < 3) return;
        const c = Math.max(0.01, Math.min(...costs));
        pace = Math.max(3, Math.min(perFrame, Math.round(paceMs / c)));
      },
      () => {
        timing = false;
      },
    );
  }
  let held = false,
    starved = 0,
    qLeft,
    qWall = 0,
    qShot,
    qT = -1,
    probingQ = false;
  const QC = controls(0, aniso);
  const Q = createQuality({ cfg, reg: streamReg, inside, relief: live.some((S) => S.relief), stats: () => qStats() });
  const pageMs = () => (costs.length ? Math.max(0.01, Math.min(...costs)) : 0.1);
  function qWrite(o) {
    controls(o.detail, aniso, QC);
    tabF[4] = o.user;
    tabF[7] = o.relief;
    tabF[8] = o.detail;
    tabF[9] = QC.bias;
    tabF[10] = QC.aniso;
  }
  function qSet(o) {
    Q.set(o);
    qWrite(Q.cur);
    if (!dead) head();
  }
  function qBudget(b0, ah) {
    if (held) return 0;
    const base = fixed ? perFrame : pace,
      due1 = due > 0 && ah?.length;
    if (qLeft === 0 && starved < 30 && !(due1 && due < 45)) return 0;
    if (QC.rate === 1 && qLeft === undefined) return b0;
    let n = base * QC.rate;
    if (qLeft !== undefined) n = Math.min(n, Math.max(Math.min(base, 3), qLeft / pageMs()));
    return Math.max(1, Math.min(rushMax, Math.round(n)));
  }
  const qPace = () => Math.max(1, Math.round((fixed ? perFrame : pace) * QC.rate));
  function qStats() {
    const d = [];
    for (const k of last) {
      const p = R.page(k),
        q = p && surfs[p.s];
      if (q) d.push((0.001 * q.W) / Math.abs(q.S.size[0]) / 2 ** p.level);
    }
    d.sort((a, b) => b - a);
    return { pages: owner.size, texelsPerMm: d.length ? +d[d.length >> 2].toFixed(2) : 0, gpuMB: mb(per * nLayers) };
  }
  function qInfo() {
    return { ...Q.cur, bias: QC.bias, aniso: QC.aniso, perFrame: qPace(), held: held || qLeft === 0 };
  }
  function qFrame(o) {
    const w = now(),
      t = +o.t || 0,
      jump = o.shotIndex !== qShot || !qWall || t < qT - 0.01 || t - qT > 0.5;
    const dt = t > qT && t - qT < 0.1 && !o.free ? t - qT : Math.min(0.1, Math.max(1 / 240, (w - qWall) / 1000));
    qWall = w;
    qShot = o.shotIndex;
    qT = t;
    const want = Q.target(t);
    if (jump) Q.set(want);
    else Q.ease(want, dt);
    qWrite(Q.cur);
    qLeft = Q.left();
    starved = qLeft === 0 ? starved + 1 : 0;
  }
  let stepped = false,
    due = 0,
    dueFor = null;
  const rushMax = Math.max(perFrame, +cfg.rushMax || 24);
  let probing = false,
    busy = false,
    tick = 0,
    last = [],
    ahead = [],
    gen = 0,
    pending = 0,
    fresh = false,
    fitted = null,
    clock = 0,
    idle = 0;
  function step(keys, exact, ah) {
    h5done();
    keys = Array.isArray(keys) ? keys : [...(keys || [])];
    if (R.own) fitted = { from: keys, keys, b: 0 };
    else if (exact || !fitted || fitted.from !== keys) fitted = { from: keys, ...fit(keys) };
    if (!exact) clock++;
    let budget = exact || fixed ? undefined : pace,
      rush = false;
    if (!exact) {
      budget = qBudget(budget, ah);
      if (budget === 0) {
        lastBaked = 0;
        fresh = true;
        return flush(false);
      }
    }
    if (budget !== undefined && due > 0 && ah?.length) {
      const need = Math.ceil((1.25 * (ah === dueFor ? pending : Math.max(pending, ah.length * 1.4))) / due);
      dueFor = ah;
      if (need > budget) {
        budget = Math.min(Math.max(budget, rushMax, cfg.rushMax ? 0 : Math.min(64, Math.floor(1.5 / pageMs()))), need);
        rush = true;
      }
    }
    const r = R.update(fitted.keys, { exact, ahead: ah || [], budget, rush });
    const b = (fitted.b = R.own ? r.bias : fitted.b);
    for (const e of r.evict) {
      const o = owner.get(e.slot);
      if (o && o.key === e.key) {
        o.was = o.at;
        release(e.slot);
        if (exact) freed.push(o);
      }
    }
    if (r.move.length) {
      const M = r.move.map((m) => [m, owner.get(m.from)]);
      for (const [m] of M) owner.delete(m.from);
      for (const [m, o] of M)
        if (o) {
          o.slot = m.to;
          owner.set(m.to, o);
        }
    }
    let load = r.load;
    if (exact && r.evict.length && load.length) {
      const kept = new Map();
      for (const o of freed) kept.set(o.key, o);
      load = load.filter(({ key, slot }) => {
        const o = kept.get(key);
        if (!o) return true;
        kept.delete(key);
        o.slot = slot;
        o.at = o.was;
        owner.set(slot, o);
        const q = surfs[o.s];
        q.res[o.layer].set(idx(q, o), o);
        return false;
      });
    }
    freed.length = 0;
    const J = admit(load, exact);
    if (!exact && !fixed && J.length >= 3 && !timing) timed(J);
    else if (exact && h5) settleExact();
    else bake(exact ? settleExact() : J);
    const nb = exact ? b : tabF[2] + Math.max(-0.05, Math.min(0.2, b - tabF[2]));
    let ch = false;
    if (nb !== tabF[2]) {
      tabF[2] = nb;
      head();
      ch = true;
    }
    pending = R.pending();
    if (!exact && !r.load.length && !r.evict.length) pending = 0;
    return flush(exact) || ch;
  }
  tab[1] = cfg.debug ? 1 : 0;
  qWrite(Q.cur);
  const init = [];
  for (const q of surfs)
    for (let l = 0; l < q.layers; l++)
      for (let v = q.pin; v < q.L.length; v++)
        for (let y = 0; y < q.L[v].ny; y++)
          for (let x = 0; x < q.L[v].nx; x++) {
            const key = R.key(q.i, l, v, x, y),
              slot = R.slot(key);
            if (slot >= 0) init.push({ key, slot });
          }
  admit(init, true);
  const first = settleExact();
  changed.length = 0;
  for (const q of surfs) for (let l = 0; l < q.layers; l++) fillAll(q, l);
  device.queue.writeBuffer(buf, 0, tab);
  let loadMs = 0;
  const built = Promise.all([slopeP, gatherP, ...surfs.map((q) => q.built)])
    .then(([sl, ga]) => {
      if (dead) return;
      slope = sl;
      gather = ga;
      if (fb)
        gotG = device.createBindGroup({
          layout: gather.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: buf } },
            { binding: 1, resource: { buffer: got } },
          ],
        });
      bake(first);
      up = true;
      loadMs = Math.round(now() - t0);
    })
    .catch((e) => {
      warn('pool setup:', e.message || e);
      if (!dead) {
        for (const q of surfs) q.pipe = null;
        bake(first);
        up = true;
      }
    });
  const ready = built.then(() => (dead ? null : device.queue.onSubmittedWorkDone())).catch(() => {});
  for (const q of surfs)
    if (q.S.late) {
      const go = () => {
        if (dead) return;
        h5done();
        if (q.held) {
          q.pipe = q.held;
          q.held = null;
        }
        const lb = lastBaked;
        bake([...owner.values()].filter((p) => p.s === q.i && p.at >= 0));
        lastBaked = lb;
      };
      q.S.late.hook(() => {
        if (up) {
          go();
          return device.queue.onSubmittedWorkDone();
        }
        return built.then(go);
      });
      built.then(() => {
        if (q.held && !q.S.late.waiting()) go();
      });
    }
  const shots = new Map();
  const mb = (t) => +((t * tileBytes) / MB).toFixed(1);
  const core = {
    device,
    takesAhead: true,
    need(keys) {
      const o = {},
        seen = new Set();
      for (const k of keys) {
        const p = R.page(k);
        if (!p) continue;
        const q = surfs[p.s];
        let v = p.level,
          x = p.x,
          y = p.y;
        while (v < q.pin) {
          const id = q.t + p.layer * q.stride + q.off[v] + y * q.L[v].nx + x;
          if (seen.has(id)) break;
          seen.add(id);
          o[q.S.name] = (o[q.S.name] || 0) + 1;
          v++;
          x >>= 1;
          y >>= 1;
        }
      }
      return o;
    },
    h5done,
    beginFeedback(q) {
      if (dead) return;
      h5done();
      gen++;
      probing = true;
      clearFb();
      tab[0] = 256;
      if (q && !Q.same(q, Q.cur)) {
        probingQ = true;
        qWrite(q);
      }
      head();
    },
    async endFeedback() {
      if (dead) return [];
      tab[0] = 0;
      if (probingQ) {
        probingQ = false;
        qWrite(Q.cur);
      }
      head();
      probing = false;
      return read();
    },
    quality(o) {
      if (o !== undefined) {
        override(streamReg, o);
        if (o?.now) qSet(Q.target(Math.max(0, qT)));
      }
      return qInfo();
    },
    hold(on = true) {
      held = !!on;
      if (!held) fresh = true;
      return held;
    },
    q: {
      want: (t) => Q.target(t),
      plan: (t, from) => Q.target(t, true, from),
      set: qSet,
      same: Q.same,
      now: () => Q.cur,
    },
    async apply(keys, o = {}) {
      if (!up) await built;
      if (dead) return false;
      const exact = !!o.exact;
      if (exact) {
        gen++;
        last = Array.isArray(keys) ? keys : [...(keys || [])];
        ahead = [];
        fresh = false;
        if (tab[0] && !probing) {
          tab[0] = 0;
          head();
        }
      } else {
        gen++;
        if (tab[0] && !probing) clearFb();
        last = Array.isArray(keys) ? keys : [...(keys || [])];
        ahead = o.ahead || [];
        fresh = false;
        stepped = true;
      }
      h5done();
      h5 = exact && !!o.sliced;
      let ch;
      try {
        ch = step(keys, exact, o.ahead);
      } finally {
        h5 = false;
      }
      if (h5q) await h5drain();
      if (exact) await device.queue.onSubmittedWorkDone();
      return ch;
    },
    frame(o = {}) {
      h5done();
      if (dead || probing) return;
      if (o.capture) {
        if (!o.q) qSet(Q.target(+o.t || 0));
      } else if (!fb || !up) {
        qFrame(o);
        head();
      }
      if (!fb || !up) return;
      if (o.capture) {
        if (tab[0]) {
          tab[0] = 0;
          head();
        }
        return;
      }
      qFrame(o);
      tick++;
      if (o.ahead !== undefined && o.ahead !== ahead) {
        if (o.ahead?.length || ahead.length) fresh = true;
        ahead = o.ahead || [];
      }
      due = +o.due || 0;
      if (!due) dueFor = null;
      tab[0] = 256 / SPARSE;
      tab[3] = Math.imul(tick, 2654435761) >>> 0;
      head();
      if (!busy && tick % 4 === 0) {
        busy = true;
        const g = gen;
        read()
          .then(
            (k) => {
              if (g !== gen || dead) return;
              const same = k.length === last.length && k.every((v, i) => v === last[i]);
              if (same && !(fitted?.b > 0) && ++idle % 8) return;
              last = k;
              fresh = true;
            },
            () => {},
          )
          .finally(() => {
            busy = false;
          });
      }
      if (stepped) stepped = false;
      else if (fresh || pending || fading.size || (fitted && tabF[2] !== fitted.b)) {
        fresh = false;
        step(last, false, ahead);
      } else lastBaked = 0;
    },
    pace: qPace,
    setAhead(k) {
      ahead = k || [];
      fresh = true;
    },
    remember(s, k) {
      const a = [...(k || [])];
      shots.set(s, a);
      R.remember(s, a);
    },
    recall(s) {
      const r = R.recall(s);
      return r.length ? r : shots.get(s) || [];
    },
    stats() {
      const levels = [];
      let used = 0,
        cap = 0;
      for (const o of owner.values()) {
        const q = surfs[o.s],
          v = o.level + q.cut;
        levels[v] = (levels[v] || 0) + 1;
        used += q.planes;
      }
      for (const C of classes) cap += C.cap;
      return {
        backend: 'pool',
        quality: qInfo(),
        poolMB: mb(per * nLayers),
        usedMB: mb(used),
        pages: owner.size,
        capacity: cap,
        levels: Array.from(levels, (v) => v || 0),
        baked,
        pending,
        bakeMs: loadMs,
        frameBaked: lastBaked,
        perFrame: fixed ? perFrame : pace,
        bias: +tabF[2].toFixed(2),
        tableMB: +(((fbBase + fbN) * 4) / MB).toFixed(1),
        policy: make === standIn ? 'stand-in' : 'res',
        sized: sized ? (sized.guessed ? (sized.known ? 'partly measured' : 'estimated') : 'measured') : 'fixed',
        ...(surfs.some((q) => q.shrunk)
          ? {
              reduced: Object.fromEntries(
                surfs.filter((q) => q.shrunk).map((q) => [q.S.name, `${q.W}x${q.H} of ${q.W0}x${q.H0}`]),
              ),
            }
          : {}),
      };
    },
    debug(on = true) {
      if (dead) return false;
      tab[1] = (tab[1] & 2) | (on ? 1 : 0);
      head();
      return !!on;
    },
  };
  const byS = new Map(surfs.map((q) => [q.S, q])),
    gb = +cfg.bias || 0;
  const fetch = (S, i) => {
    const q = byS.get(S);
    if (!q) return '';
    const L = q.layers > 1 ? `k * ${q.stride}u` : '0u';
    return `fn tx_f${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ { return tx_plGet(vec4u(${q.d}u, ${L}, ${q.L.length - 1}u, ${(q.pin << 2) | q.planes}u), vec2f(${F(q.W)}, ${F(q.H)}), ${F(gb + (+S.bias || 0) + BIAS)}, q, dx, dy); }`;
  };
  core.relief = reliefPool({
    surfs,
    AW,
    AH,
    CELL,
    PAGE,
    GUT,
    fbOff: fbBase - tA,
    sel: SEL,
    bias: gb + BIAS,
    qBias: HEAD > 9 ? 9 : 0,
    tabF,
    head,
  });
  globalThis.__streamCore = core;
  (globalThis.__streamCores ||= new Map()).set(device, core);
  return {
    core,
    owned: [atlas, buf],
    fetch,
    ready,
    stats: core.stats,
    debug: core.debug,
    bind: [
      {
        name: 'tx_plAtlas',
        type: 'texture_2d_array<f32>',
        layout: { texture: { viewDimension: '2d-array' } },
        res: view,
      },
      { name: 'tx_plSmp', type: 'sampler', layout: { sampler: {} }, res: smp },
      {
        name: 'tx_fb',
        space: 'storage, read_write',
        type: 'array<u32>',
        layout: { visibility: 6, buffer: { type: 'storage' } },
        res: { buffer: buf },
      },
    ],
    wgsl: sampleCode({
      AW,
      AH,
      fbOff: fbBase - tA,
      fadeBase,
      maxP: Math.max(...surfs.map((q) => q.planes)),
      minP: Math.min(...surfs.map((q) => q.planes)),
      band,
      aniso,
    }),
    dispose() {
      if (dead) return;
      dead = true;
      h5q = null;
      h5t?.destroy();
      Q.dispose();
      atlas.destroy();
      buf.destroy();
      jobBuf.destroy();
      scr.destroy();
      got?.destroy();
      hold?.destroy();
      for (const b of reads) b.destroy();
      if (globalThis.__streamCore === core) delete globalThis.__streamCore;
      if (globalThis.__streamCores?.get(device) === core) globalThis.__streamCores.delete(device);
    },
  };
}
streamReg.backend = createPool;
if (streamReg.api) {
  streamReg.api.quality = (o) => {
    const c = streamReg.live?.core;
    if (c?.quality) return c.quality(o);
    override(streamReg, o);
    return { ...streamReg.quality };
  };
  streamReg.api.hold = (on = true) => streamReg.live?.core?.hold?.(on) ?? false;
}
streamReg.version = Math.max(streamReg.version || 0, 4);
