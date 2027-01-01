const OFF = 'speedSeam2';
const keyOf = (k) => OFF + k[0].toUpperCase() + k.slice(1);
const offAt = (ctx, k) =>
  [OFF, k && keyOf(k)].some(
    (n) =>
      n &&
      (ctx?.engine?.off?.has(n) ||
        String(ctx?.options?.off || '')
          .split(',')
          .includes(n)),
  );
const liveOff = (E, k) => {
  const o = E?.off;
  return !!o && o.size > 0 && (o.has(OFF) || o.has(k));
};
const msg = (e) => String(e?.message || e).slice(0, 160);

function tap(obj, key, make) {
  const had = Object.prototype.hasOwnProperty.call(obj, key),
    prev = obj[key];
  const mine = make(prev);
  obj[key] = mine;
  return () => {
    if (obj[key] !== mine) return;
    if (had) obj[key] = prev;
    else delete obj[key];
  };
}
const undoAll = (L) => {
  while (L.length) L.pop()();
};
const wrapFn = (inner, outer) => {
  Object.assign(outer, inner);
  return outer;
};

const FOLDER = (() => {
  try {
    const m = decodeURIComponent(new URL(import.meta.url).pathname).match(/\/src\/modules\/(.+)\/[^/]*$/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
})();
const SEEN = (globalThis.__speedSeam2Seen ||= new WeakMap());
const nameOf = (s) =>
  String(s || '')
    .replace(/^speedSeam2/, '')
    .toLowerCase();
function status(E) {
  let t = SEEN.get(E);
  if (!t) SEEN.set(E, (t = new Map()));
  let r = t.get(FOLDER);
  if (!r) t.set(FOLDER, (r = { parts: {}, off: false }));
  globalThis.speedChecks = {
    ...globalThis.speedChecks,
    seam: (engine, e) => {
      if (nameOf(e?.saving) === 'exit') {
        const p = globalThis.__speedSeam2Exit?.state?.() || { on: false, note: 'not attached' };
        return { active: !!p.on, note: p.note };
      }
      const T = SEEN.get(engine) || new Map(),
        k = e?.liquid;
      const r =
        T.get(k) ??
        [...T].find(([f]) => k && (f.endsWith('/' + k) || String(k).endsWith('/' + f)))?.[1] ??
        (k == null && T.size === 1 ? [...T.values()][0] : null);
      if (!r) return { active: false, note: 'not loaded' };
      if (r.off || engine.off?.has(OFF)) return { active: false, note: 'switched off' };
      const one = (n) => {
        if (engine.off?.has(keyOf(n))) return { on: false, note: 'switched off' };
        const p = r.parts[n];
        return (typeof p === 'function' ? p() : p) || { on: false, note: 'not attached' };
      };
      const n = nameOf(e?.saving);
      if (n && ['mesh', 'bounds', 'sheets', 'wet', 'mist', 'haze', 'probe'].includes(n)) {
        const p = one(n);
        return { active: !!p.on, note: p.note };
      }
      const L = Object.keys(r.parts).map((q) => [q, one(q)]),
        on = L.filter(([, p]) => p.on);
      return {
        active: on.length > 0,
        note: (on.length ? on : L).map(([q, p]) => `${q}: ${p.note}`).join('; ') || 'nothing attached',
      };
    },
  };
  return r;
}

const EMPTY = () => [1e9, 1e9, -1e9, -1e9];
const C8 = new Float64Array(24);
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

function addBox(R, M, x0, y0, z0, x1, y1, z1) {
  const NEAR = 0.25;
  let behind = 0;
  for (let c = 0; c < 8; c++) {
    const x = c & 1 ? x1 : x0,
      y = c & 2 ? y1 : y0,
      z = c & 4 ? z1 : z0;
    const w = M[3] * x + M[7] * y + M[11] * z + M[15];
    C8[c * 3] = M[0] * x + M[4] * y + M[8] * z + M[12];
    C8[c * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
    C8[c * 3 + 2] = w;
    if (w < NEAR) behind++;
  }
  if (behind === 8) return;
  const put = (a, b, w) => {
    const u = (a / w) * 0.5 + 0.5,
      v = 0.5 - (b / w) * 0.5;
    if (u < R[0]) R[0] = u;
    if (v < R[1]) R[1] = v;
    if (u > R[2]) R[2] = u;
    if (v > R[3]) R[3] = v;
  };
  for (let c = 0; c < 24; c += 3) if (C8[c + 2] >= NEAR) put(C8[c], C8[c + 1], C8[c + 2]);
  if (behind)
    for (let i = 0; i < 24; i += 2) {
      const a = EDGES[i] * 3,
        b = EDGES[i + 1] * 3;
      if (C8[a + 2] < NEAR === C8[b + 2] < NEAR) continue;
      const t = (NEAR - C8[a + 2]) / (C8[b + 2] - C8[a + 2]);
      put(C8[a] + (C8[b] - C8[a]) * t, C8[a + 1] + (C8[b + 1] - C8[a + 1]) * t, NEAR);
    }
}

function toPx(R, w, h, g = 0) {
  if (!(R[2] >= R[0]) || !(R[3] >= R[1])) return null;
  const x0 = Math.max(0, Math.floor(R[0] * w) - g),
    y0 = Math.max(0, Math.floor(R[1] * h) - g);
  const x1 = Math.min(w, Math.ceil(R[2] * w) + g),
    y1 = Math.min(h, Math.ceil(R[3] * h) + g);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
const cutPx = (a, b) => {
  if (!a || !b) return null;
  const x0 = Math.max(a[0], b[0]),
    y0 = Math.max(a[1], b[1]),
    x1 = Math.min(a[0] + a[2], b[0] + b[2]),
    y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
};
const joinPx = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const x0 = Math.min(a[0], b[0]),
    y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
};
const xy = (o) =>
  !o ? [0, 0] : Array.isArray(o) || ArrayBuffer.isView(o) ? [o[0] || 0, o[1] || 0] : [o.x || 0, o.y || 0];
const wh = (s) => (Array.isArray(s) || ArrayBuffer.isView(s) ? [s[0], s[1] ?? 1] : [s.width, s.height ?? 1]);
const viewsOf = (fr, E) => fr?.frame?.views || E?.frame?.views || null;
const pct = (v) => Math.round(v * 100) + '%';

function recorder(dev) {
  const mem = new Map();
  const note = (b, off, data, o = 0, n) => {
    if (!b || !(b.usage & (GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX))) return;
    let m = mem.get(b);
    const T = data instanceof Float32Array ? Float32Array : data instanceof Uint32Array ? Uint32Array : null;
    if (!T || off % 4) {
      mem.set(b, null);
      return;
    }
    if (m === null) return;
    if (!m) mem.set(b, (m = { a: new T(b.size >> 2), v: 0 }));
    const len = n === undefined ? data.length - o : n;
    m.a.set(data.subarray(o, o + len), off >> 2);
    m.v++;
  };
  const during = (fn) => {
    const u = tap(
      dev.queue,
      'writeBuffer',
      (f) =>
        function (...a) {
          try {
            note(...a);
          } catch {
            mem.set(a[0], null);
          }
          return f.apply(this, a);
        },
    );
    try {
      return fn();
    } finally {
      u();
    }
  };
  return { mem, during };
}

function sdR(u, o, x, z, rad0) {
  const ex = (u[o + 2] - u[o]) / 2,
    ez = (u[o + 3] - u[o + 1]) / 2,
    rad = Math.min(rad0, ex, ez);
  const qx = Math.abs(x - u[o] - ex) - ex + rad,
    qz = Math.abs(z - u[o + 1] - ez) - ez + rad;
  return -(Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rad);
}
const coreD = (u, x, z) =>
  Math.min(Math.min(sdR(u, 0, x, z, u[17]), sdR(u, 40, x, z, u[17])) - u[12], sdR(u, 32, x, z, u[36]));
const KEYS = [0, 1, 2, 3, 12, 17, 18, 27, 32, 33, 34, 35, 36, 40, 41, 42, 43];

function seaScale(S, ctx, views) {
  const L = S.sea?.look || {},
    ws = +ctx?.options?.waveScale > 0 ? Math.min(2, +ctx.options.waveScale) : 1;
  let k = ws * Math.max(1, Math.min(4, +L.crestK || 1), Math.min(4, (+L.surge || 0) / 0.7));
  if (views?.ev9) k += Math.max(0, views.ev9[3] - 1) * 0.1;
  if (views?.ev12) k *= Math.max(1, 0.7 + 0.25 * views.ev12[2]);
  return Number.isFinite(k) ? Math.ceil(k * 4) / 4 : 4;
}

function makeMesh(S, ctx, rec, spec) {
  const dev = ctx.device,
    E = ctx.engine;
  const cache = new Map(),
    dist = new Map();
  const X = { kept: [1, 1], gen: 0 };
  const key = new Float64Array(KEYS.length + 1).fill(NaN);
  const drop = () => {
    X.free();
    dist.clear();
  };
  X.ready = () => {
    const u = S.uf;
    if (S.curMode !== 3 || !u || !(u[15] > 2.5) || !(u[7] > 0)) return false;
    const sc = seaScale(S, ctx, viewsOf(E.currentFrame, E));
    let same = key[KEYS.length] === sc;
    for (let i = 0; same && i < KEYS.length; i++) same = key[i] === u[KEYS[i]];
    if (!same) {
      drop();
      for (let i = 0; i < KEYS.length; i++) key[i] = u[KEYS[i]];
      key[KEYS.length] = sc;
      X.sc = sc;
      X.gen++;
    }
    return true;
  };
  X.get = (vb, ib, first, n, back) => {
    const V = rec.mem.get(vb),
      I = rec.mem.get(ib);
    if (
      !V ||
      !I ||
      !(V.a instanceof Float32Array) ||
      !(I.a instanceof Uint32Array) ||
      n % 3 ||
      first + n > I.a.length ||
      n <= 0
    )
      return null;
    const u = S.uf;
    const back0 = back ? Math.floor(((1 - Math.min(1, u[7])) * 30) / 6) * 6 : 0;
    const id = ((first * 4e6 + n) * 8 + Math.min(7, back0 / 6)) * 2 + (back ? 1 : 0);
    let per = cache.get(ib);
    if (!per) cache.set(ib, (per = { map: new Map() }));
    let c = per.map.get(id);
    if (c && c.v === I.v && c.vb === vb) return c;
    let D = dist.get(vb);
    const P = V.a,
      nv = P.length >> 1;
    if (!D) {
      D = new Float32Array(nv);
      for (let i = 0; i < nv; i++) D[i] = coreD(u, P[i * 2], P[i * 2 + 1]);
      dist.set(vb, D);
    }
    const slack = Math.abs(u[18]) + 6 * X.sc,
      edge = -u[27];
    const out = new Uint32Array(n);
    let m = 0;
    const A = I.a;
    for (let t = first; t < first + n; t += 3) {
      const a = A[t],
        b = A[t + 1],
        d = A[t + 2];
      if (a >= nv || b >= nv || d >= nv) return null;
      const ax = P[a * 2],
        az = P[a * 2 + 1],
        bx = P[b * 2],
        bz = P[b * 2 + 1],
        dx = P[d * 2],
        dz = P[d * 2 + 1];
      const lx = Math.min(ax, bx, dx),
        hx = Math.max(ax, bx, dx),
        lz = Math.min(az, bz, dz),
        hz = Math.max(az, bz, dz);
      const half = 0.5 * Math.hypot(hx - lx, hz - lz);
      if (back) {
        if (Math.max(D[a], D[b], D[d]) + half - back0 < edge - spec.back - slack) continue;
      } else if (Math.min(D[a], D[b], D[d]) - half > edge + slack) continue;
      out[m++] = a;
      out[m++] = b;
      out[m++] = d;
    }
    if (c?.ib) c.ib.destroy();
    c = { v: I.v, vb, n: m, of: n, ib: null };
    if (m > 0 && m < n) {
      c.ib = dev.createBuffer({
        label: 'seamTrim',
        size: m * 4,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      });
      dev.queue.writeBuffer(c.ib, 0, out, 0, m);
    }
    per.map.set(id, c);
    X.kept[back ? 1 : 0] = m / n;
    return c;
  };
  X.free = () => {
    for (const p of cache.values()) for (const c of p.map.values()) c.ib?.destroy();
    cache.clear();
  };
  X.hook = (p, back) => {
    let vb = null,
      ib = null,
      mine = false;
    const setI = p.setIndexBuffer;
    const undo = [
      tap(
        p,
        'setVertexBuffer',
        (f) =>
          function (i, b, ...a) {
            if (i === 0) vb = a[0] ? null : b;
            return f.call(this, i, b, ...a);
          },
      ),
      tap(
        p,
        'setIndexBuffer',
        (f) =>
          function (b, fmt, ...a) {
            ib = fmt === 'uint32' && !a[0] && rec.mem.has(b) ? b : null;
            mine = false;
            return f.call(this, b, fmt, ...a);
          },
      ),
      tap(
        p,
        'drawIndexed',
        (f) =>
          function (n, inst, first, base, l) {
            if (ib && vb && (inst ?? 1) === 1 && !base && !l) {
              let c = null;
              try {
                c = X.get(vb, ib, first || 0, n, back);
              } catch {
                c = null;
              }
              if (c && c.n < c.of) {
                if (!c.n) return;
                setI.call(p, c.ib, 'uint32');
                mine = true;
                return f.call(this, c.n, 1, 0);
              }
            }
            if (mine) {
              setI.call(p, ib, 'uint32');
              mine = false;
            }
            return f.apply(this, arguments);
          },
      ),
    ];
    return undo;
  };
  return X;
}

function seaSpan(S, sc) {
  let lo = -12 * sc,
    hi = 24 * sc;
  const c = S.cur;
  if (c && c.length) {
    let a = 1e9,
      b = -1e9;
    for (let i = 0; i < c.length; i += 4) {
      const v = c[i];
      if (v < a) a = v;
      if (v > b) b = v;
    }
    if (a - 6 < lo) lo = a - 6;
    if (b + 10 > hi) hi = b + 10;
  }
  return [lo, hi];
}

function coreBox(u, grow) {
  const g = grow - u[12];
  const x0 = Math.max(u[0] - g, u[40] - g, u[32] - grow),
    z0 = Math.max(u[1] - g, u[41] - g, u[33] - grow);
  const x1 = Math.min(u[2] + g, u[42] + g, u[34] + grow),
    z1 = Math.min(u[3] + g, u[43] + g, u[35] + grow);
  return [x0, z0, x1, z1];
}

function coreStrips(u, grow) {
  const b = coreBox(u, grow),
    out = [];
  if (!(b[2] > b[0] && b[3] > b[1])) return out;
  const N = 8,
    Q = 32,
    dz = (b[3] - b[1]) / N,
    dx = (b[2] - b[0]) / Q,
    pad = Math.hypot(dx, dz) / 2;
  for (let k = 0; k < N; k++) {
    const z = b[1] + (k + 0.5) * dz;
    let i0 = -1,
      i1 = -1;
    for (let i = 0; i < Q; i++)
      if (coreD(u, b[0] + (i + 0.5) * dx, z) + pad >= -grow) {
        if (i0 < 0) i0 = i;
        i1 = i;
      }
    if (i0 >= 0) out.push(b[0] + i0 * dx, z - dz / 2, b[0] + (i1 + 1) * dx, z + dz / 2);
  }
  return out;
}

const sheetNow = { r: undefined };

function wrapFade(S, ctx, F, X, spec, st) {
  const E = ctx.engine,
    run = F.run;
  const KM = keyOf('mesh'),
    KB = keyOf('bounds');
  const stat = { cover: 1, back: 1 },
    strips = { of: -1, list: [] };
  S.speedSeam2 = { mesh: X, bounds: stat };
  if (spec.bounds)
    st.parts.bounds = () => ({
      on: true,
      note: `backdrop covers ${pct(stat.back)} and mix ${pct(stat.cover)} of their rectangle`,
    });
  F.run = wrapFn(run, function (draw, enc, fr, e, ...rest) {
    const trim = !!spec.mesh && !liveOff(E, KM),
      bound = !!spec.bounds && !liveOff(E, KB);
    const G = e || E,
      M = viewsOf(fr, G)?.viewProj;
    if ((!trim && !bound) || !enc || !X.ready()) return run.call(this, draw, enc, fr, e, ...rest);
    const W = G.width,
      H = G.height,
      T = G.targets;
    let known = bound && !!M && !S.cfg?.debug && !!T && !!G.views;
    let B = null,
      inside = false,
      phase = 0,
      R0 = null,
      mixR = null;
    const inner = [];
    if (known) {
      if (strips.of !== X.gen) {
        strips.of = X.gen;
        strips.list = coreStrips(S.uf, S.uf[27] + spec.back + Math.abs(S.uf[18]) + 3);
      }
      const [y0, y1] = seaSpan(S, X.sc),
        R = EMPTY(),
        L = strips.list;
      for (let i = 0; i < L.length; i += 4) addBox(R, M, L[i], y0, L[i + 1], L[i + 2], y1, L[i + 3]);
      B = toPx(R, W, H, 8);
    }
    const undo = [],
      copy0 = enc.copyTextureToTexture;
    const rectOf = (s, t, size) => {
      const o = xy(s.origin),
        q = xy(t.origin),
        w = wh(size);
      return o[0] === q[0] && o[1] === q[1] ? [o[0], o[1], w[0], w[1]] : null;
    };
    const copyCut = (s, t, size, r) => {
      const a = rectOf(s, t, size);
      if (!a) return copy0.call(enc, s, t, size);
      const c = cutPx(a, r);
      if (c)
        copy0.call(enc, { texture: s.texture, origin: [c[0], c[1]] }, { texture: t.texture, origin: [c[0], c[1]] }, [
          c[2],
          c[3],
        ]);
    };
    const bodyR = () => {
      const m = S.hooked,
        u = m?.uf;
      if (!spec.body || !m || !u || m.state?.active !== true) return undefined;
      const x0 = u[28],
        y0 = u[29],
        x1 = u[30],
        y1 = u[31];
      if (!(x0 >= -1.01 && y0 >= -1.01 && x1 <= 1.01 && y1 <= 1.01 && x1 >= x0 && y1 >= y0)) return undefined;
      return toPx([x0 * 0.5 + 0.5, 0.5 - y1 * 0.5, x1 * 0.5 + 0.5, 0.5 - y0 * 0.5], W, H, 8);
    };
    if (known) {
      undo.push(
        tap(
          enc,
          'copyTextureToTexture',
          (f) =>
            function (s, t, size, ...a) {
              if (inside || !known || a.length || !s?.texture || !t?.texture || s.texture !== T.color)
                return f.apply(this, arguments);
              if (phase === 0 && t.texture === F.tex?.preC) {
                R0 = rectOf(s, t, size);
                return f.apply(this, arguments);
              }
              if (t.texture === T.colorCopy && spec.copies) {
                if (phase === 1) return copyCut(s, t, size, B);
                if (phase === 2) return copyCut(s, t, size, mixR);
              }
              return f.apply(this, arguments);
            },
        ),
      );
    }
    undo.push(
      tap(
        enc,
        'beginRenderPass',
        (f) =>
          function (d, ...a) {
            if (inside) {
              const p = f.call(this, d, ...a);
              if (known) {
                let toScene = d?.depthStencilAttachment?.view === G.views.depth;
                for (const q of d?.colorAttachments || []) if (q && q.view === G.views.color) toScene = true;
                if (toScene) {
                  const rec = { r: null, label: String(d.label || ''), sr: sheetNow.r };
                  inner.push(rec);
                  const sc = p.setScissorRect;
                  p.setScissorRect = function (x, y, w, h) {
                    rec.r = joinPx(rec.r, [x, y, w, h]);
                    return sc.call(this, x, y, w, h);
                  };
                }
              }
              return p;
            }
            const label = d?.label;
            const p = f.call(this, d, ...a);
            if (label === (spec.pass || 'seamBack')) {
              phase = 1;
              if (trim) X.hook(p, true);
              const tw = F.tex?.backC?.width,
                th = F.tex?.backC?.height;
              if (known && tw && th) {
                const sc = tw === W && th === H ? 1 : typeof F.scale === 'function' ? +F.scale() : 0;
                if (sc > 0.2 && sc <= 1) {
                  const g = sc < 1 ? 4 : 0;
                  const r =
                    B &&
                    cutPx(
                      [
                        Math.floor(B[0] * sc) - g,
                        Math.floor(B[1] * sc) - g,
                        Math.ceil(B[2] * sc) + 2 * g + 1,
                        Math.ceil(B[3] * sc) + 2 * g + 1,
                      ],
                      [0, 0, tw, th],
                    );
                  const setS = p.setScissorRect,
                    di = p.drawIndexed;
                  let none = false;
                  p.setScissorRect = function (x, y, w, h) {
                    const c = cutPx([x, y, w, h], r);
                    none = !c;
                    stat.back = c ? (c[2] * c[3]) / Math.max(1, w * h) : 0;
                    return c ? setS.call(this, c[0], c[1], c[2], c[3]) : setS.call(this, x, y, w, h);
                  };
                  p.drawIndexed = function (...args) {
                    if (!none) return di.apply(this, args);
                  };
                }
              }
              return p;
            }
            if (!known) return p;
            let r;
            if (label === 'seamUnder' && phase === 1) r = B;
            else if (label === 'seamFade' && phase === 2) r = mixR;
            else {
              known = false;
              return p;
            }
            const setS = p.setScissorRect,
              dr = p.draw;
            let none = false;
            p.setScissorRect = function (x, y, w, h) {
              const c = cutPx([x, y, w, h], r);
              if (!c) {
                none = true;
                return;
              }
              return setS.call(this, c[0], c[1], c[2], c[3]);
            };
            p.draw = function (...args) {
              if (!none) return dr.apply(this, args);
            };
            return p;
          },
      ),
    );
    const body = (...x) => {
      inside = true;
      try {
        return draw(...x);
      } finally {
        inside = false;
        phase = 2;
        if (known) {
          let L = null;
          for (const q of inner) {
            const r =
              q.sr !== undefined
                ? q.r
                  ? cutPx(q.r, q.sr)
                  : q.sr
                : q.r
                  ? q.r
                  : /Surface$/.test(q.label)
                    ? bodyR()
                    : undefined;
            if (r === undefined) {
              known = false;
              break;
            }
            L = joinPx(L, r);
          }
          if (known) {
            mixR = joinPx(B, L);
            if (R0) {
              const c = cutPx(R0, mixR);
              stat.cover = c ? (c[2] * c[3]) / (R0[2] * R0[3]) : 0;
            }
          }
        }
      }
    };
    try {
      return run.call(this, body, enc, fr, e, ...rest);
    } finally {
      undoAll(undo);
    }
  });
}

function sheetBoxes(S, h, data) {
  const ns = S.ns,
    A = S.attr,
    F = h.frames,
    BLK = 12,
    k = h.qs / BLK,
    out = [];
  const slot = new Map();
  for (let f = 0; f < F; f++) {
    slot.clear();
    const b = [];
    for (let i = 0, o = f * ns * 4, q = f * h.count * 4; i < ns; i++, o += 4, q += 4) {
      if (!A[o]) continue;
      const x = data[q],
        y = data[q + 1],
        z = data[q + 2];
      const id = ((x * k) | 0) + 1024 * (((y * k) | 0) + 1024 * ((z * k) | 0));
      let j = slot.get(id);
      if (j === undefined) {
        slot.set(id, b.length);
        b.push(x, y, z, x, y, z);
        continue;
      }
      if (x < b[j]) b[j] = x;
      else if (x > b[j + 3]) b[j + 3] = x;
      if (y < b[j + 1]) b[j + 1] = y;
      else if (y > b[j + 4]) b[j + 4] = y;
      if (z < b[j + 2]) b[j + 2] = z;
      else if (z > b[j + 5]) b[j + 5] = z;
    }
    out.push(Float32Array.from(b, (v, i) => h.lo[i % 3] + v * h.qs));
  }
  return out;
}

function growPx(r, gx, gy, w, h) {
  if (!r) return null;
  const x0 = Math.max(0, r[0] - gx),
    y0 = Math.max(0, r[1] - gy),
    x1 = Math.min(w, r[0] + r[2] + gx),
    y1 = Math.min(h, r[1] + r[3] + gy);
  return [x0, y0, x1 - x0, y1 - y0];
}

function limit(p, r) {
  const setS = p.setScissorRect,
    dr = p.draw;
  let none = !r;
  if (r) setS.call(p, r[0], r[1], r[2], r[3]);
  p.setScissorRect = function (x, y, w, h) {
    const c = cutPx([x, y, w, h], r);
    none = !c;
    if (c) return setS.call(this, c[0], c[1], c[2], c[3]);
  };
  p.draw = function (...a) {
    if (!none) return dr.apply(this, a);
  };
}

function attachSheets(sh, spec, st) {
  const m = sh.m,
    S = sh.S,
    h = m?.h,
    E = m?.ctx?.engine;
  if (
    !E ||
    !S ||
    !h ||
    !(S.ns > 0) ||
    !(h.qs > 0) ||
    !h.lo ||
    !(h.frames > 1) ||
    !(m.data instanceof Uint16Array) ||
    !(S.attr instanceof Uint8Array) ||
    S.attr.length < S.ns * h.frames * 4 ||
    m.data.length < h.count * h.frames * 4 ||
    S.ns > h.count ||
    S.cap
  )
    return { on: false, note: 'sheet data not recognised' };
  const boxes = sheetBoxes(S, h, m.data),
    K = keyOf('sheets');
  const X = (sh.speedSeam2 = { cover: 1, rect: null, pad: 0 });
  const draw = sh.draw;
  sh.draw = wrapFn(draw, function (enc, fr, engine, f, ...rest) {
    const M = viewsOf(fr, engine)?.viewProj,
      L = this.look || {};
    if (!M || !enc || liveOff(E, K) || L.debug > 0 || !(f >= 0) || f + 1 >= boxes.length)
      return draw.call(this, enc, fr, engine, f, ...rest);
    const size = Math.max(+L.size || 1.6, +L.runSize || 1) * Math.max(1, +L.boilR || 1, +L.pourW || 1);
    const splash = L.splashUp > 0 ? 0.4 + 3.5 * 2 * Math.sqrt((3 * L.splashUp) / 9.81) : 0;
    const r =
      X.pad || Math.max(5, 6 * (h.spacing || 0.4) * size + 2, splash + 1) * Math.max(1, Math.sqrt(+L.spread || 1));
    const dn = (m.room?.[0] ?? 5) + 1,
      up = (m.room?.[1] ?? 3) + 1;
    const R = EMPTY();
    for (let g = f; g <= f + 1; g++) {
      const b = boxes[g];
      for (let i = 0; i < b.length; i += 6)
        addBox(R, M, b[i] - r, b[i + 1] - r - dn, b[i + 2] - r, b[i + 3] + r, b[i + 4] + r + up, b[i + 5] + r);
    }
    const W = engine.width,
      H = engine.height,
      C = toPx(R, W, H, 8);
    X.rect = C;
    X.cover = C ? (C[2] * C[3]) / (W * H) : 0;
    if (X.cover > 0.97) return draw.call(this, enc, fr, engine, f, ...rest);
    const near = 24,
      far = 32;
    const undo = tap(
      enc,
      'beginRenderPass',
      (b) =>
        function (d, ...a) {
          const p = b.call(this, d, ...a);
          const v = d?.colorAttachments?.[0]?.view,
            i = sh.v ? sh.v.indexOf(v) : -1;
          if (d?.label === 'lsSheetComp') limit(p, C);
          else if (i >= 3) {
            const t = sh.tex[i],
              w = t.width,
              hh = t.height,
              s = w / W;
            const c = C && toPx([C[0] / W, C[1] / H, (C[0] + C[2]) / W, (C[1] + C[3]) / H], w, hh, 0);
            const n = Math.ceil(near * s) + 2,
              q = Math.ceil(far * s);
            limit(p, i < 5 ? growPx(c, n, n + q, w, hh) : i < 7 ? growPx(c, n, n, w, hh) : growPx(c, 3, 3, w, hh));
          }
          return p;
        },
    );
    const was = sheetNow.r;
    sheetNow.r = C;
    try {
      return draw.call(this, enc, fr, engine, f, ...rest);
    } finally {
      sheetNow.r = was;
      undo();
    }
  });
  return () => ({ on: true, note: `sheet passes cover ${pct(X.cover)} of the frame` });
}

function attachWet(m, ctx, D) {
  const g = m.m,
    E = ctx.engine,
    K = keyOf('wet');
  if (!g || !D || !(g.nx > 0) || !(g.nz > 0) || D.length < g.nx * g.nz * 4 || !(g.cell > 0))
    return { on: false, note: 'wet grid not recognised' };
  const N = 16,
    boxes = [];
  for (let k0 = 0; k0 < g.nz; k0 += N)
    for (let i0 = 0; i0 < g.nx; i0 += N) {
      let top = -1e9,
        any = false;
      for (let k = Math.max(0, k0 - 2); k < Math.min(g.nz, k0 + N + 2); k++)
        for (let i = Math.max(0, i0 - 2); i < Math.min(g.nx, i0 + N + 2); i++) {
          const o = (i + k * g.nx) * 4;
          if (D[o + 1] > 0.01) any = true;
          top = Math.max(top, Math.min(D[o + 3] + 1.7, Math.max(D[o + 2], -20) + 2.6));
        }
      if (any && top > g.sea)
        boxes.push(
          g.x0 + i0 * g.cell - 1,
          g.sea - 0.5,
          g.z0 + k0 * g.cell - 1,
          g.x0 + Math.min(g.nx, i0 + N) * g.cell + 1,
          top + 0.5,
          g.z0 + Math.min(g.nz, k0 + N) * g.cell + 1,
        );
    }
  const X = (m.speedSeam2 = { cover: 1 });
  X.draw = function (draw, enc, fr, engine, ...rest) {
    const M = viewsOf(fr, engine)?.viewProj;
    if (!M || !enc || !engine?.targets || liveOff(E, K)) return draw.call(this, enc, fr, engine, ...rest);
    let C;
    const get = () => {
      if (C !== undefined) return C;
      const R = EMPTY();
      for (let i = 0; i < boxes.length; i += 6)
        addBox(R, M, boxes[i], boxes[i + 1], boxes[i + 2], boxes[i + 3], boxes[i + 4], boxes[i + 5]);
      C = toPx(R, engine.width, engine.height, 6);
      X.cover = C ? (C[2] * C[3]) / (engine.width * engine.height) : 0;
      return C;
    };
    const undo = [
      tap(
        enc,
        'beginRenderPass',
        (b) =>
          function (d, ...a) {
            const p = b.call(this, d, ...a);
            if (d?.colorAttachments?.[0]?.view === engine.views.color) limit(p, get());
            return p;
          },
      ),
    ];
    try {
      return draw.call(this, enc, fr, engine, ...rest);
    } finally {
      undoAll(undo);
    }
  };
  return () => ({ on: true, note: `wet pass covers ${pct(X.cover)} of the frame` });
}

function attachMist(m, ctx) {
  const E = ctx.engine,
    K = keyOf('mist'),
    d = m.d,
    h = m.m;
  if (!d?.D || !h || !m.uf || !m.uu || m.uf.length < 32 || typeof m.front !== 'function' || d.D.length < h.nd * 8)
    return { on: false, note: 'mist not recognised' };
  const X = (m.speedSeam2 = { cover: 1, rect: undefined });
  const D = d.D;
  const drops = (R, M) => {
    const u = m.uf,
      i0 = m.uu[20],
      i1 = Math.min(h.nd, m.uu[21]),
      L = m.look,
      t = u[8],
      sea = u[10];
    const sp = 1.2 * (+L.dspread || 0) + 0.6,
      life = (+L.dlife || 0) * 1.4,
      wx = u[12],
      wz = u[14];
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    let gm = 0;
    const put = (x, y, z) => {
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (z < b[2]) b[2] = z;
      if (x > b[3]) b[3] = x;
      if (y > b[4]) b[4] = y;
      if (z > b[5]) b[5] = z;
    };
    for (let i = i0; i < i1; i++) {
      const o = i * 8,
        age = Math.min(life, Math.max(0, t - D[o + 3]));
      const x = D[o],
        y = D[o + 1],
        z = D[o + 2],
        vx = D[o + 4],
        vy = D[o + 5],
        vz = D[o + 6];
      const q = Math.min(1, Math.max(0, (y - sea) / 28)),
        prof = 0.35 + 0.95 * q * q * (3 - 2 * q);
      put(x, y, z);
      for (let s = 0; s < 2; s++) {
        const vt = D[o + 7] * (s ? 1.2 : 0.8),
          tau = vt / 9.81;
        if (!(tau > 0)) return false;
        const e = tau * (1 - Math.exp(-age / tau)),
          ix = wx * prof,
          iz = wz * prof;
        put(x + ix * age + (vx - ix) * e, Math.max(sea, y - vt * age + (vy + vt) * e), z + iz * age + (vz - iz) * e);
        put(x, Math.max(y, y + Math.max(0, vy) * Math.min(e, tau)), z);
      }
      const g = sp * (Math.min(age, (D[o + 7] * 1.2) / 9.81) + age * 0.5);
      if (g > gm) gm = g;
    }
    if (b[3] < b[0]) return true;
    const g = gm + 2.5 + 0.2 * (+L.dsize || 1);
    addBox(R, M, b[0] - g, Math.max(sea - 2, b[1] - g), b[2] - g, b[3] + g, b[4] + g, b[5] + g);
    return true;
  };
  const front = m.front;
  X.draw = function (draw, enc, fr, engine, ...rest) {
    X.rect = undefined;
    const M = viewsOf(fr, engine)?.viewProj;
    if (!M || !enc || !engine?.views || liveOff(E, K)) return draw.call(this, enc, fr, engine, ...rest);
    const R = EMPTY();
    let n = 0,
      ok = true,
      cur = null;
    const undo = tap(
      enc,
      'beginRenderPass',
      (b) =>
        function (desc, ...a) {
          const p = b.call(this, desc, ...a),
            v = desc?.colorAttachments?.[0]?.view;
          n++;
          if (n <= 2 && m.v && v === m.v[n - 1]) {
            const dr = p.draw,
              k = n;
            p.draw = function (...args) {
              if (k === 1) {
                const u = m.uf;
                addBox(R, M, u[24], u[25], u[26], u[28], u[29], u[30]);
              } else if (!drops(R, M)) ok = false;
              return dr.apply(this, args);
            };
          } else if (n === 3 && v === engine.views.color && ok) {
            cur = toPx(R, engine.width, engine.height, 12);
            X.rect = cur;
            X.cover = cur ? (cur[2] * cur[3]) / (engine.width * engine.height) : 0;
            limit(p, cur);
          }
          return p;
        },
    );
    try {
      return draw.call(this, enc, fr, engine, ...rest);
    } finally {
      undo();
    }
  };
  m.front = wrapFn(front, function (enc, engine, ...rest) {
    if (X.rect === undefined || !m.live || !enc || liveOff(E, K)) return front.call(this, enc, engine, ...rest);
    const undo = tap(
      enc,
      'beginRenderPass',
      (b) =>
        function (desc, ...a) {
          const p = b.call(this, desc, ...a);
          if (desc?.colorAttachments?.[0]?.view === engine.views.color) limit(p, X.rect);
          return p;
        },
    );
    try {
      return front.call(this, enc, engine, ...rest);
    } finally {
      undo();
    }
  });
  return () => ({ on: true, note: `mist composite covers ${pct(X.cover)} of the frame` });
}

const HZ_TILE = 8;
function hzClose(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) return k;
  }
  return -1;
}
function hzSource(src) {
  const code = src.replace(/\/\/[^\n]*/g, '');
  const sq = (s) => s.replace(/\s+/g, '');
  const fm = /@fragment\s+fn\s+fs\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)\s*\{/.exec(code);
  const vm =
    /@vertex\s+fn\s+vs\(\s*@builtin\(vertex_index\)\s*(\w+)\s*:\s*u32\s*,\s*@builtin\(instance_index\)\s*(\w+)\s*:\s*u32\s*\)\s*->\s*(\w+)\s*\{/.exec(
      code,
    );
  if (!fm || !vm || fm[2] !== vm[3]) return null;
  const fe = hzClose(code, fm.index + fm[0].length - 1),
    ve = hzClose(code, vm.index + vm[0].length - 1);
  if (fe < 0 || ve < 0 || ve > fm.index) return null;
  const fb = sq(code.slice(fm.index + fm[0].length, fe));
  const want = sq(`let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = linearDepth(textureLoad(sceneDepthCopy, min(vec2i(i.pos.xy * u.W.w), vec2i(frame.resolution.xy) - 1), 0));
  let vis = saturate((d - i.q.z + i.q.w * 0.5) / (i.q.w * 1.5));
  let w = (1.0 - r2) * (1.0 - r2) * 1.9 * i.c.w * vis;
  return O(vec4f(i.c.rgb * w, w), vec4f(i.f * w, 0.0, w));`);
  if (fb !== want) return null;
  const c = sq(code);
  if (
    !c.includes(
      sq(
        'struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) f: vec2f };',
      ),
    ) ||
    !c.includes(sq('struct O { @location(0) a: vec4f, @location(1) b: vec4f };'))
  )
    return null;
  if (!c.includes(sq('fn quad(vi: u32) -> vec2f { return vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0; }')))
    return null;
  if (
    (code.match(/@group\(2\)/g) || []).length !== 2 ||
    !/@group\(2\) @binding\(0\) var<uniform> u:/.test(code) ||
    !/@group\(2\) @binding\(1\) var<storage, read>/.test(code)
  )
    return null;
  const vb = code.slice(vm.index + vm[0].length, ve);
  if (!/o\.pos=vec4f\(2,2,2,1\);/.test(sq(vb)) || (vb.match(/o\.pos\s*=/g) || []).length !== 2) return null;
  const head = code
    .slice(0, vm.index)
    .replace(/@builtin\(position\)\s*|@location\(\d\)\s*|@interpolate\(flat\)\s*/g, '');
  const T = HZ_TILE;
  const common = `
struct HZ { n: u32, w: u32, h: u32, words: u32, tx: u32, ty: u32, p0: u32, p1: u32 };
struct HS { a: vec4f, b: vec4f, c: vec4f, col: vec4f, f: vec4f };`;
  const setup =
    head +
    `fn hzV(${vm[1]}: u32, ${vm[2]}: u32) -> ${vm[3]} {${vb}}\n` +
    common +
    `
@group(2) @binding(2) var<uniform> hz: HZ;
@group(2) @binding(3) var<storage, read_write> HS_: array<HS>;
@group(2) @binding(4) var<storage, read_write> HB: array<atomic<u32>>;
fn hzPx(p: vec4f) -> vec3f { return vec3f((p.x * 0.5 + p.w * 0.5) * f32(hz.w), (p.w * 0.5 - p.y * 0.5) * f32(hz.h), p.w); }
@compute @workgroup_size(64) fn setup(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= hz.n) { return; }
  let v0 = hzV(0u, i);
  if (all(v0.pos == vec4f(2.0, 2.0, 2.0, 1.0))) { return; }
  let v1 = hzV(1u, i); let v2 = hzV(2u, i); let v3 = hzV(3u, i);
  let p0 = hzPx(v0.pos); let p1 = hzPx(v1.pos); let p2 = hzPx(v2.pos); let p3 = hzPx(v3.pos);
  let X = (p1 - p0) * 0.5; let Y = (p2 - p0) * 0.5; let C = (p1 + p2) * 0.5;
  //
  let r0 = cross(Y, C); let r1 = cross(C, X); let r2 = cross(X, Y);
  let det = dot(X, r0);
  if (abs(det) < 1e-20 || v0.c.w == 0.0) { return; }
  let k = 1.0 / det;
  var lo = vec2f(1e9); var hi = vec2f(-1e9);
  let P = array<vec3f, 4>(p0, p1, p2, p3);
  var front = true;
  for (var j = 0; j < 4; j++) { if (P[j].z <= 1e-3) { front = false; } else { let s = P[j].xy / P[j].z; lo = min(lo, s); hi = max(hi, s); } }
  if (!front) { lo = vec2f(0.0); hi = vec2f(f32(hz.w), f32(hz.h)); }
  if (hi.x < 0.0 || hi.y < 0.0 || lo.x > f32(hz.w) || lo.y > f32(hz.h)) { return; }
  let s = 1.0 / max(abs(r2.z * k), 1e-12);
  var o: HS;
  o.a = vec4f(r0 * k * s, v0.q.z); o.b = vec4f(r1 * k * s, v0.q.w); o.c = vec4f(r2 * k * s, 0.0); o.col = v0.c; o.f = vec4f(v0.f, 0.0, 0.0);
  HS_[i] = o;
  let t0 = vec2u(clamp(floor(lo / ${T}.0), vec2f(0.0), vec2f(f32(hz.tx - 1u), f32(hz.ty - 1u))));
  let t1 = vec2u(clamp(floor(hi / ${T}.0), vec2f(0.0), vec2f(f32(hz.tx - 1u), f32(hz.ty - 1u))));
  let wd = i >> 5u; let bit = 1u << (i & 31u);
  for (var y = t0.y; y <= t1.y; y++) { for (var x = t0.x; x <= t1.x; x++) {
    if (front) {
      let ctr = vec3f((vec2f(f32(x), f32(y)) + 0.5) * ${T}.0, 1.0); let iw = 1.0 / dot(o.c.xyz, ctr);
      let q = vec2f(dot(o.a.xyz, ctr), dot(o.b.xyz, ctr)) * iw;
      let e = (abs(vec2f(o.a.x, o.b.x) - q * o.c.x) + abs(vec2f(o.a.y, o.b.y) - q * o.c.y)) * abs(iw) * ${T * 0.6};
      let dd = max(abs(q) - e, vec2f(0.0)); if (dot(dd, dd) > 1.05) { continue; }
    }
    atomicOr(&HB[(y * hz.tx + x) * hz.words + wd], bit); } }
}`;
  const gather =
    common +
    `
@group(2) @binding(0) var<uniform> hz: HZ;
@group(2) @binding(1) var<storage, read> HS_: array<HS>;
@group(2) @binding(2) var<storage, read> HB: array<u32>;
@group(2) @binding(3) var<storage, read_write> HO: array<vec4f>;
@group(2) @binding(4) var<uniform> hk: vec4f;
//
fn hzT4(v: vec4f) -> vec4f { return select(bitcast<vec4f>(bitcast<vec4u>(v) & vec4u(0xffffe000u)), trunc(v * 16777216.0) / 16777216.0, abs(v) < vec4f(6.103515625e-5)); }
fn hzT2(v: vec2f) -> vec2f { return select(bitcast<vec2f>(bitcast<vec2u>(v) & vec2u(0xffffe000u)), trunc(v * 16777216.0) / 16777216.0, abs(v) < vec2f(6.103515625e-5)); }
@compute @workgroup_size(${T / 2}, ${T}) fn gather(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) g: vec3u) {
  let p0 = vec2u(id.x * 2u, id.y); if (p0.x >= hz.w || p0.y >= hz.h) { return; }
  let f0 = vec3f(vec2f(p0) + 0.5, 1.0);
  let lim = vec2i(frame.resolution.xy) - 1;
  let d = vec2f(linearDepth(textureLoad(sceneDepthCopy, min(vec2i(f0.xy * hk.x), lim), 0)), linearDepth(textureLoad(sceneDepthCopy, min(vec2i((f0.xy + vec2f(1.0, 0.0)) * hk.x), lim), 0)));
  var A0 = vec4f(0.0); var B0 = vec2f(0.0); var A1 = vec4f(0.0); var B1 = vec2f(0.0);
  let base = (g.y * hz.tx + g.x) * hz.words;
  let nw = (hz.n + 31u) >> 5u;
  for (var k = 0u; k < nw; k++) {
    var bits = HB[base + k];
    while (bits != 0u) {
      let i = k * 32u + firstTrailingBit(bits); bits &= bits - 1u;
      let a = HS_[i].a; let b = HS_[i].b;
      let vis = clamp((d - a.w + b.w * 0.5) / (b.w * 1.5), vec2f(0.0), vec2f(1.0));
      if (max(vis.x, vis.y) <= 0.0) { continue; }
      let c = HS_[i].c.xyz;
      let n0 = vec3f(dot(a.xyz, f0), dot(b.xyz, f0), dot(c, f0)); let n1 = n0 + vec3f(a.x, b.x, c.x);
      let q0 = n0.xy / n0.z; let q1 = n1.xy / n1.z;
      let r = vec2f(select(2.0, dot(q0, q0), n0.z > 0.0), select(2.0, dot(q1, q1), n1.z > 0.0));
      if (min(r.x, r.y) >= 1.0) { continue; }
      let col = HS_[i].col; let ff = HS_[i].f.xy;
      let h = max(1.0 - r, vec2f(0.0)); let w = h * h * 1.9 * col.w * vis;
      if (r.x < 1.0 && vis.x > 0.0) { A0 = hzT4(A0 + vec4f(col.rgb * w.x, w.x)); B0 = hzT2(B0 + ff * w.x); }
      if (r.y < 1.0 && vis.y > 0.0) { A1 = hzT4(A1 + vec4f(col.rgb * w.y, w.y)); B1 = hzT2(B1 + ff * w.y); }
    }
  }
  let o = (p0.y * hz.w + p0.x) * 2u;
  HO[o] = A0; HO[o + 1u] = vec4f(B0, 0.0, A0.w);
  if (p0.x + 1u < hz.w) { HO[o + 2u] = A1; HO[o + 3u] = vec4f(B1, 0.0, A1.w); }
}`;
  const out =
    common +
    `
@group(2) @binding(0) var<uniform> hz: HZ;
@group(2) @binding(1) var<storage, read> HO: array<vec4f>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> O { let p = vec2u(fc.xy); let o = (p.y * hz.w + p.x) * 2u; return O(HO[o], HO[o + 1u]); }`;
  return { setup, gather, out };
}

async function makeHaze(m, ctx, src, cap) {
  const S = hzSource(src);
  if (!S) throw new Error('mist parcels not recognised');
  const dev = ctx.device,
    kit = m.kit,
    E = ctx.engine,
    B = GPUBufferUsage,
    C = GPUShaderStage.COMPUTE;
  const mod = (code, label, scene) =>
    dev.createShaderModule({
      label,
      code: ctx.lib.resolve((scene ? '// #include common\n// #include sceneinputs\n' : '') + code),
    });
  const lay = (kinds, vis) =>
    dev.createBindGroupLayout({
      entries: kinds.map((k, binding) => ({
        binding,
        visibility: vis,
        buffer: k === 'u' ? {} : { type: k === 'r' ? 'read-only-storage' : 'storage' },
      })),
    });
  const grp = (layout, L) =>
    dev.createBindGroup({ layout, entries: L.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const Ls = lay(['u', 'r', 'u', 'w', 'w'], C),
    Lg = lay(['u', 'r', 'r', 'w', 'u'], C),
    Lo = lay(['u', 'r'], GPUShaderStage.FRAGMENT);
  const pl = ctx.pipelineLayout(ctx.sceneInputLayout, Ls),
    pg = ctx.pipelineLayout(ctx.sceneInputLayout, Lg);
  const mo = mod(S.out, 'hazeOut', false),
    ms = mod(S.setup, 'hazeSetup', true),
    mg = mod(S.gather, 'hazeGather', true);
  for (const info of await Promise.all([mo, ms, mg].map((x) => x.getCompilationInfo()))) {
    const e = info.messages.find((x) => x.type === 'error');
    if (e) throw new Error(e.message);
  }
  const [ps, pgt, po] = await Promise.all([
    dev.createComputePipelineAsync({ label: 'hazeSetup', layout: pl, compute: { module: ms, entryPoint: 'setup' } }),
    dev.createComputePipelineAsync({ label: 'hazeGather', layout: pg, compute: { module: mg, entryPoint: 'gather' } }),
    dev.createRenderPipelineAsync({
      label: 'hazeOut',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, Lo),
      vertex: { module: mo, entryPoint: 'vs' },
      fragment: { module: mo, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
    }),
  ]);
  const words = Math.ceil(cap / 32);
  const ub = dev.createBuffer({ size: 32, usage: B.UNIFORM | B.COPY_DST }),
    kb = dev.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
  const sb = dev.createBuffer({ size: cap * 80, usage: B.STORAGE });
  const U = new Uint32Array(8),
    Kf = new Float32Array(4);
  let R = null;
  const free = () => {
    if (R) {
      R.bits.destroy();
      R.out.destroy();
      R = null;
    }
  };
  const X = {
    cap,
    free: () => {
      free();
      ub.destroy();
      kb.destroy();
      sb.destroy();
    },
  };
  X.draw = (rp, enc, views, n) => {
    const tex = m.tex?.[m.v?.indexOf(views[0]) ?? -1];
    if (!tex || n > cap || n <= 0 || tex.width * tex.height > 4e5) return false;
    if (!R || R.tex !== tex) {
      free();
      const w = tex.width,
        h = tex.height,
        tx = Math.ceil(w / HZ_TILE),
        ty = Math.ceil(h / HZ_TILE);
      const bits = dev.createBuffer({ size: tx * ty * words * 4, usage: B.STORAGE | B.COPY_DST }),
        out = dev.createBuffer({ size: w * h * 32, usage: B.STORAGE });
      R = {
        tex,
        w,
        h,
        tx,
        ty,
        bits,
        out,
        gs: grp(Ls, [m.ub, m.nodes, ub, sb, bits]),
        gg: grp(Lg, [ub, sb, bits, out, kb]),
        go: grp(Lo, [ub, out]),
      };
    }
    U.set([n, R.w, R.h, words, R.tx, R.ty, 0, 0]);
    Kf[0] = m.uf[35];
    dev.queue.writeBuffer(ub, 0, U);
    dev.queue.writeBuffer(kb, 0, Kf);
    enc.clearBuffer(R.bits);
    const p = enc.beginComputePass({ label: 'hazeSum' });
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, E.sceneInputBG);
    p.setPipeline(ps);
    p.setBindGroup(2, R.gs);
    p.dispatchWorkgroups(Math.ceil(n / 64));
    p.setPipeline(pgt);
    p.setBindGroup(2, R.gg);
    p.dispatchWorkgroups(R.tx, R.ty);
    p.end();
    const q = rp(enc, views, true);
    q.setPipeline(po);
    q.setBindGroup(2, R.go);
    q.draw(3);
    q.end();
    return true;
  };
  return X;
}

async function attachHaze(m, ctx, spec, src) {
  const E = ctx.engine,
    K = keyOf('haze'),
    kit = m.kit;
  if (
    !kit ||
    typeof kit.renderPass !== 'function' ||
    !m[spec.pipe] ||
    !m.ub ||
    !m.nodes ||
    !m.uf ||
    !(m.m?.[spec.count] > 0) ||
    typeof src !== 'string'
  )
    return { on: false, note: 'mist parcels not recognised' };
  const vendor = String(E.adapter?.info?.vendor || ctx.device.adapterInfo?.vendor || '');
  if (!/apple/i.test(vendor)) return { on: false, note: 'kept for Apple GPUs, whose blending it follows' };
  const X = await makeHaze(m, ctx, src, m.m[spec.count] * 2);
  let n0 = 0;
  const draw = m.drawVolume;
  m.drawVolume = wrapFn(draw, function (enc, fr, engine, ...rest) {
    const v = m.v?.[spec.at];
    if (!v || !enc || liveOff(E, K)) return draw.call(this, enc, fr, engine, ...rest);
    const rp = kit.renderPass;
    kit.renderPass = (e, views, clear) => {
      if (views?.length !== 2 || views[0] !== m.v?.[spec.at] || clear === false) return rp(e, views, clear);
      let pipe = null,
        grp = null,
        n = -1,
        real = null;
      const held = [];
      const open = () => {
        real = rp(e, views, clear);
        for (const [k, a] of held) real[k](...a);
        return real;
      };
      const P = {
        setPipeline(p) {
          if (real) return real.setPipeline(p);
          held.push(['setPipeline', [p]]);
          if (p !== m[spec.pipe] || pipe) return void open();
          pipe = p;
        },
        setBindGroup(...a) {
          if (real) return real.setBindGroup(...a);
          held.push(['setBindGroup', a]);
          if (a[0] !== 2 || a[1] !== m[spec.group]) return void open();
          grp = a[1];
        },
        draw(...a) {
          if (real) return real.draw(...a);
          held.push(['draw', a]);
          if (!pipe || !grp || n >= 0 || a[0] !== 4 || a[2] || a[3]) return void open();
          n = a[1] ?? 1;
        },
        end() {
          if (!real && n > 0) {
            let ok = false;
            try {
              ok = X.draw(rp, e, views, n);
            } catch {
              ok = false;
            }
            if (ok) {
              n0 = n;
              return;
            }
          }
          (real || open()).end();
        },
      };
      for (const k of [
        'setScissorRect',
        'setViewport',
        'drawIndexed',
        'drawIndirect',
        'drawIndexedIndirect',
        'setVertexBuffer',
        'setIndexBuffer',
        'setBlendConstant',
        'setStencilReference',
        'executeBundles',
      ])
        P[k] = (...a) => (real || open())[k](...a);
      return P;
    };
    try {
      return draw.call(this, enc, fr, engine, ...rest);
    } finally {
      kit.renderPass = rp;
    }
  });
  if (typeof m.dispose === 'function') {
    const f = m.dispose;
    m.dispose = function (...a) {
      X.free();
      return f.apply(this, a);
    };
  }
  return () => ({ on: true, note: `${n0} mist parcels summed in compute` });
}

const PR = (globalThis.__speedSeam2Probe ||= { code: new WeakMap(), desc: new WeakMap(), devs: new WeakSet() });
function watchProbe(dev) {
  if (!dev || PR.devs.has(dev)) return;
  PR.devs.add(dev);
  const u = [
    tap(
      dev,
      'createShaderModule',
      (f) =>
        function (d, ...a) {
          const o = f.call(this, d, ...a);
          try {
            if (d?.label === 'seamProbe' && typeof d.code === 'string') PR.code.set(o, d.code);
          } catch {}
          return o;
        },
    ),
    tap(
      dev,
      'createComputePipelineAsync',
      (f) =>
        function (d, ...a) {
          const p = f.call(this, d, ...a);
          try {
            if (PR.code.has(d?.compute?.module) && p?.then) {
              p.then(
                (o) => {
                  if (o && typeof o === 'object') PR.desc.set(o, { d, j: null });
                },
                () => {},
              );
            }
          } catch {}
          return p;
        },
    ),
  ];
  PR.stop = () => {
    undoAll(u);
    PR.devs.delete(dev);
  };
}
function wideProbe(dev, d) {
  return null;
}
function wrapProbe(S, ctx, F, st) {
  const E = ctx.engine,
    K = keyOf('probe'),
    run = F.run;
  let L = null,
    of = null,
    asked = false;
  st.parts.probe = { on: false, note: 'waiting for the first frame' };
  F.run = wrapFn(run, function (draw, enc, ...rest) {
    if (!enc || liveOff(E, K) || (asked && !L)) return run.call(this, draw, enc, ...rest);
    const undo = tap(
      enc,
      'beginComputePass',
      (f) =>
        function (d, ...a) {
          const p = f.call(this, d, ...a);
          if (d?.label !== 'seamProbe') return p;
          const sp = p.setPipeline,
            dw = p.dispatchWorkgroups;
          let on = false;
          p.setPipeline = function (q) {
            if (!asked) {
              asked = true;
              of = q;
              let j = null;
              try {
                const c = PR.desc.get(q);
                if (c) {
                  c.j ||= wideProbe(ctx.device, c.d);
                  j = c.j;
                }
              } catch {}
              if (!j) st.parts.probe = { on: false, note: 'probe not recognised' };
              else {
                const prev = S.busy?.then ? S.busy : null;
                const done = Promise.all([
                  j.then(
                    (x) => {
                      L = x;
                      st.parts.probe = { on: true, note: 'probe spread over 36 workgroups' };
                    },
                    () => {
                      st.parts.probe = { on: false, note: 'compile failed' };
                    },
                  ),
                  prev,
                ])
                  .catch(() => {})
                  .then(() => {
                    if (S.busy === done) S.busy = null;
                  });
                S.busy = done;
              }
            }
            on = !!L && q === of;
            return sp.call(this, on ? L[0] : q);
          };
          p.dispatchWorkgroups = function (...n) {
            if (!on) return dw.apply(this, n);
            dw.call(this, 1);
            sp.call(this, L[1]);
            dw.call(this, 6, 6);
            sp.call(this, L[2]);
            dw.call(this, 1);
          };
          return p;
        },
    );
    try {
      return run.call(this, draw, enc, ...rest);
    } finally {
      undo();
    }
  });
}

function attachSeam(S, ctx, rec, spec, st) {
  const E = ctx.engine,
    sea = S.sea;
  const fail = (why) => {
    for (const k of ['mesh', 'bounds', 'probe']) if (spec[k]) st.parts[k] = { on: false, note: why };
  };
  if (S.ready === false || !S.fader || typeof S.fader.run !== 'function') return fail('no crossfade');
  if (!sea || !S.uf || S.uf.length < 44) return fail('seam not recognised');
  if (spec.mesh && (!S.pvb || !rec.mem.get(S.pvb) || !rec.mem.get(S.pib))) {
    st.parts.mesh = { on: false, note: 'patch mesh not recognised' };
    spec = { ...spec, mesh: false };
  }
  const X = makeMesh(S, ctx, rec, spec);
  if (spec.mesh)
    for (const k of ['patchRange', 'backMesh'])
      if (typeof S[k] === 'function') {
        const f = S[k];
        S[k] = function (...a) {
          return rec.during(() => f.apply(this, a));
        };
      }
  if (spec.mesh) {
    if (offAt(ctx, 'mesh')) st.parts.mesh = { on: false, note: 'switched off' };
    else {
      const KM = keyOf('mesh'),
        inner = sea.drawWater;
      sea.drawWater = wrapFn(inner, function (p, fr, ...r) {
        if (!(S.on > 0) || !p || liveOff(E, KM) || !X.ready()) return inner.call(this, p, fr, ...r);
        const undo = X.hook(p, false);
        try {
          return inner.call(this, p, fr, ...r);
        } finally {
          undoAll(undo);
        }
      });
      st.parts.mesh = () => ({
        on: true,
        note: `draws ${pct(X.kept[0])} of the patch in the main pass, ${pct(X.kept[1])} aside`,
      });
    }
  }
  const s2 = { ...spec, mesh: spec.mesh && !offAt(ctx, 'mesh'), bounds: spec.bounds && !offAt(ctx, 'bounds') };
  if (spec.bounds && !s2.bounds) st.parts.bounds = { on: false, note: 'switched off' };
  if (spec.probe) {
    if (offAt(ctx, 'probe')) st.parts.probe = { on: false, note: 'switched off' };
    else wrapProbe(S, ctx, S.fader, st);
  }
  if (s2.mesh || spec.bounds) wrapFade(S, ctx, S.fader, X, s2, st);
  if (typeof S.dispose === 'function') {
    const f = S.dispose;
    S.dispose = function (...a) {
      X.free();
      return f.apply(this, a);
    };
  }
}

export function install(Cls, spec, extra) {
  const P = Cls?.prototype;
  if (!P || typeof P.init !== 'function' || Object.hasOwn(P, '__speedSeam2')) return;
  Object.defineProperty(P, '__speedSeam2', { value: true });
  const init = P.init;
  if (spec.part === 'haze') {
    P.init = async function (ctx, ...r) {
      const out = await init.call(this, ctx, ...r);
      const E = ctx?.engine;
      if (!E) return out;
      const st = status(E);
      if (offAt(ctx)) {
        st.off = true;
        return out;
      }
      if (offAt(ctx, 'haze')) {
        st.parts.haze = { on: false, note: 'switched off' };
        return out;
      }
      try {
        st.parts.haze = await attachHaze(this, ctx, spec, extra);
      } catch (e) {
        st.parts.haze = { on: false, note: msg(e) };
      }
      return out;
    };
    return;
  }
  if (spec.part === 'sheets') {
    P.init = async function (...a) {
      const out = await init.apply(this, a);
      const ctx = this.m?.ctx,
        E = ctx?.engine;
      if (!E) return out;
      const st = status(E);
      if (offAt(ctx)) {
        st.off = true;
        return out;
      }
      if (offAt(ctx, 'sheets')) {
        st.parts.sheets = { on: false, note: 'switched off' };
        return out;
      }
      try {
        st.parts.sheets = attachSheets(this, spec, st);
      } catch (e) {
        st.parts.sheets = { on: false, note: msg(e) };
      }
      return out;
    };
    return;
  }
  if (spec.part === 'seam' && typeof P.buildPatch === 'function') {
    const bp = P.buildPatch;
    P.buildPatch = function (...a) {
      const dev = this.dev || this.ctx?.device;
      if (!dev || offAt(this.ctx)) return bp.apply(this, a);
      const rec = (this.__seam2Rec = recorder(dev));
      return rec.during(() => bp.apply(this, a));
    };
  }
  if (spec.part !== 'seam' && typeof P.drawVolume === 'function') {
    const dv = P.drawVolume;
    P.drawVolume = wrapFn(dv, function (...a) {
      const X = this.speedSeam2;
      return X?.draw ? X.draw.call(this, dv, ...a) : dv.apply(this, a);
    });
  }
  P.init = async function (ctx, ...r) {
    const E = ctx?.engine;
    let out,
      got = null;
    if (spec.part === 'wet' && ctx?.device && !offAt(ctx, 'wet')) {
      got = [];
      const stop = tap(
        ctx.device.queue,
        'writeBuffer',
        (f) =>
          function (b, off, data, ...a) {
            if (data instanceof Float32Array && !off && !a.length && data.length >= 1024 && got.length < 256)
              got.push(data);
            return f.call(this, b, off, data, ...a);
          },
      );
      try {
        out = await init.call(this, ctx, ...r);
      } finally {
        stop();
      }
    } else if (spec.probe && ctx?.device && !offAt(ctx, 'probe')) {
      watchProbe(ctx.device);
      try {
        out = await init.call(this, ctx, ...r);
      } finally {
        PR.stop?.();
      }
    } else out = await init.call(this, ctx, ...r);
    if (!E) return out;
    const st = status(E);
    if (offAt(ctx)) {
      st.off = true;
      return out;
    }
    try {
      if (spec.part === 'seam') {
        if (this.__seam2Rec) attachSeam(this, this.ctx || ctx, this.__seam2Rec, spec, st);
        else for (const k of ['mesh', 'bounds']) if (spec[k]) st.parts[k] = { on: false, note: 'no patch mesh' };
      } else if (offAt(ctx, spec.part)) st.parts[spec.part] = { on: false, note: 'switched off' };
      else if (spec.part === 'wet') {
        const n = this.m?.nx * this.m?.nz * 4,
          c = (got || []).filter((d) => d.length === n);
        st.parts.wet = attachWet(this, ctx, c.length === 1 ? c[0] : null);
      } else if (spec.part === 'mist') st.parts.mist = attachMist(this, ctx);
    } catch (e) {
      st.parts[spec.part] = { on: false, note: msg(e) };
      console.warn('[speedSeam2] skipped:', msg(e));
    }
    return out;
  };
}
