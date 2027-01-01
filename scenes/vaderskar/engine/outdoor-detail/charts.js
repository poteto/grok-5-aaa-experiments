import { loadAsset, loadJSON } from '../util.js';

const root = (p) => new URL('../../' + p, import.meta.url);
const MAX = 5;

const texOf = (e) => (e instanceof GPUTexture ? e : e?.texture instanceof GPUTexture ? e.texture : null);

export function watchGroups(E) {
  const api = E.helpers?.api;
  if (!api?.bindGroup || E.outdoorGroups) return;
  const seen = (E.outdoorGroups = new WeakMap()),
    make = api.bindGroup;
  api.bindGroup = function (entries, o) {
    const r = make.call(this, entries, o);
    if (r?.group && Array.isArray(entries)) {
      const t = entries.map(texOf);
      if (t.filter(Boolean).length >= 2) seen.set(r.group, t);
    }
    return r;
  };
}

const bytesOf = (b) =>
  ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b);
const bindingOf = (code, name) => {
  const m = new RegExp('@binding\\((\\d+)\\)\\s*var\\s+' + name + '\\s*:\\s*texture_2d<f32>').exec(code || '');
  return m ? +m[1] : -1;
};
const has = (d, a, b) => bindingOf(d.code, a) >= 0 && bindingOf(d.code, b) >= 0;

function textures(E, d, names) {
  const g = E.outdoorGroups?.get(d.bindGroups?.[0]);
  const t = g && names.map((n) => g[bindingOf(d.code, n)]);
  return t && t[0] && t[1] ? t : null;
}

async function patches(E) {
  const dir = 'parts/set-ground/data/',
    names = ['gA', 'gL', 'gN'];
  const draws = E.draws.filter((d) => d.owner === 'set-ground' && has(d, ...names));
  if (!draws.length) return [];
  const meta = await loadJSON(root(dir + 'ground.json'));
  const list = await Promise.all(
    meta.map(async (m) => {
      const d = draws.find((q) => q.label === m.name);
      if (!d) return null;
      const t = textures(E, d, names);
      if (!t) return null;
      const U = bytesOf(await loadAsset(root(dir + m.name + '.bin'))),
        N = m.nx * m.nf;
      if (U.length < N * 3) return null;
      const dv = new DataView(U.buffer, U.byteOffset, N * 2),
        H = new Float32Array(N);
      const D = new Float32Array(289);
      if (m.base?.length === 289)
        for (let j = 0; j < 17; j++)
          for (let i = 0; i < 17; i++) {
            const x = m.x0 + (m.W * i) / 16,
              y = m.f0 + (m.D * j) / 16;
            const c =
              E.terrain.height(m.o[0] + m.r[0] * x + m.f[0] * y, m.o[1] + m.r[1] * x + m.f[1] * y) - m.base[j * 17 + i];
            D[j * 17 + i] = Math.abs(c) < 0.01 ? 0 : c;
          }
      for (let j = 0; j < m.nf; j++)
        for (let i = 0; i < m.nx; i++) {
          const k = j * m.nx + i,
            u = Math.min(15.999, (i / (m.nx - 1)) * 16),
            v = Math.min(15.999, (j / (m.nf - 1)) * 16),
            a = u | 0,
            b = v | 0,
            o = b * 17 + a,
            fu = u - a,
            fv = v - b;
          H[k] =
            m.lo +
            (dv.getUint16(k * 2, true) / 65535) * (m.hi - m.lo) +
            (D[o] * (1 - fu) + D[o + 1] * fu) * (1 - fv) +
            (D[o + 17] * (1 - fu) + D[o + 18] * fu) * fv;
        }
      return {
        label: m.name,
        kind: 'patch',
        m,
        A: t[0],
        M: t[1],
        N: t[2] || null,
        H,
        C: U.slice(N * 2, N * 3),
        cw: m.nx,
        ch: m.nf,
        texel: Math.sqrt((m.W / t[0].width) * (m.D / t[0].height)),
      };
    }),
  );
  const ok = list
    .filter(Boolean)
    .sort((a, b) => a.texel - b.texel)
    .slice(0, MAX - 1);
  return ok.filter((c) => c.m.o[0] === ok[0].m.o[0] && c.m.o[1] === ok[0].m.o[1]);
}

async function formation(E) {
  const names = ['fmA', 'fmS', 'fmN'];
  const d = E.draws.find((q) => q.owner === 'terrain' && has(q, ...names));
  if (!d) return null;
  const dir = 'parts/terrain/data/';
  const t = textures(E, d, names);
  if (!t) return null;
  const r = await fetch(root(dir + 'form.bin'));
  if (!r.ok) return null;
  const buf = await new Response(
    new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
  ).arrayBuffer();
  const ml = new DataView(buf).getUint32(0, true),
    m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, ml)));
  const C = new Uint8Array(buf, 4 + ml + m.mw * m.mh * 2, m.mw * m.mh);
  const U = new Uint8Array(buf, 4 + ml),
    N = m.mw * m.mh,
    q = new Int16Array(N),
    H = new Float32Array(N),
    w = m.mw;
  for (let j = 0; j < m.mh; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        v = U[k] | (U[k + N] << 8),
        dl = v & 1 ? -((v + 1) >> 1) : v >> 1;
      q[k] = dl + (i && j ? q[k - 1] + q[k - w] - q[k - w - 1] : i ? q[k - 1] : j ? q[k - w] : 0);
      H[k] = q[k] / 2000;
    }
  const hw = (m.a0 + m.a1 * m.d0) * Math.exp((0.25 * m.H) / m.kc);
  return {
    label: d.label,
    kind: 'form',
    m,
    A: t[0],
    M: t[1],
    N: t[2] || null,
    H,
    C,
    cw: m.mw,
    ch: m.mh,
    texel: hw * Math.sqrt(((2 / t[0].width) * (m.H / m.kc / m.a1)) / t[0].height),
  };
}

const SN = 128;
const STATS = `@group(0) @binding(0) var A: texture_2d<f32>; @group(0) @binding(1) var M: texture_2d<f32>; @group(0) @binding(2) var S: sampler;
@group(0) @binding(3) var<storage, read_write> O: array<vec4f>; @group(0) @binding(4) var<uniform> K: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${SN}.0; let i = (id.y * ${SN}u + id.x) * 2u;
  let a = textureSampleLevel(A, S, uv, K.x).rgb; let w = textureSampleLevel(A, S, uv, K.y).rgb;
  O[i] = vec4f(a, textureSampleLevel(M, S, uv, K.x).z); O[i + 1u] = vec4f(w, 0.0);
}`;
const lg = (r, g, b) => Math.log2(Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 0.004));
const pct = (a, q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];

async function measure(E, list) {
  const dev = E.device;
  const pipe = await dev.createComputePipelineAsync({
    label: 'outdoor.stats',
    layout: 'auto',
    compute: { module: dev.createShaderModule({ code: STATS }), entryPoint: 'main' },
  });
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const size = SN * SN * 32;
  const out = dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
    rd = dev.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const ub = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const soilAll = [];
  for (const c of list) {
    const lod = (r) => Math.max(0, Math.log2(r / c.texel));
    dev.queue.writeBuffer(ub, 0, new Float32Array([lod(0.012), lod(0.4), 0, 0]));
    const g = dev.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [c.A.createView(), c.M.createView(), smp, { buffer: out }, { buffer: ub }].map((resource, binding) => ({
        binding,
        resource,
      })),
    });
    const e = dev.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    p.dispatchWorkgroups(SN / 8, SN / 8);
    p.end();
    e.copyBufferToBuffer(out, 0, rd, 0, size);
    dev.queue.submit([e.finish()]);
    await rd.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(rd.getMappedRange().slice(0));
    rd.unmap();
    const dev_ = [],
      gr = [],
      rb = [],
      soil = [],
      abs_ = [];
    for (let j = 0; j < SN; j++)
      for (let i = 0; i < SN; i++) {
        if (c.C[Math.floor(((j + 0.5) / SN) * c.ch) * c.cw + Math.floor(((i + 0.5) / SN) * c.cw)] < 200) continue;
        const k = (j * SN + i) * 8,
          r = a[k],
          gg = a[k + 1],
          b = a[k + 2],
          s = r + gg + b + 1e-4,
          rock = c.kind === 'patch' ? a[k + 3] : 1 - a[k + 3];
        if (rock > 0.7) {
          abs_.push(lg(r, gg, b));
          dev_.push(lg(r, gg, b) - lg(a[k + 4], a[k + 5], a[k + 6]));
          gr.push((gg - r) / s);
          rb.push((r - b) / s);
        } else if (rock < 0.3) soil.push((gg - b) / s);
      }
    for (const v of [dev_, gr, rb, soil, abs_]) v.sort((x, y) => x - y);
    const n = dev_.length > 100;
    c.st = {
      mid: n ? pct(abs_, 0.5) : -2.3,
      spread: n ? Math.min(1.2, Math.max(0.3, (pct(dev_, 0.9) - pct(dev_, 0.1)) / 2.56)) : 0.6,
      gr: n ? pct(gr, 0.5) : 0,
      rb: n ? pct(rb, 0.5) : 0,
      soil,
    };
    if (c.kind === 'patch') for (const v of soil) soilAll.push(v);
  }
  out.destroy();
  rd.destroy();
  ub.destroy();
  soilAll.sort((x, y) => x - y);
  const turf = soilAll.length > 100 ? pct(soilAll, 0.6) : 0.22;
  for (const c of list) {
    c.st.bare = turf - 0.082;
    delete c.st.soil;
  }
}

function hollows(H, ok, nx, ny, cell) {
  const r = Math.max(1, Math.round(0.25 / cell)),
    out = new Uint8Array(nx * ny);
  const S = new Float64Array((nx + 1) * (ny + 1)),
    W = new Float64Array((nx + 1) * (ny + 1)),
    st = nx + 1;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        o = (j + 1) * st + i + 1,
        v = ok(k) ? 1 : 0;
      S[o] = (v ? H[k] : 0) + S[o - 1] + S[o - st] - S[o - st - 1];
      W[o] = v + W[o - 1] + W[o - st] - W[o - st - 1];
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!ok(k)) continue;
      const a = Math.max(0, i - r),
        b = Math.min(nx, i + r + 1),
        c = Math.max(0, j - r),
        d = Math.min(ny, j + r + 1);
      const box = (A) => A[d * st + b] - A[c * st + b] - A[d * st + a] + A[c * st + a];
      const dip = box(S) / Math.max(box(W), 1) - H[k];
      out[k] = Math.round(255 * Math.min(1, Math.max(0, (dip - 0.012) / 0.05)));
    }
  return out;
}

function shelter(c, T, n) {
  const m = c.m,
    out = new Uint8Array(n * n);
  const N = 192,
    cell = 0.5,
    cx = m.P[0] + m.F[0] * 24,
    cz = m.P[1] + m.F[1] * 24,
    x0 = cx - (N * cell) / 2,
    z0 = cz - (N * cell) / 2;
  const H = new Float32Array(N * N),
    D = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        h = T.height(x0 + i * cell, z0 + j * cell);
      H[k] = h;
      D[k] = h < 0.05 ? 0 : 1e3;
    }
  const pass = (s, e, d) => {
    for (let j = s; j !== e; j += d)
      for (let i = s; i !== e; i += d) {
        const k = j * N + i;
        let v = D[k];
        const t = (a, b, w) => {
          if (a >= 0 && b >= 0 && a < N && b < N) v = Math.min(v, D[b * N + a] + w * cell);
        };
        t(i - d, j, 1);
        t(i, j - d, 1);
        t(i - d, j - d, 1.41);
        t(i + d, j - d, 1.41);
        D[k] = v;
      }
  };
  pass(0, N, 1);
  pass(N - 1, -1, -1);
  const at = (A, x, z) =>
    A[
      Math.min(N - 1, Math.max(0, Math.round((z - z0) / cell))) * N +
        Math.min(N - 1, Math.max(0, Math.round((x - x0) / cell)))
    ];
  let sx = 0,
    sz = 0;
  for (let j = 0; j < N; j += 2)
    for (let i = 0; i < N; i += 2)
      if (H[j * N + i] < 0) {
        sx += i - N / 2;
        sz += j - N / 2;
      }
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;
  const ss = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const G = new Float32Array(N * N);
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const k = j * N + i,
        h = H[k];
      if (h < 0.3) continue;
      const gx = (H[k + 1] - H[k - 1]) / (2 * cell),
        gz = (H[k + N] - H[k - N]) / (2 * cell);
      const facing = -(gx * sx + gz * sz);
      let mean = 0;
      for (let a = 0; a < 8; a++)
        mean += at(H, x0 + i * cell + 2 * Math.cos(a * 0.785), z0 + j * cell + 2 * Math.sin(a * 0.785)) / 8;
      const up = ss(0.75, 1.15, h),
        back = ss(0.8, 2.5, D[k]);
      const lee = 1 - 0.6 * ss(0.05, 0.4, facing),
        crown = 0.7 + 0.3 * ss(-0.2, 0.15, h - mean);
      G[k] = up * back * lee * crown * (1 - ss(0.6, 1.0, Math.hypot(gx, gz)));
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, z] = chartWorld(c, (i + 0.5) / n, (j + 0.5) / n);
      const u = Math.min(N - 1.001, Math.max(0, (x - x0) / cell)),
        v = Math.min(N - 1.001, Math.max(0, (z - z0) / cell));
      const a = u | 0,
        b = v | 0,
        fu = u - a,
        fv = v - b,
        k = b * N + a;
      out[j * n + i] = Math.round(
        255 * ((G[k] * (1 - fu) + G[k + 1] * fu) * (1 - fv) + (G[k + N] * (1 - fu) + G[k + N + 1] * fu) * fv),
      );
    }
  return out;
}

export async function findCharts(E, S) {
  const safe = (p, def) =>
    p.catch((e) => {
      console.warn('outdoor detail: ' + (e?.message || e));
      return def;
    });
  const [P, Fm] = await Promise.all([safe(patches(E), []), safe(formation(E), null)]);
  const ok = (c) => c && c.A.width > 16 && c.A.mipLevelCount >= 4;
  const list = [...P.filter(ok).slice(0, S.charts - 1), ...(ok(Fm) ? [Fm] : [])];
  list.forEach((c, i) => {
    c.id = slotOf(c, i, S);
  });
  if (list.length) await measure(E, list);
  let room = S.relief;
  for (const c of list) {
    const r = room > 0 ? findRelief(E, c) : null;
    if (r) {
      c.relief = r;
      room--;
    }
  }
  const out = { list, site: null, form: null, heightAt: null };
  const ps = list.filter((c) => c.kind === 'patch');
  if (ps.length) {
    const x0 = Math.min(...ps.map((c) => c.m.x0)),
      f0 = Math.min(...ps.map((c) => c.m.f0));
    const W = Math.max(...ps.map((c) => c.m.x0 + c.m.W)) - x0,
      D = Math.max(...ps.map((c) => c.m.f0 + c.m.D)) - f0;
    const cell = Math.max(0.05, Math.max(W, D) / 1024),
      nx = Math.ceil(W / cell),
      ny = Math.ceil(D / cell);
    const id = new Uint8Array(nx * ny),
      cov = new Uint8Array(nx * ny),
      top = new Float32Array(nx * ny).fill(-1e9);
    for (const c of ps) {
      const m = c.m,
        i0 = Math.max(0, Math.floor((m.x0 - x0) / cell)),
        i1 = Math.min(nx - 1, Math.ceil((m.x0 + m.W - x0) / cell));
      const j0 = Math.max(0, Math.floor((m.f0 - f0) / cell)),
        j1 = Math.min(ny - 1, Math.ceil((m.f0 + m.D - f0) / cell));
      for (let j = j0; j <= j1; j++) {
        const b = Math.round(((f0 + (j + 0.5) * cell - m.f0) / m.D) * (m.nf - 1));
        if (b < 0 || b >= m.nf) continue;
        for (let i = i0; i <= i1; i++) {
          const a = Math.round(((x0 + (i + 0.5) * cell - m.x0) / m.W) * (m.nx - 1));
          if (a < 0 || a >= m.nx) continue;
          const k = b * m.nx + a,
            cv = c.C[k],
            o = j * nx + i;
          if (cv > cov[o]) cov[o] = cv;
          if (cv > 60 && c.H[k] > top[o]) {
            top[o] = c.H[k];
            id[o] = c.id;
          }
        }
      }
    }
    const { o, r, f: fw } = ps[0].m;
    const hol = hollows(top, (k) => id[k] > 0, nx, ny, cell);
    out.site = { o, r, f: fw, x0, f0, W: nx * cell, D: ny * cell, nx, ny, id, cov, hol, top };
    out.heightAt = (x, z) => {
      const qx = x - o[0],
        qz = z - o[1],
        i = Math.floor((qx * r[0] + qz * r[1] - x0) / cell),
        j = Math.floor((qx * fw[0] + qz * fw[1] - f0) / cell);
      return i < 0 || j < 0 || i >= nx || j >= ny || !id[j * nx + i] ? null : top[j * nx + i];
    };
  }
  const fm = list.find((c) => c.kind === 'form');
  if (fm) {
    const n = 512,
      cov = new Uint8Array(n * n),
      H = new Float32Array(n * n),
      { mw, mh } = fm.m;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = Math.floor(((j + 0.5) / n) * mh) * mw + Math.floor(((i + 0.5) / n) * mw);
        cov[j * n + i] = fm.C[k];
        H[j * n + i] = fm.H[k];
      }
    out.form = {
      id: fm.id,
      n,
      cov,
      shel: shelter(fm, E.terrain, n),
      hol: hollows(H, (k) => cov[k] > 128, n, n, (fm.texel * fm.A.width) / n),
    };
  }
  out.regions = [];
  if (out.site) {
    const s = out.site,
      pts = [],
      step = Math.max(1, Math.floor(0.2 / (s.W / s.nx)));
    for (let j = 0; j < s.ny; j += step)
      for (let i = 0; i < s.nx; i += step) {
        const k = j * s.nx + i;
        if (!s.id[k]) continue;
        const x = s.x0 + ((i + 0.5) / s.nx) * s.W,
          y = s.f0 + ((j + 0.5) / s.ny) * s.D;
        pts.push(s.o[0] + s.r[0] * x + s.f[0] * y, s.top[k], s.o[1] + s.r[1] * x + s.f[1] * y);
      }
    out.regions.push(pts);
  }
  if (fm) {
    const pts = [],
      n = 256;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n,
          v = (j + 0.5) / n;
        if (chartCover(fm, u, v) < 90) continue;
        const [x, z] = chartWorld(fm, u, v),
          h = E.terrain.height(x, z);
        if (h > -0.1) pts.push(x, h, z);
      }
    out.regions.push(pts);
  }
  for (const c of list) c.H = null;
  return out;
}

export function chartWorld(c, u, v) {
  const m = c.m;
  if (c.kind === 'patch') {
    const x = m.x0 + u * m.W,
      y = m.f0 + v * m.D;
    return [m.o[0] + m.r[0] * x + m.f[0] * y, m.o[1] + m.r[1] * x + m.f[1] * y];
  }
  const hw = (m.a0 + m.a1 * m.d0) * Math.exp((v * m.H) / m.kc),
    y = (hw - m.a0) / m.a1,
    x = (u * 2 - 1) * hw;
  return [m.P[0] - m.F[1] * x + m.F[0] * y, m.P[1] + m.F[0] * x + m.F[1] * y];
}
export const chartCover = (c, u, v) =>
  c.C[Math.min(c.ch - 1, Math.floor(v * c.ch)) * c.cw + Math.min(c.cw - 1, Math.floor(u * c.cw))];

const ROW = 14;
export function slotsFor(limit) {
  const charts = limit >= 4 + 15 ? 5 : Math.max(1, Math.floor((limit - 4) / 3));
  return { charts, relief: Math.max(0, Math.min(3, Math.floor((limit - 4 - charts * 3) / 4))) };
}

export const slotOf = (c, i, S) => (c.kind === 'form' ? S.charts : i + 1);

export function chartWGSL(S, b0) {
  const ids = Array.from({ length: S.charts }, (_, i) => i);
  const rel = Array.from({ length: S.relief }, (_, i) => i);
  let b = b0,
    s = `@group(0) @binding(3) var<storage, read> CH: array<vec4f, ${S.charts * ROW}>;\nconst FORM = ${S.charts};\nfn chv(ch: i32, k: i32) -> vec4f { return CH[(ch - 1) * ${ROW} + k]; }\nfn chMean(ch: i32, k: i32) -> vec2f { let a = chv(ch, 12); let b = chv(ch, 13); return select(select(b.xy, a.zw, k == 1), a.xy, k == 0); }\n`;
  for (const i of ids)
    s += `@group(0) @binding(${b++}) var cA${i}: texture_2d<f32>;\n@group(0) @binding(${b++}) var cM${i}: texture_2d<f32>;\n@group(0) @binding(${b++}) var cN${i}: texture_2d<f32>;\n`;
  for (const i of rel)
    s += `@group(0) @binding(${b++}) var rT${i}: texture_2d<f32>;\n@group(0) @binding(${b++}) var rM${i}: texture_2d<f32>;\n@group(0) @binding(${b++}) var rD${i}: texture_2d_array<f32>;\n@group(0) @binding(${b++}) var rE${i}: texture_2d_array<f32>;\n`;
  const sw = (name, args, list, tex, call, def = 'vec4f(0.5)') =>
    `fn ${name}(i: i32, ${args}) -> vec4f {\n  switch i {\n${list.map((i) => `    case ${i}: { return ${call(tex + i)}; }`).join('\n')}\n    default: { return ${def}; }\n  }\n}\n`;
  const one = 'textureSampleLevel';
  for (const [n, t] of [
    ['sA', 'cA'],
    ['sM', 'cM'],
    ['sN', 'cN'],
  ])
    s += sw(n, 'uv: vec2f, lod: f32', ids, t, (x) => `${one}(${x}, csmp, uv, lod)`);
  s += sw('sT', 'uv: vec2f, lod: f32', rel, 'rT', (x) => `${one}(${x}, csmp, uv, lod)`);
  s += sw('sR', 'uv: vec2f, lod: f32', rel, 'rM', (x) => `${one}(${x}, csmp, uv, lod)`);
  s += sw('sD', 'uv: vec2f, k: i32, lod: f32', rel, 'rD', (x) => `${one}(${x}, rsmp, uv, k, lod)`);
  s += sw('sE', 'uv: vec2f, k: i32, lod: f32', rel, 'rE', (x) => `${one}(${x}, rsmp, uv, k, lod)`);
  return (
    s +
    /* wgsl */ `
fn chUV(ch: i32, p: vec2f) -> vec3f {
  let a = chv(ch, 0); let b = chv(ch, 1); let c = chv(ch, 2);
  let q = p - a.xy; let l = vec2f(dot(q, a.zw), dot(q, b.xy));
  if (ch != FORM) { return vec3f((l - b.zw) / c.xy, c.z); }
  let hw = max(b.z + b.w * l.y, 0.5);
  return vec3f((l.x / hw + 1.0) * 0.5, log(hw / c.x) * c.y, hw * c.z);
}
fn chA(ch: i32, uv: vec2f, lod: f32) -> vec3f { return sA(ch - 1, uv, lod).rgb; }
fn chM(ch: i32, uv: vec2f, lod: f32) -> vec3f {
  let m = sM(ch - 1, uv, lod);
  if (ch != FORM) { return m.zxy; }
  var o = 1.0; if (chv(ch, 2).w > 0.5) { o = sN(ch - 1, uv, lod).z; }
  return vec3f(1.0 - m.z, o, m.y);
}
fn chN(ch: i32, uv: vec2f, lod: f32) -> vec3f {
  if (chv(ch, 2).w < 0.5) { return vec3f(0.0, 1.0, 0.0); }
  let q = sN(ch - 1, uv, lod).xy * 2.0 - 1.0;
  var w = q; if (ch != FORM) { w = chv(ch, 0).zw * q.x + chv(ch, 1).xy * q.y; }
  return normalize(vec3f(w.x, sqrt(max(1.0 - dot(q, q), 0.04)), w.y));
}
fn chS(ch: i32) -> vec4f { return chv(ch, 3); }
fn chMid(ch: i32) -> f32 { return chv(ch, 4).x; }
fn chAng(ch: i32) -> f32 { return chv(ch, 4).y; }

struct Relief { g0: vec2f, g1: vec2f, ao: vec2f, vis: vec2f, tone: f32 };
fn rDec(e: vec2f) -> vec2f { let n = (e * 255.0 - 128.0) / 127.0; return n / sqrt(max(1.0 - dot(n, n), 0.06)); }
fn chRelief(ch: i32, p: vec2f, uv: vec2f, texel: f32, r: f32) -> Relief {
  var o = Relief(vec2f(0.0), vec2f(0.0), vec2f(1.0), vec2f(1.0), 0.0);
  let h = chv(ch, 4);
  if (h.z < 0.5) { return o; }
  let i = i32(h.z) - 1;
  let R0 = chv(ch, 5); let R1 = chv(ch, 6); let R2 = chv(ch, 7); let R3 = chv(ch, 8);
  let fs = R1.xy; let last = fs - 1.0;
  let q = (uv * R1.zw + R3.z - R0.xy) / R0.zw * last;
  let edge = min(min(q.x, q.y), min(last.x - q.x, last.y - q.y));
  if (edge <= 0.0) { return o; }
  let t = (q + 0.5) / fs;
  let a = sT(i, t, max(log2(texel / h.w), 0.0)); let w = sT(i, t, max(log2(r / h.w), 0.0));
  let mk = sR(i, t, max(log2(texel / h.w), 0.0)); let mw = sR(i, t, max(log2(r / h.w), 0.0));
  var gu = rDec(a.xy) * R2.x; var gw = rDec(w.xy) * R2.x;
  let steepU = length(gu);
  gu *= 1.08 / sqrt(1.0 + steepU * steepU / 3.0); gw *= 1.08 / sqrt(1.0 + dot(gw, gw) / 3.0);
  var ao = a.z; var vis = a.w; var aow = w.z; var visw = w.w; var tone = 1.0 + (mk.r * 255.0 - 128.0) / 256.0;
  var tonew = 1.0 + (mw.r * 255.0 - 128.0) / 256.0;
  let nt = i32(R3.w);
  for (var k = 0; k < nt; k++) {
    let wt = mk[k + 1] * smoothstep(0.0, R3.y, edge) * (1.0 - smoothstep(0.5, 1.3, steepU));
    if (wt > 0.01) {
      let T = chv(ch, 9 + k); let R = T.xy;
      let du = vec2f(dot(p, R), dot(p, vec2f(-R.y, R.x))) * T.z;
      let da = sD(i, du, k, max(log2(texel / abs(T.w)), 0.0));
      let mean = chMean(ch, k);
      gu += rDec(da.xy) * wt * R2.x; ao *= mix(1.0, da.z, wt); vis *= mix(1.0, saturate(1.0 - (1.0 - da.w) * R3.x), wt);
      aow *= mix(1.0, mean.x, wt); visw *= mix(1.0, saturate(1.0 - mean.y), wt);
      if (T.w < 0.0) {
        tone *= mix(1.0, sE(i, du, k, max(log2(texel / abs(T.w)), 0.0)).y, wt);
        tonew *= mix(1.0, sE(i, du, k, 12.0).y, wt);
      }
    }
  }
  o.g0 = gu; o.g1 = gw;
  o.ao = 1.0 - saturate(vec2f(1.0 - ao, 1.0 - aow) * R2.y);
  o.vis = 1.0 - saturate(vec2f(1.0 - vis, 1.0 - visw) * R2.z);
  o.tone = log2(max(tone, 0.1) / max(tonew, 0.1));
  return o;
}
`
  );
}

export function chartData(list, S, blank) {
  const D = new Float32Array(S.charts * ROW * 4),
    views = new Array(S.charts * 3 + S.relief * 4).fill(null);
  for (let i = 0; i < S.charts * 3; i++) views[i] = blank.d2;
  for (let i = 0; i < S.relief; i++) views.splice(S.charts * 3 + i * 4, 4, blank.d2, blank.d2, blank.arr, blank.arr);
  let nr = 0;
  for (const c of list) {
    const m = c.m,
      o = (c.id - 1) * ROW * 4,
      put = (k, ...v) => D.set(v, o + k * 4),
      hasN = c.N ? 1 : 0;
    if (c.kind === 'patch') {
      put(0, m.o[0], m.o[1], m.r[0], m.r[1]);
      put(1, m.f[0], m.f[1], m.x0, m.f0);
      put(2, m.W, m.D, c.texel, hasN);
    } else {
      put(0, m.P[0], m.P[1], -m.F[1], m.F[0]);
      put(1, m.F[0], m.F[1], m.a0, m.a1);
      put(2, m.a0 + m.a1 * m.d0, m.kc / m.H, Math.sqrt(((2 / c.A.width) * (m.H / m.kc / m.a1)) / c.A.height), hasN);
    }
    put(3, c.st.spread, c.st.gr, c.st.rb, c.st.bare);
    views.splice((c.id - 1) * 3, 3, c.A.createView(), c.M.createView(), (c.N || c.M).createView());
    const L = c.relief && nr < S.relief ? c.relief : null;
    put(4, c.st.mid, c.ang ?? 0.6, L ? nr + 1 : 0, L ? L.texel : 1);
    if (!L) continue;
    put(5, L.rect[0], L.rect[1], L.size[0], L.size[1]);
    put(6, L.fs[0], L.fs[1], L.grid[0], L.grid[1]);
    put(7, L.k * L.normal, L.ao * L.k, L.sh * L.k, 0);
    const tiles = L.tiles.slice(0, 3);
    put(8, L.dsh, L.edge, L.grid[2], tiles.length);
    tiles.forEach((T, k) => {
      put(9 + k, T.r[0], T.r[1], T.r[2], T.tone ? -T.tx : T.tx);
      D.set([T.ao, (1 - T.vis) * L.dsh], o + 48 + k * 2);
    });
    const arr = (t) => (t ? t.createView({ dimension: '2d-array' }) : blank.arr);
    views.splice(S.charts * 3 + nr * 4, 4, L.T0.createView(), L.T1.createView(), arr(L.D0), arr(L.D1));
    nr++;
  }
  return { D, views };
}

const num = '(-?[0-9.]+(?:e-?\\d+)?)';
const pairOf = (code, name) => {
  const m = new RegExp(`const ${name} = vec2f\\(${num}, ${num}\\)`).exec(code);
  return m ? [+m[1], +m[2]] : null;
};
const one = (code, re, def) => {
  const m = re.exec(code);
  return m ? +m[1] : def;
};

export function findRelief(E, c) {
  try {
    const d = E.draws.find((q) => q.label === c.label + '-lod' && /\blT0\b/.test(q.code || ''));
    if (!d) return null;
    const code = d.code,
      g = E.outdoorGroups?.get(d.bindGroups?.[d.bindGroups.length - 1]);
    if (!g) return null;
    const [T0, T1, D0, D1] = ['lT0', 'lT1', 'lD0', 'lD1'].map(
      (n) => g[one(code, new RegExp('@binding\\((\\d+)\\)\\s*var\\s+' + n + '\\s*:'), -1)],
    );
    const rect = pairOf(code, 'LRECT'),
      size = pairOf(code, 'LRSIZE'),
      fs = pairOf(code, 'LFS');
    if (!T0 || !T1 || !rect || !size || !fs) return null;
    const nd = one(code, /const LND = (\d+);/, 0);
    const R = [
      ...(/fn lDUV[\s\S]*?array<vec3f, 3>\(([^\n]*?)\);/.exec(code)?.[1] || '').matchAll(
        new RegExp(`vec3f\\(vec2f\\(${num}, ${num}\\), ${num}\\)`, 'g'),
      ),
    ].map((m) => [+m[1], +m[2], +m[3]]);
    const tx = (/fn lDTex[\s\S]*?array<f32, 3>\(([^)]*)\)/.exec(code)?.[1] || '').split(',').map(Number);
    const tiles = [];
    if (D0 && D1)
      for (let i = 0; i < Math.min(nd, R.length); i++) {
        const st = new RegExp(
          `ao \\*= mix\\(1\\.0, ${num}, w\\); vis \\*= mix\\(1\\.0, saturate\\(1\\.0 - \\(1\\.0 - ${num}\\)`,
          'g',
        );
        const all = [...code.matchAll(st)][i];
        tiles.push({
          r: R[i],
          tx: tx[i] || 0.002,
          tone: new RegExp(`lD1, sRepeat, du, ${i},`).test(code),
          ao: all ? +all[1] : 1,
          vis: all ? +all[2] : 1,
        });
      }
    const m = c.m,
      grid = c.kind === 'patch' ? [m.nx - 1, m.nf - 1, 0] : [m.mw, m.mh, -0.5];
    return {
      T0,
      T1,
      D0: tiles.length ? D0 : null,
      D1: tiles.length ? D1 : null,
      rect,
      size,
      fs,
      grid,
      tiles,
      k: 1.15,
      normal: one(code, new RegExp(`lDec\\(a\\.xy\\) \\* kk \\* ${num}`), 1),
      ao: one(code, new RegExp(`occA = saturate\\(\\(1\\.0 - ao\\) \\* ${num}`), 1),
      sh: one(code, new RegExp(`occS = saturate\\(\\(1\\.0 - vis\\) \\* ${num}`), 0.85),
      dsh: one(code, new RegExp(`\\(1\\.0 - da\\.w\\) \\* ${num}`), 1),
      edge: one(code, new RegExp(`mk\\.gba \\* smoothstep\\(0\\.0, ${num}, edge\\)`), 2),
      texel: ((c.texel * c.A.width) / grid[0]) * (size[0] / fs[0]),
    };
  } catch {
    return null;
  }
}

export function chartAt(found, x, z) {
  const s = found.site;
  if (s) {
    const qx = x - s.o[0],
      qz = z - s.o[1],
      i = Math.floor(((qx * s.r[0] + qz * s.r[1] - s.x0) / s.W) * s.nx),
      j = Math.floor(((qx * s.f[0] + qz * s.f[1] - s.f0) / s.D) * s.ny);
    if (i >= 0 && j >= 0 && i < s.nx && j < s.ny && s.id[j * s.nx + i] && s.cov[j * s.nx + i] > 200)
      return found.list.find((c) => c.id === s.id[j * s.nx + i]) || null;
  }
  const c = found.list.find((q) => q.kind === 'form');
  if (!c) return null;
  const m = c.m,
    qx = x - m.P[0],
    qz = z - m.P[1],
    lx = -qx * m.F[1] + qz * m.F[0],
    ly = qx * m.F[0] + qz * m.F[1];
  const hw = Math.max(m.a0 + m.a1 * ly, 0.5),
    u = (lx / hw + 1) / 2,
    v = (Math.log(hw / (m.a0 + m.a1 * m.d0)) * m.kc) / m.H;
  return u > 0 && v > 0 && u < 1 && v < 1 && chartCover(c, u, v) > 200 ? c : null;
}
