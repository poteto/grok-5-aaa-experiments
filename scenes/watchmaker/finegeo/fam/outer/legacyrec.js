const PRIMS = ['lathe', 'torus', 'extrude', 'box', 'grid', 'loft', 'sweep', 'screw', 'spring', 'mesh'];
const m34 = (m) => [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]];

export const EDITS = {
  '/forge/set/legacy.js': [
    [
      'fn(k);\n  const { parts } = k.finish();',
      'const __o = globalThis.__outerLegacy; if (__o) __o.begin(k, seen.kind, K);\nfn(k);\nconst { parts } = k.finish(); if (__o) __o.finish(k, parts);',
    ],
    [
      'K.end();\n  }\n  return k.optics.slice();',
      'if (__o) __o.part(K, p, c, b, o, n); K.end();\n}\nif (__o) __o.end(); return k.optics.slice();',
    ],
  ],
  '/content/bench/asset/lib/bits.js': [
    ['k.mesh(P, null, I);', 'P.wheel = [r, h, spokes, teeth, d, ringIn, ri]; k.mesh(P, null, I);'],
  ],
  '/content/bench/asset/lib/kit.js': [
    [
      'for (let i = 0; i < teeth; i++)\n    for (const [f, h] of S) {\n      const a = (TAU * (i + f)) / teeth,\n        rr = root + depth * h;\n      o.push([Math.cos(a) * rr, Math.sin(a) * rr]);\n    }\n  return o;',
      'for (let i = 0; i < teeth; i++) for (const [f, h] of S) { const a = TAU * (i + f) / teeth, rr = root + depth * h; o.push([Math.cos(a) * rr, Math.sin(a) * rr]); }\no.gear = [r, teeth, depth, kind]; return o;',
    ],
    ['H.push(h);\n  }\n  return H;', 'H.push(h);\n}\nH.spokes = [rIn, rOut, n, halfW, rot]; return H;'],
    [
      'const a0 = (o.arc ? o.arc[0] : 0) * DEG,',
      'if (this.__cur) { this.__cur.pr = pr; this.__cur.seg = seg; }\nconst a0 = (o.arc ? o.arc[0] : 0) * DEG,',
    ],
    ['_grid(nu, nv, P, o) {', '_grid(nu, nv, P, o) { if (this.__cur && !o.skip && !o.closeU) this.__cur.g = [nu, nv];'],
    ['const y0 = o.y || 0,\n      b0 =', 'if (this.__cur) this.__cur.loops = loops;\nconst y0 = o.y || 0, b0 ='],
  ],
};

let cur = null,
  K0 = null;
function hook(k) {
  if (k.__hooked) return;
  k.__hooked = true;
  for (const name of PRIMS) {
    const f = k[name];
    k[name] = function (...a) {
      if (!cur || this.__cur) return f.apply(this, a);
      const c = (this.__cur = {
        fn: name,
        a,
        M: this.node === this.root ? this.M : null,
        node: this.node,
        M0: this.M,
        spans: [],
        det: this.detail,
        warp: this.__warp > 0,
        wf: this.__wf || null,
      });
      try {
        return f.apply(this, a);
      } finally {
        this.__cur = null;
        if (c.spans.length) cur.push(c);
      }
    };
  }
  const end = k._end;
  k._end = function () {
    const c = this.__cur,
      p = this._p;
    if (c && p.nv > this._v0) {
      const l = c.spans[c.spans.length - 1];
      if (l && l.p === p && l.v1 === this._v0) l.v1 = p.nv;
      else c.spans.push({ p, v0: this._v0, v1: p.nv });
      if (!c.p0) {
        c.p0 = [p.P.a[this._v0 * 3], p.P.a[this._v0 * 3 + 1], p.P.a[this._v0 * 3 + 2]];
        c.G = this.G;
        c.gax = this._gax;
        c.flip = this._flip;
      }
    }
    return end.call(this);
  };
  const w = k.warp;
  k.warp = function (d, fn, s) {
    const prev = this.__wf;
    this.__warp = (this.__warp || 0) + 1;
    this.__wf = this.__warp === 1 ? { f: d, M: m34(this.M) } : null;
    try {
      return w.call(this, d, fn, s);
    } finally {
      this.__warp--;
      this.__wf = prev;
    }
  };
}

const mul4 = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) o[c * 4 + r] += a[i * 4 + r] * b[c * 4 + i];
  return o;
};

export const rec = (globalThis.__outerLegacy = {
  list: [],
  begin(k, kind, K) {
    if (K && !/^(cap|tools|toolsL)$/.test(K.group)) {
      cur = null;
      K0 = null;
      return;
    }
    hook(k);
    cur = [];
    K0 = { kind };
  },
  finish(k, parts) {
    if (!cur) return;
    const by = new Map();
    for (const c of cur) {
      const s0 = c.spans[0],
        A = s0.p.P.a,
        i = s0.v0 * 3;
      const d = [A[i] - c.p0[0], A[i + 1] - c.p0[1], A[i + 2] - c.p0[2]];
      let M = Array.from(c.M0);
      if (c.wf) {
        c.wf = { f: c.wf.f, M: c.wf.M, L: m34(c.M0) };
        d[0] = d[1] = d[2] = 0;
      }
      M[12] += d[0];
      M[13] += d[1];
      M[14] += d[2];
      if (c.node !== k.root) M = mul4(c.node.world, M);
      c.M = m34(M);
      c.G = m34(c.G);
      c.multi = c.spans.some((s) => s.p !== s0.p);
      c.kind = K0.kind;
      c.node = null;
      c.M0 = null;
      for (const s of c.spans) {
        const key = s.p.node + '|' + s.p.material;
        let l = by.get(key);
        if (!l) by.set(key, (l = []));
        l.push({ c, v0: s.v0, v1: s.v1 });
        s.p = null;
      }
    }
    K0.by = by;
    cur = null;
  },
  part(K, p, c, b, o, n) {
    if (!K0 || !K0.by || c.glass) return;
    const l = K0.by.get(p.node + '|' + p.material);
    if (!l) return;
    rec.list.push({
      b,
      o,
      n,
      kind: K0.kind,
      mat: p.material,
      id: c.id,
      M: K.M,
      st: { ...K.st },
      lod: K.lod,
      group: K.group,
      raw: K.__fgRaw || null,
      spans: l,
    });
  },
  end() {
    K0 = null;
  },
});
