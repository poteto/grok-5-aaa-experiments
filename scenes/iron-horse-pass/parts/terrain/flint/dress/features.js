//
//
import { clamp, rng, norm, cross, add, sub, mix3, mul3 } from './util.js';
import { crown, hang, sedge, scrub, LEDGE } from './meadow.js';
import { shrub } from './shrub.js';
import { fragment, rest, emit } from './stone.js';

//
export const rooted = (s) =>
  s.kind === 'tread'
    ? s.flat > 0.7 && s.room >= 0.3 && s.wall > 0 && s.near < 1.3 && s.hi > 1.5 && s.conc > 0
    : s.concW > 0.45 && s.conc > 0.45 && s.sky < 0.85;

const W = 240,
  H = 135;
//
export function view(G, V, cam) {
  const Z = new Float32Array(W * H).fill(1e9),
    I = new Int32Array(W * H).fill(-1);
  for (let v = 0; v < G.n; v++) {
    const x = G.pos[v * 3],
      y = G.pos[v * 3 + 1],
      z = G.pos[v * 3 + 2],
      d = (x - cam.e[0]) * cam.f[0] + (y - cam.e[1]) * cam.f[1] + (z - cam.e[2]) * cam.f[2];
    if (d < 1) continue;
    const [a, b] = V.screen(x, y, z),
      i = Math.floor(a * W),
      j = Math.floor(b * H),
      rad = Math.min(3, Math.ceil(((G.cs * H) / 2 / cam.t / d) * 0.7));
    for (let q = Math.max(0, j - rad); q <= Math.min(H - 1, j + rad); q++)
      for (let p = Math.max(0, i - rad); p <= Math.min(W - 1, i + rad); p++)
        if (d < Z[q * W + p]) {
          Z[q * W + p] = d;
          I[q * W + p] = v;
        }
  }
  //
  for (let pass = 0; pass < 3; pass++)
    for (let k = W + 1; k < W * H - W - 1; k++)
      if (I[k] < 0) {
        let n = 0,
          b = -1;
        for (const o of [1, -1, W, -W])
          if (I[k + o] >= 0) {
            n++;
            if (b < 0 || Z[k + o] > Z[b]) b = k + o;
          }
        if (n >= 3) {
          Z[k] = Z[b];
          I[k] = I[b];
        }
      }
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 1e9 : Z[j * W + i]);
  const pt = (i, j) => {
    const v = I[clamp(j, 0, H - 1) * W + clamp(i, 0, W - 1)];
    return v < 0 ? null : [G.pos[v * 3], G.pos[v * 3 + 1], G.pos[v * 3 + 2]];
  };
  //
  const mpc = (d) => (2 * d * cam.t) / H;
  //
  const edge = [];
  for (let j = 0; j < H; j++) {
    let i = W - 1;
    while (i > 0 && !(at(i, j) < 1e8 && at(i - 2, j) < 1e8)) i--;
    if (i > W * 0.2 && i < W - 4) edge.push({ i, j, d: at(i, j), p: pt(i, j) });
  }
  //
  const rows = [];
  const j0 = edge.length ? edge[0].j : 0,
    span = Math.max(4, Math.round(W * 0.06));
  for (let j = j0 + 6; j < H - 2; j++) {
    let best = null;
    for (let i = 6; i < W * 0.4; i++) {
      if (at(i, j) > 1e8 || at(i - 1, j) > 1e8 || at(i + 1, j) > 1e8) continue;
      let l = 1e9,
        r = 1e9;
      for (let e = 2; e <= span; e++) {
        const a = at(i - e, j),
          b = at(i + e, j);
        if (a < l) l = a;
        if (b < r) r = b;
      }
      if (l > 1e8 || r > 1e8) continue;
      const dep = Math.min(8, Math.min(at(i - 1, j), at(i, j), at(i + 1, j)) - Math.max(l, r));
      if (dep > 1.2 && (!best || dep > best.dep)) best = { i, j, dep, l, r };
    }
    if (best) {
      //
      const lim = Math.max(best.l, best.r) + Math.min(1.5, best.dep * 0.5);
      let a = best.i,
        b = best.i;
      while (a > 0 && at(a, j) > lim) a--;
      while (b < W - 1 && at(b, j) > lim) b++;
      if (b - a < span * 2.5) rows.push({ ...best, a, b, L: pt(a, j), R: pt(b, j), back: pt(best.i, j) });
    }
  }
  //
  let cleft = [],
    bs = 0;
  for (const s of rows) {
    const g = rows.filter((q) => Math.abs(q.b - s.b) < span * 1.2);
    const sc = g.reduce((t, q) => t + q.dep, 0);
    if (sc > bs) {
      bs = sc;
      cleft = g;
    }
  }
  return { mpc, edge, cleft: cleft.length > 8 ? cleft : [] };
}

export function breakEdges(E) {
  const { cams, G, V, cam, seats, F, FS, FG, SG, RG, kit, parent, lightAt, FK, geo, taken, info, seed, HF } = E;
  const rh = rng(seed * 17 + 3),
    r = rng(seed * 131 + 7),
    S = view(G, V, cam),
    N = info.counts;
  N.edge = 0;
  const right = norm([cam.r[0], 0, cam.r[2]]),
    toCam = norm([-cam.f[0], 0, -cam.f[2]]);
  const cell = (s) => {
    const [a, b] = V.screen(s.x, s.y, s.z);
    return [a * W, b * H];
  };
  const pool = seats
    .filter(rooted)
    .map((s) => {
      const [i, j] = cell(s);
      return { s, i, j };
    })
    .filter((q) => q.i > 0 && q.i < W && q.j > 0 && q.j < H);
  const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
    free = (s, d) => taken.every((t) => d3(t, s) > d);
  const hold = (s) => {
    s.hold = 1;
    taken.push(s);
    N.edge++;
  };
  const P = (s) => [s.x, s.y, s.z];
  const nrmOf = (s) =>
    s.kind === 'tread' ? norm([s.out[0] * 0.6, 1, s.out[1] * 0.6]) : norm([s.m[0], s.m[1] + 0.15, s.m[2]]);
  const sky = (s) => clamp(s.sky * 1.1 + 0.3, 0.8, 1);
  const light = (p) => {
    const li = lightAt(...p);
    RG.sky = li.sky;
    RG.bent0 = li.bent;
    return parent(p[0], p[1], p[2], 1.5, 2);
  };
  const ground = (s) => (x, z) => {
    const h = HF.at(x, z);
    return Math.abs(h - s.y) < 0.8 ? h : s.y;
  };
  //
  const bush = (s, size, dir, kind, lean = 1.1) => {
    const p = add(P(s), nrmOf(s), 0.05),
      d = norm(add(mul3(dir, 1), [s.out[0], 0, s.out[1]], 0.5));
    SG.sky = FG.sky = sky(s);
    FS.dim = F.dim = 1 - s.sun;
    shrub(FS, r, p, size, {
      kind,
      away: [d[0], d[2]],
      lean,
      view: toCam,
      open: (q) => G.open(q[0], q[1], q[2]) || Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.4,
    });
    tufts(s, 4, 0.4);
    FS.dim = F.dim = 0;
    hold(s);
  };
  const tufts = (s, n, len) => {
    FG.sky = sky(s);
    const nn = nrmOf(s),
      t = norm(cross(nn, [r.g() * 0.3, 1, r.g() * 0.3]));
    for (let k = 0; k < n; k++)
      sedge(F, r, add(add(P(s), nn, 0.04), t, r.g() * 0.15), t, nn, len * r.range(0.7, 1.2), { n: 16, dry: 0.15 });
  };
  //
  const spend = () => {
    const sk = (n) => {
      for (let i = 0; i < n; i++) r();
    };
    sk(4);
    const g = r() < 0.8;
    sk(1);
    for (let i = 0; i < 18; i++) {
      sk(9);
      if (r() >= (g ? 0.6 : 0.2)) r();
      sk(5);
    }
  };
  //
  const grass = (s, dir, k = 1) => {
    FG.sky = sky(s);
    F.shade = 0.7;
    F.open = 1.25;
    F.dim = 1 - s.sun;
    const p = add(P(s), nrmOf(s), 0.03),
      d = [dir[0], dir[2]];
    if (s.kind === 'tread') {
      for (let i = 0; i < 3; i++) {
        const x = p[0] + r.g() * 0.15,
          z = p[2] + r.g() * 0.15;
        if (i && Math.abs(HF.at(x, z) - s.y) > 0.3) continue;
        crown(F, r, r.pick(kit.crowns), [x, p[1] - 0.05, z], {
          s: 0.8 * k,
          h: r.range(0.7, 1.1) * k,
          tint: 0.5,
          keep: 0.8,
          wide: 1.5,
          pal: LEDGE,
          lean: [d[0] * 0.9, d[1] * 0.9],
        });
      }
      if (s.drop > 1 && r() < 0.6) {
        hang(F, rh, add(p, dir, 0.1), d, 0.6 * k, { n: 16, width: 0.2, green: 0.8 });
        spend();
      }
    }
    tufts(s, s.kind === 'tread' ? 1 : 5, 0.5 * k);
    F.shade = 1;
    F.open = 1;
    F.dim = 0;
  };
  //
  const slab = (s, R, dir, tip = 0.5) => {
    const look = light(P(s)),
      g = ground(s),
      x = s.x + dir[0] * R * 0.2,
      z = s.z + dir[2] * R * 0.2;
    const sol = rest(r, fragment(r, r() < 0.6 ? 'slab' : 'wedge', geo.skew, 1.2), R, x, z, g, {
      tilt: [dir[0] * tip, dir[2] * tip],
      sink: 0.15,
      roll: 0.2,
    });
    emit(RG, r, sol, look, { detail: 1, age: r.range(0.3, 0.7), tone: 1.1, under: true });
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.28,
        d = R * r.range(0.9, 1.8),
        cx = x + Math.cos(a) * d,
        cz = z + Math.sin(a) * d;
      if (Math.abs(HF.at(cx, cz) - s.y) > 0.4) continue;
      emit(RG, r, rest(r, r.pick(FK.chip), 0.04 + 0.12 * r() ** 2, cx, cz, g, { sink: 0.15, roll: 0.3 }), look, {});
    }
    hold(s);
  };
  const pick = (merit) => {
    let b = null,
      bq = 0;
    for (const q of pool) {
      const v = merit(q.s, q.i, q.j);
      if (v > bq && free(q.s, 1.3)) {
        bq = v;
        b = q.s;
      }
    }
    return b;
  };
  const seatQ = (s) => (s.kind === 'tread' ? 1.2 + Math.min(s.room, 0.8) : 0.4 + Math.min(s.concW, 0.8));
  const any = (s) => (s.over >= 0 && s.over < 0.8 ? 0 : seatQ(s)),
    flat = (s) => (s.kind === 'tread' && s.room > 0.4 ? 1 + s.room : 0);
  //
  const ed = S.edge.filter((e) => e.j < H - 3);
  if (ed.length > 12) {
    const rowOf = new Map(ed.map((e) => [e.j, e])),
      j0 = ed[0].j,
      len = ed[ed.length - 1].j - j0;
    const near = (j, reach, want) =>
      pick((s, i, jj) => {
        const e = rowOf.get(Math.round(jj));
        if (!e || Math.abs(jj - j) > len * 0.12) return 0;
        const m = (e.i - i) * S.mpc(e.d);
        if (m > reach || m < -0.5) return 0;
        const dep = (s.x - cam.e[0]) * cam.f[0] + (s.y - cam.e[1]) * cam.f[1] + (s.z - cam.e[2]) * cam.f[2];
        if (Math.abs(dep - e.d) > 8) return 0;
        return want(s) * (1.3 - m / reach) * (1.2 - Math.abs(jj - j) / (len * 0.12)) * (0.8 + 0.4 * s.rnd);
      });
    //
    (E.few
      ? []
      : [
          [0.12, 1.5, 'cane'],
          [0.45, 1.9, 'alder'],
          [0.8, 1.4, 'berry'],
        ]
    ).forEach(([f, k, kind]) => {
      const s = near(j0 + len * f, 3, any);
      if (s) {
        bush(s, k, right, kind, s.kind === 'tread' ? 0.8 : 1.2);
        grass(s, right, 1.1);
      }
    });
    for (const f of E.few ? [0.5] : [0.3, 0.65]) {
      const s = near(j0 + len * f, 3, any);
      if (s) {
        grass(s, right, 1.1);
        hold(s);
      }
    }
    {
      const s = near(j0 + len * 0.6, 3, flat);
      if (s) slab(s, 0.4, right, -0.6);
    }
  }
  //
  const cl = S.cleft;
  if (cl.length) {
    const j0 = cl[0].j,
      len = cl[cl.length - 1].j - j0;
    const row = (j) => {
      let b = cl[0];
      for (const e of cl) if (Math.abs(e.j - j) < Math.abs(b.j - j)) b = e;
      return b;
    };
    const near = (j, lo, hi, want) =>
      pick((s, i, jj) => {
        if (Math.abs(jj - j) > len * 0.14) return 0;
        const e = row(jj),
          m = (i - e.b) * S.mpc(e.r);
        if (m < lo || m > hi) return 0;
        return want(s) * (1.2 - Math.abs(jj - j) / (len * 0.14)) * (0.8 + 0.4 * s.rnd);
      });
    const out = norm(add(right, toCam, 0.5));
    //
    let s = near(j0 + len * 0.06, -0.5, 2, (q) => (q.kind === 'tread' ? 2 : any(q)));
    if (s) {
      grass(s, out, 1.3);
      if (s.kind === 'tread') scrub(F, r, P(s), 0.5, { H: ground(s), bias: [out[0], out[2]], h: 0.2 });
      hold(s);
    }
    //
    s = near(j0 + len * 0.55, -1.2, 1.5, any);
    if (s && !E.few) bush(s, 1.5, out, 'cane', 1.4);
    //
    for (const f of [0.25, 0.75]) {
      const s = near(j0 + len * f, 0, 3, flat);
      if (s) slab(s, 0.35, out, -0.7);
    }
    for (const f of E.few ? [0.3] : [0.3, 0.85]) {
      const s = near(j0 + len * f, -0.6, 2.2, any);
      if (s) {
        grass(s, out, 1.1);
        hold(s);
      }
    }
  }
  //
  const share = (s) => {
    let w = 0;
    for (const c of cams) {
      const [x, y] = V.screen(s.x, s.y, s.z, c);
      if (x > 0.03 && x < 0.97 && y > 0 && y < 0.96)
        w += 2500 / ((s.x - c.e[0]) ** 2 + (s.y - c.e[1]) ** 2 + (s.z - c.e[2]) ** 2) / cams.length;
    }
    return w;
  };
  const good = seats.filter(rooted);
  const cand = good
    .filter((s) => s.seen >= 2 && !(s.over >= 0 && s.over < 1))
    .map((s) => [share(s) * seatQ(s) * (0.5 + s.rnd) * (s.kind === 'tread' ? 1.3 : 1) * (s.sky < 0.3 ? 0.6 : 1), s])
    .filter((q) => q[0] > 0)
    .sort((a, b) => b[0] - a[0]);
  const got = [];
  const deep = (s) => (s.kind === 'tread' ? s.room >= 0.35 && s.enc >= 1 : s.concW > 0.5 && s.sky < 0.75);
  let nb = 0;
  for (let n = 0; n < (E.few ? 2 : 8); n++) {
    const big = !E.few && nb < 5 && n < 7;
    for (const [, s] of cand) {
      if ((big && !deep(s)) || !free(s, 3) || got.some((t) => d3(t, s) < 5)) continue;
      const mates = good.filter((t) => t !== s && d3(t, s) < 2.2);
      if (mates.length < 4) continue;
      got.push(s);
      FG.sky = sky(s);
      const dir = norm([s.out[0] + toCam[0] * 0.3, 0, s.out[1] + toCam[2] * 0.3]);
      if (big)
        bush(
          s,
          [1.3, 1.1, 1.0, 1.2, 0.9][nb],
          dir,
          ['alder', 'cane', 'berry', 'cane', 'berry'][nb++],
          s.kind === 'tread' ? 0.7 : 1.1,
        );
      else {
        grass(s, dir, r.range(0.8, 1.1));
        hold(s);
      }
      //
      const used = [s],
        want = big ? 8 : 7;
      for (let t = 0; t < 40 && used.length <= want; t++) {
        const m = r.pick(mates);
        if (used.some((u) => d3(u, m) < 0.4) || r() < d3(m, s) / 3) continue;
        used.push(m);
        if (m.kind === 'tread' && r() < 0.35)
          scrub(F, r, P(m), r.range(0.25, 0.4), { H: ground(m), bias: m.out, h: 0.16, red: n % 3 === 1 ? 0.5 : 0 });
        else grass(m, dir, r.range(0.7, 1.1));
      }
      if (n % 3 === 2) {
        const m = mates.find((t) => t.kind === 'tread' && t.room > 0.4 && d3(t, s) > 1);
        if (m) slab(m, 0.3, dir, -0.5);
      }
      break;
    }
  }
  FG.sky = SG.sky = RG.sky = 1;
  RG.bent0 = [0, 1, 0];
}
