//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp } from '../geo.js';
import {
  M,
  bx,
  wbox,
  moulding,
  subtractRects,
  rod,
  nut,
  rivet,
  q,
  qh,
  stripX,
  capX,
  extrudeX,
  glass,
  reveal,
  frameRing,
  windowUnit,
  siding,
  board,
  polyW,
  PI,
  TAU,
  shade,
  rng,
  sideFrame,
  endFrame,
  grab,
  brakeWheel,
  ring,
} from './kit.js';

/*                                        */
export function clerestorySection(o) {
  const hw = o.hw,
    eave = o.eave,
    cw = o.cw ?? 0.78,
    ch = o.ch ?? 0.42;
  const ov = o.overhang ?? 0.08;
  const lowRise = o.lowRise ?? 0.2;
  const upRise = o.upRise ?? 0.14;
  //
  const lower = [];
  const n = o.n ?? 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = lerp(hw + ov, cw, t);
    const y = eave + lowRise * Math.sin((t * PI) / 2) ** 0.8 + 0.0;
    lower.push([z, y]);
  }
  const clTop = eave + lowRise + ch;
  const upper = [];
  const m = o.m ?? 6;
  for (let i = 0; i <= m; i++) {
    const t = i / m;
    const z = lerp(cw + 0.07, 0, t);
    const y = clTop + upRise * Math.sin((t * PI) / 2) ** 0.7;
    upper.push([z, y]);
  }
  return { hw, eave, cw, ch, ov, lower, upper, clTop, lowTop: eave + lowRise, top: clTop + upRise };
}

/* 
                                                                                                      
                                                     
 */
export function clerestoryRoof(g, x0, x1, o) {
  const S = clerestorySection(g.lod === 2 ? { ...o, n: 3, m: 3 } : o);
  const { hw, eave, cw, lower, upper, clTop, lowTop } = S;
  const roofCol = o.roofCol || [1, 1, 1];
  const th = 0.05;
  //
  const deck = [];
  for (const p of lower) deck.push(p);
  const midY = lowTop + 0.03;
  deck.push([cw * 0.5, midY]);
  deck.push([0, midY + 0.005]);
  const full = deck.concat(
    deck
      .slice(0, -1)
      .reverse()
      .map((p) => [-p[0], p[1]]),
  );
  M.roof(g, 0, roofCol);
  const nx = g.lod === 0 ? Math.ceil((x0 - x1) / 1.2) : 1;
  stripX(g, full, x1, x0, { nx, crease: 40 });
  //
  const under = full.map((p) => [p[0] * 0.995, p[1] - th]);
  M.wood(g, o.eaveCol || [0.2, 0.15, 0.1], 2);
  stripX(g, under, x1, x0, { flip: true, crease: 40 });
  for (const s of [-1, 1]) {
    //
    const ze = s * (hw + S.ov);
    bx(g, x1, eave - th - 0.02, ze - 0.015, x0, eave + 0.01, ze + 0.015, 0.006, { grain: 0 });
  }
  //
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    const capSec = full.concat(under.slice().reverse());
    M.wood(g, o.eaveCol || [0.2, 0.15, 0.1], 2);
    capX(g, capSec, x, dir);
  }
  //
  const xc0 = o.xc0 ?? x0 - 0.6,
    xc1 = o.xc1 ?? x1 + 0.6;
  const slope = o.slope ?? 0.7;
  const wallCol = o.wallCol || [0.15, 0.2, 0.15];
  //
  const st = [];
  const nS = g.lod === 0 ? 6 : g.lod === 1 ? 3 : 2;
  for (let i = 0; i <= nS; i++) {
    const t = i / nS;
    st.push({ x: xc1 - slope + slope * t, k: t });
  }
  for (let i = 0; i <= nS; i++) {
    const t = i / nS;
    st.push({ x: xc0 + slope * t, k: 1 - t });
  }
  //
  const upSec = upper.concat(
    upper
      .slice(0, -1)
      .reverse()
      .map((p) => [-p[0], p[1]]),
  );
  const drop = (k) => 1 - Math.sin((k * PI) / 2);
  const heightAt = (k) => 1 - drop(k);
  //
  M.roof(g, 0, roofCol);
  const xs = [];
  const nMid = g.lod === 0 ? Math.ceil((xc0 - xc1) / 1.5) : 1;
  for (let i = 0; i <= nS; i++) xs.push(st[i]);
  for (let i = 1; i < nMid; i++) xs.push({ x: lerp(xc1, xc0, i / nMid), k: 1 });
  for (let i = 0; i <= nS; i++) xs.push(st[nS + 1 + i]);
  const yAt = (p, k) => lerp(lowTop + 0.02 + (p[1] - clTop) * 0.3, p[1], heightAt(k));
  roofGrid(g, upSec, xs, yAt, 0);
  //
  M.wood(g, o.eaveCol || [0.2, 0.15, 0.1], 2);
  if (g.lod < 2)
    roofGrid(
      g,
      upSec.map((p) => [p[0] * 0.99, p[1] - 0.04]),
      xs,
      (p, k) => yAt([p[0], p[1] + 0.04], k) - 0.04,
      1,
    );
  //
  for (const s of [1, -1]) {
    g.push(s > 0 ? xfT(0, 0, cw) : xfMul(xfT(0, 0, -cw), xfRY(PI)));
    const u0 = s > 0 ? xc1 : -xc0,
      u1 = s > 0 ? xc0 : -xc1;
    const wins = (o.windows || []).map(([a, b]) => (s > 0 ? [a, b] : [-b, -a])).sort((a, b) => a[0] - b[0]);
    const v0 = lowTop - 0.02,
      v1 = clTop;
    const wv0 = v0 + 0.08,
      wv1 = v1 - 0.07;
    const holes = wins.map(([a, b]) => [a, wv0, b, wv1]);
    M.wood(g, wallCol, 2);
    //
    for (const r of subtractRects([u0, v0, u1, v1], holes))
      q(
        g,
        [r[0], r[1], 0],
        [r[2], r[1], 0],
        [r[2], r[3], 0],
        [r[0], r[3], 0],
        [0, 0, 1],
        [r[0], r[1]],
        [r[2], r[1]],
        [r[2], r[3]],
        [r[0], r[3]],
      );
    for (const h of holes) {
      if (g.lod === 2) {
        glass(g, h[0], h[1], h[2], h[3], -0.005, 2, 3);
        continue;
      }
      M.wood(g, shade(wallCol, 0.8), 2);
      reveal(g, h[0], h[1], h[2], h[3], 0, -0.04);
      glass(g, h[0], h[1], h[2], h[3], -0.03, o.clKind ?? 2, Math.floor(h[0] * 13) & 255);
      M.wood(g, o.sashCol || wallCol, 2);
      if (g.lod === 0) {
        const mid = (h[0] + h[2]) / 2;
        wbox(g, mid - 0.015, h[1], mid + 0.015, h[3], -0.035, -0.01, 0);
        moulding(g, h[0] - 0.02, h[1] - 0.02, h[2] + 0.02, h[1] + 0.01, 0, 0.025, 0.004, 'u'); //
        moulding(g, h[0] - 0.02, h[3] - 0.005, h[2] + 0.02, h[3] + 0.02, 0, 0.015, 0.003, 'u');
        for (const uu of [h[0] - 0.02, h[2] - 0.005]) moulding(g, uu, h[1], uu + 0.025, h[3], 0, 0.015, 0.003, 'v');
      }
    }
    //
    M.wood(g, o.eaveCol || wallCol, 2);
    moulding(g, u0, v1 - 0.05, u1, v1, 0, 0.03, 0.005, 'u');
    g.pop();
  }
  //
  for (const s of [1, -1]) {
    for (const end of [0, 1]) {
      const pts = [];
      for (let i = 0; i <= nS; i++) {
        const k = i / nS;
        const x = end === 0 ? xc1 - slope + slope * k : xc0 + slope - slope * k;
        pts.push([x, yAt([cw, clTop], k) - 0.03]);
      }
      M.wood(g, wallCol, 2);
      for (let i = 0; i < nS; i++) {
        const a = pts[i],
          b = pts[i + 1];
        const z = s * cw;
        qh(
          g,
          [a[0], lowTop - 0.02, z],
          [b[0], lowTop - 0.02, z],
          [b[0], Math.max(lowTop - 0.02, b[1]), z],
          [a[0], Math.max(lowTop - 0.02, a[1]), z],
          [0, 0, s],
          (p) => [p[0], p[1]],
        );
      }
    }
  }
  return S;
}

function roofGrid(g, sec, xs, yAt, flip) {
  const n = sec.length;
  const base = g.nv;
  //
  const P = (i, k) => [xs[i].x, yAt(sec[k], xs[i].k), sec[k][0]];
  let acc = [0];
  for (let k = 1; k < n; k++) acc.push(acc[k - 1] + Math.hypot(sec[k][0] - sec[k - 1][0], sec[k][1] - sec[k - 1][1]));
  for (let i = 0; i < xs.length; i++)
    for (let k = 0; k < n; k++) {
      const p = P(i, k);
      const a = P(Math.min(xs.length - 1, i + 1), k),
        b = P(Math.max(0, i - 1), k);
      const c = P(i, Math.min(n - 1, k + 1)),
        d = P(i, Math.max(0, k - 1));
      const tx = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
        tz = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      let nn = [tx[1] * tz[2] - tx[2] * tz[1], tx[2] * tz[0] - tx[0] * tz[2], tx[0] * tz[1] - tx[1] * tz[0]];
      if (nn[1] < 0) nn = nn.map((v) => -v);
      if (flip) nn = nn.map((v) => -v);
      const l = Math.hypot(...nn) || 1;
      g.v(
        p,
        nn.map((v) => v / l),
        p[0],
        acc[k],
      );
    }
  for (let i = 0; i < xs.length - 1; i++)
    for (let k = 0; k < n - 1; k++) {
      const j = base + i * n + k;
      g.quad(j, j + 1, j + n + 1, j + n);
    }
}

/*                                                                                        */
export function deckUnder(S, z) {
  const az = Math.abs(z);
  const L = S.lower;
  if (az >= L[0][0]) return L[0][1] - 0.05;
  for (let i = 0; i < L.length - 1; i++) {
    if (az <= L[i][0] && az >= L[i + 1][0]) {
      const t = (L[i][0] - az) / (L[i][0] - L[i + 1][0]);
      return lerp(L[i][1], L[i + 1][1], t) - 0.05;
    }
  }
  return S.lowTop + 0.03 - 0.05;
}

/*                                                   */
export function roofVent(g, x, y, z) {
  if (g.lod === 2) return;
  M.iron(g, 0, [0.8, 0.8, 0.8]);
  g.push(xfT(x, y, z));
  g.lathe(
    [
      [0.06, -0.08],
      [0.06, 0.08],
      [0.1, 0.11],
      [0.11, 0.16],
      [0.08, 0.21],
      [0, 0.24],
    ],
    10,
  );
  g.pop();
}

//
/* 
                                                                                    
                          
 */
export function platform(g, xEnd, dir, len, o) {
  const hw = o.hw,
    fy = o.floor;
  const X = (d) => xEnd + dir * d;
  const span = (a, b) => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
  const R = rng(o.seed || 9);
  const stepW = o.stepW ?? 0.62; //
  const platW = hw - stepW; //
  const sillCol = o.sillCol || [0.16, 0.13, 0.1];
  //
  M.wood(g, sillCol, 2);
  let [xa, xb] = span(len - 0.16, len);
  bx(g, xa, fy - 0.3, -platW - 0.04, xb, fy - 0.02, platW + 0.04, 0.015, { grain: 2 });
  //
  const nB = g.lod === 0 ? Math.round(len / 0.12) : 1;
  for (let i = 0; i < nB; i++) {
    const a = (len * i) / nB,
      b = (len * (i + 1)) / nB;
    M.bare(g, shade([0.75, 0.7, 0.62], 0.85 + R() * 0.25), 0, i);
    [xa, xb] = span(a, b);
    const gap = g.lod === 0 ? 0.004 : 0;
    bx(g, xa + gap, fy - 0.04, -platW, xb - gap, fy, platW, 0.005, { grain: 2 });
  }
  //
  M.wood(g, [0.15, 0.12, 0.1], 2);
  [xa, xb] = span(0, len - 0.16);
  for (const s of [-1, 1]) bx(g, xa, fy - 0.28, s * 0.2 - 0.06, xb, fy - 0.04, s * 0.2 + 0.06, 0.01);
  //
  const nSteps = o.steps ?? 3;
  const yBot = o.stepBottom ?? 0.42;
  const rise = (fy - yBot) / nSteps;
  const run = stepW / nSteps;
  const sxa = 0.06,
    sxb = len - 0.04;
  for (const s of [-1, 1]) {
    const Z = (a, b) => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
    for (let k = 0; k < nSteps; k++) {
      const y = fy - rise * (k + 1);
      const za = platW + run * k,
        zb = platW + run * (k + 1) + 0.03;
      [xa, xb] = span(sxa, sxb);
      let [z0, z1] = Z(za - 0.01, zb);
      M.bare(g, shade([0.72, 0.67, 0.6], 0.85 + R() * 0.2), 0, k);
      bx(g, xa, y - 0.04, z0, xb, y, z1, 0.006, { grain: 0 });
      //
      if (g.lod === 2) continue;
      M.wood(g, o.riserCol || [0.15, 0.13, 0.1], 2);
      [z0, z1] = Z(za - 0.025, za);
      bx(g, xa, y, z0, xb, y + rise - 0.04, z1, 0, { grain: 0 });
      if (g.lod === 0) {
        //
        M.iron(g, 0, [0.9, 0.88, 0.85]);
        [z0, z1] = Z(zb - 0.03, zb + 0.004);
        bx(g, xa, y - 0.012, z0, xb, y + 0.003, z1, 0);
      }
    }
    //
    M.wood(g, o.riserCol || [0.15, 0.13, 0.1], 2);
    const pts = [[platW - 0.03, fy - 0.04]];
    if (g.lod === 2) pts.push([hw + 0.03, yBot + 0.02]);
    else
      for (let k = 0; k < nSteps; k++) {
        const y = fy - rise * (k + 1);
        pts.push([platW + run * k, y + 0.02]);
        pts.push([platW + run * (k + 1) + 0.03, y + 0.02]);
      }
    pts.push([hw + 0.03, yBot - 0.1]);
    pts.push([hw - 0.12, yBot - 0.1]);
    pts.push([platW - 0.03, fy - 0.3]);
    const sec = pts.map((p) => [s * p[0], p[1]]);
    for (const xx of [sxa - 0.03, sxb]) {
      [xa, xb] = span(xx, xx + 0.03);
      extrudeX(g, sec, xa, xb, 0);
    }
    //
    if (g.lod === 0) {
      M.iron(g, 0);
      const xo = X(sxb + 0.03);
      g.beam(
        [xo + dir * 0.004, fy - 0.2, s * platW],
        [xo + dir * 0.004, yBot - 0.04, s * (hw - 0.05)],
        0.05,
        0.008,
        0,
        { up: [1, 0, 0] },
      );
    }
  }
  //
  platformRail(g, xEnd, dir, len, o);
}

function platformRail(g, xEnd, dir, len, o) {
  const hw = o.hw,
    fy = o.floor;
  const X = (d) => xEnd + dir * d;
  const rh = o.railH ?? 0.95;
  const stepW = o.stepW ?? 0.62;
  const platW = hw - stepW;
  const col = o.railCol || [0.1, 0.1, 0.1];
  const nSteps = o.steps ?? 3;
  const yBot = o.stepBottom ?? 0.42;
  M.paint(g, col, 0);
  const r = 0.018;
  const top = fy + rh;
  const ex = X(len - 0.06);
  const gate = 0.38; //
  for (const s of [-1, 1]) {
    const z0 = s * gate,
      z1 = s * platW;
    if (g.lod === 2) {
      rod(g, [ex, top, z0], [ex, top, z1], r * 1.5, 3);
      rod(g, [ex, fy, z1], [ex, top, z1], r * 1.5, 3);
      rod(g, [ex, fy, z0], [ex, top, z0], r * 1.5, 3);
      rod(g, [ex, top, z1], [ex, yBot + rh * 0.9, s * (hw - 0.02)], r * 1.5, 3);
      continue;
    }
    //
    g.pipe(
      [
        [ex, fy, z0],
        [ex, top, z0],
        [ex, top, z1],
        [ex, fy, z1],
      ],
      r,
      0.06,
      6,
    );
    rod(g, [ex, fy + rh * 0.5, z0], [ex, fy + rh * 0.5, z1], r * 0.8, 5);
    if (g.lod === 0) {
      const nb = Math.max(2, Math.round((platW - gate) / 0.12));
      for (let i = 1; i < nb; i++) {
        const z = lerp(z0, z1, i / nb);
        rod(g, [ex, fy, z], [ex, top, z], 0.008, 4);
      }
      //
      g.push(xfMul(xfT(ex, fy + rh * 0.75, (z0 + z1) / 2), xfRZ(PI / 2)));
      ring(g, Math.min(0.1, (platW - gate) * 0.3), 0.007, 12, 3);
      g.pop();
    }
    //
    const zb = s * (hw - 0.03);
    const yb = yBot + rh * 0.95;
    g.pipe(
      [
        [ex, top, z1],
        [ex, top, z1 + s * 0.06],
        [ex, yb, zb],
        [ex, yBot, zb],
      ],
      r,
      0.08,
      6,
    );
    if (g.lod === 0) {
      for (let i = 1; i < nSteps; i++) {
        const t = i / nSteps;
        const z = lerp(z1 + s * 0.06, zb, t);
        const yTop = lerp(top, yb, t);
        const yStep = fy - ((fy - yBot) * Math.ceil(t * nSteps)) / nSteps;
        rod(g, [ex, yStep, z], [ex, yTop, z], 0.008, 4);
      }
    }
    //
    const bxp = X(0.0);
    g.pipe(
      [
        [bxp, fy + 0.2, zb],
        [X(0.08), fy + 0.25, zb],
        [X(0.08), top + 0.1, zb],
        [bxp, top + 0.15, zb],
      ],
      r,
      0.04,
      6,
    );
    //
    if (o.posts !== false) {
      rod(g, [ex, fy, z1], [ex, o.roofY ?? fy + 2.2, z1], 0.025, 6);
      if (g.lod === 0) {
        //
        g.pipe(
          [
            [ex, (o.roofY ?? fy + 2.2) - 0.35, z1],
            [ex, (o.roofY ?? fy + 2.2) - 0.05, z1],
            [ex, (o.roofY ?? fy + 2.2) - 0.02, z1 - s * 0.3],
          ],
          0.012,
          0.15,
          4,
        );
      }
    }
  }
  //
  if (g.lod === 0 && o.gateChain !== false) {
    M.iron(g, 1);
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push([ex, top - 0.05 - Math.sin(t * PI) * 0.12, lerp(-gate, gate, t)]);
    }
    g.tube(pts, 0.009, 3);
  }
}

/*                                                                       */
export function endDoor(g, u, v0, w, h, o = {}) {
  const col = o.color || [0.3, 0.15, 0.08];
  const u0 = u - w / 2,
    u1 = u + w / 2,
    v1 = v0 + h;
  M.wood(g, shade(col, 0.7), 2);
  reveal(g, u0, v0, u1, v1, 0, -0.06);
  //
  M.wood(g, col, 2);
  const winV0 = v0 + h * 0.52,
    winV1 = v1 - 0.12;
  if (g.lod === 2) {
    wbox(g, u0, v0, u1, v1, -0.06, -0.04, 0);
    glass(g, u0 + 0.1, winV0, u1 - 0.1, winV1, -0.035, o.kind ?? 0, 5);
    return;
  }
  //
  const st = 0.1;
  wbox(g, u0, v0, u0 + st, v1, -0.07, -0.03, 0.005, { grain: 1 });
  wbox(g, u1 - st, v0, u1, v1, -0.07, -0.03, 0.005, { grain: 1 });
  wbox(g, u0 + st, v1 - 0.12, u1 - st, v1, -0.07, -0.03, 0.005, { grain: 0 });
  wbox(g, u0 + st, winV0 - 0.12, u1 - st, winV0, -0.07, -0.03, 0.005, { grain: 0 });
  wbox(g, u0 + st, v0, u1 - st, v0 + 0.25, -0.07, -0.03, 0.005, { grain: 0 });
  //
  wbox(g, u0 + st, v0 + 0.25, u1 - st, winV0 - 0.12, -0.07, -0.05, 0.0, { grain: 1 });
  if (g.lod === 0) wbox(g, u0 + st + 0.05, v0 + 0.3, u1 - st - 0.05, winV0 - 0.17, -0.05, -0.035, 0.012, { grain: 1 });
  glass(g, u0 + st, winV0, u1 - st, winV1, -0.055, o.kind ?? 0, o.seed ?? 5);
  //
  if (g.lod === 0) {
    g.m(MAT.BRASS, 1).tint(1, 1, 1);
    g.push(xfMul(xfT(u1 - 0.06, v0 + 1.0, -0.03), xfRX(PI / 2)));
    g.cyl(0.012, 0, 0.05, 6);
    g.push(xfT(0, 0.05, 0));
    g.lathe(
      [
        [0, -0.02],
        [0.03, 0],
        [0, 0.03],
      ],
      8,
    );
    g.pop();
    g.pop();
  }
  //
  M.wood(g, o.trim || col, 2);
  frameRing(g, u0, v0, u1, v1, 0.07, 0, 0.02, 0.005, 0.0);
}
