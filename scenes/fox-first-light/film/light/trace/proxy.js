export function lowPoints(vb, nv, stride, y0, top = 3.5, max = 6000) {
  const F = new Float32Array(vb, 0, (nv * stride) / 4),
    B = new Uint8Array(vb, 0, nv * stride),
    w = stride / 4;
  let n = 0;
  for (let i = 0; i < nv; i++) if (F[i * w + 1] < y0 + top) n++;
  const step = Math.max(1, Math.floor(n / max)),
    out = [];
  let k = 0;
  for (let i = 0; i < nv; i++) {
    const o = i * w;
    if (F[o + 1] >= y0 + top || k++ % step) continue;
    const b = i * stride,
      m = B[b + 15];
    out.push(F[o], F[o + 1], F[o + 2], 0, m);
  }
  return new Float32Array(out);
}

export function refit(caps, P, ground) {
  if (!P?.length || !caps.length) return caps;
  const mid = (c) => c.a.map((v, i) => (v + c.b[i]) / 2);
  const holds = (c, o) => {
    if (o === c || o.r >= c.r) return false;
    const m = mid(o),
      d = c.b.map((v, i) => v - c.a[i]),
      q = m.map((v, i) => v - c.a[i]);
    const t = Math.min(
      1,
      Math.max(0, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / Math.max(d[0] ** 2 + d[1] ** 2 + d[2] ** 2, 1e-8)),
    );
    return Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) < c.r + o.r * 0.5;
  };
  caps = caps.filter((c) => caps.filter((o) => holds(c, o)).length < 2);
  const seg = caps.map((c) => {
    const d = [0, 1, 2].map((i) => c.b[i] - c.a[i]),
      L = Math.hypot(...d) || 1e-3,
      n = Math.max(1, Math.round(L / 0.5));
    return { c, d, L, n, bins: Array.from({ length: n }, () => []), cnt: 0 };
  });
  const order = [...seg].sort((a, b) => a.c.r - b.c.r);
  for (let i = 0; i < P.length; i += 5) {
    if (P[i + 4] === 6) continue;
    let best = null,
      bd = 1e9,
      bt = 0;
    for (const s of order) {
      const x = P[i] - s.c.a[0],
        y = P[i + 1] - s.c.a[1],
        z = P[i + 2] - s.c.a[2];
      const t = Math.min(1, Math.max(0, (x * s.d[0] + y * s.d[1] + z * s.d[2]) / (s.L * s.L)));
      const e = Math.hypot(x - s.d[0] * t, y - s.d[1] * t, z - s.d[2] * t) - s.c.r;
      if (e < bd) {
        bd = e;
        best = s;
        bt = t;
      }
      if (e < 0.05) break;
    }
    if (best && bd < Math.max(0.2, best.c.r)) {
      best.bins[Math.min(best.n - 1, (bt * best.n) | 0)].push(i);
      best.cnt++;
    }
  }
  const most = Math.max(...seg.map((s) => s.cnt)),
    out = [];
  for (const s of seg) {
    if (s.cnt < most * 0.15) continue;
    const ax = s.d.map((v) => v / s.L);
    let at = s.bins.map((bin, k) => {
      const t = (k + 0.5) / s.n,
        c0 = s.c.a.map((v, i) => v + s.d[i] * t);
      if (bin.length < 12) return { o: [0, 0, 0], r: s.c.r, c0, ok: false };
      const c = [0, 0, 0];
      for (const i of bin) for (let j = 0; j < 3; j++) c[j] += P[i + j] / bin.length;
      let o = c.map((v, j) => v - c0[j]);
      const sh = o[0] * ax[0] + o[1] * ax[1] + o[2] * ax[2];
      o = o.map((v, j) => v - ax[j] * sh);
      const ol = Math.hypot(...o),
        lim = s.c.r;
      if (ol > lim) o = o.map((v) => (v * lim) / ol);
      const ds = bin
        .map((i) => {
          const x = P[i] - c0[0] - o[0],
            y = P[i + 1] - c0[1] - o[1],
            z = P[i + 2] - c0[2] - o[2],
            w = x * ax[0] + y * ax[1] + z * ax[2];
          return Math.hypot(x - ax[0] * w, y - ax[1] * w, z - ax[2] * w);
        })
        .sort((a, b) => a - b);
      return { o, c0, r: Math.min(Math.max(ds[Math.floor(ds.length * 0.6)], s.c.r * 0.75), s.c.r * 1.6), ok: true };
    });
    for (let k = 0; k < at.length; k++)
      if (!at[k].ok) {
        const nb = at.find((q, j) => q.ok && Math.abs(j - k) < 3) || at.find((q) => q.ok);
        if (nb) {
          at[k].o = nb.o;
          at[k].r = nb.r;
        }
      }
    at = at.map((q, k) => {
      const N = [at[k - 1], q, q, at[k + 1]].filter(Boolean);
      return {
        c: q.c0.map((v, j) => v + N.reduce((a, e) => a + e.o[j], 0) / N.length),
        r: 0.5 * q.r + (0.5 * N.reduce((a, e) => a + e.r, 0)) / N.length,
      };
    });
    const half = s.d.map((v) => v / s.n / 2);
    if (at.length === 1) {
      out.push({ a: at[0].c.map((v, j) => v - half[j]), b: at[0].c.map((v, j) => v + half[j]), r: at[0].r });
      continue;
    }
    for (let k = 0; k < at.length - 1; k++) {
      const p = at[k],
        q = at[k + 1];
      const a = k === 0 ? p.c.map((v, j) => v - half[j]) : p.c,
        b = k === at.length - 2 ? q.c.map((v, j) => v + half[j]) : q.c;
      if (Math.min(a[1] - ground(a[0], a[2]), b[1] - ground(b[0], b[2])) > 2.5) continue;
      out.push({ a, b, r: k === 0 ? p.r : (p.r + q.r) / 2 });
    }
  }
  return out.length ? out : caps;
}

export function refitLegs(fox, caps, max) {
  const R = fox?.rest;
  if (!R?.data || !R.skinIndex) return caps;
  const D = R.data,
    st = fox.skin?.stride || 20,
    lay = fox.skin?.layout || {},
    oP = lay.position ?? 0,
    oF = lay.furLength ?? 3,
    oR = lay.region ?? 15;
  const legs = new Set(caps.filter((c) => c.isLeg).map((c) => c.bone)),
    G = new Map();
  for (let v = 0; v < R.vertexCount; v++) {
    let b = R.skinIndex[v * 4],
      w = R.skinWeight[v * 4];
    for (let k = 1; k < 4; k++)
      if (R.skinWeight[v * 4 + k] > w) {
        w = R.skinWeight[v * 4 + k];
        b = R.skinIndex[v * 4 + k];
      }
    if (!legs.has(b)) continue;
    const reg = Math.round(D[v * st + oR]);
    if (reg === 2 || reg === 8 || reg === 10) continue;
    if (!G.has(b)) G.set(b, []);
    G.get(b).push(v * st);
  }
  const mean = (vs) => {
    const c = [0, 0, 0];
    for (const o of vs) for (let k = 0; k < 3; k++) c[k] += D[o + oP + k] / vs.length;
    return c;
  };
  const axis = (vs, c) => {
    const C = new Float64Array(9);
    for (const o of vs)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) C[i * 3 + j] += (D[o + oP + i] - c[i]) * (D[o + oP + j] - c[j]);
    let a = [0.3, 1, 0.1];
    for (let it = 0; it < 30; it++) {
      a = [0, 1, 2].map((i) => C[i * 3] * a[0] + C[i * 3 + 1] * a[1] + C[i * 3 + 2] * a[2]);
      const l = Math.hypot(...a) || 1;
      a = a.map((x) => x / l);
    }
    return a;
  };
  const along = (o, c, a) => (D[o + oP] - c[0]) * a[0] + (D[o + oP + 1] - c[1]) * a[1] + (D[o + oP + 2] - c[2]) * a[2];
  const fit = (bone, vs, a, ext0, ext1) => {
    const c = mean(vs),
      t = vs.map((o) => along(o, c, a)).sort((x, y) => x - y);
    const ds = vs
      .map((o) => {
        const s = along(o, c, a);
        return Math.sqrt(
          Math.max(0, (D[o + oP] - c[0]) ** 2 + (D[o + oP + 1] - c[1]) ** 2 + (D[o + oP + 2] - c[2]) ** 2 - s * s),
        );
      })
      .sort((x, y) => x - y);
    let fur = 0;
    for (const o of vs) fur += (D[o + oF] || 0) / vs.length;
    const skinR = Math.max(0.008, ds[Math.floor(ds.length * 0.6)]),
      r = skinR + fur * 0.5;
    const t0 = t[Math.floor(t.length * 0.02)],
      t1 = t[Math.floor(t.length * 0.98)],
      m = (t0 + t1) / 2;
    const e0 = Math.min(m, t0 + skinR * ext0),
      e1 = Math.max(m, t1 - skinR * ext1);
    return {
      bone,
      r,
      skinR,
      fur,
      isLeg: true,
      a: c.map((x, k) => x + a[k] * e0),
      b: c.map((x, k) => x + a[k] * e1),
      vol: r * r * (e1 - e0 + 1.33 * r),
    };
  };
  const out = caps.filter((c) => !c.isLeg);
  for (const b of legs) {
    const vs = G.get(b);
    if (!vs || vs.length < 12) {
      out.push(...caps.filter((c) => c.isLeg && c.bone === b));
      continue;
    }
    const c = mean(vs),
      a = axis(vs, c);
    let lo = 1e9,
      hi = -1e9;
    for (const o of vs) {
      const t = along(o, c, a);
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    if (hi - lo > 0.09 && out.length < max - 1) {
      const m = (lo + hi) / 2,
        A = vs.filter((o) => along(o, c, a) < m),
        B = vs.filter((o) => along(o, c, a) >= m);
      if (A.length > 8 && B.length > 8) {
        out.push(fit(b, A, a, 0.5, 0), fit(b, B, a, 0, 0.5));
        continue;
      }
    }
    out.push(fit(b, vs, a, 0.5, 0.5));
  }
  return out.slice(0, max);
}
