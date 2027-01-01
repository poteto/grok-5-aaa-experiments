//
import { TEXEL0, NL, NPAGE, CHARTS, pageM, S0, SLEN, L0, RSTRIP, TSTRIP, TLEN, NTIE, RK, TK } from './layout.js';
import { TIE0 } from './bake.js';

export const LV0 = 4,
  HEAD = LV0 + CHARTS.length * NL;
//
export const LOD = [
  { off: 0.3, end: 5.6, give: 1.0 },
  { off: 0.0, end: 6.8, give: 0.7 },
  { off: 0.2, end: 5.9, give: 0.9 },
  { off: 0.0, end: 6.2, give: 0 },
];

/*                                                */
function sides(m) {
  const o = [];
  for (const [i, s] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [2, -1],
  ]) {
    const p = [0, 4, 8, 12].map((k) => m[k + 3] + s * m[k + i]),
      l = Math.hypot(p[0], p[1], p[2]) || 1;
    o.push(p.map((v) => v / l));
  }
  return o;
}

//
export const SPLIT = -0.8;
//
const BAND = 0.4;

export function streamer({ site, ties, sun, RC, s0, s1 }) {
  const tab = new Float32Array(HEAD * 4 + Math.ceil(CHARTS.total / 4) * 4);
  const T = tab.subarray(HEAD * 4);
  CHARTS.forEach((c, ci) => c.lv.forEach((v, l) => tab.set([v.nx, v.ny, v.off, LOD[ci].off], (LV0 + ci * NL + l) * 4)));
  const NF = SLEN + 1,
    F = [];
  for (let i = 0; i < NF; i++) {
    const f = site.F(S0 + i);
    F.push([f.p[0], f.p[1], f.p[2], f.H[0], f.H[2]]);
  }
  const fr = (s) => F[Math.max(0, Math.min(NF - 1, Math.round(s - S0)))];
  const P = (s, l, y) => {
    const i = Math.max(0, Math.min(NF - 1, Math.round(s - S0))),
      f = F[i],
      d = s - S0 - i;
    return [f[0] + f[3] * d - f[4] * l, f[1] + y, f[2] + f[4] * d + f[3] * l];
  };
  const tieAt = new Array(NTIE).fill(null);
  for (const t of ties) {
    const i = Math.round(t.s / 0.56) - TIE0;
    if (i >= 0 && i < NTIE) tieAt[i] = t;
  }
  const sunAt = (s) => {
    const f = fr(s);
    return [sun[0] * f[3] + sun[2] * f[4], -sun[0] * f[4] + sun[2] * f[3], sun[1]];
  };
  const locate = (cam) => {
    let bi = 0,
      bd = 1e18;
    for (let i = 0; i < NF; i++) {
      const f = F[i],
        d = (f[0] - cam[0]) ** 2 + (f[2] - cam[2]) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const f = F[bi],
      x = cam[0] - f[0],
      z = cam[2] - f[2];
    return [S0 + bi + x * f[3] + z * f[4], -x * f[4] + z * f[3], cam[1] - f[1]];
  };
  const bedY = (l) => -0.19 - Math.max(0, Math.abs(l) - 1.4) * 0.5;
  //
  const box = (ch, l, i, j) => {
    const m = pageM(l),
      u0 = i * m,
      u1 = u0 + m,
      v0 = j * m,
      v1 = v0 + m;
    if (ch === 0) {
      const sa = S0 + u0,
        sb = S0 + u1;
      if (sb < s0 || sa > s1) return null;
      const la = L0 + v0,
        lb = Math.min(L0 + v1, 4.5);
      if (la > 4.5) return null;
      const ya = Math.min(bedY(la), bedY(lb)),
        yb = la < 0 && lb > 0 ? -0.19 : Math.max(bedY(la), bedY(lb));
      return [sa, sb, la, lb, ya - (lb > 2.5 ? 1.0 : 0.05), yb + 0.05];
    }
    if (ch === 1) {
      const sa = S0 + u0 / RK,
        sb = S0 + u1 / RK;
      if (sb < s0 || sa > s1 + 1) return null;
      const k0 = Math.floor(v0 / RSTRIP + 1e-6),
        k1 = Math.min(3, Math.floor(v1 / RSTRIP - 1e-6));
      let la = 9,
        lb = -9;
      for (let k = k0; k <= k1; k++) {
        const c = k < 2 ? -RC : RC;
        la = Math.min(la, c - 0.07);
        lb = Math.max(lb, c + 0.07);
      }
      if (sb > -62) {
        la = Math.min(la, -0.1);
        lb = Math.max(lb, 0.1);
      }
      return [sa, sb, la - 0.1, lb + 0.1, -0.16, 0.0];
    }
    const a = Math.max(0, Math.floor(v0 / TSTRIP + 1e-6)),
      b = Math.min(NTIE - 1, Math.floor(v1 / TSTRIP - 1e-6));
    let lo = 1e9,
      hi = -1e9;
    for (let k = a; k <= b; k++)
      if (tieAt[k]) {
        lo = Math.min(lo, tieAt[k].s);
        hi = Math.max(hi, tieAt[k].s);
      }
    if (lo > hi) return null;
    if (a === b) {
      const y0 = v0 - (a + 0.5) * TSTRIP,
        y1 = y0 + m;
      if (y0 > 0.2 || y1 < -0.2) return null;
    }
    const la = Math.max(-1.5, (u0 - TLEN / 2) / TK),
      lb = Math.min(1.5, (u1 - TLEN / 2) / TK);
    if (la >= lb) return null;
    return [lo - 0.2, hi + 0.2, la, lb, -0.25, -0.13];
  };
  const res = new Map(); //
  const free = [];
  for (let i = NPAGE - 1; i >= 0; i--) free.push(i);
  const FIX = [];
  for (const [l, i0, i1, n] of [
    [0, 0, 2, 2],
    [0, 2, 3, 4],
    [0, 3, 8, 3],
  ]) {
    const V = CHARTS[3].lv[l];
    for (let j = 0; j < n; j++)
      for (let i = i0; i < i1; i++) FIX.push({ key: V.off + j * V.nx + i, ch: 3, l, i, j, pri: 0 });
  }
  const NFIX = FIX.length;
  let clock = 0,
    dirty = [1e9, -1];
  const mark = (k) => {
    if (k < dirty[0]) dirty[0] = k;
    if (k > dirty[1]) dirty[1] = k;
  };
  const write = (p) => {
    const v = p.hide ? 0 : p.slot + 1 + 512 * Math.max(1, Math.round(Math.min(p.fade, p.bw ?? 1) * 63));
    if (T[p.key] !== v) {
      T[p.key] = v;
      mark(p.key);
    }
  };
  const st = { generated: 0, total: 0, wanted: 0, gbias: 0, pinned: 0 };
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  function want(view, bias, out, g0 = 0) {
    const cam = view.camPos,
      px = (view.pxScale || 1300) * 0.95,
      pl = view.viewProj ? sides(view.viewProj) : view.planes || [];
    const q = locate(cam);
    const reach = TEXEL0 * 2 ** (6.8 - bias) * px;
    if (Math.hypot(Math.max(0, Math.abs(q[1]) - 4), q[2], Math.max(0, s0 - q[0], q[0] - s1)) > reach) return out;
    for (let ch = 0; ch < 3; ch++) {
      const C = CHARTS[ch],
        gc = g0 * LOD[ch].give,
        o = LOD[ch].off + bias + gc - Math.log2(TEXEL0 * px) + (ch ? -0.4 : 0),
        end = LOD[ch].end + gc;
      //
      const visit = (l, i, j, bw = 1) => {
        const V = C.lv[l];
        if (i >= V.nx || j >= V.ny) return true;
        const b = box(ch, l, i, j);
        if (!b) return true;
        const ns = cl(q[0], b[0], b[1]),
          nl = cl(q[1], b[2], b[3]),
          ny = cl(q[2], b[4], b[5]);
        const cs = (b[0] + b[1]) / 2,
          clat = (b[2] + b[3]) / 2,
          cy = (b[4] + b[5]) / 2;
        const w = P(cs, clat, cy),
          F0 = fr(cs),
          mg = 0.1 + 0.02 * l,
          hs = (b[1] - b[0]) / 2 + mg,
          hl = (b[3] - b[2]) / 2 + mg,
          hy = (b[5] - b[4]) / 2 + mg;
        for (const p of pl) {
          const e =
            Math.abs(p[0] * F0[3] + p[2] * F0[4]) * hs +
            Math.abs(-p[0] * F0[4] + p[2] * F0[3]) * hl +
            Math.abs(p[1]) * hy;
          if (p[0] * w[0] + p[1] * w[1] + p[2] * w[2] + p[3] < -e) return true;
        }
        const dh = Math.hypot(ns - q[0], nl - q[1]),
          dv = Math.abs(ny - q[2]);
        const dmin = Math.max(Math.hypot(dh, dv), 0.05);
        const fh = Math.hypot(
          Math.max(Math.abs(b[0] - q[0]), Math.abs(b[1] - q[0])),
          Math.max(Math.abs(b[2] - q[1]), Math.abs(b[3] - q[1])),
        );
        const dmax = Math.max(Math.hypot(fh, dv), 0.05);
        //
        const hv = Math.max(Math.abs(q[2] - cy), 0.05);
        const slant = (d) => {
          const r = Math.max(1, d / hv);
          return Math.max(Math.sqrt(r), r / 3);
        };
        let gmin = 1,
          gmax = slant(dmax);
        if (ch === 0) gmin = slant(dmin) * (b[3] > 2.4 || b[2] < -2.4 ? 0.7 : 0.9);
        else if (ch === 2) gmin = 1 + (slant(dmin) - 1) * 0.6;
        else {
          const r = Math.max(1, dmin / Math.max(Math.hypot(nl - q[1], dv), 0.05));
          gmin = Math.max(1, Math.sqrt(r) * 0.85) * (dmin > 3 ? 0.7 : 1);
          gmax = Math.max(gmax, 2);
        }
        const lmin = Math.log2(dmin * gmin) + o,
          lmax = Math.log2(dmax * gmax) + o;
        if (lmin >= end) return false;
        if (l > 0 && lmin < l + SPLIT) {
          let all = true;
          const cw = Math.min(bw, (l + SPLIT - lmin) / BAND);
          for (let k = 0; k < 4; k++) if (!visit(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), cw)) all = false;
          if (all && cw >= 1 && lmax < l + 1.0) return true;
        }
        const key = V.off + j * V.nx + i;
        const pri = dmin;
        const had = out.get(key);
        if (!had) out.set(key, { key, ch, l, i, j, pri, bw });
        else if (pri < had.pri) had.pri = pri;
        return true;
      };
      const V = C.lv[NL - 1];
      for (let j = 0; j < V.ny; j++) for (let i = 0; i < V.nx; i++) visit(NL - 1, i, j);
    }
    return out;
  }
  //
  const order = (m) => [...m.values()].sort((a, b) => a.pri / (1 << a.l) - b.pri / (1 << b.l) || a.key - b.key);
  function select(view, bias, cap, fine = 4) {
    let g = 0,
      L = order(want(view, bias, new Map()));
    if (L.length > cap) {
      //
      let lo = 0,
        hi = 0,
        best = null;
      for (let n = 1; n <= 8 && !best; n++) {
        lo = g;
        g = n * 0.5;
        L = order(want(view, bias, new Map(), g));
        if (L.length <= cap) {
          best = L;
          hi = g;
        }
      }
      if (best) {
        for (let n = 0; n < fine; n++) {
          const mid = (lo + hi) / 2,
            M = order(want(view, bias, new Map(), mid));
          if (M.length <= cap) {
            best = M;
            hi = mid;
          } else lo = mid;
        }
        L = best;
        g = hi;
      }
    }
    return { L: L.slice(0, cap), g: Math.round(g * 100) / 100 };
  }
  const evict = (p) => {
    res.delete(p.key);
    T[p.key] = 0;
    mark(p.key);
    free.push(p.slot);
    if (p.pin) st.pinned--;
  };
  function admit(list, budget, fade, pin, jobs) {
    let victims = null,
      n = 0;
    for (const w of list) {
      const have = res.get(w.key);
      if (have) {
        have.t = clock;
        if (have.hide) {
          have.hide = false;
          have.bw = 1;
          write(have);
        }
        if (pin && !have.pin) {
          have.pin = 1;
          st.pinned++;
        }
        continue;
      }
      if (n >= budget) continue;
      if (!free.length) {
        victims ||= [...res.values()]
          .filter((p) => p.t < clock && p.ch !== 3)
          .sort((a, b) => (a.pin || 0) - (b.pin || 0) || a.t - b.t || a.l - b.l);
        const v = victims.shift();
        if (!v || (pin === 2 && v.pin)) break;
        evict(v);
      }
      const m = pageM(w.l),
        p = { ...w, slot: free.pop(), t: clock, fade, pin: pin ? 1 : 0 };
      if (pin) st.pinned++;
      res.set(w.key, p);
      write(p);
      n++;
      const s =
        w.ch === 2
          ? (TIE0 + Math.floor(((w.j + 0.5) * m) / TSTRIP)) * 0.56
          : S0 + ((w.i + 0.5) * m) / (w.ch === 1 ? RK : 1);
      jobs.push({ ch: w.ch, u: w.i * m, v: w.j * m, tx: TEXEL0 * (1 << w.l), slot: p.slot, sun: sunAt(s) });
    }
    return n;
  }
  let lastKey = '',
    aKey = '',
    aList = [];
  return {
    tab,
    st,
    res,
    /*                      */
    update(view, { bias = 0, settle, dt = 1 / 60, ahead, budget = 6 }) {
      const jobs = [];
      const k =
        view.camPos.join() +
        '|' +
        view.pxScale +
        '|' +
        bias +
        '|' +
        (view.viewProj ? [0, 2, 6, 9].map((i) => view.viewProj[i]).join() : '');
      if (settle && k === lastKey && !ahead) {
        st.generated = 0;
        return jobs;
      }
      clock++;
      let { L, g } = select(view, bias, NPAGE - 4 - NFIX, settle ? 4 : 1);
      //
      if (!settle && (g > 0 || st.gbias > 0)) {
        const h = Math.ceil(g * 4) / 4;
        g = h < st.gbias - 0.5 || h > st.gbias ? h : st.gbias;
        if (g > 0) L = order(want(view, bias, new Map(), g)).slice(0, NPAGE - 4 - NFIX);
      }
      st.wanted = L.length;
      if (g !== st.gbias) {
        st.gbias = g;
        CHARTS.forEach((c, ci) => (tab[(LV0 + ci * NL) * 4 + 3] = LOD[ci].off + g * LOD[ci].give));
        st.hdr = true;
      }
      for (const w of L) {
        const p = res.get(w.key);
        if (p) {
          p.t = clock;
          p.bw = w.bw;
          p.hide = false;
          write(p);
        }
      }
      //
      if (settle)
        for (const p of res.values())
          if (p.t < clock && p.ch !== 3 && !p.hide) {
            p.hide = true;
            write(p);
          }
      let A = [];
      if (ahead) {
        const ak = ahead.t + '|' + bias + '|' + ahead.pxScale;
        if (ak !== aKey) {
          aKey = ak;
          aList = select(ahead, bias, NPAGE - 4 - NFIX).L.slice(0, 80);
        }
        A = aList;
        for (const w of A) {
          const p = res.get(w.key);
          if (p) p.t = clock;
        }
      }
      let n = admit(L, settle ? 1e9 : budget, settle ? 1 : 0, 0, jobs);
      if (A.length) n += admit(A, settle ? 40 : Math.max(2, budget - n + 2), 1, 2, jobs);
      for (const p of res.values())
        if (p.fade < 1) {
          p.fade = settle ? 1 : Math.min(1, p.fade + dt / 0.25);
          write(p);
        }
      st.generated = n;
      st.total += n;
      lastKey = settle ? k : '';
      return jobs;
    },
    fixed() {
      clock++;
      const jobs = [];
      admit(FIX, 1e9, 1, 1, jobs);
      return jobs;
    },
    /*                                                                            */
    footprint(view) {
      const pl = view.viewProj ? sides(view.viewProj) : view.planes || [],
        c = view.camPos;
      let best = Infinity;
      for (let s = s0; s <= s1; s += 2) {
        const w = P(s, 0, -0.1),
          d = Math.hypot(w[0] - c[0], w[1] - c[1], w[2] - c[2]);
        if (d < best && pl.every((p) => p[0] * w[0] + p[1] * w[1] + p[2] * w[2] + p[3] > -1.5)) best = d;
      }
      return best / (view.pxScale || 1300);
    },
    /*                                                                                                         */
    fillAhead(shots, cap) {
      clock++;
      const jobs = [];
      for (const views of shots) {
        const L = views.flatMap((v) => select(v, 0, NPAGE - 4 - NFIX).L);
        for (const ch of [1, 2, 0])
          if (jobs.length < cap)
            admit(
              L.filter((w) => w.ch === ch),
              cap - jobs.length,
              1,
              1,
              jobs,
            );
      }
      for (const p of res.values())
        if (p.ch !== 3) {
          p.hide = true;
          write(p);
        }
      st.total += jobs.length;
      lastKey = '';
      return jobs;
    },
    flush(dev, buf, base) {
      if (st.hdr) {
        st.hdr = false;
        dev.queue.writeBuffer(buf, base - (HEAD - LV0) * 16, tab, LV0 * 4, (HEAD - LV0) * 4);
      }
      if (dirty[1] < 0) return;
      const a = dirty[0] & ~3,
        b = (dirty[1] + 4) & ~3;
      dev.queue.writeBuffer(buf, base + a * 4, T, a, b - a);
      dirty = [1e9, -1];
    },
    perLevel() {
      const o = new Array(NL).fill(0);
      for (const p of res.values()) o[p.l]++;
      return o;
    },
  };
}
