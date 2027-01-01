import { findOutfalls, emitOutfalls } from './outfalls.js';

import { G9, LOOP, DT_D, ND, PROF, PN } from './coast.js';
import { FPS, NF } from './solve.js';
import { faceAt, profAt } from './parcels.js';
import { makeNoise } from '../../lib/noise.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';

export const SFPS = 10,
  NS = LOOP * SFPS,
  SK = 8,
  MAXL = 2.2,
  CHURN = 0.8;

export const NSTR = (1 + SK) * 4;

function chains(pts, gap) {
  const cell = new Map(),
    key = (x, z) => Math.floor(x / gap) + ',' + Math.floor(z / gap);
  pts.forEach((p, i) => {
    p.i = i;
    p.used = false;
    const k = key(p.x, p.z);
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(p);
  });
  const near = (p, r) => {
    const o = [],
      cx = Math.floor(p.x / gap),
      cz = Math.floor(p.z / gap);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const q of cell.get(cx + a + ',' + (cz + b)) || [])
          if (q !== p && Math.hypot(q.x - p.x, q.z - p.z) < r) o.push(q);
    return o;
  };
  const next = (p, sg) => {
    let best = null,
      bs = 1e9;
    for (const q of near(p, gap)) {
      if (q.used || q.dx * p.dx + q.dz * p.dz < 0.6 || Math.abs(q.y - p.y) > 1.2) continue;
      const ex = q.x - p.x,
        ez = q.z - p.z,
        along = (-p.dz * ex + p.dx * ez) * sg,
        perp = Math.abs(ex * p.dx + ez * p.dz);
      if (along < 0.25) continue;
      const sc = along + 2 * perp + 0.1 * Math.hypot(ex, ez);
      if (sc < bs) {
        bs = sc;
        best = q;
      }
    }
    return best;
  };
  const out = [];
  const mark = (p) => {
    p.used = true;
    const m = [p];
    for (const q of near(p, gap))
      if (!q.used && Math.hypot(q.x - p.x, q.z - p.z) < (p.merge || 0.6) && Math.abs(q.y - p.y) < 1) {
        q.used = true;
        m.push(q);
      }
    return m;
  };
  for (const p of pts) {
    if (p.used) continue;
    const ch = [mark(p)];
    for (const sg of [1, -1]) {
      let c = p;
      for (let n = 0; n < 400; n++) {
        const q = next(c, sg);
        if (!q) break;
        sg > 0 ? ch.push(mark(q)) : ch.unshift(mark(q));
        c = q;
      }
    }
    out.push(ch);
  }
  return out;
}

function resampleCols(cols, sp, fields) {
  if (cols.length < 2) return cols;
  const acc = [0];
  for (let i = 1; i < cols.length; i++)
    acc.push(acc[i - 1] + Math.hypot(cols[i].x - cols[i - 1].x, cols[i].z - cols[i - 1].z));
  const L = acc[acc.length - 1],
    n = Math.max(2, Math.round(L / sp) + 1),
    out = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    while (k < cols.length - 2 && acc[k + 1] < s) k++;
    const a = cols[k],
      b = cols[k + 1],
      w = clamp((s - acc[k]) / Math.max(acc[k + 1] - acc[k], 1e-6), 0, 1),
      c = { a, b, w, s, src: w < 0.5 ? a : b };
    for (const f of fields) c[f] = mix(a[f], b[f], w);
    const l = Math.hypot(c.dx, c.dz) || 1;
    c.dx /= l;
    c.dz /= l;
    out.push(c);
  }
  return out;
}
function smoothCols(cols, fields, it = 2) {
  for (let r = 0; r < it; r++) {
    const old = cols.map((c) => ({ ...c }));
    for (let i = 1; i < cols.length - 1; i++)
      for (const f of fields) cols[i][f] = 0.5 * old[i][f] + 0.25 * (old[i - 1][f] + old[i + 1][f]);
  }
  for (const c of cols) {
    const l = Math.hypot(c.dx, c.dz) || 1;
    c.dx /= l;
    c.dz /= l;
  }
}
const samp = (A, t, fps) => {
  const f = (((t * fps) % A.length) + A.length) % A.length,
    i = Math.floor(f) % A.length,
    w = f - Math.floor(f);
  return A[i] * (1 - w) + A[(i + 1) % A.length] * w;
};
export function buildSheets(D, sites, R, sea) {
  const nz = makeNoise(311);
  const coh = (x, z, t, sc, f, o = 0) => {
    const a = (t / LOOP) * 6.2832,
      r = (LOOP / 6.2832) * f;
    return nz.noise3(x / sc + Math.cos(a) * r, z / sc + Math.sin(a) * r, o + (x - z) / (sc * 2.3)) * 1.8;
  };
  const all = [];
  R.outfalls = findOutfalls(D, R, R.opts);
  emitOutfalls(D, R.outfalls, sea, all, finish, { SFPS, NS, SK, MAXL }, R.opts);
  function toKeys(P, x0, z0, dx, dz) {
    const o = new Float32Array(SK * 3),
      m = P.length - 1;
    for (let k = 0; k < SK; k++) {
      const f = (k / (SK - 1)) * m,
        i = Math.min(m - 1, f | 0),
        w = f - i,
        r = mix(P[i][0], P[i + 1][0], w);
      o[k * 3] = x0 + dx * r;
      o[k * 3 + 1] = mix(P[i][1], P[i + 1][1], w);
      o[k * 3 + 2] = z0 + dz * r;
    }
    return o;
  }
  function finish(nodes, fn, c) {
    const rec = new Array(NS).fill(null);
    for (let s = 0; s < NS; s++) {
      const on = nodes[s].amt > 0.01;
      rec[s] = on ? 1 : null;
    }
    c.nodes = nodes;
    c.fn = fn;
    return c;
  }
  for (const s of sites) {
    s.main = null;
    for (const sh of s.shelves) {
      if (sh.lip > s.maxReach - 0.3 || sh.s > 16) break;
      if (sh.lip > 4) s.main = sh;
    }
  }
  const tpts = sites
    .filter((s) => s.inc > 0.4 && s.main)
    .map((s) => {
      const lip = s.main.lip,
        r = faceAt(s, lip - 1);
      return { x: s.ox + s.dx * r, z: s.oz + s.dz * r, y: lip, dx: s.dx, dz: s.dz, s, merge: 0.9 };
    });
  for (const ch of chains(tpts, 3)) {
    if (ch.length < 4) continue;
    const cols = ch.map((m) => ({ x: m[0].x, y: m[0].y, z: m[0].z, dx: m[0].dx, dz: m[0].dz, s: m[0].s }));
    smoothCols(cols, ['dx', 'dz'], 3);
    const rs = resampleCols(cols, 1.0, ['x', 'y', 'z', 'dx', 'dz']);
    const out = rs.map((c) => {
      const A = c.a.s,
        B = c.b.s,
        S = (f, t) => mix(samp(A[f], t, 10), samp(B[f], t, 10), c.w);
      const cross = A.shelves.length > 0;
      const nodes = [];
      for (let i = 0; i < NS; i++) {
        const t = i / SFPS,
          tl = t + 0.6,
          hit = S('hit', tl),
          eta = S('eta', t),
          reach = S('reach', tl),
          u = S('speed', tl);
        const n1 = coh(c.x, c.z, t, 7, 0.7, 11),
          n2 = coh(c.x, c.z, t, 2.6, 1.3, 17);
        const ex = reach - c.y;
        let amt = cross ? smoothstep(-0.3, 1.4, ex + 0.6 * n1) * (1 - smoothstep(1, 3, eta - c.y)) : 0.0;
        amt *= smoothstep(0.4, 0.8, hit) * smoothstep(0.6, 1.2, A.tongue + 0.4 * n1);
        nodes.push({ amt: clamp(amt, 0, 1.2), eta, reach, u, n1, n2, ex });
      }
      {
        const a = nodes.map((n) => n.amt);
        for (let i = 0; i < NS; i++) {
          let run = 0;
          while (run < 20 && a[(i - run + NS - 1) % NS] > 0.1) run++;
          const k = 1 - smoothstep(2, 9, run);
          const n = nodes[i];
          n.amt *= k;
          n.n1 += 0.6 * (1 - smoothstep(0, 8, run));
        }
      }
      const pg = (r) => D.at(c.x + c.dx * r, c.z + c.dz * r);
      const G = [],
        F = new Float32Array(160);
      for (let i = 0; i < 160; i++) G.push(pg(-8 + i * 0.2));
      const tab = [];
      let gi = 0;
      for (let i = 0; i < 120; i++) {
        const y = -10 + i * 0.25;
        while (gi < 60 && G[gi] < y) gi++;
        tab.push(-8 + gi * 0.2);
      }
      const face = (y) => {
        const f = clamp((y + 10) / 0.25, 0, 118.9),
          i = f | 0;
        return mix(tab[i], tab[i + 1], f - i);
      };
      const gr = (r) => G[clamp(Math.round((r + 8) / 0.2), 0, 159)];
      return finish(
        nodes,
        (n) => {
          const y0 = n.eta - 0.8,
            r0 = face(n.eta + 0.6) - 0.9;
          const apex = clamp(
            c.y + 0.2 + 0.45 * Math.max(0, n.ex) + 0.8 * n.n1 + 0.4 * n.n2,
            y0 + 1.5,
            Math.max(y0 + 1.5, c.y + 1.2 + 2.2 * (n.gate || 0)),
          );
          let vy = Math.sqrt(2 * G9 * Math.max(0.5, apex - y0)),
            r = r0,
            y = y0;
          const vin = clamp(n.u * (0.45 + 0.12 * n.n1 + 0.1 * n.n2), 2, 6.5);
          let air = 0;
          let rolled = 0;
          let vr = vin,
            released = false;
          const dt = 1 / 40,
            P = [[r, y]];
          let life = MAXL;
          for (let i = 1; i <= MAXL * 40; i++) {
            vy -= G9 * dt;
            y += vy * dt;
            if (!released) {
              const lim = face(y - 0.2) - 1.0 - 0.25 * Math.max(0, (apex - y) / 4);
              if (y > c.y - 0.1) {
                released = true;
                vr = vin;
              } else {
                const nr = Math.min(r + vin * dt, Math.max(r, lim));
                if (vy < 0) r -= 0.6 * dt;
                else r = nr;
              }
            }
            if (released) {
              r += vr * dt;
              air += dt;
              vr *= 0.99;
            }
            const g = gr(r);
            if ((released && vy < 0 && y < c.y - 1.5) || air > 1.3) {
              P.push([r, y]);
              life = i * dt;
              break;
            }
            if (vy < 0 && y < g + 0.3) {
              if (!released || g > gr(r - 0.4) + 0.8 || rolled++ > 10 || gr(r + 1) < c.y - 3) {
                P.push([r, y]);
                life = i * dt;
                break;
              }
              y = g + 0.3;
              vy = -0.01;
              vr *= 0.95;
            }
            P.push([r, y]);
          }
          return {
            keys: toKeys(P, c.x, c.z, c.dx, c.dz),
            life,
            th: clamp(0.25 + 0.22 * Math.max(0, n.ex) * (0.8 + 0.5 * n.n1), 0.2, 0.8),
            air: clamp(0.55 + 0.2 * n.n2, 0.3, 0.9),
          };
        },
        c,
      );
    });
    if (out.some((c) => c.nodes.some((n) => n.amt > 0.05))) all.push({ kind: 0, cols: out });
  }
  const strikes = [];
  {
    const cells = [];
    for (const C of all)
      if (C.kind === 0)
        C.cols.forEach((c, j) => {
          for (let s = 0; s < NS; s += 2) {
            const a = c.nodes[s].amt;
            if (a > 0.15) cells.push({ C, c, j, s, a });
          }
        });
    const dtt = (a, b) => Math.abs(((a - b + NS * 1.5) % NS) - NS / 2);
    const cand = cells.filter((_, i) => i % 3 === 0);
    for (const p of cand) {
      let e = 0;
      for (const q of cells) if (q.C === p.C && Math.abs(q.j - p.j) < 5 && dtt(q.s, p.s) < 6) e += q.a;
      p.e = e * (0.7 + 0.6 * clamp(p.c.nodes[p.s].ex / 3, 0, 1));
    }
    cand.sort((a, b) => b.e - a.e);
    const top = cand[0]?.e || 0;
    for (const p of cand) {
      if (p.e < top * 0.06) break;
      const h = (Math.sin(p.c.x * 3.1 + p.c.z * 1.7 + p.s) * 43758.5) % 1,
        u = Math.abs(h);
      const gap = 13 + 12 * u;
      let busy = 0;
      if (
        strikes.some((o) => {
          if (dtt(o.s, p.s) > 30) return false;
          busy++;
          const d = Math.hypot(o.x - p.c.x, o.z - p.c.z);
          return d < gap;
        })
      )
        continue;
      if (busy >= 4) continue;
      const rel = clamp(Math.sqrt(p.e / top), 0.3, 1);
      strikes.push({
        C: p.C,
        j: p.j,
        s: p.s,
        x: p.c.x,
        z: p.c.z,
        t: p.s / SFPS,
        rel,
        w: (3.5 + 6 * rel) * (0.8 + 0.4 * u),
        sk: (u - 0.5) * 1.2,
        u,
      });
    }
    for (const C of all)
      if (C.kind === 0) {
        const mine = strikes.filter((k) => k.C === C);
        C.cols.forEach((c, j) =>
          c.nodes.forEach((n, s) => {
            let g = 0;
            for (const k of mine) {
              if (dtt(k.s, s) > 14) continue;
              const d = (j - k.j) / k.w,
                dd = d * (d * k.sk > 0 ? 0.75 : 1.3);
              let v = Math.exp(-dd * dd) * (0.65 + 0.5 * k.rel);
              const o2 = j - k.j,
                sd = k.sk > 0 ? 1 : -1,
                q = (c0, w0, a0) => a0 * Math.exp(-(((o2 - c0) / w0) ** 2));
              const jet = Math.max(
                q(0, 2.5 + 1.5 * k.rel, 1.25),
                q(sd * k.w * 0.6, 2.2, 0.95),
                q(-sd * k.w * 0.45, 1.8, 0.8),
              );
              g = Math.max(g, Math.max(v * 0.5, jet * (0.7 + 0.4 * k.rel)));
            }
            n.amt = Math.min(1.3, n.amt * 1.5 * g) * smoothstep(0.15, 0.5, g);
            n.gate = g;
            n.n1 = n.n1 * 0.6 + 2.4 * (g - 0.6);
            n.n2 = n.n2 * 0.5 + 1.5 * (g - 0.6);
          }),
        );
      }
    for (let i = all.length - 1; i >= 0; i--)
      if (all[i].kind === 0 && !strikes.some((k) => k.C === all[i])) all.splice(i, 1);
  }
  const list = [],
    segs = [];
  let base = 0,
    along0 = 0;
  for (const C of all) {
    const m = C.cols.length;
    if (m < 2) continue;
    for (let s = 0; s < NS && !C.bundle; s++) {
      const a = C.cols.map((c) => c.nodes[s].amt);
      for (let j = 0; j < m; j++)
        C.cols[j].nodes[s].amt =
          (0.5 * a[j] + 0.25 * (a[Math.max(0, j - 1)] + a[Math.min(m - 1, j + 1)])) *
          Math.min(1, (C.kind ? 0.3 : 0.1) + Math.min(j, m - 1 - j) * 0.6);
    }
    C.base = base;
    base += m;
    C.along0 = along0;
    list.push(C);
    for (let j = 0; j < m - 1; j++) {
      let any = false;
      for (let s = 0; s < NS && !any; s++)
        any = Math.max(C.cols[j].nodes[s].amt, C.cols[j + 1].nodes[s].amt) > (C.bundle ? 0.1 : 0.02);
      segs.push(any ? 1 : 0);
    }
    along0 = (along0 + 23.7) % 60;
  }
  const ncol = Math.max(1, base),
    cdata = new Float32Array(ncol * 8);
  const index = new Int32Array(ncol * NS).fill(-1),
    packed = [];
  const segList = [];
  let used = 0;
  const tmp = [];
  for (const C of list)
    C.cols.forEach((c, j) => {
      const id = C.base + j,
        m = C.cols.length;
      const nb = (d) => C.cols[clamp(j + d, 0, m - 1)];
      cdata.set([c.dx, c.dz, C.along0 + (c.s ?? j), C.kind, ...(C.chr || [c.x, c.y, c.z]), c.bx || 0], id * 8);
      cdata[id * 8 + 2] = C.along0 + (j === 0 ? 0 : c.s || j * 0.75);
      if (j < m - 1) segList.push(id);
      for (let s = 0; s < NS; s++) {
        let need = false;
        for (let a = -1; a <= 1 && !need; a++)
          for (let b = -1; b <= 1; b++)
            if (nb(a).nodes[(s + b + NS) % NS].amt > 0.01) {
              need = true;
              break;
            }
        if (!need) continue;
        const n = c.nodes[s],
          t = c.fn(n, s / SFPS);
        if (!(Number.isFinite(n.amt + t.life + t.th + t.air) && t.keys.every(Number.isFinite))) continue;
        tmp.push([id * NS + s, n.amt, t]);
        c.nodes[s].path = t;
      }
    });
  const out = new Float32Array(Math.max(1, tmp.length) * NSTR);
  tmp.forEach(([k, amt, t], i) => {
    index[k] = i;
    const o = i * NSTR;
    out.set([amt, t.life, t.th, t.air], o);
    for (let q = 0; q < SK; q++)
      out.set(
        [t.keys[q * 3], t.keys[q * 3 + 1], t.keys[q * 3 + 2], q === 1 ? t.side || 0 : t.gate || 0],
        o + 4 + q * 4,
      );
  });
  const win = Math.ceil((MAXL + CHURN) * SFPS);
  const act = Array.from({ length: NS }, () => []);
  for (const id of segList)
    for (let ss = 0; ss < NS; ss++) {
      const s1 = (ss + NS - 1) % NS,
        q4 = [id * NS + ss, id * NS + s1, (id + 1) * NS + ss, (id + 1) * NS + s1].map((k) => index[k]);
      if (q4.some((k) => k < 0)) continue;
      let life = 0,
        amt = 0;
      for (const k of q4) {
        amt = Math.max(amt, out[k * NSTR]);
        life = Math.max(life, out[k * NSTR + 1]);
      }
      if (amt < (cdata[id * 8 + 3] > 0.5 ? 0.15 : 0.02)) continue;
      const span = Math.min(win, Math.ceil((life + (cdata[id * 8 + 3] > 0.5 ? CHURN : 0.3)) * SFPS) + 1);
      for (let d = -1; d <= span; d++) act[(ss + d + NS) % NS].push((id << 8) | ss);
    }
  for (let s = 0; s < NS; s++) act[s] = Uint32Array.from(act[s]);
  return {
    data: out,
    index,
    cdata,
    act,
    win,
    chains: list,
    ncol,
    nodes: tmp.length,
    strikes: strikes.map(({ x, z, t, rel, w }) => ({ x, z, t, rel, w })),
  };
}
