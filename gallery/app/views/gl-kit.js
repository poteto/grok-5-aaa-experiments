const apply = Reflect.apply;

export function bind(gl, native) {
  const G = {};
  for (const k in native) G[k] = native[k].bind(gl);
  return G;
}

const SAMPLERS = new Set([
  0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dca, 0x8dcb, 0x8dcc, 0x8dcf, 0x8dd2, 0x8dd3, 0x8dd4,
  0x8dd7,
]);
const TARGET = {
  0x8b5f: 0x806f,
  0x8dcb: 0x806f,
  0x8dd3: 0x806f,
  0x8b60: 0x8513,
  0x8dc5: 0x8513,
  0x8dcc: 0x8513,
  0x8dd4: 0x8513,
  0x8dc1: 0x8c1a,
  0x8dc4: 0x8c1a,
  0x8dcf: 0x8c1a,
  0x8dd7: 0x8c1a,
};
const BINDING = { 0x0de1: 0x8069, 0x806f: 0x806a, 0x8513: 0x8514, 0x8c1a: 0x8c1d };
const KIND = {
  0x1406: ['1f', 1],
  0x8b50: ['2f', 2],
  0x8b51: ['3f', 3],
  0x8b52: ['4f', 4],
  0x1404: ['1i', 1],
  0x8b53: ['2i', 2],
  0x8b54: ['3i', 3],
  0x8b55: ['4i', 4],
  0x8b56: ['1i', 1],
  0x8b57: ['2i', 2],
  0x8b58: ['3i', 3],
  0x8b59: ['4i', 4],
  0x1405: ['1ui', 1],
  0x8dc6: ['2ui', 2],
  0x8dc7: ['3ui', 3],
  0x8dc8: ['4ui', 4],
  0x8b5a: ['Matrix2f', 4],
  0x8b5b: ['Matrix3f', 9],
  0x8b5c: ['Matrix4f', 16],
  0x8b65: ['Matrix2x3f', 6],
  0x8b66: ['Matrix2x4f', 8],
  0x8b67: ['Matrix3x2f', 6],
  0x8b68: ['Matrix3x4f', 12],
  0x8b69: ['Matrix4x2f', 8],
  0x8b6a: ['Matrix4x3f', 12],
};
const SETTERS = [];
for (const n of [1, 2, 3, 4])
  for (const t of ['f', 'i', 'ui']) SETTERS.push(['uniform' + n + t, n, 0], ['uniform' + n + t + 'v', n, 1]);
for (const m of ['2', '3', '4', '2x3', '3x2', '2x4', '4x2', '3x4', '4x3'])
  SETTERS.push(['uniformMatrix' + m + 'fv', 0, 2]);

export function hooks(gl, proto) {
  const undo = [];
  const on = (name, make, obj = proto) => {
    const d = Object.getOwnPropertyDescriptor(obj, name);
    const orig = obj[name];
    if (typeof orig !== 'function') return;
    const inner = make(orig);
    let live = true;
    const fn = function () {
      return apply(live ? inner : orig, this, arguments);
    };
    if (d) Object.defineProperty(obj, name, { ...d, value: fn });
    else obj[name] = fn;
    undo.push(() => {
      live = false;
      if (obj[name] !== fn) return;
      if (d) Object.defineProperty(obj, name, d);
      else delete obj[name];
    });
  };
  return {
    on,
    off() {
      while (undo.length) undo.pop()();
    },
  };
}

export function link(G, vs, fs, attribs) {
  const mk = (t, s) => {
    const h = G.createShader(t);
    G.shaderSource(h, s);
    G.compileShader(h);
    return h;
  };
  const p = G.createProgram(),
    a = mk(0x8b31, vs),
    b = mk(0x8b30, fs);
  G.attachShader(p, a);
  G.attachShader(p, b);
  if (attribs) for (const [i, n] of attribs) G.bindAttribLocation(p, i, n);
  G.linkProgram(p);
  return { p, a, b, ok: null, log: '' };
}
export function done(G, ext, L) {
  return !ext || G.getProgramParameter(L.p, 0x91b1);
}
export function check(G, L) {
  if (L.ok !== null) return L.ok;
  L.ok = !!G.getProgramParameter(L.p, 0x8b82);
  if (!L.ok)
    L.log = (G.getShaderInfoLog(L.b) || '') + (G.getShaderInfoLog(L.a) || '') + (G.getProgramInfoLog(L.p) || '');
  G.deleteShader(L.a);
  G.deleteShader(L.b);
  if (!L.ok) {
    G.deleteProgram(L.p);
    L.p = null;
  }
  return L.ok;
}
export function drop(G, L) {
  if (!L || !L.p) return;
  if (L.ok === null) {
    G.deleteShader(L.a);
    G.deleteShader(L.b);
  }
  G.deleteProgram(L.p);
  L.p = null;
  L.ok = false;
}

export function reflect(G, p) {
  const U = new Map(),
    n = G.getProgramParameter(p, 0x8b86);
  for (let i = 0; i < n; i++) {
    const a = G.getActiveUniform(p, i);
    if (!a) continue;
    const loc = G.getUniformLocation(p, a.name);
    if (loc === null) continue;
    U.set(a.name.replace(/\[0\]$/, ''), {
      name: a.name.replace(/\[0\]$/, ''),
      full: a.name,
      type: a.type,
      size: a.size,
      loc,
    });
  }
  return U;
}

function read(G, p, u) {
  const K = KIND[u.type];
  if (!K) return null;
  const w = K[1],
    out = K[0].endsWith('ui')
      ? new Uint32Array(w * u.size)
      : K[0].endsWith('i')
        ? new Int32Array(w * u.size)
        : new Float32Array(w * u.size);
  for (let i = 0; i < u.size; i++) {
    const loc = i ? G.getUniformLocation(p, u.name + '[' + i + ']') : u.loc;
    const v = G.getUniform(p, loc);
    if (v === null || v === undefined) return null;
    if (w === 1) out[i] = +v;
    else for (let j = 0; j < w; j++) out[i * w + j] = +v[j];
  }
  return out;
}
function write(G, loc, type, v) {
  const K = KIND[type][0];
  if (K[0] === 'M') G['uniform' + K + 'v'](loc, false, v);
  else G['uniform' + K + 'v'](loc, v);
}

export function mirror(G) {
  const src = new Map();
  const byLoc = new Map();
  const wire = (L) => {
    const p = L.src.p;
    for (const m of L.smp) {
      const to = m.from.map((f, i) => {
        const t = L.tex[m.at + i];
        t[0] = G.getUniform(p, f);
        if (L.base < 0) t[2] = t[0];
        return t[2];
      });
      G.uniform1iv(m.loc, to);
    }
    for (const [i, j, n] of L.blk) {
      const at = G.getActiveUniformBlockParameter(p, j, 0x8a3f);
      G.uniformBlockBinding(L.p, i, n === 'FrameBlock' && L.slot >= 0 ? L.slot : at);
    }
  };
  const M = {
    source(p) {
      let s = src.get(p);
      if (!s) src.set(p, (s = { p, U: reflect(G, p), vals: new Map(), known: false, twins: [], attribs: null }));
      return s;
    },
    learn(s, U) {
      if (!U || typeof U.forEach !== 'function') return;
      let n = 0;
      U.forEach((u, name) => {
        if (u && u.loc && s.U.has(name)) {
          byLoc.set(u.loc, { s, name });
          n++;
        }
      });
      if (n) s.known = true;
    },
    has(p) {
      return src.get(p);
    },
    attach(s, L, base = -1, slot = -1) {
      const U = reflect(G, L.p),
        list = [],
        locs = [],
        own = {},
        tex = [],
        smp = [],
        blk = [];
      const prev = G.getParameter(0x8b8d);
      G.useProgram(L.p);
      let bad = false;
      for (const [name, u] of U) {
        if (name.startsWith('vw')) {
          own[name] = u.loc;
          continue;
        }
        const o = s.U.get(name);
        if (!o || o.type !== u.type) {
          bad = name;
          break;
        }
        if (SAMPLERS.has(u.type)) {
          const from = [];
          for (let i = 0; i < u.size; i++) from.push(i ? G.getUniformLocation(s.p, name + '[' + i + ']') : o.loc);
          smp.push({ loc: u.loc, from, at: tex.length });
          for (let i = 0; i < u.size; i++)
            tex.push([0, TARGET[u.type] || 0x0de1, base < 0 ? 0 : base + tex.length, name]);
          continue;
        }
        if (!KIND[u.type]) {
          bad = name;
          break;
        }
        let e = s.vals.get(name);
        if (!e) {
          const v = read(G, s.p, o);
          if (!v) {
            bad = name;
            break;
          }
          s.vals.set(name, (e = { u: o, v, to: [] }));
        }
        write(G, u.loc, u.type, e.v);
        e.to.push({ L, loc: u.loc });
        list.push(e);
        locs.push(u.loc);
      }
      const nb = G.getProgramParameter(L.p, 0x8a36);
      for (let i = 0; i < nb && !bad; i++) {
        const n = G.getActiveUniformBlockName(L.p, i),
          j = G.getUniformBlockIndex(s.p, n);
        if (j === 0xffffffff) {
          bad = n;
          break;
        }
        blk.push([i, j, n]);
      }
      if (!bad) {
        L.smp = smp;
        L.blk = blk;
        L.tex = tex;
        L.base = base;
        L.slot = slot;
        L.src = s;
        wire(L);
      }
      G.useProgram(prev);
      if (bad) {
        for (const e of list) e.to = e.to.filter((t) => t.L !== L);
        L.log = 'uniform ' + bad;
        return false;
      }
      L.own = own;
      L.list = list;
      L.locs = locs;
      L.sent = [];
      L.stale = new Set();
      L.wired = false;
      s.twins.push(L);
      return true;
    },
    attribs(s) {
      if (!s.attribs) {
        s.attribs = [];
        const n = G.getProgramParameter(s.p, 0x8b89);
        for (let i = 0; i < n; i++) {
          const a = G.getActiveAttrib(s.p, i);
          if (a && !a.name.startsWith('gl_')) {
            const l = G.getAttribLocation(s.p, a.name);
            if (l >= 0) s.attribs.push([l, a.name]);
          }
        }
      }
      return s.attribs;
    },
    detach(L) {
      if (!L.src) return;
      for (const e of L.list) e.to = e.to.filter((t) => t.L !== L);
      L.src.twins = L.src.twins.filter((t) => t !== L);
      L.src = null;
    },
    sync(L) {
      const s = L.src;
      if (!L.wired) {
        L.wired = true;
        wire(L);
      }
      if (!s.known || s.lost) {
        for (const e of L.list) {
          const v = read(G, s.p, e.u);
          if (v) {
            e.v = v;
            e.dirty = true;
            for (const t of e.to) t.L.stale.add(e);
          }
        }
        s.lost = false;
      }
      if (L.moved) {
        L.moved = false;
        for (let i = 0; i < L.list.length; i++) {
          write(G, L.locs[i], L.list[i].u.type, L.list[i].v);
          L.sent[i] = null;
        }
        L.stale.clear();
      }
      if (L.stale.size) {
        for (const e of L.stale) for (const t of e.to) if (t.L === L) write(G, t.loc, e.u.type, e.v);
        L.stale.clear();
      }
    },
    keep(L) {
      const s = L.src;
      if (!s.known || s.lost) {
        for (const e of L.list) {
          const v = read(G, s.p, e.u);
          if (v) {
            e.v = v;
            e.dirty = true;
            for (const t of e.to) t.L.stale.add(e);
          }
        }
        s.lost = false;
      }
      const out = new Array(L.list.length);
      for (let i = 0; i < out.length; i++) {
        const e = L.list[i];
        if (!e.snap || e.dirty) {
          e.snap = e.v.slice();
          e.dirty = false;
        }
        out[i] = e.snap;
      }
      return out;
    },
    load(L, vals) {
      if (!L.wired) {
        L.wired = true;
        wire(L);
      }
      L.moved = true;
      for (let i = 0; i < vals.length; i++)
        if (L.sent[i] !== vals[i]) {
          L.sent[i] = vals[i];
          write(G, L.locs[i], L.list[i].u.type, vals[i]);
        }
    },
    forget() {
      for (const s of src.values()) if (s.vals.size) s.lost = true;
    },
    hook(H, gl, current) {
      for (const [name, w, kind] of SETTERS)
        H.on(
          name,
          (orig) =>
            function (loc) {
              apply(orig, this, arguments);
              const s = current(this);
              if (!s || !loc || !s.vals.size) return;
              const m = byLoc.get(loc);
              if (!m) {
                s.lost = true;
                return;
              }
              const e = s.vals.get(m.name);
              if (!e) return;
              const v = e.v,
                a = arguments;
              if (kind === 0) {
                for (let i = 0; i < w; i++) v[i] = a[i + 1];
              } else {
                const d = kind === 1 ? a[1] : a[2],
                  o = (kind === 1 ? a[2] : a[3]) || 0,
                  len = (kind === 1 ? a[3] : a[4]) || d.length - o;
                const n = Math.min(len, v.length);
                for (let i = 0; i < n; i++) v[i] = d[o + i];
              }
              e.dirty = true;
              for (let i = 0; i < e.to.length; i++) e.to[i].L.stale.add(e);
            },
        );
    },
  };
  return M;
}

function texture(G, w, h, fmt, filter = 0x2600, levels = 1) {
  const t = G.createTexture();
  G.bindTexture(0x0de1, t);
  G.texStorage2D(0x0de1, levels, fmt, w, h);
  G.texParameteri(0x0de1, 0x2801, filter);
  G.texParameteri(0x0de1, 0x2800, filter === 0x2600 ? 0x2600 : 0x2601);
  G.texParameteri(0x0de1, 0x2802, 0x812f);
  G.texParameteri(0x0de1, 0x2803, 0x812f);
  return t;
}
export function target(G, w, h, fmts, depth, filter) {
  const fbo = G.createFramebuffer(),
    tex = fmts.map((f) => texture(G, w, h, f, filter));
  const z = depth ? texture(G, w, h, 0x8cac) : null;
  G.bindFramebuffer(0x8d40, fbo);
  tex.forEach((t, i) => G.framebufferTexture2D(0x8d40, 0x8ce0 + i, 0x0de1, t, 0));
  if (z) G.framebufferTexture2D(0x8d40, 0x8d00, 0x0de1, z, 0);
  G.drawBuffers(tex.map((_, i) => 0x8ce0 + i));
  const ok = G.checkFramebufferStatus(0x8d40) === 0x8cd5;
  const T = {
    fbo,
    tex,
    z,
    w,
    h,
    free() {
      tex.forEach((t) => G.deleteTexture(t));
      if (z) G.deleteTexture(z);
      G.deleteFramebuffer(fbo);
    },
  };
  if (!ok) {
    T.free();
    throw new Error('target');
  }
  return T;
}

const CAPS = [0x0be2, 0x0b44, 0x0b71, 0x0c11, 0x8037, 0x0b90, 0x8c89, 0x809e, 0x80a0];
const ONFB = [
  'clear',
  'clearBufferfv',
  'clearBufferiv',
  'clearBufferuiv',
  'clearBufferfi',
  'blitFramebuffer',
  'drawBuffers',
  'readBuffer',
  'framebufferTexture2D',
  'framebufferTextureLayer',
  'framebufferRenderbuffer',
  'checkFramebufferStatus',
  'invalidateFramebuffer',
  'invalidateSubFramebuffer',
  'getFramebufferAttachmentParameter',
  'readPixels',
  'copyTexImage2D',
  'copyTexSubImage2D',
  'copyTexSubImage3D',
  'getParameter',
  'deleteFramebuffer',
];

export function track(G, gl, H, units) {
  const g = G.getParameter;
  const S = {
    fb: g(0x8ca6),
    rfb: g(0x8caa),
    prog: g(0x8b8d),
    vao: g(0x85b5),
    vp: Array.from(g(0x0ba2)),
    unit: g(0x84e0) - 0x84c0,
    zmask: g(0x0b72),
    zfunc: g(0x0b74),
    cull: g(0x0b45),
    front: g(0x0b46),
    mask: Array.from(g(0x0c23)),
    off: [g(0x8038), g(0x2a00)],
    tex: [],
    smp: [],
    held: false,
    gone: null,
  };
  S.free = () => {
    if (S.held) {
      S.held = false;
      G.bindFramebuffer(0x8ca9, S.fb);
    }
  };
  for (let i = 0; i < units; i++) S.tex.push({});
  const on = (n, f) =>
    H.on(
      n,
      (o) =>
        function (a, b, c, d) {
          if (this === gl) f(a, b, c, d);
          return apply(o, this, arguments);
        },
    );
  for (const n of ONFB) on(n, S.free);
  on('bindFramebuffer', (t, f) => {
    S.free();
    if (t !== 0x8ca8) S.fb = f;
    if (t !== 0x8ca9) S.rfb = f;
  });
  on('useProgram', (p) => {
    S.prog = p;
    S.gone = null;
    if (S.onProg) S.onProg(p);
  });
  on('bindVertexArray', (v) => {
    S.vao = v;
  });
  on('viewport', (x, y, w, h) => {
    const v = S.vp;
    v[0] = x;
    v[1] = y;
    v[2] = w;
    v[3] = h;
  });
  on('depthMask', (m) => {
    S.zmask = !!m;
  });
  on('depthFunc', (f) => {
    S.zfunc = f;
  });
  on('cullFace', (f) => {
    S.cull = f;
  });
  on('frontFace', (f) => {
    S.front = f;
  });
  on('colorMask', (a, b, c, d) => {
    S.mask = [!!a, !!b, !!c, !!d];
  });
  on('polygonOffset', (a, b) => {
    S.off[0] = a;
    S.off[1] = b;
  });
  on('activeTexture', (t) => {
    S.unit = t - 0x84c0;
  });
  on('bindTexture', (t, h) => {
    const x = S.tex[S.unit];
    if (x) x[t] = h;
  });
  on('bindSampler', (u, h) => {
    S.smp[u] = h;
  });
  on('deleteTexture', (h) => {
    if (h) for (const x of S.tex) for (const k in x) if (x[k] === h) x[k] = null;
  });
  on('deleteSampler', (h) => {
    if (h) for (let i = 0; i < S.smp.length; i++) if (S.smp[i] === h) S.smp[i] = null;
  });
  on('deleteFramebuffer', (f) => {
    if (f) {
      if (S.fb === f) S.fb = null;
      if (S.rfb === f) S.rfb = null;
    }
  });
  on('deleteVertexArray', (v) => {
    if (v && S.vao === v) S.vao = null;
  });
  on('deleteProgram', (p) => {
    if (p && S.prog === p) S.gone = p;
  });

  const texAt = (u, t) => {
    const x = S.tex[u];
    if (x[t] === undefined) {
      G.activeTexture(0x84c0 + u);
      x[t] = g(BINDING[t]);
    }
    return x[t];
  };
  const smpAt = (u) => {
    if (S.smp[u] === undefined) {
      G.activeTexture(0x84c0 + u);
      S.smp[u] = g(0x8919);
    }
    return S.smp[u];
  };
  S.texAt = (u, t) => {
    const x = S.tex[u];
    if (x[t] !== undefined) return x[t];
    const v = texAt(u, t);
    G.activeTexture(0x84c0 + S.unit);
    return v;
  };
  S.smpAt = (u) => {
    if (S.smp[u] !== undefined) return S.smp[u];
    const v = smpAt(u);
    G.activeTexture(0x84c0 + S.unit);
    return v;
  };
  const touched = [];
  S.put = (u, t, h, smp = null) => {
    texAt(u, t);
    smpAt(u);
    G.activeTexture(0x84c0 + u);
    G.bindTexture(t, h);
    G.bindSampler(u, smp);
    touched.push(u, t);
  };
  S.scope = (fn) => {
    S.free();
    const caps = CAPS.map((c) => G.isEnabled(c));
    CAPS.forEach((c, i) => {
      if (caps[i]) G.disable(c);
    });
    const m = S.mask,
      masked = !(m[0] && m[1] && m[2] && m[3]);
    if (masked) G.colorMask(true, true, true, true);
    try {
      return fn();
    } finally {
      for (let i = 0; i < touched.length; i += 2) {
        const u = touched[i],
          t = touched[i + 1];
        G.activeTexture(0x84c0 + u);
        G.bindTexture(t, S.tex[u][t]);
        G.bindSampler(u, S.smp[u]);
      }
      touched.length = 0;
      G.activeTexture(0x84c0 + S.unit);
      G.bindFramebuffer(0x8ca9, S.fb);
      G.bindFramebuffer(0x8ca8, S.rfb);
      G.useProgram(S.prog && S.prog === S.gone ? null : S.prog);
      G.bindVertexArray(S.vao);
      G.viewport(S.vp[0], S.vp[1], S.vp[2], S.vp[3]);
      if (masked) G.colorMask(m[0], m[1], m[2], m[3]);
      CAPS.forEach((c, i) => {
        if (caps[i]) G.enable(c);
      });
    }
  };
  return S;
}

const EB = 0x8893;
export function edges(G, gl, H) {
  let map = new Map(),
    bytes = 0;
  const free = (e) => {
    for (const q of e.parts)
      if (q) {
        G.deleteBuffer(q.b);
        bytes -= q.n;
      }
  };
  const clear = () => {
    for (const e of map.values()) free(e);
    map = new Map();
    bytes = 0;
  };
  const stale = (t) => {
    if (t === EB && map.size) {
      const b = G.getParameter(0x8895),
        e = map.get(b);
      if (e) {
        free(e);
        map.delete(b);
      }
    }
  };
  for (const n of ['bufferData', 'bufferSubData'])
    H.on(
      n,
      (o) =>
        function (t) {
          if (this === gl) stale(t);
          return apply(o, this, arguments);
        },
    );
  H.on(
    'copyBufferSubData',
    (o) =>
      function (a, t) {
        if (this === gl) stale(t);
        return apply(o, this, arguments);
      },
  );
  H.on(
    'deleteBuffer',
    (o) =>
      function (b) {
        const e = b && map.get(b);
        if (e) {
          free(e);
          map.delete(b);
        }
        return apply(o, this, arguments);
      },
  );
  const build = (src, e, ph) => {
    const w = e.type === 0x1405 ? 4 : 2,
      A = w === 4 ? Uint32Array : Uint16Array,
      n = Math.floor((e.len - ph) / 3);
    const a = new A(e.len);
    G.getBufferSubData(EB, 0, a);
    const o = new A(n * 6);
    for (let i = ph, j = 0; j < n * 6; i += 3, j += 6) {
      const x = a[i],
        y = a[i + 1],
        z = a[i + 2];
      o[j] = x;
      o[j + 1] = y;
      o[j + 2] = y;
      o[j + 3] = z;
      o[j + 4] = z;
      o[j + 5] = x;
    }
    const b = G.createBuffer();
    G.bindBuffer(EB, b);
    G.bufferData(EB, o, 0x88e4);
    G.bindBuffer(EB, src);
    bytes += o.byteLength;
    return (e.parts[ph] = { b, n: o.byteLength });
  };
  return {
    clear,
    draw(k, a, go) {
      if (a[0] !== 4) return false;
      let count, type, off;
      const many = k === 'drawElementsInstanced';
      if (k === 'drawElements' || many) {
        count = a[1];
        type = a[2];
        off = a[3];
      } else if (k === 'drawRangeElements') {
        count = a[3];
        type = a[4];
        off = a[5];
      } else return false;
      if (type !== 0x1405 && type !== 0x1403) return false;
      const w = type === 0x1405 ? 4 : 2,
        first = off / w,
        ph = first % 3;
      const src = G.getParameter(0x8895);
      if (!src) return false;
      let e = map.get(src);
      if (e && e.type !== type) {
        free(e);
        map.delete(src);
        e = null;
      }
      if (!e) {
        if (bytes > 256e6) clear();
        const size = G.getBufferParameter(EB, 0x8764);
        if (!(size > 0)) return false;
        map.set(src, (e = { type, len: Math.floor(size / w), parts: [] }));
      }
      const tris = Math.floor(count / 3);
      if (!tris || first + tris * 3 > e.len) return false;
      const q = e.parts[ph] || build(src, e, ph);
      G.bindBuffer(EB, q.b);
      try {
        if (many) go(k, [1, tris * 6, type, (first - ph) * 2 * w, a[4]]);
        else go('drawElements', [1, tris * 6, type, (first - ph) * 2 * w]);
      } finally {
        G.bindBuffer(EB, src);
      }
      return true;
    },
  };
}

export const MUTATES = [
  'bufferData',
  'bufferSubData',
  'copyBufferSubData',
  'bindBufferBase',
  'bindBufferRange',
  'deleteBuffer',
  'deleteVertexArray',
  'deleteTexture',
  'deleteSampler',
  'deleteProgram',
  'deleteFramebuffer',
  'vertexAttribPointer',
  'vertexAttribIPointer',
  'vertexAttribDivisor',
  'enableVertexAttribArray',
  'disableVertexAttribArray',
  'vertexAttrib1f',
  'vertexAttrib2f',
  'vertexAttrib3f',
  'vertexAttrib4f',
  'vertexAttrib1fv',
  'vertexAttrib2fv',
  'vertexAttrib3fv',
  'vertexAttrib4fv',
  'vertexAttribI4i',
  'vertexAttribI4iv',
  'vertexAttribI4ui',
  'vertexAttribI4uiv',
  'texImage2D',
  'texImage3D',
  'texSubImage2D',
  'texSubImage3D',
  'compressedTexImage2D',
  'compressedTexImage3D',
  'compressedTexSubImage2D',
  'compressedTexSubImage3D',
  'texStorage2D',
  'texStorage3D',
  'generateMipmap',
  'texParameteri',
  'texParameterf',
  'samplerParameteri',
  'samplerParameterf',
  'uniformBlockBinding',
  'bindFramebuffer',
  'clear',
  'clearBufferfv',
  'clearBufferiv',
  'clearBufferuiv',
  'clearBufferfi',
  'blitFramebuffer',
  'drawBuffers',
  'framebufferTexture2D',
  'framebufferTextureLayer',
  'framebufferRenderbuffer',
  'copyTexImage2D',
  'copyTexSubImage2D',
  'copyTexSubImage3D',
  'invalidateFramebuffer',
  'readPixels',
  'colorMask',
  'depthRange',
  'scissor',
  'beginTransformFeedback',
];
