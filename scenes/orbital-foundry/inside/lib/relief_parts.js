//
import { cross, qbasis, clamp } from './math.js';
import { BOX, TAPER, ROUND, BALL, PRISM } from './relief_emit.js';
import { SLOT } from './relief_palette.js';

export const REC = { NONE: 0, PLATE: 1, WORKS: 2, YARD: 3, RAD: 4, HOLD: 5, HAB: 6, ARMOR: 7, BARE: 8 };
const SIDES = 51,
  X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  AX = [X, Y, Z];
const mixn = (a, b, t) => a + (b - a) * t;
const v3 = (i, a, j, b, k, c) => {
  const o = [0, 0, 0];
  o[i] = a;
  o[j] = b;
  o[k] = c;
  return o;
};
const hid = (E, m, p, s = 0) => m.hidden(E.out(p), s);
const STRUCT = { berth: 1, other: 1, foundry: 1 };

//
export const pitchFor = (m, span, thick) =>
  m.fixedPitch || Math.round(clamp(m.pitch, 5, Math.max(5, Math.min(span / 2.2, thick * 0.6 + 4))));

//

//
export function truss(E, m, hx, hy, hz) {
  const L = 2 * hy,
    D = 2 * Math.max(hx, hz),
    T = 2 * Math.min(hx, hz);
  const end = clamp(D * 0.5, 2, 12),
    span = L - 2 * end;
  const rich = E.left > 200;
  E.hollow = true;
  let per = rich ? 12 : 7;
  let nb = clamp(Math.round(span / (D * 1.2)), 3, 20);
  if (nb * per + 10 > E.left) {
    per = 7;
    nb = Math.min(nb, Math.floor((E.left - 10) / per));
  }
  if (nb < 3 || L - 2 * end < nb * D * 0.7 || span / nb > D * 2.2) return girder(E, m, hx, hy, hz);
  const c = clamp(T * 0.075, 0.3, 1.4),
    w = c * 0.6;
  const ax = hx - c * 1.3,
    az = hz - c * 1.3,
    bl = span / nb,
    y = (k) => -span / 2 + k * bl;
  for (const s of [-1, 1]) {
    E.put(PRISM, [0, s * (hy - end / 2), 0], [hx, end / 2, hz], null, m.mat, {
      tz: 0.2,
      rec: 0,
      pitch: pitchFor(m, T, T),
    });
    E.box([0, s * (span / 2), 0], [hx * 0.97, c * 0.8, hz * 0.97], m.trim); //
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) E.box([i * ax, 0, j * az], [c, span / 2 + c, c], m.mat);
  const bz = hx >= hz; //
  const P = (u, yy, f) => (bz ? [u * ax, yy, f * az] : [f * ax, yy, u * az]);
  const N = bz ? Z : X;
  for (let k = 0; k < nb; k++) {
    const s = k % 2 ? 1 : -1;
    for (const f of [-1, 1]) {
      E.bar(P(-s, y(k), f), P(s, y(k + 1), f), w, w, m.mat, N);
      if (per > 7) E.bar(P(f, y(k), -s), P(f, y(k + 1), s), w * 0.8, w * 0.8, m.trim, bz ? X : Z);
    }
    if (k === 0) continue;
    const node = -s;
    for (const f of [-1, 1]) {
      E.box(P(0, y(k), f), bz ? [ax, w, w] : [w, w, az], m.mat);
      E.box(P(f, y(k), 0), bz ? [w, w, az] : [ax, w, w], m.mat);
      //
      const g = c * 2.2,
        t = Math.max(0.06, c * 0.22),
        q = P(node, y(k), f);
      const inward = node * (g - c * 1.3);
      if (bz) E.box([q[0] - inward, q[1], f * (hz - t)], [g, g * 1.25, t], m.trim);
      else E.box([f * (hx - t), q[1], q[2] - inward], [t, g * 1.25, g], m.trim);
      if (per > 10) E.box(q, [c * 1.25, c * 1.6, c * 1.25], m.trim);
    }
  }
}

//
export function girder(E, m, hx, hy, hz, kx = 1, kz = 1) {
  const L = 2 * hy,
    mn = Math.min(hx, hz);
  if (E.left < 5 || mn < 0.6) {
    E.box([0, 0, 0], [hx, hy, hz], m.mat, { tx: kx, tz: kz });
    return;
  }
  if (Math.abs(kx - 1) + Math.abs(kz - 1) > 0.06) return taperedGirder(E, m, hx, hy, hz, kx, kz);
  const sw = hx > hz,
    a = sw ? hx : hz,
    b = sw ? hz : hx; //
  const P = (pb, yy, pa) => (sw ? [pa, yy, pb] : [pb, yy, pa]);
  const ft = clamp(a * 0.13, 0.1, 0.9);
  const end = clamp(a * 0.9, 0.6, Math.min(6, L * 0.1)),
    inner = hy - end;
  const I = a / b > 1.3,
    inset = I ? clamp(b * 0.6, 0.25, 3) : clamp(b * 0.14, 0.15, 1.0);
  E.box([0, 0, 0], P(b - inset, hy - 0.02, a - ft * 0.9), m.trim, {
    rec: a > 10 && m.rec ? REC.PLATE : 0,
    pitch: pitchFor(m, 2 * a, 2 * a),
    faces: sw ? 48 : 3,
  });
  if (I || E.left < 8 || L > 60) for (const s of [-1, 1]) E.box(P(0, 0, s * (a - ft / 2)), P(b, hy, ft / 2), m.mat);
  else
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        //
        const c = Math.max(clamp(b * 0.22, 0.2, 1.6), inset * 1.15);
        E.box(P(t * (b - c), 0, s * (a - c)), P(c, hy, c), m.mat);
      }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    E.box([0, s * (hy - end / 2), 0], [hx - 0.01, end / 2 - 0.01, hz - 0.01], m.mat);
    if (L > 24 && a > 1.2 && E.left > 6) {
      //
      const sl = clamp(a * 0.5, 0.6, 2.5);
      for (const f of [-1, 1])
        E.box(P(f * (b - inset), s * (inner - sl), 0), P(inset * (I ? 0.25 : 0.6), sl, a * 0.45), m.mat);
    }
  }
  const n = Math.min(clamp(Math.floor((2 * inner) / clamp(a * 4, 5, 24)), 0, 12), E.left);
  const t = clamp(a * 0.06, 0.08, 0.4);
  for (let k = 1; k <= n; k++)
    E.box([0, -inner + (2 * inner * k) / (n + 1), 0], P(b - inset * 0.12, t, a - ft * 0.5), m.mat);
}

function taperedGirder(E, m, hx, hy, hz, kx, kz) {
  const sw = hx + hx * kx > hz + hz * kz,
    a0 = sw ? hx : hz,
    ka = sw ? kx : kz,
    b0 = sw ? hz : hx,
    kb = sw ? kz : kx;
  const P = (pb, yy, pa) => (sw ? [pa, yy, pb] : [pb, yy, pa]);
  const O = (sa, sb) => (sw ? { tx: sa, tz: sb } : { tx: sb, tz: sa });
  const A = (t) => a0 * mixn(1, ka, t),
    B = (t) => b0 * mixn(1, kb, t),
    Yt = (t) => mixn(-hy, hy, t);
  const a = (A(0) + A(1)) / 2,
    b = (B(0) + B(1)) / 2,
    ft = clamp(a * 0.15, 0.1, 0.9),
    inset = clamp(b * (a / b > 1.2 ? 0.4 : 0.16), 0.12, 2);
  const e = Math.min(0.08, clamp(a, 0.6, 4) / (2 * hy));
  const seg = (t0, t1, offA, ha, hb, mat) => {
    //
    const c0 = P(0, Yt(t0), offA(t0)),
      c1 = P(0, Yt(t1), offA(t1));
    E.bar(c0, c1, hb(t0), ha(t0), mat, P(0, 0, 1), { tx: hb(t1) / hb(t0), tz: ha(t1) / ha(t0) });
  };
  seg(
    e,
    1 - e,
    () => 0,
    (t) => A(t) - ft * 0.8,
    (t) => B(t) - inset,
    m.trim,
  );
  for (const s of [-1, 1])
    seg(
      e * 0.9,
      1 - e * 0.9,
      (t) => s * (A(t) - ft / 2),
      () => ft / 2,
      B,
      m.mat,
    );
  for (const [t0, t1] of [
    [0, e],
    [1 - e, 1],
  ])
    E.box([0, Yt((t0 + t1) / 2), 0], P(B(t0), (2 * hy * e) / 2, A(t0)), m.mat, O(A(t1) / A(t0), B(t1) / B(t0)));
  const n = Math.min(clamp(Math.floor((2 * hy) / clamp(a * 3.5, 5, 16)), 0, 16), E.left),
    th = clamp(a * 0.06, 0.08, 0.4) / (2 * hy);
  for (let k = 1; k <= n; k++) {
    const t = e + ((1 - 2 * e) * k) / (n + 1);
    E.box([0, Yt(t), 0], P(B(t) - inset * 0.15, th * 2 * hy, A(t) - ft * 0.5), m.mat);
  }
}

//
function axisFrame(ax, h) {
  if (ax === 1) return { q: null, h: h.slice() };
  const i0 = (ax + 1) % 3,
    i1 = (ax + 2) % 3;
  return { q: qbasis(AX[i1], AX[ax], AX[i0]), h: [h[i1], h[ax], h[i0]] };
}

//
function faces(E, m, h) {
  let open = 63,
    lit = 0;
  for (let f = 0; f < 6; f++) {
    const n = f >> 1,
      s = f & 1 ? -1 : 1,
      u = (n + 1) % 3,
      v = (n + 2) % 3;
    let c = 0;
    for (const [i, j] of [
      [0, 0],
      [0.6, 0.6],
      [-0.6, 0.6],
      [0.6, -0.6],
      [-0.6, -0.6],
    ])
      if (hid(E, m, v3(n, s * (h[n] + 0.4), u, i * h[u], v, j * h[v]))) c++;
    if (c >= 4 || (c >= 3 && h[u] * h[v] > 400)) open &= ~(1 << f);
  }
  for (const w of m.marks) {
    const p = E.into(w);
    let best = 0,
      bd = 1e9;
    for (let f = 0; f < 6; f++) {
      const n = f >> 1,
        d = Math.abs(p[n] - (f & 1 ? -1 : 1) * h[n]);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    lit |= 1 << best;
  }
  return { open, lit };
}

//
//
function windowRow(E, n, s, a, v, out, a0, v0, count, depth, r) {
  const step = count > 12 ? 3.4 : 3.0,
    L = count * step,
    hv = 0.55;
  const d = Math.max(depth, 0.25);
  E.box(v3(n, s * (out - 0.2), a, a0, v, v0), v3(n, d + 0.2, a, L / 2 + 0.6, v, hv + 0.5), SLOT.BLACK);
  for (let k = 0; k < count; k += 3) {
    const c = Math.min(3, count - k),
      on = r() > 0.2;
    if (!on && k) continue;
    for (let j = 0; j < c; j++)
      E.box(
        v3(n, s * (out + d - 0.1), a, a0 - L / 2 + (k + j + 0.5) * step, v, v0),
        v3(n, 0.2, a, step * 0.36, v, hv),
        SLOT.WIN,
      );
  }
}

export function buildBox(E, m, s) {
  const { h, bevel } = s;
  const [lo, mi, hi] = [0, 1, 2].sort((i, j) => h[i] - h[j]);
  const L = 2 * h[hi],
    W = 2 * h[mi],
    T = 2 * h[lo];
  const cut = clamp(bevel / Math.max(h[lo], 1e-3), 0, 0.5);
  const flat = T * 4 < W,
    long = L > 3.4 * W && L > 10 && W < 44;
  if (
    (!m.zoned && m.style === 'truss') ||
    (!m.zoned && long && m.extra >= 5 && !m.marks.length && m.style !== 'plain')
  ) {
    m.shaped = true;
    const f = axisFrame(hi, h);
    E.frame([0, 0, 0], f.q);
    const [hx, hy, hz] = f.h;
    let open =
      m.style === 'truss' ||
      (m.style !== 'girder' && STRUCT[m.role] && !m.moving && T >= 4 && L > 5 * W && W / T < 2.2 && L > 48 && W < 30);
    if (open && m.style !== 'truss')
      for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) {
        //
        if (
          hid(E, m, [0, t * hy, 0]) ||
          hid(E, m, [hx + 1, t * hy, 0], 1) ||
          hid(E, m, [-hx - 1, t * hy, 0], 1) ||
          hid(E, m, [0, t * hy, hz + 1], 1) ||
          hid(E, m, [0, t * hy, -hz - 1], 1)
        ) {
          open = false;
          break;
        }
      }
    if (open) truss(E, m, hx, hy, hz);
    else girder(E, m, hx, hy, hz);
    E.frame();
    return;
  }
  const P = pitchFor(m, W, Math.max(T, W * 0.25));
  const rec = W >= Math.max(6, P * 0.8) ? m.rec : 0;
  if (m.marks.length && !flat) return litBox(E, m, h, rec ? m.exact || REC.PLATE : 0, m.fixedPitch || Math.min(P, 9));
  if (m.marks.length) {
    E.box([0, 0, 0], h, m.mat);
    return;
  }
  if (flat && W >= 8) return slab(E, m, h, lo, mi, hi, rec, P);
  if (m.extra < 4 || W < 8 || T < 3 || m.style === 'plain') {
    if (cut > 0.12 && !flat) {
      const f = axisFrame(hi, h);
      E.put(PRISM, [0, 0, 0], f.h, f.q, m.mat, { tz: cut, rec: T > 8 ? rec : 0, pitch: P, seed: m.seed });
    } else E.box([0, 0, 0], h, m.mat, { rec, pitch: P, seed: m.seed });
    return;
  }
  block(E, m, h, hi, cut > 0.18 ? cut : 0, rec, P);
}

//
function litBox(E, m, h, rec, P) {
  const F = faces(E, m, h),
    mask = F.open & ~F.lit;
  E.box([0, 0, 0], h, m.mat, { rec: mask ? rec : 0, pitch: P, faces: mask, seed: m.seed });
  if (E.left < 4 || m.style === 'plain' || Math.min(...h) < 2) return;
  const t = clamp(Math.min(...h) * 0.035, 0.15, 0.6);
  for (let f = 0; f < 6; f++) {
    if (!(((F.lit & F.open) >> f) & 1)) continue;
    const n = f >> 1,
      s = f & 1 ? -1 : 1,
      u = (n + 1) % 3,
      v = (n + 2) % 3,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const p of m.marks)
      if (Math.abs(p[n] - s * h[n]) < 3.5)
        for (const i of [u, v]) {
          lo[i] = Math.min(lo[i], p[i]);
          hi[i] = Math.max(hi[i], p[i]);
        }
    for (const [a, b] of [
      [u, v],
      [v, u],
    ])
      for (const e of [-1, 1]) {
        const gap = h[a] - (e > 0 ? hi[a] : -lo[a]);
        if (!(gap > 2.2) || gap > h[a] * 2) continue;
        const w = Math.min((gap - 1.6) / 2, clamp(h[a] * 0.07, 0.3, 1.0));
        E.box(v3(n, s * h[n], a, e * (h[a] - w), b, 0), v3(n, a === u ? t : t * 0.8, a, w, b, h[b]), m.mat);
      }
  }
}

function block(E, m, h, hi, cut, rec, P) {
  const f = axisFrame(hi, h);
  E.frame([0, 0, 0], f.q);
  const [hx, hy, hz] = f.h,
    H = f.h,
    T = 2 * Math.min(hx, hz);
  const F = faces(E, m, H);
  const up = E.dirIn(m.up).map(Math.abs),
    vert = up.indexOf(Math.max(...up));
  const d = clamp(T * 0.018, 0.15, 0.9);
  m.shaped = true;
  const core = m.zoned ? H.slice() : [hx - d, hy - d * 0.6, hz - d]; //
  const mask = F.open & (cut ? SIDES : 63);
  const R = mask ? rec : 0;
  if (cut) E.put(PRISM, [0, 0, 0], core, null, m.mat, { tz: cut, rec: R, pitch: P, faces: mask, seed: m.seed });
  else E.box([0, 0, 0], core, m.mat, { rec: R, pitch: P, faces: mask, seed: m.seed });
  //
  const bay = clamp(Math.round(P / 2) * 2 * (T > 40 ? 1.5 : 1), 8, 30);
  const nb = clamp(Math.round((2 * hy) / bay), 1, 10),
    bl = (2 * hy) / nb;
  const rw = clamp(bay * 0.025, 0.15, 0.5);
  const ringAt = (yy, t, mat) =>
    cut
      ? E.put(PRISM, [0, yy, 0], [hx, t, hz], null, mat, { tz: cut })
      : E.box([0, yy, 0], [hx - 0.02, t, hz - 0.02], mat);
  if (!cut) {
    const c = clamp(T * 0.03, 0.25, 1.2);
    for (const i of [-1, 1]) for (const j of [-1, 1]) E.box([i * (hx - c), 0, j * (hz - c)], [c, hy, c], m.mat);
  }
  ringAt(-hy + rw * 1.2 + 0.01, rw * 1.2, m.mat);
  ringAt(hy - rw * 1.2 - 0.01, rw * 1.2, m.mat);
  for (let k = 1; k < nb; k++) ringAt(-hy + k * bl, rw, m.mat);
  //
  if (m.win && T >= 8 && E.left > 14) {
    const cand = [0, 1, 2, 3, 4, 5].filter((q) => q >> 1 !== vert && (F.open >> q) & 1 && (!cut || q >> 1 !== 1));
    const rows = m.role === 'habitat' ? clamp(Math.floor(H[vert] / 8), 1, 3) : 1;
    const vv = (m.r() * 0.6 - 0.1) * H[vert] * (1 - cut);
    const cnt = clamp(
      Math.floor((Math.min(...[0, 1, 2].filter((i) => i !== vert).map((i) => H[i])) * 1.2) / 3.2),
      3,
      9,
    );
    const budgetFaces = m.role === 'habitat' ? 4 : 2;
    const off = m.r();
    //
    const ax0 = cand.length ? cand[Math.floor(off * cand.length)] >> 1 : 0;
    cand.sort((p, q) => (q >> 1 === ax0) - (p >> 1 === ax0));
    const depth = R ? d + clamp(P * 0.04, 0.3, 0.9) : d;
    for (const q of cand.slice(0, budgetFaces)) {
      const n = q >> 1,
        s = q & 1 ? -1 : 1,
        a = 3 - n - vert,
        room = H[a] * (cut && a !== 1 ? 1 - cut : 1) - cnt * 1.6 - 1.5;
      if (room < 0 || H[vert] * (1 - cut) < vv + 2) continue;
      const a0 = (off - 0.5) * room;
      for (let r = 0; r < rows && E.left > cnt; r++)
        windowRow(E, n, s, a, vert, core[n], a0, vv - r * 4.2, cnt, depth, m.r);
    }
  }
  if (!R || m.moving) {
    //
    for (let q = 0; q < 6 && E.left > 3; q++) {
      const n = q >> 1,
        s = q & 1 ? -1 : 1;
      if (!((F.open >> q) & 1) || (cut && n === 1)) continue;
      const u = n === 1 ? 0 : 1,
        v = 3 - n - u;
      const hu = core[u] * (cut && u !== 1 ? 1 - cut : 1) * 0.86,
        hv = core[v] * (cut && v !== 1 ? 1 - cut : 1) * 0.8;
      if (hv < 1.5 || hu < 2) continue;
      panels(
        E,
        m,
        n,
        s,
        u,
        v,
        core[n],
        hu,
        hv,
        d * 0.8,
        Math.min(n === 1 || q >> 1 === (core[0] < core[2] ? 0 : 2) ? 8 : 4, E.left),
      );
    }
  } else {
    //
    if (STRUCT[m.role] && hy > 14 && E.left > 8 && m.r() < 0.5) {
      const n = hx < hz ? 0 : 2,
        v = 2 - n,
        s = m.r() < 0.5 ? -1 : 1;
      if ((F.open >> (2 * n + (s < 0 ? 1 : 0))) & 1) {
        const o = (m.r() < 0.5 ? -1 : 1) * core[v] * 0.45,
          pr = clamp(T * 0.02, 0.3, 0.7),
          top = core[n] + d;
        for (const k of [-1, 1])
          E.put(ROUND, v3(n, s * (top + pr * 0.5), 1, 0, v, o + k * pr * 1.3), [pr, hy - 2, pr], null, m.trim);
        E.box(v3(n, s * top, 1, 0, v, o), v3(n, 0.5, 1, hy - 1.5, v, pr * 3), SLOT.DARK);
        for (let k = 0; k <= nb; k++)
          E.box(
            v3(n, s * top, 1, clamp(-hy + k * bl + 2.5, -hy + 2.5, hy - 2.5), v, o),
            v3(n, pr * 1.7, 1, 0.3, v, pr * 2.6),
            m.mat,
          );
      }
    }
  }
  E.frame();
}

//
function panels(E, m, n, s, u, v, out, hu, hv, d, max) {
  const gap = clamp(Math.min(hu, hv) * 0.03, 0.08, 0.3);
  const courses = hv > 5 && max >= 4 ? 2 : 1,
    per = Math.max(1, Math.min(4, Math.floor(max / courses), Math.round((hu / Math.max(hv, 4)) * courses * 0.8) + 1));
  for (let c = 0; c < courses; c++) {
    const v0 = -hv + (2 * hv * c) / courses,
      v1 = v0 + (2 * hv) / courses;
    let u0 = -hu;
    for (let k = 0; k < per; k++) {
      const u1 = k === per - 1 ? hu : -hu + (2 * hu * (k + 1 + (m.r() - 0.5) * 0.5)) / per;
      const t = d * (0.5 + 0.5 * m.r());
      E.box(
        v3(n, s * (out + t / 2), u, (u0 + u1) / 2, v, (v0 + v1) / 2),
        v3(n, t / 2, u, (u1 - u0) / 2 - gap, v, (v1 - v0) / 2 - gap),
        m.r() < 0.2 ? m.trim : m.mat,
      );
      u0 = u1;
    }
  }
}

function slab(E, m, h, lo, mi, hi, rec, P) {
  const mk = (l, mm, x) => v3(lo, l, mi, mm, hi, x);
  const F = faces(E, m, h),
    mask = F.open & (3 << (2 * lo)),
    T = h[lo];
  const o = { rec: mask ? rec : 0, pitch: P, faces: mask, seed: m.seed };
  if (E.left < 6 || h[mi] < 6 || m.style === 'plain') {
    E.box([0, 0, 0], h, m.mat, o);
    return;
  }
  const edge = clamp(h[mi] * 0.02, 0.2, 1.2),
    d = Math.min(T * 0.35, 0.6);
  m.shaped = true;
  E.box([0, 0, 0], m.zoned ? h : mk(T - d, h[mi] - 0.04, h[hi] - 0.04), m.mat, o);
  for (const s of [-1, 1]) {
    E.box(mk(0, s * (h[mi] - edge), 0), mk(T, edge, h[hi]), m.mat);
    E.box(mk(0, 0, s * (h[hi] - edge)), mk(T - 0.01, h[mi] - 2 * edge + 0.01, edge), m.mat);
  }
  const span = 2 * (h[hi] - 2 * edge),
    n = Math.min(clamp(Math.round(span / clamp(P * 1.5, 8, 30)), 1, 12), E.left + 1);
  for (let k = 1; k < n; k++)
    E.box(mk(0, 0, -span / 2 + (span * k) / n), mk(T, h[mi] - 2 * edge + 0.01, edge * 0.45), m.mat);
  if (h[mi] > 20 && E.left > 2)
    for (const s of [-1, 1]) E.box(mk(0, (s * h[mi]) / 3, 0), mk(T - 0.03, edge * 0.4, span / 2), m.mat);
}

//
function taperPiece(E, c, q, hx, hy, hz, tx, tz, cut, mat, o) {
  if (cut > 0.02) E.put(PRISM, c, [hx, hy, hz], q, mat, { ...o, tx: Math.sqrt(tx * tz), tz: clamp(cut, 0.05, 0.95) });
  else E.put(Math.abs(tx - 1) + Math.abs(tz - 1) < 1e-4 ? BOX : TAPER, c, [hx, hy, hz], q, mat, { ...o, tx, tz });
}
export function buildFrustum(E, m, s) {
  const { h, tx, tz, cut } = s,
    [hx, hy, hz] = h,
    T = 2 * Math.min(hx, hz);
  const steep = Math.max(hx * Math.abs(1 - tx), hz * Math.abs(1 - tz)) / (2 * hy) > 1;
  const o = { rec: T >= 6 && hy > 4 && !steep ? m.rec : 0, pitch: pitchFor(m, T, T), seed: m.seed, faces: SIDES };
  const asp = Math.abs(Math.log(tx / tz)),
    n = cut > 0.02 ? clamp(Math.ceil(asp / 0.1), 1, Math.max(1, Math.min(6, E.left))) : 1;
  const W = (t) => [hx * mixn(1, tx, t), hz * mixn(1, tz, t)];
  E.body = n;
  for (let k = 0; k < n; k++) {
    const A = W(k / n),
      B = W((k + 1) / n),
      a = B[0] / A[0],
      b = B[1] / A[1],
      e = cut > 0.02 ? Math.pow(a / b, 0.25) : 1;
    taperPiece(E, [0, -hy + ((2 * k + 1) * hy) / n, 0], null, A[0] * e, hy / n, A[1] / e, a, b, cut, m.mat, o);
  }
  if (E.left < 2 || hy < 8 || T < 6 || m.style === 'plain' || m.marks.length) return;
  const ry = clamp(T * 0.02, 0.2, 0.8),
    g = clamp(T * 0.015, 0.15, 0.7);
  const nb = Math.min(E.left - 1, clamp(Math.round(hy / 12), 1, 6));
  for (let k = 0; k <= nb; k++) {
    const yy = clamp(-hy + (2 * hy * k) / nb, -hy + ry, hy - ry),
      A = W((yy - ry + hy) / (2 * hy)),
      B = W((yy + ry + hy) / (2 * hy));
    if (Math.min(...A, ...B) < 1.5) continue;
    taperPiece(
      E,
      [0, yy, 0],
      null,
      A[0] + g,
      ry,
      A[1] + g,
      B[0] / A[0],
      B[1] / A[1],
      cut,
      k === 0 || k === nb ? m.trim : m.mat,
      {},
    );
  }
}

//
export function buildCyl(E, m, s) {
  const { L, kz } = s,
    R = Math.max(s.r0, s.r1),
    hy = L / 2;
  const r0 = Math.max(s.r0, 0.03 * R),
    r1 = Math.max(s.r1, 0.03 * R);
  const slope = Math.abs(r1 - r0) / L,
    at = (yy) => mixn(r0, r1, (yy + hy) / L);
  const P = pitchFor(m, 2 * R, 2 * R);
  let rec = R > 5 && L > P * 0.9 && slope < 0.8 && !m.marks.length ? m.rec : 0;
  if (s.sides === 4 || s.sides === 8) {
    //
    const rec8 = rec && r0 > 5 ? rec : 0;
    if (s.sides === 4) {
      const k = 0.715;
      E.put(PRISM, [0, 0, 0], [r0 * k, hy, r0 * kz * k], [0, 0.38268, 0, 0.92388], m.mat, {
        tx: r1 / r0,
        tz: 0.06,
        rec: rec8,
        pitch: P,
        seed: m.seed,
      });
      return;
    }
    E.put(PRISM, [0, 0, 0], [r0 * 0.96, hy, r0 * kz * 0.96], null, m.mat, {
      tx: r1 / r0,
      tz: 0.586,
      rec: rec8,
      pitch: P,
      seed: m.seed,
    });
    return;
  }
  if (rec === REC.YARD || rec === REC.WORKS) rec = REC.PLATE;
  const o = { rec, pitch: P, seed: m.seed };
  const small = m.role === 'craft' || R < 2.5;
  if (m.extra < 2 || R < 0.8 || L < 1.2 || m.style === 'plain' || slope > 1) {
    E.put(ROUND, [0, 0, 0], [r0, hy, r0 * kz], null, m.mat, { tx: r1 / r0, ...o });
    return;
  }
  const g = m.marks.length || small ? clamp(R * 0.02, 0.04, 0.3) : clamp(R * 0.025, 0.06, 0.7);
  const C = (yy, hh, grow, mat, oo) => {
    let a = Math.max(0.02, at(yy - hh) - g + grow),
      b = Math.max(0.02, at(yy + hh) - g + grow);
    E.put(ROUND, [0, yy, 0], [a, hh, a * kz], null, mat, { tx: b / a, ...oo });
  };
  const capOn = (sg) => {
    const e = (sg < 0 ? r0 : r1) - g;
    if (e < 3 || E.left < 1 || L < R * 0.4) return;
    if (hid(E, m, [0, sg * (hy + 0.3), 0])) return;
    //
    const t = clamp(e * 0.025, 0.05, Math.min(0.4, L * 0.04)),
      rr = e * 0.45;
    E.put(
      ROUND,
      [0, sg * (hy + t * 0.5), 0],
      [rr * (sg < 0 ? 0.92 : 1), t, rr * kz * (sg < 0 ? 0.92 : 1)],
      null,
      m.trim,
      { tx: sg < 0 ? 1 / 0.92 : 0.92 },
    );
  };
  m.shaped = true;
  C(0, hy, m.zoned ? g : 0, m.mat, o);
  if (L < R * 1.5) {
    //
    if (L > 2.5) {
      C(0, clamp(hy * 0.18, 0.1, 1.2), g, m.trim);
      if (!small && L > 6) for (const sg of [-1, 1]) C(sg * (hy - 0.4), 0.35, g * 0.8, m.mat);
    } else C(0, hy * 0.3, g, m.mat);
    if (!small && m.role !== 'other') for (const sg of [-1, 1]) capOn(sg);
    return;
  }
  const long = L > 10 * R;
  const w = long ? clamp(R * 0.35, 0.12, 1.5) : clamp(R * 0.05, 0.12, 1.2);
  for (const sg of [-1, 1])
    if ((sg < 0 ? r0 : r1) > R * 0.55) {
      //
      C(sg * (hy - w * 1.02), w, g, m.trim);
      if (!small && R > 5 && R < 15) C(sg * (hy - w * 2.6), w * 0.45, g * 0.6, m.mat);
    }
  if (!small) for (const sg of [-1, 1]) capOn(sg);
  const sp = long ? clamp(R * 9, 6, 32) : clamp(R * 1.3, 6, 24);
  const n = Math.min(Math.floor((L - 4 * w) / sp), R > 15 ? 5 : 12, Math.max(0, Math.floor(E.left * 0.7)));
  for (let k = 1; k < n; k++) {
    const yy = -hy + (L * k) / n,
      major = n > 4 && k === n >> 1;
    C(yy, major ? w * 1.4 : w * 0.5, major ? g : g * 0.75, major ? m.trim : m.mat);
  }
  if (m.win && m.moving && R > 3 && L > 20 && !m.marks.length) {
    //
    const sides = 2,
      k = Math.min(16, Math.floor(L / 8));
    for (let i = 0; i < sides; i++)
      for (let j = 0; j < k && E.left > 0; j++) {
        const a = i * Math.PI + 0.4,
          yy = mixn(-hy, hy, 0.2 + (0.6 * (j + 0.5)) / k),
          rr = at(yy) - g;
        if (j % 4 !== 3)
          E.put(
            BOX,
            [Math.cos(a) * rr, yy, Math.sin(a) * rr * kz],
            [0.15 + g, 0.9, 0.45],
            qbasis([Math.cos(a), 0, Math.sin(a)], Y, [-Math.sin(a), 0, Math.cos(a)]),
            SLOT.WIN,
          );
      }
  }
  //
  if (
    (m.role === 'foundry' || m.role === 'berth' || m.role === 'habitat') &&
    R > 3 &&
    L > 40 &&
    slope < 0.06 &&
    E.left > 10 &&
    !m.marks.length &&
    m.r() < (long ? 0.8 : 0.5)
  ) {
    const pr = clamp(R * 0.06, 0.25, 0.9),
      a = (Math.floor(m.r() * 8) * Math.PI) / 4 + 0.3,
      ca = Math.cos(a),
      sa = Math.sin(a),
      lift = g + (rec && !m.moving ? 0.4 : 0);
    const twins = R > 10 ? [-1.4, 1.4] : [0];
    const p = (yy, hgt, off) => [ca * (at(yy) + hgt) - sa * off, yy, sa * (at(yy) * kz + hgt) + ca * off];
    const ya = -hy + Math.max(4, L * 0.06),
      yb = -ya;
    for (const t of twins) {
      const off = t * pr,
        H = lift + pr;
      E.bar(p(ya, H, off), p(yb, H, off), pr, pr, m.trim, [ca, 0, sa], { round: 1 });
      for (const sg of [-1, 1]) {
        const c = p(sg < 0 ? ya : yb, H, off);
        E.ball(c, [pr, pr, pr], m.trim);
        E.bar(c, p(c[1], -g - 0.3, off), pr, pr, m.trim, Y, { round: 1 });
      }
    }
    const ns = Math.min(E.left, clamp(Math.round((yb - ya) / 12), 2, 10)),
      q = qbasis([ca, 0, sa], Y, [-sa, 0, ca]);
    for (let k = 0; k < ns; k++) {
      const yy = mixn(ya, yb, (k + 0.5) / ns);
      E.put(BOX, p(yy, 0, 0), [lift + pr * 1.2, pr * 0.5, pr * (twins.length > 1 ? 2.6 : 1.2)], q, m.mat);
    }
  }
}

//
export function buildBall(E, m, s) {
  const h = s.h,
    ord = [0, 1, 2].sort((i, j) => h[i] - h[j]),
    R = h[ord[1]];
  E.put(BALL, [0, 0, 0], h, null, m.mat);
  if (R < 5 || m.extra < 1 || m.style === 'plain' || m.marks.length || h[ord[2]] > 2.2 * h[ord[0]]) return;
  const same = (i, j) => Math.abs(h[i] - h[j]) < 0.02 * R;
  const axis = same(0, 2) ? 1 : same(1, 2) ? 0 : same(0, 1) ? 2 : ord[2];
  if (!same(...[0, 1, 2].filter((i) => i !== axis))) return;
  const f = axisFrame(axis, h),
    [hx, hy] = f.h;
  E.frame([0, 0, 0], f.q);
  const g = clamp(R * 0.02, 0.1, 0.7),
    w = clamp(hy * 0.035, 0.15, 1.2);
  const kAt = (yy) => Math.sqrt(Math.max(0.02, 1 - (yy / hy) ** 2));
  const band = (t, ww, gg, mat) => {
    const yy = t * hy,
      a = t ? hx * kAt(yy - ww) + gg : hx + gg,
      b = t ? hx * kAt(yy + ww) + gg : a;
    E.put(ROUND, [0, yy, 0], [a, ww, a], null, mat, { tx: b / a });
  };
  band(0, w, g, m.trim);
  if (R > 10 && E.left >= 4) {
    band((w * 2.6) / hy, w * 0.35, g * 0.7, m.trim);
    band((-w * 2.6) / hy, w * 0.35, g * 0.7, m.trim);
    for (const sg of [-1, 1]) {
      //
      if (hid(E, m, [0, sg * (hy + 0.5), 0])) continue;
      const rr = hx * 0.2,
        t = hy * 0.025;
      E.put(ROUND, [0, sg * (hy * 0.99), 0], sg < 0 ? [rr * 0.85, t, rr * 0.85] : [rr, t, rr], null, m.trim, {
        tx: sg < 0 ? 1 / 0.85 : 0.85,
      });
    }
  }
  E.frame();
}

//
export function torusCount(s, cap) {
  const A = Math.min(360, s.arc) / 360,
    want = s.tr > 4 ? 48 : s.tr > 1.5 ? 24 : 22;
  return Math.max(Math.ceil(22 * A), Math.min(cap, Math.ceil(want * A)));
}
export function buildTorus(E, m, s) {
  const { R, tr, ty, N } = s,
    full = s.arc >= 359.5,
    A = (Math.min(360, s.arc) * Math.PI) / 180,
    da = A / N;
  const thick = Math.min(tr, ty),
    chord = R * Math.sin(da / 2),
    rm = R * Math.cos(da / 2),
    big = thick >= 3.5;
  const hab = m.role === 'habitat',
    kind = big && (hab || Math.max(tr, ty) / thick > 1.25) ? PRISM : ROUND;
  const k = kind === PRISM ? 0.95 : 1,
    cut = 0.55,
    hx = tr * k,
    hz = ty * k;
  const P = clamp(Math.round(thick * 1.2), 6, 12);
  let rec = big ? m.rec : 0;
  if (rec === REC.YARD || rec === REC.HAB) rec = REC.PLATE;
  if (thick < 5) rec = 0;
  //
  const o = {
    seed: m.seed,
    rec,
    pitch: m.fixedPitch || P,
    tz: kind === PRISM ? cut : 1,
    faces: rec && hab ? SIDES & ~1 : SIDES,
  };
  const body = [];
  for (let i = 0; i < N; i++) {
    const a = (i + 0.5) * da,
      ca = Math.cos(a),
      sa = Math.sin(a),
      t = [-sa, 0, ca],
      n = [ca, 0, sa],
      q = qbasis(n, t, cross(n, t)),
      c = [ca * rm, 0, sa * rm];
    const ext = Math.max(tr, ty) * Math.tan(da / 2) + 0.02;
    const e0 = !full && i === 0 ? 0 : ext,
      e1 = !full && i === N - 1 ? 0 : ext,
      sh = (e1 - e0) / 2;
    E.put(kind, [c[0] + t[0] * sh, 0, c[2] + t[2] * sh], [hx, chord + (e0 + e1) / 2, hz], q, m.mat, o);
    body.push({ c, q, n, t });
  }
  E.body = N;
  if (!big || m.extra < 2 || m.style === 'plain') return;
  const mods = full ? (N % 8 === 0 ? 8 : N % 6 === 0 ? 12 : 4) : Math.max(1, Math.round((A * R) / 50));
  const per = Math.max(1, Math.round(N / mods));
  const at = (b, r, t, z) => [b.c[0] + b.n[0] * r + b.t[0] * t, -z, b.c[2] + b.n[2] * r + b.t[2] * t];
  const g = clamp(thick * 0.05, 0.2, 0.8),
    w = clamp(thick * 0.12, 0.4, 1.5);
  //
  for (let i = 0; i <= N; i += per) {
    if (full && i === N) break;
    const a = i * da,
      aa = full ? a : clamp(a, (w * 2) / R, A - (w * 2) / R),
      n = [Math.cos(aa), 0, Math.sin(aa)],
      t = [-n[2], 0, n[0]],
      q = qbasis(n, t, cross(n, t));
    const c = [n[0] * R, 0, n[2] * R];
    E.put(kind, c, [hx + g, w, hz + g], q, m.trim, { tz: kind === PRISM ? cut : 1 });
    if (E.left > 40 && thick < 12)
      E.put(kind, c, [hx + g * 0.5, w * 2, hz + g * 0.5], q, m.mat, { tz: kind === PRISM ? cut : 1 });
  }
  if (m.moving && thick >= 5 && E.left > N * 2) {
    //
    const rail = clamp(thick * 0.12, 0.3, 1.2);
    for (const b of body)
      E.put(
        ROUND,
        at(b, -(hx + rail * 0.3), 0, 0),
        [rail, chord * ((R - hx) / R) + rail * 0.2, rail * 1.6],
        b.q,
        m.trim,
        { seed: m.seed },
      );
  }
  if (!hab || !m.win || m.marks.length > 6 || thick < 5) return;
  //
  const flank = hz * (kind === PRISM ? 1 - cut : 0.3),
    rows = flank > 6 ? [-2.6, 2.6] : [0],
    sink = kind === ROUND ? 0.5 : 0;
  const each = clamp(Math.round((2 * chord) / 3.6), 1, 8),
    st = (2 * chord) / each;
  const cost = N * rows.length * each;
  const group = cost * 1.3 > E.left ? Math.ceil((cost * 1.3) / Math.max(1, E.left)) : 1;
  for (let i = 0; i < N; i++) {
    const b = body[i],
      mod = Math.floor(i / per),
      edge = i % per === 0 || i % per === per - 1;
    if ((edge && per > 2) || m.hidden(at(b, hx + 0.5, 0, 0), 1)) continue;
    E.put(BOX, at(b, hx - sink, 0, 0), [0.12 + sink, chord * 1.08, (rows.length > 1 ? 2.6 : 0) + 1.0], b.q, SLOT.BLACK);
    for (const z of rows)
      for (let j = 0; j < each; j += group) {
        const c = Math.min(group, each - j),
          ph = (i * each + j) >> 1;
        if ((ph * 7 + mod * 3 + (z > 0 ? 1 : 0)) % 5 === 0) continue;
        E.put(BOX, at(b, hx + 0.1, -chord + (j + c / 2) * st, z), [0.12, st * c * 0.36, 0.5], b.q, SLOT.WIN);
      }
    if (E.left > N && mod % 2 === 0 && i % 2)
      for (const sg of [-1, 1])
        if (!m.hidden(at(b, 0, 0, sg * (hz + 0.5)), 1))
          E.put(BOX, at(b, 0, 0, sg * hz), [0.6, Math.min(chord * 0.7, 4), 0.5], b.q, SLOT.WIN);
  }
}
