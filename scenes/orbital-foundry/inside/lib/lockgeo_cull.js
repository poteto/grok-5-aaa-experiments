import * as __ci from './cut_in.js';

const NONE = 0xffffffff;
const MARK = /* wgsl */ `
@group(0) @binding(0) var vis: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> bits: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read> tab: array<vec4u>;
@compute @workgroup_size(8, 8) fn lg_mark(@builtin(global_invocation_id) g: vec3u) {
  let s = textureDimensions(vis); let p = g.xy * 2u; if (p.x >= s.x || p.y >= s.y) { return; }
  var last = vec2u(0u);
  for (var k = 0u; k < 4u; k++) {
    let q = min(p + vec2u(k & 1u, k >> 1u), s - 1u);
    let v = textureLoad(vis, vec2i(q), 0).xy;
    if (v.x == 0u || all(v == last)) { continue; } last = v;
    let i = v.x - 1u; if (i >= arrayLength(&tab)) { continue; }
    let e = tab[i]; let r = v.y - e.x; if (v.y < e.x || r >= e.y) { continue; }
    let b = e.z + r; let w = b >> 5u; let m = 1u << (b & 31u);
    if ((atomicLoad(&bits[w]) & m) == 0u) { atomicOr(&bits[w], m); }
  }
}`;
const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/*                                                            */
export function sweepOf(cam, t0, t1, n = 24) {
  let s = 0,
    p = null;
  for (let k = 0; k <= n; k++) {
    const c = cam(t0 + (t1 - t0) * Math.min(0.9995, k / n)),
      f = nrm(sub(c.target, c.position)),
      d = Math.max(0.05, len(sub(c.target, c.position))),
      ty = Math.tan((c.fovY * Math.PI) / 360);
    if (p)
      s +=
        ((Math.acos(Math.min(1, dot(f, p.f))) + len(sub(c.position, p.c.position)) / d + Math.abs(ty - p.ty)) * 540) /
        ty;
    p = { c, f, ty };
  }
  return s;
}

const TR = 11;
function basis(c) {
  let f = sub(c.target, c.position);
  f = len(f) < 1e-6 ? [0, 0, -1] : nrm(f);
  let up = c.up || [0, 1, 0];
  if (Math.abs(dot(f, nrm(up))) > 0.9995) up = Math.abs(f[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
  return { f, u: cross(nrm(cross(f, up)), f) };
}
/*                                                                                    */
export function trackOf(cam, t0, t1, rate = 30) {
  const n = Math.max(2, Math.ceil((t1 - t0) * rate)),
    a = new Float64Array((n + 1) * TR);
  for (let k = 0; k <= n; k++) {
    const c = cam(Math.min(t1 - 1e-4, t0 + ((t1 - t0) * k) / n)),
      b = basis(c),
      o = k * TR;
    a.set(
      [
        c.position[0],
        c.position[1],
        c.position[2],
        ...b.f,
        ...b.u,
        Math.tan((c.fovY * Math.PI) / 360),
        len(sub(c.target, c.position)),
      ],
      o,
    );
  }
  return { t0, t1, n, a };
}
/*                                                                                              */
export function onTrack(T, t, c) {
  const x = Math.min(T.n, Math.max(0, ((t - T.t0) / (T.t1 - T.t0)) * T.n)),
    k = Math.min(T.n - 1, Math.floor(x)),
    w = x - k,
    a = T.a,
    o = k * TR,
    p = o + TR;
  const ty = a[o + 9] + (a[p + 9] - a[o + 9]) * w;
  if (!(Math.abs(c.tanHalfY - ty) <= ty * 0.01 + Math.abs(a[p + 9] - a[o + 9]))) return false;
  const P = c.position,
    F = c.forward,
    U = c.up;
  let dp = 0,
    sp = 0,
    df = 0,
    sf = 0,
    du = 0,
    su = 0;
  for (let i = 0; i < 3; i++) {
    let d = a[p + i] - a[o + i],
      e = P[i] - (a[o + i] + d * w);
    dp += e * e;
    sp += d * d;
    d = a[p + 3 + i] - a[o + 3 + i];
    e = F[i] - (a[o + 3 + i] + d * w);
    df += e * e;
    sf += d * d;
    d = a[p + 6 + i] - a[o + 6 + i];
    e = U[i] - (a[o + 6 + i] + d * w);
    du += e * e;
    su += d * d;
  }
  const ang = ty * 0.008,
    pos = Math.max(0.05, a[o + 10]) * ang;
  return dp <= pos * pos + sp * 0.25 && df <= ang * ang + sf * 0.25 && du <= ang * ang * 4 + su * 0.25 && centred(c);
}
/*                                                                                           */
export function centred(c) {
  const m = c.viewProjNJ || c.viewProj;
  if (!m) return true;
  const R = c.right,
    U = c.up,
    F = c.forward,
    sy = 1 / c.tanHalfY,
    sx = sy / (c.aspect || 16 / 9),
    e = 0.01 * sy;
  for (let i = 0; i < 3; i++)
    if (!(
      Math.abs(m[i * 4] - R[i] * sx) <= e &&
      Math.abs(m[i * 4 + 1] - U[i] * sy) <= e &&
      Math.abs(m[i * 4 + 3] - F[i]) <= 0.01
    ))
      return false;
  return Math.abs(m[12]) < 1e-3 && Math.abs(m[13]) < 1e-3 && Math.abs(m[15]) < 1e-3;
}

const bit = (u, i) => (u[i >>> 5] >>> (i & 31)) & 1;
/*                                                                                                         */
export function widen(u, at, n, grow, out) {
  let next = 0;
  for (let i = 0; i < n; i++) {
    const t = at + i;
    if ((t & 31) === 0 && u[t >>> 5] === 0) {
      i += 31;
      continue;
    }
    if (!bit(u, t)) continue;
    const hi = Math.min(n, i + grow + 1);
    for (let j = Math.max(next, i - grow); j < hi; j++) out[j] = 1;
    if (hi > next) next = hi;
  }
  return out;
}
function hash(u) {
  let a = 0x811c9dc5 ^ u.length,
    b = 0x9e3779b9;
  for (let i = 0; i < u.length; i++) {
    const v = u[i];
    a = Math.imul(a ^ v, 0x01000193);
    b = (Math.imul(b + v, 0x85ebca6b) ^ (b >>> 13)) | 0;
  }
  return (a >>> 0) * 2097152 + ((b >>> 0) & 0x1fffff);
}
/*                                                                     */
export function indexLog(__w) {
  let segs = [],
    odd = 0,
    ver = 0,
    only = null,
    free = null;
  const cut = (at, end, h) => {
    const keep = [];
    for (const s of segs) {
      if (s.end <= at || s.at >= end) {
        keep.push(s);
        continue;
      }
      if (s.at < at) keep.push({ at: s.at, end: at, h: -++odd });
      if (s.end > end) keep.push({ at: end, end: s.end, h: -++odd });
    }
    keep.push({ at, end, h });
    keep.sort((x, y) => x.at - y.at);
    segs = keep;
    ver++;
  };
  const wanted = (at, end) => {
    if (!only) return true;
    for (let i = 0; i < only.length; i += 2) if (only[i] < end && only[i + 1] > at) return true;
    return false;
  };
  return {
    get ver() {
      return ver;
    },
    /*                                                                */
    limit(r) {
      only = r;
    },
    /*                                                                               */
    skip(r) {
      free = r;
    },
    write(at, u) {
      const end = at + u.length;
      if (!u.length) return;
      if (free) {
        let a = 0,
          b = free.length >> 1;
        while (a < b) {
          const m = (a + b) >> 1;
          if (free[m * 2 + 1] <= at) a = m + 1;
          else b = m;
        }
        if (a * 2 < free.length && free[a * 2] <= at && end <= free[a * 2 + 1]) return;
      }
      if (!wanted(at, end)) {
        if (segs.some((s) => s.at < end && s.end > at)) cut(at, end, -++odd);
        return;
      }
      const h = hash(u);
      if (__w) __w.write(at, u, h);
      for (const s of segs) if (s.at === at && s.end === end && s.h === h) return;
      cut(at, end, h);
    },
    lose(at, n) {
      if (__w) __w.lose();
      cut(at, at + n, -++odd);
    },
    sig(at, n) {
      let s = '';
      for (const g of segs) {
        if (g.at >= at + n) break;
        if (g.end > at) s += g.at + ':' + g.end + ':' + g.h + ';';
      }
      return s;
    },
  };
}
/*                                                  */
function lodSys() {
  const R = globalThis[Symbol.for('of.lodin')],
    s = R?.sys;
  if (!s || typeof s.frame !== 'function') return null;
  const ok =
    Array.isArray(s.hosts) &&
    s.hosts.every((h) => h && Number.isInteger(h.i0) && Number.isInteger(h.batch) && Array.isArray(h.units));
  return { R, s, odd: !ok };
}
/*                                                                                               */
function trust(o, names) {
  for (const k of names) {
    const f = o?.[k];
    if (typeof f !== 'function' || f.lg) continue;
    o[k] = function () {
      W.trust = true;
      try {
        return f.apply(this, arguments);
      } finally {
        W.trust = false;
      }
    };
    o[k].lg = true;
  }
}
/*                                                                        */
function lower(u, v) {
  let a = 0,
    b = u.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (u[m] < v) a = m + 1;
    else b = m;
  }
  return a;
}
const W = (globalThis[Symbol.for('of.lockgeo.idx')] ||= { buf: null, cfg: null, log: null, on: false, foreign: false });
function watchIndices() {
  if (W.on || typeof GPUQueue === 'undefined') return;
  W.on = true;
  const Q = GPUQueue.prototype,
    E = GPUCommandEncoder.prototype,
    D = GPUDevice.prototype,
    wr = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, at, n) {
    if (b === W.buf && W.buf)
      try {
        const v = ArrayBuffer.isView(data),
          k = v ? data.BYTES_PER_ELEMENT || 1 : 1,
          o = (at || 0) * k,
          l = n === undefined ? data.byteLength - o : n * k;
        const base = (v ? data.byteOffset : 0) + o,
          ab = v ? data.buffer : data;
        if (base % 4 || l % 4 || off % 4) W.log.lose(off >> 2, (l >> 2) + 1);
        else W.log.write(off >> 2, new Uint32Array(ab, base, l >> 2));
      } catch {
        W.log.lose(0, 2 ** 31);
      }
    return wr.apply(this, arguments);
  };
  const cb = E.copyBufferToBuffer,
    cl = E.clearBuffer,
    ct = E.copyTextureToBuffer,
    rq = E.resolveQuerySet;
  if (cb)
    E.copyBufferToBuffer = function (...a) {
      if (W.buf && (typeof a[1] === 'number' ? a[2] : a[1]) === W.buf) W.log.lose(0, 2 ** 31);
      return cb.apply(this, a);
    };
  if (cl)
    E.clearBuffer = function (...a) {
      if (W.buf && a[0] === W.buf) W.log.lose(0, 2 ** 31);
      return cl.apply(this, a);
    };
  if (ct)
    E.copyTextureToBuffer = function (...a) {
      if (W.buf && a[1]?.buffer === W.buf) W.log.lose(0, 2 ** 31);
      return ct.apply(this, a);
    };
  if (rq)
    E.resolveQuerySet = function (...a) {
      if (W.buf && a[3] === W.buf) W.log.lose(0, 2 ** 31);
      return rq.apply(this, a);
    };
  const cg = D.createBindGroup;
  D.createBindGroup = function (d) {
    if (W.buf && !W.foreign && !W.trust && d?.entries)
      try {
        let hit = false,
          mine = false;
        for (const e of d.entries) {
          const r = e?.resource;
          if (!r) continue;
          const b = r.buffer || r;
          if (b === W.buf) hit = true;
          else if (b === W.cfg || e?.binding === 30) mine = true;
        }
        if (hit && !mine) W.foreign = true;
      } catch {}
    return cg.call(this, d);
  };
}
/* 
                                                                                            
                                                                            
 */
export function createCull(M, st, opt = {}) {
  const { device } = M,
    BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const S = (st.cull = {
    on: false,
    active: false,
    state: 'idle',
    shots: {},
    ms: 0,
    frames: 0,
    full: 0,
    drawn: 0,
    total: 0,
    changed: 0,
    MB: 0,
  });
  let __geo = null;
  let lod = null,
    tick = 0,
    sets = [],
    log = null,
    buf = null,
    Q = null,
    aspect = 0,
    pipeP = null,
    lists = null,
    built = null;
  const pipe = () =>
    (pipeP ||= device.createComputePipelineAsync({
      label: 'lg_mark',
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: MARK, label: 'lg mark' }), entryPoint: 'lg_mark' },
    }));
  watchIndices();
  pipe().catch(() => {});
  const drop = () => {
    sets = [];
    if (lists) lists.destroy();
    lists = null;
    S.on = S.active = false;
    S.shots = {};
    S.MB = 0;
    built = null;
  };
  const draw = (pass, V) => {
    M.bind(pass, V);
    pass.setIndexBuffer(lists, 'uint32');
    let side = -1;
    const calls = V.calls;
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i],
        e = c.lg;
      if (e ? !e.count : !c.b.count) continue;
      if (c.side !== side) {
        side = c.side;
        pass.setPipeline(M.pipe(side));
      }
      if (e) pass.drawIndexed(e.count, 1, e.at, 0, c.first);
      else pass.draw(c.b.count, c.n, c.b.first, c.first);
    }
  };
  const runOf = (runs, b) => {
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i].b;
      if (b.first < r.first) break;
      if (b.first + b.count <= r.first + r.count) return runs[i];
    }
    return null;
  };
  const hostOf = (L, b) => {
    for (let i = 0; i < L.length; i++) {
      const h = L[i];
      if (b.first >= h.first && b.first < h.first + h.count) return h;
    }
    return null;
  };
  const variant = (B, b) => {
    if (B.ver === log.ver && B.first === b.first && B.count === b.count) return B.cur;
    B.ver = log.ver;
    B.first = b.first;
    B.count = b.count;
    B.cur = null;
    const sig = log.sig(b.first, b.count);
    for (const e of B.list)
      if (e.first === b.first && e.n === b.count && e.sig === sig) {
        B.cur = e;
        break;
      }
    return B.cur;
  };
  function moved(R, o, cam) {
    const F = M.frame(),
      x = F.u[o] * 4,
      an = M.anchor(),
      g = Math.max(1, Math.floor(((F.u[o + 2] !== NONE ? F.u[o + 2] * 4 : o) - x) / 24));
    const n = Math.min(g, 64),
      step = Math.max(1, Math.floor(g / n));
    const now = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const q = x + i * step * 24;
      now[i * 3] = F.f[q + 3] + an[0];
      now[i * 3 + 1] = F.f[q + 7] + an[1];
      now[i * 3 + 2] = F.f[q + 11] + an[2];
    }
    if (R.xf && R.xf.length === now.length) {
      const P = cam.position,
        k = 540 / cam.tanHalfY;
      for (let i = 0; i < n * 3; i += 3) {
        const d = Math.hypot(now[i] - R.xf[i], now[i + 1] - R.xf[i + 1], now[i + 2] - R.xf[i + 2]);
        if (!d) continue;
        const z = Math.max(0.1, Math.hypot(now[i] - P[0], now[i + 1] - P[1], now[i + 2] - P[2]));
        R.move = Math.max(R.move, (d / z) * k);
      }
    }
    R.xf = now;
  }
  function sample(enc, f) {
    const cam = f.camera;
    M.prepare(enc);
    const V0 = M.collect(cam.viewProjNJ || cam.viewProj, cam.position);
    if (Q.probe) {
      Q.tris = V0.tris;
      Q.n++;
      M.done();
      return;
    }
    const F = M.frame(),
      slots = F.u.length >> 2;
    if (!Q.tab || Q.tab.length < slots * 4) Q.tab = new Uint32Array(slots * 4);
    else Q.tab.fill(0);
    let top = 0;
    for (const c of V0.calls) {
      const b = c.b;
      if (!b.count || b.first % 3 || (M.own && !M.own(b))) continue;
      let R = Q.by.get(b);
      if (!R) Q.by.set(b, (R = { b, key: -1, vars: [], bad: false, kind: 0, move: 0, xf: null, seen: 0, max: 0 }));
      const s = M.slot(V0, c),
        o = s * 4,
        fl = F.u[o + 3],
        key = F.u[o + 5] * 65536 + (fl & 0xffff);
      if (R.key < 0) {
        R.key = key;
        R.kind = fl & 512 ? 2 : (fl & 255) !== 32 ? 1 : 0;
      }
      if (R.at !== Q.n) {
        R.at = Q.n;
        R.seen++;
      }
      R.max = Math.max(R.max, (b.count / 3) * c.n);
      if (c.n !== 1 || R.key !== key || F.u[o + 1] !== NONE) {
        R.bad = true;
        continue;
      }
      if (
        R.bad ||
        b.count / 3 < (opt.min ?? 1500) ||
        (R.kind === 2 && opt.deform === false) ||
        (R.kind !== 0 && !opt.movers)
      )
        continue;
      if (R.kind === 1) moved(R, o, cam);
      const sig = log.sig(b.first, b.count);
      let e = R.vars.find((v) => v.first === b.first && v.n === b.count && v.sig === sig);
      if (!e) {
        const nt = b.count / 3,
          words = Math.ceil(nt / 32);
        if (R.vars.length >= (opt.variants ?? 12) || Q.used + words > Q.cap) continue;
        e = { first: b.first, n: b.count, sig, w0: Q.used, words, hits: [0, 0] };
        Q.used += words;
        R.vars.push(e);
      }
      e.hits[Q.half]++;
      Q.tab[o] = b.first / 3;
      Q.tab[o + 1] = b.count / 3;
      Q.tab[o + 2] = e.w0 * 32;
      top = Math.max(top, o + 4);
    }
    Q.tris = Math.max(Q.tris, V0.tris);
    Q.n++;
    if (Q.tabB.size < Q.tab.byteLength) {
      Q.own.push(Q.tabB);
      Q.tabB = device.createBuffer({ size: Q.tab.byteLength, usage: BU.STORAGE | BU.COPY_DST });
      Q.g = null;
    }
    Q.g ||= Q.bits.map((bb) =>
      device.createBindGroup({
        layout: Q.pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: Q.vv },
          { binding: 1, resource: { buffer: bb } },
          { binding: 2, resource: { buffer: Q.tabB } },
        ],
      }),
    );
    if (top) device.queue.writeBuffer(Q.tabB, 0, Q.tab, 0, top);
    const vp = Float32Array.from(cam.viewProjNJ || cam.viewProj),
      k = (Q.k++ % 32) + 1,
      jx = ((halton(k, 2) - 0.5) * 2) / Q.w,
      jy = ((halton(k, 3) - 0.5) * 2) / Q.h;
    for (let c = 0; c < 4; c++) {
      vp[c * 4] = vp[c * 4] * 0.98 + vp[c * 4 + 3] * jx;
      vp[c * 4 + 1] = vp[c * 4 + 1] * 0.98 + vp[c * 4 + 3] * jy;
    }
    const V = M.collect(vp, cam.position);
    if (!opt.movers)
      V.calls = V.calls.filter((c) => {
        if (M.own && !M.own(c.b)) return false;
        const fl = F.u[M.slot(V, c) * 4 + 3];
        return !(fl & 512) && (fl & 255) === 32;
      });
    const p = enc.beginRenderPass(Q.desc);
    if (V.calls.length) M.draw(p, V);
    p.end();
    const m = enc.beginComputePass({ label: 'lg mark' });
    m.setPipeline(Q.pipe);
    m.setBindGroup(0, Q.g[Q.half]);
    m.dispatchWorkgroups(Math.ceil(Q.w / 16), Math.ceil(Q.h / 16));
    m.end();
    /*defer-in*/ if (lod?.rest.size && Q.n % 3 === 1) {
      const cs = V.calls
        .map((c) => (lod.rest.has(c.b.first) ? { ...c, b: { first: c.b.first, count: lod.rest.get(c.b.first) } } : c))
        .filter((c) => c.b.count);
      const p2 = enc.beginRenderPass(Q.desc);
      if (cs.length) M.draw(p2, { ...V, calls: cs });
      p2.end();
      const m2 = enc.beginComputePass({ label: 'lg mark' });
      m2.setPipeline(Q.pipe);
      m2.setBindGroup(0, Q.g[Q.half]);
      m2.dispatchWorkgroups(Math.ceil(Q.w / 16), Math.ceil(Q.h / 16));
      m2.end();
    } /*/defer-in*/
    M.done();
  }
  function choose(q, A, B) {
    const set = new Map(),
      parts = [],
      always = new Map();
    let kept = 0,
      total = 0,
      held = 0,
      at = 0,
      meshes = 0;
    for (const R of q.by.values()) {
      total += R.max;
      if (R.seen === q.n && !(lod && R.kind !== 0 && !opt.movers)) always.set(R.b, 0);
      if (R.bad || !R.vars.length) {
        kept += R.max;
        continue;
      }
      if (R.move > (opt.maxMove ?? 60)) {
        kept += R.max;
        held++;
        continue;
      }
      const list = [];
      let best = R.max,
        any = false;
      for (const e of R.vars) {
        const nt = e.n / 3,
          o = e.w0 * 32,
          hits = e.hits[0] + e.hits[1];
        if (hits < (opt.minHits ?? 6) || !e.hits[0] || !e.hits[1]) continue;
        let grow = R.kind === 2 ? (opt.growSoft ?? 12) : R.kind === 1 ? (opt.growMoving ?? 6) : (opt.grow ?? 3);
        const m = widen(A, o, nt, grow, new Uint8Array(nt));
        let miss = 0,
          hit = 0;
        for (let i = 0; i < nt; i++) {
          const t = o + i;
          if ((t & 31) === 0 && B[t >>> 5] === 0) {
            i += 31;
            continue;
          }
          if (bit(B, t)) {
            hit++;
            if (!m[i]) miss++;
          }
        }
        const share = miss / Math.max(1, hit);
        if (miss > 8 && share > (opt.hold ?? 0.03)) {
          held++;
          continue;
        }
        if (miss > 4 && share > (opt.widen ?? 0.005)) grow *= 3;
        const U = new Uint32Array(e.words);
        for (let i = 0; i < e.words; i++) U[i] = A[e.w0 + i] | B[e.w0 + i];
        m.fill(0);
        widen(U, 0, nt, grow, m);
        for (const [a, z] of lod?.at.get(e.first) || []) m.fill(1, a, z);
        let c = 0;
        for (let i = 0; i < nt; i++) c += m[i];
        if (c > nt * 0.8) continue;
        const idx = new Uint32Array(c * 3);
        let j = 0;
        for (let i = 0; i < nt; i++)
          if (m[i]) {
            const k = e.first + i * 3;
            idx[j++] = k;
            idx[j++] = k + 1;
            idx[j++] = k + 2;
          }
        let tri = null;
        if (lod && lod.at.has(e.first)) {
          tri = new Uint32Array(c);
          for (let i = 0; i < c; i++) tri[i] = idx[i * 3];
        }
        list.push({ first: e.first, n: e.n, sig: e.sig, at, count: c * 3, tri });
        parts.push(idx);
        at += c * 3;
        best = any ? Math.max(best, c) : c;
        any = true;
      }
      kept += best;
      if (list.length) {
        set.set(R.b, { b: R.b, key: R.key, list, ver: -1, first: -1, count: -1, cur: null });
        meshes++;
      }
    }
    return { set, always, parts, kept, total, held, size: at, meshes };
  }
  function __finish(done, E) {
    const size = done.reduce((a, d) => a + d.r.size, 0);
    if (done.length) {
      lists = device.createBuffer({
        label: 'lg seen lists',
        size: Math.max(16, size * 4),
        usage: BU.INDEX,
        mappedAtCreation: true,
      });
      const u = new Uint32Array(lists.getMappedRange()),
        ranges = [];
      let base = 0;
      for (const { s, r } of done) {
        let o = base;
        for (const p of r.parts) {
          u.set(p, o);
          o += p.length;
        }
        for (const B of r.set.values())
          for (const e of B.list) {
            e.at += base;
            let a = e.first;
            for (const [x, z] of (lod?.at.get(e.first) || []).slice().sort((p, q) => p[0] - q[0])) {
              if (e.first + x * 3 > a) ranges.push(a, e.first + x * 3);
              a = Math.max(a, e.first + z * 3);
            }
            if (e.first + e.n > a) ranges.push(a, e.first + e.n);
          }
        base += r.size;
        r.parts = null;
        const runs = [...r.set.values()].filter((B) => B.list.some((e) => e.tri)).sort((x, y) => x.b.first - y.b.first);
        sets[s.index] = { by: r.set, runs, always: r.always, track: trackOf(E.camAt, s.t0, s.t1) };
      }
      lists.unmap();
      log.limit(ranges);
      S.MB = +((size * 4) / 1048576).toFixed(1);
    }
  }
  const api = {
    opt,
    /*                                                                                            */
    commit(b, cfg, idx, pos, nV) {
      drop();
      __geo = idx ? __ci.watch(idx, pos, nV) : null;
      buf = W.buf = b;
      W.cfg = cfg;
      log = W.log = indexLog(__geo);
      W.foreign = false;
    },
    get enc() {
      return Q?.enc;
    },
    fits(w, h) {
      return !!built && Math.abs(built.aspect - w / h) < 0.005 && h <= built.h * 1.25;
    },
    sample,
    /*                                                                      */
    async build(E) {
      if (!buf) {
        S.state = 'no meshes';
        return;
      }
      if (api.fits(E.w, E.h)) return;
      drop();
      log.limit(null);
      log.skip(null);
      lod = lodSys();
      if (lod?.odd) {
        S.state = 'unknown LOD system';
        return;
      }
      if (lod) {
        lod.at = new Map();
        lod.list = [];
        /*defer-in*/ lod.rest = new Map();
        for (const h of lod.s.hosts) if (!h.soft && Number.isInteger(h.rest)) lod.rest.set(h.i0, h.rest); /*/defer-in*/
        for (const h of lod.s.hosts) {
          const b = !h.soft && M.batch?.(h.batch);
          if (!b || b.first !== h.i0) continue;
          lod.list.push(b);
          lod.at.set(
            b.first,
            h.units.filter((u) => u.gpu && u.bn).map((u) => [u.b0 / 3, (u.b0 + u.bn) / 3]),
          );
        }
        const fr = [];
        for (const [i0, L] of lod.at) for (const [a, z] of L) fr.push([i0 + a * 3, i0 + z * 3]);
        if (fr.length) log.skip(fr.sort((p, q) => p[0] - q[0]).flat());
        trust(lod.s, ['encode', 'draw']);
        trust(lod.s.lift, ['on']);
      }
      const t0 = performance.now(),
        own = [];
      try {
        aspect = E.w / E.h;
        built = { aspect, h: E.h };
        const maxSweep = opt.sweep ?? 2500,
          most = opt.shots ?? 4,
          least = opt.least ?? 100000;
        let cand = E.shots
          .map((s) => ({ ...s, sweep: sweepOf(E.camAt, s.t0, s.t1) }))
          .filter((s) => (opt.only ? opt.only.includes(s.id) : s.sweep <= maxSweep && s.id !== 'wide'))
          .sort((a, b) => a.sweep - b.sweep)
          .slice(0, most + 2);
        if (!cand.length) {
          S.state = 'no still shot';
          return;
        }
        const run = (t) => {
          const n = Q.n;
          Q.enc = device.createCommandEncoder();
          if (lod) {
            const fr = lod.s.frame,
              md = lod.R.mode;
            lod.s.frame = () => null;
            try {
              E.pose(t, E.camAt(t));
            } finally {
              lod.s.frame = fr;
              lod.R.mode = md;
            }
          } else E.pose(t, E.camAt(t));
          device.queue.submit([Q.enc.finish()]);
          if (Q.n === n) throw new Error('sample frame did not run');
        };
        for (const s of cand) {
          Q = { probe: true, n: 0, tris: 0 };
          run((s.t0 + s.t1) / 2);
          s.tris = Q.tris;
        }
        Q = null;
        cand = cand.filter((s) => s.tris > least * 2).slice(0, most);
        if (!cand.length) {
          S.state = 'nothing to gain';
          return;
        }
        const cap1 = opt.work ?? 3e8;
        let work = 0;
        for (const s of cand) {
          s.n = Math.max(
            24,
            Math.min(opt.max ?? 64, Math.round(Math.max((s.t1 - s.t0) * (opt.rate ?? 7), s.sweep / 16))),
          );
          work += s.n * s.tris;
        }
        const thin = Math.min(1, cap1 / work);
        work = 0;
        cand = cand.filter((s, i) => {
          s.n = Math.max(24, Math.round(s.n * thin));
          work += s.n * s.tris;
          return i < 2 || work <= cap1 * 1.3;
        });
        const __c = await __ci.open(E, M, lod, opt, __geo, trackOf),
          __s = __c?.take?.(cand, log);
        if (__s) {
          built.h = Math.max(E.h, __c.h);
          const done = [];
          cand.forEach((s, i) => {
            const q = __s[i],
              r = choose(q, q.A, q.B),
              use = r.meshes > 0 && r.total - r.kept > least;
            S.shots[s.id] = {
              active: use,
              triangles: Math.round(r.total),
              kept: Math.round(use ? r.kept : r.total),
              meshes: use ? r.meshes : 0,
              held: r.held,
              samples: q.n,
            };
            if (use) done.push({ s, r });
          });
          __finish(done, E);
          S.on = sets.some(Boolean);
          S.state = S.on ? 'on' : 'nothing to gain';
          return;
        }
        const P = await pipe(),
          sc = Math.min(opt.scale ?? 2, device.limits.maxTextureDimension2D / Math.max(E.w, E.h));
        const w = Math.round(E.w * sc),
          h = Math.round(E.h * sc);
        const vis = device.createTexture({
          label: 'lg seen',
          size: [w, h],
          format: 'rg32uint',
          usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
        });
        const z = device.createTexture({
          label: 'lg seen z',
          size: [w, h],
          format: 'depth32float',
          usage: TU.RENDER_ATTACHMENT,
        });
        const vv = vis.createView();
        const cap = Math.min(1 << 21, Math.ceil((Math.max(...cand.map((s) => s.tris)) * 4) / 32) + 4096);
        const bits = [0, 1].map(() =>
          device.createBuffer({ size: cap * 4, usage: BU.STORAGE | BU.COPY_SRC | BU.COPY_DST }),
        );
        const tabB = device.createBuffer({
          size: Math.max(1024, M.frame().u.byteLength),
          usage: BU.STORAGE | BU.COPY_DST,
        });
        own.push(vis, z, ...bits);
        const desc = {
          label: 'lg seen',
          colorAttachments: [{ view: vv, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
          depthStencilAttachment: {
            view: z.createView(),
            depthLoadOp: 'clear',
            depthClearValue: 0,
            depthStoreOp: 'discard',
          },
        };
        const done = [];
        let tb = tabB;
        for (const s of cand) {
          const q = (Q = {
            pipe: P,
            w,
            h,
            g: null,
            vv,
            bits,
            tabB: tb,
            own,
            cap,
            used: 0,
            desc,
            by: new Map(),
            k: 0,
            n: 0,
            tris: 0,
            half: 0,
            tab: null,
          });
          let enc = device.createCommandEncoder();
          for (const b of bits) enc.clearBuffer(b);
          device.queue.submit([enc.finish()]);
          const dur = s.t1 - s.t0,
            n = s.n;
          for (let i = 0; i < n; i++) {
            const t = s.t0 + Math.min(dur - 1 / 120, (dur * i) / (n - 1));
            q.half = i % 3 === 1 ? 1 : 0;
            run(t);
            if (i % 8 === 7) await device.queue.onSubmittedWorkDone();
          }
          tb = q.tabB;
          Q = null;
          const nb = Math.max(4, q.used * 4),
            rb = device.createBuffer({ size: nb * 2, usage: BU.MAP_READ | BU.COPY_DST });
          enc = device.createCommandEncoder();
          enc.copyBufferToBuffer(bits[0], 0, rb, 0, nb);
          enc.copyBufferToBuffer(bits[1], 0, rb, nb, nb);
          device.queue.submit([enc.finish()]);
          await rb.mapAsync(GPUMapMode.READ);
          const all = new Uint32Array(rb.getMappedRange().slice(0));
          rb.destroy();
          __c?.put?.(s, q, all.subarray(0, nb / 4), all.subarray(nb / 4));
          const r = choose(q, all.subarray(0, nb / 4), all.subarray(nb / 4));
          q.by = q.tab = q.g = null;
          const use = r.meshes > 0 && r.total - r.kept > least;
          S.shots[s.id] = {
            active: use,
            triangles: Math.round(r.total),
            kept: Math.round(use ? r.kept : r.total),
            meshes: use ? r.meshes : 0,
            held: r.held,
            samples: n,
          };
          if (use) done.push({ s, r });
        }
        own.push(tb);
        __finish(done, E);
        S.on = sets.some(Boolean);
        S.state = S.on ? 'on' : 'nothing to gain';
      } catch (e) {
        drop();
        S.state = 'failed: ' + String(e?.message || e).slice(0, 200);
        console.warn('lock geo: culling off: ' + S.state);
      } finally {
        Q = null;
        for (const o of own) o.destroy();
        S.ms = Math.round(performance.now() - t0);
      }
    },
    /*                                                          */
    apply(V, f) {
      const set = sets[f.shotIndex];
      S.active = false;
      if (!set || !st.on || st.skip?.cull) return V;
      if (W.foreign) {
        drop();
        S.state = 'indices written elsewhere';
        return V;
      }
      if (
        f.authored === false ||
        f.debugView ||
        Math.abs((f.camera.aspect || aspect) - aspect) > 0.01 ||
        f.height > built.h * 1.25 ||
        !onTrack(set.track, f.t, f.camera)
      ) {
        S.full++;
        return V;
      }
      const u = M.frame().u,
        calls = V.calls;
      let tris = 0,
        here = 0;
      const stamp = ++tick;
      const hosts = lod ? lod.list : null;
      for (let i = 0; i < calls.length; i++) {
        let b = calls[i].b;
        if (hosts && !M.own(b)) {
          b = hostOf(hosts, b);
          if (!b) continue;
        }
        const v = set.always.get(b);
        if (v !== undefined && v !== stamp && b.count) {
          set.always.set(b, stamp);
          here++;
        }
      }
      if (here < set.always.size) {
        S.full++;
        return V;
      }
      for (let i = 0; i < calls.length; i++) {
        const c = calls[i],
          b = c.b,
          B = set.by.get(b);
        if (!B && hosts && c.n === 1 && set.runs.length && !M.own(b)) {
          const H = runOf(set.runs, b);
          if (H) {
            const o = M.slot(V, c) * 4,
              e = u[o + 5] * 65536 + (u[o + 3] & 0xffff) === H.key ? variant(H, H.b) : null;
            if (e?.tri) {
              const a = lower(e.tri, b.first),
                z = lower(e.tri, b.first + b.count);
              c.lg = { at: e.at + a * 3, count: (z - a) * 3 };
              tris += z - a;
              continue;
            }
          }
        }
        if (B && c.n === 1) {
          const o = M.slot(V, c) * 4;
          if (u[o + 5] * 65536 + (u[o + 3] & 0xffff) === B.key) {
            const e = variant(B, b);
            if (e) {
              c.lg = e;
              tris += e.count / 3;
              continue;
            }
            S.changed++;
          }
        }
        tris += (b.count / 3) * c.n;
      }
      S.frames++;
      S.active = true;
      S.drawn = tris;
      S.total = V.tris;
      V.tris = tris;
      V.lg = draw;
      return V;
    },
    dispose() {
      drop();
      if (W.buf === buf) {
        W.buf = W.log = W.cfg = null;
      }
      buf = log = null;
    },
  };
  return api;
}
