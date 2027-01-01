//
import { clamp, mix, rng } from './snoise.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { crownR } from './grow.js';

export function framingGroups(ctx, E, shots) {
  const L = ctx.layout,
    T = ctx.terrain,
    SH = shots.api || {},
    front = L.trainFrontS || ((t) => -130 + 7 * t);
  const trainLen = (L.CONSIST || []).reduce((a, c) => a + (c.length || 13), 0) || 114;
  const sun = L.SUN_DIR,
    shl = Math.hypot(sun[0], sun[2]) || 1;
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26;
  const blocks = (x, y, z, h, r) => {
    if (!SH.sightClearance) return false;
    for (const u of [0.3, 0.55, 0.8, 1])
      if (SH.sightClearance([x, y + h * u, z], 5 + r * 1.2 * (1.1 - u * 0.7)) < 0) return true;
    return false;
  };
  const cams = shots.map((sh) => [0, 0.25, 0.5, 0.75, 1].map((u) => camera(keyAt(sh, u))));
  const camsOf = (S) => cams[shots.indexOf(S.sh)];
  //
  const sights = [];
  for (const set of cams)
    for (const c of set) {
      const f = front(c.t);
      for (let b = -4; b <= trainLen; b += 6) {
        const p = L.trackAt(f - b, 0, 2),
          g = c.proj(...p);
        if (g && Math.abs(g.x) < 1.1 && Math.abs(g.y) < 1.2) sights.push({ c, p, g, b, own: set });
      }
      for (let s = tA + 4; s < tB; s += 8) {
        const p = L.trackAt(s, 0, -8),
          g = c.proj(...p);
        if (g && Math.abs(g.x) < 0.75 && Math.abs(g.y) < 1) sights.push({ c, p, g, b: 0, own: set });
      }
    }
  const hides = (x, y, z, h, r, own) => {
    for (const s of sights) {
      const top = s.c.proj(x, y + h, z),
        low = s.c.proj(x, y + h * 0.3, z);
      if (!top || !low || top.w > s.g.w - 2) continue;
      const rx = r / top.w / s.c.tw;
      if (Math.abs(s.g.x - top.x) > rx + 0.03 || s.g.y > top.y + 0.05 || s.g.y < low.y - 0.25 * (top.y - low.y))
        continue;
      //
      if (s.own === own && s.b > 45 && Math.abs(s.g.x) > 0.7) continue;
      return true;
    }
    return false;
  };
  const engPts = cams.flatMap((set) => set.flatMap((c) => [2, 12, 22].map((b) => L.trackAt(front(c.t) - b, 0, 2.5))));
  //
  const sunRoom = (x, y, z) => {
    let m = 99;
    for (const p of engPts) {
      const vx = x - p[0],
        vz = z - p[2],
        al = (vx * sun[0] + vz * sun[2]) / shl,
        cr = Math.abs(vx * sun[2] - vz * sun[0]) / shl;
      if (al > 0 && al < 160 && cr < 5) m = Math.min(m, p[1] + (al * sun[1]) / shl - y - 0.5);
    }
    return m;
  };
  const camDist = (x, y, z) =>
    SH.cameraDistance
      ? SH.cameraDistance([x, y, z])
      : Math.min(...cams.flat().map((c) => Math.hypot(c.p[0] - x, c.p[1] - y, c.p[2] - z)));
  const out = [];
  for (const S of E.vista.info) {
    if (!S.frame) continue;
    const own = camsOf(S),
      R = rng(300 + S.sh.i);
    //
    const anchors = [0.5, 0.35, 0.68].map((u) => camera(keyAt(S.sh, u)));
    //
    const keep = [];
    for (const O of E.vista.info)
      if (O.main || O === S)
        for (const P of E.vista.peaks) {
          if (!(P.major || (P.lead && O.focus?.p === P))) continue;
          const a = O.c.proj(P.x, P.y, P.z);
          if (a && Math.abs(a.x) < 1.4)
            keep.push({
              O,
              a,
              w: P.major ? (O === S ? 0.5 : 0.25) : 0.15,
              lift: P.major ? (O === S ? 0.35 : 0.55) : 0.7,
            });
        }
    const roomUnder = (x, y, z, r) => {
      let m = sunRoom(x, y, z);
      for (const { O, a, w, lift } of keep) {
        const g = O.c.proj(x, y + 10, z);
        if (!g || Math.abs(g.x) > 1.15) continue;
        const off = Math.abs(g.x - a.x) - Math.min(0.1, r / g.w / O.c.tw);
        if (off < w) m = Math.min(m, O.c.yAt(x, z, mix(O.g.y, a.y, lift + 0.5 * Math.max(0, off / w - 0.4))) - y);
      }
      for (const O of E.vista.info)
        if (O !== S && O.wide)
          for (const oc of [camsOf(O)[1], O.c, camsOf(O)[3]]) {
            const g = oc.proj(x, y + 10, z);
            if (g && Math.abs(g.x) < (O.main ? 0.8 : 0.95) && g.w < 400)
              m = Math.min(m, oc.yAt(x, z, O.focus && O.main ? mix(O.g.y, O.focus.g.y, 0.6) : O.g.y + 0.5) - y);
          }
      return m;
    };
    const ok = (x, y, z, h, sp) => {
      const r = crownR(sp, h, 0.3) * 1.1,
        p = E.line(x, z),
        onB = p.s > tA - 6 && p.s < tB + 6;
      if (
        p.d < (onB ? 12 : 9) + (y + h > p.y ? r * 0.6 : 0) ||
        plumeClear(L, p.s, p.d, y + h - p.y, r) ||
        T.waterAt?.(x, z) ||
        E.occupied(x, z)
      )
        return false;
      if ((T.rockAt?.(x, z) ?? T.coverAt?.(x, z)?.rock ?? 0) > 0.75) return false;
      if (
        Math.abs(T.heightAt(x + 2, z) - T.heightAt(x - 2, z)) + Math.abs(T.heightAt(x, z + 2) - T.heightAt(x, z - 2)) >
        6
      )
        return false;
      if (E.sightRoom(x, y, z) < h * 0.6 || camDist(x, y + h * 0.4, z) < 8 + r || camDist(x, y + 2, z) < 8)
        return false;
      if (hides(x, y, z, h, r, own) || blocks(x, y, z, h, r + 1)) return false;
      //
      for (const set of cams)
        if (set !== own)
          for (const o of set) {
            const g = o.proj(x, y + h * 0.6, z);
            if (g && g.w < 30 && Math.abs(g.x) < 0.7 && Math.abs(g.y) < 1) return false;
          }
      if (h > roomUnder(x, y, z, r) + 0.5) return false;
      return true;
    };
    let best = null;
    const CR = S.crest;
    for (const side of [S.side, -S.side]) {
      if (side !== S.side && best) break;
      for (let n = 0; n < 2400; n++) {
        const c = anchors[n % 3],
          col = 0.83 + R() * 0.15,
          dmin = 14,
          dmax = Math.max(80, Math.min(S.de + 160, 60 / c.th));
        let d = dmin * Math.pow(Math.max(1.2, dmax / dmin), R());
        const a = c.colAz(side * col);
        let x = c.p[0] + Math.cos(a) * d,
          z = c.p[2] + Math.sin(a) * d;
        //
        const onCrest = CR && n % 2 === 0 && Math.sign(CR.g.x) === side;
        if (onCrest) {
          const q = CR.P[(R() * CR.P.length) | 0],
            w = (R() * 2 - 1) * CR.r,
            v = (R() * 2 - 1) * CR.r;
          x = q[0] + w;
          z = q[1] + v;
          d = Math.hypot(x - c.p[0], z - c.p[2]);
          if (Math.abs(x) > 500 || Math.abs(z) > 500) continue;
        }
        const y = T.heightAt(x, z);
        //
        const want = Math.min(0.8, S.g.y + 1.1),
          h = Math.min(Math.min(26, onCrest && CR.h ? CR.h : 26), c.yAt(x, z, want) - y, roomUnder(x, y, z, 4));
        if (h < 12) continue;
        const tip = c.proj(x, y + h, z),
          foot = c.proj(x, y, z);
        if (!tip || !foot || tip.y < Math.max(-0.4, S.g.y + 0.3) || foot.y > Math.max(S.g.y + 0.05, 0)) continue;
        let worst = 9,
          inFrame = 0;
        for (const o of own) {
          const g = o.proj(x, y + h * 0.5, z);
          const sx = g ? g.x * side : 9;
          worst = Math.min(worst, sx);
          if (sx < 1.0) inFrame++;
        }
        if (worst < 0.68 || inFrame < 3) continue;
        const sc =
          (5 - inFrame) * 1.0 +
          Math.max(0, want - tip.y) * 4 +
          Math.max(0, foot.y + 0.8) +
          3 * Math.max(0, 0.84 - worst) +
          (d > S.de ? 0.3 : 0) +
          Math.max(0, d - 60) / 50 +
          (side === S.side ? 0 : 3) -
          (onCrest ? 1.5 : 0);
        if (best && sc >= best.sc) continue;
        if (ok(x, y, z, h, 1)) best = { sc, x, y, z, h, d, side, top: tip.y, c };
      }
    }
    if (!best) continue;
    S.side = best.side;
    const c = best.c;
    const grp = [{ x: best.x, y: best.y, z: best.z, h: best.h, sp: 1 }];
    const Q = rng(900 + S.sh.i),
      lead = c.proj(best.x, best.y + best.h, best.z).x * best.side;
    //
    for (let n = 0; n < 400 && grp.length < 6; n++) {
      const col = grp.length === 1 && n < 40 ? lead + 0.1 : mix(Math.max(0.7, lead - 0.16), lead + 0.14, Q()),
        u = clamp((lead - col) / 0.16, 0, 1);
      const d = best.d + (Q() - 0.3) * (10 + best.d * 0.2),
        a = c.colAz(best.side * col),
        q = Q(),
        q2 = Q();
      const x = c.p[0] + Math.cos(a) * d,
        z = c.p[2] + Math.sin(a) * d,
        y = T.heightAt(x, z);
      const v = mix(best.top - 0.06, best.top - 0.6, u) - 0.15 * q;
      const h = Math.min(24, c.yAt(x, z, v) - y, roomUnder(x, y, z, 4));
      if (h < 7 || Math.abs(y - best.y) > 16) continue;
      const sp = u > 0.7 && q2 < 0.4 && h < 16 ? 0 : q2 < 0.55 ? 2 : 1;
      if (
        grp.some((o) => Math.hypot(o.x - x, o.z - z) < 2 + 0.05 * h) ||
        out.some((o) => Math.hypot(o.x - x, o.z - z) < 4)
      )
        continue;
      if (ok(x, y, z, h, sp)) grp.push({ x, y, z, h, sp });
    }
    for (const g of grp) out.push({ ...g, framing: S.sh.i + 1, age: 120 + g.h * 4 });
  }
  return out;
}
