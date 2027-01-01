import {
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  lerp,
  lerp3,
  clamp,
  norm,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  xp,
  wall,
  azp,
  rng,
  rrect,
  bez,
  spline,
} from './geo.js';
import * as GR from './l2-gear.js';
import * as P from './props.js';
import * as EK from './equip-kit.js';
import * as ES from './equip-stow.js';
import { fillet, sstep, dist as dist3 } from './geo.js';
const LV = (g, w, h, d) => EK.level(g, [0, h / 2, d / 2], Math.max(w, h) * 0.5);
const LVF = (g, w, h, d) => LV(g, w, h, d) || (EK.farSeen(g, [0, h / 2, d / 2], Math.max(w, h) * 0.5) ? 1 : 0);
const BAGS = ['bag', 'bag', 'bag', 'bagT', 'bag', 'bagG', 'bag', 'bagT'];
const WEBS = ['webT', 'webT', 'webD', 'webG', 'webB', 'web'];

export function rackFrame(g, w, h, d, shelves = [], o = {}) {
  const s = 0.04,
    m = o.mat || 'alu';
  for (const sx of [-1, 1])
    for (const z of [s / 2, d - s / 2]) P.ext(g, [sx * (w / 2 - s / 2), 0, z], [sx * (w / 2 - s / 2), h, z], s, Z, m);
  for (const y of [s / 2, h - s / 2, ...shelves]) {
    for (const z of [s / 2, d - s / 2]) P.ext(g, [-w / 2 + s, y, z], [w / 2 - s, y, z], s, Y, m);
    for (const sx of [-1, 1])
      g.beam(m, [sx * (w / 2 - s / 2), y, s], [sx * (w / 2 - s / 2), y, d - s], s * 0.8, s * 0.8);
  }
  if (o.back !== false) g.box(o.backMat || 'perf', w - 0.04, h - 0.04, 0.01, 0, h / 2, 0.01, 0);
  if (g.hi && o.brace !== false)
    for (const sx of [-1, 1])
      g.beam(
        'anod',
        [sx * (w / 2 - s / 2), 0.06, 0.06],
        [sx * (w / 2 - s / 2), Math.min(h - 0.06, 0.8), d - 0.06],
        0.008,
        0.04,
        X,
      );
  const lv = LV(g, w, h, d);
  EK.extra(g, lv, () => {
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) ES.corner(g, (sx * w) / 2, sy > 0 ? 0 : h, d, -sx, sy, 'anod', lv);
    if (lv > 1)
      for (const y of shelves)
        for (const sx of [-1, 1]) {
          EK.blk(g, 'anod', 0.1, 0.032, 0.005, sx * (w / 2 - 0.05), y, d, 0.001);
          for (const k of [-1, 1]) EK.screw(g, sx * (w / 2 - 0.05) + k * 0.03, y, d + 0.005, 0.005, 'mach', 1);
        }
  });
}

export function bagRow(g, r, w, h, d, y, o = {}) {
  let x = -w / 2;
  const pal = o.pal || BAGS,
    web = o.web || r.pick(WEBS);
  while (x < w / 2 - 0.2) {
    let bw = Math.min(w / 2 - x, r.pick([0.3, 0.42, 0.5, 0.5, 0.75, 1.0]));
    if (w / 2 - x - bw < 0.24) bw = w / 2 - x;
    const gap = 0.02,
      mat = r() < 0.05 ? r.pick(['bagB', 'bagD']) : r.pick(pal);
    const stack = h > 0.42 && r() < 0.45 ? 2 : 1,
      askew = stack === 1 && r() < 0.25;
    for (let k = 0; k < stack; k++) {
      const bh = (h / stack - gap) * (askew ? 0.88 : r.r(0.9, 1)),
        bd = Math.min(d, r.r(0.35, 0.55)),
        z = d - bd / 2 - r.r(0, 0.06);
      if (r() < 0.06 && !o.full) continue;
      g.at(
        M(
          T(x + bw / 2, y + (k * h) / stack + bh / 2 + 0.01, z),
          askew ? M(RZ(r.r(-0.14, 0.14)), RY(r.r(-0.15, 0.15))) : RZ(r.r(-0.03, 0.03)),
        ),
        () =>
          P.bag(g, (bw - gap) * (askew ? 0.92 : 1), bh, bd, {
            r,
            mat: k ? r.pick(pal) : mat,
            web,
            back: askew,
            res: o.res,
          }),
      );
    }
    x += bw;
  }
}
export function bagRack(g, r, w, h, d, o = {}) {
  const rows = Math.max(1, Math.round(h / (o.row || 0.52))),
    sh = [];
  const wt = Array.from({ length: rows }, (_, i) => (i === 0 ? r.r(1.1, 1.5) : r.r(0.7, 1.1))),
    ws = wt.reduce((a, b) => a + b, 0),
    rhs = wt.map((v) => (v / ws) * (h - 0.04)),
    ys = [0.04];
  for (let i = 1; i < rows; i++) {
    ys.push(ys[i - 1] + rhs[i - 1]);
    sh.push(ys[i] - 0.02);
  }
  rackFrame(g, w, h, d, sh, o);
  for (let i = 0; i < rows; i++) {
    const y = ys[i],
      rh = rhs[i];
    if (i) g.box('perf', w - 0.08, 0.006, d - 0.08, 0, y - 0.02, d / 2, 0);
    g.to(0, 0, 0.03, () => bagRow(g, r, w - 0.1, rh - 0.04, d - 0.08, y, o));
    if (g.hi && r() < 0.5) {
      const yy = y + rh * r.r(0.3, 0.6),
        m = r.pick(['webT', 'webG', 'webD', 'webB']);
      const path = [
          [-w / 2 + 0.02, yy, d - 0.01],
          [-w / 2 + 0.1, yy, d + 0.005],
          [w / 2 - 0.1, yy, d + 0.005],
          [w / 2 - 0.02, yy, d - 0.01],
        ],
        lv = EK.level(g, [0, yy, d], w / 2);
      EK.swap(
        g,
        lv,
        () => {
          g.strap(m, path, 0.04, Z, 0.004);
          g.eqMute = true;
          g.at(T(w * 0.2, yy, d + 0.006), () => P.buckle(g, 0.04));
          g.eqMute = false;
        },
        () =>
          ES.lashing(
            g,
            m,
            [path[0], path[1], [w * 0.2, yy, d + 0.005], path[2], path[3]],
            0.04,
            () => Z,
            lv,
            EK.rnd(),
            0.5,
          ),
      );
    }
  }
  if (o.net)
    g.to(0, h / 2, d + 0.01, () => P.net(g, w - 0.06, h - 0.06, 0.04, { mat: o.net === true ? 'webT' : o.net }));
  g.to(-w / 2 + 0.2, h - 0.02, d + 0.002, () => P.label(g, 'loc' + r.i(8), 0, 0, 0, 0.16));
}
export function lockerBank(g, r, w, h, d, o = {}) {
  const cols = Math.max(1, Math.round(w / 0.55)),
    cw = w / cols,
    mat = o.mat || r.pick(['panel', 'panel', 'panelG']);
  g.box('dark', w, h, 0.05, 0, h / 2, 0.025, 0);
  for (let i = 0; i < cols; i++) {
    let y = 0;
    while (y < h - 0.15) {
      let lh = Math.min(h - y, r.pick([0.3, 0.45, 0.5, 0.8]));
      if (h - y - lh < 0.25) lh = h - y;
      g.to(-w / 2 + (i + 0.5) * cw, y + lh / 2, d, () =>
        P.locker(g, cw - 0.008, lh - 0.008, d - 0.05, { r, mat: r() < 0.15 ? 'panelG' : mat }),
      );
      y += lh;
    }
  }
}
export function equipRack(g, r, w, h, d, o = {}) {
  rackFrame(g, w, h, d, [], { mat: 'anod', brace: false });
  const cols = w > 0.9 ? 2 : 1,
    cw = (w - 0.08) / cols;
  for (let i = 0; i < cols; i++) {
    let y = 0.05;
    while (y < h - 0.2) {
      const uh = Math.min(h - 0.05 - y, r.pick([0.18, 0.22, 0.27, 0.36]));
      if (uh < 0.14) break;
      g.to(-w / 2 + 0.04 + (i + 0.5) * cw, y + uh / 2, d - 0.06, () =>
        P.unit(g, cw - 0.01, uh - 0.008, d - 0.15, { r }),
      );
      y += uh + (r() < 0.2 ? 0.08 : 0);
    }
  }
  P.cables(
    g,
    [
      [w / 2 + 0.01, 0.05, d * 0.5],
      [w / 2 + 0.01, h * 0.5, d * 0.55],
      [w / 2 + 0.01, h - 0.05, d * 0.5],
    ],
    X,
    { r, n: 6 },
  );
}
export function gasRack(g, r, w, h, d, o = {}) {
  const br = o.br || 0.13,
    n = Math.max(1, Math.floor((w - 0.1) / (br * 2 + 0.05))),
    L = Math.min(h - 0.45, 1.25);
  const kind = o.kind ?? r.i(2),
    band = kind ? 'green' : 'darkG',
    mat = o.mat || (kind ? 'white' : r.pick(['carbon', 'greyL', 'white']));
  g.box('panelG', w, h, 0.02, 0, h / 2, 0.02, 0.004);
  for (const sx of [-1, 1]) P.ext(g, [sx * (w / 2 - 0.02), 0, d * 0.6], [sx * (w / 2 - 0.02), h, d * 0.6], 0.04, Z);
  for (const y of [0.02, h - 0.02]) {
    P.ext(g, [-w / 2, y, d * 0.6], [w / 2, y, d * 0.6], 0.04);
    for (const sx of [-1, 1]) g.beam('alu', [sx * (w / 2 - 0.02), y, 0.03], [sx * (w / 2 - 0.02), y, d * 0.6], 0.04);
  }
  const zc = 0.08 + br,
    top = 0.08 + L + 0.065,
    my = h - 0.14;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (br * 2 + 0.05);
    g.to(x, 0.08, zc, () => P.bottle(g, br, L, mat, { band, mount: 0.06, knob: kind ? 'green' : 'plasticD' }));
    g.box('rubber', br * 1.4, 0.04, br * 1.4, x, 0.06, zc, 0.01);
    if (g.hi) {
      const lv = LV(g, w, h, d),
        hp = (n) => bez([x + 0.08, top, zc], [x + 0.16, top, zc], [x + 0.14, my, 0.1], [x + 0.05, my, 0.1], n);
      EK.swap(
        g,
        lv,
        () => g.tube('braid', hp(10), 0.008, 6),
        () => ES.flex(g, hp(14), 0.008, lv),
      );
    }
  }
  g.box('anod', w - 0.1, 0.03, zc + br, 0, 0.03, (zc + br) / 2 + 0.02, 0.004);
  P.line(
    g,
    [
      [-w / 2 + 0.08, my, 0.1],
      [w / 2 - 0.08, my, 0.1],
    ],
    0.014,
    'steel',
    { down: [0, 0, -1], stand: 0.07 },
  );
  if (g.hi) {
    P.valve(g, [w / 2 - 0.2, my, 0.1], X, Z, 0.016, kind ? 'green' : 'red');
    g.box('white', 0.26, 0.1, 0.01, -w / 2 + 0.22, my + 0.0, 0.035, 0);
    P.label(g, kind ? 'o2' : 'n2', -w / 2 + 0.22, h - 0.02 - 0.0, d * 0.6 + 0.022, 0.12);
  }
  if (g.hi) {
    const lv = LV(g, w, h, d),
      path = [
        [-w / 2 + 0.02, h * 0.45, d * 0.6],
        [w / 2 - 0.02, h * 0.45, d * 0.6],
      ];
    EK.swap(
      g,
      lv,
      () => g.strap('webY', path, 0.04, Z, 0.004),
      (s) => ES.lashing(g, 'webY', [path[0], lerp3(path[0], path[1], 0.6), path[1]], 0.04, () => Z, lv, s, 0.5),
    );
  }
}
export function caseStack(g, r, w, h, d, o = {}) {
  const rows = Math.max(1, Math.round(h / 0.55)),
    rh = h / rows;
  rackFrame(
    g,
    w,
    h,
    d,
    Array.from({ length: rows - 1 }, (_, i) => (i + 1) * rh),
  );
  for (let i = 0; i < rows; i++) {
    const n = w > 0.9 ? 2 : 1,
      cw = (w - 0.1) / n;
    g.box('perf', w - 0.08, 0.008, d - 0.08, 0, i * rh + 0.03, d / 2, 0);
    for (let k = 0; k < n; k++) {
      const cd = Math.min(d - 0.12, 0.45),
        x = -w / 2 + 0.05 + (k + 0.5) * cw;
      g.to(x, i * rh + rh / 2 - 0.01, d - cd / 2 - 0.05, () =>
        P.hardCase(
          g,
          cw - 0.05,
          rh - 0.14,
          cd,
          r.pick(['plasticD', 'plasticG', 'plastic', 'grey', 'plasticO'].slice(0, r() < 0.2 ? 5 : 4)),
        ),
      );
      if (g.hi) {
        const m = r.pick(['webO', 'webD', 'webY']),
          path = [
            [x - cw * 0.1, i * rh + 0.03, d - 0.02],
            [x - cw * 0.1, i * rh + 0.08, d - 0.035],
            [x - cw * 0.1, i * rh + rh - 0.1, d - 0.035],
            [x - cw * 0.1, i * rh + rh - 0.02, d - 0.02],
          ],
          lv = LV(g, w, h, d);
        EK.swap(
          g,
          lv,
          () => g.strap(m, path, 0.04, Z, 0.004),
          (s) => {
            EK.webbing(g, m, path, 0.04, Z, 0.004, { lv, both: true, seed: s });
            g.at(M(T(lerp3(path[1], path[2], 0.3)), RZ(PI / 2)), () => EK.camBuckle(g, 0.04, lv, m));
          },
        );
      }
    }
  }
}

export function toolBoard(g, r, w, h, d, o = {}) {
  const z = 0.12;
  g.box('perf', w, h, 0.015, 0, h / 2, z, 0.003);
  for (const s of [-1, 1]) {
    g.box('anod', 0.04, h, z, s * (w / 2 - 0.02), h / 2, z / 2, 0.004);
    g.box('anod', w, 0.04, 0.03, 0, h / 2 + s * (h / 2 - 0.02), z, 0.004);
  }
  g.box('white', 0.3, 0.11, 0.006, 0, h - 0.12, z + 0.01, 0);
  P.label(g, 'tools', 0, h - 0.12, z + 0.014, 0.28);
  if (!g.hi) return;
  const zf = z + 0.01;
  for (let i = 0; i < 2; i++)
    g.at(M(T(-w / 4 + (i * w) / 2, h * 0.68, zf + 0.05), RZ(0.1 * (i ? -1 : 1))), () => {
      g.c('plastic', 'x', 0.04, 0.24, 0, 0.05, 0, 16);
      g.c('machD', 'x', 0.03, 0.08, 0.16, 0.05, 0, 12);
      g.c('chrome', 'x', 0.012, 0.12, 0.26, 0.05, 0, 8);
      g.at(M(T(-0.04, -0.06, 0), RZ(-0.2)), () => {
        g.box('rubber', 0.05, 0.16, 0.045, 0, 0, 0, 0.012);
        g.box('plasticD', 0.09, 0.07, 0.07, 0, -0.11, 0, 0.01);
      });
      g.box('screen', 0.01, 0.04, 0.04, -0.122, 0.05, 0, 0);
      g.box('anod', 0.03, 0.1, 0.1, 0.05, 0.05, -0.01, 0.004);
      g.strap(
        'webO',
        [
          [0.08, 0.0, -0.045],
          [0.08, 0.0, 0.045],
          [0.08, 0.1, 0.045],
          [0.08, 0.1, -0.045],
        ],
        0.025,
        (k, p) => norm([0, p[1] - 0.05, p[2]]),
        0.003,
      );
    });
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + 0.12 + i * 0.07,
      l = 0.18 + i * 0.03,
      y = h * 0.36;
    g.box('chrome', 0.018, l, 0.008, x, y, zf + 0.012, 0.003);
    g.c('chrome', 'z', 0.02, 0.01, x, y + l / 2, zf + 0.012, 12);
    g.c('dark', 'z', 0.01, 0.012, x, y + l / 2, zf + 0.013, 6);
  }
  g.box('rubber', 0.38, 0.03, 0.02, -w / 2 + 0.26, h * 0.36, zf + 0.01, 0.004);
  for (let i = 0; i < 3; i++)
    g.at(M(T(w * 0.12 + (i % 2) * 0.16, h * 0.42 - Math.floor(i / 2) * 0.16, zf), RX(PI / 2)), () => {
      g.cyl(i ? 'yellow' : 'anod', 0.055, 0, 0.04, 20);
      g.cyl('machD', 0.03, 0.04, 0.05, 12);
    });
  for (let i = 0; i < 3; i++)
    g.to((i - 1) * w * 0.3, 0.16, zf + 0.06, () =>
      P.bag(g, w * 0.26, 0.2, 0.11, {
        r,
        mat: ['bagD', 'bagO', 'bagG'][i],
        web: 'webD',
        straps: [],
        back: false,
        handle: false,
        rad: 0.03,
      }),
    );
}

const ACC = ['bagB', 'bagG', 'bagD', 'bagV', 'bagB'];
const pickBag = (r, pal) => (r() < 0.04 ? r.pick(ACC) : r.pick(pal || BAGS));

function split(r, x, y, w, h, out, min = 0.3, max = 0.75, v = 0.27) {
  const big = Math.max(w, h);
  if (big < max * r.r(1 - v, 1 + v) || big < min * 2) {
    out.push([x, y, w, h]);
    return out;
  }
  const t = r.r(0.5 - v * 0.55, 0.5 + v * 0.55);
  if (w > h * r.r(0.8, 1.25)) {
    const a = clamp(w * t, min, w - min);
    split(r, x, y, a, h, out, min, max, v);
    split(r, x + a, y, w - a, h, out, min, max, v);
  } else {
    const a = clamp(h * t, min, h - min);
    split(r, x, y, w, a, out, min, max, v);
    split(r, x, y + a, w, h - a, out, min, max, v);
  }
  return out;
}

export function backplate(g, w, h, mat = 'perf') {
  g.box(mat, w, h, 0.015, 0, h / 2, 0.03, 0.003);
  for (const s of [-1, 1]) g.box('track', w, 0.04, 0.015, 0, h / 2 + s * h * 0.3, 0.045, 0);
}

export function bagPack(g, r, w, h, d, o = {}) {
  backplate(g, w, h, o.back || 'darkG');
  const web = o.web || r.pick(WEBS),
    cells = split(r, -w / 2, 0, w, h, [], 0.28, o.max || 0.8);
  for (const [x, y, cw, ch] of cells) {
    if (r() < 0.05) continue;
    const bd = clamp(d * r.r(0.6, 1), 0.2, 0.5),
      turn = ch > cw * 1.15;
    const bw = (turn ? ch : cw) - 0.03,
      bh = (turn ? cw : ch) - 0.03;
    g.at(M(T(x + cw / 2, y + ch / 2, 0.05 + bd / 2), RZ((turn ? PI / 2 : 0) + r.r(-0.04, 0.04))), () =>
      P.bag(g, bw, bh, bd, { r, mat: pickBag(r, o.pal), web, back: false }),
    );
  }
  if (o.net) g.to(0, h / 2, 0.08, () => P.net(g, w, h, d * 0.95, { mat: o.net === true ? 'webT' : o.net, pitch: 0.2 }));
  else if (g.hi) {
    const m = r.pick(['webO', 'webD', 'webB', 'webG', 'webG']),
      zz = 0.05 + Math.min(d, 0.5) * 0.95;
    for (const k of [0.3, 0.72]) {
      const y = h * k + r.r(-0.05, 0.05);
      const path = [
          [-w / 2, y, 0.05],
          [-w / 2 + 0.02, y, zz * 0.8],
          [-w / 2 + 0.12, y, zz],
          [w / 2 - 0.12, y, zz],
          [w / 2 - 0.02, y, zz * 0.8],
          [w / 2, y, 0.05],
        ],
        lv = LV(g, w, h, d);
      EK.swap(
        g,
        lv,
        () => g.strap(m, path, 0.04, (i, p) => norm([p[0] * 0.5, 0, 1]), 0.004),
        (s) =>
          ES.lashing(
            g,
            m,
            [...path.slice(0, 3), lerp3(path[2], path[3], 0.6), ...path.slice(3)],
            0.04,
            (i, p) => norm([p[0] * 0.5, 0, 1]),
            lv,
            s,
            0.5,
          ),
      );
    }
  }
}

export function equipCluster(g, r, w, h, d, o = {}) {
  for (const s of [-1, 1]) g.box('track', w, 0.05, 0.03, 0, h / 2 + s * h * 0.28, 0.03, 0);
  const cells = split(r, -w / 2, 0, w, h, [], 0.3, 0.7);
  let prev = null;
  const lv = LV(g, w, h, d);
  for (const [x, y, cw, ch] of cells) {
    const cx = x + cw / 2,
      cy = y + ch / 2,
      k = r(),
      bd = clamp(d * r.r(0.4, 0.9), 0.12, 0.45);
    if (k < 0.4)
      g.to(cx, cy, bd + 0.05, () => {
        P.unit(g, cw - 0.08, Math.min(ch - 0.08, 0.4), bd, { r });
      });
    else if (k < 0.55) {
      const bm = r.pick(['foil', 'silver', 'quilt', 'quiltD']);
      const bl = EK.isFoil(g, bm) ? 0 : lv;
      EK.swap(
        g,
        bl,
        () => g.box(bm, cw - 0.1, ch - 0.1, bd, cx, cy, bd / 2 + 0.05, 0.03),
        (s) => ES.softBox(g, bm, cw - 0.1, ch - 0.1, bd, cx, cy, bd / 2 + 0.05, lv, s, [0.05, ch * 0.2, 0.06, 0.045]),
      );
      if (g.hi) {
        const path = [
          [cx - cw / 2 + 0.04, cy, 0.05],
          [cx - cw / 2 + 0.04, cy, bd + 0.055],
          [cx + cw / 2 - 0.04, cy, bd + 0.055],
          [cx + cw / 2 - 0.04, cy, 0.05],
        ];
        EK.swap(
          g,
          lv,
          () => g.strap('webD', path, 0.03, Z, 0.004),
          (s) => {
            EK.webbing(
              g,
              'webD',
              fillet(path, 0.025, 3),
              0.03,
              (i, p) => norm([((p[0] - cx) / (cw / 2)) * 1.5, 0, 1]),
              0.004,
              { lv, seed: s },
            );
            g.at(T(cx - cw * 0.12, cy, bd + 0.057), () => EK.camBuckle(g, 0.03, lv, 'webD'));
          },
        );
        P.label(g, 'data', cx + 0.05, cy + ch * 0.2, bd + 0.052, 0.1);
      }
    } else if (k < 0.68) {
      const tr = Math.min(cw, ch) * 0.36,
        tm = r.pick(['ti', 'white', 'carbon', 'silver']);
      GR.piece(g, 'tank', [cx, cy, tr], tr, () => {
        EK.swap(
          g,
          EK.isFoil(g, tm) ? 0 : lv,
          () => g.ball(tm, [cx, cy, tr + 0.05], tr, 20),
          (s) =>
            g.at(M(T(cx, cy, tr + 0.05), RX(PI / 2)), () => {
              const n = lv > 2 ? 20 : 12,
                Q = [];
              for (let i = 0; i <= n; i++) {
                const a = -PI / 2 + (i / n) * PI;
                Q.push([tr * Math.cos(a), tr * Math.sin(a)]);
              }
              g.lathe(tm, Q, n * 2, { crease: 1.5, noEdge: true, exact: true, seed: s });
            }),
        );
        g.at(M(T(cx, cy, tr + 0.05), RX(PI / 2)), () => g.ring('anod', tr - 0.005, tr + 0.015, -0.02, 0.02, 24));
        g.box('anod', tr * 1.2, tr * 1.2, 0.06, cx, cy, 0.06, 0.005);
        EK.extra(g, lv, () =>
          g.to(cx, cy, tr + 0.05, () => {
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * TAU + 0.3;
              EK.screw(g, Math.cos(a) * (tr + 0.007), Math.sin(a) * (tr + 0.007), 0.02, 0.0045, 'mach', lv > 2 ? 2 : 1);
            }
            EK.rev(
              g,
              'mach',
              [
                [tr * 0.3, tr * 0.94],
                [tr * 0.28, tr + 0.004],
                [tr * 0.16, tr + 0.01],
                [tr * 0.16, tr + 0.02],
              ],
              16,
            );
            EK.prism(g, 'mach', tr * 0.14, tr + 0.02, tr + 0.036, 6);
            EK.rev(
              g,
              'machD',
              [
                [tr * 0.08, tr + 0.036],
                [tr * 0.08, tr + 0.046],
                [0, tr + 0.046],
              ],
              10,
            );
          }),
        );
      });
    } else if (k < 0.8) {
      const tr = Math.min(ch * 0.3, 0.12),
        L = cw - 0.12;
      GR.piece(
        g,
        'pump',
        [cx, cy, tr],
        L / 2,
        () => {
          g.c(r.pick(['mach', 'white', 'darkG']), 'x', tr, L, cx, cy, tr + 0.06, 18);
          for (const s of [-1, 1]) {
            g.c('anod', 'x', tr + 0.012, 0.03, cx + s * L * 0.3, cy, tr + 0.06, 18, { ch: 0 });
            g.box('anod', 0.03, tr, 0.08, cx + s * L * 0.3, cy, 0.06, 0);
          }
          EK.extra(g, lv, () => {
            for (const s of [-1, 1]) {
              g.at(M(T(cx + s * L * 0.3, cy, tr * 2 + 0.07), RZ(PI / 2)), () =>
                EK.drawLatch(g, 0, 0, 0, 0.8, 'mach', lv),
              );
              g.at(M(T(cx + (s * L) / 2, cy, tr + 0.06), RY((s * PI) / 2)), () => {
                EK.rev(
                  g,
                  'anod',
                  [
                    [tr * 0.8, 0],
                    [tr * 0.8, 0.008],
                    [tr * 0.5, 0.012],
                    [0, 0.012],
                  ],
                  16,
                );
                EK.prism(g, 'mach', tr * 0.25, 0.012, 0.03, 6);
                if (lv > 1)
                  for (let i = 0; i < 6; i++) {
                    const a = (i / 6) * TAU;
                    EK.screw(g, Math.cos(a) * tr * 0.65, Math.sin(a) * tr * 0.65, 0.009, 0.004, 'mach', 1);
                  }
              });
            }
          });
        },
        { cx, cy, tr, L },
      );
    } else if (k < 0.9)
      g.to(cx, cy, bd / 2 + 0.05, () =>
        P.hardCase(g, cw - 0.1, ch - 0.12, bd, r.pick(['plasticD', 'plasticG', 'grey'])),
      );
    else {
      GR.piece(g, 'enclosure', [cx, cy, 0.17], cw / 2, () => {
        g.box('panel', cw - 0.1, ch - 0.1, 0.12, cx, cy, 0.11, 0.01);
        if (g.hi) {
          P.label(g, r.pick(['pwr', 'therm', 'comm', 'vent']), cx, cy + 0.05, 0.172, Math.min(0.22, cw - 0.14));
          EK.swap(
            g,
            lv,
            () => g.box('vent', cw * 0.5, 0.08, 0.005, cx, cy - 0.07, 0.172, 0),
            () => {
              EK.grille(g, cw * 0.5, 0.08, cx, cy - 0.07, 0.17, lv, 'grey');
              EK.screws4(g, cw - 0.14, ch - 0.14, 0.17, 0.005, 'mach', lv, cx, cy);
            },
          );
        }
      });
    }
    const p = [cx + cw * 0.3, cy - ch * 0.3, 0.08];
    if (prev && g.hi) {
      const cm = r.pick(['cable', 'cableW', 'braidW', 'cableG']),
        jp = (n) => bez(prev, add(prev, [0.1, -0.1, 0.15]), add(p, [-0.1, 0.1, 0.15]), p, n);
      GR.piece(g, 'jumper', p, 0.3, () => {
        EK.swap(
          g,
          lv,
          () => g.tube(cm, jp(g.mid ? 5 : 8), 0.012, 6, { caps: false }),
          (s) => {
            EK.jumper(g, cm, jp(16), 0.013, lv, s);
            for (const q of [prev, p]) EK.connector(g, q[0], q[1], 0.045, 0.018, 1);
          },
        );
      });
    }
    prev = p;
  }
}

export function carrier(g, r, w, h, d, o = {}) {
  const z = d * 0.45;
  g.box('white', w, 0.12, 0.12, 0, h * 0.5, z, 0.01);
  g.box('white', w, 0.08, 0.08, 0, h * 0.5 + 0.35, 0.1, 0.01);
  g.box('white', w, 0.08, 0.08, 0, h * 0.5 - 0.35, 0.1, 0.01);
  for (let i = 0; i <= 3; i++) {
    const x = lerp(-w / 2 + 0.05, w / 2 - 0.05, i / 3);
    for (const s of [-1, 1]) g.beam('white', [x, h * 0.5 + s * 0.35, 0.1], [x, h * 0.5, z], 0.05, 0.05, X);
  }
  const n = Math.max(1, Math.floor(w / 0.62)),
    lv = LV(g, w, h, d);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (w / n),
      k = (i + (o.v || 0)) % 3;
    g.to(x, h / 2, z + 0.06, () => {
      g.box('anod', 0.5, 0.5, 0.02, 0, 0, 0.01, 0.004);
      EK.extra(g, lv, () => {
        EK.screws4(g, 0.46, 0.46, 0.02, 0.008, 'mach', lv);
        if (k === 0) {
          const L = Math.min(0.45, d);
          for (let j = 0; j < 12; j++) {
            const a = (j / 12) * TAU;
            EK.screw(g, Math.cos(a) * 0.22, Math.sin(a) * 0.22, L, 0.007, 'machD', lv > 2 ? 2 : 1);
          }
          for (let j = 0; j < 6; j++) {
            const a = (j / 6) * TAU;
            EK.screw(g, Math.cos(a) * 0.1, Math.sin(a) * 0.1, L + 0.02, 0.006, 'mach', 1);
          }
        }
        if (k === 1) {
          EK.screws4(g, 0.27, 0.17, 0.335, 0.005, 'mach', 1, 0, 0.08);
          g.to(0, -0.12, 0.32, () => EK.pull(g, 'anod', [-0.08, 0], [0.08, 0], 0.04, 0.008, lv));
        }
        if (k === 2)
          for (const s of [-1, 1]) EK.rod(g, 'mach', [s * 0.15, 0.26, 0.12], [s * 0.18, 0.26, 0.12], 0.095, 16, false);
      });
      if (k === 0)
        g.at(RX(PI / 2), () => {
          const L = Math.min(0.45, d);
          g.cyl('quilt', 0.24, 0.02, L, 28);
          g.cyl('mach', 0.25, L - 0.03, L, 28);
          g.cyl('mach', 0.25, 0.02, 0.05, 28);
          g.cyl('gold', 0.12, L, L + 0.02, 20);
        });
      else if (k === 1) {
        const fm = r.pick(['foil', 'silver']);
        EK.swap(
          g,
          EK.isFoil(g, fm) ? 0 : lv,
          () => g.box(fm, 0.44, 0.56, 0.3, 0, 0, 0.17, 0.03),
          (s) => ES.softBox(g, fm, 0.44, 0.56, 0.3, 0, 0, 0.17, lv, s),
        );
        g.box('white', 0.3, 0.2, 0.02, 0, 0.08, 0.325, 0.004);
        if (g.hi) P.label(g, 'data', 0, 0.08, 0.337, 0.14);
      } else {
        EK.swap(
          g,
          lv,
          () => g.box('quiltD', 0.46, 0.4, 0.26, 0, -0.05, 0.15, 0.03),
          (s) => ES.softBox(g, 'quiltD', 0.46, 0.4, 0.26, 0, -0.05, 0.15, lv, s),
        );
        relief(g, r, 0.42, 0.36, 0, -0.05, 0.28, 'webG');
        g.c('white', 'x', 0.09, 0.44, 0, 0.26, 0.12, 16);
        g.box('anod', 0.04, 0.2, 0.1, 0, 0.2, 0.07, 0);
      }
    });
  }
}

export function pallet(g, r, w, h, d, o = {}) {
  g.box('anod', w, h, 0.05, 0, h / 2, 0.04, 0.008);
  const kind = o.kind ?? r.i(3),
    lv = LVF(g, w, h, d);
  EK.extra(g, lv, () => {
    for (const s of [-1, 1])
      for (const t of [-1, 1]) EK.screw(g, s * (w / 2 - 0.04), h / 2 + t * h * 0.25, 0.065, 0.01, 'mach', lv);
  });
  if (kind === 0) {
    g.at(M(T(0, h / 2, 0.07 + d / 2), RZ(h > w ? PI / 2 : 0)), () => {
      const a = Math.max(w, h) - 0.12,
        b = Math.min(w, h) - 0.12;
      P.bag(g, a, b, d, {
        r,
        mat: r.pick(['bagQ', 'bagQ', 'bagT']),
        web: 'webT',
        straps: [-a * 0.3, 0, a * 0.3],
        girth: [0],
        sw: 0.05,
        rad: 0.12,
        back: false,
        slack: 0.15,
      });
    });
  } else if (kind === 1) {
    const qm = r.pick(['quilt', 'quilt', 'silver']);
    EK.swap(
      g,
      EK.isFoil(g, qm) ? 0 : lv,
      () => g.box(qm, w - 0.16, h - 0.16, d * 0.8, 0, h / 2, 0.07 + d * 0.4, 0.06),
      (s) => ES.softBox(g, qm, w - 0.16, h - 0.16, d * 0.8, 0, h / 2, 0.07 + d * 0.4, lv, s, [0, h * 0.1, 0.16, 0.07]),
    );
    EK.extra(g, lv, () => {
      for (const s of [-1, 1])
        for (let y = 0.15; y < h - 0.1; y += 0.25)
          EK.screw(g, s * (w / 2 - 0.08), y, 0.07 + d * 0.82, 0.007, 'mach', 1);
      EK.screws4(g, 0.28, 0.1, 0.08 + d * 0.8, 0.004, 'mach', 1, 0, h * 0.6);
    });
    for (const s of [-1, 1]) g.box('anod', 0.05, h - 0.1, d * 0.82, s * (w / 2 - 0.08), h / 2, 0.07 + d * 0.41, 0.006);
    if (g.hi) {
      g.box('white', 0.3, 0.12, 0.01, 0, h * 0.6, 0.075 + d * 0.8, 0);
      P.label(g, r.pick(['nostep', 'loc4', 'loc5', 'therm']), 0, h * 0.6, 0.082 + d * 0.8, 0.28);
    }
  } else {
    const n = 5;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 2; j++)
        g.c(
          j ? 'white' : 'carbon',
          'y',
          0.06,
          h - 0.15,
          (i - 2) * Math.min(0.14, (w - 0.2) / 5),
          h / 2,
          0.14 + j * 0.12,
          12,
        );
    for (const k of [0.25, 0.75]) g.box('anod', Math.min(0.75, w - 0.1), 0.06, 0.3, 0, h * k, 0.2, 0.006);
    EK.extra(g, lv, () => {
      for (const k of [0.25, 0.75])
        for (let i = 0; i < 6; i++)
          EK.screw(g, (i - 2.5) * Math.min(0.14, (w - 0.2) / 5) * 0.9, h * k, 0.35, 0.007, 'mach', 1);
    });
  }
  if (g.hi && kind < 2)
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const a = [s * (w / 2 - 0.03), h / 2 + t * (h / 2 - 0.03), 0.07],
          b = [s * (w / 2 - 0.2), h / 2 + t * (h / 2 - 0.2), 0.07 + d * 0.75];
        EK.swap(
          g,
          lv,
          () => g.strap('webY', [a, b], 0.04, norm([s, t, 0.5]), 0.004),
          (sd) => ES.tieDown(g, 'webY', b, a, 0.04, lv, sd, norm([s, t, 0.5])),
        );
      }
}

export function lockers(g, r, w, h, d, o = {}) {
  const cells = split(r, -w / 2, 0, w, h, [], 0.35, 0.7),
    mat = o.mat || r.pick(['panel', 'panelG', 'greyL']);
  g.box('dark', w - 0.02, h - 0.02, 0.04, 0, h / 2, 0.03, 0);
  for (const [x, y, cw, ch] of cells) {
    const dd = d - (r() < 0.3 ? 0.12 : 0);
    g.to(x + cw / 2, y + ch / 2, dd, () => {
      P.locker(g, cw - 0.01, ch - 0.01, dd - 0.04, { r, mat, doors: 1 });
      if (g.hi && r() < 0.35)
        g.at(M(T(r.r(-0.05, 0.05), -ch * 0.1, 0.06), RZ(r.r(-0.2, 0.2))), () =>
          P.bag(g, Math.min(0.3, cw * 0.6), Math.min(0.22, ch * 0.5), 0.1, {
            r,
            mat: pickBag(r),
            web: 'webD',
            straps: [],
            back: false,
            handle: false,
            rad: 0.03,
            zip: false,
          }),
        );
    });
  }
  if (g.hi)
    P.handrail(g, [-w / 2 + 0.1, h + 0.0, d + 0.07], [Math.min(w / 2 - 0.1, -w / 2 + 0.7), h, d + 0.07], Z, {
      off: 0.07,
      mat: 'railB',
    });
}

function parcels(r, x, y, w, h) {
  const out = [];
  const cut = (x, y, w, h, lim, depth) => {
    const big = Math.max(w, h),
      min = 0.24;
    if (big < lim || big < min * 2) {
      out.push([x, y, w, h]);
      return;
    }
    const horiz = w > h * r.r(0.75, 1.3),
      L = horiz ? w : h;
    const t = depth === 0 ? r.r(0.5, 0.68) : r.r(0.3, 0.7),
      a = clamp(L * (r() < 0.5 ? t : 1 - t), min, L - min);
    const la = a > L / 2 ? r.r(0.8, 1.3) : r.r(0.4, 0.75),
      lb = a > L / 2 ? r.r(0.4, 0.75) : r.r(0.8, 1.3);
    if (horiz) {
      cut(x, y, a, h, la, depth + 1);
      cut(x + a, y, w - a, h, lb, depth + 1);
    } else {
      cut(x, y, w, a, la, depth + 1);
      cut(x, y + a, w, h - a, lb, depth + 1);
    }
  };
  cut(x, y, w, h, r.r(0.6, 1.0), 0);
  return out;
}

export function bagMass(g, r, w, h, d, o = {}) {
  const pal = o.pal || ['bag', 'bag', 'bag', 'bagT'],
    web = o.web || 'webT';
  g.box(o.back || 'panelM', w, h, 0.02, 0, h / 2, 0.02, 0);
  for (const s of [-1, 1]) {
    g.box(o.frame || 'alu', 0.04, h, 0.06, s * (w / 2 - 0.02), h / 2, 0.04, 0.005);
    g.box(o.frame || 'alu', w, 0.04, 0.06, 0, h / 2 + s * (h / 2 - 0.02), 0.04, 0.005);
  }
  if (g.hi) for (const k of [0.3, 0.7]) g.box('track', w - 0.08, 0.04, 0.012, 0, h * k, 0.036, 0);
  const cells = parcels(r, -w / 2 + 0.03, 0.03, w - 0.06, h - 0.06);
  const skipI = cells.length > 4 && r() < 0.5 ? r.i(cells.length) : -1;
  const D = Math.min(d, 0.52),
    placed = [];
  const nAskew = cells.length > 2 ? 1 + (cells.length > 4 ? 1 : 0) : r() < 0.5 ? 1 : 0;
  const order = cells
    .map((c, i) => [c[2] * c[3] * r.r(0.6, 1.4), i])
    .sort((a, b) => a[0] - b[0])
    .map((q) => q[1]);
  const askewSet = new Set(order.slice(0, nAskew));
  cells.forEach(([x, y, cw, ch], i) => {
    if (i === skipI && cw * ch < 0.3) return;
    const turn = ch > cw * 1.1,
      askew = askewSet.has(i) && !o.net,
      big = Math.max(cw, ch);
    const k = askew ? 0.92 : r.r(0.97, 1.02);
    const bw = (turn ? ch : cw) * k,
      bh = (turn ? cw : ch) * k;
    const bd = clamp(D * (big > 0.8 ? r.r(0.85, 1) : r.r(0.65, 0.98)), 0.2, Math.max(0.25, Math.min(cw, ch) * 1.3));
    const mat = r() < (o.acc ?? 0.1) ? r.pick(ACC) : big > 0.7 && pal[0] === 'bag' && r() < 0.5 ? 'bagQ' : r.pick(pal);
    const sg = r() < 0.5 ? -1 : 1;
    const tilt = askew
      ? M(RZ(sg * r.r(0.12, 0.24)), RY(r.r(-0.12, 0.12)), RX(r.r(-0.1, 0.1)))
      : M(RZ(r.r(-0.035, 0.035)), RY(r.r(-0.03, 0.03)));
    const cx = x + cw / 2 + r.r(-0.012, 0.012),
      cy = y + ch / 2 + r.r(-0.012, 0.012),
      cz = 0.05 + bd / 2 + (askew ? 0.05 : 0);
    placed.push([cx, cy, cw / 2, ch / 2, cz + bd / 2]);
    g.at(M(T(cx, cy, cz), tilt, RZ(turn ? PI / 2 : 0)), () =>
      P.bag(g, bw, bh, bd, { r, mat, web: r() < 0.35 ? r.pick(WEBS) : web, back: askew }),
    );
  });
  const front = (x, y) => {
    let z = 0.08;
    for (const [cx, cy, hw, hh, fz] of placed) {
      const q = Math.max(Math.abs(x - cx) / hw, Math.abs(y - cy) / hh);
      if (q < 1.05) z = Math.max(z, fz - (0.05 * Math.max(0, q - 0.6)) / 0.45);
    }
    return z;
  };
  if (!o.net && o.loose !== 0 && w * h > 0.8 && r() < (o.loose ?? 0.6)) {
    const bw = Math.min(w * 0.55, r.pick([0.42, 0.5, 0.5, 0.75])),
      bh = Math.min(h * 0.45, r.pick([0.24, 0.4])),
      bd = 0.2;
    const x = r.r(-w / 2 + bw / 2 + 0.05, w / 2 - bw / 2 - 0.05),
      y = r.r(bh / 2 + 0.1, h - bh / 2 - 0.1);
    const z = Math.max(front(x, y), front(x - bw * 0.3, y), front(x + bw * 0.3, y)) + bd / 2 - 0.03;
    const ang = (r() < 0.5 ? -1 : 1) * r.r(0.15, 0.4);
    g.at(M(T(x, y, z), RZ(ang), RY(r.r(-0.1, 0.1))), () =>
      P.bag(g, bw, bh, bd, { r, mat: r() < 0.35 ? r.pick(ACC) : r.pick(pal), web: r.pick(['webD', 'webT', 'webB']) }),
    );
    placed.push([x, y, bw * 0.45, bh * 0.45, z + bd / 2]);
  }
  const zz = 0.05 + D,
    lv = LV(g, w, h, D) || (!g.lod && !g.mid && !EK.OFF && EK.farBag(g, 1, pal[0]) ? 1 : 0);
  EK.extra(g, lv, () => {
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        EK.screw(g, s * (w / 2 - 0.02), h / 2 + t * (h / 2 - 0.02), 0.07, 0.008, 'mach', lv > 2 ? 2 : 1);
  });
  if (o.net) g.to(0, h / 2, 0.1, () => P.net(g, w - 0.04, h - 0.04, zz - 0.04, { mat: o.net, pitch: 0.22 }));
  else if (g.hi)
    for (const k of h > 1 ? [r.r(0.2, 0.38), r.r(0.62, 0.8)] : [r.r(0.4, 0.6)]) {
      const y0 = h * k,
        sl = r.r(-0.1, 0.1),
        N = 16,
        pts = [];
      for (let i = 0; i <= N; i++) {
        const x = lerp(-w / 2 + 0.08, w / 2 - 0.08, i / N),
          y = y0 + sl * x;
        pts.push([x, y, front(x, y) + 0.03]);
      }
      const hull = [];
      for (const p of pts) {
        while (hull.length > 1) {
          const a = hull[hull.length - 2],
            b = hull[hull.length - 1];
          if ((b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]) >= 0) hull.pop();
          else break;
        }
        hull.push([...p]);
      }
      for (const p of pts) {
        let j = 0;
        while (j < hull.length - 2 && hull[j + 1][0] < p[0]) j++;
        const a = hull[j],
          b = hull[j + 1];
        p[2] = lerp(a[2], b[2], (p[0] - a[0]) / (b[0] - a[0] || 1));
      }
      const path = [
        [-w / 2 + 0.02, y0 - (sl * w) / 2, 0.06],
        [-w / 2 + 0.03, y0 - (sl * w) / 2, pts[0][2] * 0.75],
        ...pts,
        [w / 2 - 0.03, y0 + (sl * w) / 2, pts[N][2] * 0.75],
        [w / 2 - 0.02, y0 + (sl * w) / 2, 0.06],
      ];
      const sm = o.strap && r() < 0.5 ? o.strap : r.pick(['webG', 'webD', 'webB', 'webC', 'webO']),
        upf = (i, p) => norm([Math.abs(p[0]) > w / 2 - 0.06 ? Math.sign(p[0]) : 0, 0, 1]);
      const b = pts[10];
      EK.swap(
        g,
        lv,
        () => {
          g.strap(sm, path, 0.045, upf, 0.004);
          g.eqMute = true;
          g.at(M(T(b[0], b[1], b[2] + 0.003), RZ(Math.atan(sl))), () => P.buckle(g, 0.045));
          g.eqMute = false;
        },
        () => ES.lashing(g, sm, path, 0.045, upf, lv, EK.rnd(), 12 / 20),
      );
    }
}

export function copv(g, r, w, h, d, o = {}) {
  const n = Math.max(1, Math.round(h / 0.5)),
    br = Math.min(0.21, h / n / 2 - 0.03, d / 2),
    L = w - 0.3;
  g.box('panelM', w, h, 0.02, 0, h / 2, 0.02, 0);
  let lv = LVF(g, w, h, d);
  if (lv === 3 && dist3(g.world([0, h / 2, 0.3]), [3.23, 6.02, -1.93]) > 1.1) lv = 2;
  for (let i = 0; i < n; i++) {
    const y = ((i + 0.5) * h) / n,
      z = 0.06 + br,
      F = M(T(-L / 2 - 0.05, y, z), RZ(-PI / 2));
    g.at(F, () => {
      const P2 = [[0, 0]];
      for (let k = 1; k <= 6; k++) {
        const a = ((k / 6) * PI) / 2;
        P2.push([br * Math.sin(a), br * 0.8 * (1 - Math.cos(a))]);
      }
      for (let k = 0; k <= 6; k++) {
        const a = ((k / 6) * PI) / 2;
        P2.push([br * Math.cos(a), L - br * 0.8 + br * 0.8 * Math.sin(a)]);
      }
      const seeds = [],
        sm = o.mat || 'carbon',
        cm = o.cover || 'quiltD';
      EK.swap(
        g,
        lv,
        () => {
          g.lathe(sm, P2, 28, { crease: 0.8, noEdge: true });
          seeds.push(g.seed);
          g.cyl(cm, br + 0.012, br * 0.7, L - br * 0.7, 28, { ch: 0.01 });
          seeds.push(g.seed);
          for (const t of [0.3, 0.7]) {
            g.cyl('mach', br + 0.018, L * t - 0.02, L * t + 0.02, 28, { caps: false, ch: 0 });
            seeds.push(g.seed);
          }
          g.cyl('mach', 0.04, L - 0.01, L + 0.06, 12);
        },
        () => ES.vessel(g, br, L, sm, cm, lv, seeds),
      );
    });
    for (const t of [0.3, 0.7]) {
      const x = -L / 2 - 0.05 + L * t;
      g.box('anod', 0.06, br * 1.6, 0.1, x, y, 0.06, 0.005);
      EK.extra(g, lv > 1, () => {
        EK.blk(g, 'anod', 0.12, br * 1.9, 0.01, x, y, 0.03, 0.002);
        EK.screws4(g, 0.09, br * 1.7, 0.04, 0.007, 'mach', lv > 2 ? 2 : 1, x, y);
      });
    }
    if (g.hi) {
      const hp = (k) =>
        bez([L / 2, y, z], [L / 2 + 0.12, y, z], [w / 2 - 0.06, y, 0.1], [w / 2 - 0.06, y - 0.1, 0.08], k);
      EK.swap(
        g,
        lv > 1,
        () => g.tube('braid', hp(8), 0.01, 6),
        () => ES.flex(g, hp(16), 0.01, lv),
      );
      EK.extra(g, lv > 1, () => ES.labelPad(g, 'n2', -0.05, y, z + br + 0.016, 0.2, o.cover || 'quiltD'));
      P.label(g, 'n2', -0.05, y, z + br + 0.016, 0.2);
    }
  }
  P.line(
    g,
    [
      [w / 2 - 0.06, 0.05, 0.08],
      [w / 2 - 0.06, h - 0.05, 0.08],
    ],
    0.016,
    'steel',
  );
  EK.extra(g, lv > 1, () => EK.screws4(g, w - 0.06, h - 0.06, 0.03, 0.008, 'mach', lv > 2 ? 2 : 1, 0, h / 2));
}

export function avionics(g, r, w, h, d, o = {}) {
  g.box('darkG', w, h, d - 0.1, 0, h / 2, (d - 0.1) / 2, 0.01);
  const lv = LVF(g, w, h, d);
  for (const s of [-1, 1]) {
    P.ext(g, [s * (w / 2 - 0.02), 0, d - 0.08], [s * (w / 2 - 0.02), h, d - 0.08], 0.045, Z, 'anod');
    g.at(M(T((s * w) / 2, h / 2, (d - 0.1) / 2), RY((s * PI) / 2)), () =>
      relief(g, r, d - 0.12, h - 0.04, 0, 0, 0, 'grey'),
    );
    g.at(M(T(0, h / 2 + (s * h) / 2, (d - 0.1) / 2), RX((-s * PI) / 2)), () =>
      relief(g, r, w - 0.04, d - 0.12, 0, 0, 0, 'grey'),
    );
  }
  const cols = w > 1.0 ? 2 : 1,
    cw = (w - 0.2) / cols;
  for (let i = 0; i < cols; i++) {
    let y = 0.04;
    while (y < h - 0.2) {
      let uh = Math.min(h - 0.04 - y, r.pick([0.2, 0.26, 0.34, 0.45]));
      if (h - 0.04 - y - uh < 0.16) uh = h - 0.04 - y;
      const x = -w / 2 + 0.05 + (i + 0.5) * cw,
        k = r();
      if (k < 0.7)
        g.to(x, y + uh / 2, d - 0.06, () =>
          P.unit(g, cw - 0.01, uh - 0.01, 0.1, {
            r,
            mat: r.pick(['darkG', 'panelS', 'panelS', 'machD', 'panelM']),
            kind: r.pick([0, 0, 1, 2, 2, 3]),
          }),
        );
      else {
        g.box('panelS', cw - 0.01, uh - 0.01, 0.06, x, y + uh / 2, d - 0.08, 0.006);
        if (g.hi) {
          P.label(
            g,
            r.pick(['pwr', 'comm', 'therm', 'data']),
            x,
            y + uh * 0.72,
            d - 0.048,
            Math.min(0.2, cw * 0.5, uh * 0.6),
          );
          const nf = Math.max(4, Math.round(cw / 0.07));
          for (let f = 0; f < nf; f++) {
            const fx = x + ((f - (nf - 1) / 2) * cw * 0.8) / nf;
            EK.swap(
              g,
              lv,
              () => g.box('machD', 0.014, uh * 0.4, 0.035, fx, y + uh * 0.32, d - 0.035, 0),
              (s) =>
                lv > 1
                  ? EK.blk(g, 'machD', 0.014, uh * 0.4, 0.035, fx, y + uh * 0.32, d - 0.05, 0.003, s)
                  : g.box('machD', 0.016, uh * 0.4, 0.045, fx, y + uh * 0.32, d - 0.03, 0),
            );
          }
          EK.extra(g, lv, () => {
            EK.rim(g, 'panelS', cw - 0.01, uh - 0.01, x, y + uh / 2, d - 0.05, 0.016, 0.008);
            if (lv > 1) EK.screws4(g, cw - 0.05, uh - 0.05, d - 0.05, 0.006, 'mach', lv, x, y + uh / 2);
          });
        }
      }
      y += uh;
    }
  }
  EK.extra(g, lv, () => {
    for (const s of [0, 1]) {
      EK.blk(g, 'anod', w - 0.085, 0.03, 0.03, 0, s ? h - 0.015 : 0.015, d - 0.1, 0.003);
      for (const k of [-1, 1]) EK.screw(g, k * (w / 2 - 0.02), s ? h - 0.03 : 0.03, d - 0.0575, 0.007, 'mach', lv);
    }
    if (lv > 1)
      for (const k of [-1, 1])
        for (let y = 0.3; y < h - 0.15; y += 0.3)
          EK.screw(g, k * (w / 2 - 0.02), y, d - 0.0575, 0.005, 'mach', lv > 2 ? 2 : 1);
  });
  P.cables(
    g,
    [
      [w / 2 - 0.1, -0.05, d - 0.1],
      [w / 2 - 0.09, h * 0.5, d - 0.09],
      [w / 2 - 0.1, h + 0.05, d - 0.1],
    ],
    Z,
    { r, n: 6, rad: 0.011, mats: ['cableW', 'braidW', 'cableG', 'cable'] },
  );
}

export function calm(g, r, a0, a1, y0, y1, R, mat = 'blanket') {
  const total = (a1 - a0) * D2R * R,
    n = Math.max(1, Math.round(total / 1.05)),
    span = (a1 - a0) / n,
    H = y1 - y0;
  for (let i = 0; i <= n; i++)
    g.at(wall(a0 + i * span, R, y0), () => {
      g.box('anod', 0.045, H, 0.07, 0, H / 2, 0.03, 0.006);
      if (g.fine) for (let y = 0.15; y < H; y += 0.35) P.bolt(g, 0, y, 0.065, 0.008);
    });
  let kind = r.i(3);
  for (let i = 0; i < n; i++) {
    kind = (kind + 1 + (r() < 0.3 ? 1 : 0)) % 3;
    const s0 = a0 + i * span + 0.45,
      s1 = s0 + span - 0.9,
      W = (s1 - s0) * D2R * R,
      c = (s0 + s1) / 2;
    if (kind === 2) {
      const A = azp(s0 + 0.3, R - 0.01, y0 + 0.05),
        B = azp(s1 - 0.3, R - 0.01, y1 - 0.05),
        C = azp(s1 - 0.3, R - 0.01, y0 + 0.05),
        E = azp(s0 + 0.3, R - 0.01, y1 - 0.05);
      g.beam('steelD', A, B, 0.05, 0.012, azp(c, 1, 0));
      if (r() < 0.5) g.beam('steelD', C, E, 0.05, 0.012, azp(c, 1, 0));
      continue;
    }
    const rows = kind === 0 ? 2 : r() < 0.5 ? 3 : 2,
      cut = rows === 2 ? [0, r.r(0.4, 0.6), 1] : [0, 0.3, 0.68, 1];
    for (let j = 0; j < rows; j++) {
      const ya = y0 + cut[j] * H + 0.015,
        yb = y0 + cut[j + 1] * H - 0.015,
        Hh = yb - ya;
      if (kind === 0) {
        const nu0 = Math.max(2, Math.round(W / 0.26)),
          nv0 = Math.max(1, Math.round(Hh / 0.3)),
          per = g.lod ? 1 : g.mid ? 3 : 5,
          sd = r() * 9;
        const nu = nu0 * per,
          nv = nv0 * per,
          m = r() < 0.5 ? mat : 'blanketQ';
        const dep = (u, v) => {
          const fu = (u * nu0) % 1,
            fv = (v * nv0) % 1;
          const p = Math.sqrt(Math.max(0, Math.sin(fu * PI) * Math.sin(fv * PI)));
          return 0.01 + 0.055 * p + 0.02 * Math.sin(u * PI) * Math.sin(v * PI) + 0.004 * Math.sin(u * 11 + v * 7 + sd);
        };
        const lv = EK.level(g, azp(c, R, (ya + yb) / 2), 0.5) || (EK.farSeen(g, azp(c, R, (ya + yb) / 2), 0.5) ? 1 : 0);
        const bl = (A, B, s) =>
          g.grid(
            m,
            A,
            B,
            (p, q) => {
              const u = p / A,
                v = q / B,
                dd = g.lod ? 0.04 : dep(u, v);
              return [...azp(lerp(s1, s0, u), R - dd, lerp(ya, yb, v)), u * W, v * Hh, 0.7 + dd * 4];
            },
            { ew: W, eh: Hh, seed: s },
          );
        EK.swap(
          g,
          lv,
          () => bl(nu, nv),
          (s) => {
            const k8 = lv > 1 ? 8 : 6;
            bl(nu0 * k8, nv0 * k8, s);
            for (let a = 1; a < nu0; a++)
              for (let b = 1; b < nv0; b++)
                g.at(wall(lerp(s1, s0, a / nu0), R - dep(a / nu0, b / nv0), lerp(ya, yb, b / nv0)), () =>
                  EK.rev(
                    g,
                    'anod',
                    [
                      [0.012, 0],
                      [0.01, 0.006],
                      [0, 0.008],
                    ],
                    8,
                  ),
                );
          },
        );
        if (g.hi)
          for (const aa of [s0 + 0.7, s1 - 0.7])
            for (const y of [ya + 0.05, yb - 0.05])
              g.at(wall(aa, R - 0.035, y), () =>
                EK.swap(
                  g,
                  lv,
                  () => g.c('anod', 'z', 0.02, 0.02, 0, 0, 0, 8, { ch: 0 }),
                  () => {
                    EK.rev(
                      g,
                      'anod',
                      [
                        [0.012, -0.03],
                        [0.012, 0],
                        [0.022, 0.002],
                        [0.022, 0.006],
                        [0.016, 0.01],
                        [0, 0.01],
                      ],
                      10,
                    );
                    EK.prism(g, 'machD', 0.008, 0.01, 0.015, 6);
                  },
                ),
              );
      } else
        g.at(wall(c, R + 0.01, (ya + yb) / 2), () => {
          const pw = W - 0.01;
          g.box('panelM', pw, Hh, 0.03, 0, 0, 0.015, 0.006);
          for (const s of [-1, 1]) {
            g.box('grey', pw, 0.035, 0.03, 0, s * (Hh / 2 - 0.0175), 0.04, 0.005);
            g.box('grey', 0.035, Hh, 0.03, s * (pw / 2 - 0.0175), 0, 0.04, 0.005);
          }
          const nr = Math.max(2, Math.round(pw / 0.2));
          if (j % 2)
            for (let k = 1; k < nr; k++)
              g.box('grey', 0.025, Hh - 0.06, 0.022, -pw / 2 + (k * pw) / nr, 0, 0.04, 0.004);
          else {
            g.beam(
              'grey',
              [-pw / 2 + 0.03, -Hh / 2 + 0.03, 0.04],
              [pw / 2 - 0.03, Hh / 2 - 0.03, 0.04],
              0.022,
              0.025,
              Z,
            );
            g.beam(
              'grey',
              [-pw / 2 + 0.03, Hh / 2 - 0.03, 0.04],
              [pw / 2 - 0.03, -Hh / 2 + 0.03, 0.04],
              0.022,
              0.025,
              Z,
            );
          }
          if (g.hi && r() < 0.6) P.label(g, 'loc' + r.i(8), 0, Hh / 2 - 0.08, 0.056, 0.14);
          const lv = EK.level(g, [0, 0, 0], 0.5);
          EK.extra(g, lv, () => {
            const n2 = Math.max(2, Math.round(pw / 0.3));
            for (let k = 0; k <= n2; k++)
              for (const s of [-1, 1]) {
                const x = lerp(-pw / 2 + 0.018, pw / 2 - 0.018, k / n2);
                lv > 1
                  ? EK.qturn(g, x, s * (Hh / 2 - 0.018), 0.055, 0.008)
                  : EK.screw(g, x, s * (Hh / 2 - 0.018), 0.055, 0.008, 'mach', 1);
              }
          });
        });
    }
  }
}

export function relief(g, r, w, h, x, y, z, mat = 'anod') {
  if (!g.hi || w < 0.25 || h < 0.2) return;
  const t = 0.022,
    e = 0.018;
  const on = EK.farSeen(g, [x, y, z], Math.max(w, h) / 2) && EK.facing(g, [x, y, z], Z, 0);
  const bar = (bw, bh, bx, by) =>
    EK.swap(
      g,
      on,
      () => g.box(mat, bw, bh, e, bx, by, z + e / 2, 0),
      (s) => EK.rib(g, mat, bw * (bw < bh ? 1.3 : 1), bh * (bw < bh ? 1 : 1.3), e * 1.4, bx, by, z, s),
    );
  for (const s of [-1, 1]) {
    bar(w - 0.02, t, x, y + s * (h / 2 - 0.02));
    bar(t, h - 0.06, x + s * (w / 2 - 0.02), y);
  }
  const n = Math.max(1, Math.round(w / 0.3));
  for (let i = 1; i < n; i++) bar(t, h - 0.06, x - w / 2 + (i * w) / n, y);
  if (h > 0.6) bar(w - 0.06, t, x, y);
  const lv = EK.level(g, [x, y, z], Math.max(w, h) / 2),
    z2 = on ? z + e * 0.4 : z;
  if (lv > 1 && !mat.startsWith('web') && EK.facing(g, [x, y, z], Z, 0))
    EK.priv(g, () => {
      const z = z2;
      EK.screws4(g, w - 0.04, h - 0.04, z + e, 0.005, 'mach', lv > 2 ? 2 : 1, x, y);
      for (let i = 1; i < n; i++)
        for (const s of [-1, 1]) EK.screw(g, x - w / 2 + (i * w) / n, y + s * (h / 2 - 0.02), z + e, 0.005, 'mach', 1);
      if (lv > 2)
        for (const s of [-1, 1])
          for (let yy = -h / 2 + 0.25; yy < h / 2 - 0.15; yy += 0.25)
            EK.screw(g, x + s * (w / 2 - 0.02), y + yy, z + e, 0.004, 'mach', 1);
    });
}

export function lashed(g, r, w, h, d, o = {}) {
  const D = Math.min(d, 0.5),
    wall = o.wall || 'panelG',
    E = D * 0.6;
  g.box(wall, w, h, 0.02, 0, h / 2, 0.02, 0.004);
  for (const s of [-1, 1]) {
    g.box(wall, 0.02, h, E, s * (w / 2 - 0.01), h / 2, E / 2, 0.004);
    g.box(wall, w, 0.02, E, 0, h / 2 + s * (h / 2 - 0.01), E / 2, 0.004);
  }
  const two = h > 1.0 || w > 1.3,
    horiz = w > h;
  const cells = !two
    ? [[0, h / 2, w, h]]
    : horiz
      ? [
          [-w / 4, h / 2, w / 2, h],
          [w / 4, h / 2, w / 2, h],
        ]
      : [
          [0, h * 0.27, w, h * 0.54],
          [0, h * 0.77, w, h * 0.46],
        ];
  if (two) horiz ? g.box(wall, 0.02, h, E, 0, h / 2, E / 2, 0.004) : g.box(wall, w, 0.02, E, 0, h * 0.54, E / 2, 0.004);
  const first = o.v ?? r.i(2);
  cells.forEach(([cx, cy, cw, ch], i) => {
    const dark = (i + first) % 2 === 1 && (o.v !== undefined || r() < 0.5),
      bw = cw - 0.1,
      bh = ch - 0.1,
      bd = D - 0.08;
    const nx = bw > 0.7 ? 3 : 2,
      ny = bh > 0.45 ? 2 : 1;
    const straps = Array.from({ length: nx }, (_, k) => ((k - (nx - 1) / 2) * bw) / (nx + 0.3));
    const girth = Array.from({ length: ny }, (_, k) => ((k - (ny - 1) / 2) * bh) / (ny + 0.4));
    const z = 0.04 + bd / 2;
    g.at(M(T(cx, cy, z), RZ(r.r(-0.04, 0.04))), () =>
      P.bag(g, bw, bh, bd, {
        r,
        mat: dark ? 'bagV' : r.pick(['bag', 'bag', 'bagQ']),
        web: 'webC',
        straps,
        girth,
        sw: 0.05,
        back: false,
        slack: dark ? 0.05 : 0.15,
        fill: 1.0,
        rad: 0.1,
        handle: false,
        card: !dark,
        zip: false,
        velcro: false,
        ties: true,
      }),
    );
    if (!g.hi) return;
    const lv = LVF(g, w, h, D),
      tm = dark ? 'webD' : 'webC';
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const a = [cx + sx * (bw / 2 - 0.14), cy + sy * (bh / 2 - 0.12), z + bd * 0.42],
          b = [cx + sx * (cw / 2 - 0.03), cy + sy * (ch / 2 - 0.03), E - 0.02];
        let sd;
        EK.swap(
          g,
          lv,
          () => {
            g.strap(tm, [a, b], 0.035, Z, 0.004);
            sd = g.seed;
            g.box('mach', 0.03, 0.03, 0.03, ...b, 0.005);
          },
          () => {
            ES.tieDown(g, tm, a, b, 0.035, lv, sd);
            g.box('anod', 0.03, 0.03, 0.03, ...b, 0.005);
          },
        );
      }
  });
}

export function bayRack(g, r, w, h, d, o = {}) {
  const D = Math.min(d, 0.55),
    cols = Math.max(1, Math.round(w / 0.5)),
    rows = Math.max(1, Math.round(h / 0.7)),
    cw = w / cols,
    rh = h / rows;
  const cloth = o.cloth || 'cloth',
    web = o.web || 'webT';
  g.box('darkG', w, h, 0.02, 0, h / 2, 0.02, 0);
  for (let i = 0; i <= cols; i++) g.box('anod', 0.015, h, D, -w / 2 + i * cw, h / 2, D / 2, 0);
  for (let j = 0; j <= rows; j++) {
    g.box('anod', w, 0.015, D, 0, j * rh, D / 2, 0);
    g.box('track', w, 0.035, 0.02, 0, j * rh, D + 0.005, 0);
  }
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = -w / 2 + (i + 0.5) * cw,
        y = j * rh,
        open = r() < 0.2,
        fh = rh * (open ? 0.3 : 0.66);
      const n = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < n; k++)
        g.at(M(T(x + ((k - (n - 1) / 2) * (cw - 0.04)) / n, y + rh / 2, D / 2 - 0.02), RZ(r.r(-0.05, 0.05))), () =>
          P.bag(g, (cw - 0.05) / n, rh - 0.08, D - 0.1, {
            r,
            mat: r.pick(o.pal || ['bag', 'bag', 'bagT']),
            web,
            back: false,
            res: 0.08,
            zip: false,
          }),
        );
      const N = g.lod ? 2 : 6,
        M2 = g.lod ? 2 : 5,
        sd = r(),
        lv = EK.level(g, [x, y + rh / 2, D], 0.4) || (EK.farSeen(g, [x, y + rh / 2, D]) ? 1 : 0);
      const fp = (u, v, l = 0) => [
        x + (u - 0.5) * (cw - 0.02),
        y + 0.02 + v * (fh - 0.02) - Math.sin(u * PI) * 0.015 * v,
        D + 0.005 + 0.03 * Math.sin(u * PI) * Math.sin(v * PI * 0.8) + l,
      ];
      if (!lv)
        g.grid(
          cloth,
          N,
          M2,
          (a, b) => {
            const u = a / N,
              v = b / M2;
            return [...fp(u, v), u * cw, v * fh];
          },
          { ew: cw, eh: fh, seed: sd },
        );
      else {
        const two = EK.late(g, [x, y + rh / 2, D]),
          A = lv > 1 ? 14 : 12,
          B = lv > 1 ? 12 : 10,
          U = Array.from({ length: A + 1 }, (_, k) => (k / A) * cw),
          V = Array.from({ length: B + 1 }, (_, k) => (k / B) * fh);
        EK.relief(
          g,
          cloth,
          U,
          V,
          (cu, cv, q) => {
            const u = cu / cw,
              v = cv / fh,
              p = fp(u, v),
              m = Math.sin(u * PI) * Math.sin(v * PI);
            const hold = open
              ? 1
              : sstep(0, 0.06, Math.max(Math.abs(p[0] - x - cw * 0.08) - 0.1, Math.abs(p[1] - y - fh * 0.55) - 0.065));
            const du = Math.min(u, 1 - u) * cw,
              dv = (1 - v) * fh,
              c = Math.hypot(du, dv);
            const cr =
              (Math.sin(Math.atan2(dv, du) * 9 + sd * 20) * Math.exp(-c / 0.3) * 0.008 +
                Math.sin(u * 15 + v * 6 + sd * 20) * 0.006) *
              Math.min(1, m * 2.5) *
              hold;
            q[0] = p[0];
            q[1] = p[1];
            q[2] = p[2];
            q[3] = 0;
            q[4] = 0;
            q[5] = 1;
            const dd = cr * 1.6 + 0.015 * m;
            q[6] = dd > 0 ? dd * hold : dd;
            q[9] = dd;
            q[7] = two ? 1 - 0.25 * (1 - Math.min(1, m * 1.5)) * v + Math.min(0, cr) * 25 : 1;
            q[8] = Math.max(0, -cr) * 30;
          },
          { ew: cw, eh: fh, seed: sd, gain: two ? 3 : 2 },
        );
      }
      if (!g.hi) continue;
      const strip = (u0, v0, u1, v1, wd, l = 0.005) =>
        EK.webbing(
          g,
          EK.sewn(g, web),
          Array.from({ length: 9 }, (_, k) => fp(lerp(u0, u1, k / 8), lerp(v0, v1, k / 8), l)),
          wd,
          Z,
          0.004,
          { lv: lv > 1 ? 2 : 1 },
        );
      EK.swap(
        g,
        lv,
        () => g.box(web, cw - 0.03, 0.03, 0.006, x, y + fh - 0.02, D + 0.03, 0),
        () => {
          const vt = 1 - 0.016 / fh;
          strip(0, vt, 1, vt, 0.03);
          if (lv > 1) for (const u of [0.025, 0.975]) strip(u, 0, u, 1, 0.022, 0.004);
          for (const u of [0.04, 0.96]) {
            const p = fp(u, vt, 0.008);
            EK.rev(
              g,
              'mach',
              [
                [0.011, 0],
                [0.01, 0.003],
                [0.006, 0.003],
                [0.005, 0],
              ],
              10,
              ...p,
            );
            EK.rev(
              g,
              'machD',
              [
                [0.005, 0],
                [0.005, 0.008],
                [0, 0.01],
              ],
              8,
              ...p,
            );
          }
        },
      );
      if (!open) {
        g.at(M(T(x + cw * 0.08, y + fh * 0.55, D + 0.038), RZ(r.r(-0.06, 0.06))), () => {
          P.label(g, P.invKey(r), 0, 0, 0, 0.16);
          g.box('webY', 0.09, 0.025, 0.003, 0.06, 0.03, 0.002, 0);
          EK.extra(g, lv, () => EK.bezel(g, web, 0.16, 0.1, 0, 0, -0.008, 0.01, 0.011));
        });
        for (const s of [-1, 1])
          EK.swap(
            g,
            lv,
            () => g.box('velcro', 0.04, 0.04, 0.01, x + s * cw * 0.32, y + 0.1, D + 0.025, 0),
            () => {
              const p = fp(0.5 + (s * 0.32 * cw) / (cw - 0.02), 0.08 / (fh - 0.02));
              EK.blk(g, 'velcro', 0.04, 0.04, 0.01, x + s * cw * 0.32, y + 0.1, p[2] - 0.004, 0.002);
            },
          );
      }
    }
}
