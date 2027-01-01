//
//
//
import { clamp, mix, ss, ih, vn, rng, gauss } from './snoise.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { crownR, crownOut, SPECIES } from './grow.js';
import { crossingView } from './groves.js';

const live = (t) => !t.skip && !t.hero && !t.framing && SPECIES.includes(t.species);
const lower = (t, h) => {
  h = Math.max(h, Math.min(3, t.height));
  if (t.height - h < 0.3) return false;
  const sp = SPECIES.indexOf(t.species);
  t.radius *= crownR(sp, h) / crownR(sp, t.height);
  t.height = h;
  return true;
};
const hash = (t, s) => ih(Math.round(t.x * 16), Math.round(t.z * 16), 9700 + s);

function grower(E, trees, H) {
  const { L, T } = E,
    C = 6,
    cells = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const put = (t) => {
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    const s = cells.get(k);
    s ? s.push(t) : cells.set(k, [t]);
  };
  let id = 0;
  for (const t of trees) {
    id = Math.max(id, t.id);
    if (!t.skip) put(t);
  }
  id += 100;
  const free = (x, z, r, min = 0) => {
    const i0 = Math.floor(x / C),
      j0 = Math.floor(z / C),
      m = Math.ceil(r / C);
    for (let i = -m; i <= m; i++)
      for (let j = -m; j <= m; j++)
        for (const o of cells.get(key(i0 + i, j0 + j)) || [])
          if (o.height >= min && (o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return false;
    return true;
  };
  const Q = rng(6262);
  const plant = (x, z, h, sp, crowd, ledge) => {
    const y = T.heightAt(x, z),
      p = E.line(x, z);
    if (T.waterAt?.(x, z) || E.WD[E.G.idx(x, z)] < 6 || E.occupied(x, z) || (T.apronAt?.(x, z) || 0) > 0.1) return null;
    h = Math.min(
      h,
      ledge ? E.hardRoom(x, y, z) - 0.5 : H.room(x, y, z),
      ledge ? Math.max(H.fore(x, y, z), p.y + 2 - y) : H.fore(x, y, z),
    );
    if (h < (ledge ? 3 : 2)) return null;
    const r = crownR(sp, h, 0.5);
    if (p.d < 9 + r || plumeClear(L, p.s, p.d, y + h - p.y, r) || !H.fits(x, y, z, h, r, ledge)) return null;
    const v = 0.9 + 0.16 * Q(),
      yaw = Q() * 6.2832;
    const t = {
      x,
      y,
      z,
      id: id++,
      species: SPECIES[sp],
      age: clamp(0.2 + h / 30 + (ledge ? 0.15 : 0), 0.15, 0.8),
      height: h,
      yaw,
      tint: [v, v, v],
      hue: sp ? Q() : 0.35 + 0.3 * Q(),
      vigor: ledge ? 0.6 : 0.8,
      crowd,
      form: 'normal',
      hero: false,
      radius: crownOut(sp, h, crowd * 0.6),
      openYaw: yaw,
    };
    if (H.apron?.(t)) return null;
    if (ledge) t.seat = true;
    put(t);
    trees.push(t);
    return t;
  };
  return { free, plant, Q };
}

//
function front(c, trees, most, NC) {
  const rows = [],
    cols = Array.from({ length: NC }, () => []);
  for (const t of trees) {
    if (!live(t)) continue;
    const g = c.proj(t.x, t.y + t.height * 0.5, t.z);
    if (!g || g.w > most || Math.abs(g.x) > 1.1 || g.y > 1.6 || g.y < -1.3) continue;
    const i = clamp((((g.x + 1.1) / 2.2) * NC) | 0, 0, NC - 1);
    rows.push({ t, u: g.x, w: g.w, i });
    if (t.height > 6) cols[i].push(g.w);
  }
  const f = cols.map((s) => (s.length > 2 ? s.sort((a, b) => a - b)[1] : 1e9));
  return { rows, f: f.map((v, i) => Math.min(v, f[i - 1] ?? 1e9, f[i + 1] ?? 1e9)) };
}

export function finishEdges(E, trees, H) {
  const { T } = E,
    V = crossingView(E),
    out = { notch: 0, tongue: 0, varied: 0, ledge: 0 };
  const gone = new Set(),
    G = grower(E, trees, H),
    Q = G.Q;
  for (const v of E.vista.info) {
    if (!v.wide || v === V) continue;
    const c = camera(keyAt(v.sh, 0.5)),
      NC = 44;
    const crossing = V && v.main && v.sh.t0 >= V.sh.t0 - 6;
    const { rows, f } = front(c, trees, Math.min(420, v.de + 260), NC);
    if (crossing) {
      //
      const seed = 990 + ((v.sh.t0 * 10) | 0),
        edge = (u) => vn(u * 5, 0.5, seed) + 0.6 * vn(u * 13, 3.5, seed);
      const lip = new Array(NC).fill(null);
      for (const r of rows) {
        const b = r.w - f[r.i];
        if (b > 60 || b < -20) continue;
        const e = edge(r.u + 0.03 * vn(r.t.x / 8, r.t.z / 8, seed)),
          depth = 34 * ss(0.0, 0.7, e);
        if (b < depth && hash(r.t, 1) < 0.9) {
          gone.add(r.t);
          out.notch++;
        } else if (b < depth + 18) lower(r.t, r.t.height * (0.6 + 0.4 * hash(r.t, 2)));
        if (!lip[r.i] || Math.abs(b) < Math.abs(lip[r.i].w - f[r.i])) lip[r.i] = r;
      }
      lip.forEach((r) => {
        if (!r || edge(r.u) > 0.1) return;
        const reach = 30 * ss(0.1, -0.6, edge(r.u)),
          dx = (c.p[0] - r.t.x) / r.w,
          dz = (c.p[2] - r.t.z) / r.w;
        for (let k = 0; k < 14; k++) {
          const a = Q() * reach,
            s = gauss(Q) * 3,
            x = r.t.x + dx * a - dz * s,
            z = r.t.z + dz * a + dx * s,
            h = mix(Math.min(13, r.t.height), 3, a / (reach + 1)) * (0.6 + 0.6 * Q());
          if (Math.abs(T.heightAt(x, z) - r.t.y) > 6 || H.foot(x, z) < 0.3 || !G.free(x, z, 1.5 + 0.15 * h)) continue;
          if (G.plant(x, z, h, Q() < 0.15 ? 0 : Q() < 0.4 ? 2 : 1, 0.3)) out.tongue++;
        }
      });
    } else if (!V || v.sh.t0 < V.sh.t0) {
      //
      for (const r of rows) {
        const b = r.w - f[r.i];
        if (b > 200 || gone.has(r.t) || r.t.varied || r.t.height < 6) continue;
        r.t.varied = 1;
        const k = hash(r.t, 3),
          u = r.u + 0.04 * vn(r.w / 30, 1.5, 994),
          grp = 1.3 * vn(u * 5.5, v.sh.t0, 995) + 0.6 * vn(u * 14, v.sh.t0, 996);
        const m = k > 0.93 ? 1 : clamp(0.86 + 0.4 * grp + 0.2 * (hash(r.t, 4) - 0.5) - (k < 0.15 ? 0.15 : 0), 0.58, 1);
        if (lower(r.t, r.t.height * mix(1, m, ss(6, 12, r.t.height)))) out.varied++;
      }
    }
  }
  let n = 0;
  for (const t of trees) {
    delete t.varied;
    if (!gone.has(t)) trees[n++] = t;
  }
  trees.length = n;
  if (V) ledgeGroups(E, V, G, H.F, out, trees);
  return out;
}

//
function pocket(F, x, z) {
  const S = F.S,
    y = S(x, z),
    g = (e) => Math.hypot(S(x + e, z) - S(x - e, z), S(x, z + e) - S(x, z - e)) / (2 * e);
  const s1 = g(1.5);
  if (s1 > 0.78) return null;
  const [rock, scree] = F.masks(x, z);
  if (scree > 0.45) return null;
  const bx = S(x + 7, z) - S(x - 7, z),
    bz = S(x, z + 7) - S(x, z - 7),
    bl = Math.hypot(bx, bz) || 1,
    s2 = bl / 14;
  const soil = ss(0.6, 0.2, rock),
    bench = ss(0.05, 0.35, s2 - s1);
  const lim = mix(0.55, 0.78, soil) + 0.04 * bench;
  if (s1 > lim) return null;
  return { q: 1 - s1 / lim + 0.5 * soil + 0.5 * bench, ux: bx / bl, uz: bz / bl, y };
}

function ledgeGroups(E, V, G, F, out, trees) {
  const { T } = E,
    Q = G.Q,
    cam = camera(keyAt(V.sh, 0.3)),
    cam2 = camera(keyAt(V.sh, 0.75)),
    near = Math.sign(E.line(cam.p[0], cam.p[2]).lat);
  const cand = [];
  const R = Math.min(200, (T.grids?.[0]?.half ?? 256) - 20),
    seen = (c, x, y, z) => {
      for (let u = 0.97; u > 0.6; u -= 0.03) {
        const px = mix(c.p[0], x, u),
          pz = mix(c.p[2], z, u);
        if (T.heightAt(px, pz) > mix(c.p[1], y + 2, u)) return false;
      }
      return true;
    };
  for (let i = 0; i < 12000; i++) {
    //
    const az = cam.colAz(Q() * 1.9 - 0.95),
      dd = mix(30, V.de * 1.7, Q()),
      x = cam.p[0] + Math.cos(az) * dd,
      z = cam.p[2] + Math.sin(az) * dd,
      j = Q();
    if (Math.abs(x) > R || Math.abs(z) > R) continue;
    const y = T.heightAt(x, z);
    const g = cam.proj(x, y + 2, z);
    if (!g || Math.abs(g.x) > 0.95 || g.y < -0.85 || g.y > -0.35) continue;
    const p = E.line(x, z);
    if (p.y - y < 6 || p.lat * near < 12) continue; //
    const k = pocket(F, x, z);
    if (!k || !G.free(x, z, 8, 8) || !seen(cam, x, y, z)) continue;
    const g2 = cam2.proj(x, y + 2, z);
    cand.push({ x, z, ...k, s: k.q + 0.6 * j + (g2 && Math.abs(g2.x) < 1 && g2.y > -1 ? 0.5 : 0) });
  }
  cand.sort((a, b) => b.s - a.s);
  const used = [],
    lone = [];
  //
  for (const o of cand) {
    if (used.length >= 4) break;
    if (used.some((w) => Math.hypot(w.x - o.x, w.z - o.z) < 26)) continue;
    const m = 3 + ((Q() * 3) | 0),
      lead = 6 + 3 * Q(),
      sp = Q() < 0.3 ? 0 : Q() < 0.6 ? 2 : 1,
      got = [];
    for (let i = 0; i < 20 && got.length < m; i++) {
      const a = i ? gauss(Q) * 2.6 : 0,
        b = i ? gauss(Q) * 0.9 : 0,
        x = o.x - o.uz * a + o.ux * b,
        z = o.z + o.ux * a + o.uz * b;
      if (!G.free(x, z, 1.6) || (i && !pocket(F, x, z))) continue;
      const t = G.plant(x, z, Math.min(9, lead * (i ? 0.5 + 0.4 * Q() : 1)), Q() < 0.75 ? sp : 2, 0.25, true);
      if (t) got.push(t);
    }
    if (got.length > 1) {
      used.push(o);
      out.ledge += got.length;
      E.ledges.push({ x: o.x, y: o.y, z: o.z, ux: o.ux, uz: o.uz });
    } else if (got.length) lone.push(got[0]);
  }
  for (const t of lone) trees.splice(trees.lastIndexOf(t), 1);
}

//
export function seatLedges(real, trees) {
  const S = real.surfaceAt || real.heightAt;
  const foot = (x, y, z) => {
    const c = S(x, z);
    if (!Number.isFinite(c) || Math.abs(c - y) < 0.05) return y;
    let lo = c;
    for (const [a, b] of [
      [0.5, 0],
      [-0.5, 0],
      [0, 0.5],
      [0, -0.5],
    ])
      lo = Math.min(lo, S(x + a, z + b));
    return Math.max(lo, c - 1) - 0.15;
  };
  for (const t of trees)
    if (t.seat) {
      t.y = foot(t.x, t.y, t.z);
      delete t.seat;
    }
}
