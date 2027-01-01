import * as Light from '../../plan/light.js';
import * as Shots from '../../shots.js';

const S = Light.SUN_DIR,
  U = Light.SUN_U || [0, 0, 1],
  V = Light.SUN_V || [0, 1, 0];
const su = (x, z) => x * U[0] + z * U[2],
  sv = (x, y, z) => x * V[0] + y * V[1] + z * V[2],
  st = (x, y, z) => x * S[0] + y * S[1] + z * S[2];
const depthFor = (k) => -Math.log(1 - Math.min(0.93, Math.max(0, k)));
export const isGuest = (p) =>
  !!p &&
  !p.instances &&
  p.geometry?.index?.length > 3 &&
  !!p.geometry.position &&
  p.mat !== 'bark' &&
  (/_vine$/.test(p.hrFol || '') || (!p.hrFol && /^at-vine/.test(p.name || '')));

function depths(c = 0.3) {
  const M = new Map(),
    A = c * c,
    key = (x, y, z) => Math.floor(su(x, z) / c) * 4096 + Math.floor(sv(x, y, z) / c);
  return {
    key,
    add(k, a) {
      M.set(k, (M.get(k) || 0) + a / A);
    },
    get: (k) => M.get(k) || 0,
  };
}
const ck = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;

export function survey(parts, c = 0.2) {
  const M = new Map(),
    D = depths(),
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let total = 0;
  for (const p of parts) {
    const P = p.geometry.position,
      I = p.geometry.index,
      E = p.geometry.extra;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        d = I[t + 2];
      if (E && E[a * 4] >= 2.9 && E[a * 4] < 3.99) continue;
      const ax = P[a * 3],
        ay = P[a * 3 + 1],
        az = P[a * 3 + 2],
        ux = P[b * 3] - ax,
        uy = P[b * 3 + 1] - ay,
        uz = P[b * 3 + 2] - az,
        vx = P[d * 3] - ax,
        vy = P[d * 3 + 1] - ay,
        vz = P[d * 3 + 2] - az;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = Math.hypot(nx, ny, nz);
      if (l < 1e-10) continue;
      const ar = l / 2,
        x = ax + (ux + vx) / 3,
        y = ay + (uy + vy) / 3,
        z = az + (uz + vz) / 3,
        k = ck(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c));
      M.set(k, (M.get(k) || 0) + ar);
      total += ar;
      if (y > 0.9) D.add(D.key(x, y, z), ar * Math.max(0.25, Math.abs(nx * S[0] + ny * S[1] + nz * S[2]) / l));
      if (x < lo[0]) lo[0] = x;
      if (y < lo[1]) lo[1] = y;
      if (z < lo[2]) lo[2] = z;
      if (x > hi[0]) hi[0] = x;
      if (y > hi[1]) hi[1] = y;
      if (z > hi[2]) hi[2] = z;
    }
  }
  const memo = new Map();
  const near = (x, y, z, r = 1) => {
    const k = ck(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)),
      mk = k * 4 + r;
    let s = memo.get(mk);
    if (s !== undefined) return s;
    s = 0;
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) for (let q = -r; q <= r; q++) s += M.get(k + i * 1048576 + j * 1024 + q) || 0;
    memo.set(mk, s);
    return s;
  };
  return { M, D, c, lo, hi, total, near };
}

function wanted(x, y, z) {
  let w = 0;
  const t = st(x, y, z);
  for (const o of Light.COVER || []) {
    if (t < o.t0 - 0.5) continue;
    const d = Light.openD(o, x, y, z, 0);
    if (d > 0.4) continue;
    w = Math.max(w, depthFor(o.k ?? 0.8) * Math.min(1, (0.4 - d) / 0.8));
  }
  for (const o of Light.OPENINGS || []) {
    const r = o.rim ?? (o.at[2] < -9 ? 0 : 0.8);
    if (r < 0.5) continue;
    const d = Light.openD(o, x, y, z, 0);
    if (d > -0.1 && d < 1.6) w = Math.max(w, depthFor(0.88 * r * Math.min(1, (1.6 - d) / 0.5)));
  }
  return w;
}

const eyes = () =>
  (Shots.SHOTS || [])
    .filter((s) => s && !s.staged && s.p0 && s.q0)
    .map((s) => s.p0.map((v, i) => (v + (s.p1 || s.p0)[i]) / 2));

export function makeRoom(rec, G, spans = {}, o = {}) {
  const A = rec.leaves,
    B = rec.sprays,
    ns = B.length / 16,
    rep = { leaves: 0, sprays: 0, held: 0, area: 0 };
  if (!G.total) return rep;
  const inSpan = (k, s) => !!s && k >= s[0] && k < s[1];
  const pad = 1.0,
    lo = G.lo,
    hi = G.hi,
    E = eyes(),
    reach = o.reach ?? 0.6;
  const give = o.give ?? 2.5,
    R = 0.8,
    rk = (x, y, z) => ck(Math.floor(x / R), Math.floor(y / R), Math.floor(z / R)),
    room = new Map();
  for (const [k, a] of G.M) {
    const i = Math.floor(k / 1048576) - 512,
      j = (Math.floor(k / 1024) % 1024) - 512,
      q = (k % 1024) - 512,
      r = rk((i + 0.5) * G.c, (j + 0.5) * G.c, (q + 0.5) * G.c);
    room.set(r, (room.get(r) || 0) + a * give);
  }
  const nb = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) for (let q = -1; q <= 1; q++) nb.push(i * 1048576 + j * 1024 + q);
  nb.sort((a, b) => Math.abs(a) - Math.abs(b));
  const left = (r) => {
    let s = 0;
    for (const e of nb) s += room.get(r + e) || 0;
    return s;
  };
  const spend = (r, a) => {
    for (const e of nb) {
      const v = room.get(r + e);
      if (!v) continue;
      const t = Math.min(v, a);
      room.set(r + e, v - t);
      a -= t;
      if (a <= 0) break;
    }
  };
  const D = depths(),
    cand = [];
  const leafA = (i) =>
    A[i + 3] * A[i + 7] * 0.65 * Math.max(0.25, Math.abs(A[i + 8] * S[0] + A[i + 9] * S[1] + A[i + 10] * S[2]));
  for (let k = 0; k < ns; k++) {
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    if (!n || rec.hidden?.[k]) continue;
    const x = (B[b] + B[b + 4]) / 2,
      y = (B[b + 1] + B[b + 5]) / 2,
      z = (B[b + 2] + B[b + 6]) / 2;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      if (A[i + 12] > 5 || A[i + 1] < 0.9) continue;
      const h = A[i + 3] * 0.5;
      D.add(D.key(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h), leafA(i));
    }
    if (x < lo[0] - pad || y < lo[1] - pad || z < lo[2] - pad || x > hi[0] + pad || y > hi[1] + pad || z > hi[2] + pad)
      continue;
    const vine = inSpan(k, spans.vines),
      tree = inSpan(k, spans.trees);
    let hit = 0,
      m = 0,
      ar = 0,
      g = 0;
    for (let j = 0; j < n; j += 3) {
      const i = (f + j) * 16;
      if (A[i + 12] > 5) continue;
      m++;
      ar += A[i + 3] * A[i + 7] * 1.95;
      const v = G.near(A[i], A[i + 1], A[i + 2], 1);
      g += v;
      if (v > 0.04) hit++;
    }
    if (!m) continue;
    let crowd = hit / m,
      gx = x,
      gy = y,
      gz = z;
    g /= m;
    if (crowd < 0.5)
      for (const e of E) {
        if (e[2] < -9.25 !== z < -9.25) continue;
        const dx = x - e[0],
          dy = y - e[1],
          dz = z - e[2],
          l = Math.hypot(dx, dy, dz) || 1;
        for (let s = 0.3; s <= reach + 1e-6; s += 0.3) {
          const px = x + (dx / l) * s,
            py = y + (dy / l) * s,
            pz = z + (dz / l) * s,
            v = G.near(px, py, pz, 1);
          if (v > 0.08) {
            crowd = 0.55;
            g = Math.max(g, v);
            gx = px;
            gy = py;
            gz = pz;
            break;
          }
        }
        if (crowd >= 0.5) break;
      }
    if (crowd < (vine ? 0.4 : tree ? 0.7 : 0.6)) continue;
    cand.push({ k, x, y, z, ar, r: rk(gx, gy, gz), crowd: crowd * Math.min(1.5, 0.5 + g * 4) });
  }
  cand.sort((a, b) => b.crowd - a.crowd);
  const gone = new Uint8Array(ns),
    slack = o.slack ?? 1,
    kids = new Map(),
    need = new Map();
  for (let k = 0; k < ns; k++) {
    const par = B[k * 16 + 10];
    if (par >= 0 && par < k && B[k * 16 + 9]) {
      let l = kids.get(par);
      if (!l) kids.set(par, (l = []));
      l.push(k);
    }
  }
  const gather = (k, mine) => {
    if (gone[k]) return;
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      if (A[i + 12] > 5 || A[i + 1] < 0.9) continue;
      const h = A[i + 3] * 0.5,
        x = A[i] + A[i + 4] * h,
        y = A[i + 1] + A[i + 5] * h,
        z = A[i + 2] + A[i + 6] * h,
        q = D.key(x, y, z);
      if (!need.has(q)) need.set(q, wanted(x, y, z));
      mine.set(q, (mine.get(q) || 0) + leafA(i));
    }
    for (const c of kids.get(k) || []) gather(c, mine);
  };
  const drop = (k) => {
    gone[k] = 1;
    for (const c of kids.get(k) || []) drop(c);
  };
  for (const c of cand) {
    if (gone[c.k] || left(c.r) < c.ar * 0.6) continue;
    const mine = new Map();
    gather(c.k, mine);
    let tot = 0,
      bad = 0;
    for (const [q, a] of mine) {
      tot += a;
      const w = need.get(q);
      if (w > 0.2 && D.get(q) - a / 0.09 + 0.6 * G.D.get(q) < w * slack) bad += a;
    }
    if (bad > tot * 0.15) {
      rep.held++;
      continue;
    }
    for (const [q, a] of mine) D.add(q, -a);
    spend(c.r, c.ar);
    drop(c.k);
    rep.area += c.ar;
  }
  for (let k = 0; k < ns; k++) {
    const b = k * 16,
      par = B[b + 10];
    if (!gone[k] && par >= 0 && par < k && gone[par]) gone[k] = 1;
    if (!gone[k]) continue;
    const f = B[b + 8],
      n = B[b + 9];
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      A[i + 3] = 0;
      A[i + 7] = 0;
    }
    if (n) {
      rep.leaves += n;
      rep.sprays++;
    }
  }
  if (rep.sprays) rec.hidden = gone;
  rep.area = +rep.area.toFixed(1);
  return rep;
}

export function settleGuests(parts, engine) {
  const t = engine.options?.tune || {};
  if (t.hrroom === 0) return parts;
  const rec = (engine.canopyRecs || []).find((r) => r?.hrCanopySpans);
  if (!rec) return parts;
  const guests = parts.filter(isGuest);
  if (!guests.length) return parts;
  const t0 = performance.now(),
    rep = makeRoom(rec, survey(guests), rec.hrCanopySpans);
  engine.loadLog?.push(`hrCanopy guests: ${Math.round(performance.now() - t0)} ms ${JSON.stringify(rep)}`);
  return parts;
}
