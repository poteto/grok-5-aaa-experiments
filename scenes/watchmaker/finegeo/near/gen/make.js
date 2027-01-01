export function make(D) {
  const { mesh, record, light: LT, geo, orig } = D;
  const { Out, xp, I0, POWER, side, newBuf, clamp } = mesh;
  const { all, stateAt, has, TAP } = record;
  const L = D.L;
  const near = (x, z, r) => (h) => h.name.startsWith('near.') && Math.hypot(h.M[3] - x, h.M[11] - z) < r;
  const named = (re) => (h) => re.test(h.name);
  const GROUPS = [
    [
      'watch',
      named(/^kiln\.hunter$/),
      1.3,
      { cav: 0.95, glint: 1.1, fill: 2, cell: 0.15, most: 480, reach: 4, trim: 0.86, also: 's8' },
      1,
    ],
    ['tools', named(/^toolRow$/), 1.3, { fill: 1.2, cav: 0.6, cell: 0.25, most: 400, smooth: 2 }, 1],
    ['barrel', named(/^barrelGroup$/), 1.3, { cell: 0.15, sun: 0.5 }, 1],
    ['loose-a', near(40, 88, 45), 1.4, { cell: 0.12, smooth: 1.5, reach: 2.4, sun: 0.5 }, 1],
    [
      'case',
      named(/^(case|loupeL)$/),
      1.1,
      { cav: 0.9, glint: 1.3, fill: 2, cell: 0.18, most: 360, trim: 0.97, shot: 's8' },
      1,
    ],
    ['train', named(/^trainGroup$/), 1, null, 1],
    ['loose-b', near(-40, 118, 45), 0.8, null, 0.8],
    ['loose-c', near(-95, -5, 30), 0.9, null, 0.8],
    ['loose-d', near(175, 5, 65), 0.8, null, 0.6],
    ['loose-e', near(-165, 5, 40), 0.7, null, 0.6],
    ['punch', named(/^kiln\.punchBlock$/), 0.8, null, 0.7],
    ['tray', named(/^smallTray$/), 0.8, null, 1],
    ['jobtray', named(/^jobTray$/), 0.7, null, 0.5],
    ['dish-l', named(/^dishL$/), 0.8, null, 0.6],
    ['dish-r', named(/^dishR$/), 0.8, null, 0.5],
    ['closed', named(/^kiln\.taggedWatch$/), 0.8, null, 0.9],
  ];
  const SMALL = new Set(['bar', 't.wheel']);
  const SPLIT = new Set(['', 'x.smallTray', 'x.milledTray', 't.calibre', 't.screws', 'h.punchBlock', 'x.fittedBoard']);
  function units(h, list) {
    const { R, m0, m1 } = h.rec,
      map = new Map();
    const add = (fn) => {
      list.push({ fn, name: h.name, mid: 0, fine: 0 });
      return list.length - 1;
    };
    const whole = h.name.startsWith('near.') || h.src.m < 1500;
    if (whole) {
      map.set(R.root, add(h.name));
      return map;
    }
    const go = (c, depth) => {
      const kids = (c.kids || []).filter((k) => k.m1 > m0 && k.m0 < m1);
      const split =
        kids.length &&
        (SPLIT.has(c.fn) ||
          (c.fn === 't.calPart' &&
            c.m1 - c.m0 > 3000 &&
            kids.some((k) => k.fn === 't.calPart' || k.fn === 't.wheel')) ||
          depth === 0);
      if (!split) {
        const u = add(c.fn);
        map.set(c, u);
        const tool = c.fn === 't.lying' ? (c.kids || [])[0] : c;
        if (tool && tool.fn === 't.driverUp' && (tool.kids || []).length >= 10) {
          const parts = [u, add('driver.grip'), add('driver.neck'), add('driver.blade')];
          tool.kids.forEach((k, i) => (k.__sub = parts[i < 5 ? 0 : i < 6 ? 1 : i < 8 ? 2 : 3]));
        } else if (tool && tool.fn === 't.tweezers') {
          const bars = all(tool, 'bar');
          if (bars[1]) bars[1].__sub = add('tweezers.arm');
          for (const k of all(tool, 'prism')) k.__sub = u;
        }
        return;
      }
      map.set(c, add(c.fn || h.name));
      for (const k of kids) go(k, depth + 1);
    };
    go(R.root, 0);
    return map;
  }
  function rebuild(rec, q, info, B, U, tags, rich) {
    const { R, m0, m1 } = rec,
      src = R.b,
      O = new Out();
    O.q = q;
    O.lo = false;
    O.hero = !!info.hero;
    O.tint = !info.hero;
    O.src = src;
    O.info = info;
    O.holes = [];
    O.used = {};
    O.skip = new Set();
    if (rich) {
      O.seg = (r, lo = 12, hi = 96) => {
        const s = Math.hypot(O.M[0], O.M[4], O.M[8]),
          e = (L.fine ? 0.006 : 0.025) / (q * L.k),
          f = L.fine ? 1.6 * L.k : 1.1;
        const n = Math.ceil(Math.PI / Math.acos(clamp(1 - e / Math.max(r * s, 0.05), -1, 0.99999)) / 4) * 4;
        return clamp(n, Math.round((lo * f) / 4) * 4, Math.max(8, Math.round((hi * f) / 4) * 4));
      };
    }
    const W = info.M || I0;
    O.key = () => {
      const S = POWER.sun,
        a = W[0] * S[0] + W[4] * S[1] + W[8] * S[2],
        b = W[1] * S[0] + W[5] * S[1] + W[9] * S[2],
        c = W[2] * S[0] + W[6] * S[1] + W[10] * S[2],
        M = O.M,
        v = [M[0] * a + M[4] * b + M[8] * c, M[1] * a + M[5] * b + M[9] * c, M[2] * a + M[6] * b + M[10] * c],
        l = Math.hypot(...v) || 1;
      return v.map((q) => q / l);
    };
    O.hidden = (x, z) => {
      const M = O.M,
        X = M[0] * x + M[2] * z,
        Y = M[4] * x + M[6] * z,
        Z = M[8] * x + M[10] * z;
      return (W[4] * X + W[5] * Y + W[6] * Z) / (Math.hypot(X, Y, Z) || 1) < -0.45;
    };
    for (const l of all(R.root, 'hole'))
      if (l.m0 >= m0 && l.m1 <= m1) {
        const [x, y, z, r] = l.a;
        O.holes.push({ O, c: l, p: xp(l.M, x, y, z), r: r * Math.hypot(l.M[0], l.M[4], l.M[8]), done: false });
      }
    let cur = U.get(R.root);
    const flush = () => {
      for (let t = tags.length; t < O.b.m / 3; t++) tags.push(cur);
      if (tags.length > O.b.m / 3) tags.length = O.b.m / 3;
    };
    O.unit = (u) => {
      flush();
      cur = u;
      L.u = u;
    };
    O.cur = () => cur;
    L.u = cur;
    const copy = (a, b) => O.copy(src, Math.max(a, m0), Math.min(b, m1));
    const kids = (c) => {
      let at = c.m0;
      for (const k of c.kids || []) {
        copy(at, k.m0);
        walk(k);
        at = k.m1;
      }
      copy(at, c.m1);
    };
    const walk = (c) => {
      if (c.m1 <= m0 || c.m0 >= m1) return;
      if (O.skip.has(c)) return;
      const u = U.get(c),
        was = cur;
      if (u !== undefined && u !== was) O.unit(u);
      if (c.fn === 't.wheel' && !O.hero && has(c, /calibre/)) copy(c.m0, c.m1);
      else {
        const f = O.q < 0.75 && SMALL.has(c.fn) ? null : B[c.fn];
        let done = false;
        if (f && c.m0 >= m0 && c.m1 <= m1 && (c.st.batch === 'triumphSolid' || c.kids)) {
          const n = O.b.n,
            m = O.b.m;
          O.use(c);
          let r;
          try {
            r = f(O, c, ...c.a);
          } catch (e) {
            O.b.n = n;
            O.b.m = m;
            O.M = c.M;
            O.uvf = null;
            O.g = 0;
            O.wall = null;
            (O.errs ||= []).push(c.fn + ': ' + (e.stack || e.message));
            r = false;
          }
          if (r !== false) {
            O.used[c.fn] = (O.used[c.fn] || 0) + 1;
            done = true;
          } else {
            O.b.n = n;
            O.b.m = m;
            if (tags.length > m / 3) tags.length = m / 3;
          }
        }
        if (!done) {
          if (c.kids && c.kids.length) kids(c);
          else copy(c.m0, c.m1);
        }
      }
      if (cur !== was) O.unit(was);
    };
    O.kids = kids;
    O.copyc = copy;
    O.take = (c) => {
      O.use(c);
      O.skip.add(c);
      if (c.__sub !== undefined && c.__sub !== cur) O.unit(c.__sub);
      return c;
    };
    O.state = (i, st = O.s) => stateAt(src, i, st);
    kids(R.root);
    flush();
    return O;
  }
  function origWatch(O, c, ...a) {
    const S = D.shop,
      H = TAP.reg.shop,
      K = TAP.reg.kiln;
    const bar0 = S.Bar.prototype.done,
      blk0 = S.Block.prototype.done;
    let depth = 0,
      seq = 0;
    const marks = [];
    const enter = (p) => {
      if (!depth++) marks.push([p.i.length / 3, seq++]);
    };
    const leave = () => {
      depth--;
    };
    const mk = K.WATCH.map((e) => e.make);
    K.WATCH.forEach((e, i) => {
      e.make = (p) => {
        for (const k of ['revolve', 'wheel', 'draw']) {
          const f = H[k];
          H[k] = (...x) => {
            enter(p);
            try {
              return f(...x);
            } finally {
              leave();
            }
          };
        }
        const b1 = S.Bar.prototype.done,
          k1 = S.Block.prototype.done;
        S.Bar.prototype.done = function () {
          enter(this.P);
          try {
            return b1.call(this);
          } finally {
            leave();
          }
        };
        S.Block.prototype.done = function () {
          enter(this.P);
          try {
            return k1.call(this);
          } finally {
            leave();
          }
        };
        return mk[i](p);
      };
    });
    const m0 = O.b.m / 3;
    try {
      orig.B['k.emit'](O, c, ...a);
    } finally {
      K.WATCH.forEach((e, i) => {
        e.make = mk[i];
      });
      S.Bar.prototype.done = bar0;
      S.Block.prototype.done = blk0;
    }
    D.tagWatch(O, m0, marks);
  }
  const placer = new geo.Kit(1),
    KEY = 'near|triumphSolid';
  function put(out, h, s) {
    const lo = h.cap.min,
      hi = h.cap.max;
    for (let i = 0; i < s.n * 3; i++) {
      const c = i % 3;
      s.P[i] = Math.min(hi[c], Math.max(lo[c], s.P[i]));
    }
    placer.bufs.set(KEY, out);
    placer.group = 'near';
    const n0 = out.n,
      m0 = out.m;
    placer.place({ parts: [['triumphSolid', s]] }, h.M, h.ground ?? null, h.reach);
    side(out).set(side(s).subarray(0, s.n * 2), n0 * 2);
    return { n0, n1: out.n, m0, m1: out.m };
  }
  function sums(o, val, n) {
    const { P, I } = o.b,
      S = new Float64Array(n * 2);
    for (let t = 0; t < o.tags.length; t++) {
      const a = I[t * 3],
        e = I[t * 3 + 1],
        f = I[t * 3 + 2],
        i = a * 3,
        j = e * 3,
        k = f * 3;
      const ux = P[j] - P[i],
        uy = P[j + 1] - P[i + 1],
        uz = P[j + 2] - P[i + 2],
        vx = P[k] - P[i],
        vy = P[k + 1] - P[i + 1],
        vz = P[k + 2] - P[i + 2];
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx,
        l = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1e-12;
      const w = l * clamp(cy / l + 0.7, 0, 1.7),
        u = o.tags[t] * 2;
      S[u] += (w * (val(a) + val(e) + val(f))) / 3;
      S[u + 1] += w;
    }
    return S;
  }
  function match(o, ref, val0, val1, n, apply, lo, hi) {
    const A = sums(ref, val0, n),
      B = sums(o, val1, n),
      K = new Float32Array(n).fill(1);
    for (let u = 0; u < n; u++)
      if (A[u * 2 + 1] > 0 && B[u * 2 + 1] > 0 && B[u * 2] > 0)
        K[u] = clamp(A[u * 2] / A[u * 2 + 1] / (B[u * 2] / B[u * 2 + 1]), lo, hi);
    const done = new Uint8Array(o.b.n),
      I = o.b.I;
    for (let t = 0; t < o.tags.length; t++)
      for (let c = 0; c < 3; c++) {
        const v = I[t * 3 + c];
        if (!done[v]) {
          done[v] = 1;
          apply(v, K[o.tags[t]], o.tags[t]);
        }
      }
  }
  function heights(b, I, a, e, bx, cell, w, d) {
    const H = new Float32Array(w * d).fill(-1e9),
      P = b.P,
      x0 = bx[0],
      z0 = bx[2];
    for (let t = a; t < e; t += 3) {
      const i = I[t] * 3,
        j = I[t + 1] * 3,
        k = I[t + 2] * 3;
      const ax = (P[i] - x0) / cell,
        az = (P[i + 2] - z0) / cell,
        ux = (P[j] - x0) / cell,
        uz = (P[j + 2] - z0) / cell,
        vx = (P[k] - x0) / cell,
        vz = (P[k + 2] - z0) / cell;
      const g0 = Math.min(d - 1, az | 0) * w + Math.min(w - 1, ax | 0);
      if (P[i + 1] > H[g0]) H[g0] = P[i + 1];
      const det = (ux - ax) * (vz - az) - (vx - ax) * (uz - az);
      if (Math.abs(det) < 0.3) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(ax, ux, vx) - 0.5)),
        i1 = Math.min(w - 1, Math.floor(Math.max(ax, ux, vx) - 0.5)),
        j0 = Math.max(0, Math.ceil(Math.min(az, uz, vz) - 0.5)),
        j1 = Math.min(d - 1, Math.floor(Math.max(az, uz, vz) - 0.5));
      for (let q = j0; q <= j1; q++)
        for (let p = i0; p <= i1; p++) {
          const px = p + 0.5 - ax,
            pz = q + 0.5 - az,
            s = (px * (vz - az) - pz * (vx - ax)) / det,
            r = ((ux - ax) * pz - (uz - az) * px) / det;
          if (s < 0 || r < 0 || s + r > 1) continue;
          const y = P[i + 1] + (P[j + 1] - P[i + 1]) * s + (P[k + 1] - P[i + 1]) * r,
            g = q * w + p;
          if (y > H[g]) H[g] = y;
        }
    }
    return H;
  }
  function depart(A, B, w, d) {
    const out = [];
    for (let j = 1; j < d - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const g = j * w + i,
          a = A[g];
        if (a < -1e8 || B[g] < -1e8) continue;
        let m = Math.abs(a - B[g]);
        if (m > 0.02)
          for (const o of [1, -1, w, -w]) {
            const v = Math.abs(a - B[g + o]);
            if (v < m) m = v;
          }
        out.push(m);
      }
    if (out.length < 8) return -1;
    out.sort((x, y) => x - y);
    return out[Math.floor(out.length * 0.9)];
  }
  const STRIDE = 40;
  const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
  const s10 = (v) => Math.round(clamp(v, -1, 1) * 511) & 1023;
  function build(opts = {}) {
    const t0 = performance.now();
    opts_meas = !!opts.meas;
    const { b, list } = orig.record();
    if (!b) throw new Error('no props');
    const recMs = performance.now() - t0;
    POWER.k = 1;
    const suns = opts.suns,
      used = new Set(),
      atlas = new LT.Atlas(),
      groups = [],
      errs = [];
    const OB = { ...orig.B, 'k.emit': origWatch };
    for (const [id, pick, q, hero, weight] of GROUPS) {
      const G = list.filter((h) => !used.has(h) && pick(h));
      if (!G.length) continue;
      for (const h of G) {
        h.q = q;
        h.hero = !!hero;
        used.add(h);
      }
      LT.sun(suns[(hero && hero.shot) || 's2']);
      LT.also(hero && hero.also ? suns[hero.also] : null);
      const t1 = performance.now();
      const skip = opts.only && !opts.only.includes(id);
      if (
        opts.only &&
        hero &&
        !GROUPS.slice(GROUPS.findIndex((q) => q[0] === id)).some((q) => q[3] && opts.only.includes(q[0]))
      )
        continue;
      if (skip && !hero) continue;
      const U = [],
        maps = G.map((h) => units(h, U));
      L.units = U;
      L.group = id;
      L.mates = G;
      L.watchUnits = new Map();
      const lv = [0, 1, 2].map(() => ({ b: newBuf(), tags: [], spans: [] }));
      G.forEach((h, gi) => {
        const tags = [];
        const O = rebuild(h.rec, q, h, OB, maps[gi], tags, false);
        lv[2].spans.push(put(lv[2].b, h, O.b));
        for (const t of tags) lv[2].tags.push(t);
      });
      let F = [];
      const look = hero ? { ...hero, k: 1 } : null;
      const lit = [null, null, null];
      if (hero) {
        const o = lv[2];
        lit[2] = new Float32Array(o.b.n * 4);
        F = o.spans.map((s) =>
          s.n1 > s.n0 ? LT.light(o.b, side(o.b), lit[2], s.n0, s.n1, s.m0, s.m1, atlas, look) : null,
        );
      }
      if (skip) continue;
      for (const l of [1, 0]) {
        L.fine = l === 0;
        L.k = weight;
        L.lv = l;
        G.forEach((h, gi) => {
          const tags = [];
          const O = rebuild(h.rec, q, h, D.parts.B, maps[gi], tags, true);
          if (O.errs) errs.push(...O.errs);
          lv[l].spans.push(put(lv[l].b, h, O.b));
          for (const t of tags) lv[l].tags.push(t);
        });
        const o = lv[l],
          X = side(o.b);
        if (hero) {
          lit[l] = new Float32Array(o.b.n * 4);
          o.spans.forEach((s, i) => {
            if (s.n1 <= s.n0) return;
            LT.light(o.b, X, lit[l], s.n0, s.n1, s.m0, s.m1, F[i] ? atlas : null, { ...look, F: F[i] });
          });
          const val = (A, bb) => (v) => A[v * 4] * (1 + A[v * 4 + 3] * 0.6) * (0.5 + 0.5 * bb.C[v * 4 + 3]);
          const trim = 1;
          match(
            o,
            lv[2],
            val(lit[2], lv[2].b),
            val(lit[l], o.b),
            U.length,
            (v, k, u) => {
              lit[l][v * 4] *= k * trim * (U[u].trim || 1);
              if (U[u].glint) lit[l][v * 4 + 3] = U[u].glint * clamp(X[v * 2] * 0.9 - 0.2, 0.3, 1.25);
            },
            0.85,
            1.2,
          );
          LT.pack(o.b.V.subarray(0, o.b.n * 2), lit[l]);
        } else {
          const val = (bb) => (v) => (bb.C[v * 4] + bb.C[v * 4 + 1] + bb.C[v * 4 + 2]) * (0.5 + 0.5 * bb.C[v * 4 + 3]);
          const C = o.b.C,
            trim = 1;
          match(
            o,
            lv[2],
            val(lv[2].b),
            val(o.b),
            U.length,
            (v, k, u) => {
              k *= trim * (U[u].trim || 1);
              C[v * 4] *= k;
              C[v * 4 + 1] *= k;
              C[v * 4 + 2] *= k;
            },
            0.85,
            1.2,
          );
        }
      }
      groups.push(pack(id, lv, U, weight, Math.round(performance.now() - t1)));
    }
    LT.also(null);
    return { groups, errs, recMs: Math.round(recMs), ms: Math.round(performance.now() - t0), stride: STRIDE };
  }
  let opts_meas = false;
  function pack(id, lv, U, weight, ms) {
    const nU = U.length;
    const box = new Float32Array(nU * 6),
      cnt = [0, 1, 2].map(() => new Uint32Array(nU));
    for (let u = 0; u < nU; u++) box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], u * 6);
    lv.forEach((o, l) => {
      const { P, I } = o.b;
      for (let t = 0; t < o.tags.length; t++) {
        const u = o.tags[t];
        cnt[l][u]++;
        for (let k = 0; k < 3; k++) {
          const v = I[t * 3 + k] * 3;
          for (let c = 0; c < 3; c++) {
            const x = P[v + c];
            if (x < box[u * 6 + c]) box[u * 6 + c] = x;
            if (x > box[u * 6 + 3 + c]) box[u * 6 + 3 + c] = x;
          }
        }
      }
    });
    const to = new Int32Array(nU).fill(-1),
      C = [];
    const live = [];
    for (let u = 0; u < nU; u++) if (cnt[0][u] + cnt[1][u] + cnt[2][u]) live.push(u);
    const ctr = (u) => [0, 1, 2].map((c) => (box[u * 6 + c] + box[u * 6 + 3 + c]) / 2);
    const join = (c, u) => {
      to[u] = c.i;
      c.us.push(u);
      for (let k = 0; k < 3; k++) {
        c.box[k] = Math.min(c.box[k], box[u * 6 + k]);
        c.box[k + 3] = Math.max(c.box[k + 3], box[u * 6 + 3 + k]);
      }
      for (let l = 0; l < 3; l++) c.n[l] += cnt[l][u];
      c.mid = Math.max(c.mid, U[u].mid);
      c.fine = Math.max(c.fine, U[u].fine);
    };
    const fresh = (u) => {
      const c = {
        i: C.length,
        us: [],
        box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
        n: [0, 0, 0],
        mid: 0,
        fine: 0,
        fn: U[u].fn,
      };
      C.push(c);
      join(c, u);
      return c;
    };
    const big = live.filter((u) => cnt[0][u] >= 3000 && cnt[2][u] >= 300 && cnt[1][u]);
    for (const u of big) fresh(u);
    const rest = live.filter((u) => to[u] < 0).sort((a, b) => cnt[0][b] - cnt[0][a]);
    for (const u of rest) {
      const p = ctr(u);
      let best = null,
        bd = 1e9;
      for (const c of C) {
        const d = Math.hypot(...[0, 1, 2].map((k) => Math.max(c.box[k] - p[k], 0, p[k] - c.box[k + 3])));
        const inside = d === 0,
          small = c.n[0] < 12000;
        const cost = d + (small ? 0 : 4) + (inside ? 0 : 1);
        if ((small || inside || !cnt[2][u] || !cnt[0][u]) && cost < bd) {
          bd = cost;
          best = c;
        }
      }
      if (best && (bd < 8 || !cnt[2][u] || !cnt[0][u] || !cnt[1][u])) join(best, u);
      else fresh(u);
    }
    const gather = (o) => {
      const off = new Uint32Array(C.length + 1);
      for (const t of o.tags) off[to[t] + 1] += 3;
      for (let i = 0; i < C.length; i++) off[i + 1] += off[i];
      const at = off.slice(),
        out = new Uint32Array(o.tags.length * 3),
        I = o.b.I;
      for (let t = 0; t < o.tags.length; t++) {
        const c = to[o.tags[t]],
          a = at[c];
        out[a] = I[t * 3];
        out[a + 1] = I[t * 3 + 1];
        out[a + 2] = I[t * 3 + 2];
        at[c] += 3;
      }
      return { off, idx: out };
    };
    const g = lv.map(gather);
    const ranges = new Uint32Array(C.length * 6),
      info = new Float32Array(C.length * 8),
      same = new Uint8Array(C.length),
      meas = [];
    const levels = [0, 1].map((l) => {
      const bb = lv[l].b,
        cap = bb.n,
        W = STRIDE / 4;
      const buf = new ArrayBuffer(cap * STRIDE),
        i32 = new Uint32Array(buf);
      let nv = 0,
        hs = 1;
      while (hs < cap * 2) hs <<= 1;
      const table = new Int32Array(hs).fill(-1),
        mask = hs - 1;
      const tmp = new ArrayBuffer(STRIDE),
        tf = new Float32Array(tmp),
        ti = new Uint32Array(tmp),
        tb = new Uint8Array(tmp);
      const map = new Int32Array(cap).fill(-1),
        { P, N, U: T, V, C: K, W: A } = bb;
      const vert = (v) => {
        if (map[v] >= 0) return map[v];
        tf[0] = P[v * 3];
        tf[1] = P[v * 3 + 1];
        tf[2] = P[v * 3 + 2];
        tf[3] = T[v * 2];
        tf[4] = T[v * 2 + 1];
        tf[5] = V[v * 2];
        tf[6] = V[v * 2 + 1];
        ti[7] = (s10(N[v * 3]) | (s10(N[v * 3 + 1]) << 10) | (s10(N[v * 3 + 2]) << 20)) >>> 0;
        for (let c = 0; c < 4; c++) {
          tb[32 + c] = u8(A[v * 4 + c]);
          tb[36 + c] = u8(K[v * 4 + c]);
        }
        let h = 0x811c9dc5;
        for (let c = 0; c < W; c++) h = Math.imul(h ^ ti[c], 16777619);
        h = (h ^ (h >>> 15)) & mask;
        for (;;) {
          const e = table[h];
          if (e < 0) {
            table[h] = nv;
            i32.set(ti, nv * W);
            return (map[v] = nv++);
          }
          let same = true;
          for (let c = 0; c < W; c++)
            if (i32[e * W + c] !== ti[c]) {
              same = false;
              break;
            }
          if (same) return (map[v] = e);
          h = (h + 1) & mask;
        }
      };
      const src = g[l].idx,
        idx = new Uint32Array(src.length);
      for (let k = 0; k < src.length; k++) idx[k] = vert(src[k]);
      C.forEach((c, i) => {
        ranges[i * 6 + l * 2] = g[l].off[i];
        ranges[i * 6 + l * 2 + 1] = g[l].off[i + 1] - g[l].off[i];
      });
      const wide = nv >= 65536;
      if (D.codec)
        return {
          z: D.codec.packMesh(i32, nv, W, idx),
          nv,
          ni: idx.length,
          wide,
          bytes: nv * STRIDE + idx.length * (wide ? 4 : 2),
        };
      return { verts: new Uint8Array(buf.slice(0, nv * STRIDE)), nv, idx: wide ? idx : Uint16Array.from(idx) };
    });
    C.forEach((c, i) => {
      ranges[i * 6 + 4] = g[2].off[i];
      ranges[i * 6 + 5] = g[2].off[i + 1] - g[2].off[i];
      const bx = c.box,
        cx = (bx[0] + bx[3]) / 2,
        cy = (bx[1] + bx[4]) / 2,
        cz = (bx[2] + bx[5]) / 2;
      const r = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) / 2;
      const cell = Math.max(0.12, Math.max(bx[3] - bx[0], bx[5] - bx[2]) / 96),
        w = Math.ceil((bx[3] - bx[0]) / cell) + 1,
        d = Math.ceil((bx[5] - bx[2]) / cell) + 1;
      const Hs = [0, 1, 2].map((l) => heights(lv[l].b, g[l].idx, g[l].off[i], g[l].off[i + 1], bx, cell, w, d));
      const m1 = depart(Hs[0], Hs[1], w, d),
        m2 = depart(Hs[0], Hs[2], w, d);
      const e1 = clamp(Math.max(m1 * 0.5, Math.min(c.fine, 0.04), 0.032), 0.032, 0.042),
        e2 = clamp(Math.max(m2, c.mid, 0.12) * (0.9 + 0.5 * clamp(r / 20)), 0.12, 0.24);
      same[i] = m2 === 0 && m1 === 0 && c.n[0] === c.n[2] ? 1 : 0;
      meas.push([m1, m2]);
      info.set([cx, cy, cz, r, e1, same[i] ? 0 : e2, (bx[3] - bx[0]) / 2, (bx[5] - bx[2]) / 2], i * 8);
    });
    const o2 = lv[2].b;
    return {
      id,
      weight,
      ms,
      levels,
      base: g[2].idx,
      ranges,
      info,
      n: C.length,
      names: C.map((c) => c.fn),
      ...(opts_meas ? { meas } : {}),
      baseIdx: o2.m,
      check: [o2.P[0], o2.P[1], o2.P[2]],
      tris: lv.map((o) => o.b.m / 3),
    };
  }
  return { build, GROUPS };
}
