import { clamp, stem, across, unwrap } from './field.js';

const D2R = Math.PI / 180;
const med = (a) => {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[b.length >> 1];
};

function swapper(dev, buf, base, tables, mirror) {
  let shown = 'base';
  return (s, k) => {
    const key = s < 0 ? 'base' : s + ':' + k;
    if (key === shown) return;
    shown = key;
    let D = s < 0 ? base : tables[s];
    if (s >= 0 && k !== 1) D = D.map((v) => v * k);
    dev.queue.writeBuffer(buf, 0, D);
    if (mirror) mirror.set(D);
  };
}

export function travelPx(project, t, pts) {
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (const p of pts) {
    const q = project(t, p);
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    y0 = Math.min(y0, q[1]);
    y1 = Math.max(y1, q[1]);
  }
  return Math.hypot((x1 - x0) * 640, (y1 - y0) * 360);
}
export function summary(list) {
  const near = list.filter((q) => q.d < 14);
  return {
    inView: list.length,
    swingDeg: Math.round(med(list.map((q) => q.swing))),
    leanDeg: Math.round(Math.max(0, ...list.map((q) => q.lean))),
    tipPx: Math.round(med(list.map((q) => q.px))),
    tipPxNear: Math.round(med(near.map((q) => q.px))),
    tipPxMax: Math.round(Math.max(0, ...list.map((q) => q.px))),
    heightM: +med(list.map((q) => q.h)).toFixed(2),
    distM: +med(list.map((q) => q.d)).toFixed(1),
    seenShare: +med(list.map((q) => q.share)).toFixed(2),
  };
}
const samples = (F, n = 24) => Array.from({ length: n + 1 }, (_, k) => F.t0 + (F.len * k) / n);

const CLASS = {
  tentacle: 'tentacle',
  anemTentacleL: 'tentacle',
  bulb: 'tentacle',
  anemBulb: 'tentacle',
  carpet: 'stiff',
  anemCarpet: 'stiff',
  column: 'stiff',
  anemColumn: 'stiff',
  anemColumnL: 'stiff',
  softTrunk: 'colony',
  dendroTrunk: 'colony',
  softTip: 'tip',
  dendroTip: 'tip',
  fan: 'fan',
  seaFan: 'fan',
  whip: 'whip',
  seaWhip: 'whip',
  crinoid: 'crinoid',
  crinoidArm: 'crinoid',
  polyp: 'tip',
};

const KIND = {
  colony: [1.05, 0.4, 1],
  tip: [1.1, 0.45, 1],
  fan: [1.0, 0.45, 1],
  whip: [0.6, 0.8, 1],
  crinoid: [1.0, 0.4, 1],
  tentacle: [0.8, 0.6, 1.1],
  stiff: [1.0, 0.3, 0.25],
};

function chains(N, org, rowOf, delayOf) {
  const a = org.nodeStart,
    b = a + org.nodeCount,
    child = new Uint8Array(b - a);
  for (let i = a; i < b; i++) if (N[i].parent >= a) child[N[i].parent - a] = 1;
  let tips = [],
    H = 0;
  for (let i = a; i < b; i++) {
    if (child[i - a] || N[i].parent < a) continue;
    const r = Math.hypot(N[i].p[0] - org.pos[0], N[i].p[1] - org.pos[1], N[i].p[2] - org.pos[2]);
    H = Math.max(H, r);
    tips.push([i, r]);
  }
  tips = tips.filter((q) => q[1] > 0.75 * H);
  if (!tips.length) return null;
  const step = Math.ceil(tips.length / 6);
  tips = tips.filter((_, k) => k % step === 0).map((q) => q[0]);
  const keep = new Set();
  for (const t of tips) for (let i = t; i >= a && !keep.has(i); i = N[i].parent) keep.add(i);
  const ids = [...keep].sort((x, y) => x - y),
    at = new Map(ids.map((g, k) => [g, k]));
  const L = ids.map((g) => {
    const e = N[g],
      p = at.get(e.parent);
    if (p === undefined) return { p: -1, o: e.p };
    const q = N[e.parent],
      x = e.p[0] - q.p[0],
      y = e.p[1] - q.p[1],
      z = e.p[2] - q.p[2],
      l = Math.hypot(x, y, z);
    return {
      p: p * 7,
      x,
      y,
      z,
      l,
      s: e.s,
      ds: e.ds ?? Math.max(e.s - q.s, 0),
      g: e.gain,
      row: rowOf(e),
      d: delayOf(g),
    };
  });
  const S = new Float64Array(ids.length * 7),
    b0 = [0, 0],
    b1 = [0, 0],
    T = tips.map((t) => at.get(t));
  return {
    H,
    solve(bend, t, G, ax) {
      for (let k = 0; k < L.length; k++) {
        const e = L[k],
          o = k * 7;
        if (e.p < 0) {
          S[o] = e.o[0];
          S[o + 1] = e.o[1];
          S[o + 2] = e.o[2];
          S[o + 3] = S[o + 4] = S[o + 5] = 0;
          S[o + 6] = 1;
          continue;
        }
        let qx = S[e.p + 3],
          qy = S[e.p + 4],
          qz = S[e.p + 5],
          qw = S[e.p + 6];
        const rot = (x, y, z) => {
          const tx = 2 * (qy * z - qz * y),
            ty = 2 * (qz * x - qx * z),
            tz = 2 * (qx * y - qy * x);
          return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
        };
        if (e.l > 1e-7 && e.ds > 0 && e.g) {
          const [tx, ty, tz] = rot(e.x / e.l, e.y / e.l, e.z / e.l);
          bend(e.row, t - e.d, e.s, b1);
          bend(e.row, t - e.d, e.s - e.ds, b0);
          const dx = (b1[0] - b0[0]) * e.g * G,
            dz = (b1[1] - b0[1]) * e.g * G,
            wx = ty * dz,
            wy = tz * dx - tx * dz,
            wz = -ty * dx,
            an = Math.hypot(wx, wy, wz);
          if (an > 1e-7) {
            const m = Math.min(an, 1.5) / 2,
              s = Math.sin(m) / an,
              x = wx * s,
              y = wy * s,
              z = wz * s,
              w = Math.cos(m);
            [qx, qy, qz, qw] = [
              w * qx + x * qw + y * qz - z * qy,
              w * qy - x * qz + y * qw + z * qx,
              w * qz + x * qy - y * qx + z * qw,
              w * qw - x * qx - y * qy - z * qz,
            ];
          }
        }
        const v = rot(e.x, e.y, e.z);
        S[o] = S[e.p] + v[0];
        S[o + 1] = S[e.p + 1] + v[1];
        S[o + 2] = S[e.p + 2] + v[2];
        S[o + 3] = qx;
        S[o + 4] = qy;
        S[o + 5] = qz;
        S[o + 6] = qw;
      }
      return T.map((k) => {
        const o = k * 7,
          qx = S[o + 3],
          qy = S[o + 4],
          qz = S[o + 5],
          qw = S[o + 6];
        const ux = 2 * (qx * qy - qw * qz),
          uy = 1 - 2 * (qx * qx + qz * qz),
          uz = 2 * (qy * qz + qw * qx);
        return [S[o], S[o + 1], S[o + 2], Math.atan2(ux * ax[0] + uz * ax[1], uy)];
      });
    },
  };
}

export function softGrowth(env, mod, M) {
  const { dev, F, T, O, project } = env,
    B = mod?.baked;
  if (!B?.buf || !B.table || !B.slot || !mod.kit?.skel) return null;
  const SEG = B.seg || M?.SEG || 12,
    NT = B.nT || 288,
    RS = NT * SEG * 4;
  if (B.table.length % RS) return null;
  const rows = B.table.length / RS,
    N = mod.kit.skel.nodes,
    names = M?.CLASS_NAMES || [];
  const rowOf = (n) => B.slot[n.probe * B.nC + n.cls];
  const own = !!(B.nodes && B.packed && B.packed.length === N.length * 32);
  const info = Array.from({ length: rows }, () => ({ orgs: [], kind: 'colony', d: 0, n: 0 }));
  const delay = new Float32Array(N.length),
    orgs = [];
  for (const org of mod.kit.orgs) {
    const a = org.nodeStart,
      b = a + (org.nodeCount || 0);
    if (org.disabled || !(b > a)) continue;
    const used = new Set();
    let dm = 0,
      c = 0;
    for (let i = a; i < b; i++) {
      const n = N[i];
      if (n.parent < 0 || !n.gain) continue;
      const r = rowOf(n);
      if (!info[r]) continue;
      used.add(r);
      info[r].kind = CLASS[names[n.cls]] || info[r].kind;
      dm += n.delay || 0;
      c++;
    }
    if (!c) continue;
    dm /= c;
    const mine = 0.12 * Math.sin(org.index * 2.399 + 1);
    for (let i = a; i < b; i++)
      delay[i] = own ? clamp(((N[i].delay || 0) - dm) * 1.5, -0.35, 0.35) + mine : N[i].delay || 0;
    const o = { org, rows: [...used], p: org.centerW || org.pos, G: 1 };
    orgs.push(o);
    for (const r of used) {
      info[r].orgs.push(o);
      info[r].d += own ? 0 : dm;
      info[r].n++;
    }
  }
  for (let r = 0; r < rows; r++) {
    const I = info[r],
      pk = [];
    for (let j = 0; j < NT; j++) {
      const o = r * RS + (j * SEG + SEG - 1) * 4;
      pk.push([Math.hypot(B.table[o], B.table[o + 2]), j]);
    }
    pk.sort((x, y) => x[0] - y[0]);
    const [top, jb] = pk[Math.floor(NT * 0.9)];
    I.top = top;
    I.prof = Array.from({ length: SEG }, (_, k) => {
      const o = r * RS + (jb * SEG + k) * 4;
      return top > 1e-3 ? Math.hypot(B.table[o], B.table[o + 2]) / top : (k / (SEG - 1)) ** 1.2;
    });
  }
  const swing = O.swing * D2R * O.soft;
  const shots = F.map((f) => {
    const common = {};
    const R = info.map((I) => {
      if (!I.n || I.top < 1e-3) return null;
      const [fr, trail, share] = KIND[I.kind] || KIND.colony;
      let st;
      if (I.orgs.length === 1) {
        const p = I.orgs[0].p,
          key = p.join() + I.kind;
        st = common[key] ||= stem(f, f.local(p), {
          f: fr,
          turn: across(f, p, O.across * (I.kind === 'fan' ? 0.6 : 1)),
        });
      } else st = common[I.kind] ||= stem(f, f.open, { f: fr });
      return { st, trail, k: swing * share, d: I.d / I.n };
    });
    const o2 = [0, 0];
    const bend = (r, t, s, o) => {
      const q = R[r];
      if (!q) {
        o[0] = o[1] = 0;
        return o;
      }
      const g = clamp(s, 0, 1),
        x = g * (SEG - 1),
        i = Math.min(SEG - 2, x | 0),
        P = info[r].prof,
        p = (P[i] + (P[i + 1] - P[i]) * (x - i)) * q.k;
      q.st.at(t + q.d - q.trail * g, o2);
      o[0] = o2[0] * p;
      o[1] = o2[1] * p;
      return o;
    };
    return { R, bend };
  });
  const fit = (o, s) => {
    const { R, bend } = shots[s],
      q = o.rows.map((r) => R[r]).find(Boolean);
    if (!q) return null;
    const A = o.C.solve(bend, q.st.lo + 0.3, 1, q.st.axis),
      Bq = o.C.solve(bend, q.st.hi + 0.3, 1, q.st.axis);
    return med(A.map((v, k) => Math.abs(Bq[k][3] - v[3])));
  };
  for (const o of orgs) {
    o.seen = F.map((f) => f.seen(o.p, 30));
    const s = o.seen.findIndex((v) => v.share > 0);
    if (s < 0) continue;
    o.C = chains(N, o.org, rowOf, (i) => delay[i]);
    if (!o.C) continue;
    const got = fit(o, s);
    const want = swing * (o.org.kind === 'anemone' ? 1.1 : 1) * (1 + 0.08 * Math.sin(o.org.index * 5.1));
    if (got > 0.05) o.G = clamp(want / got, 0.5, 1.8);
  }
  const G0 = med(orgs.filter((o) => o.C).map((o) => o.G)) || 1;
  for (const o of orgs) if (!o.C) o.G = G0;
  const tableGain = own ? 1 : G0;
  const tables = shots.map(({ bend }, s) => {
    const f = F[s],
      D = new Float32Array(B.table.length),
      o2 = [0, 0];
    const ts = Array.from({ length: NT }, (_, j) => clamp(unwrap(f, j, NT, T), f.ta, f.tb));
    for (let r = 0; r < rows; r++) {
      if (!shots[s].R[r]) continue;
      for (let j = 0; j < NT; j++)
        for (let k = 0; k < SEG; k++) {
          bend(r, ts[j], k / (SEG - 1), o2);
          const o = r * RS + (j * SEG + k) * 4,
            x = o2[0] * tableGain,
            z = o2[1] * tableGain;
          D[o] = x;
          D[o + 2] = z;
          D[o + 3] = Math.hypot(x, z);
        }
    }
    return D;
  });
  const stats = F.map((f, s) => {
    const list = [],
      ts = samples(f, 18);
    for (const o of orgs) {
      const v = o.seen[s];
      if (!o.C || !v.share || o.org.hidden) continue;
      const q = o.rows.map((r) => shots[s].R[r]).find(Boolean);
      if (!q) continue;
      const G = (own ? o.G : G0) * env.amp,
        run = ts.map((t) => o.C.solve(shots[s].bend, t, G, q.st.axis));
      const per = run[0].map((_, k) => {
        const an = run.map((r) => r[k][3]);
        return {
          swing: (Math.max(...an) - Math.min(...an)) / D2R,
          lean: Math.max(...an.map(Math.abs)) / D2R,
          px: travelPx(
            project,
            v.t,
            run.map((r) => r[k]),
          ),
        };
      });
      list.push({
        swing: med(per.map((e) => e.swing)),
        lean: med(per.map((e) => e.lean)),
        px: med(per.map((e) => e.px)),
        h: o.C.H,
        d: project(v.t, o.p)[2],
        share: v.share,
      });
    }
    return summary(list);
  });
  let nodes = null;
  if (own) {
    nodes = B.packed.slice();
    for (const o of orgs)
      for (let i = o.org.nodeStart; i < o.org.nodeStart + o.org.nodeCount; i++) {
        nodes[i * 32 + 10] *= o.G;
        nodes[i * 32 + 12] = delay[i];
      }
  }
  const swap = swapper(dev, B.buf, B.table, tables);
  let mine = false;
  return {
    count: orgs.length,
    stats,
    show(s, k) {
      swap(s, k);
      if (nodes && mine !== s >= 0) {
        mine = s >= 0;
        dev.queue.writeBuffer(B.nodes, 0, mine ? nodes : B.packed);
      }
    },
  };
}

export function fans(env, items, M) {
  const { F, T, O, project } = env;
  const list = (items || []).filter((d) => d.src && d.org?.rig?.strands && d.site?.origin);
  if (!list.length || !M?.driver) return null;
  const SEG = 12,
    nT = Math.round(T * 10),
    want = O.swing * D2R * O.fans,
    figs = F.map(() => []);
  let cur = -1,
    gain = 1;
  list.forEach((d, i) => {
    const inner = d.src,
      rig = d.org.rig,
      R = rig.rest,
      n = R.length / 3,
      H = d.site.H || 1;
    const p = [d.site.origin[0], d.site.origin[1] + H * 0.5, d.site.origin[2]];
    let tip = 1,
      far = 0;
    for (let k = 1; k < n; k++) {
      const r = Math.hypot(R[k * 3], R[k * 3 + 1], R[k * 3 + 2]);
      if (r > far) {
        far = r;
        tip = k;
      }
    }
    const nz = rig.strands.find((s) => s.normal)?.normal;
    const mine = F.map((f, s) => {
      const st = stem(f, f.local(p), { f: 1.0, lag: 0.08 * (i % 3), turn: across(f, p, O.across * 0.6) });
      const data = new Float32Array(nT * SEG * 2),
        o2 = [0, 0];
      let peak = 1e-3;
      for (let j = 0; j < nT; j++) {
        const t = clamp(unwrap(f, j, nT, T), f.ta, f.tb);
        for (let k = 0; k < SEG; k++) {
          const q = k / (SEG - 1),
            pr = Math.pow(q, 0.9);
          st.at(t - 0.45 * q, o2);
          data[(j * SEG + k) * 2] = o2[0] * pr;
          data[(j * SEG + k) * 2 + 1] = o2[1] * pr;
        }
        if (t >= f.t0 && t <= f.t1)
          peak = Math.max(peak, Math.hypot(data[(j * SEG + SEG - 1) * 2], data[(j * SEG + SEG - 1) * 2 + 1]));
      }
      let ax = st.axis;
      if (nz) {
        const h = Math.hypot(nz[0], nz[2]) || 1;
        ax = [nz[0] / h, nz[2] / h];
      }
      const C = { nT, T, data, seg: SEG, peak };
      const O3 = rig.origin,
        rx = R[tip * 3],
        ry = R[tip * 3 + 1],
        rz = R[tip * 3 + 2];
      const read = (drv, t) => {
        const S = drv.sample(t).strands,
          b = tip * 4,
          x = S[b] - O3[0] - rx,
          z = S[b + 2] - O3[2] - rz;
        return [S[b], S[b + 1], S[b + 2], Math.asin(clamp(((x * ax[0] + z * ax[1]) / (far || 1)) * 1.45, -0.99, 0.99))];
      };
      const tl = f.t0 + clamp(st.lo + 0.3 - f.t0, 0, f.len - 0.01),
        th = f.t0 + clamp(st.hi + 0.3 - f.t0, 0, f.len - 0.01);
      let g = want * peak;
      const probe = M.driver(rig, [C], [g], 0),
        got = Math.abs(read(probe, th)[3] - read(probe, tl)[3]);
      if (got > 0.05) g *= clamp((want * (1 + 0.06 * Math.sin(i * 7.1))) / got, 0.6, 1.8);
      const cache = {};
      const get = (k) => (cache[k] ||= M.driver(rig, [C], [Math.max(1e-5, g * k)], 0));
      const v = f.seen(p, 30);
      if (v.share > 0 && d.on !== false) {
        const run = samples(f, 18).map((t) => read(get(env.amp), Math.min(t, f.t1 - 0.01))),
          an = run.map((r) => r[3]);
        figs[s].push({
          swing: (Math.max(...an) - Math.min(...an)) / D2R,
          lean: Math.max(...an.map(Math.abs)) / D2R,
          px: travelPx(project, v.t, run),
          h: H,
          d: project(v.t, p)[2],
          share: v.share,
        });
      }
      return get;
    });
    d.src = {
      ...inner,
      sample(t) {
        return cur < 0 ? inner.sample(t) : mine[cur](gain).sample(t);
      },
    };
    d.last = NaN;
  });
  return {
    count: list.length,
    stats: figs.map(summary),
    show(s, k) {
      if (s !== cur || k !== gain) {
        cur = s;
        gain = k;
        for (const d of list) d.last = NaN;
      }
    },
  };
}

export function lifeGrowth(env, mod, M) {
  const { dev, F, T, O, project } = env,
    H = mod?.f10;
  if (!H?.buf || !H.motion?.data || !H.D?.head?.drivers) return null;
  const drivers = H.D.head.drivers,
    nT = H.motion.M,
    base = H.motion.data.slice(),
    L = 3,
    RS = nT * L * 4,
    K8 = 8;
  if (base.length !== drivers.length * RS) return null;
  const S = H.D.strands,
    nS = S ? S.length / 20 : 0,
    RN = H.D.nodes ? new Float32Array(H.D.nodes.buffer, H.D.nodes.byteOffset, H.D.nodes.length) : null;
  const own = !!(H.strands && S),
    S2 = own ? S.slice() : S;
  if (own) for (let i = 0; i < nS; i++) S2[i * 20 + 5] *= 0.4;
  const LAG = 0.9,
    lead = own ? 0.15 : 0.05;
  const groups = new Map(),
    keyOf = drivers.map((d) => d.p.map((v) => Math.round(v)).join());
  if (S && RN)
    for (const c of H.D.head.chunks || [])
      for (let k = 0; k < (c.n || 0); k += 7) {
        const i = c.s + k,
          o = i * 20,
          r = S[o + 16] > 0 ? S[o + 18] | 0 : S[o + 4] | 0;
        if (r >= drivers.length || !(S[o + 16] > 0 || S[o + 7] > 0)) continue;
        const g = groups.get(keyOf[r]) || groups.set(keyOf[r], { p: drivers[r].p, list: [] }).get(keyOf[r]);
        if (g.list.length < 5) g.list.push(i);
      }
  const old = drivers.map((d, r) => {
    const v = [];
    for (let j = 0; j < nT; j++) {
      const o = r * RS + (j * L + 2) * 4;
      v.push(Math.hypot(base[o], base[o + 2]));
    }
    v.sort((x, y) => x - y);
    return v[Math.floor(nT * 0.95)];
  });
  const byKind = {};
  drivers.forEach((d, r) => (byKind[d.kind] ||= []).push(old[r]));
  for (const k in byKind) byKind[k] = med(byKind[k]);
  const tables = [],
    stats = [];
  for (const f of F) {
    const D = new Float32Array(base.length),
      hz = nT / T,
      M0 = Math.ceil((f.tb - f.ta) * hz),
      W = new Float64Array(M0 * 3),
      out = new Float32Array(M0 * L * 4);
    const idx = Array.from({ length: nT }, (_, j) => clamp(Math.round((unwrap(f, j, nT, T) - f.ta) * hz), 0, M0 - 1));
    const k0 = Math.round((f.t0 - f.ta) * hz),
      k1 = Math.min(M0 - 1, Math.round((f.t1 - f.ta) * hz));
    const u = [0, 0, 0],
      keep = [],
      axes = [];
    drivers.forEach((d, r) => {
      const v = f.seen(d.p, 34, 1.3);
      const get = v.share > 0 ? f.local(d.p) : f.open,
        [c, s] = across(f, d.p, O.across);
      const ax = f.axis[0] * c - f.axis[1] * s,
        az = f.axis[0] * s + f.axis[1] * c;
      axes.push([ax, az]);
      const K = M?.KINDS?.[d.kind] || M?.KINDS?.stem,
        lag = 0.1 * Math.sin(r * 2.4) - lead;
      if (K && M.simulate && M.rod) {
        const g = (0.5 / f.ref) * clamp(d.ex ?? 1, 0.8, 1.2);
        for (let k = 0; k < M0; k++) {
          get(f.ta + k / hz - lag, u);
          const x = u[0] * g,
            z = u[2] * g;
          W[k * 3] = x * c - z * s;
          W[k * 3 + 1] = u[1] * g * 0.5;
          W[k * 3 + 2] = x * s + z * c;
        }
        M.simulate(M.rod(K, d.vary ?? 1, d.gain ?? 1), W, M0, M0 / hz, out, 0, K.amp, 2);
      } else {
        const st = stem(f, get, { f: 0.8, lag, turn: [c, s] }),
          o2 = [0, 0];
        for (let k = 0; k < M0; k++)
          for (let l = 0; l < L; l++) {
            const q = (l + 1) / L;
            st.at(f.ta + k / hz - 0.4 * q, o2);
            const o = (k * L + l) * 4;
            out[o] = o2[0] * q ** 1.6;
            out[o + 2] = o2[1] * q ** 1.6;
            out[o + 3] = 0;
          }
      }
      let lo = 1e9,
        hi = -1e9;
      for (let k = k0; k <= k1; k++) {
        const o = (k * L + 2) * 4,
          a = out[o] * ax + out[o + 2] * az;
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      const want = 2 * (byKind[d.kind] || 1.2) * O.growth * (O.swing / 68) * (1 + 0.08 * Math.sin(r * 3.7));
      const sc = hi - lo > 0.02 ? clamp(want / (hi - lo), 0.4, 3) : 0,
        dc = ((lo + hi) / 2) * 0.9;
      for (let k = 0; k < M0; k++)
        for (let l = 0; l < L; l++) {
          const o = (k * L + l) * 4,
            q = ((l + 1) / L) ** 1.6;
          out[o] = (out[o] - ax * dc * q) * sc;
          out[o + 2] = (out[o + 2] - az * dc * q) * sc;
        }
      keep.push(out.slice());
    });
    const mo = (r, t, q, e) => {
      const A = keep[r];
      if (!A) return 0;
      const k = clamp(Math.round((t - f.ta) * hz), 0, M0 - 1),
        g = clamp(q, 0, 1) * L,
        l1 = Math.min(L - 1, g | 0),
        w = g - l1,
        o = (k * L + l1) * 4 + e;
      return (l1 ? A[o - 4] : 0) * (1 - w) + A[o] * w;
    };
    const pose = (i, t, G) => {
      const o = i * 20,
        P = [];
      let prev = null,
        rest = null;
      for (let k = 0; k < K8; k++) {
        const q = k / (K8 - 1),
          b = (i * K8 + k) * 4,
          R = [S[o] + RN[b], S[o + 1] + RN[b + 1], S[o + 2] + RN[b + 2]];
        let dx = 0,
          dz = 0;
        if (S[o + 7] > 0) {
          const r = S[o + 4] | 0,
            m = S[o + 8] + (S[o + 9] - S[o + 8]) * q,
            g = S[o + 7] * S[o + 6];
          dx += mo(r, t, m, 0) * g;
          dz += mo(r, t, m, 2) * g;
        }
        if (S[o + 16] > 0) {
          const r = S[o + 18] | 0,
            tt = t + S2[o + 5] - q * LAG,
            g = S[o + 16] * S[o + 17];
          dx += mo(r, tt, q, 0) * g;
          dz += mo(r, tt, q, 2) * g;
        }
        let X = [R[0] + dx * G, R[1], R[2] + dz * G];
        if (k) {
          const l = Math.hypot(R[0] - rest[0], R[1] - rest[1], R[2] - rest[2]),
            e = [X[0] - prev[0], X[1] - prev[1], X[2] - prev[2]],
            el = Math.hypot(...e) || 1e-6;
          X = [0, 1, 2].map((a) => prev[a] + (e[a] / el) * l);
        }
        P.push(X);
        prev = X;
        rest = R;
      }
      return P;
    };
    const ts = samples(f, 20);
    const measure = (g, G, t) => {
      const per = g.list.map((i) => {
        const o = i * 20,
          b0 = i * K8 * 4,
          b1 = b0 + (K8 - 1) * 4,
          len = Math.hypot(RN[b1] - RN[b0], RN[b1 + 1] - RN[b0 + 1], RN[b1 + 2] - RN[b0 + 2]) || 0.1;
        const [ax, az] = axes[S[o + 16] > 0 ? S[o + 18] | 0 : S[o + 4] | 0] || f.axis;
        const run = ts.map((tt) => pose(i, tt, G));
        const an = run.map(
          (P) =>
            2 *
            Math.asin(
              clamp(
                ((P[K8 - 1][0] - P[0][0] - (RN[b1] - RN[b0])) * ax +
                  (P[K8 - 1][2] - P[0][2] - (RN[b1 + 2] - RN[b0 + 2])) * az) /
                  (2 * len),
                -1,
                1,
              ),
            ),
        );
        return {
          swing: (Math.max(...an) - Math.min(...an)) / D2R,
          lean: Math.max(...an.map(Math.abs)) / D2R,
          px:
            t === null
              ? 0
              : travelPx(
                  project,
                  t,
                  run.map((P) => P[K8 - 1]),
                ),
          h: len,
        };
      });
      return {
        swing: med(per.map((e) => e.swing)),
        lean: med(per.map((e) => e.lean)),
        px: med(per.map((e) => e.px)),
        h: med(per.map((e) => e.h)),
      };
    };
    const figs = [],
      wantDeg = O.swing * O.growth,
      mostDeg = Math.min(48, wantDeg * 0.7);
    let gi = 0;
    for (const [key, g] of groups) {
      gi++;
      const w = f.seen(g.p, 30);
      if (!w.share || !(wantDeg > 0)) continue;
      const want = wantDeg * (1 + 0.06 * Math.sin(gi * 4.3));
      let G = 1;
      for (let it = 0; it < 3; it++) {
        const m = measure(g, G, null);
        if (m.swing < 2) break;
        G = clamp(G * Math.min(want / m.swing, mostDeg / Math.max(1, m.lean)), 0.4, 2.2);
      }
      drivers.forEach((_, r) => {
        if (keyOf[r] === key) {
          const A = keep[r];
          for (let o = 0; o < A.length; o += 4) {
            A[o] *= G;
            A[o + 2] *= G;
          }
        }
      });
      figs.push({ ...measure(g, env.amp, w.t), d: project(w.t, g.p)[2], share: w.share });
    }
    keep.forEach((A, r) => {
      for (let j = 0; j < nT; j++) D.set(A.subarray(idx[j] * L * 4, (idx[j] + 1) * L * 4), r * RS + j * L * 4);
    });
    tables.push(D);
    stats.push(summary(figs));
  }
  const swap = swapper(dev, H.buf, base, tables, H.motion.data);
  let mine = false;
  return {
    count: groups.size || drivers.length,
    stats,
    show(s, k) {
      swap(s, k);
      if (own && mine !== s >= 0) {
        mine = s >= 0;
        dev.queue.writeBuffer(H.strands, 0, mine ? S2 : S);
      }
    },
  };
}
