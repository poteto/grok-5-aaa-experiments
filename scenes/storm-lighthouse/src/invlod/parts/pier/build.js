import { MAT, clamp, mix, rng, levels, sub, len, nrm } from '../../mason.js';
import { keyFor, shotCams } from '../../light.js';

const d2 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const r2 = (x) => +x.toFixed(2);

export function build(ctx) {
  const p = ctx.params,
    K = clamp(+(p.pier_k ?? p.relief ?? 1), 0, 1.6),
    B = ctx.bold || 0;
  if (K <= 0) return [];
  const L = ctx.layout,
    Mo = L.mole;
  if (!Mo) return [];
  const amp = K * (1 + 0.4 * B),
    con = +(p.pierCon ?? 0.8) * (1 + 0.25 * B),
    gain = +(p.pierTone ?? 1.08);
  const [s0, s1] = Mo.spine,
    sl = d2(s0, s1),
    sx = (s1[0] - s0[0]) / sl,
    sz = (s1[1] - s0[1]) / sl;
  const sea = Mo.sea || [-sz, sx];
  const loc = (x, z) => [(x - s0[0]) * sx + (z - s0[1]) * sz, (x - s0[0]) * sea[0] + (z - s0[1]) * sea[1]];
  const wld = (s, t, y) => [s0[0] + sx * s + sea[0] * t, y, s0[1] + sz * s + sea[1] * t];
  const cams = shotCams(ctx.cams),
    cam = cams.filter((c) => c.pos[2] > 0).pop() || cams[0];
  const key = cam ? keyFor(cam) : [0, -1];
  const REF = Mo.y - 0.67,
    out = [],
    info = {};
  const CR = Math.min(Mo.halfWidth * 1.08, Mo.headR) - 0.01,
    hc = sl + Mo.headR - 0.4 - CR;
  const G = new Map(),
    walls = [];
  for (const s of ctx.stones) {
    if (s.src !== 'works' || s.kind !== 'quad') continue;
    if (s.grp) {
      let g = G.get(s.grp);
      if (!g) G.set(s.grp, (g = []));
      g.push(s);
    } else walls.push(s);
  }
  const blocks = [];
  for (const [grp, faces] of G) {
    const top = faces.find((f) => f.out[1] > 0.9);
    if (!top) continue;
    const Q = grp.Q,
      Y0 = [0, 1, 2, 3].map((i) => (typeof grp.y0 === 'number' ? grp.y0 : grp.y0[i])),
      Y1 = [0, 1, 2, 3].map((i) => (typeof grp.y1 === 'number' ? grp.y1 : grp.y1[i]));
    const side = faces.find((f) => f !== top) || top;
    const [s, t] = loc(top.c[0], top.c[2]);
    blocks.push({
      grp,
      faces,
      top,
      Q,
      Y0,
      Y1,
      s,
      t,
      La: d2(Q[0], Q[1]),
      Lb: d2(Q[0], Q[3]),
      tint: side.attr.tint,
      mat: top.attr.mat,
      hide: faces.map((f) => f.hide),
      mesh: top.mesh,
    });
  }
  const tintOf = (b, k = 1) => b.tint.map((v) => v * gain * k);
  const emit = (c, r, hide, make, o = {}) => {
    const fp = ctx.seen(c, o.n || null, r);
    if (!fp) return false;
    out.push({
      c,
      r,
      hide,
      n: o.n,
      inst: false,
      levels: levels(make, { key, con, e: clamp(fp * 1.3, 0.1, 0.2), ...o }, o.errs || [0, 0.04, 0.09]),
    });
    return true;
  };
  const quadMap =
    (b, y, u0 = 0, u1 = 1) =>
    (q) => {
      const u = mix(u0, u1, q[0]),
        v = q[2];
      const ax = mix(b.Q[0][0], b.Q[1][0], u),
        az = mix(b.Q[0][1], b.Q[1][1], u),
        bx = mix(b.Q[3][0], b.Q[2][0], u),
        bz = mix(b.Q[3][1], b.Q[2][1], u);
      return [mix(ax, bx, v), y + q[1], mix(az, bz, v)];
    };
  const inM = (b, y, u0 = 0, u1 = 1) => {
    const m = quadMap(b, y, u0, u1),
      La = b.La * (u1 - u0);
    return (q) => m([q[0] / La, q[1], q[2] / b.Lb]);
  };
  const cores = [];
  const parapet = blocks.filter(
    (b) =>
      (b.grp.st === 'cope' || b.grp.st === 'rough' || b.grp.st === 'fix') &&
      (b.grp.sides & 5) === 5 &&
      !b.grp.o?.tight &&
      b.Y0[0] > REF + 0.2 &&
      b.Y0[0] < Mo.crest &&
      b.t > 0 &&
      b.s > 5,
  );
  const lips = blocks.filter(
    (b) => b.grp.st === 'cope' && Math.abs(b.Y0[0] - REF) < 0.02 && b.grp.sides & 1 && !(b.grp.sides & 4),
  );
  const end = parapet.find((b) => b.grp.sides & 8);
  if (end && p.pierEnd !== 0) {
    const [es, et] = loc(...end.Q[0]);
    const ang = Math.atan2(et, es - hc) + 0.16;
    const rad = CR - Mo.parapet / 2 - 0.12,
      C = wld(hc + Math.cos(ang) * rad, Math.sin(ang) * rad, 0);
    const o = [Math.cos(ang) * sx + Math.sin(ang) * sea[0], Math.cos(ang) * sz + Math.sin(ang) * sea[1]];
    const hw = 1.0 + 0.2 * B,
      y0 = Mo.y - 0.3,
      top = Mo.crest + 0.55 * amp + 0.25 * B,
      ov = 0.16 * amp;
    const map = (q) => [C[0] - o[1] * q[0] + o[0] * q[2], q[1], C[2] + o[0] * q[0] + o[1] * q[2]];
    const ok = emit(
      [C[0], Mo.y + 1, C[2]],
      2.4,
      end.hide,
      (M) => newel(M, hw, y0, top, ov, tintOf(end, 0.9), 41, 0.4),
      { map, ref: [o[0], 0, o[1]], con: con * 0.8 },
    );
    if (ok) {
      info.end = { w: r2(2 * hw), rise: r2(top - Mo.crest), over: r2(ov) };
      cores.push({ Q: end.Q, y: Mo.y - 0.1, mesh: end.mesh });
    }
  }
  let moved = 0;
  const shove = 0.7 * amp;
  const driven = (b, u0, u1, mv, i, H, y0) => {
    const La = b.La * (u1 - u0),
      D = b.Lb;
    const base = inM(b, y0, u0, u1),
      cy = Math.cos(mv.yaw),
      sy = Math.sin(mv.yaw);
    const map = (q) => {
      let x = q[0] - La / 2,
        y = q[1],
        z = q[2] - D / 2;
      y += mv.tilt * x + mv.roll * z;
      const X = x * cy - z * sy,
        Z = x * sy + z * cy;
      return base([X + La / 2 + mv.along, y + mv.lift, Z + D / 2 + mv.in]);
    };
    const c = 0.3;
    const cuts = [
      { n: [0.7, 0.8, -0.6], o: [La - c * 0.6, H - c * 0.5, c * 0.6] },
      { n: [-0.5, 0.8, 0.7], o: [c * 0.7, H - c * 0.4, D - c * 0.5] },
    ];
    return {
      map,
      make: (M) => {
        M.stone(MAT.DRESSED, tintOf(b, 1.0), { seed: 0.2 + i * 0.17, wear: 0.5 });
        M.carved(La - 0.04, H, D, 0.13, cuts, 0, { fresh: 1.3, fine: 1.1 });
      },
    };
  };
  const bed = (b, u0, u1, y0, h) => ({
    map: inM(b, y0, u0, u1),
    make: (M) => {
      M.stone(MAT.GRANITE, [0.7, 0.7, 0.7], { seed: 0.3, wear: 0.3, ao: 0.75 });
      M.box(0.0, -0.3, 0.04, b.La * (u1 - u0), h, b.Lb - 0.04, 0.05, 4);
    },
  });
  const group = (b, parts) =>
    emit(
      b.top.c,
      b.La / 2 + 1.8,
      b.hide,
      (M) => {
        for (const q of parts) {
          M.map = q.map;
          q.make(M);
        }
      },
      { ref: [-sea[0], 0, -sea[1]] },
    );
  const still = { in: 0, yaw: 0, tilt: 0, roll: 0, lift: 0, along: 0 };
  const A1 = { in: shove, yaw: 0.28, tilt: 0.06, roll: -0.05, lift: 0.06, along: 0 };
  const caps = parapet.filter((b) => typeof b.grp.y0 !== 'number' && b.grp.st === 'cope').sort((a, b) => b.s - a.s);
  const capMove = (b, mv, i) => {
    const y0 = (b.Y0[0] + b.Y0[1]) / 2,
      H = (b.Y1[0] + b.Y1[1]) / 2 - y0,
      cut = b.La > 3 ? 0.5 : 1;
    const parts = [bed(b, 0, 1, y0, 0.04), driven(b, 0, cut, mv, i, H, y0)];
    if (cut < 1) parts.push(driven(b, cut, 1, still, i + 1, H, y0));
    if (group(b, parts)) {
      moved++;
      cores.push({ Q: b.Q, y: y0, mesh: b.mesh });
    }
  };
  if (B > 0) {
    const near = caps.find((b) => b.s > 30),
      far = caps.find((b) => b.s < 24 && b.s > 12 && b.La > 2.5);
    if (near) capMove(near, A1, 3);
    if (far) capMove(far, { ...A1, yaw: -0.3 }, 5);
    info.moved = { n: moved, shove: r2(shove) };
  }
  const head = lips.filter((b) => b.s > hc - 1 && b.t > -4.2).sort((a, b) => b.t - a.t);
  let chipped = 0;
  const cd = 0.42 * Math.min(1.15, amp);
  const pickL = B > 0 ? [0, 2, 3, 4] : [0, 2, 3];
  head.forEach((b, i) => {
    if (!pickL.includes(i)) return;
    const n = b.La > 2.2 ? 2 : 1,
      parts = [],
      H = (b.Y1[0] + b.Y1[1]) / 2 - REF;
    for (let j = 0; j < n; j++) {
      const u0 = j / n,
        u1 = (j + 1) / n,
        La = b.La / n - 0.03,
        D = b.Lb,
        R = rng(b.top.id * 7 + j);
      const base = inM(b, REF, u0, u1),
        hit = j === 0 || (B > 0 && i === 4);
      const cuts = [];
      if (hit) {
        const left = (i + j) % 2 === 0;
        cuts.push({ n: [left ? -0.5 : 0.5, 0.7, -0.8], o: [left ? cd * 1.0 : La - cd * 1.0, H - cd * 0.6, cd * 0.5] });
        if (La > 1.1) {
          const x = La * (left ? 0.7 : 0.3);
          cuts.push({
            all: [
              { n: [0.45, 0.8, -0.8], o: [x, H - cd * 0.7, 0] },
              { n: [-0.45, 0.8, -0.8], o: [x, H - cd * 0.7, 0] },
            ],
          });
        }
      }
      const drop = hit && i === 2 ? 0.06 : 0;
      parts.push({
        map: (q) => base([q[0] + 0.015, q[1] - drop * (1 - q[2] / D), q[2] - 0.04]),
        make: (M) => {
          M.stone(MAT.DRESSED, tintOf(b, R.r(1.0, 1.1)), { seed: R(), wear: 0.5 });
          M.carved(La, H, D, 0.07, cuts, 4 | 32, { fresh: 1.35, fine: hit ? 0.6 : 3 });
        },
      });
    }
    const o = [b.top.c[0] - wld(hc, 0, 0)[0], 0, b.top.c[2] - wld(hc, 0, 0)[2]];
    if (
      emit(
        b.top.c,
        b.La / 2 + 0.8,
        b.hide,
        (M) => {
          for (const q of parts) {
            M.map = q.map;
            q.make(M);
          }
        },
        { ref: nrm(o) },
      )
    )
      chipped++;
  });
  info.chipped = { n: chipped, depth: r2(cd) };
  const joint = 0.055 * (1 + 0.3 * B),
    proud = 0.13 * Math.min(1.4, amp);
  const sites = [];
  const HC = wld(hc, 0, 0);
  const wallGroup = (c, rx, yLo, yHi, seed, o = {}) => {
    const rect = (s) => Math.abs(s.q[0][1] - s.q[1][1]) < 0.02 && Math.abs(s.q[2][1] - s.q[3][1]) < 0.02;
    const cand = walls.filter(
      (s) =>
        !s.used &&
        !s.o.cheap &&
        !s.o.raw &&
        s.style !== 'fix' &&
        s.style !== 'deep' &&
        rect(s) &&
        Math.abs(s.N[1]) < 0.4 &&
        s.w > 0.3 &&
        s.h > 0.2 &&
        s.q[0][1] > yLo - 0.03 &&
        s.q[3][1] < yHi + 0.03 &&
        Math.hypot(s.c[0] - c[0], s.c[2] - c[2]) < rx + 3 &&
        ctx.seen(s.c, s.N, s.r),
    );
    if (!cand.length) return;
    cand.sort((a, b) => len(sub(a.c, c)) - len(sub(b.c, c)));
    const N0 = cand[0].N,
      R = rng(seed);
    let toW, toL;
    if (o.arc) {
      const [cx, , cz] = HC,
        a0 = Math.atan2(c[2] - cz, c[0] - cx),
        RR = 5;
      toL = (q) => {
        const d = Math.atan2(q[2] - cz, q[0] - cx) - a0;
        return [Math.atan2(Math.sin(d), Math.cos(d)) * RR, q[1], Math.hypot(q[0] - cx, q[2] - cz)];
      };
      toW = (u, y, d) => {
        const a = a0 + u / RR;
        return [cx + Math.cos(a) * d, y, cz + Math.sin(a) * d];
      };
    } else {
      const n = nrm([N0[0], 0, N0[2]]),
        t = [n[2], 0, -n[0]];
      toL = (q) => [(q[0] - c[0]) * t[0] + (q[2] - c[2]) * t[2], q[1], (q[0] - c[0]) * n[0] + (q[2] - c[2]) * n[2]];
      toW = (u, y, d) => [c[0] + t[0] * u + n[0] * d, y, c[2] + t[2] * u + n[2] * d];
    }
    const rows = [];
    for (const s of cand) {
      if (s.N[0] * N0[0] + s.N[2] * N0[2] < (o.arc ? 0.6 : 0.95)) continue;
      const L4 = s.q.map(toL);
      if (!o.arc && Math.abs(L4[0][2]) > 1.2) continue;
      const u0 = Math.min(L4[0][0], L4[1][0]),
        u1 = Math.max(L4[0][0], L4[1][0]);
      const y0 = s.q[0][1],
        y1 = s.q[3][1];
      let r = rows.find((r) => Math.abs(r.y0 - y0) < 0.03 && Math.abs(r.y1 - y1) < 0.03);
      if (!r) rows.push((r = { y0, y1, all: [] }));
      r.all.push({ s, u0, u1, d0: (L4[0][2] + L4[1][2]) / 2, d1: (L4[2][2] + L4[3][2]) / 2 });
    }
    rows.sort((a, b) => a.y0 - b.y0);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.dead) continue;
      let top = r.y1,
        grp = [r];
      for (let j = i + 1; j < rows.length && rows[j].y0 < top - 0.03; j++) {
        grp.push(rows[j]);
        top = Math.max(top, rows[j].y1);
      }
      if (grp.length < 2) continue;
      const all = grp.flatMap((q) => q.all.map((e) => ({ ...e, y0: q.y0, y1: q.y1 })));
      const cols = [];
      for (const e of all.sort((a, b) => a.y0 - b.y0)) {
        const c = cols.find(
          (c) => Math.abs(c.u0 - e.u0) < 0.08 && Math.abs(c.u1 - e.u1) < 0.08 && Math.abs(c.y1 - e.y0) < 0.03,
        );
        if (c) {
          c.more.push(e.s);
          c.y1 = e.y1;
          c.d1 = e.d1;
        } else cols.push({ ...e, more: [] });
      }
      for (const q of grp) q.dead = true;
      r.dead = false;
      r.y1 = top;
      r.all = cols.filter((c) => Math.abs(c.y0 - r.y0) < 0.03 && Math.abs(c.y1 - top) < 0.03);
    }
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].dead || !rows[i].all.length) rows.splice(i, 1);
    const pick = [];
    rows.forEach((r, k) => {
      r.all.sort((a, b) => a.u0 - b.u0);
      const w = rx * (0.8 + 0.4 * R());
      let i0 = r.all.findIndex((e) => e.u0 <= 0.05 && e.u1 >= -0.05);
      if (i0 < 0) return;
      let i1 = i0;
      const fits = (e) => Math.min(e.u1, w) - Math.max(e.u0, -w) > 0.55 * (e.u1 - e.u0);
      while (i0 > 0 && Math.abs(r.all[i0 - 1].u1 - r.all[i0].u0) < 0.06 && fits(r.all[i0 - 1])) i0--;
      while (i1 < r.all.length - 1 && Math.abs(r.all[i1 + 1].u0 - r.all[i1].u1) < 0.06 && fits(r.all[i1 + 1])) i1++;
      const run = r.all.slice(i0, i1 + 1);
      Object.assign(r, {
        run,
        u0: run[0].u0,
        u1: run[run.length - 1].u1,
        d0: run.reduce((a, e) => a + e.d0, 0) / run.length,
        d1: run.reduce((a, e) => a + e.d1, 0) / run.length,
        s: run[0].s,
      });
      pick.push(r);
      void k;
    });
    if (pick.length < 2) return;
    const cells = [];
    const lay = (u0, u1, y0, y1, d0, d1, s, mean) => {
      const W = u1 - u0;
      if (W < 0.05) return;
      const n = Math.max(1, Math.round(W / mean));
      let a = u0;
      for (let i = 0; i < n; i++) {
        const b = i === n - 1 ? u1 : u0 + (W * (i + 1 + R.s() * 0.3)) / n;
        cells.push({ s, u0: a, u1: b, y0, y1, d0, d1 });
        a = b;
      }
    };
    const mean = o.mean || 1.35;
    for (let i = 0; i < pick.length; i++) {
      const a = pick[i],
        b = pick[i + 1];
      const ha = a.y1 - a.y0;
      if (b && ha < (o.thin ?? 0.6) && Math.abs(b.y0 - a.y1) < 0.03 && b.y1 - a.y0 < 1.25) {
        const u0 = Math.max(a.u0, b.u0),
          u1 = Math.min(a.u1, b.u1);
        if (u1 - u0 > 1) {
          lay(u0, u1, a.y0, b.y1, a.d0, b.d1, a.s, mean * 1.15);
          for (const r of [a, b]) {
            lay(r.u0, u0, r.y0, r.y1, r.d0, r.d1, r.s, 1.6);
            lay(u1, r.u1, r.y0, r.y1, r.d0, r.d1, r.s, 1.6);
          }
          i++;
          continue;
        }
      }
      lay(a.u0, a.u1, a.y0, a.y1, a.d0, a.d1, a.s, mean);
    }
    for (const e of cells)
      Object.assign(e, {
        off: R.r(0.6, 1.15),
        tone: R.r(0.93, 1.12),
        chip: R() < 0.4 ? [R() < 0.5, R() < 0.75, R.r(0.28, 0.4)] : null,
        seed: R(),
      });
    const hide = pick.flatMap((r) =>
      r.run.flatMap((e) =>
        [e.s, ...(e.more || [])].map((s) => {
          s.used = true;
          return s.hide;
        }),
      ),
    );
    const C = cand[0].c;
    const ok = emit(
      C,
      rx + 2,
      hide,
      (M) => {
        for (const e of cells)
          wallStone(M, e, {
            toW,
            arc: !!o.arc,
            joint: joint * (o.soft ?? 1),
            proud: proud * e.off * (o.soft ?? 1),
            gain: gain * (o.gain ?? 1.05),
            back: o.back ?? 0.07,
          });
      },
      { ref: N0, n: N0, e: 0.14, con: con * 0.9 },
    );
    if (ok)
      sites.push({
        at: C.map((v) => +v.toFixed(1)),
        n: cells.length,
        w: r2(Math.max(...pick.map((r) => r.u1)) - Math.min(...pick.map((r) => r.u0))),
        h: r2(pick[pick.length - 1].y1 - pick[0].y0),
      });
  };
  const g = 1 + 0.35 * B;
  wallGroup(wld(hc + CR, -0.6, 4.9), 2.3 * g, B > 0 ? 3.5 : 3.95, REF, 11, { arc: true });
  wallGroup([13.6, 11.3, 7.6], 2.4 * g, 10.0, 12.56, 12, { back: 0.1, mean: 1.9, gain: 1.0, soft: 0.8 });
  info.walls = { sites, joint: r2(2 * joint), proud: r2(proud) };
  const kerbs = blocks.filter((b) => b.grp.st === 'kerb');
  const ov = 0.2 * amp + 0.04 * B,
    up = 0.16 * amp + 0.08 * B;
  let nk = 0,
    nn = 0;
  const T = L.terrace,
    S = L.stair;
  for (const b of kerbs) {
    const c = b.top.c;
    if (b.grp.sides === 15) {
      const cx = (b.Q[0][0] + b.Q[2][0]) / 2,
        cz = (b.Q[0][1] + b.Q[2][1]) / 2,
        ux = (b.Q[1][0] - b.Q[0][0]) / b.La,
        uz = (b.Q[1][1] - b.Q[0][1]) / b.La;
      const hw = b.La / 2 + 0.1,
        y0 = b.Y0[0],
        top = b.Y1[0] + 0.45 * amp;
      const map = (q) => [cx + ux * q[0] - uz * q[2], q[1], cz + uz * q[0] + ux * q[2]];
      if (emit([cx, top - 0.5, cz], 1.6, b.hide, (M) => newel(M, hw, y0, top, ov, tintOf(b, 0.95), b.top.id), { map }))
        nn++;
      continue;
    }
    if (typeof b.grp.y0 === 'number') continue;
    const H = b.Y1[0] - b.Y0[0],
      n = Math.max(1, Math.round(b.La / 1.8));
    const onT = T && Math.abs(b.Y0[0] - (T.y - 0.62)) < 0.02;
    if (onT && H < 1.0) continue;
    const lift = onT ? up * 0.6 : up,
      capH = 0.2 + lift;
    const map = (q) => {
      const u = q[0] / b.La,
        v = q[2] / b.Lb;
      const ax = mix(b.Q[0][0], b.Q[1][0], u),
        az = mix(b.Q[0][1], b.Q[1][1], u),
        bx = mix(b.Q[3][0], b.Q[2][0], u),
        bz = mix(b.Q[3][1], b.Q[2][1], u);
      return [mix(ax, bx, v), mix(b.Y1[0], b.Y1[1], u) + lift + q[1], mix(az, bz, v)];
    };
    const D = b.Lb,
      o2 = ov * 0.4;
    const sec = [
      [-ov, -capH, 0.75, 0.8, 1],
      [-ov, -0.09, 1.08, 1, 1],
      [-ov + 0.09, 0, 1.12, 1, 1],
      [D + o2 - 0.07, 0, 1.05, 1, 1],
      [D + o2, -0.07, 1.0, 1, -1],
      [D + o2, -capH, 0.8, 0.8, 1],
      [D, -capH, 0.6, 0.6, -1],
      [0, -capH, 0.55, 0.6, -1],
    ];
    const outN = nrm([b.Q[0][0] - b.Q[3][0], 0, b.Q[0][1] - b.Q[3][1]]);
    const sh = Math.min(H - 0.25, 0.42 * amp);
    if (
      emit(
        c,
        b.La / 2 + 0.8,
        [],
        (M) => {
          const R = rng(b.top.id * 3);
          for (let i = 0; i < n; i++) {
            const a = (b.La * i) / n + 0.025,
              e = (b.La * (i + 1)) / n - 0.025,
              m = M.lv ? 1 : Math.max(1, Math.round((e - a) / 0.5));
            M.stone(MAT.DRESSED, tintOf(b, R.r(0.86, 0.98)), { seed: R(), wear: 0.5 });
            M.sweep(m, sec, (j, s, t) => [mix(a, e, j / m), t, s], {
              skipSeg: (k, p, q) =>
                p[1] === -capH && q[1] === -capH && Math.min(p[0], q[0]) >= 0 && Math.max(p[0], q[0]) <= D,
            });
            M.face(
              [a - 0.02, -capH - sh, -0.025],
              [e + 0.02, -capH - sh, -0.025],
              [e + 0.02, -capH, -0.025],
              [a - 0.02, -capH, -0.025],
              [0, 0, -1],
              { nu: 1, nv: 2, k: (u, v) => mix(0.92, 0.5, v), ao: (u, v) => mix(0.95, 0.6, v) },
            );
          }
        },
        { map, ref: outN, con: con * 0.8 },
      )
    )
      nk++;
  }
  info.stair = { kerbs: nk, newels: nn, over: r2(ov) };
  if (S && S.turn && p.pierButtress !== 0) {
    const U = S.turn,
      ux0 = Math.min(...U.poly.map((q) => q[0]));
    const face = kerbs
      .filter(
        (b) =>
          b.grp.sides !== 15 &&
          typeof b.grp.y0 !== 'number' &&
          Math.abs(b.Y1[0] - b.Y1[1]) < 0.01 &&
          Math.abs(b.Q[0][1] - b.Q[1][1]) < 0.05 &&
          b.top.c[1] < U.y + 1,
      )
      .sort((a, b) => b.Q[0][1] - a.Q[0][1])[0];
    if (face) {
      const z0 = face.Q[0][1] - 0.04,
        foot = Mo.y - 1.5,
        dep = 0.85 * amp;
      const src = walls.find((s) => s.style === 'retain' && Math.abs(s.c[0] - ux0) < 3 && s.c[2] > z0 - 0.5) || {
        attr: { tint: [0.85, 0.85, 0.85] },
      };
      const slope = kerbs.filter(
        (b) =>
          b.grp.sides !== 15 &&
          typeof b.grp.y0 !== 'number' &&
          Math.abs(b.Y1[0] - b.Y1[1]) > 0.05 &&
          Math.abs(b.Q[0][1] - face.Q[0][1]) < 0.4,
      );
      const wallTop = (x) => {
        if (x >= ux0) return U.y - 0.4;
        const b = slope.find((b) => x >= Math.min(b.Q[0][0], b.Q[1][0]) && x <= Math.max(b.Q[0][0], b.Q[1][0]));
        return b ? mix(b.Y0[0], b.Y0[1], (x - b.Q[0][0]) / (b.Q[1][0] - b.Q[0][0])) + 0.2 : U.y - 0.4;
      };
      const at = [[ux0 + 0.5, 1]];
      for (const [x, full] of at) {
        const wt = wallTop(x),
          hw = (full ? 0.85 : 0.75) * (1 + 0.2 * B);
        const wallZ = (y) => clamp(wt - y, 0, 9) * 0.22;
        const map = (q) => [x + q[0], q[1], z0 + q[2]];
        const head = full ? face.Y1[0] + 0.6 * amp : wt - 0.3 - dep;
        emit(
          [x, (head + Mo.y) / 2, z0 + 1],
          5,
          [],
          (M) =>
            buttress(
              M,
              hw,
              foot,
              head,
              dep,
              src.attr.tint.map((v) => v * 1.08),
              tintOf(face, 0.95),
              Math.round(x * 10),
              wallZ,
              !!full,
            ),
          { map, ref: [0, 0, 1] },
        );
        if (full) info.buttress = { n: at.length, w: r2(2 * hw), out: r2(dep), h: r2(head - Mo.y) };
      }
    }
  }
  if (cores.length) {
    const mesh = cores[0].mesh,
      hide = [];
    const { f, idx, ni, b: by } = mesh.geo;
    let cur = null;
    const inside = (Q, x, z) => {
      let s = 0;
      for (let i = 0; i < 4; i++) {
        const a = Q[i],
          q = Q[(i + 1) % 4],
          c = (q[0] - a[0]) * (z - a[1]) - (q[1] - a[1]) * (x - a[0]);
        if (c !== 0) {
          if (s && Math.sign(c) !== s) return false;
          s = Math.sign(c);
        }
      }
      return true;
    };
    const g2 = new ctx.Geo(512);
    for (let i = 0; i < ni; i += 3) {
      const v = idx[i];
      if (
        (by[v * 32 + 24] & 31) !== 1 ||
        Math.abs(by[v * 32 + 25] / 255 - 0.5) > 0.01 ||
        Math.abs(by[v * 32 + 27] / 255 - 0.3) > 0.01
      )
        continue;
      const a = v * 8,
        c = idx[i + 1] * 8,
        d = idx[i + 2] * 8,
        x = (f[a] + f[c] + f[d]) / 3,
        y = (f[a + 1] + f[c + 1] + f[d + 1]) / 3,
        z = (f[a + 2] + f[c + 2] + f[d + 2]) / 3;
      if (y < REF || y > Mo.crest + 0.2) continue;
      const k = cores.find((q) => inside(q.Q, x, z));
      if (!k) continue;
      if (cur && cur.i1 === i) cur.i1 = i + 3;
      else hide.push((cur = { mesh, i0: i, i1: i + 3 }));
      const v0 = g2.nv;
      ctx.copyBase(g2, mesh, i, i + 3);
      for (let w = v0; w < g2.nv; w++) g2.f[w * 8 + 1] = Math.min(g2.f[w * 8 + 1], k.y);
    }
    if (g2.ni) out.push({ hide, levels: [{ geo: g2, err: 0 }], keep: true });
  }
  if (ctx.report) ctx.report.pier = info;
  return out;
}

function wallStone(M, e, o) {
  const W = e.u1 - e.u0,
    H = e.y1 - e.y0;
  const at = (u, v, h) => o.toW(e.u0 + u, e.y0 + v, mix(e.d0, e.d1, v / H) + h);
  M.map = (q) => at(q[0], q[1], q[2]);
  const bk = -o.back,
    seg = o.arc ? Math.max(1, Math.ceil(W / 0.5)) : 1;
  M.stone(MAT.GRANITE, [0.4, 0.4, 0.4], { seed: 0.5, wear: 0.2, ao: 0.5 });
  M.face([0, 0, bk], [W, 0, bk], [W, H, bk], [0, H, bk], [0, 0, 1], { nu: seg, nv: 1 });
  const ju = Math.min(o.joint * 1.2, W * 0.15),
    jv = Math.min(o.joint * 0.7, H * 0.12),
    w = W - 2 * ju,
    h = H - 2 * jv,
    d = o.proud - bk;
  if (w < 0.08 || h < 0.08) return;
  M.map = (q) => at(q[0] + ju, q[1] + jv, q[2] + bk);
  M.stone(
    e.s.attr.mat,
    e.s.attr.tint.map((v) => v * o.gain * e.tone),
    { seed: e.seed, wear: 0.35 },
  );
  const ch = Math.min(0.08, h * 0.18);
  const cuts = [];
  if (e.chip && w > 0.6) {
    const [l, t, c] = e.chip,
      k = Math.min(c, h * 0.6);
    cuts.push({
      n: [l ? -0.6 : 0.6, t ? 0.8 : -0.8, 0.9],
      o: [l ? k * 0.5 : w - k * 0.5, t ? h - k * 0.35 : k * 0.35, d - 0.06],
    });
  }
  M.carved(w, h, d, ch, cuts, 16, {
    fresh: 1.3,
    fine: cuts.length ? 1.0 : 2.5,
    max: 12,
    shade: (r, q, f) => {
      const k = 1 - clamp(q[2] / d);
      r.k *= (1 - 0.45 * k) * (f === 3 ? 0.8 : 1);
      r.ao = 1 - 0.4 * k;
    },
  });
}

function newel(M, hw, y0, top, ov, tint, id, capH = 0.3) {
  const R = rng(id),
    rise = hw * 0.3,
    body = top - capH - rise,
    n = Math.max(2, Math.round((body - y0) / (hw > 0.8 ? 0.6 : 0.55)));
  M.stone(MAT.GRANITE, [0.45, 0.45, 0.45], { ao: 0.6 });
  M.box(-hw + 0.06, y0, -hw + 0.06, hw - 0.06, body, hw - 0.06, 0, 12, { all: { nu: 1, nv: 1 } });
  for (let i = 0; i < n; i++) {
    const a = mix(y0, body, i / n),
      b = mix(y0, body, (i + 1) / n) - 0.025,
      k = i === n - 1 ? 0.8 : 1;
    const parts =
      hw > 0.8
        ? [
            [-hw, (i % 2 ? 0.3 : -0.3) * hw - 0.02],
            [(i % 2 ? 0.3 : -0.3) * hw + 0.02, hw],
          ]
        : [[-hw, hw]];
    for (const [u, v] of parts) {
      M.stone(
        MAT.DRESSED,
        tint.map((t) => t * R.r(0.93, 1.07)),
        { seed: R(), wear: 0.45 },
      );
      if (i % 2) M.box(-hw, a, u, hw, b, v, 0.07, 4, { all: { k, fine: 2 } });
      else M.box(u, a, -hw, v, b, hw, 0.07, 4, { all: { k, fine: 2 } });
    }
  }
  M.stone(
    MAT.DRESSED,
    tint.map((t) => t * 1.05),
    { seed: R(), wear: 0.55 },
  );
  const w = hw + ov * 0.8,
    yb = body + capH,
    i2 = w * 0.25,
    e = w - 0.07;
  M.box(-w, body, -w, w, yb + 0.07, w, 0.07, 8, { all: { fine: 2 } });
  const ring = [
    [-e, -e],
    [e, -e],
    [e, e],
    [-e, e],
  ];
  for (let i = 0; i < 4; i++) {
    const A = ring[i],
      B = ring[(i + 1) % 4],
      f = i2 / e;
    M.face(
      [A[0], yb + 0.07, A[1]],
      [B[0], yb + 0.07, B[1]],
      [B[0] * f, top + 0.07, B[1] * f],
      [A[0] * f, top + 0.07, A[1] * f],
      [A[0] + B[0], 2, A[1] + B[1]],
      { flat: true, nu: 1, nv: 1 },
    );
  }
  M.face([-i2, top + 0.07, -i2], [i2, top + 0.07, -i2], [i2, top + 0.07, i2], [-i2, top + 0.07, i2], [0, 1, 0], {
    nu: 1,
    nv: 1,
  });
}

function buttress(M, hw, foot, head, dep, tint, cap, id, wallZ, full) {
  const R = rng(id),
    back = -0.75;
  const courses = (y0, y1, w, front) => {
    const n = Math.max(1, Math.round((y1 - y0) / 0.72));
    for (let i = 0; i < n; i++) {
      const a = mix(y0, y1, i / n),
        b = mix(y0, y1, (i + 1) / n) - 0.02,
        cut = (i % 2 ? 0.3 : -0.35) * w;
      for (const [u, v] of [
        [-w, cut],
        [cut, w],
      ]) {
        M.stone(
          MAT.GRANITE,
          tint.map((t) => t * R.r(0.92, 1.1)),
          { seed: R(), wear: 0.35 },
        );
        M.box(u, a, back, v, b, front + R.r(-0.02, 0.03), 0.07, 16 | 4 | (i < n - 1 ? 8 : 0), { all: { fine: 2 } });
      }
    }
  };
  const weather = (y1, w, front, to, h) => {
    M.stone(
      MAT.DRESSED,
      cap.map((t) => t * 0.95),
      { seed: R(), wear: 0.5 },
    );
    M.box(-w - 0.05, y1, back, w + 0.05, y1 + 0.18, front + 0.06, 0.04, 16 | 8, { all: { fine: 2 } });
    M.hex(
      [
        [-w, y1 + 0.18, back],
        [w, y1 + 0.18, back],
        [-w, y1 + 0.18 + h, back],
        [w, y1 + 0.18 + h, back],
        [-w, y1 + 0.18, front],
        [w, y1 + 0.18, front],
        [-w, y1 + 0.18 + h, to],
        [w, y1 + 0.18 + h, to],
      ],
      0.04,
      16 | 4,
      { all: { fine: 2, k: 0.85 } },
    );
  };
  const mid = Math.min(foot + 3.8, head - 1.6),
    f2 = wallZ(mid + 0.8) + dep * 0.6,
    f1 = f2 + dep * 0.55;
  courses(foot, mid, hw * 1.18, f1);
  weather(mid, hw * 1.18, f1, f2 - 0.05, 0.6);
  if (full) {
    const body = head - 0.62;
    courses(mid + 0.6, body, hw, f2);
    M.stone(MAT.DRESSED, cap, { seed: R(), wear: 0.55 });
    const w = hw + 0.14,
      fr = f2 + 0.14,
      yb = body + 0.36;
    M.box(-w, body, back, w, yb, fr, 0.06, 16 | 8, { all: { fine: 2 } });
    const cz = (back + fr) / 2,
      k = 0.3,
      ring = [
        [-w + 0.06, back],
        [w - 0.06, back],
        [w - 0.06, fr - 0.06],
        [-w + 0.06, fr - 0.06],
      ];
    const inn = ring.map(([x, z]) => [x * k, mix(cz, z, k)]);
    for (let i = 0; i < 4; i++) {
      const A = ring[i],
        B = ring[(i + 1) % 4],
        a = inn[i],
        b = inn[(i + 1) % 4];
      M.face(
        [A[0], yb, A[1]],
        [B[0], yb, B[1]],
        [b[0], head, b[1]],
        [a[0], head, a[1]],
        [A[0] + B[0], 2, A[1] + B[1] - 2 * cz],
        { flat: true, nu: 1, nv: 1 },
      );
    }
    M.face(...inn.map(([x, z]) => [x, head, z]), [0, 1, 0], { nu: 1, nv: 1 });
  } else {
    courses(mid + 0.6, head, hw, f2);
    weather(head, hw, f2, wallZ(head + 1) - 0.05, 0.9);
  }
}
