import { SHAPE, mad, lerp, UP } from './kit.js';
import { strap, scab } from './greatframe.js';
const STYLES = {
  1: { tw: 2, gap: 2, tMode: 0, gMode: 1, gGirt: 1 },
  2: { tw: 1, gap: 2, tMode: 0, gMode: 1, gGirt: 2 },
  3: { tw: 2, gap: 2, tMode: 1, gMode: 1, gGirt: 1 },
};
export const TOWER = {
  twOn: 1,
  twTW: 0.26,
  twTT: 0.12,
  twGW: 0.3,
  twGT: 0.13,
  twGirt: 0.24,
  twTG: 1.1,
  twLegG: 1.0,
  twG: 0.9,
  twGG: 0.84,
  twPost: 0.38,
  twPG: 1.0,
  twTone: 1.03,
  twSilv: 0.03,
  twGSilv: -0.05,
  twTail: 0.85,
};
const CHEAP = { shape: SHAPE.TIE };
export const styleOf = (D) => ({ ...(STYLES[D.twOn] || STYLES[1]), ...(D.twStyle || {}) });
function split(n, tw, gap, closed) {
  let best = null;
  for (let m = 1; m * tw <= n; m++) {
    const ng = closed ? m + 1 : m,
      rest = n - m * tw;
    if (rest < ng) break;
    const err = Math.abs(rest / ng - gap) + (rest / ng > gap + 0.6 ? 2 : 0);
    if (!best || err < best.err) best = { m, ng, rest, err };
  }
  if (!best) return 'g'.repeat(n);
  const { m, ng, rest } = best,
    gs = [];
  for (let i = 0; i < ng; i++) gs.push(Math.round((rest * (i + 1)) / ng) - Math.round((rest * i) / ng));
  return gs.map((g, i) => 'g'.repeat(g) + (i < m ? 'T'.repeat(tw) : '')).join('');
}
export function planTowers(K, list, dir) {
  const S = styleOf(K.D),
    n = list.pats.length;
  const at = (i) => (dir > 0 ? n - 1 - i : i);
  const depth = (i) => {
    const j = at(i);
    return Math.min(list[j].L.length, list[j + 1].L.length) - 1;
  };
  const seq = new Array(n).fill('');
  for (let i = 0; i < n;) {
    if (list.pats[at(i)] === 6) {
      seq[i++] = 'A';
      continue;
    }
    let j = i;
    while (j < n && list.pats[at(j)] !== 6 && depth(j) >= 2) j++;
    const closed = j < n && list.pats[at(j)] === 6;
    let len = j - i;
    if (!closed && len > S.tw + S.gap) {
      const per = S.tw + S.gap,
        m = Math.max(1, Math.floor((len + 0.5) / per));
      len = Math.min(len, m * per);
    }
    const str = split(len, S.tw, S.gap, closed) + 'g'.repeat(j - i - len);
    [...str].forEach((c, k) => {
      seq[i + k] = c;
    });
    if (!closed) break;
    i = j;
  }
  const plan = new Array(n).fill('');
  seq.forEach((c, i) => {
    plan[at(i)] = c;
  });
  list.tw = plan;
  plan.forEach((c, i) => {
    if (!c) return;
    for (const b of [list[i], list[i + 1]]) {
      if (b.kind !== 'bent' || b.anchor) continue;
      if (c === 'T') {
        b.mast = 1;
        b.env1 = { ...b.env, tone: K.D.twTone, silver: K.D.twSilv };
      } else b.airy = 1;
    }
  });
  return plan;
}
export function braceTowers(K, Q, list, tag) {
  const { D, W, A, PITCH, SILL, CAP_BOT, SC, C, line, flank, nrmF, heft } = K;
  const S = styleOf(D),
    plan = list.tw,
    BT = D.bt,
    GT = D.gt,
    GW = D.gw,
    FACE = A / 2 + 0.03;
  const girtY = (yB) => yB + GW / 2 + 0.01;
  const tEnv = { hw: K.ub, top: CAP_BOT, tone: D.twTone, silver: D.twSilv };
  const cell = (q, k) => {
    const p = q?.P[k];
    return p && p.yT - p.yB > PITCH * 0.55 ? p : null;
  };
  const maxK = Math.max(0, ...Q.map((q) => q.P.length));
  const groups = [];
  Q.forEach((q, i) => {
    const c = plan[i];
    if (!c) return;
    q.open = c;
    q.mate = null;
    q.role = c === 'g' ? 0 : c === 'A' ? 6 : 7;
    q.pat = c === 'g' ? 0 : 2;
    const g = groups[groups.length - 1];
    if (g && g.c === c && g.i1 === i) {
      g.i1 = i + 1;
      g.q.push(q);
    } else groups.push({ c, i0: i, i1: i + 1, q: [q] });
  });
  const leaf = (P, N, a, b, xs, t, w, e, opt, fine, heavy) => {
    const ps = fine ? xs.map((x) => [x, -90, x, 0]) : null;
    const xm = xs[Math.floor(xs.length / 2)],
      f = (xm - a[0]) / (b[0] - a[0]);
    if (!fine || xs.length < 3 || f < 0.25 || f > 0.75)
      return K.lap('brace', P, N, a[0], a[1], b[0], b[1], t, w, ps, { e0: e, pair: 1, opt });
    const m = [xm, lerp(a[1], b[1], f)];
    const r = K.lap('brace', P, N, a[0], a[1], m[0], m[1], t, w, ps, { e0: e, e1: 0, pair: 1, opt });
    K.lap('brace', P, N, m[0], m[1], b[0], b[1], t, w, ps, {
      e0: 0,
      e1: e,
      pair: 1,
      opt: { ...opt, gain: opt.gain * 0.97 },
    });
    if (r && heavy) {
      const cc = mad(P(m[0], m[1]), N, t / 2);
      scab(K, cc, r.ax, N, 1.8, w * 0.86, { host: r, t: 0.08, q: { gain: 0.95 } });
      strap(K, mad(cc, N, 0.075), r.ax, N, 0.7, w * 0.62, r, { bolts: 2 });
    }
    return r;
  };
  for (const g of groups) {
    const xs = [g.q[0].A.s, ...g.q.map((q) => q.B.s)],
      nc = g.q.length,
      sm = (xs[0] + xs[nc]) / 2;
    const close = K.close(sm),
      hf = heft(sm),
      tower = g.c !== 'g',
      lv = (k) => K.lowView(sm, k);
    const [tone, silver] = K.toneAt(sm);
    K.env = tower ? tEnv : { hw: K.ub, top: CAP_BOT, tone, silver: silver + D.twGSilv };
    const fl = g.q[0].B.flex || g.q[0].A.flex;
    const tail = lerp(1, D.twTail, Math.min(1, Math.max(0, (sm - 140) / 40)));
    const gain = (tower ? D.twTG : D.twG) * g.q[0].gain * tail;
    const mode = tower ? (nc === 1 ? 0 : S.tMode) : S.gMode;
    const every = tower ? 1 : S.gGirt;
    const tw = (k) => (tower ? D.twTW : D.twGW) * (k >= 4 ? 1.08 : 1) * hf;
    const tt = tower ? D.twTT : D.twGT;
    for (let k = 0; k < maxK; k++) {
      const has = (c) => {
        const p = g.q[c]?.P[k];
        if (!p || p.yT - p.yB <= (p.shared ? 1.5 : 2.6)) return null;
        return every === 1 || k % 2 || !cell(g.q[c], k + 1) ? p : null;
      };
      for (let c = 0; c < nc;) {
        const p = has(c);
        if (!p) {
          c++;
          continue;
        }
        let d = c + 1;
        while (d < nc && d - c < 3 && has(d) && Math.abs(has(d).yB - p.yB) < 0.05) d++;
        const y = girtY(p.yB);
        K.at(tag + 'tg' + g.i0 + '.' + k + '.' + c, sm, K.campAt(sm, k));
        W.flex = k < 4 ? fl : null;
        const x0 = xs[c] - (c === 0 ? (tower ? 0.55 : 0.3) : -0.005),
          x1 = xs[d] + (has(d) ? -0.005 : tower ? 0.55 : 0.3);
        for (const sd of [-1, 1]) {
          const P = flank(sd, FACE + GT / 2),
            N = nrmF(sd, sm),
            fine = k < 6 && close && sd > 0,
            sh = fine || lv(k) ? {} : CHEAP;
          K.detail = fine ? 1 : 0;
          const mid = !tower && !(k % 2) && cell(g.q[c], k + 1),
            gw = (tower ? GW : D.twGirt * (mid ? 0.8 : 1)) * hf;
          const m = K.M('girt', P(x0, y), P(x1, y), GT, gw, N, {
            flat: 1,
            gain: (tower ? D.twTG : D.twGG) * tail,
            ...sh,
          });
          if (tower && (k % 2 || nc === 1) && g.q[c].A.st[k + 1] && g.q[d - 1].B.st[k + 1])
            K.M('girt', P(x0 - 0.05, y - GW - SILL - 0.04), P(x1 + 0.05, y - GW - SILL - 0.04), GT, gw, N, {
              flat: 1,
              skip: 1,
              gain: D.twTG * 0.95 * tail,
              ...sh,
            });
          if (fine)
            for (let e = c; e <= d; e++)
              for (const o of [-0.07, 0.07]) K.pin(mad(P(xs[e] + o * 0.6, y + o), N, GT / 2), N, m);
        }
        c = d;
      }
    }
    const panelX = (c, k, w) => {
      const q = g.q[c],
        p = q.P[k];
      if (!p || p.yT - p.yB < 2.2) return;
      const xa = xs[c],
        xb = xs[c + 1],
        R = K.at(tag + 'tp' + q.i + '.' + k, sm, K.campAt(sm, k));
      W.flex = k < 4 ? fl : null;
      const belt = tower && k && ((k - 1) % 2 || nc === 1);
      const lo = girtY(p.yB) + GW / 2 + 0.12 + q.dl * 0.4,
        hi = p.yT - (belt ? 0.42 : 0.2) - q.dh * 0.4 - (lv(k) && !k ? 0.25 : 0),
        e = 0.3 + R() * 0.1;
      const ps = [
        [xa, p.yB, xa, p.yT],
        [xb, p.yB, xb, p.yT],
      ];
      for (const sd of [-1, 1]) {
        const N = nrmF(sd, sm),
          fine = k < 6 && close && sd > 0,
          O = flank(sd, FACE + tt / 2);
        K.detail = fine ? 1 : 0;
        const opt = { gain, ...(fine || lv(k) ? {} : CHEAP) };
        if (hi - lo < 1.8) {
          if (hi - lo > 1.2) K.lap('brace', O, N, xa, lo, xb, hi, tt, w, ps, { e0: e, pair: 1, opt });
          continue;
        }
        const m = K.cross2('brace', O, N, [xa, lo], [xb, hi], [xb, lo], [xa, hi], tt, w, ps, e, {
          cheap: !fine,
          pair: 1,
          opt,
        });
        if (tower && sd > 0 && (close || nc === 1) && S.inner !== 0)
          K.cross2(
            'brace',
            flank(sd, -(FACE + BT / 2)),
            N,
            [xa, lo],
            [xb, hi],
            [xb, lo],
            [xa, hi],
            BT,
            w * 0.9,
            null,
            0.4,
            { cheap: 1, opt: { ...CHEAP, skip: 1, gain: 0.8 } },
          );
        if (fine && m && tower && nc === 1)
          for (const [x, y] of [
            [xa, lo],
            [xb, hi],
            [xb, lo],
            [xa, hi],
          ])
            strap(K, mad(O(x, y), N, tt / 2), [0, 1, 0], N, 0.6, 0.14, m, { bolts: 2 });
      }
    };
    if (tower)
      for (let c = 0; c < nc; c++)
        for (const p of g.q[c].P) {
          const k = p.k;
          if (p.shared && p.yT - p.yB >= 2 && (k < 6 || k % 2))
            for (const sd of [-1, 1]) {
              if (!close && sd < 0) continue;
              K.at(tag + 'ti' + g.q[c].i + '.' + k + sd, sm);
              W.flex = k < 4 ? fl : null;
              K.M(
                'girt',
                C(xs[c] + A / 2, sd * SC, p.yB + 0.13),
                C(xs[c + 1] - A / 2, sd * SC, p.yB + 0.13),
                0.26,
                0.18,
                UP,
                { inner: 1, ...(lv(k) ? {} : CHEAP) },
              );
            }
        }
    if (!tower && S.knee)
      for (let c = 0; c < nc; c++) {
        const xa = xs[c],
          xb = xs[c + 1];
        if (!cell(g.q[c], 0)) continue;
        K.at(tag + 'tk' + g.q[c].i, sm);
        W.flex = fl;
        for (const sd of [-1, 1]) {
          const l = sd * SC,
            y1 = K.STR_BOT - 0.12,
            r = 1.3,
            y0 = K.STR_BOT - 1.9,
            o = lv(0) ? {} : CHEAP;
          K.M('strain', C(xa + 0.95 + r * 0.5, l, y1), C(xb - 0.95 - r * 0.5, l, y1), 0.24, 0.3, UP, o);
          for (const [x, d] of [
            [xa + A / 2, 1],
            [xb - A / 2, -1],
          ])
            K.M('knee', C(x, l, y0), C(x + d * (r + 0.3), l, y1 - 0.1), 0.24, 0.24, nrmF(sd, sm), {
              cut0: K.H_(sm),
              cut1: UP,
              ...o,
            });
        }
      }
    if (mode === 0) {
      for (let c = 0; c < nc; c++) for (const p of g.q[c].P) panelX(c, p.k, tw(p.k));
      continue;
    }
    for (let k0 = 0; k0 < maxK; k0 += 2) {
      const up = g.q.map((q) => cell(q, k0)),
        dn = g.q.map((q) => cell(q, k0 + 1));
      if (!up.some(Boolean)) break;
      const R = K.at(tag + 'tL' + g.i0 + '.' + k0, sm, K.campAt(sm, k0));
      const whole = up.every(Boolean) && dn.every(Boolean);
      const w = tw(k0),
        t = tt;
      if (!whole && (tower || nc !== 2 || !up.every(Boolean))) {
        for (let c = 0; c < nc; c++) for (const k of [k0, k0 + 1]) panelX(c, k, w * 0.92);
        break;
      }
      W.flex = k0 < 4 ? fl : null;
      const ins = tower ? 0.22 : 0,
        yM = girtY(line(k0 + 1)),
        top = up[0].yT;
      let yB = line(k0 + 2);
      if (whole) for (const p of dn) yB = Math.max(yB, p.yB);
      const h = Math.min(
        top - (k0 ? (tower ? 0.55 : 0.32) : lv(0) ? 0.6 : 0.34) - ins - R() * 0.08 - yM,
        yM - (girtY(yB) + GW / 2 + 0.22 + ins + R() * 0.08),
      );
      const yH = yM + h,
        yL = yM - h,
        e = 0.3 + R() * 0.1;
      for (const sd of [-1, 1]) {
        const N = nrmF(sd, sm),
          fine = k0 < 6 && close && sd > 0;
        K.detail = fine ? 1 : 0;
        for (const li of [0, 1]) {
          const off = FACE + GT * 0.6 + (li ? 0 : t);
          const P = flank(sd, off + t / 2);
          const opt = {
            gain: gain * (li ? 0.97 : 1.03),
            seed: R(),
            ...(fine || lv(k0) ? {} : CHEAP),
            skip: li ? 1 : 0,
          };
          const b = [li ? xs[0] : xs[nc], yH],
            a = [li ? xs[nc] : xs[0], yL];
          if (!whole) {
            const low = dn[li ? 1 : 0];
            if (low) leaf(P, N, a, b, xs, t, w, e, opt, fine && !li, true);
            else
              K.lap('brace', P, N, xs[1], yM, b[0], b[1], t, w, fine ? xs.map((x) => [x, -90, x, 0]) : null, {
                e0: e,
                pair: 1,
                opt,
              });
            continue;
          }
          if (tower) {
            const dy = ((w + 0.07) * Math.hypot(b[0] - a[0], 2 * h)) / Math.abs(b[0] - a[0]) / 2;
            K.lap('brace', P, N, a[0], a[1] + dy, b[0], b[1] + dy, t * 0.95, w, null, {
              e0: e,
              opt: { ...CHEAP, seed: opt.seed, gain: opt.gain * 0.94, skip: 1 },
            });
            a[1] -= dy;
            b[1] -= dy;
          }
          leaf(P, N, a, b, xs, t, w, e, opt, fine && !li, true);
          if (lv(k0) && sd > 0)
            for (const v of [a, b]) {
              const cc = mad(P(v[0], v[1]), N, -t / 2 - off / 2);
              K.M('block', mad(cc, UP, -0.2), mad(cc, UP, 0.2), off + 0.03, A * 0.8, N, {
                ...CHEAP,
                skip: 1,
                keep: K.KEEP,
                gain: 0.8,
              });
            }
        }
      }
      if (!whole) break;
    }
  }
  W.flex = null;
  K.detail = 1;
}
