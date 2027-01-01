import { V, mix, sm, add, sub, len, norm } from './site.js';
import { makeBird } from './birds.js';
import { stagedSite, keptShot } from './site.js';
import { BIRDS } from '../../vista/edit.js';
export const FALLS = [{}];
export const HAMLET = {};
export const FLIGHTS = {
  0: [
    [0.8, 0.15, 42, 28, 0.45],
    [0.3, 0.14, 38, 30],
  ],
  1: [
    [0.7, 0.17, 45, 34],
    [0.84, 0.2, 40, 28],
  ],
  2: [
    [0.3, 0.2, 38, 26, 0.82],
    [0.52, 0.24, 36, 28, 0.84],
    [0.2, 0.18, 36, 28, 0.85],
  ],
};
const SPAN = 2.1,
  NEAR = 50,
  FAST = 130;
function backdrop(S, cam, p) {
  const d = norm(sub(p, cam.o)),
    h = S.hit(cam.o, d, 9000);
  if (!h) return 1;
  const L = len(sub(h, cam.o));
  if (L < len(sub(p, cam.o)) + 20) return -2;
  return sm(1200, 5000, L) * 0.7 + (h[1] > 700 ? 0.2 : 0);
}
function chase(S, sh, { fx, fy, px, r, tm, cam, cv, cs, seed, out, onDeck, onCue, inSteam }) {
  const D = Math.max(NEAR + 15, (SPAN * 540) / cam.ty / px),
    I = new Float32Array(16);
  const win = [],
    mates = out.filter((o) => o.shot === sh.i);
  for (let t = tm - 2.4; t < sh.t1 - 0.15; t += 0.2) {
    const c = S.cam(t);
    c.next = S.cam(t + 0.1);
    win.push(c);
  }
  const spots = [];
  for (let a = -3; a <= 3; a++)
    for (let b = -2; b <= 2; b++) {
      const x = fx + a * 0.04,
        y = fy + b * 0.04;
      if (x < 0.12 || x > 0.88 || y < 0.12 || y > 0.6) continue;
      const want = add(cam.o, cam.dir(x, y), D);
      if (want[1] < S.H(want[0], want[2]) + 20 || onDeck(cam, want) || onCue(cam, want)) continue;
      if (
        mates.some((o) => {
          const e = cam.proj(o.at(tm));
          return Math.hypot((e[0] - x) * 1.78, e[1] - y) < 0.18;
        })
      )
        continue;
      const bg = backdrop(S, cam, want);
      if (bg > 0.4) spots.push({ want, sc: 1.5 * bg - 0.15 * Math.hypot(a, b) });
    }
  spots.sort((p, q) => q.sc - p.sc);
  let best = null;
  for (const { want, sc: s0 } of spots.slice(0, 14))
    for (const fo of [0, 5])
      for (const dir of [1, -1])
        for (let k = 0; k < 16; k++) {
          const f = Math.min(0.8, fo / cs),
            v = 9;
          const o = {
            t0: tm,
            rot: 0,
            round: true,
            v,
            bank: (0.9 * 9.81 * r) / (v * v),
            climb: 0.2,
            drift: [cv[0] * f, 0, cv[2] * f],
            flap: 0,
            dir,
            ph: (k / 16) * 6.283,
          };
          const c = sub(want, makeBird([0, 0, 0], r, seed, o).at(tm)),
            bd = makeBird(c, r, seed, o);
          let sc = 0,
            n = 0,
            sp = 0,
            bad = 0,
            top = 0;
          for (const cc of win) {
            const p = bd.at(cc.t),
              q = cc.proj(p);
            if (q[2] < 0 || q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) continue;
            const q2 = cc.next.proj(bd.at(cc.t + 0.1)),
              s = Math.hypot((q2[0] - q[0]) * 1920, (q2[1] - q[1]) * 1080) * 10;
            if (q[2] < NEAR || s > FAST * 2 || Math.abs(q[2] / D - 1) > 0.2) {
              bad = 99;
              break;
            }
            top = Math.max(top, s);
            bd.pose(cc.t, I, 0, 1);
            const w = norm(sub(p, cc.o)),
              fc = Math.abs(I[8] * w[0] + I[9] * w[1] + I[10] * w[2]);
            const across = Math.abs(I[4] * cc.r[0] + I[5] * cc.r[1] + I[6] * cc.r[2]);
            if (n % 2 === 0 && (onDeck(cc, p) || onCue(cc, p) || inSteam(cc, q))) bad += 2;
            for (const ob of mates) {
              const e = cc.proj(ob.at(cc.t));
              if (Math.hypot((e[0] - q[0]) * 1.78, e[1] - q[1]) < 0.12) bad += 2;
            }
            if (q[1] < 0.08 && cc.t > tm - 0.5) bad += 1;
            sc += 2 * across + 12 * Math.min(fc, 0.55) - 12 * Math.max(0, 0.4 - fc);
            sp += s;
            n++;
          }
          if (n < 12 || bad > 6) continue;
          sc = s0 + sc / n - (0.09 * sp) / n - 0.03 * top - bad + 0.1 * n;
          for (const ob of mates) if (ob.dir === dir) sc -= 2;
          if (!best || sc > best.sc) best = { sc, o, c };
        }
  return best;
}
export function stageBirds(S, flights, avoid = []) {
  if (flights) return stage(S, flights, avoid);
  const G = stagedSite(S),
    n = S.shots.length - 3,
    pick = (F, on) => Object.fromEntries(Object.entries(F).filter(([k]) => keptShot(n + +k) === on));
  const kept = stage(G, pick(FLIGHTS, true), avoid).map((b) => {
    const g = G.shots[b.shot],
      l = S.shots[b.shot],
      show = b.show,
      a = show(g.t0),
      z = show(g.t1 - 0.001);
    b.show = (t) => t >= l.t0 - 0.05 && t < l.t1 + 0.05 && (t < g.t0 ? a : t >= g.t1 ? z : show(t));
    return b;
  });
  return [...kept, ...stage(S, pick({ ...FLIGHTS, ...BIRDS }, false), avoid)];
}
function stage(S, flights, avoid) {
  const wide = S.shots.slice(-3),
    out = [];
  let seed = 3;
  const L = S.ctx.layout,
    C = V.CROSSING,
    deck = [];
  if (L?.trackPos && C) for (let s = C.s0 - 60; s <= C.s1 + 20; s += 10) deck.push(L.trackPos(s));
  const onDeck = (cam, p) => {
    const q = cam.proj(p);
    for (const k of deck) {
      if (p[1] < k[1] + 12 && Math.hypot(p[0] - k[0], p[2] - k[2]) < 22) return true;
      const e = cam.proj([k[0], k[1] + 8, k[2]]);
      if (e[2] > 5 && Math.abs(e[0] - q[0]) < 0.03 + Math.min(0.08, 3 / e[2] / cam.tx) && q[1] > e[1] - 0.02)
        return true;
    }
    return false;
  };
  const tr = S.ctx.train,
    wd = L?.WIND || [0.6, 0, 1.4];
  const steam = (cam) =>
    (cam.steam ||= (() => {
      const out = [];
      if (!tr?.stackAt) return out;
      for (let a = 0.5; a <= 12; a += 1) {
        const s = tr.stackAt(cam.t - a),
          e = cam.proj([s[0] + wd[0] * a * 2, s[1] + 8 * (1 - Math.exp(-a / 4)) + a * 0.3, s[2] + wd[2] * a * 2]);
        if (e[2] > 5) out.push([e[0], e[1], (2.5 + a * 0.5) / e[2] / cam.ty / 2]);
      }
      return out;
    })());
  const onCue = (cam, p) => {
    const q = cam.proj(p);
    return avoid.some((a) => {
      const e = cam.proj(a);
      return e[2] > 0 && Math.abs(e[0] - q[0]) < 0.04 && Math.abs(e[1] - q[1]) < 0.12;
    });
  };
  const inSteam = (cam, q) => steam(cam).some((e) => Math.hypot((e[0] - q[0]) * 1.78, e[1] - q[1]) < e[2] + 0.02);
  wide.forEach((sh, i) => {
    const cams = [];
    for (let t = sh.t0 + 0.1; t < sh.t1 - 0.3; t += 0.3) {
      const c = S.cam(t);
      c.next = S.cam(t + 0.25);
      cams.push(c);
    }
    for (const [fx, fy, px, r, when = 0.5] of flights[i] || []) {
      const tm = mix(sh.t0, sh.t1, when),
        cam = S.cam(tm);
      const D = Math.max(NEAR + 15, (SPAN * 540) / cam.ty / px);
      let want = null,
        bs = -1e9;
      for (let a = -4; a <= 4; a++)
        for (let b = -3; b <= 3; b++) {
          const x = fx + a * 0.03,
            y = fy + b * 0.03;
          if (x < 0.1 || x > 0.9 || y < 0.11 || y > 0.8) continue;
          const p = add(cam.o, cam.dir(x, y), D),
            q = cam.proj(p);
          if (p[1] < S.H(p[0], p[2]) + 20 || onDeck(cam, p) || onCue(cam, p)) continue;
          let sc = backdrop(S, cam, p) - 0.12 * Math.hypot(a, b) - (inSteam(cam, q) ? 1.5 : 0);
          for (const o of out)
            if (o.shot === sh.i) {
              const e = cam.proj(o.at(tm));
              sc -= 2 * Math.max(0, 1 - Math.hypot((e[0] - q[0]) * 1.78, e[1] - q[1]) / 0.15);
            }
          if (sc > bs) {
            bs = sc;
            want = p;
          }
        }
      if (!want) continue;
      const a = S.cam(tm - 1).o,
        b = S.cam(Math.min(tm + 1, sh.t1 - 0.01)).o,
        dt = Math.min(tm + 1, sh.t1 - 0.01) - tm + 1,
        cv = sub(b, a).map((v) => v / dt),
        cs = len(cv);
      const follow = cs > 6 ? Math.min(0.6, 6 / cs) : 0;
      const base = {
        t0: tm,
        rot: 0,
        round: true,
        v: 10,
        bank: (0.8 * 9.81 * r) / 100,
        climb: 0.2,
        drift: [cv[0] * follow, 0, cv[2] * follow],
        flap: 0,
      };
      const I = new Float32Array(16);
      let best = null;
      if (i === wide.length - 1 && out.filter((o) => o.shot === sh.i).length >= 2) continue;
      if (follow && i === wide.length - 1)
        best = chase(S, sh, {
          fx,
          fy,
          px,
          r,
          tm,
          cam,
          cv,
          cs,
          seed: (seed = 20 + out.filter((o) => o.shot === sh.i).length),
          out,
          onDeck,
          onCue,
          inSteam,
        });
      else
        for (const dir of [1, -1])
          for (let k = 0; k < 16; k++) {
            const o = { ...base, dir, ph: (k / 16) * 6.283 };
            const c = sub(want, makeBird([0, 0, 0], r, seed, o).at(tm)),
              bd = makeBird(c, r, seed, o);
            let sc = 0,
              worst = 0;
            cams.forEach((cc, n) => {
              const p = bd.at(cc.t),
                q = cc.proj(p),
                w = follow ? Math.exp(-((cc.t - tm) ** 2) / 8) : 0.4 + 0.6 * Math.exp(-((cc.t - tm) ** 2) / 8);
              if (q[2] < -5 || q[0] < -0.05 || q[0] > 1.05 || q[1] < -0.05 || q[1] > 1.05) {
                sc -= 0.5 * w;
                return;
              }
              if (q[2] < NEAR) {
                sc -= 2;
                return;
              }
              if (onDeck(cc, p)) sc -= 3;
              if (onCue(cc, p)) sc -= 1;
              if (inSteam(cc, q)) sc -= 1.5;
              for (const o of out)
                if (o.shot === sh.i) {
                  const e = cc.proj(o.at(cc.t));
                  if (Math.hypot((e[0] - q[0]) * 1.78, e[1] - q[1]) < 0.1) sc -= 1.5;
                }
              if (q[1] < 0.07 || q[0] < 0.06 || q[0] > 0.94) sc -= 0.7 * w;
              bd.pose(cc.t, I, 0, 1);
              const v = norm(sub(p, cc.o)),
                face = Math.abs(I[8] * v[0] + I[9] * v[1] + I[10] * v[2]);
              const q2 = cc.next.proj(bd.at(cc.t + 0.25)),
                sp = Math.hypot((q2[0] - q[0]) * 1920, (q2[1] - q[1]) * 1080) * 4;
              worst = Math.max(worst, sp);
              sc -= Math.max(0, sp - FAST) / (follow ? 25 : 20);
              const across = Math.abs(I[4] * cc.r[0] + I[5] * cc.r[1] + I[6] * cc.r[2]);
              sc +=
                w *
                (1 +
                  7 * Math.min(face, 0.55) -
                  (follow ? 0 : 8) * Math.max(0, 0.35 - face) +
                  1.5 * across -
                  5 * Math.max(0, 0.5 - across) +
                  (n % 3 ? 0.5 : backdrop(S, cc, p)));
            });
            for (const ob of out) if (ob.shot === sh.i && ob.dir === dir && !follow) sc -= 10;
            if (!best || sc > best.sc) best = { sc, o, c, worst };
          }
      if (!best) continue;
      const c = best.c,
        probe = makeBird(c, r, seed, best.o);
      let lift = 0;
      for (const cc of cams) {
        const q = probe.at(cc.t);
        lift = Math.max(lift, S.H(q[0], q[2]) + 18 - q[1]);
      }
      c[1] += lift;
      const bd = makeBird(c, r, seed++, best.o);
      const ok = (t) => {
        const cc = S.cam(t),
          c2 = S.cam(Math.min(t + 0.2, sh.t1 - 0.001)),
          p = bd.at(t),
          q = cc.proj(p),
          e = c2.proj(bd.at(c2.t));
        if (q[2] > 0 && (q[0] < -0.05 || q[0] > 1.05 || q[1] < -0.05 || q[1] > 1.05)) return true;
        if (q[2] <= 0) return true;
        if (q[2] < NEAR * 0.8) return false;
        return c2.t - t < 0.05 || Math.hypot((e[0] - q[0]) * 1920, (e[1] - q[1]) * 1080) / (c2.t - t) < FAST * 2.5;
      };
      const inside = (t) => S.inFrame(S.cam(t), bd.at(t), -0.05);
      let t0 = tm,
        t1 = tm;
      while (t0 > sh.t0 && (t0 - 0.2 <= sh.t0 + 0.02 || ok(t0 - 0.2))) t0 -= 0.2;
      while (t1 < sh.t1 && (t1 + 0.2 >= sh.t1 - 0.02 || ok(t1 + 0.2))) t1 += 0.2;
      if ((t0 > sh.t0 && inside(t0)) || (t1 < sh.t1 && inside(t1))) continue;
      const a0 = t0 <= sh.t0 ? sh.t0 - 0.05 : t0,
        a1 = t1 >= sh.t1 ? sh.t1 + 0.05 : t1;
      bd.show = (t) => t >= a0 && t < a1;
      bd.c = c;
      bd.dir = best.o.dir;
      bd.shot = sh.i;
      bd.tm = tm;
      out.push(bd);
    }
  });
  return out;
}
