//
//
import { nrm } from './kit.js';
import { planFrame, buildFrame, schemeFor } from './greatframe.js';
import { sizeSpan, trussSpan, supportOf } from './greatspan.js';

const formFor = (K, len, i) =>
  K.D.viaSpan || K.D.viaForms?.[i] || (len > 28 ? (K.D.second ?? 'haunch') : len > 14 ? 'howe' : 'strut');

/*                                                                                                                  */
export function planViaduct(K, from, to, dir = 1) {
  const { D, G, frozen: Z } = K;
  let list = [],
    end;
  if (Z && dir > 0) {
    list = Z.via.map((z) => [z.s0, z.s1]);
    end = Z.viaEnd;
  } else {
    const depth = (s) => -G(s, 0);
    const minH = D.viaMin ?? 34,
      run = (to - from) * dir;
    let reach = 0;
    while (reach < run - 14 && depth(from + dir * (reach + 2)) > minH) reach += 2;
    if (reach < 40) return null;
    const seq = D.viaSeq || [
      [32, 14],
      [22, 11],
      [17, 9.5],
      [14, 8.5],
      [12, 8],
    ];
    const use = [];
    let used = 0;
    for (const [g, l] of seq) {
      if (used + g + l > reach + 8 && use.length >= 2) break;
      use.push([g, l]);
      used += g + l;
    }
    const tail = 12,
      k = (reach + 8) / (used + tail);
    let prev = from;
    for (const [g, l] of use) {
      const a = prev + dir * g * k,
        b = a + dir * l * k;
      list.push([Math.min(a, b), Math.max(a, b)]);
      prev = b;
    }
    end = prev + dir * tail * k;
  }
  const spans = [];
  let prev = from;
  const add = (a, b, i, x) => {
    const s0 = Math.min(a, b),
      s1 = Math.max(a, b);
    spans.push(makeSpan(K, s0, s1, formFor(K, s1 - s0, i), x));
  };
  list.forEach(([a, b], i) => {
    add(prev, dir > 0 ? a : b, i, { first: i === 0 });
    prev = dir > 0 ? b : a;
  });
  add(prev, end, list.length, { last: true });
  const towers = list.map(([a, b], i) => {
    const L = spans[i],
      R = spans[i + 1];
    //
    const lead = L.z.depth >= R.z.depth ? L : R;
    for (const q of [L, R]) if (q !== lead && q.z.depth && !q.first) fit(K, q, lead.z);
    const t = planPier(K, a, b, 'via' + i, i, lead.z);
    for (const q of [L, R])
      if (q.z.depth && Math.abs(q.z.seat - t.line(t.k1)) < 0.05)
        t.seats[Math.abs(q.s1 - a) < 0.1 ? 0 : t.nb] = t.line(t.k1);
    return t;
  });
  return { towers, spans, end };
}

export function makeSpan(K, s0, s1, form, x = {}) {
  return { s0, s1, kind: form, z: sizeSpan(K, s1 - s0, form, false, x.force || 0), ...x };
}
function fit(K, q, z) {
  if (q.fitted || Math.abs(q.z.depth - z.depth) > 1.2) return;
  const d = z.depth,
    np = Math.max(4, 2 * Math.round(q.z.len / (d * (K.D.panelK ?? 0.95) * 2)));
  Object.assign(q.z, { depth: d, BOT: z.BOT, seat: z.seat, np, pn: q.z.len / np });
  q.fitted = 1;
}

export function planPier(K, s0, s1, tag, i, z) {
  const { D, frameAt, CAP_BOT } = K;
  const lenT = s1 - s0,
    sm = (s0 + s1) / 2,
    F = frameAt(sm),
    heavy = i === 0;
  const rake = D.viaRake ?? 1 / 13;
  const nb = lenT > 12.5 ? 3 : lenT > 7 ? 2 : 1;
  const head = z?.depth ? CAP_BOT - z.seat : 0;
  const t = planFrame(K, {
    F,
    x0: -lenT / 2,
    x1: lenT / 2,
    nb,
    r0: rake,
    r1: rake,
    flare: 0.3,
    wflare: 0,
    u0: D.viaU0 ?? 2.5,
    bat: D.viaBatter ?? 1 / 7.5,
    la: heavy ? 0.4 : 0.37,
    gap: 0.07,
    TS: 0.4,
    tag,
    scheme: schemeFor(K, 2 + (i % 3)),
    head: head > 2.5 ? head : 0,
  });
  return Object.assign(t, { s0, s1, sm, heavy, rake });
}

function supportAt(K, s) {
  for (const t of K.frames) {
    if (Math.abs(t.stations[0] - s) < 0.6) return [t, 0];
    if (Math.abs(t.stations[t.nb] - s) < 0.6) return [t, t.nb];
  }
  return [null, 0];
}

export function buildViaduct(K, V) {
  for (const t of V.towers) buildFrame(K, t, t.opts || { nearK: 0, detK: 0, kind: 'via-base' });
  V.spans.forEach((sp, i) => span(K, sp, i));
  K.W.flex = null;
  K.env = null;
  K.detail = 1;
}

function span(K, sp, i) {
  const len = sp.s1 - sp.s0,
    sm = (sp.s0 + sp.s1) / 2;
  const A = K.C(sp.s0, 0, 0),
    B = K.C(sp.s1, 0, 0),
    H = nrm([B[0] - A[0], 0, B[2] - A[2]]),
    Rt = [-H[2], 0, H[0]];
  const mid = K.C(sm, 0, 0),
    off = ((mid[0] - (A[0] + B[0]) / 2) * Rt[0] + (mid[2] - (A[2] + B[2]) / 2) * Rt[2]) * 0.6;
  const P = (t, l, y) => {
    const f = t / len;
    l += off;
    return [A[0] + (B[0] - A[0]) * f + Rt[0] * l, A[1] + (B[1] - A[1]) * f + y, A[2] + (B[2] - A[2]) * f + Rt[2] * l];
  };
  const near = sp.s0 < K.T0;
  const ends = [supportAt(K, sp.s0), supportAt(K, sp.s1)];
  const sup = ends.map(([t, e], k) => (t ? supportOf(K, t, e, sp.s0, P, k ? len : 0) : null));
  const seated = ends.map(([t, e]) => t && t.seats[e] !== undefined);
  const g = sp.g ?? (sp.z.heavy ? 2.2 : 2.0);
  const ground = Math.max(K.G(sp.s0, 0), K.G(sp.s1, 0));
  const r = trussSpan(K, {
    ...sp.z,
    g,
    P,
    H,
    Rt,
    s0: sp.s0,
    sup,
    seated,
    ground,
    detail: near ? 1 : 0,
    lod: near ? 1 : 0,
    rods: sp.rods,
    even: sp.even,
    struts: sp.struts,
    reach: sp.reach,
    tag: 'vs' + i,
  });
  sp.depth = sp.z.TOP - r.low;
  sp.g = g;
  //
  ends.forEach(([t, e], k) => {
    if (!seated[k]) return;
    if (t.through) {
      const back = e === 0 ? 1 : -1,
        y0 = sp.z.BOT + (P(k ? len : 0, 0, 0)[1] - t.F.o[1]),
        seat = t.seats[e];
      const xf = t.fx(e, seat),
        xm = t.fx(e + back, seat),
        s = t.stations[e];
      K.at('pony' + i + k, s);
      K.env = t.env;
      K.W.flex = [t.F.o[1] - 24, 1 / 25];
      K.detail = 0;
      for (const sd of [-1, 1])
        K.M(
          'bolster',
          t.P(xf - back * 0.8, sup[k].lat(k ? len : 0, sd * g), (y0 + seat) / 2),
          t.P(xm, sup[k].lat(k ? len : 0, sd * g), (y0 + seat) / 2),
          Math.max(0.2, y0 - seat),
          sp.z.cw,
          undefined,
          { creo: 0.3 },
        );
      K.W.flex = null;
      return;
    }
    const back = e === 0 ? 1 : -1,
      y0 = sp.z.BOT + (P(k ? len : 0, 0, 0)[1] - t.F.o[1]),
      seat = t.seats[e];
    const xf = t.fx(e, seat),
      xm = t.fx(e + back, seat),
      xp = xf + back * 1.2,
      s = t.stations[e];
    K.at('pony' + i + k, s);
    K.env = t.env;
    K.W.flex = [t.F.o[1] - 24, 1 / 25];
    K.detail = 0;
    const { M } = K,
      Q = t.P;
    M('cap', Q(xp, -2.9, K.CAP_TOP - K.CAP_D / 2), Q(xp, 2.9, K.CAP_TOP - K.CAP_D / 2), K.CAP_D, 0.4, undefined, {
      open: 3,
    });
    for (const sd of [-1, 1]) {
      const l = sup[k].lat(k ? len : 0, sd * g);
      M(
        'bolster',
        Q(xf - back * 0.8, l, (y0 + seat) / 2),
        Q(xm, l, (y0 + seat) / 2),
        Math.max(0.2, y0 - seat),
        sp.z.cw,
        undefined,
        { creo: 0.3 },
      );
      M(
        'bolster',
        Q(xf - back * 0.4, sd * K.SC, (y0 + seat) / 2),
        Q(xm, sd * K.SC, (y0 + seat) / 2),
        Math.max(0.2, y0 - seat),
        0.4,
        undefined,
        { inner: 1 },
      );
      M(
        'corbel',
        Q(xp - 0.8, sd * K.SC, K.STR_BOT - K.CORB / 2),
        Q(xp + 0.8, sd * K.SC, K.STR_BOT - K.CORB / 2),
        K.CORB,
        K.SCW,
      );
      for (const u of [sd * K.SC, l])
        M('post', Q(xp, u, y0), Q(xp, u, K.CAP_BOT), 0.36, 0.38, t.F.H, { inner: Math.abs(u) < 1 });
      M('strut', Q(xp + back * 0.2, l, y0 + 0.35), Q(xm - back * 0.3, l, K.CAP_BOT - 0.35), 0.2, 0.3, t.F.R, {
        cut0: t.F.H,
        cut1: t.F.H,
      });
      M(
        'strut',
        Q(xm - back * 0.3, l - sd * 0.22, y0 + 0.35),
        Q(xp + back * 0.2, l - sd * 0.22, K.CAP_BOT - 0.35),
        0.2,
        0.3,
        t.F.R,
        { cut0: t.F.H, cut1: t.F.H },
      );
    }
    K.W.flex = null;
  });
}
