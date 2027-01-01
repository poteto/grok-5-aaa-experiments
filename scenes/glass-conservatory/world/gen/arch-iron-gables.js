import { L, clamp, mix, mainRoof, groundH } from '../layout.js';
import { X, madd } from './kit.js';
import { D, frame } from './arch-geo.js';
import {
  Iron,
  PI,
  PAINT,
  onXY,
  onF,
  rectS,
  boxS,
  iSec,
  swapS,
  sweepS,
  beamS,
  rodS,
  cube,
  spinAt,
  pipeS,
  cb,
  ring,
  leaf,
  boss,
  rosette,
  arc,
  l2,
  resamp,
  scroll,
  lod,
} from './arch-iron-geo.js';
import { proto, roundel, gore, rinceau, frieze, fanlight, rose } from './arch-iron-cast.js';
import { ZS, TB_IN, vbar, hbar, fsec, roofPath, vPanes } from './arch-iron-parts.js';

const POST = swapS(section0(), -1);
function section0() {
  return iSec(0.11, 0.14, 0.02, 0.018, 0.012);
}
const pol = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];

function lights(C, m, F, a, b, y0, y1, o = {}) {
  if (b - a < 0.05) return;
  const n = Math.max(1, Math.round((b - a) / (o.pitch || 0.25))),
    w = (b - a) / n,
    T = typeof y1 === 'function' ? y1 : () => y1;
  m.paint(o.col || PAINT.base, 0.1, 0.25);
  for (let k = 0; k < n; k++) {
    const u = a + k * w,
      v = u + w,
      tu = T(u),
      tv = T(v);
    if (Math.max(tu, tv) < y0 + 0.03) continue;
    if (k) vbar(m, F, u, y0, tu, o.sec || TB_IN);
    vPanes(C.glass, F, u, v, y0, Math.max(y0, tu), Math.max(y0, tv), o.target || 1.15, o.dirt ?? 0.05);
    if (o.heads && typeof y1 !== 'function' && y1 - y0 > w * 2)
      m.put(o.heads(w, o.kind || 0), onF(F, u + w / 2, y1 - (o.kind ? w * 0.93 : w / 2) - 0.03, 0.014));
    if (o.feet && typeof y1 !== 'function') m.put(o.heads(w, 0), onF(F, u + w / 2, y0 + w / 2 + 0.03, 0.014, 1, -1));
  }
}
function glazingField(C, F, a, b, y0, y1) {
  const n = Math.max(1, Math.round((b - a) / 0.55)),
    w = (b - a) / n;
  for (let k = 0; k < n; k++) vPanes(C.glass, F, a + k * w, a + (k + 1) * w, y0, y1, y1, 0.9, 0.04);
}
function rail(m, F, a, b, y, h = 0.07, d = 0.1) {
  hbar(m, F, a, b, y, fsec(h, d, 0.03), 0, 3);
}
function band(C, m, F, a, b, y0, h) {
  m.put(frieze(+(b - a).toFixed(3), h), onF(F, (a + b) / 2, y0 + h, 0.03));
  glazingField(C, F, a, b, y0, y0 + h);
  rail(m, F, a, b, y0 + h, 0.06);
}
function post(m, F, x, y0, cap) {
  const t = mainRoof(x) - 0.05;
  m.paint(PAINT.base, 0.06, 0.3);
  vbar(m, F, x, y0, t, POST, 0, 2);
  m.paint(PAINT.base, 0.05, 0.5, 0.5, 0.35);
  vbar(m, F, x, y0, y0 + 0.1, fsec(0.18, 0.2, 0.07));
  vbar(m, F, x, y0 + 0.1, y0 + 0.22, fsec(0.14, 0.17, 0.06));
  if (cap) {
    m.paint();
    const c = F.p(x, 0, 0.15),
      a = Math.atan2(F.N[2], F.N[0]);
    spinAt(
      m,
      c,
      [
        [0.07, y0],
        [0.085, y0 + 0.24],
        [0.06, y0 + 0.3],
        [0.06, y0 + 0.33],
        [0.05, y0 + 0.35],
      ],
      10,
    );
    spinAt(
      m,
      c,
      [
        [0.048, y0 + 0.34],
        [0.044, cap - 0.18],
      ],
      16,
      { mod: (q) => (Math.round((q / PI) * 8) % 2 ? 0.88 : 1.04) },
    );
    spinAt(
      m,
      c,
      [
        [0.044, cap - 0.19],
        [0.06, cap - 0.17],
        [0.045, cap - 0.15],
        [0.06, cap - 0.08],
        [0.09, cap - 0.03],
        [0.095, cap],
        [0, cap],
      ],
      16,
      { mod: (q, i) => (i === 3 || i === 4 ? 1 + 0.1 * Math.cos(q * 8) : 1) },
    );
  }
}

function fanPanel(C, m, F, a, b, y0, o = {}) {
  const W = b - a - 0.1,
    R = W / 2,
    c = (a + b) / 2;
  const P = proto(`fan${R.toFixed(3)}${o.rays || 0}${o.hid ? 'h' : ''}`, (q) =>
    lod(
      o.hid ? 0.8 : 1,
      () => {
        fanlight(q, 0, 0, R, { rays: o.rays });
        const S = new Iron(2048);
        S.paint(S.base, 0);
        const A = arc(0, 0, R, PI, PI * 0.62, 16),
          B = [
            [-R, 0],
            [-R, R],
            [0, R],
          ];
        cb(
          S,
          [
            [-R + 0.02, 0],
            [-R + 0.02, R - 0.02],
          ],
          0.035,
          0.04,
        );
        cb(
          S,
          [
            [-R, R - 0.02],
            [0, R - 0.02],
          ],
          0.035,
          0.04,
        );
        if (R > 1.1)
          rinceau(
            S,
            A.slice(5),
            B.map(([x, y]) => [x + (x < 0 ? 0.03 : 0), y - (y > 0 ? 0.03 : 0)]),
            { w: 0.03, t: 0.03, fill: 0.75 },
          );
        else if (o.hid) {
          ring(S, -R * 0.86, R * 0.86, R * 0.11, 0.026, 0.026, 10);
          cb(
            S,
            [
              [-R, R],
              [-R * 0.7, R * 0.7],
            ],
            0.024,
            0.022,
          );
        } else gore(S, A.slice(4), B, { w: 0.024, t: 0.026, maxN: 1 });
        q.put(S, X.basis([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]));
        q.put(S, onXY(0, 0, 0, -1, 1));
      },
      !!o.hid,
    ),
  );
  m.paint(o.col || PAINT.base, 0.05);
  m.put(P, onF(F, c, y0, 0.03));
  glazingField(C, F, a, b, y0, y0 + R);
  rail(m, F, a, b, y0 + R, 0.07);
  return y0 + R;
}
function rosePanel(C, m, F, a, b, y0) {
  const W = b - a - 0.12,
    R = W / 2,
    c = (a + b) / 2;
  const P = proto('rose' + R.toFixed(3), (q) => {
    rose(q, 0, 0, R);
    const S = proto('rq' + R.toFixed(3), (e) => {
      const A = arc(0, 0, R, PI * 0.1, PI * 0.4, 12);
      cb(
        e,
        [
          [R, 0],
          [R, R],
        ],
        0.035,
        0.04,
      );
      cb(
        e,
        [
          [0, R],
          [R, R],
        ],
        0.035,
        0.042,
      );
      gore(
        e,
        A,
        [
          [R, 0],
          [R, R],
          [0, R],
        ],
        { w: 0.026, t: 0.03, maxN: 1 },
      );
    });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) q.put(S, onXY(0, 0, 0, sx, sy));
  });
  m.paint();
  m.put(P, onF(F, c, y0 + R + 0.03, 0.03));
  glazingField(C, F, a, b, y0, y0 + W + 0.06);
  rail(m, F, a, b, y0 + W + 0.06);
  return y0 + W + 0.06;
}

const xAtH = (h, hi) => {
  let x = hi;
  while (x > L.ridgeX && mainRoof(x) < h) x -= 0.01;
  return x;
};

export function buildGables(C, m, Cv, K) {
  const heads = K.arch,
    top = (x) => mainRoof(x);
  const N = frame([0, 0, D.gableZ], [1, 0, 0], [0, 0, 1]),
    y0 = L.partBrick,
    gx = K.girderX;
  const cx = L.archX,
    a1 = cx + (cx - gx);
  const xs = [L.x0 + 0.02, gx, a1, a1 + 2.3, a1 + 4.6];
  const springY = y0 + 1.2;
  xs.forEach((x, i) => {
    if (i) post(m, N, x, y0, springY);
  });
  m.paint(PAINT.base, 0.05, 0.4, 0.6, 0.5);
  rail(m, N, L.x0, L.x1 - 0.05, y0 + 0.04, 0.08, 0.12);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i] + (i ? 0.05 : 0),
      b = xs[i + 1] - 0.05;
    m.paint();
    band(C, m, N, a, b, y0 + 0.07, 0.5);
    lights(C, m, N, a, b, y0 + 0.57, springY, { heads });
    m.paint();
    rail(m, N, a, b, springY, 0.09, 0.12);
    const fresh = i === 3;
    m.accent = !fresh;
    let y = fanPanel(C, m, N, a, b, springY + 0.04, { col: fresh ? PAINT.fresh : PAINT.base, rays: i === 1 ? 8 : 9 });
    m.accent = true;
    if (i === 1) y = rosePanel(C, m, N, a, b, y);
    else {
      const yy = 7.75;
      if (Math.min(top(a), top(b)) > yy + 0.15) {
        lights(C, m, N, a, b, y, yy, i ? { heads, kind: 1 } : {});
        m.paint();
        rail(m, N, a, b, yy, 0.06);
        y = yy;
      }
    }
    lights(C, m, N, a, b, y, top, { pitch: 0.28 });
  }
  {
    const a = xs[4] + 0.05,
      b = L.x1 - 0.05;
    lights(C, m, N, a, b, y0 + 0.05, top);
    m.paint();
    rail(m, N, a, xAtH(springY, b), springY, 0.07);
  }
  m.paint();
  sweepS(m, roofPath(Cv, 0, Cv.total - 1.15, D.gableZ, 0.8, 0.06), rectS(0.04, -0.1, 0.02), ZS, { cap: true });
  sweepS(m, roofPath(Cv, 0, Cv.total, L.z1, 0.8, 0.06), rectS(0.04, -0.1, 0.02), ZS, { cap: true });
  sweepS(m, roofPath(Cv, 0, Cv.total, (L.z0 + D.gableZ) / 2 - 0.05, 1.2, 0.1), rectS(0.22, -0.005, 0.012), ZS);
  const S = frame([0, 0, L.z1], [1, 0, 0], [0, 0, -1]),
    d0 = D.doorX - D.doorHW,
    d1 = D.doorX + D.doorHW,
    pa = d0 - 0.05,
    pb = d1 + 0.05,
    sy = L.plinth,
    hy = D.doorTop + 0.05;
  const sx = [L.x0 + 0.1, gx - 1.1, gx, -1.45, pa, pb, pb + 1.75, L.x1 - 0.06],
    headY = hy + 0.04 + (pb - pa - 0.2) / 2;
  sx.forEach((x, i) => {
    if (i && i < sx.length - 1) post(m, S, x, sy, i > 1 && i < 7 ? hy : 0);
  });
  m.paint(PAINT.base, 0.05, 0.5, 0.5, 0.5);
  for (const [a, b] of [
    [L.x0, pa],
    [pb, L.x1],
  ])
    rail(m, S, a, b, sy + 0.03, 0.06, 0.1);
  for (let i = 0; i < sx.length - 1; i++) {
    const a = sx[i] + 0.05,
      b = sx[i + 1] - 0.05,
      last = i === sx.length - 2;
    let y;
    if (i === 4) y = hy;
    else {
      lights(C, m, S, a, b, sy + 0.05, 1.6, { dirt: 0.15 });
      m.paint();
      rail(m, S, a, b, 1.6, 0.055, 0.07);
      lights(C, m, S, a, b, 1.6, hy, i < 3 ? {} : { heads });
      m.paint();
      rail(m, S, a, b, hy, 0.09, 0.11);
      y = hy;
    }
    if (last) {
      lights(C, m, S, a, b, y, top);
      continue;
    }
    y = fanPanel(C, m, S, a, b, hy + 0.04, { hid: i < 3 && b - a < 2.3 });
    if (y < headY - 0.02) lights(C, m, S, a, b, y, headY);
    m.paint();
    rail(m, S, a, b, headY, 0.08);
    y = headY;
    const y2 = 6.0;
    lights(C, m, S, a, b, y, y2, i < 3 ? {} : { heads, kind: 1 });
    m.paint();
    rail(m, S, a, b, y2);
    lights(C, m, S, a, b, y2, top, { pitch: 0.28 });
    if (Math.min(top(a), top(b)) > 7.9) rail(m, S, a, b, 7.5, 0.06);
  }
  for (const x of [pa, pb]) {
    m.paint(PAINT.base, 0.05, 0.6, 0.5);
    vbar(m, S, x, 0, sy + 0.02, POST);
  }
  m.paint(PAINT.base, 0.05, 0.5);
  hbar(m, S, pa, pb, hy, fsec(0.12, 0.16, 0.03), 0, 0, true);
  for (const s of [-1, 1])
    door(C, m, frame([D.doorX + s * (D.doorHW - 0.005), 0, L.z1], [-s, 0, 0], [0, 0, -1]), D.doorHW - 0.012, heads);
}
export function door(C, m, F, w, heads) {
  const st = 0.07,
    y0 = 0.04,
    kick = 0.75,
    ty = D.doorTop - 0.01,
    S = fsec(st, 0.05);
  m.paint(PAINT.base, 0.05, 0.55, 0.1);
  vbar(m, F, st / 2, y0, ty, S, 0, 0.4);
  vbar(m, F, w - st / 2, y0, ty, S, 0, 0.4);
  hbar(m, F, 0, w, y0 + 0.07, fsec(0.14, 0.054), 0, 0, true);
  hbar(m, F, 0, w, ty - 0.035, fsec(0.07, 0.052), 0, 0, true);
  hbar(m, F, 0, w, kick, fsec(0.12, 0.056), 0, 0.3, true);
  hbar(m, F, st - 0.01, w - st + 0.01, (y0 + 0.1 + kick) / 2, fsec(kick - y0 - 0.1, 0.02), 0);
  const P = proto('dpanel', (q) => {
    roundel(q, 0, 0, 0.17, { t: 0.06, petals: 8 });
    for (const s of [-1, 1]) {
      scroll(q, [s * 0.24, -0.1, 0.055], [s * 0.28, 0.1, 0.05], s, -s, 0.024, 0.05);
      cb(
        q,
        [
          [s * 0.15, 0],
          [s * 0.27, 0],
        ],
        0.03,
        0.05,
      );
    }
  });
  m.put(P, onF(F, w / 2, (y0 + 0.1 + kick) / 2 - 0.0, 0));
  const n = 4,
    lw = (w - 2 * st) / n,
    gr = kick + 0.06;
  hbar(m, F, st, w - st, 1.75, fsec(0.035, 0.035));
  for (let k = 0; k < n; k++) {
    const a = st + k * lw,
      b = a + lw;
    if (k) vbar(m, F, a, gr, ty - 0.06, fsec(0.022, 0.035));
    C.glass.flat(F, a, b, gr, 1.75);
    C.glass.flat(F, a, b, 1.75, ty - 0.06);
    m.put(heads(lw), onF(F, a + lw / 2, ty - 0.07 - lw / 2, 0));
  }
  for (const y of [0.35, 1.25, 2.1]) rodS(m, F.p(-0.005, y - 0.07), F.p(-0.005, y + 0.07), 0.016, 8, { cap: true });
  const br = C.br,
    hu = w - st / 2 - 0.06;
  br.paint(br.base, 0.05, 0.7);
  for (const s of [-1, 1]) {
    vbar(br, F, hu, 0.88, 1.27, fsec(0.06, 0.016, s * 0.03), 0, 0, true);
    pipeS(
      br,
      [
        F.p(hu, 0.93, s * 0.03),
        F.p(hu, 0.95, s * 0.08),
        F.p(hu, 0.98, s * 0.095),
        F.p(hu, 1.17, s * 0.095),
        F.p(hu, 1.2, s * 0.08),
        F.p(hu, 1.22, s * 0.03),
      ],
      0.012,
      8,
    );
  }
}

function screen() {
  return lod(
    1,
    () =>
      proto('screen', (q) => {
        const R = L.archHW - 0.004,
          t = 0.028,
          ro = R - 0.05,
          O = [0, 0],
          an = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
        cb(q, arc(0, 0, R - 0.025, 0, PI, 64), 0.05, 0.07, { k: 6, cap: true });
        const cr = 0.2,
          C0 = [0, ro - cr + 0.01];
        roundel(q, C0[0], C0[1], cr, { t: 0.06, w: 0.038, petals: 8, n: 48, rot: PI / 8 });
        leaf(q, [0, C0[1] - cr + 0.03], -PI / 2, 0.08, 0.07, 0.045, { n: 4 });
        const H = new Iron(4096);
        H.paint(H.base, 0);
        const dep = (a) =>
            0.17 + 0.1 * Math.sin(PI * clamp((a - 0.05) / 1.75, 0, 1)) + 0.08 * Math.exp(-(a * a) / 0.08),
          A_ = (a) => PI / 2 - a;
        const inner = [],
          NI = 60,
          i0 = pol(C0, cr - 0.015, -1.25);
        for (let i = 0; i <= NI; i++) {
          const a = mix(0.12, PI / 2, i / NI),
            p = pol(O, ro - dep(a) - 0.02, A_(a)),
            f = clamp(i / 8, 0, 1),
            ref = pol(O, ro - dep(0.12) - 0.02, A_(0.12)),
            k = (1 - f) ** 2;
          inner.push([p[0] + (i0[0] - ref[0]) * k, p[1] + (i0[1] - ref[1]) * k]);
        }
        cb(H, inner, 0.045, 0.055, { k: 6, cap: true });
        cb(
          H,
          [
            [inner[NI][0] - 0.025, 0.02],
            [R, 0.02],
          ],
          0.04,
          0.07,
          { cap: true },
        );
        const a0 = 0.25,
          a1 = PI / 2 - 0.04,
          n = 5,
          cells = [],
          mid = 2;
        for (let k = 0; k < n; k++) {
          const a = mix(a0, a1, (k + 0.5) / n),
            d = dep(a);
          cells.push([...pol(O, ro - d / 2, A_(a)), Math.min(d / 2 - 0.012, (((ro - d / 2) * (a1 - a0)) / n) * 0.44)]);
        }
        const paths = [];
        for (let k = 0; k < n; k++) {
          const V = cells[k];
          if (k === mid) {
            roundel(H, V[0], V[1], V[2] + 0.02, { w: 0.03, t: 0.04, style: 'spoke', petals: 6, n: 32, plain: true });
            continue;
          }
          paths.push(
            ...scroll(H, V, cells[k + 1], 1, -1, 0.032, t, { ta: 1.2, tb: 1.2, per: 16, eyes: true, cap: true }),
          );
          k++;
        }
        let prev = [C0[0], C0[1], cr];
        cells.forEach((V, k) => {
          const g = an(prev, V);
          const snap = (p) =>
            paths.reduce((b, q) =>
              Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b[0] - p[0], b[1] - p[1]) ? q : b,
            );
          if (k !== 1 && k !== 4) {
            let p0 = pol(prev, prev[2] - 0.02, g),
              p1 = pol(V, V[2] - 0.02, g + PI);
            if (k === mid) p0 = snap(p0);
            else p1 = snap(p1);
            cb(H, [p0, p1], 0.045, t * 1.2);
            if (k) for (const sd of [-1, 1]) leaf(H, l2(p0, p1, 0.5), g + (sd * PI) / 2, 0.075, 0.045, t, { n: 3 });
          }
          if (k !== mid) {
            const o = an(O, V);
            for (const q1 of [pol(O, ro + 0.01, o), pol(O, ro - dep(PI / 2 - o) - 0.015, o)]) {
              let q0 = V,
                bd = 1e9;
              for (const p of paths) {
                const d = Math.hypot(p[0] - q1[0], p[1] - q1[1]);
                if (d < bd) {
                  bd = d;
                  q0 = p;
                }
              }
              if (bd > 0.02) cb(H, [q0, q1], 0.036, t);
            }
          }
          prev = V;
        });
        cb(
          H,
          [
            [prev[0], prev[1] - prev[2] + 0.02],
            [prev[0], 0.03],
          ],
          0.045,
          t,
        );
        for (let i = 5; i < 20; i += 4) {
          const p = inner[Math.round(i * 2.5)];
          leaf(H, p, an(p, O), 0.07, 0.05, 0.03, { n: 3 });
        }
        q.put(H, onXY(0, 0, 0));
        q.put(H, onXY(0, 0, 0, -1, 1));
      }),
    false,
    1.6,
  );
}
function gateLeaf(w, top, lift, rake) {
  return proto(`gate${lift.toFixed(3)}${rake.toFixed(3)}`, (q) => {
    const st = 0.03,
      y0 = (u) => lift + rake * u,
      lo = 0.95,
      hi = 1.15,
      sp = L.archSpring - 0.05;
    q.wear = 0.5;
    const seg = (a, b, n = 6) => resamp([a, b], n);
    cb(q, seg([st, y0(st) - 0.02], [st, top(st) - 0.02], 10), 0.05, 0.045, { k: 6, cap: true });
    cb(q, seg([w - st, y0(w - st) - 0.02], [w - st, top(w - st) - 0.02], 8), 0.05, 0.045, { k: 6, cap: true });
    cb(q, seg([0.01, y0(0.01)], [w - 0.01, y0(w - 0.01)]), 0.045, 0.04, { cap: true });
    for (const y of [lo, hi, sp]) cb(q, seg([0.01, y], [w - 0.01, y]), 0.045, 0.046, { cap: true });
    cb(
      q,
      Array.from({ length: 17 }, (_, i) => {
        const u = mix(0.01, w - 0.01, i / 16);
        return [u, top(u) - st];
      }),
      0.05,
      0.045,
      { k: 6, cap: true },
    );
    q.wear = 0.3;
    const n = 8,
      du = (w - 2 * st) / n;
    for (let k = 1; k < n; k++) {
      const u = st + k * du,
        t = top(u) - st;
      cb(q, seg([u, y0(u)], [u, t], 5), 0.024, 0.024);
      spinAt(
        q,
        [u, (1.55 + sp - 0.34) / 2, 0],
        [
          [0.01, -0.035],
          [0.024, 0],
          [0.01, 0.035],
        ],
        5,
        { crease: -1 },
      );
    }
    for (let k = 0; k < n; k++) {
      const u = st + (k + 0.5) * du,
        dh = Math.min(0.3, (lo - y0(u)) * 0.55);
      cb(
        q,
        [
          [u, y0(u)],
          [u, y0(u) + dh],
        ],
        0.02,
        0.02,
      );
      leaf(q, [u, y0(u) + dh - 0.02], PI / 2, 0.09, 0.045, 0.025, { n: 3 });
      cb(q, arc(u, lo - du / 2 - 0.02, du / 2, 0, -PI, 10), 0.02, 0.022);
    }
    for (let k = 0; k < 6; k++) {
      const u = st + (k + 0.5) * du;
      ring(q, u, (lo + hi) / 2, 0.065, 0.022, 0.026, 16);
      if (k % 2) {
        const e = q.mark();
        boss(q, u, (lo + hi) / 2, 0.03, 0.02, 6);
        e();
      }
    }
    for (let k = 0; k < n; k++) {
      const u = st + (k + 0.5) * du,
        hwid = du / 2 - 0.012;
      scroll(q, [u - 0.005, 1.27, hwid * 0.75], [u + 0.005, 1.43, hwid * 0.75], 1, -1, 0.02, 0.02, {
        ta: 0.85,
        tb: 0.85,
        per: 20,
        k: 4,
      });
      scroll(q, [u, sp - 0.27 + 0.0, hwid * 0.8], [u, sp - 0.1, hwid * 0.8], -1, 1, 0.02, 0.02, {
        ta: 0.85,
        tb: 0.85,
        per: 20,
        k: 4,
      });
      cb(q, arc(u, 1.52, hwid, 0, PI, 10), 0.02, 0.02);
      const tt = Math.min(top(u - hwid), top(u + hwid)) - st;
      if (tt - sp > 0.2) {
        cb(q, arc(u, tt - hwid - 0.01, hwid, 0, PI, 10), 0.02, 0.02);
        ring(q, u, sp + 0.08, hwid * 0.9, 0.02, 0.02, 16);
      }
    }
    cb(
      q,
      [
        [st, 1.52],
        [w - st, 1.52],
      ],
      0.026,
      0.028,
    );
    cb(
      q,
      [
        [st, sp - 0.34],
        [w - st, sp - 0.34],
      ],
      0.026,
      0.028,
    );
    const mc = [st + du * 4, (1.52 + sp - 0.34 + du / 2) / 2];
    const un = q.mark();
    rosette(q, mc[0], mc[1], 0.09, 0.03, 8);
    un();
    ring(q, mc[0], mc[1], 0.12, 0.03, 0.04, 28, { flat: true });
    q.wear = 0.6;
    for (const y of [0.45, 1.75]) {
      const yy = Math.max(y, y0(0) + 0.06);
      rodS(q, [-0.012, yy - 0.08, 0], [-0.012, yy + 0.08, 0], 0.02, 8, { cap: true });
      cb(
        q,
        [
          [0, yy],
          [0.34, yy],
        ],
        (u) => mix(0.05, 0.025, u),
        0.056,
      );
      leaf(q, [0.32, yy], 0, 0.1, 0.07, 0.05, { n: 3 });
    }
    cube(q, [w - 0.14, (lo + hi) / 2, 0], [0.26, 0.17, 0.06]);
  });
}
export function buildArch(C, m) {
  const R = L.archHW,
    w = R - 0.012;
  m.paint(PAINT.base, 0.04, 0.25);
  m.put(screen(), onXY(L.archX, L.archSpring, L.z0 - 0.1));
  for (const s of [-1, 1]) {
    const fold = s < 0 ? 0.08 : 0.13,
      A = [s * Math.cos(fold), 0, Math.sin(fold)],
      O = [L.archX + s * (R + 0.02), 0, L.z0 + 0.13];
    const N = [A[2], 0, -A[0]];
    const F = frame(O, A, N);
    const gs = [];
    for (let i = 0; i <= 12; i++) {
      let g = 0;
      for (const d of [-0.04, 0.04]) {
        const p = F.p((w * i) / 12, 0, d);
        g = Math.max(g, groundH(p[0], p[2]));
      }
      gs.push(g);
    }
    const rake = gs[12] - gs[0] > 0.1 ? (gs[12] - gs[0]) / w : 0,
      lift = Math.max(...gs.map((g, i) => g - (rake * w * i) / 12)) + 0.12;
    const top = (u) => L.archSpring + Math.sqrt(Math.max(0, (R - 0.015) ** 2 - (R - u - 0.006) ** 2));
    const xf = X.basis(A, [0, 1, 0], N, O);
    m.paint([0.058, 0.086, 0.078], 0.04, 0.4);
    m.put(gateLeaf(w, top, lift, rake), xf);
    const br = C.br;
    br.paint(br.base, 0.05, 0.7);
    for (const sd of [-1, 1]) {
      const c = F.p(w - 0.13, 1.05, sd * 0.045);
      br.put(pull(), X.basis(A, [0, 1, 0], N, c));
    }
    m.paint(PAINT.base, 0.05, 0.6, 0.6, 0.1);
    for (const y0 of [0.45, 1.75]) {
      const y = Math.max(y0, lift + 0.06),
        h = [O[0] - A[0] * 0.012, y, O[2] - A[2] * 0.012];
      pipeS(
        m,
        [
          [O[0] + s * 0.12, y - 0.1, L.z0 + 0.02],
          [O[0] + s * 0.12, y - 0.1, L.z0 + 0.08],
          [h[0], y - 0.1, h[2]],
          [h[0], y + 0.1, h[2]],
        ],
        0.013,
        6,
        true,
      );
      cube(m, [O[0] + s * 0.125, y - 0.1, L.z0 + 0.03], [0.11, 0.16, 0.03]);
    }
    const e = madd(O, A, w - 0.03);
    beamS(m, [e[0], 1.6, L.z0], [e[0], 1.6, e[2] - 0.02], boxS(0.025, 0.025), [1, 0, 0]);
  }
}
const pulls = new Map();
function pull() {
  if (!pulls.has(1)) {
    const q = new Iron(256, [0.48, 0.35, 0.17]);
    q.paint(q.base, 0, 0.3);
    ring(q, 0, -0.02, 0.05, 0.018, 0.018, 16);
    boss(q, 0, 0.03, 0.024, 0.02, 8);
    pulls.set(1, q);
  }
  return pulls.get(1);
}
