import { tex, buffer, fullscreenPipeline } from '../gpu.js';
import { valid, prepFor } from '../perf/prepare.js';
import { PERF } from '../perf/config.js';
import { NL, BOX } from '../perf/clusters.js';
import { liveCuller } from '../up/save/livecull.js';
import { paceLive } from '../spd/livepace.js';
import { gated } from './gaps.js';

const FMT = 'depth16unorm';
const COPY = /* wgsl */ `
@group(0) @binding(0) var<uniform> O: vec4i;
@group(0) @binding(1) var src: texture_depth_2d;
@fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 {
  let q = vec2i(i.pos.xy) + O.xy; let m = vec2i(textureDimensions(src));
  if (any(q < vec2i(0)) || any(q >= m)) { return 1.0; }
  return textureLoad(src, q, 0);
}`;

const travel = (W, v) => Math.max(W[v * 4] * 0.25, W[v * 4 + 2] * 0.045);
const posed = (o) => !!(o.skin || o.soft);
const loose = (o) => !!(o.noCull || posed(o) || o.bounds);

function peak(W, I, s, n) {
  let m = 0;
  const step = Math.max(1, (n / 48) | 0);
  for (let i = s, e = s + n; i < e; i += step) {
    const v = I[i] * 4,
      a = Math.max(W[v] * 0.25, W[v + 2] * 0.045);
    if (a > m) m = a;
  }
  return m;
}

function moving(o, minTravel) {
  if (o.liveShadow != null) return !!o.liveShadow;
  if (posed(o)) return true;
  const W = o.geometry?.wind;
  if (!W || !o.pl.translucent) return false;
  const n = W.length / 4,
    step = Math.max(1, (n / 4000) | 0);
  for (let v = 0; v < n; v += step) if (travel(W, v) > minTravel) return true;
  return false;
}

const copy = (I, s, m, A, w) => {
  for (let j = 0; j < m; j++) A[w + j] = I[s + j];
};
function reduce(o, level, minTravel) {
  if (o.liveLod !== undefined) return o.liveLod;
  o.liveLod = null;
  const K = o.perf,
    W = o.geometry?.wind;
  if (!level || loose(o) || !valid(K, o.geometry, o.instCount, o)) return null;
  level = Math.min(level, NL - 1);
  const rng = (c) => (c * NL + level) * 2;
  let n = 0;
  for (let c = 0; c < K.n; c++) n += K.ranges[rng(c) + 1];
  if (n < 3) return null;
  const A = new Uint32Array(n),
    Q = new Uint32Array(n),
    groups = [];
  let w = 0,
    q = 0,
    g = null;
  const split = W && !K.whole && !o.liveShadow && !o.material?.vertexWgsl;
  for (let c = 0; c < K.n; c++) {
    const s = K.ranges[rng(c)],
      m = K.ranges[rng(c) + 1];
    if (!m) continue;
    if (split && peak(W, K.index, K.ranges[c * NL * 2], K.ranges[c * NL * 2 + 1]) < minTravel) {
      copy(K.index, s, m, Q, q);
      q += m;
      continue;
    }
    copy(K.index, s, m, A, w);
    if (!g || g.n > 2400) groups.push((g = { s: w, n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    for (let a = 0; a < 3; a++) {
      const b = c * BOX + a;
      g.lo[a] = Math.min(g.lo[a], K.boxes[b] - K.boxes[b + 3]);
      g.hi[a] = Math.max(g.hi[a], K.boxes[b] + K.boxes[b + 3]);
    }
    g.n += m;
    w += m;
  }
  return (o.liveLod = { I: w === n ? A : A.slice(0, w), still: q ? Q.slice(0, q) : null, groups });
}

function clusters(S, o) {
  const r = S.r,
    t = r.opts.tune || {};
  if (
    o.liveLod !== undefined ||
    !S.P.liveLevel ||
    o.livePrepped ||
    loose(o) ||
    !o.cull ||
    !o.pl.pre ||
    ((o.noLod || o.rig) && !o.inertRig) ||
    o.material?.vertexWgsl
  )
    return;
  if (!PERF.gpuScene || !(t.gpu ?? 1) || t.draft || valid(o.perf, o.geometry, o.instCount, o)) return;
  o.livePrepped = true;
  try {
    const K = prepFor(o, false);
    if (K?.n) o.perf = K;
  } catch (e) {}
}

export function buildLive(S) {
  const r = S.r,
    d = S.d,
    fit = S.fit,
    U = GPUTextureUsage,
    P = S.P,
    N = P.liveSize,
    t0 = performance.now();
  const L = (S.live ||= {});
  for (const t of L.trash || []) t.destroy();
  Object.assign(L, { trash: [], uni: [0, 0, 0, 0], ready: false, views: null, held: false, tris: 0, MB: 0 });
  r.liveFrame = null;
  if (!S.liveWanted) return;
  const all = S.casters().filter((o) => o.pl.shadowPipe),
    leaves = all.filter((o) => moving(o, P.liveMin));
  if (!leaves.length) return;
  L.pipe ||= fullscreenPipeline(d, COPY, [], {
    label: 'ssv-live',
    depthStencil: { format: FMT, depthWriteEnabled: true, depthCompare: 'always' },
  });
  const W = fit.W / 2,
    H = fit.H / 2,
    tx = fit.texel * 2,
    span = N * tx;
  let bytes = W * H * 4 + N * N * 2;
  const keep = (x, n = 0) => (L.trash.push(x), (bytes += n), x);
  const T = (w, h, label) => keep(tex(d, w, h, FMT, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { label })).createView();
  const B = (a) => keep(buffer(d, a, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST));
  const IB = (a) => keep(buffer(d, a, GPUBufferUsage.INDEX), a.byteLength);
  const actors = leaves.some(posed);
  const seed = T(W, H, 'live-seed'),
    rest = T(W, H, 'live-rest'),
    now = T(N, N, 'live-now');
  const calm = actors ? T(W, H, 'live-calm') : null;
  if (calm) bytes += W * H * 2;
  const G = S.gaps;
  const group = (b, gate = S.noDepth) =>
    d.createBindGroup({
      layout: S.passLayout,
      entries: [
        { binding: 0, resource: { buffer: b } },
        { binding: 1, resource: gate },
      ],
    });
  const copyBG = (b, src) =>
    d.createBindGroup({
      layout: L.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: b } },
        { binding: 1, resource: src },
      ],
    });
  const full = new Float32Array(20);
  full.set(fit.M);
  const ub = B(full),
    ob = B(new Int32Array(4));
  const winGate = G
    ? keep(tex(d, N, N, FMT, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { label: 'live-gate' })).createView()
    : S.noDepth;
  const gFull = group(B(full), G?.half),
    gWin = group(ub, winGate),
    cWin = copyBG(ob, seed),
    cCalm = calm && copyBG(ob, calm);
  const pass = (e, view, g, c, op = 'clear') => {
    const p = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: op, depthStoreOp: 'store' },
    });
    if (c) {
      p.setPipeline(L.pipe);
      p.setBindGroup(0, c);
      p.draw(3);
    }
    p.setBindGroup(0, r.frameBGNoShadow);
    p.setBindGroup(3, g);
    return p;
  };
  const draw = (p, it, g) => {
    const o = it.o;
    p.setPipeline(
      G && (it.cut ??= gated(o) && (!it.parts || it.parts.some((h) => G.any(h[0] / W, h[1] / H, h[2] / W, h[3] / H))))
        ? o.pl.folPipe
        : o.pl.shadowPipe,
    );
    p.setBindGroup(1, o.matBG);
    p.setBindGroup(2, o.instBG);
    p.setVertexBuffer(0, o.vb);
    if (o.dlodVb2) p.setVertexBuffer(1, o.dlodVb2);
    if (it.own) p.setIndexBuffer(it.ib, 'uint32');
    else {
      p.setIndexBuffer(o.ib, 'uint32', o.ibOff || 0);
      if (!it.multi && o.cull !== it.cull) g = null;
    }
    if (!g) p.drawIndexed(it.count, o.instCount);
    else if (it.multi) for (let i = 0; i < g.length; i += 2) p.drawIndexed(it.count, g[i + 1], 0, 0, g[i]);
    else for (let i = 0; i < g.length; i += 2) p.drawIndexed(g[i + 1], 1, g[i]);
  };
  const proj = (w, x, y, z) => w[0] * x + w[1] * y + w[2] * z + w[3];
  const pu = (c) => proj(fit.rowU, c[0], c[1], c[2]) * W,
    pv = (c) => proj(fit.rowV, c[0], c[1], c[2]) * H;
  const ext = (w, e) => Math.abs(w[0]) * e[0] + Math.abs(w[1]) * e[1] + Math.abs(w[2]) * e[2];
  const rect = (c, h, pad) => {
    const e = [h[0] + pad, h[1] + pad, h[2] + pad],
      u = pu(c),
      v = pv(c),
      hu = ext(fit.rowU, e) * W,
      hv = ext(fit.rowV, e) * H;
    return [u - hu, v - hv, u + hu, v + hv];
  };
  const world = (M, lo, hi, pad) => {
    const c = lo.map((v, k) => (v + hi[k]) / 2),
      e = lo.map((v, k) => (hi[k] - v) / 2);
    return rect(
      [0, 1, 2].map((j) => M[j * 4] * c[0] + M[j * 4 + 1] * c[1] + M[j * 4 + 2] * c[2] + M[j * 4 + 3]),
      [0, 4, 8].map((j) => ext(M.subarray(j, j + 3), e)),
      pad,
    );
  };
  const items = [],
    still = [];
  for (const o of leaves) {
    clusters(S, o);
    const C = o.cull,
      b = o.worldBounds,
      R = reduce(o, P.liveLevel, P.liveMin);
    if (R?.still) still.push({ o, data: R.still, count: R.still.length });
    if (R && !R.I.length) continue;
    const it = {
      o,
      own: !!R,
      cull: C,
      ib: R && IB(R.I),
      count: R ? R.I.length : o.indexCount,
      parts: null,
      spans: null,
      multi: false,
    };
    const cb = (i) =>
      rect([C.B[i * 6], C.B[i * 6 + 1], C.B[i * 6 + 2]], [C.B[i * 6 + 3], C.B[i * 6 + 4], C.B[i * 6 + 5]], 0.15);
    const ball = (k) => rect(b.center, [b.radius, b.radius, b.radius], k);
    it.actor = posed(o);
    if (it.actor && !o.noCull) it.parts = [ball(0.3)];
    else if (loose(o)) {
    } else if (C?.kind === 'inst') {
      it.multi = true;
      it.parts = Array.from({ length: C.n }, (_, i) => cb(i));
      it.spans = it.parts.flatMap((_, i) => [i, 1]);
    } else if (R) {
      it.parts = R.groups.map((g) => world(o.instData, g.lo, g.hi, 0.3));
      it.spans = R.groups.flatMap((g) => [g.s, g.n]);
    } else if (C?.kind === 'chunks') {
      it.parts = Array.from({ length: C.n }, (_, i) => cb(i));
      it.spans = C.ranges;
    } else it.parts = [C?.kind === 'one' ? cb(0) : ball(0)];
    if (!it.actor && !loose(o) && it.parts) {
      if (it.multi || (!R && (C?.kind === 'chunks' || C?.kind === 'one'))) it.box = C.B;
      else if (R) {
        const M = o.instData;
        it.box = new Float32Array(R.groups.length * 6);
        R.groups.forEach((g, i) => {
          const c = g.lo.map((v, k) => (v + g.hi[k]) / 2),
            e = g.lo.map((v, k) => (g.hi[k] - v) / 2);
          for (let j = 0; j < 3; j++) {
            it.box[i * 6 + j] = M[j * 4] * c[0] + M[j * 4 + 1] * c[1] + M[j * 4 + 2] * c[2] + M[j * 4 + 3];
            it.box[i * 6 + 3 + j] = ext(M.subarray(j * 4, j * 4 + 3), e);
          }
        });
      }
    }
    items.push(it);
  }
  const set = new Set(leaves),
    e = d.createCommandEncoder(),
    zero = B(new Int32Array(4));
  G?.screen(e, seed, undefined, 0, true);
  let p = G ? pass(e, seed, gFull, null, 'load') : pass(e, seed, gFull);
  const once = [];
  for (const o of all) if (!set.has(o)) draw(p, { o, count: o.indexCount });
  for (const it of still) {
    const ib = buffer(d, it.data, GPUBufferUsage.INDEX);
    once.push(ib);
    draw(p, { ...it, ib, own: true });
  }
  L.more?.dispose();
  L.more = null;
  let bare = null;
  if (S.liveMore && r.canopyShadow) {
    p.end();
    bare = T(W, H, 'live-bare');
    bytes += W * H * 2;
    pass(e, bare, gFull, copyBG(zero, seed)).end();
    p = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: seed, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBGNoShadow);
    p.setBindGroup(3, gFull);
  }
  r.canopyShadow?.(p, G ? 'peel' : 'all');
  p.end();
  if (calm) {
    p = pass(e, calm, gFull, copyBG(zero, seed));
    for (const it of items) if (!it.actor) draw(p, it);
    p.end();
  }
  p = pass(e, rest, gFull, copyBG(zero, calm || seed));
  for (const it of items) if (!calm || it.actor) draw(p, it);
  p.end();
  d.queue.submit([e.finish()]);
  for (const b of once) b.destroy();
  L.centre = (cam) => {
    const O = cam.position,
      D = [0, 1, 2].map((k) => cam.target[k] - O[k]),
      l = Math.hypot(...D) || 1;
    const reach = Math.min(
      P.liveAhead,
      span * 0.4,
      Math.max(1, (cam.focusDistance || l) * 1.1),
      (span * 0.9) / Math.max(Math.tan(cam.fovY / 2) * 3.2, 0.3),
    );
    return O.map((v, k) => v + (D[k] / l) * reach);
  };
  let list = [],
    key = '',
    base = cWin,
    cur = null;
  const M = full.slice();
  const VC = (r.opts.tune?.livecull ?? 1) ? liveCuller(fit) : null;
  const posedList = items.filter((it) => it.actor);
  const origin = (c) => [Math.round(pu(c) / 32) * 32 - N / 2, Math.round(pv(c) / 32) * 32 - N / 2];
  const matrix = (x, y) => {
    const sx = W / N,
      sy = H / N,
      ox = (W - 2 * x - N) / N,
      oy = (2 * y + N - H) / N;
    for (let i = 0; i < 4; i++) {
      const w = i === 3 ? 1 : 0;
      M[i * 4] = fit.M[i * 4] * sx + ox * w;
      M[i * 4 + 1] = fit.M[i * 4 + 1] * sy + oy * w;
    }
    return M;
  };
  const fixes = new Map();
  L.fixed = null;
  L.items = items;
  L.origin = origin;
  L.size = N;
  L.fix = (c, keeps) => {
    const [x, y] = origin(c),
      rim = N * 0.02,
      hit = (h) => h[2] > x + rim && h[0] < x + N - rim && h[3] > y + rim && h[1] < y + N - rim;
    const view = T(N, N, 'live-fixed'),
      F = { x, y, list: [], tris: 0, more: bare && L.more ? L.more.window(x, y, N) : null };
    const t = r.frameData[139],
      wind = r.frameData[174];
    r.frameData[139] = 0;
    r.frameData[174] = 0;
    d.queue.writeBuffer(r.frameBuf, 0, r.frameData);
    const enc = d.createCommandEncoder(),
      fg = G ? G.gate(enc, N, N, [x / W, y / H, N / W, N / H], G.target(N, N)) : S.noDepth,
      q = pass(
        enc,
        view,
        group(B(matrix(x, y).slice()), fg),
        copyBG(B(new Int32Array([x, y, 0, 0])), F.more ? bare : seed),
      );
    key = '';
    F.more?.still(q);
    for (const it of items) {
      const { parts, spans } = it;
      if (!spans || (!it.own && !it.multi && it.o.cull !== it.cull)) {
        if (parts && !spans && !hit(parts[0])) continue;
        if (it.actor) F.held = true;
        if (it.actor || keeps(it, 0)) {
          F.list.push([it, null]);
          F.tris += (it.count / 3) * it.o.instCount;
        } else draw(q, it);
        continue;
      }
      const g = [],
        s = [];
      const add = (a, i) => {
        const o = spans[i * 2],
          m = spans[i * 2 + 1],
          n = a.length;
        if (n && a[n - 2] + a[n - 1] === o) a[n - 1] += m;
        else a.push(o, m);
      };
      for (let i = 0; i < parts.length; i++) {
        if (!hit(parts[i])) continue;
        if (keeps(it, i)) {
          add(g, i);
          F.tris += (it.multi ? it.count : spans[i * 2 + 1]) / 3;
        } else add(s, i);
      }
      if (s.length) draw(q, it, s);
      if (g.length) F.list.push([it, g]);
    }
    q.end();
    d.queue.submit([enc.finish()]);
    G?.trim();
    r.frameData[139] = t;
    r.frameData[174] = wind;
    d.queue.writeBuffer(r.frameBuf, 0, r.frameData);
    F.base = copyBG(ob, view);
    fixes.set(F, F);
    return F;
  };
  L.place = (cam, gain, at) => {
    L.uni = [0, 0, 0, 0];
    const F = L.fixed && fixes.get(L.fixed);
    if (F && gain > 0.01) {
      L.uni = [F.x, F.y, 1 / N, F.held ? 1 : Math.min(gain, 1)];
      base = F.base;
      list = F.list;
      L.tris = F.tris;
      L.moreLeaves = F.more?.leaves || 0;
      cur = F;
      if (key !== F) {
        key = F;
        d.queue.writeBuffer(ub, 0, matrix(F.x, F.y));
        d.queue.writeBuffer(ob, 0, new Int32Array([0, 0, 0, 0]));
      }
      return;
    }
    cur = null;
    const c = at || L.centre(cam);
    const x = Math.round(pu(c) / 32) * 32 - N / 2,
      y = Math.round(pv(c) / 32) * 32 - N / 2;
    const rim = N * 0.02,
      x0 = x + rim,
      y0 = y + rim,
      x1 = x + N - rim,
      y1 = y + N - rim;
    const hit = (h) => h[2] > x0 && h[0] < x1 && h[3] > y0 && h[1] < y1;
    const held = posedList.some((it) => !it.parts || hit(it.parts[0])),
      only = held && !(gain > 0.01);
    if (held) gain = 1;
    if (!(gain > 0.01)) {
      L.tris = 0;
      return;
    }
    L.uni = [x, y, 1 / N, Math.min(gain, 1)];
    base = only ? cCalm : cWin;
    const cull = VC && !only && r.w && L.cull !== false;
    if (cull) VC.set(cam, r.w / r.h);
    const k = x + ',' + y + only;
    if (k === key && !cull) return;
    key = cull ? '' : k;
    list = [];
    L.tris = 0;
    for (const it of only ? posedList : items) {
      const { parts, spans } = it,
        box = cull ? it.box : null;
      if (!spans) {
        if ((!parts || hit(parts[0])) && (!box || VC.keeps(box, 0))) {
          list.push([it, null]);
          L.tris += (it.count / 3) * it.o.instCount;
        }
        continue;
      }
      const g = [];
      let n = 0;
      for (let i = 0; i < parts.length; i++) {
        if (!hit(parts[i]) || (box && !VC.keeps(box, i * 6))) continue;
        n++;
        const s = spans[i * 2],
          m = spans[i * 2 + 1];
        L.tris += (it.multi ? it.count : m) / 3;
        if (g.length && g[g.length - 2] + g[g.length - 1] === s) g[g.length - 1] += m;
        else g.push(s, m);
      }
      if (n) list.push([it, n === parts.length ? null : g]);
    }
    const sx = W / N,
      sy = H / N,
      ox = (W - 2 * x - N) / N,
      oy = (2 * y + N - H) / N;
    for (let i = 0; i < 4; i++) {
      const w = i === 3 ? 1 : 0;
      M[i * 4] = fit.M[i * 4] * sx + ox * w;
      M[i * 4 + 1] = fit.M[i * 4 + 1] * sy + oy * w;
    }
    d.queue.writeBuffer(ub, 0, M);
    d.queue.writeBuffer(ob, 0, new Int32Array([x, y, 0, 0]));
  };
  let gateAt = '';
  L.draw = (enc) => {
    if (!L.uni[3]) return;
    if (G && gateAt !== L.uni[0] + ',' + L.uni[1]) {
      gateAt = L.uni[0] + ',' + L.uni[1];
      G.follow(enc, [L.uni[0] / W, L.uni[1] / H, N / W, N / H], winGate);
    }
    const X = cur?.more;
    if (X) X.pose(enc, r.frameData[139]);
    const q = pass(enc, now, gWin, base);
    if (X) X.draw(q);
    for (const [it, g] of list) if (it.o.visible) draw(q, it, g);
    q.end();
  };
  L.held = actors;
  L.views = [now, rest];
  L.ready = true;
  L.MB = Math.round(bytes / 1e6);
  L.cpuMs = Math.round(performance.now() - t0);
  paceLive(r, L, () => (base === cWin ? 0 : cur ? 2 : 1));
}
