import * as K from './stream.js';

export const PAGE = { verts: 2730, idx: 3 * 4096 };

const buf = (b) =>
  !b
    ? new ArrayBuffer(0)
    : ArrayBuffer.isView(b)
      ? b.byteOffset || b.byteLength !== b.buffer.byteLength
        ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
        : b.buffer
      : b;

export function paginate(H, src, o = {}) {
  return lay(H, src, o, false);
}

export function paginateBare(H, src, o = {}) {
  return lay(H, src, o, true);
}

function lay(H, src, o, bare) {
  o = o || {};
  const U = H.u32 || new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
  const PV = o.verts || PAGE.verts,
    PI = o.idx || PAGE.idx,
    rootTris = o.rootTris ?? Math.max(256, H.sourceTriangles * 0.04);
  const L = K.paginate(H, {
    maxVerts: PV,
    maxIndices: PI,
    vertexBytes: 48,
    indexBytes: 4,
    rootTris,
    rootErr: o.rootErr,
    oversize: o.oversize ?? 'root',
    perCluster: [],
    copy: false,
  });
  const nv = H.nv,
    I = H.indices,
    order = L.H.order;
  const cpage = new Int32Array(H.count),
    coff = new Uint32Array(H.count);
  if (bare) {
    const pages = L.pages.map((p) => {
      let at = 0,
        level = 0;
      for (let c = p.first; c < p.first + p.count; c++) {
        const k = order[c];
        cpage[k] = p.id;
        coff[k] = at;
        if (!p.root && H.level[k] > level) level = H.level[k];
        at += U[k * 16 + 15];
      }
      return {
        v: null,
        x: null,
        i: new Uint32Array(p.in),
        nv: p.vn,
        root: p.root,
        deps: p.deps.filter((d) => d > 0),
        tris: p.tris,
        err: p.root ? Infinity : p.err,
        sphere: p.root ? null : p.sphere,
        level,
      };
    });
    return { pages, groupPage: L.groupPage, cpage, coff };
  }
  const sb = buf(src.v),
    eb = buf(H.v);
  const SV = new Uint32Array(sb),
    EV = new Uint32Array(eb),
    SF = new Float32Array(sb),
    EF = new Float32Array(eb);
  const local = new Int32Array(nv + (eb.byteLength >> 5));
  const amax = o.amax || 0.25;
  const pages = L.pages.map((p) => {
    const n = p.vn,
      V = new Uint32Array(n * 8),
      X = new ArrayBuffer(n * 16),
      XU = new Uint8Array(X),
      XS = new Int8Array(X),
      idx = new Uint32Array(p.in);
    const gv = L.verts.slice(p.v0, p.v0 + n),
      cl = order.slice(p.first, p.first + p.count);
    for (let k = 0; k < n; k++) {
      const v = L.verts[p.v0 + k],
        own = v < nv,
        j = own ? v : v - nv,
        W = own ? SV : EV,
        FF = own ? SF : EF,
        x = own ? src.x : H.x,
        an = own ? src.anchor : H.anchor;
      local[v] = k;
      for (let q = 0; q < 8; q++) V[k * 8 + q] = W[j * 8 + q];
      const b = k * 16;
      if (x) {
        XU[b] = x[j * 4];
        XU[b + 1] = x[j * 4 + 1];
        XU[b + 2] = x[j * 4 + 2];
        XU[b + 3] = x[j * 4 + 3];
      } else {
        XU[b] = 128;
        XU[b + 1] = 128;
        XU[b + 2] = 255;
      }
      if (o.lift && o.lift[v]) XU[b + 7] = o.lift[v];
      if (an)
        for (let q = 0; q < 3; q++)
          XS[b + 8 + q] = Math.max(-127, Math.min(127, Math.round(((an[j * 3 + q] - FF[j * 8 + q]) / amax) * 127)));
    }
    let at = 0,
      level = 0;
    for (let c = p.first; c < p.first + p.count; c++) {
      const k = order[c],
        f = U[k * 16 + 14],
        m = U[k * 16 + 15];
      cpage[k] = p.id;
      coff[k] = at;
      if (!p.root && H.level[k] > level) level = H.level[k];
      for (let e = f; e < f + m; e++) idx[at++] = local[I[e]];
    }
    return {
      v: V.buffer,
      x: X,
      i: idx,
      nv: n,
      root: p.root,
      deps: p.deps.filter((d) => d > 0),
      tris: p.tris,
      err: p.root ? Infinity : p.err,
      sphere: p.root ? null : p.sphere,
      level,
      gv,
      cl,
    };
  });
  return { pages, groupPage: L.groupPage, cpage, coff };
}

export function residency(groupPage, has, out) {
  out ||= new Uint8Array(groupPage.length);
  for (let g = 0; g < out.length; g++) out[g] = has[groupPage[g]] ? 1 : 0;
  return out;
}

export function makeStream(sets, io, o = {}) {
  o = o || {};
  for (const s of sets) if (s.pages.length && !s.pages[0].root) s.pages[0].root = true;
  const S = K.makeStream(sets, {
    slots: o.slots ?? 0,
    maxInstalls: o.perFrame ?? 64,
    delay: o.delay ?? 0,
    hysteresis: o.hysteresis,
    requests: true,
    keepIdle: o.keepIdle ?? true,
    install: (s, i, sl) => {
      io.install(s, i, sl.index);
      s.has[i] = 1;
      s.slot[i] = sl.index;
    },
    evict: (s, i, sl) => {
      s.has[i] = 0;
      s.slot[i] = -1;
      io.evict?.(s, i, sl.index);
    },
  });
  sets.forEach((s, si) => {
    s.si = si;
    s.slot = new Int32Array(s.pages.length).fill(-1);
    s.has = new Uint8Array(s.pages.length);
    s.has[0] = 1;
    s.res = S.residency(si);
  });
  const stats = S.stats;
  if (o.slots != null) stats.slots = o.slots;
  return {
    stats,
    begin() {
      S.begin();
    },
    want(s, g, pr) {
      S.want(s.si, g, pr);
    },
    end() {
      S.end();
    },
    ensure() {
      S.ensure();
    },
    kit: S,
  };
}

export const HOST = 'host1';
