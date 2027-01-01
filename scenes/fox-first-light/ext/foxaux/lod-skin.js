const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const WGSL = /* wgsl */ `
struct U { n: u32, count: u32, w1: f32, w2: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> bind: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> skin: array<vec4f>;
fn tailW(z: f32) -> f32 { return select(0.0, (round(z / 4.0) - 25.0) / 15.0, z > 50.0); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= u.count) { return; }
  let B = bind[4u * i]; let A1 = bitcast<vec4f>(bind[4u * i + 1u]); let A2 = bitcast<vec4f>(bind[4u * i + 2u]); let A3 = bitcast<vec4f>(bind[4u * i + 3u]);
  let a = B.x * 6u; let b = B.y * 6u; let c = B.z * 6u;
  let q = unpack2x16unorm(B.w); let w = vec3f(max(1.0 - q.x - q.y, 0.0), q.x, q.y);
  let r0 = skin[a + 3u] * w.x + skin[b + 3u] * w.y + skin[c + 3u] * w.z;
  let r1 = skin[a + 4u] * w.x + skin[b + 4u] * w.y + skin[c + 4u] * w.z;
  let r2 = skin[a + 5u] * w.x + skin[b + 5u] * w.y + skin[c + 5u] * w.z;
  let R = mat3x3f(r0.xyz, r1.xyz, r2.xyz);
  let d = R * (A1.xyz * u.w1 + A2.xyz * u.w2);
  let p = skin[a].xyz * w.x + skin[b].xyz * w.y + skin[c].xyz * w.z + d;
  let pa = skin[a + 1u]; let pb = skin[b + 1u]; let pc = skin[c + 1u];
  let pp = pa.xyz * w.x + pb.xyz * w.y + pc.xyz * w.z + d;
  let nn = skin[a + 2u] * w.x + skin[b + 2u] * w.y + skin[c + 2u] * w.z;
  let o = (u.n + i) * 6u;
  skin[o] = vec4f(p, A1.w);
  let tw = tailW(pa.w) * w.x + tailW(pb.w) * w.y + tailW(pc.w) * w.z;
  skin[o + 1u] = vec4f(pp, select(pa.w, 100.0 + 4.0 * round(tw * 15.0), tw > 0.03));
  skin[o + 2u] = vec4f(normalize(nn.xyz + R * A3.xyz * (0.5 * u.w1 + 0.5 * u.w2)), nn.w);
  skin[o + 3u] = r0; skin[o + 4u] = r1; skin[o + 5u] = r2;
}`;

const xp = (m, o, p) => [
  m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
  m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
  m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14],
];

export function reserve(P, I) {
  const M = P?.lodMesh,
    dev = I?.ctx?.renderer?.device;
  if (
    !M ||
    !dev ||
    M.n !== P.n ||
    !(P.mesh instanceof ArrayBuffer) ||
    P.mesh.byteLength !== 96 * P.n ||
    !M.ne ||
    M.n + M.ne >= 200000
  )
    return null;
  const st = { M, P, ok: {}, mesh: P.mesh.slice(0), index: P.index };
  const own = Object.getOwnPropertyDescriptor(dev, 'createBuffer'),
    prev = dev.createBuffer;
  let on = true;
  const f = function (d) {
    const l = d?.label;
    if (on && (l === 'heroRest' || l === 'heroSkin') && d.size === 96 * M.n && !st.ok[l]) {
      st.ok[l] = true;
      return prev.call(this, { ...d, size: 96 * (M.n + M.ne) });
    }
    return prev.call(this, d);
  };
  dev.createBuffer = f;
  st.stop = () => {
    on = false;
    if (dev.createBuffer === f) {
      if (own) Object.defineProperty(dev, 'createBuffer', own);
      else delete dev.createBuffer;
    }
  };
  return st;
}

export function attachSkin(st, I, K, stats) {
  st.stop();
  const { M, P } = st,
    r = I.ctx.renderer,
    dev = r.device,
    mod = I.mod,
    B = I.bufs,
    U = GPUBufferUsage;
  if (
    !st.ok.heroRest ||
    !st.ok.heroSkin ||
    !B.heroRest ||
    !B.heroSkin ||
    !B.heroIdx ||
    !mod.encodeSplats ||
    !mod.encodePre
  ) {
    stats.mesh = 'off';
    return null;
  }
  const hostIdx = B.heroIdx,
    splitIdx = B.skinIdx || null,
    len = st.index.length;
  dev.queue.writeBuffer(B.heroRest, 96 * M.n, M.rest);
  const mk = (data, usage, label) => {
    const b = dev.createBuffer({
      size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
      usage: usage | U.COPY_DST,
      label,
    });
    dev.queue.writeBuffer(b, 0, data.buffer || data, data.byteOffset || 0, data.byteLength);
    return b;
  };
  const bindB = mk(M.bind, U.STORAGE, 'lodBind'),
    ub = dev.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST, label: 'lodU' });
  const ua = new ArrayBuffer(16),
    uu = new Uint32Array(ua),
    uf = new Float32Array(ua);
  const CS = GPUShaderStage.COMPUTE;
  const lay = dev.createBindGroupLayout({
    entries: ['uniform', 'read-only-storage', 'storage'].map((type, binding) => ({
      binding,
      visibility: CS,
      buffer: { type },
    })),
  });
  const grp = dev.createBindGroup({
    layout: lay,
    entries: [ub, bindB, B.heroSkin].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  let pipe = null,
    dead = false;
  const fail = (e) => {
    if (!dead) {
      dead = true;
      stats.mesh = 'off: ' + String(e?.message || e).slice(0, 100);
      console.warn('[foxaux] lod mesh off: ' + (e?.stack || e));
    }
  };
  dev
    .createComputePipelineAsync({
      label: 'lodSkin',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
      compute: { module: dev.createShaderModule({ code: WGSL, label: 'lodSkin' }), entryPoint: 'main' },
    })
    .then((p) => {
      pipe = p;
    }, fail);
  const H = [...M.headFar.slice().reverse(), ...M.head],
    h0 = M.headFar.length,
    BL = M.body;
  const maxLen = Math.max(...H.map((l) => l.idx.length)) + Math.max(...BL.map((l) => l.idx.length));
  const ib = dev.createBuffer({ size: 4 * maxLen, usage: U.INDEX | U.COPY_DST, label: 'lodIdx' });
  const scratch = new Uint32Array(maxLen);
  let filled = '',
    nFast = 0,
    nAll = 0;
  let lit = null,
    nSoft = 0,
    wide = null;
  const o = I.ctx.options.skinLight;
  if (splitIdx)
    import('../../modules/creature/perf_skin.js')
      .then((S) => {
        const X = S.splitSkin(
          st.mesh,
          st.index,
          M.n,
          (o && typeof o === 'object' ? o.ring : undefined) ?? S.SKIN_LIGHT?.ring,
        );
        if (!X || B.skinList.size !== Math.max(16, 4 * X.list.length)) return;
        lit = new Uint8Array(M.n + M.ne);
        for (const v of X.list) lit[v] = 1;
        nSoft = X.nSoft;
      })
      .catch(() => {})
      .finally(() => {
        st.mesh = null;
      });
  else st.mesh = null;
  M.bind = M.rest = null;
  const rival = () => {
    const S = globalThis.__spdraw?.S;
    if (!S?.skins?.length || !globalThis.__spdrawPass?.on) return null;
    const q = S.skins.find((s) => s.idx?.b === splitIdx);
    return q &&
      q.X &&
      !q.X.plain &&
      q.litNow &&
      q.X.nSoft === nSoft &&
      q.X.index.length === len &&
      (q.litNow === true || q.litNow === (r.cur || I.f))
      ? q
      : null;
  };
  function fill(h, b, mode, R) {
    const key = h + ':' + b + ':' + mode;
    if (key === filled) return;
    filled = key;
    let a = 0,
      e = maxLen;
    let L = lit;
    if (mode === 2) {
      if (!wide) {
        wide = new Uint8Array(M.n + M.ne);
        for (let i = 0; i < R.X.lit1; i++) wide[R.X.list[i]] = 1;
      }
      L = wide;
    }
    const tot = H[h].idx.length + BL[b].idx.length;
    e = tot;
    for (const T of [BL[b].idx, H[h].idx]) {
      if (!mode) {
        scratch.set(T, a);
        a += T.length;
        continue;
      }
      for (let t = 0; t < T.length; t += 3) {
        const x = T[t],
          y = T[t + 1],
          z = T[t + 2];
        if (L[x] && L[y] && L[z]) {
          scratch[a++] = x;
          scratch[a++] = y;
          scratch[a++] = z;
        } else {
          e -= 3;
          scratch[e] = x;
          scratch[e + 1] = y;
          scratch[e + 2] = z;
        }
      }
    }
    nFast = a;
    nAll = tot;
    dev.queue.writeBuffer(ib, 0, scratch, 0, tot);
  }
  const hb =
      16 *
      Math.max(
        0,
        I.spec.bones.findIndex((b) => b.name === 'head'),
      ),
    hc = P.headBox.lo.map((v, k) => (v + P.headBox.hi[k]) / 2),
    com = I.spec.marks.com || I.spec.bones[0].head;
  let cur = null;
  function choose(f, boost = 1) {
    cur = null;
    stats.tris = len / 3;
    stats.headTris = H[h0].idx.length / 3;
    stats.bodyTris = BL[0].idx.length / 3;
    stats.headLevel = 0;
    stats.bodyLevel = 0;
    if (dead || !pipe || !(K.on > 0) || !(K.mesh > 0) || !(f?.viewProjNJ && f.cam?.fovY > 0)) return;
    const vp = f.viewProjNJ,
      pxm = r.height / (2 * Math.tan(f.cam.fovY / 2)),
      m = I.M;
    const depth = (p) => vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    const ph = pxm / Math.max(0.1, depth(xp(m, hb, hc))),
      pb = pxm / Math.max(0.1, depth(xp(m, 0, com)) - 0.2);
    const e = M.edge * ph * boost;
    let w1 = ss(K.dense1, K.dense1 * 1.35, e),
      w2 = ss(K.dense2, K.dense2 * 1.35, e),
      h = h0,
      b = 0;
    if (K.force > -9) {
      const q = Math.round(K.force);
      w1 = q >= 1 ? 1 : 0;
      w2 = q >= 2 ? 1 : 0;
      if (q < 0) {
        h = Math.max(0, h0 + q);
        b = Math.min(BL.length - 1, -q);
      }
    } else if (w1 <= 0) {
      for (let i = 1; i <= h0; i++)
        if (H[h0 - i].err * ph * boost <= K.tau * 0.35) h = h0 - i;
        else break;
      for (let i = 1; i < BL.length; i++)
        if (BL[i].err * pb * boost <= K.tau) b = i;
        else break;
    }
    if (w1 > 0) h = Math.min(H.length - 1, h0 + (w2 > 0 ? 2 : 1));
    if (h === h0 && b === 0) return;
    const extra = H[h].extra || 0;
    if (extra) {
      uu[0] = M.n;
      uu[1] = extra;
      uf[2] = w1;
      uf[3] = w2;
      dev.queue.writeBuffer(ub, 0, ua);
    }
    cur = { h, b, extra, done: !extra };
    stats.headTris = H[h].idx.length / 3;
    stats.bodyTris = BL[b].idx.length / 3;
    stats.tris = stats.headTris + stats.bodyTris;
    stats.headLevel = h - h0;
    stats.bodyLevel = -b;
  }
  const place = (enc) => {
    if (!cur || cur.done) return;
    const c = enc.beginComputePass({ label: 'lodSkin' });
    c.setPipeline(pipe);
    c.setBindGroup(0, grp);
    c.dispatchWorkgroups(Math.ceil(cur.extra / 64));
    c.end();
    cur.done = true;
  };
  const pre = mod.encodePre;
  mod.encodePre = function (enc, ...a) {
    const out = pre.call(this, enc, ...a);
    try {
      place(enc);
    } catch (e) {
      fail(e);
      cur = null;
    }
    return out;
  };
  function wrap(p) {
    const si = p.setIndexBuffer,
      di = p.drawIndexed;
    let mode = 0,
      stage = 0,
      R = null;
    const { h, b } = cur;
    p.setIndexBuffer = function (buf, fmt, ...a) {
      mode = 0;
      stage = 0;
      if (!dead && fmt === 'uint32' && !a[0]) {
        if (buf === hostIdx) {
          fill(h, b, 0);
          mode = 1;
          return si.call(this, ib, fmt);
        }
        if (buf === splitIdx && lit) {
          R = rival();
          mode = R ? 3 : 2;
          fill(h, b, R ? 2 : 1, R);
          return si.call(this, R ? buf : ib, fmt);
        }
      }
      return si.call(this, buf, fmt, ...a);
    };
    p.drawIndexed = function (n, inst, first, base, fi) {
      if (mode) {
        const plain = (inst ?? 1) === 1 && !base && !fi;
        if (mode === 1 && plain && n === len && !first) return di.call(this, nAll);
        if (mode >= 2 && plain && stage === 0 && n === nSoft && !first) {
          stage = 1;
          if (mode === 3) {
            const k = R.X.rest;
            R.X.rest = 0;
            try {
              di.call(this, n);
            } finally {
              R.X.rest = k;
            }
            si.call(this, ib, 'uint32');
          }
          return di.call(this, nFast);
        }
        if (mode >= 2 && plain && stage === 1 && first === nSoft && n === len - nSoft) {
          stage = 2;
          if (mode === 3) {
            const k = R.X.rest;
            si.call(this, splitIdx, 'uint32');
            R.X.rest = len;
            try {
              di.call(this, n, 1, first);
            } finally {
              R.X.rest = k;
            }
            si.call(this, ib, 'uint32');
          }
          return di.call(this, nAll - nFast, 1, nFast);
        }
        fail('body draw changed');
        si.call(this, mode === 1 ? hostIdx : splitIdx, 'uint32');
        mode = 0;
      }
      return di.call(this, n, inst ?? 1, first ?? 0, base ?? 0, fi ?? 0);
    };
  }
  const enc0 = mod.encodeSplats;
  mod.encodeSplats = function (enc, ...a) {
    if (!cur || dead || !cur.done || typeof enc?.beginRenderPass !== 'function') return enc0.call(this, enc, ...a);
    const own = Object.getOwnPropertyDescriptor(enc, 'beginRenderPass'),
      g = enc.beginRenderPass;
    enc.beginRenderPass = function (d) {
      const p = g.call(this, d);
      if (d?.colorAttachments?.length === 2 && d.depthStencilAttachment)
        try {
          wrap(p);
        } catch (e) {
          fail(e);
        }
      return p;
    };
    try {
      return enc0.call(this, enc, ...a);
    } finally {
      if (own) Object.defineProperty(enc, 'beginRenderPass', own);
      else delete enc.beginRenderPass;
    }
  };
  stats.mesh = 'on';
  return { choose };
}
