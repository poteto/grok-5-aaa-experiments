//
//
//
import * as WG from './chars_wgsl.js';
import { oct } from './mesh_geom.js';

export const OWN = 0xffffffff,
  NONE = 0xfffffffe;
const HEAD = 4; //

const A0 = 'let v = g.x; if (v >= P.a.x) { return; }';
const C0 = 'let o = (f * P.a.x + v) * 2u;';
const C1 = 'p = rest + mix(kcache(P.c.z, v), kcache(P.c.w, v), P.e.x);';
const C2 = 'pp = toPrev(rest + mix(kcache(P.d.x, v), kcache(P.d.y, v), P.e.y));';
const C3 = 'let k = v * 3u; let k2 = k + P.a.x * 3u;';
const C4 = 'p = vec3f(kf(k), kf(k + 1u), kf(k + 2u)); pp = toPrev(vec3f(kf(k2), kf(k2 + 1u), kf(k2 + 2u)));';

function code() {
  let s = WG.SKIN;
  if (
    typeof s !== 'string' ||
    WG.VREC !== 24 ||
    WG.SREC !== 8 ||
    s.split(A0).length !== 3 ||
    !s.includes('let cnt = S[o + 17u];') ||
    !s.includes('@group(0) @binding(6)')
  )
    return null;
  const cut = s.indexOf('@compute @workgroup_size(64) fn ck_normals');
  if (cut < 0) return null;
  s = s
    .slice(0, cut)
    .replace(A0, `let q0 = g.x + g.y * 4194240u; if (q0 >= P.a.x) { return; } let v = LC[${HEAD}u + q0 * 2u];`);
  const follow = [C0, C1, C2, C3, C4].every((a) => s.includes(a));
  if (follow)
    s = s
      .replace(C0, 'let o = (f * LC[0] + v) * 2u;')
      .replace(C1, 'p = lc_cache(v, rest, P.c.z, P.c.w, P.e.x);')
      .replace(C2, 'pp = toPrev(lc_cache(v, rest, P.d.x, P.d.y, P.e.y));')
      .replace(C3, 'let k2 = LC[0] * 3u;')
      .replace(C4, 'p = lc_given(v, 0u); pp = toPrev(lc_given(v, k2));');
  return {
    follow,
    src:
      s +
      /* wgsl */ `
@group(0) @binding(7) var<storage, read> LC: array<u32>;
fn lt3(i: u32) -> vec3f { return vec3f(bitcast<f32>(LC[i]), bitcast<f32>(LC[i + 1u]), bitcast<f32>(LC[i + 2u])); }
${
  follow
    ? /* wgsl */ `
//                                                                         
fn lc_at(v: u32) -> u32 { return LC[1] + (v - LC[0]) * 8u; }
fn lc_w(r: u32) -> vec3f { let a = bitcast<f32>(LC[r + 3u]); let b = bitcast<f32>(LC[r + 4u]); return vec3f(a, b, 1.0 - a - b); }
fn lc_k(v: u32, f0: u32, f1: u32, t: f32) -> vec3f { return mix(kcache(f0, v), kcache(f1, v), t); }
fn lc_cache(v: u32, rest: vec3f, f0: u32, f1: u32, t: f32) -> vec3f {
  if (v < LC[0]) { return rest + lc_k(v, f0, f1, t); }
  let r = lc_at(v); let w = lc_w(r);
  return rest + lc_k(LC[r], f0, f1, t) * w.x + lc_k(LC[r + 1u], f0, f1, t) * w.y + lc_k(LC[r + 2u], f0, f1, t) * w.z;
}
fn lc_g(v: u32, o: u32) -> vec3f { let k = o + v * 3u; return vec3f(kf(k), kf(k + 1u), kf(k + 2u)); }
fn lc_given(v: u32, o: u32) -> vec3f {
  if (v < LC[0]) { return lc_g(v, o); }
  let r = lc_at(v); let w = lc_w(r);
  return lc_g(LC[r], o) * w.x + lc_g(LC[r + 1u], o) * w.y + lc_g(LC[r + 2u], o) * w.z + lt3(r + 5u);
}`
    : ''
}
@compute @workgroup_size(64) fn ck_normals(@builtin(global_invocation_id) g: vec3u) {
  let q0 = g.x + g.y * 4194240u; if (q0 >= P.a.x) { return; }
  let r = LC[${HEAD + 1}u + q0 * 2u]; if (r == 0xfffffffeu) { return; }
  let v = LC[${HEAD}u + q0 * 2u]; let o = v * ${WG.VREC}u; var mode = S[o + 5u] & 3u; if (P.c.x != 0u) { mode = 2u; }
  if (mode == 0u) { return; }
  let own = r == 0xffffffffu;
  var s = S[o + 16u]; var cnt = S[o + 17u];
  if (!own) { if (r + 5u > arrayLength(&LC)) { return; } s = LC[r]; cnt = min(LC[r + 1u], 4096u); }
  if (cnt == 0u) { return; }
  let a = gp(v); var acc = vec3f(0);
  for (var k = 0u; k < cnt; k++) {
    var ib: u32; var ic: u32;
    if (own) { ib = S[s + k * 2u]; ic = S[s + k * 2u + 1u]; } else { ib = LC[s + k * 2u]; ic = LC[s + k * 2u + 1u]; }
    let b = gp(ib) - a; let c = gp(ic) - a;
    let f = cross(b, c); let l = length(f);
    if (l > 1e-14) { acc += f / l * acos(clamp(dot(normalize(b), normalize(c)), -1.0, 1.0)); }
  }
  let l = dot(acc, acc); if (l < 1e-12) { return; }
  var n = acc * inverseSqrt(l);
  if (mode == 1u) {
    let q = oPrev[P.a.z + v + 2u * P.a.w];
    var off = s3(o + 20u); if (!own) { off = lt3(r + 2u); }
    let m = n + ck_rot(q, off); let ml = dot(m, m);
    if (ml > 1e-8) { n = m * inverseSqrt(ml); }
  }
  oAttr[(P.a.y + v) * 8u + 3u] = ck_pack(n);
}
`,
  };
}
let CODE;
const known = () => (CODE === undefined ? (CODE = code()) : CODE);
/*                                                           */
export const supports = () => known();
/*                                                            */
export const tableAt = (n) => HEAD + n * 2;

/** char-kit's static layout, visiting only the vertices each shape moves. parts: per shape [{ v0, n, d, dn, idx }]. */
export function packStatic(C, parts) {
  const n = C.n,
    K = C.K,
    VREC = WG.VREC,
    SREC = WG.SREC,
    eps = 1e-7;
  const cnt = new Uint32Array(n + 1),
    live = [];
  for (let k = 0; k < parts.length; k++)
    for (const s of parts[k]) {
      const d = s.d,
        dn = s.dn,
        idx = s.idx,
        m = idx ? idx.length : s.n,
        v0 = s.v0,
        on = new Uint32Array(m);
      let c = 0;
      for (let j = 0; j < m; j++) {
        const i = idx ? idx[j] : j,
          q = i * 3;
        if (
          Math.abs(d[q]) + Math.abs(d[q + 1]) + Math.abs(d[q + 2]) > eps ||
          (dn && Math.abs(dn[q]) + Math.abs(dn[q + 1]) + Math.abs(dn[q + 2]) > eps)
        ) {
          on[c++] = i;
          cnt[v0 + i + 1]++;
        }
      }
      if (c) live.push({ k, s, on, c });
    }
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const sBase = n * VREC,
    aBase = sBase + cnt[n] * SREC,
    buf = new ArrayBuffer((aBase + C.adj.length) * 4),
    U = new Uint32Array(buf),
    F = new Float32Array(buf);
  const fill = cnt.slice(0, n);
  for (const {
    k,
    s: { d, dn, v0 },
    on,
    c,
  } of live)
    for (let j = 0; j < c; j++) {
      const i = on[j],
        q = i * 3,
        o = sBase + fill[v0 + i]++ * SREC;
      U[o] = k;
      F[o + 1] = d[q];
      F[o + 2] = d[q + 1];
      F[o + 3] = d[q + 2];
      if (dn) {
        F[o + 4] = dn[q];
        F[o + 5] = dn[q + 1];
        F[o + 6] = dn[q + 2];
      }
    }
  U.set(C.adj, aBase);
  const ord = new Int32Array(K),
    { P, N, J, W, GN, gStart, group } = C,
    Q = C.softPress;
  for (let i = 0; i < n; i++) {
    const o = i * VREC,
      p = C.parts[C.owner[i]],
      g = group[i],
      b0 = i * K;
    F[o] = P[i * 3];
    F[o + 1] = P[i * 3 + 1];
    F[o + 2] = P[i * 3 + 2];
    U[o + 3] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    U[o + 5] = p.mode;
    if (K === 4 && W[b0] >= W[b0 + 1] && W[b0 + 1] >= W[b0 + 2] && W[b0 + 2] >= W[b0 + 3]) {
      U[o + 6] = J[b0] | (J[b0 + 1] << 16);
      U[o + 7] = J[b0 + 2] | (J[b0 + 3] << 16);
      U[o + 8] = Math.round(W[b0] * 65535) | (Math.round(W[b0 + 1] * 65535) << 16);
      U[o + 9] = Math.round(W[b0 + 2] * 65535) | (Math.round(W[b0 + 3] * 65535) << 16);
    } else {
      for (let q = 0; q < K; q++) {
        let j = q;
        const w = W[b0 + q];
        while (j > 0 && W[b0 + ord[j - 1]] < w) {
          ord[j] = ord[j - 1];
          j--;
        }
        ord[j] = q;
      }
      for (let q = 0; q < K; q++) {
        const c = b0 + ord[q],
          w = Math.round(W[c] * 65535),
          b = o + 6 + (q >> 2) * 4 + ((q >> 1) & 1),
          sh = (q & 1) * 16;
        U[b] |= J[c] << sh;
        U[b + 2] |= w << sh;
      }
    }
    U[o + 14] = sBase + cnt[i] * SREC;
    U[o + 15] = cnt[i + 1] - cnt[i];
    U[o + 16] = aBase + gStart[g] * 2;
    U[o + 17] = gStart[g + 1] - gStart[g];
    F[o + 18] = p.dq;
    F[o + 19] = +p.soft;
    if (Q) {
      U[o + 4] = Q.of[i];
      U[o + 23] = oct(Q.dirs[i * 3], Q.dirs[i * 3 + 1], Q.dirs[i * 3 + 2]);
      F[o + 19] = Q.amt[i];
    }
    if (GN[g * 3] || GN[g * 3 + 1] || GN[g * 3 + 2]) {
      F[o + 20] = N[i * 3] - GN[g * 3];
      F[o + 21] = N[i * 3 + 1] - GN[g * 3 + 1];
      F[o + 22] = N[i * 3 + 2] - GN[g * 3 + 2];
    }
  }
  return U;
}
function packCache(C) {
  const K = C.cache,
    n = C.n,
    out = new Uint32Array(K.frames * n * 2);
  let mx = 1e-6;
  const src = (i) => (C.from ? C.from[i] : i);
  for (let f = 0; f < K.frames; f++)
    for (let i = 0; i < n; i++)
      for (let q = 0; q < 3; q++) mx = Math.max(mx, Math.abs(K.data[(f * C.n0 + src(i)) * 3 + q] - C.P[i * 3 + q]));
  const e = (v) => Math.round((v / mx) * 32767) & 0xffff;
  for (let f = 0; f < K.frames; f++)
    for (let i = 0; i < n; i++) {
      const s = (f * C.n0 + src(i)) * 3,
        o = (f * n + i) * 2;
      out[o] = (e(K.data[s] - C.P[i * 3]) | (e(K.data[s + 1] - C.P[i * 3 + 1]) << 16)) >>> 0;
      out[o + 1] = e(K.data[s + 2] - C.P[i * 3 + 2]);
    }
  return { out, scale: mx };
}

/*                                                                              */
export function skinner(device) {
  const c = known();
  if (!c) return null;
  const BU = GPUBufferUsage,
    owned = [];
  const buffer = (label, size, usage, data) => {
    const b = device.createBuffer({
      label: 'lod chars ' + label,
      size: Math.max(256, Math.ceil(size / 16) * 16),
      usage: usage | BU.COPY_DST,
    });
    owned.push(b);
    if (data && data.byteLength) device.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const mod = device.createShaderModule({ code: c.src, label: 'lod character skinning' });
  const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
    rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } });
  const L = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 4, buffer: {} }, ro(1), ro(2), rw(3), rw(4), rw(5), ro(6), ro(7)],
  });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [L] });
  const skin = device.createComputePipeline({
    label: 'lc_skin',
    layout: pl,
    compute: { module: mod, entryPoint: 'ck_skin' },
  });
  const norm = device.createComputePipeline({
    label: 'lc_normals',
    layout: pl,
    compute: { module: mod, entryPoint: 'ck_normals' },
  });
  const none = buffer('none', 256, BU.STORAGE),
    statics = new Map();
  const record = (p, todo) => {
    const go = (k) => {
      const w = Math.ceil(k.count / 64);
      p.setBindGroup(0, k.bg);
      p.dispatchWorkgroups(Math.min(w, 65535), Math.ceil(w / 65535));
    };
    for (const st of todo) {
      const k = st.gpu;
      k.pu.set(new Uint32Array(st.it.pb));
      k.pu[0] = k.count;
      device.queue.writeBuffer(k.ub, 0, k.pu);
      k.dirty = false;
    }
    p.setPipeline(skin);
    for (const st of todo) if (st.gpu.count) go(st.gpu);
    p.setPipeline(norm);
    for (const st of todo) if (st.gpu.count && st.R.normals) go(st.gpu);
  };
  return {
    follow: c.follow,
    /*                                                                                          */
    attach(st, sc, stride) {
      const it = st.it,
        R = st.R,
        C = R.C2;
      const tg = new Float32Array(C.n * 4);
      if (C.TG) tg.set(C.TG);
      for (let i = 0; i < C.n; i++) tg[i * 4 + 3] = (it.row + C.owner[i] + 1) * (tg[i * 4 + 3] < 0 ? -1 : 1);
      device.queue.writeBuffer(sc.prev, (it.e + 3 * stride) * 16, tg);
      let S = statics.get(R);
      if (!S) {
        const d = packStatic(C, R.sparse);
        S = { b: buffer('mesh', d.byteLength, BU.STORAGE, d) };
        R.gpuBytes = d.byteLength;
        if (R.C.cache) {
          const k = packCache(R.C);
          S.k = buffer('cache', k.out.byteLength, BU.STORAGE, k.out);
          S.ks = k.scale;
        }
        statics.set(R, S);
      }
      it.S = S;
      const at = tableAt(C.n),
        all = new Uint32Array(at + R.table.length);
      all[0] = R.C.n;
      all[1] = at + (R.bindAt || 0);
      all.set(R.table, at);
      const k = (st.gpu = { list: all.subarray(HEAD, at), count: 0, dirty: true, pu: new Uint32Array(32) });
      k.lb = buffer('list', all.byteLength, BU.STORAGE, all);
      k.ub = buffer('params', 128, BU.UNIFORM);
      const bind = (kb) =>
        device.createBindGroup({
          layout: L,
          entries: [k.ub, S.b, it.db, sc.bs[0], sc.bs[1], sc.prev, kb, k.lb].map((b, binding) => ({
            binding,
            resource: { buffer: b },
          })),
        });
      k.bg = bind(S.k || none);
      if (!R.X.skinned && !R.C.cache) {
        k.gb = buffer('given', R.C.n * 24, BU.STORAGE);
        k.gt = new Float32Array(R.C.n * 6);
        k.bg = bind(k.gb);
      }
    },
    /*                                                      */
    give(st) {
      const k = st.gpu,
        it = st.it,
        C = st.R.C,
        a = it.a.P,
        b = it.b.P || a,
        n = C.n,
        T = k.gt;
      if (!k.gb || !a) return;
      if (C.from)
        for (let i = 0; i < n; i++) {
          const s = C.from[i] * 3;
          for (let q = 0; q < 3; q++) {
            T[i * 3 + q] = a[s + q];
            T[n * 3 + i * 3 + q] = b[s + q];
          }
        }
      else {
        T.set(a.subarray(0, n * 3));
        T.set(b.subarray(0, n * 3), n * 3);
      }
      device.queue.writeBuffer(k.gb, 0, T);
    },
    upload(st) {
      const k = st.gpu;
      if (k.count) device.queue.writeBuffer(k.lb, HEAD * 4, k.list, 0, k.count * 2);
      k.dirty = true;
    },
    run(enc, todo) {
      if (!todo.length) return;
      const p = enc.beginComputePass({ label: 'lod characters' });
      record(p, todo);
      p.end();
    },
    dispose() {
      owned.forEach((b) => b.destroy());
      owned.length = 0;
      statics.clear();
    },
  };
}
