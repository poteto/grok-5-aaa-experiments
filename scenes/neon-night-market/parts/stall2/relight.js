import { norm, sub, add, len } from './geo.js';
import { GW } from './codec.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const v3 = (x, d = 1) => (x === undefined || x === null ? [d, d, d] : typeof x === 'number' ? [x, x, x] : x);
const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

export function join(a, b) {
  if (!b) return a || {};
  const o = { ...(a || {}) };
  for (const k in b)
    o[k] =
      isObj(o[k]) && isObj(b[k])
        ? join(o[k], b[k])
        : Array.isArray(o[k]) && Array.isArray(b[k]) && (k === 'add' || k === 'zones')
          ? [...o[k], ...b[k]]
          : b[k];
  return o;
}

export function kelvin(K) {
  const t = Math.min(12000, Math.max(1500, K)) / 100;
  let r, g, b;
  r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = [r, g, b].map((x) => (Math.min(255, Math.max(0, x)) / 255) ** 2.2),
    l = lum(c);
  return c.map((x) => x / l);
}
const unit = (c) => {
  const l = lum(c) || 1;
  return c.map((x) => x / l);
};

export function edit(l, e) {
  if (!e) return l;
  if (e === 0 || e === false) e = { gain: 0 };
  else if (typeof e === 'number') e = { gain: e };
  const o = { ...l };
  if (e.pos) o.pos = e.pos.slice();
  if (e.move) o.pos = add(o.pos, e.move);
  for (const k of ['r', 'cone', 'inner', 'reach', 'axis', 'size', 'anim', 'shadow'])
    if (e[k] !== undefined) o[k] = e[k];
  if (e.dir !== undefined) o.dir = e.dir ? norm(e.dir) : undefined;
  if (e.aim) {
    o.dir = norm(sub(e.aim, o.pos));
    o.cone ??= 1.0;
  }
  if (e.cone && e.inner === undefined && !l.inner) o.inner = e.cone / 2;
  let I = e.I ? e.I.slice() : l.I.slice();
  const c = e.K ? kelvin(e.K) : e.c ? unit(e.c) : null;
  if (c) {
    const y = lum(I);
    I = c.map((x) => x * y);
  }
  if (e.E !== undefined) {
    const d = len(sub(e.at || e.aim || [-1.6, 1.43, -3.51], o.pos));
    I = unit(I).map((x) => x * e.E * d * d);
  }
  const k = mul3(v3(e.off ? 0 : e.gain), v3(e.tint));
  o.I = mul3(I, k);
  o.moved = len(sub(o.pos, l.pos));
  return o;
}
export function made(e) {
  const base = { pos: e.pos, r: e.r ?? 0.15, I: [1, 1, 1], reach: e.reach ?? 6 };
  const o = edit(base, { ...e, E: e.I ? e.E : (e.E ?? 1), at: e.at || e.aim || add(e.pos, [0, -1.2, 0]) });
  o.occ = e.occ ?? 0.7;
  o.shadow = e.shadow ? -1 : 0;
  o.id = e.id;
  return o;
}

const find = (E, l) => E && l && (E[l.id] ?? (l.was ? E[l.was] : undefined) ?? (l.group ? E[l.group] : undefined));

export function resolve(H, C) {
  C = C || {};
  const E = C.lamps || {},
    all = H.bakeLights || [];
  const byId = Object.fromEntries(all.map((l) => [l.id, l]));
  const live = (H.live || []).map((l) => {
    if (!l) return l;
    const src = { ...l, was: byId[l.id] && byId[l.id].was };
    const e = find(E, src);
    if (e === undefined) return l;
    const o = edit(src, e);
    o.free = isObj(e) && e.free !== undefined ? e.free : Math.min(1, Math.max(0, (o.moved - 0.15) / 0.8)) * 0.8;
    return o;
  });
  const groups = (H.side && H.side.groups) || [],
    grp = groups.map(() => [1, 1, 1]),
    adds = (C.add || []).map(made),
    moves = [];
  let any = false;
  groups.forEach((G, k) => {
    const mem = all.filter((l) => l.grp === k);
    if (!mem.length) return;
    const ge = E[G[0]] !== undefined && !byId[G[0]] ? E[G[0]] : E['group' + k];
    const a = [0, 0, 0],
      b = [0, 0, 0];
    for (const l of mem) {
      let e = find(E, l) ?? ge;
      if (e === undefined) {
        for (let c = 0; c < 3; c++) {
          a[c] += l.I[c];
          b[c] += l.I[c];
        }
        continue;
      }
      any = true;
      const o = edit(l, e);
      const relit = isObj(e) && (e.live || (o.moved > 0.05 && e.live !== false));
      for (let c = 0; c < 3; c++) {
        a[c] += l.I[c];
        if (!relit) b[c] += o.I[c];
      }
      if (relit) adds.push({ ...o, occ: e.occ ?? 0.7, shadow: e.shadow ? -1 : 0 });
    }
    grp[k] = a.map((x, c) => (x > 1e-6 ? b[c] / x : 1));
  });
  for (const l of all) {
    const e = find(E, l);
    if (e !== undefined && l.live !== 3) moves.push({ l, o: edit(l, e), e });
  }
  const extra = (H.extra || []).map((l) => {
    const src = { ...l, ...(byId[l.id] ? { was: byId[l.id].was } : {}) };
    const e = find(E, src) ?? (byId[l.id] && byId[l.id].grp === 7 ? E.lane : undefined);
    return e === undefined ? l : edit(src, e);
  });
  const zones = (C.zones || []).map((z) => {
    const ext = z.size ? z.size.map((x) => x / 2) : v3(z.r ?? 1);
    return {
      c: z.c,
      ext,
      soft: Math.min(1, Math.max(0.01, z.soft ?? 0.6)),
      shape: (z.size ? 1 : 0) + (z.outside ? 2 : 0),
      col: mul3(v3(z.gain), v3(z.tint)),
      fire: z.fire ?? 1,
      live: z.live ?? 1,
      emit: z.emit ?? 1,
      fill: z.fill ?? 0,
      baked: z.baked ?? 1,
    };
  });
  const practicals = (H.practicals || []).map((l) => {
    const e = find(E, l);
    if (e === undefined) return { ...l };
    const { moved, free, ...o } = edit(l, e);
    if (e.shadow !== undefined) o.shadow = e.shadow;
    return o;
  });
  for (const e of C.add || [])
    if (e.publish) {
      const { moved, occ, shadow, ...o } = made(e);
      practicals.push({ kind: 'other', id: 'added-' + practicals.length, vis: 1, ...o });
    }
  return { live, grp, any, adds, zones, extra, moves, practicals, look: C.look || {} };
}

export function fixtures(D, R, emitId) {
  const S = D.H.side;
  if (!S || !D.tail) return;
  for (const { l, o, e } of R.moves) {
    const f = S.fix[l.id];
    if (!f || !f[1]) continue;
    const idx = new Uint32Array(
      D.tail.buffer.slice(D.tail.byteOffset + S.at + f[0], D.tail.byteOffset + S.at + f[0] + f[1] * 4),
    );
    const d = sub(o.pos, l.pos),
      carry = o.moved > 1e-3 && !(isObj(e) && e.fixture === false);
    const k = o.I.map((x, c) => (l.I[c] > 1e-6 ? x / l.I[c] : 1)),
      km = Math.max(...k);
    for (const i of idx) {
      const q = i * GW;
      if (carry) {
        const up = D.F[q + 1] - l.pos[1],
          w = l.axis ? 1 - Math.min(1, Math.max(0, (up - 0.12) / 0.3)) : 1 - Math.min(1, Math.max(0, (up - 0.2) / 0.3));
        D.F[q] += d[0] * w;
        D.F[q + 1] += d[1] * w;
        D.F[q + 2] += d[2] * w;
      }
      const cw = D.U[q + 6];
      if (cw >>> 24 === emitId) {
        D.F[q + 9] *= Math.max(km, 1e-3);
        if (km > 1e-3) {
          let w = emitId << 24;
          for (let c = 0; c < 3; c++) {
            const v = ((cw >>> (c * 8)) & 255) / 255;
            w |= Math.round(Math.sqrt(Math.min(1, (v * v * k[c]) / km)) * 255) << (c * 8);
          }
          D.U[q + 6] = w >>> 0;
        }
      }
    }
    if (carry) R.pad = Math.max(R.pad || 0, o.moved);
  }
}
