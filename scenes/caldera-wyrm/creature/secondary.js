import { BONES, BI } from './rig.js';
import { add, sub, mul, mad, dist, norm, clamp, qrot, qmul, qBetween, cross } from './m.js';
import { LEN, DIR } from './skel.js';
import { bindAnim } from './phys-aero.js';
import { tissue } from './phys-tissue.js';
import { bodyFollow } from './body-follow.js';

export const PADS = [BI.toesL, BI.toesR, BI.wristL, BI.wristR];
export const PAD_ID = ['hindL', 'hindR', 'foreL', 'foreR'];
const TAIL = Array.from({ length: 14 }, (_, i) => BI['tail' + (i + 1)]);
export const NSOFT = 80;

export function physicsHooks(E) {
  const P = E.physics;
  if (!P || P.active === false) return {};
  const c = P.creature || {};
  const f = (n) => (typeof c[n] === 'function' ? c[n].bind(c) : null);
  return {
    padPress: f('padPress'),
    tailOffset: null,
    tailJoints: null,
    tailPress: null,
    flesh: f('flesh'),
    fleshRegions: f('fleshRegions'),
    membraneLoad: f('membraneLoad'),
    membraneFlutter: f('membraneFlutter'),
    membraneDetail: f('membraneDetail'),
    deform: typeof P.deform === 'function' ? P.deform.bind(P) : null,
    wind: f('wind') || (typeof P.wind === 'function' ? (t, p) => P.wind(p, t) : null),
  };
}

const getQ = (X, b) => [X[b * 8], X[b * 8 + 1], X[b * 8 + 2], X[b * 8 + 3]];
const xf = (X, b, p) => add(qrot(getQ(X, b), p), [X[b * 8 + 4], X[b * 8 + 5], X[b * 8 + 6]]);
const put = (X, b, q, H) => {
  const t = sub(H, qrot(q, BONES[b].head));
  X.set([q[0], q[1], q[2], q[3], t[0], t[1], t[2]], b * 8);
};
const lim = (v, m) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return Number.isFinite(l) ? (l > m ? mul(v, m / l) : v) : [0, 0, 0];
};

export function applySecondary(A, H, t, X, ch, out = new Float32Array(NSOFT)) {
  out.fill(0);
  bindAnim(A);
  bodyFollow(A).apply(t, X);
  const press = H.padPress ? H.padPress(t) : null;
  const cs = A.lands && t > A.TD - 0.1 && t < A.TO + 0.3 ? A.contacts(t) : null,
    TS = cs ? tissue(A).at(t) : null;
  for (let j = 0; j < 4; j++) {
    const b = PADS[j],
      pl = A.planes[j];
    let flat = 0,
      splay = 0,
      sink = 0,
      dir = mul(pl.n, -1),
      shear = [0, 0, 0],
      grip = 0;
    const gp = cs && cs[j]?.planted ? sub(cs[j].position, A.origin) : add(pl.p, A.cOff[j]),
      comp = TS ? TS[16 + j * 2] : 0;
    if (press) {
      const p = press[PAD_ID[j]];
      if (!p) continue;
      flat = clamp(p.flatten || 0);
      splay = clamp(p.spread || 0);
      sink = clamp(p.sink || 0, -0.3, 0.4);
      grip = clamp(p.grip || 0);
      if (p.sinkDir) dir = norm(p.sinkDir, dir);
      if (p.shear) shear = lim(p.shear, 0.15);
      flat = Math.max(flat * 0.7, comp);
      splay = Math.max(splay * 0.7, comp);
    } else if (cs && cs[j].load > 0) {
      const l = cs[j].load;
      flat = splay = comp;
      grip = l;
      sink = 0.06 * Math.min(1.5, comp);
      if (H.deform) {
        const c = cs[j].position,
          d = H.deform(c[0], c[2], t);
        if (d && d.dh < 0) sink = Math.min(0.4, -d.dh) * Math.min(1, l * 3);
      }
    }
    out[j] = flat;
    out[4 + j] = splay;
    out.set([...shear, grip], 8 + 4 * j);
    out.set(mul(dir, sink), 64 + 4 * j);
    out.set(
      [
        ...mad(gp, dir, sink),
        flat + splay + grip + Math.abs(shear[1]) + Math.abs(shear[0]) + Math.abs(shear[2]) > 1e-3 ? 1 : 0,
      ],
      24 + 4 * j,
    );
  }
  const J = H.tailJoints && H.tailJoints(t);
  const okJ = J && J.length >= 45 && Array.prototype.every.call(J, Number.isFinite);
  if (okJ) {
    const qs = TAIL.map((b) => getQ(X, b));
    let h = xf(X, TAIL[0], BONES[TAIL[0]].head);
    TAIL.forEach((b, n) => {
      const g = [J[n * 3 + 3] - A.origin[0], J[n * 3 + 4] - A.origin[1], J[n * 3 + 5] - A.origin[2]];
      const cur = qrot(qs[n], DIR[b]),
        want = norm(sub(g, h), cur),
        q = qmul(qBetween(cur, want), qs[n]);
      put(X, b, q, h);
      h = mad(h, want, clamp(dist(g, h), LEN[b] * 0.92, LEN[b] * 1.08));
    });
  } else if (H.tailOffset) {
    const o = H.tailOffset(t);
    if (o)
      TAIL.forEach((b, n) => {
        const v = lim([o[n * 3], o[n * 3 + 1], o[n * 3 + 2]], 6);
        for (let k = 0; k < 3; k++) X[b * 8 + 4 + k] += v[k];
      });
  }
  if (!H.tailPress && A.lands && t > A.TD && t < A.TO + 1)
    TAIL.forEach((b, n) => {
      const c = xf(X, b, BONES[b].tail),
        r = A.tailR[n];
      out[40 + n] = clamp(1 - (c[1] - r - A.gridG(c[0], c[2])) / 0.25) * 0.7;
    });
  const tp = H.tailPress && H.tailPress(t);
  if (tp) for (let n = 0; n < 14; n++) out[40 + n] = clamp(tp[n] || 0);
  const fr = H.fleshRegions && H.fleshRegions(t);
  const fl = fr?.belly || (H.flesh && H.flesh(t));
  if (fl) {
    const v = lim(fl, 0.06);
    for (let k = 0; k < 3; k++) ch[5 + k] = v[k];
  } else for (let k = 5; k < 8; k++) ch[k] *= 0.3;
  out.set(lim(fr?.throat || [ch[5], ch[6], ch[7]], 0.06), 56);
  out.set(lim(fr?.legs || [ch[5], ch[6], ch[7]], 0.06), 60);
  const md = H.membraneDetail && H.membraneDetail(t),
    mf = H.membraneFlutter && H.membraneFlutter(t);
  if (typeof mf === 'number' && Number.isFinite(mf)) ch[2] = clamp(mf, 0, 1.5);
  else if (H.wind) {
    const w = H.wind(t, A.subject(t).position);
    if (w && Number.isFinite(w[0])) ch[2] += Math.min(0.4, Math.hypot(w[0], w[1], w[2]) / 30) * (1 - 0.8 * ch[3]);
  }
  ch[26] = ch[27] = ch[2];
  ch[28] = ch[29] = 0;
  ch[30] = -out[65];
  ch[31] = -out[69];
  ch[32] = -out[73];
  ch[33] = -out[77];
  if (md)
    for (let si = 0; si < 2; si++) {
      if (Number.isFinite(md.flutter?.[si])) ch[26 + si] = clamp(md.flutter[si], 0, 1.5);
      if (Number.isFinite(md.slack?.[si])) ch[28 + si] = clamp(md.slack[si]);
    }
  if (A.__carry) A.__carry.pose(t, X, ch);
  return out;
}

function clawGroups(m, isClaw) {
  const cnt = m.count,
    par = new Int32Array(cnt).fill(-1);
  let any = 0;
  for (let i = 0; i < cnt; i++)
    if (isClaw(i)) {
      par[i] = i;
      any = 1;
    }
  if (!any) return par;
  const find = (i) => {
    while (par[i] !== i) {
      par[i] = par[par[i]];
      i = par[i];
    }
    return i;
  };
  const join = (a, b) => {
    if (par[a] >= 0 && par[b] >= 0) {
      a = find(a);
      b = find(b);
      if (a !== b) par[b] = a;
    }
  };
  const idx = m.index,
    len = idx.length;
  for (let i = 0; i < len; i += 3) {
    const a = idx[i],
      b = idx[i + 1],
      c = idx[i + 2];
    if (par[a] >= 0) {
      if (par[b] >= 0) join(a, b);
      if (par[c] >= 0) join(a, c);
    } else if (par[b] >= 0 && par[c] >= 0) join(b, c);
  }
  const seen = new Map(),
    pos = m.pos;
  for (let i = 0; i < cnt; i++)
    if (par[i] >= 0) {
      const k = `${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)}`;
      if (seen.has(k)) join(seen.get(k), i);
      else seen.set(k, i);
    }
  for (let i = 0; i < cnt; i++) if (par[i] >= 0) par[i] = find(i);
  return par;
}

export function measureContacts(A, body) {
  bindAnim(A);
  if (!A.lands) return;
  const t = A.restT ?? (A.TD + A.TO) / 2,
    X = A.sample(t, new Float32Array(BONES.length * 8)),
    cs = A.contacts(t);
  const spans = [
    [BI.toesL, BI.footL],
    [BI.toesR, BI.footR],
    [BI.clawL, BI.wristL],
    [BI.clawR, BI.wristR],
  ];
  const which = new Int8Array(256).fill(-1);
  spans.forEach((s, j) => s.forEach((b) => (which[b] = j)));
  const pts = [[], [], [], []],
    claws = [[], [], [], []];
  let base = 0;
  for (const m of body) {
    const cnt = m.count,
      bn = m.bones,
      wt = m.weights,
      dom = new Int16Array(cnt).fill(-1);
    for (let i = 0; i < cnt; i++) {
      const i4 = i * 4,
        b0 = bn[i4],
        b1 = bn[i4 + 1],
        b2 = bn[i4 + 2],
        b3 = bn[i4 + 3];
      if (which[b0] < 0 && which[b1] < 0 && which[b2] < 0 && which[b3] < 0) continue;
      let bw = wt[i4],
        db = b0;
      if (wt[i4 + 1] > bw) {
        bw = wt[i4 + 1];
        db = b1;
      }
      if (wt[i4 + 2] > bw) {
        bw = wt[i4 + 2];
        db = b2;
      }
      if (wt[i4 + 3] > bw) db = b3;
      dom[i] = db;
    }
    const grp = clawGroups(m, (i) => dom[i] >= 0 && which[dom[i]] >= 0 && !!m.claws?.(i)),
      G = new Map();
    for (let i = 0; i < cnt; i++) {
      const d0 = dom[i];
      if (d0 < 0) continue;
      const j = which[d0];
      if (j < 0) continue;
      const c = cs[j],
        R = cross(c.forward, [0, 1, 0]),
        p = add(xf(X, d0, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]), A.origin),
        d = sub(p, c.position);
      const q = [d[0] * c.forward[0] + d[2] * c.forward[2], d[0] * R[0] + d[2] * R[2], d[1], grp[i] >= 0];
      pts[j].push(q);
      if (grp[i] >= 0) {
        const k = base + grp[i];
        if (!G.has(k)) {
          G.set(k, []);
          claws[j].push(G.get(k));
        }
        G.get(k).push(q);
      }
    }
    base += cnt;
  }
  pts.forEach((L, j) => {
    if (L.length < 10) return;
    const S = A.contactShapes[j];
    let of = 0,
      or = 0;
    const r = (q) => Math.hypot(q[0] + 0.8, q[1]);
    let tips = claws[j]
      .filter((g) => g.length > 8)
      .map((g) => {
        const a = g.reduce((u, v) => (r(v) > r(u) ? v : u)),
          b = g.reduce((u, v) => (r(v) < r(u) ? v : u));
        return [a[0], a[1], a[2], Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])];
      })
      .filter((q) => q[3] > 0.12 && q[3] < 1.5 && q[2] < 0.6 && q[0] > -0.2);
    const known = tips.length >= 2 && tips.length <= 6;
    const low = L.filter((p) => !(known && p[3]) && p[2] < (j < 2 ? 0.15 : 0.3));
    if (low.length > 10) {
      const fs = low.map((p) => p[0]).sort((a, b) => a - b),
        rs = low.map((p) => p[1]).sort((a, b) => a - b),
        q = (a, u) => a[Math.floor(u * (a.length - 1))];
      S.halfLength = +clamp((q(fs, 0.98) - q(fs, 0.02)) / 2, 0.3, 1.4).toFixed(3);
      S.halfWidth = +clamp((q(rs, 0.98) - q(rs, 0.02)) / 2, 0.25, 1.2).toFixed(3);
      of = (q(fs, 0.98) + q(fs, 0.02)) / 2;
      or = (q(rs, 0.98) + q(rs, 0.02)) / 2;
      A.cOff[j] = mad(mul(cs[j].forward, of), cross(cs[j].forward, [0, 1, 0]), or);
    }
    for (const e of A.events)
      if (e.id === S.id && (e.kind === 'contact' || e.kind === 'release')) e.position = add(cs[j].position, A.cOff[j]);
    if (!known) {
      tips = [];
      for (const p of L.filter((p) => p[2] < 0.6).sort((a, b) => b[0] - a[0])) {
        if (tips.length && tips[0][0] - p[0] > 0.8) break;
        if (tips.every((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) > 0.4 && Math.abs(o[1] - p[1]) > 0.3))
          tips.push([p[0], p[1], p[2], j < 2 ? 0.35 : 0.5]);
        if (tips.length >= (j < 2 ? 4 : 3)) break;
      }
    }
    if (tips.length)
      S.claws = tips
        .sort((a, b) => a[1] - b[1])
        .map((p) => ({ f: +(p[0] - of).toFixed(2), r: +(p[1] - or).toFixed(2), length: +p[3].toFixed(2) }));
  });
}

export function broadenHands(m, len = 1.3, wide = 1.3, tall = 1.25) {
  for (const b of [BI.clawL, BI.clawR]) {
    const o = BONES[b].head,
      d = norm(sub(BONES[b].tail, o)),
      sd = norm(cross([0, 1, 0], d)),
      sole = -0.42;
    for (let i = 0; i < m.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (m.bones[i * 4 + k] === b) w += m.weights[i * 4 + k];
      if (w <= 0) continue;
      const j = i * 3,
        q = [m.pos[j] - o[0], m.pos[j + 1] - o[1], m.pos[j + 2] - o[2]];
      const f = q[0] * d[0] + q[2] * d[2],
        r = q[0] * sd[0] + q[2] * sd[2];
      const piv = 0.4,
        g = clamp((f + 0.3) / 0.7);
      const df = (f - piv) * (len - 1) * w,
        dr = r * (wide - 1) * w * (0.5 + 0.5 * g),
        dy = (q[1] - sole) * (tall - 1) * w * (0.3 + 0.7 * g);
      for (const a of [0, 2]) m.pos[j + a] += d[a] * df + sd[a] * dr;
      m.pos[j + 1] += dy;
      const n = [m.nrm[j], m.nrm[j + 1], m.nrm[j + 2]],
        nf = n[0] * d[0] + n[2] * d[2],
        nr = n[0] * sd[0] + n[2] * sd[2];
      const F = nf / (1 + (len - 1) * w),
        S = nr / (1 + (wide - 1) * w),
        U = n[1] / (1 + (tall - 1) * w),
        il = 1 / (Math.hypot(F, S, U) || 1);
      m.nrm[j] = (d[0] * F + sd[0] * S) * il;
      m.nrm[j + 1] = U * il;
      m.nrm[j + 2] = (d[2] * F + sd[2] * S) * il;
    }
  }
}

export function measureTail(body) {
  const D = TAIL.map(() => 0),
    z0 = BONES[TAIL[0]].tail[2],
    L = LEN[TAIL[0]];
  for (let i = 0; i < body.count; i++) {
    const z = body.pos[i * 3 + 2];
    if (z < z0 - L * 0.5 || Math.abs(body.pos[i * 3]) > 0.5) continue;
    const n = Math.round((z - z0) / L);
    if (n < 0 || n > 13) continue;
    D[n] = Math.max(D[n], BONES[TAIL[n]].tail[1] - body.pos[i * 3 + 1]);
  }
  return D.some((d, n) => n < 8 && d < 0.1)
    ? undefined
    : D.map((d, n) => clamp(d * 0.88, 0.04, BONES[TAIL[n]].r[1] * 1.6 + 0.1));
}
