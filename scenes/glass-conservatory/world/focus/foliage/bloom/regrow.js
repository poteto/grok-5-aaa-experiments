import {
  Out,
  cluster,
  clivia,
  cliviaBud,
  impatiens,
  impBud,
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  len,
  norm,
  clamp,
} from './forms.js';

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const near = (a, b, e = 0.004) => Math.abs(a - b) < e;
const hash = (p) =>
  (Math.imul(Math.round(p[0] * 997), 73856093) ^
    Math.imul(Math.round(p[1] * 991), 19349663) ^
    Math.imul(Math.round(p[2] * 983), 83492791)) >>>
  0;

function find(g, act) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    C = g.color,
    E = g.extra,
    I = g.index,
    nv = P.length / 3;
  const at = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]],
    nr = (v) => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
  const kindOf = (v) => {
    const e = v * 4;
    if (E[e] !== 4) return 0;
    const c = E[e + 2] >> 5,
      a = E[e + 1];
    if (act && c === 15 && near(a, 0.4)) return 4;
    if (!near(a, 0.35)) return 0;
    return c === 15 ? 1 : c === 16 ? 2 : c === 21 ? 3 : 0;
  };
  let live = null;
  const out = [];
  for (let v = 0; v < nv; v++) {
    if (E[v * 4] !== 4) continue;
    const k = kindOf(v);
    if (!k) continue;
    let e = v + 1;
    while (e < nv && kindOf(e) === k) e++;
    if (!live) {
      live = new Uint8Array(nv);
      for (let i = 0; i < I.length; i++) live[I[i]] = 1;
    }
    let cnt = 0;
    for (let i = v; i < e; i++) cnt += live[i];
    const f = cnt > (e - v) * 0.6 ? read(k, v, e) : null;
    if (f) out.push({ ...f, k, v, e, tag: Math.floor(E[v * 4 + 2]) });
    v = e;
  }
  return out;
  function mean(a, b, fn = at, ok = () => true) {
    let s = [0, 0, 0],
      n = 0;
    for (let i = a; i < b; i++)
      if (ok(i)) {
        s = add(s, fn(i));
        n++;
      }
    return n ? mul(s, 1 / n) : null;
  }
  function read(k, v, e) {
    const n = e - v,
      capped = v > 3 && near(U[v * 2 - 2], 0.7) && near(U[v * 2 - 1], 1),
      tip = capped ? at(v - 1) : null;
    const isBud = near(U[v * 2], 0.5) && near(U[v * 2 + 1], 0.05) && near(U[e * 2 - 1], 0.95);
    if (k === 1) {
      if (!near(U[v * 2 + 1], 0.1)) return null;
      let j = v + 1;
      while (j < e && near(U[j * 2 + 1], 0.8)) j++;
      if (j >= e || j - v < 5) return null;
      const d = sub(at(v), at(j)),
        sc = len(d) / (0.022 * 0.84 * 0.93 + 0.003);
      if (!(sc > 0.3 && sc < 3)) return null;
      const up = norm(d);
      return { o: mad(at(j), up, 0.003 * sc), up, R: 0.022 * 1.3 * sc };
    }
    if (k === 4) {
      const a = v - 35;
      if (a < 0 || U[a * 2 + 1] !== 0 || !near(U[v * 2 - 1], 1)) return null;
      const p0 = mean(a, a + 6),
        p1 = mean(a + 7, a + 13),
        p4 = mean(a + 28, a + 34),
        R = len(sub(p4, p0)) / 0.95;
      if (!(R > 0.012 && R < 0.1)) return null;
      return { o: p1, up: norm(sub(p4, p0)), R, core: a };
    }
    if (isBud) {
      const d = sub(at(e - 1), at(v)),
        L = len(d);
      return L > 0.004 && L < 0.12 ? { o: at(v), up: norm(d), R: L, bud: true } : null;
    }
    if (n < 16) return null;
    if (k === 2) {
      const b = mean(v, e, at, (i) => U[i * 2 + 1] < 0.01),
        t = mean(v, e, at, (i) => U[i * 2 + 1] > 0.95);
      if (!b || !t) return null;
      let L = 0;
      for (let i = v; i < e; i++) L = Math.max(L, len(sub(at(i), b)));
      return L > 0.015 && L < 0.15
        ? { o: b, up: norm(sub(t, b)), R: L * 1.12, hub: capped ? mean(v - 4, v - 1) : b }
        : null;
    }
    if (k === 3) {
      let up = norm(mean(v, e, nr));
      if (n > 40) up = mul(up, -1);
      const c = mean(v, e),
        b = tip || mean(v, e, at, (i) => U[i * 2 + 1] < 0.01) || c;
      let R = 0;
      for (let i = v; i < e; i++) {
        const d = sub(at(i), b);
        R = Math.max(R, len(mad(d, up, -dot(d, up))));
      }
      return R > 0.008 && R < 0.06 ? { o: b, up, R: R * 0.95 } : null;
    }
    return null;
  }
}

function grow(g, list, opt) {
  const M = new Out(),
    W = g.wind,
    C = g.color;
  const umbels = [];
  for (const f of list)
    if (f.k === 2) {
      const h = f.hub || f.o;
      let u = umbels.find((u) => len(sub(u.h, h)) < 0.09);
      if (!u) umbels.push((u = { h, n: 0, r: rng(hash(h) + 7) }));
      if (!u.n) {
        u.stage = u.r.r(0.75, 1.1);
        u.tint = [u.r.r(-0.15, 0.15), u.r.r(0.92, 1.06)];
      }
      f.u = u;
      f.j = u.n++;
    }
  let nth = 0;
  for (const f of list) {
    let ao = 0,
      w1 = 0,
      w2 = 0;
    for (let i = f.v; i < f.e; i++) {
      ao += C[i * 4 + 3];
      w1 = Math.max(w1, W[i * 4]);
      w2 = Math.max(w2, W[i * 4 + 2]);
    }
    ao /= f.e - f.v;
    const w0 = Array.from(W.subarray(f.v * 4, f.v * 4 + 4));
    M.begin(f.v, w0, [Math.max(0, w1 - w0[0]), Math.max(0, w2 - w0[2])], f.tag, clamp(ao * 1.08, 0.5, 1));
    const r = rng(hash(f.o) ^ (f.tag * 2654435761)),
      q = opt.q(f.o);
    if (f.k === 1 || f.k === 4) {
      const seat = !!opt.seat && len(sub(mad(f.o, f.up, 0.8 * f.R), opt.seat)) < 0.02;
      const stage = [0.95, 0.6, 1.1, 0.8, 1.0, 0.5, 1.2, 0.85][(nth++ + (f.tag % 8)) % 8] + r.r(-0.08, 0.08);
      cluster(M, f.o, f.up, f.R, { r, q, stage, seat, look: opt.look });
    } else if (f.k === 2) {
      const tint = [f.u.tint[0] + r.g(0.05), f.u.tint[1] * r.r(0.93, 1.06)];
      if (f.bud) cliviaBud(M, f.o, f.up, f.R, { r, q, tint });
      else {
        const x = r();
        clivia(M, f.o, norm(add(f.up, r.v(0.08))), f.R * r.r(0.92, 1.08), {
          r,
          q,
          tint,
          open: clamp(x < 0.2 ? r.r(0.35, 0.6) : f.u.stage * r.r(0.85, 1.15), 0.3, 1.15),
        });
      }
    } else {
      const tint = [((f.tag % 32) / 31 - 0.5) * 0.3 + r.g(0.05), r.r(0.9, 1.08)];
      if (f.bud) impBud(M, f.o, f.up, f.R, { r, q, tint });
      else
        impatiens(M, f.o, norm(add(f.up, r.v(0.1))), f.R * r.r(0.92, 1.1), {
          r,
          q,
          tint,
          open: r() < 0.18 ? r.r(0.4, 0.65) : r.r(0.85, 1.1),
        });
    }
  }
  return M;
}

function cut(g, list) {
  const drop = new Uint8Array(g.position.length / 3);
  for (const f of list) drop.fill(1, f.core ?? f.v, f.e);
  const I = g.index,
    J = new Uint32Array(I.length);
  let n = 0;
  for (let i = 0; i < I.length; i += 3)
    if (!drop[I[i]]) {
      J[n++] = I[i];
      J[n++] = I[i + 1];
      J[n++] = I[i + 2];
    }
  return J.slice(0, n);
}
const usable = (p) =>
  p.mat === 'leaf' &&
  !p.material &&
  !p.instances &&
  !p.far &&
  p.geometry &&
  Object.keys(CH).every((k) => p.geometry[k]) &&
  p.geometry.index;

export function regrowParts(parts, q, stats) {
  const out = [];
  for (const p of parts) {
    const list = usable(p) && !p.rig && !p.skin && !p.geometry.skin ? find(p.geometry) : [];
    if (!list.length) {
      out.push(p);
      continue;
    }
    const g = grow(p.geometry, list, { q }).build();
    stats.n += list.length;
    stats.tris += g.index.length / 3;
    if (stats.list) stats.list.push(...list);
    out.push({ ...p, geometry: { ...p.geometry, index: cut(p.geometry, list) } });
    out.push({ name: p.name + '-bloom', mat: 'leaf', geometry: g, doubleSided: true, gen: p.gen });
  }
  return out;
}

export function regrowAct(act, stats) {
  const an = act.data?.anchors?.find((a) => a.landAt >= 0),
    seat = an
      ? mad([an.data[0], an.data[1], an.data[2]], [an.data[3], an.data[4], an.data[5]], -(an.seatLift || 0))
      : act.focus?.center;
  const look = act.view?.eye ? norm(sub(act.view.at, act.view.eye)) : null;
  act.parts = act.parts.map((p) => {
    if (!usable(p) || !p.bind) return p;
    const g = p.geometry,
      list = find(g, true);
    if (!list.length) return p;
    const M = grow(g, list, { q: (o) => (seat && len(sub(o, seat)) < 0.1 ? 2 : 1), seat, look }),
      h = M.build(),
      nv = g.position.length / 3,
      G = { ...g };
    for (const [k, s] of Object.entries(CH)) {
      const a = new Float32Array((nv + M.n) * s);
      a.set(g[k]);
      a.set(h[k], nv * s);
      G[k] = a;
    }
    const J = cut(g, list);
    G.index = new Uint32Array(J.length + h.index.length);
    G.index.set(J);
    for (let i = 0; i < h.index.length; i++) G.index[J.length + i] = h.index[i] + nv;
    const bind = new Float32Array((nv + M.n) * 3);
    bind.set(p.bind);
    const skin = p.skin ? new Float32Array((nv + M.n) * 2) : null;
    if (skin) skin.set(p.skin);
    const P = g.position,
      Q = h.position;
    list.forEach((f, j) => {
      const a = M.from[j][0],
        b = j + 1 < list.length ? M.from[j + 1][0] : M.n,
        st = Math.max(1, ((f.e - f.v) / 600) | 0);
      for (let i = a; i < b; i++) {
        let best = f.v,
          bd = 1e9;
        const x = Q[i * 3],
          y = Q[i * 3 + 1],
          z = Q[i * 3 + 2];
        for (let v = f.v; v < f.e; v += st) {
          const dx = P[v * 3] - x,
            dy = P[v * 3 + 1] - y,
            dz = P[v * 3 + 2] - z,
            d = dx * dx + dy * dy + dz * dz;
          if (d < bd) {
            bd = d;
            best = v;
          }
        }
        for (let c = 0; c < 3; c++) bind[(nv + i) * 3 + c] = p.bind[best * 3 + c];
        if (skin) {
          skin[(nv + i) * 2] = p.skin[best * 2];
          skin[(nv + i) * 2 + 1] = p.skin[best * 2 + 1];
        }
      }
    });
    stats.n += list.length;
    stats.tris += h.index.length / 3;
    if (stats.list) stats.list.push(...list.map((f) => ({ ...f, act: 1 })));
    return { ...p, geometry: G, bind, ...(skin ? { skin } : {}) };
  });
}
