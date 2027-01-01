import { TW } from '../../../station/tower/tower.js';
import { setoff } from './setoff.js';
import { MAT, clamp, mix, ss, rng, levels } from '../../mason.js';
import { OPENINGS, opening, surround } from '../../openings.js';
import { keyFor } from '../../light.js';

export function build(ctx) {
  const K = +(ctx.params.tower_k ?? ctx.params.relief ?? 1),
    B = ctx.bold || 0;
  const P = { k: K, chip: +(ctx.params.tw_chip ?? 1) };
  const tone = +(ctx.params.tw_tone ?? 1.08) * (1 + 0.15 * B),
    con = +(ctx.params.tw_con ?? 1) * (1 + 0.4 * B);
  const out = [];
  const ops = OPENINGS.map((q) => opening(q, TW.door, TW.sill));
  const made = [];
  if (K > 0)
    ops.forEach((o, i) => {
      const rm = TW.r(o.y0 + o.H / 2),
        n = [Math.cos(o.a), 0, Math.sin(o.a)],
        c = TW.at(o.a, rm + 0.2, o.y0 + o.H / 2);
      const L = ctx.look(c, n, o.door ? 3 : 1.8);
      if (!L.fp) return;
      let cam = null,
        best = -9,
        graze = false;
      for (const q of ctx.cams) {
        const x = q.pos[0] - TW.cx,
          z = q.pos[2] - TW.cz,
          f = (x * n[0] + z * n[2]) / Math.hypot(x, z);
        if (f > -0.5 && f < 0.3) graze = true;
        if (L.shots[q.shot] && f > best) {
          best = f;
          cam = q;
        }
      }
      if (best < 0.45) return;
      const S = surround(o, Math.min(1.6, K) * (graze && !o.door ? 0.55 : 1), graze && !o.door ? B * 0.4 : B);
      const rAt = (y) => TW.r(o.y0 > TW.mid ? Math.max(y, TW.mid + 0.01) : Math.min(y, TW.mid));
      const map = (p) => {
        const y = o.y0 + p[1],
          t = o.a - p[0] / rm,
          r = rAt(y) + p[2];
        return [TW.cx + Math.cos(t) * r, y, TW.cz + Math.sin(t) * r];
      };
      const lv = levels(
        (M) => frame(M, o, S, i, tone, B),
        { map, key: cam ? keyFor(cam) : [0, -1], ref: n, con, e: clamp(L.fp * 1.1, 0.08, 0.2) },
        [0, 0.035, 0.08],
      );
      out.push({ c, r: o.door ? 4 : 2.6, n, hide: [], levels: lv, inst: false });
      made.push(i);
    });
  out.push(...setoff(ctx, P, (a) => 0.35 + 0.3 * Math.sin(a * 3), B));
  if (ctx.report) {
    const w = surround(ops[1], Math.min(1.6, K), B),
      d = surround(ops[0], Math.min(1.6, K), B),
      r2 = (x) => +x.toFixed(2);
    ctx.report.tower = {
      surrounds: made.length,
      made,
      door: made.includes(0),
      jamb: r2(w.jamb),
      out: r2(w.out),
      sill: r2(w.sillOut),
      sillW: r2(2 * w.sillW),
      hood: r2(w.hoodOut),
      doorOut: r2(d.out),
      doorHood: r2(d.hoodOut),
      setoff: r2(0.27 + (0.16 + 0.32 * B) * Math.min(1.5, K)),
    };
  }
  return out;
}

function frame(M, o, S, id, tone, B) {
  const R = rng(id * 977 + 31),
    { hw, ys, sill, rr, cy, spread } = o;
  const st = (k = 1, wear = 0.4) => {
    const t = 0.9 * tone * k * R.r(0.95, 1.05);
    M.stone(MAT.DRESSED, [t * 1.01, t, t * 0.98], { seed: R(), wear });
  };
  const ch = o.door ? 0.08 : 0.06,
    gap = 0.03;
  const back = -0.25;
  const reveal = (inner) => (f) => (f === inner ? { k: 0.62, ao: 0.7 } : f === 2 ? { k: 0.8, ao: 0.7 } : {});
  const A0 = Math.PI / 2 - spread,
    A1 = Math.PI / 2 + spread;
  const arc = (r, a) => [Math.cos(a) * r, cy + Math.sin(a) * r];
  const ro = rr + S.ring;
  let yJ = sill;
  if (!o.door) {
    const w = S.sillW,
      z = S.sillOut,
      y1 = sill + 0.04,
      y0 = y1 - S.sillH;
    st(1.05, 0.6);
    const sec = [
      [-0.5, y0, 0.6, 0.6],
      [z * 0.55, y0, 0.6, 0.6, 1],
      [z * 0.8, y0 + 0.07, 0.8, 0.8, -1],
      [z, y0 + 0.12, 1, 1, 1],
      [z, y1 - 0.1, 1.05, 1, 1],
      [z - 0.06, y1 - 0.05, 1.15, 1, -1],
      [-0.5, y1 + 0.02, 1.1, 1, 1],
    ];
    const n = Math.max(1, Math.round((2 * w) / (M.e * 1.5)));
    M.sweep(n, sec, (j, s, t) => [mix(-w, w, j / n), t, s], { skipSeg: (i, p, q) => p[0] < -0.4 && q[0] < -0.4 });
    for (const s of [-1, 1]) {
      st(0.95);
      const x = s * (hw + S.jamb * 0.5),
        cw = 0.24 * (1 + 0.2 * B),
        d = 0.55 * (1 + 0.3 * B),
        cz = z * 0.7;
      const cs = [
        [back, y0 - d, 0.7, 0.7],
        [0.04, y0 - d, 0.8, 0.8, 1],
        [0.1, y0 - d * 0.75, 0.9, 0.9, -1],
        [cz * 0.8, y0 - d * 0.35, 0.95, 0.9, 1],
        [cz, y0 - 0.1, 0.85, 0.8, -1],
        [cz, y0, 0.7, 0.7, 1],
        [back, y0, 0.7, 0.7],
      ];
      M.sweep(1, cs, (j, q, t) => [x + (j ? cw : -cw), t, q], {
        skipSeg: (i, p, q) => (p[0] === back && q[0] === back) || (p[1] === y0 && q[1] === y0),
      });
    }
    yJ = y1;
  } else {
    for (const s of [-1, 1]) {
      st(0.95, 0.6);
      M.box(s * (hw - 0.02), -0.3, back, s * (hw + S.jamb + 0.3), 0.55, S.out + 0.14, ch, 16 | 4);
    }
    yJ = 0.55;
  }
  const imp = o.door ? 0.34 : 0.26,
    yTop = ys - imp;
  const nj = Math.max(2, Math.round((yTop - yJ) / (o.door ? 0.75 : 0.62)));
  for (let j = 0; j < nj; j++) {
    const a = mix(yJ, yTop, j / nj) + gap / 2,
      b = mix(yJ, yTop, (j + 1) / nj) - gap / 2,
      w = S.jamb + ((nj - j) % 2 ? 0 : S.tooth);
    for (const s of [-1, 1]) {
      st(o.door ? 1.2 : 1.05);
      const z = S.out + R.r(-0.01, 0.015);
      M.box(s * (hw - 0.01), a, -0.6, s * (hw + w), b, z, ch, 16, { face: reveal(s > 0 ? 0 : 1) });
    }
  }
  const xEnd = o.door ? ro : Math.max(hw + S.jamb, arc(ro, A0)[0]);
  for (const s of [-1, 1]) {
    st(1.05, 0.55);
    const x1 = xEnd + (o.door ? S.hood + 0.12 : 0.12);
    M.box(s * (hw - 0.05), yTop, back, s * x1, ys, S.out + (o.door ? 0.16 : 0.1), ch, 16, {
      face: reveal(s > 0 ? 0 : 1),
    });
  }
  const nv = o.door ? 9 : 5,
    da = (A1 - A0) / nv,
    g = gap / 2 / rr;
  for (let i = 0; i < nv; i++) {
    const key = i === nv >> 1,
      a0 = A0 + i * da + g,
      a1 = A0 + (i + 1) * da - g;
    const r1 = key ? ro + S.hood + (o.door ? 0.25 : 0.1) : ro,
      z = key ? S.key + 0.06 : S.out + R.r(-0.01, 0.015);
    st((key ? 1.12 : 1.05) * (o.door ? 1.12 : 1), 0.45);
    const r0 = rr - 0.01,
      e = key ? 0.04 : 0;
    const p = [arc(r0, a0 - e), arc(r0, a1 + e), arc(r1, a0 - e * 1.6), arc(r1, a1 + e * 1.6)];
    const C = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [...p[k & 3], k & 4 ? z : -0.6]);
    M.hex(C, ch, 16, {
      face: (f) =>
        f === 2
          ? { k: 0.6, ao: 0.65 }
          : f === 5 && !key
            ? { k: (u) => mix(1.05, 0.72, ss(0.3, 1, u)), ao: (u) => mix(1, 0.75, ss(0.4, 1, u)) }
            : {},
    });
  }
  const hd = S.hood,
    hz = S.hoodOut;
  const hs = [
    [0, back, 0.6, 0.6],
    [0, hz * 0.6, 0.6, 0.6, 1],
    [hd * 0.25, hz, 0.95, 0.95, 1],
    [hd * 0.7, hz, 1.1, 1, -1],
    [hd, hz * 0.75, 1.15, 1, 1],
    [hd * 1.05, back, 1.05, 1, 1],
  ];
  const kc = A0 + (nv >> 1) * da,
    kd = kc + da;
  for (const [b0, b1] of [
    [A0, kc + 0.01],
    [kd - 0.01, A1],
  ]) {
    st(1.08, 0.6);
    const n = Math.max(2, Math.round(((b1 - b0) * ro) / (M.e * 1.2)));
    M.sweep(
      n,
      hs,
      (j, s, t) => {
        const q = arc(ro + s, mix(b0, b1, j / n));
        return [q[0], q[1], t];
      },
      { skipSeg: (i, p, q) => p[1] === back && q[1] === back },
    );
  }
  if (o.door)
    for (const s of [-1, 1]) {
      st(1.05, 0.6);
      M.box(s * (ro - 0.05), ys, back, s * (ro + hd + 0.15), ys + 0.32, hz + 0.04, ch, 16);
    }
}
