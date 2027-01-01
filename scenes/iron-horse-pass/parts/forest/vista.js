//
//
//
import { clamp, sat, mix, ss, vn, fbm, Field } from './snoise.js';

const ASPECT = 16 / 9;
export const wrapA = (a) => {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
};

export function camera(k) {
  let f = [k.q[0] - k.p[0], k.q[1] - k.p[1], k.q[2] - k.p[2]];
  const l = Math.hypot(...f) || 1;
  f = f.map((v) => v / l);
  const hl = Math.hypot(f[0], f[2]) || 1e-6,
    r = [-f[2] / hl, 0, f[0] / hl],
    u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
  const th = Math.tan((k.fov * Math.PI) / 360);
  const c = { ...k, f, r, u, th, tw: th * ASPECT, az: Math.atan2(f[2], f[0]), pitch: Math.asin(clamp(f[1], -1, 1)) };
  //
  c.proj = (x, y, z) => {
    const a = x - k.p[0],
      b = y - k.p[1],
      d = z - k.p[2],
      w = a * f[0] + b * f[1] + d * f[2];
    return w < 0.5 ? null : { x: (a * r[0] + d * r[2]) / w / c.tw, y: (a * u[0] + b * u[1] + d * u[2]) / w / th, w };
  };
  //
  c.yAt = (x, z, v) => {
    const d = ((x - k.p[0]) * f[0] + (z - k.p[2]) * f[2]) / hl;
    return k.p[1] + d * Math.tan(c.pitch + Math.atan(v * th));
  };
  c.colAz = (s) => c.az + Math.atan(s * c.tw);
  return c;
}
export const keyAt = (sh, u) => sh.keys[clamp(Math.round(u * (sh.keys.length - 1)), 0, sh.keys.length - 1)];

function readPeaks(L, T) {
  return (L.PEAKS || [])
    .filter((p) => p && p.base)
    .map((p, i) => {
      const x = p.base[0],
        z = p.base[2] ?? p.base[1],
        rad = p.radius || 2000;
      //
      let best = -1e9,
        bx = x,
        bz = z,
        r = Math.min(900, rad * 0.3);
      for (let j = -4; j <= 4; j++)
        for (let i2 = -4; i2 <= 4; i2++) {
          const h = T.heightAt(x + (i2 * r) / 4, z + (j * r) / 4);
          if (h > best) {
            best = h;
            bx = x + (i2 * r) / 4;
            bz = z + (j * r) / 4;
          }
        }
      const y = p.summit_y ?? p.base[1];
      return {
        name: p.name || '',
        i,
        major: p.lead ?? i < 2,
        x: bx,
        z: bz,
        y: isFinite(y) && best < y - 400 ? y : best,
        rad,
      };
    });
}

//
function classify(L, shots) {
  const front = L.trainFrontS || ((t) => -130 + 7 * t),
    tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26;
  const info = shots.map((sh) => {
    const c = camera(keyAt(sh, 0.55)),
      f = front(c.t),
      e = L.trackAt(f - 8, 0, 2.5),
      g = c.proj(...e);
    const de = Math.hypot(e[0] - c.p[0], e[2] - c.p[2]);
    const moved = Math.hypot(sh.keys[0].p[0] - sh.keys.at(-1).p[0], sh.keys[0].p[2] - sh.keys.at(-1).p[2]) > 3;
    const tg = L.trackTangent(f - 8),
      along = Math.abs(((e[0] - c.p[0]) * tg[0] + (e[2] - c.p[2]) * tg[2]) / (de * (Math.hypot(tg[0], tg[2]) || 1)));
    //
    const wide =
      de > 16 &&
      !!g &&
      Math.abs(g.x) < 1.1 &&
      Math.abs(g.y) < 1.2 &&
      c.pitch > -0.6 &&
      (de > 40 || (along < 0.93 && c.p[1] > e[1] - 8));
    return { sh, c, f, e, de, moved, g, wide, frame: false, main: false, open: false };
  });
  //
  const fixed = shots.length === 7 && [4.5, 21, 25.5].every((t, i) => Math.abs(shots[[1, 5, 6][i]].t0 - t) < 0.05);
  if (fixed) {
    for (const i of [0, 5, 6]) {
      const S = info[i];
      if (S.g && S.de > 15) S.main = S.wide = true;
    }
    for (const i of [0, 5]) info[i].frame = info[i].main && info[i].c.pitch + Math.atan(info[i].c.th) > 0.1;
    info[5].open = info[5].frame; //
    return info;
  }
  const wide = info.filter((s) => s.wide && s.de > 35);
  if (wide[0]) wide[0].frame = wide[0].main = true;
  //
  const over = (s) => Math.min(tB + 20, s.f) - Math.max(tA, s.f - 60);
  const rest = wide
    .slice(1, wide.length > 2 ? -1 : undefined)
    .filter((s) => over(s) > 0)
    .sort((a, b) => over(b) - over(a));
  if (rest[0]) {
    rest[0].main = true;
    rest[0].frame = rest[0].open = rest[0].c.pitch + Math.atan(rest[0].c.th) > 0.1;
  }
  if (wide.length > 1) wide.at(-1).main = true;
  return info;
}

//
//
export function plumeClear(L, s, d, up, r) {
  if (up < 5 || d - r > 10) return false;
  const front = L.trainFrontS || ((t) => -130 + 7 * t),
    a = front(0) - 4,
    b = front(L.DURATION || 35) - 4;
  if (s > b + 2 || s < a - 30) return false;
  return d - r * 0.8 < (s >= a ? mix(6, 8, ss(b + 2, b - 8, s)) : mix(8, 10, ss(0, 15, a - s)));
}

//
//
export function readShoulders(src, L) {
  const out = [],
    num = (v) => Number.isFinite(v);
  try {
    if (typeof src === 'function') src = src(L);
    if (!src || typeof src !== 'object') return out;
    const list = Array.isArray(src)
      ? src
      : Object.entries(src)
          .filter(([, v]) => v && typeof v === 'object' && !num(v[0]))
          .map(([name, v]) => ({ name, ...v }));
    if (
      !Array.isArray(src) &&
      ['s', 'x', 'center', 'centre', 'crest', 'points', 'pos'].some((k) => src[k] !== undefined)
    )
      list.splice(0, list.length, src);
    const tr = (s, l) => {
      const p = L.trackAt(s, l, 0);
      return [p[0], p[2]];
    };
    const pt = (v, track) => {
      if (!v || typeof v !== 'object') return null;
      if (Array.isArray(v) || ArrayBuffer.isView(v)) {
        if (!num(v[0]) || !num(v[1])) return null;
        if (v.length === 2) return track ? tr(v[0], v[1]) : [v[0], v[1]];
        return num(v[2]) ? [v[0], v[2]] : null;
      }
      if (num(v.s) && num(v.lat)) return tr(v.s, v.lat);
      if (num(v.x) && num(v.z)) return [v.x, v.z];
      return null;
    };
    for (const o of list) {
      if (!o || typeof o !== 'object') continue;
      const track = o.frame === 'track' || o.space === 'track' || num(o.s) || num(o.s0) || num(o.lat);
      let P = [];
      for (const k of ['crest', 'ridge', 'line', 'spine', 'points', 'pts', 'path', 'polygon', 'track']) {
        const v = o[k];
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
          P = v.map((q) => pt(q, track || /track|sl/i.test(o.coords || ''))).filter(Boolean);
          if (P.length) break;
        }
      }
      for (const k of ['crestSL', 'crestTrack', 'sl'])
        if (!P.length && Array.isArray(o[k])) P = o[k].map((q) => pt(q, true)).filter(Boolean);
      if (!P.length && num(o.s0) && num(o.s1)) {
        const l0 = o.lat0 ?? o.lat ?? o.latMin,
          l1 = o.lat1 ?? o.lat ?? o.latMax;
        if (num(l0) && num(l1)) P = [tr(o.s0, l0), tr(o.s1, l1)];
      }
      if (!P.length)
        for (const [a, b] of [
          ['from', 'to'],
          ['start', 'end'],
          ['foot', 'top'],
          ['a', 'b'],
          ['p0', 'p1'],
        ]) {
          const A = pt(o[a], track),
            B = pt(o[b], track);
          if (A && B) {
            P = [A, B];
            break;
          }
        }
      if (!P.length)
        for (const v of [o, o.crest, o.top, o.summit, o.center, o.centre, o.pos, o.position, o.at, o.base]) {
          const A = pt(v, track);
          if (A) {
            P = [A];
            break;
          }
        }
      P = P.filter((q) => num(q[0]) && num(q[1]));
      if (!P.length) continue;
      const r =
        [o.radius, o.r, o.halfWidth, o.half, num(o.width) ? o.width / 2 : NaN].find((v) => num(v) && v > 0) ??
        (P.length > 1 ? 35 : 60);
      const shotsOf = [o.shots, o.shot].flat().filter(num);
      const lift = [o.treeHeight, o.maxHeight, o.height].find((v) => num(v) && v > 3 && v < 45);
      out.push({
        name: o.name || '',
        edge: o.edge === 'right' || o.edge === 1 ? 1 : o.edge === 'left' || o.edge === -1 ? -1 : 0,
        P,
        r: clamp(r, 8, 400),
        shots: shotsOf,
        edges: Array.isArray(o.edges)
          ? o.edges.map((e) => (e === 'right' || e === 1 ? 1 : e === 'left' || e === -1 ? -1 : 0))
          : [],
        h: lift || 0,
      });
    }
  } catch {
    return [];
  }
  return out;
}
function shoulderField(list) {
  return (x, z) => {
    let best = 0;
    for (const o of list) {
      const P = o.P;
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[Math.min(i + 1, P.length - 1)],
          ex = b[0] - a[0],
          ez = b[1] - a[1],
          l2 = ex * ex + ez * ez || 1;
        const u = sat(((x - a[0]) * ex + (z - a[1]) * ez) / l2),
          d = Math.hypot(x - a[0] - ex * u, z - a[1] - ez * u);
        if (d < o.r * 1.3) best = Math.max(best, ss(o.r * 1.3, o.r * 0.7, d));
      }
    }
    return best;
  };
}

//
export function planVista(ctx, shots, site = {}) {
  const L = ctx.layout,
    T = ctx.terrain,
    front = L.trainFrontS || ((t) => -130 + 7 * t);
  const peaks = readPeaks(L, T),
    shoulders = readShoulders(site?.FRAMING_SHOULDERS ?? L.FRAMING_SHOULDERS, L);
  const info = classify(L, shots);
  for (const S of info) {
    const { sh, c, de } = S;
    //
    const near = peaks
      .map((p) => {
        const g = c.proj(p.x, p.y, p.z);
        return g && { p, g, el: Math.atan2(p.y - c.p[1], Math.hypot(p.x - c.p[0], p.z - c.p[2])) };
      })
      .filter((o) => o && Math.abs(o.g.x) < 1.6);
    const merit = (o) =>
      o.el - 0.05 * Math.abs(o.g.x) - 0.1 * Math.max(0, Math.abs(o.g.x) - 0.9) + (o.p.major ? 0.04 : 0);
    //
    const seenP = near.filter((o) => Math.abs(o.g.x) < (o.p.major ? 1.3 : 1)).sort((a, b) => merit(b) - merit(a));
    S.focus = seenP[0] || null;
    if (S.focus && S.wide) S.focus.p.lead = true;
    //
    const ahead = c.proj(...L.trackAt(S.f + 30, 0, 2)),
      dir = ahead && S.g ? Math.sign(ahead.x - S.g.x) || 1 : 1;
    S.dir = dir;
    //
    const crowd = (s) =>
      near
        .filter((o) => o.p.major || o === S.focus)
        .reduce((m, o) => Math.max(m, (o.p.major ? 3 : 1.5) * ss(0.1, 0.8, o.g.x * s) * ss(1.6, 1.1, o.g.x * s)), 0);
    const sideMerit = (s) => (s === dir ? 1 : 0) - crowd(s) - (S.g ? ss(0.5, 0.9, S.g.x * s) : 0);
    S.side = sideMerit(1) >= sideMerit(-1) ? 1 : -1;
    S.locked = crowd(-S.side) > 2;
    //
    S.crest = null;
    for (const o of shoulders) {
      if (o.shots.length && !o.shots.includes(sh.i + 1)) continue;
      //
      const line = [];
      for (let i = 0; i < o.P.length; i++) {
        const a = o.P[i],
          b = o.P[Math.min(i + 1, o.P.length - 1)];
        for (let u = 0; u < 6; u++) line.push([mix(a[0], b[0], u / 6), mix(a[1], b[1], u / 6)]);
      }
      for (const q of line) {
        const d = Math.hypot(q[0] - c.p[0], q[1] - c.p[2]),
          g = c.proj(q[0], T.heightAt(q[0], q[1]), q[1]);
        if (!g || d > 1500) continue;
        const s = o.edges[o.shots.indexOf(sh.i + 1)] || o.edge || (g.x < 0 ? -1 : 1),
          at = g.x * s;
        if (at < 0.7 || at > 1.15 || (S.locked && s !== S.side)) continue;
        if (!S.crest || Math.abs(at - 0.9) < S.crest.off)
          S.crest = {
            ...o,
            P: line.filter((v) => {
              const w = c.proj(v[0], T.heightAt(v[0], v[1]), v[1]);
              return w && w.x * s > 0.7 && w.x * s < 1.15;
            }),
            x: q[0],
            z: q[1],
            d,
            g,
            off: Math.abs(at - 0.9),
          };
      }
    }
    if (S.crest) S.side = Math.sign(S.crest.g.x);
  }
  return { peaks, info, shoulders, shoulderAt: shoulders.length ? shoulderField(shoulders) : () => 0 };
}

export function buildVista(ctx, shots, G, H, plan = planVista(ctx, shots)) {
  const L = ctx.layout,
    T = ctx.terrain,
    front = L.trainFrontS || ((t) => -130 + 7 * t);
  const { peaks, info } = plan,
    crest = plan.shoulders?.length ? plan.shoulderAt : null;
  const gain = ctx.param?.('fvista', 1) ?? 1;
  const F = new Field(320, 640, 1e5); //
  const far = new Field(G.n, G.half, 1e5);
  const dark = new Field(G.n, G.half),
    darkN = new Field(256, 512);
  const gold = new Field(G.n, G.half); //
  const views = [];
  for (const S of info) {
    const { sh, c, de } = S;
    if (!S.wide || !gain) continue;
    const keys = S.moved ? [0.1, 0.55, 0.9].map((u) => camera(keyAt(sh, u))) : [c];
    const all = sh.keys.map(camera);
    for (const k of keys) {
      const [ex, ey, ez] = k.p,
        set = S.moved ? [k] : all,
        ht = k.tw,
        az0 = c.az,
        reachN = Math.max(300, de + 220);
      let lo = 9,
        hi = -9;
      for (const o of set) {
        const a = wrapA(o.az - az0),
          w = Math.atan(o.tw);
        lo = Math.min(lo, a - w);
        hi = Math.max(hi, a + w);
      }
      const NC = 96,
        A0 = lo - 0.3,
        A1 = hi + 0.3,
        lim = new Float32Array(NC),
        wgt = new Float32Array(NC),
        hor = new Float32Array(NC),
        skyAt = new Float32Array(NC);
      const nearEnd = reachN,
        spur = new Float32Array(NC),
        rng2 = new Float32Array(NC),
        wellF = new Float32Array(NC);
      for (let i = 0; i < NC; i++) {
        const a = mix(A0, A1, (i + 0.5) / NC),
          dx = Math.cos(a + az0),
          dz = Math.sin(a + az0);
        let h0 = -1,
          h1 = -1;
        skyAt[i] = -1;
        rng2[i] = -1;
        for (let d = Math.max(30, de); d < 12000; d *= 1.07) {
          const e = (T.heightAt(ex + dx * d, ez + dz * d) - ey) / d;
          if (d < nearEnd) h0 = Math.max(h0, e);
          else if (d < 3000) h1 = Math.max(h1, e);
          else {
            skyAt[i] = Math.max(skyAt[i], e);
            rng2[i] = Math.max(rng2[i], e);
          }
        }
        hor[i] = h0;
        spur[i] = h1;
        skyAt[i] = Math.max(skyAt[i], h1);
      }
      //
      let any = 0;
      const fp = S.focus && S.focus.p,
        pa = fp ? wrapA(Math.atan2(fp.z - ez, fp.x - ex) - az0) : 9,
        pd = fp ? Math.hypot(fp.x - ex, fp.z - ez) : 1,
        pt = fp ? (fp.y - ey) / pd : 0;
      const eR = L.trackAt(front(k.t) - 8, 0, 5.5),
        roof = (eR[1] - ey) / Math.max(10, Math.hypot(eR[0] - ex, eR[2] - ez)),
        engA = wrapA(Math.atan2(eR[2] - ez, eR[0] - ex) - az0);
      const width = fp ? clamp(Math.atan(fp.rad / pd) * 0.6, 0.3 * ht, 0.75 * ht) : 0.4;
      const span = (hi - lo) / 2,
        midA = (hi + lo) / 2;
      //
      let winA = midA - 0.2 * span * S.side,
        winS = -1e9;
      const engV = (engA - midA) / span;
      if (S.open)
        for (let v = -0.5; v <= 0.51; v += 0.05) {
          if (v * S.side > 0.3) continue;
          const a = midA + v * span;
          let sc = -0.8 * Math.abs(v) - 1.5 * ss(0.35, 0.1, Math.abs(v - engV));
          for (let j = -5; j <= 5; j++) {
            const i = clamp(Math.round(((a + j * 0.03 * span - A0) / (A1 - A0)) * NC), 0, NC - 1);
            sc += (Math.max(0, rng2[i] - Math.max(spur[i], hor[i])) / k.th) * 0.3;
          }
          if (fp) sc += 0.6 * ss(0.6, 0, Math.abs(clamp(pa - midA, -span, span) - v * span) / span);
          if (sc > winS) {
            winS = sc;
            winA = a;
          }
        }
      const notch2 = (winA - midA) / span > 0 ? -0.75 : 0.75;
      if (S.open) S.win = (winA - midA) / span;
      for (let i = 0; i < NC; i++) {
        const a = mix(A0, A1, (i + 0.5) / NC);
        let mean = 0,
          hm = 0,
          spm = 0,
          n = 0;
        for (let j = -6; j <= 6; j++) {
          const q = clamp(i + j, 0, NC - 1);
          mean += skyAt[q];
          hm += hor[q];
          spm += Math.max(spur[q], hor[q]);
          n++;
        }
        mean /= n;
        hm /= n;
        spm /= n;
        if (skyAt[i] - hor[i] > 0.03) any++;
        const u = a / ht,
          cl = fbm((u + sh.i * 7.3) * 2.3, sh.i * 3.1, 3, 201) * 1.4 + 0.6 * vn(u * 7, 4.4 + sh.i, 202);
        let notch = 0,
          flank = 0;
        if (fp) {
          const da =
            Math.abs(a - pa + 0.06 * width * vn(sh.i, 3.3, 203) + 0.18 * width * vn(u * 3, 1.7 + sh.i, 204)) / width;
          notch = ss(1.0, 0.4, da);
          flank = ss(2.2, 0.9, da);
        }
        const th = k.th,
          inset = Math.min(a - lo, hi - a),
          rake = clamp(((a - midA) / span) * S.side, -1.2, 1.2);
        //
        const foot = Math.max(hm + 0.1 * th, Math.min(roof, hm + 0.5 * th));
        const sky = Math.max(foot + 0.3 * th, Math.min(mix(mean, Math.max(mean, pt), 0.6 * flank), foot + 1.4 * th));
        //
        let frac = mix(0.27, 0.33, ss(-0.8, 0.6, rake)) + (S.main ? 0 : 0.1);
        frac = mix(frac, S.main ? 0.25 : 0.36, flank);
        frac = mix(frac, S.main ? 0.18 : 0.28, notch);
        let rise = Math.min(frac * (sky - foot), 0.36 * th);
        //
        const spurH = spm - foot;
        if (spurH > 0)
          rise = mix(rise, Math.min(rise, Math.max(0.1 * th, 0.5 * spurH)), ss(0.15 * th, 0.4 * th, spurH));
        //
        rise += (S.open ? 0.06 : 0.14) * th * ss(0.1, 0.9, rake) * (1 - notch);
        rise += (S.open ? 0.08 : S.main ? 0.12 : 0.11) * th * cl;
        let well = 0;
        if (S.open) {
          //
          const dv = (a - winA) / span,
            wv = dv * S.side > 0 ? 0.6 : 0.45;
          well = Math.max(
            ss(wv, 0.05, Math.abs(dv) + 0.08 * cl),
            S.side * notch2 > 0
              ? 0.4 * ss(0.2, 0.02, Math.abs(dv - notch2) + 0.06 * cl) * ss(0.8, 0.6, rake)
              : 0.5 * ss(0.25, 0.02, Math.abs(dv - notch2) + 0.06 * cl),
          );
          const b = Math.max(rise, 0.12 * th);
          rise =
            b +
            (0.22 * th * ss(0.25, 0.85, dv * S.side) + 0.1 * th * ss(0.3, 0.8, -dv * S.side)) * (1 - well) -
            well * (b + 0.08 * th);
          wellF[i] = ss(0.2, 0.8, well);
        }
        //
        const rim = S.frame ? ss(0.78, 1.05, rake - 0.04 * cl) : 0;
        rise += rim * 0.7 * th;
        const top = foot + Math.max((S.open ? -0.1 : -0.06) * th, rise) / gain;
        lim[i] = top;
        wgt[i] =
          Math.max(S.main ? ss(-0.3, -0.1, inset) : ss(-0.15, 0.1, inset), flank) * ss(0.0, 0.04, mean - hm + 0.01);
      }
      if (any < NC * 0.2) continue;
      views.push({
        sh: sh.i,
        e: [ex, ey, ez],
        az0,
        A0,
        A1,
        NC,
        lim,
        wgt,
        de,
        reachN,
        main: S.main,
        wellF,
        key: k,
        sh2: S,
      });
    }
  }
  let wellAt = 0;
  const ceil = (v, x, z, d) => {
    wellAt = 0;
    const u = ((wrapA(Math.atan2(z - v.e[2], x - v.e[0]) - v.az0) - v.A0) / (v.A1 - v.A0)) * v.NC - 0.5;
    if (u < 0 || u >= v.NC - 1) return 1e5;
    const i = u | 0,
      f = u - i,
      w = mix(v.wgt[i], v.wgt[i + 1], f);
    if (w < 0.02) return 1e5;
    wellAt = v.wellF[f < 0.5 ? i : i + 1];
    return v.e[1] + mix(v.lim[i], v.lim[i + 1], f) * d + (1 - w) * 40;
  };
  const fill = (Fd, hAt, reach) => {
    if (!views.length) return;
    for (let k = 0; k < Fd.d.length; k++) {
      const x = Fd.cx(k),
        z = Fd.cz(k);
      let y = null,
        best = 1e5,
        high = -1e5,
        held = 1e5;
      for (const v of views) {
        const dx = x - v.e[0],
          dz = z - v.e[2],
          d2 = dx * dx + dz * dz,
          R = reach + v.de * 0.5;
        if (d2 > R * R || d2 < 225) continue;
        if (y === null) y = hAt(k, x, z);
        const d = Math.sqrt(d2);
        let c = ceil(v, x, z, d);
        //
        const cr = crest ? crest(x, z) : 0;
        if (cr > 0) {
          const g = v.key.proj(x, y + 20, z);
          if (g && cr > 0.05) c = Math.max(c, mix(y, y + 28, cr * ss(0.72, 0.95, g.x * v.sh2.side)));
        }
        if (c - y > 60) {
          if (v.main && c < 1e4 && Math.abs(wrapA(Math.atan2(dz, dx) - v.az0)) < v.key.tw)
            high = Math.max(high, y + 40);
          continue;
        }
        //
        const back = d - v.de,
          floorH = mix(
            mix(4, 7, ss(40, 150, v.de)) * (1 - 0.5 * wellAt),
            15,
            ss(150 + 150 * wellAt, 800 + 200 * wellAt, back),
          );
        const cc = Math.max(c, y + floorH) + mix(0, 14, ss(900, 1600, back));
        if (cc < best) best = cc;
        if (v.main && cc > high) high = cc;
        if (v.sh2.open && wellAt > 0.1) held = Math.min(held, mix(cc + 20, cc, sat(wellAt * 2)));
      }
      //
      if (high > best) best = Math.max(best, Math.min(held, high, best + 0.4 * (high - best), y + 15));
      Fd.d[k] = Math.min(best, (y ?? hAt(k, x, z)) + 60);
    }
  };
  fill(F, (k, x, z) => T.heightAt(x, z), 900);
  fill(far, (k) => H[k], 1600);
  const topAt = (x, z) => (Math.abs(x) < 630 && Math.abs(z) < 630 ? F.at(x, z) : far.at(x, z));
  //
  const each = (Fd, x0, x1, z0, z1, fn) => {
    const i0 = clamp(((x0 - Fd.x0) / Fd.c) | 0, 0, Fd.n - 1),
      i1 = clamp(((x1 - Fd.x0) / Fd.c) | 0, 0, Fd.n - 1),
      j0 = clamp(((z0 - Fd.z0) / Fd.c) | 0, 0, Fd.n - 1),
      j1 = clamp(((z1 - Fd.z0) / Fd.c) | 0, 0, Fd.n - 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * Fd.n + i;
        fn(k, Fd.cx(k), Fd.cz(k));
      }
  };
  const wind = L.WIND || [0, 0, 0];
  for (const S of info) {
    if (!S.wide) continue;
    const rays = [];
    for (const u of [0.35, 0.55, 0.78]) {
      const c = camera(keyAt(S.sh, u)),
        f = front(c.t);
      //
      for (const [back, y0, y1, wgt] of [
        [2, 1, 5, 0.9],
        [6, 5, 9, 1],
        [6, 9, 14, 1],
        [15, 6, 10, 1],
        [15, 10, 14, 1],
        [15, 14, 18, 0.95],
        [26, 8, 12, 0.8],
        [26, 12, 16, 0.75],
        [26, 15, 19, 0.7],
      ]) {
        const p = L.trackAt(f - back - 4, 0, y0),
          age = back / 7,
          drift = back > 8 ? age * 0.8 : 0;
        const x = p[0] + wind[0] * drift,
          z = p[2] + (wind[2] ?? 0) * drift,
          d = Math.hypot(x - c.p[0], z - c.p[2]);
        const g = c.proj(x, p[1], z);
        if (!g || Math.abs(g.x) > 1.1) continue;
        rays.push({
          p: c.p,
          a: Math.atan2(z - c.p[2], x - c.p[0]),
          d,
          lo: (p[1] - c.p[1]) / d,
          hi: (p[1] + y1 - y0 - c.p[1]) / d + 0.02 * c.tw,
          w: clamp(6 / d, 0.06 * c.tw, 0.11 * c.tw),
          wgt,
        });
      }
    }
    //
    //
    for (const r of rays) {
      const ca = Math.cos(r.a),
        sa = Math.sin(r.a),
        pad = 0.015;
      let first = 1e9,
        reach = r.d + (S.main ? 1300 : 400);
      const seg = [];
      for (let d = r.d + 10; d < reach; d += 4 + d * 0.015) {
        const x = r.p[0] + ca * d,
          z = r.p[2] + sa * d;
        if (!G.inside(x, z)) break;
        const y = d < 600 ? T.heightAt(x, z) : H[G.idx(x, z)];
        const cy = Math.max(y + 6, Math.min(y + 28, topAt(x, z) + 4)),
          b = (y - r.p[1]) / d,
          t = (cy - r.p[1]) / d;
        if (b > r.hi) break;
        const cover = (Math.min(t, r.hi + pad) - Math.max(b, r.lo - pad)) / (r.hi - r.lo + 2 * pad);
        if (cover <= 0) continue;
        if (first > 1e8 && cover > 0.5 && !T.waterAt?.(x, z) && (T.rockAt?.(x, z) || 0) < 0.6) {
          first = d;
          reach = Math.min(reach, d + 70 + 0.2 * d);
        }
        seg.push([d, cover > 0.5 && d < first + 60 + 0.1 * d ? 1 : 0.8]);
      }
      for (const [d, k0] of seg) {
        const half = r.w * 1.2 * d,
          len = 4 + d * 0.02,
          cx = r.p[0] + ca * d,
          cz = r.p[2] + sa * d,
          R = Math.max(half, len),
          w0 = r.wgt * k0 * (S.main ? 1 : 0.8);
        const mark = (Fd) => (k, x, z) => {
          const dx = x - cx,
            dz = z - cz,
            al = dx * ca + dz * sa;
          if (Math.abs(al) > len + Fd.c * 0.6) return;
          const ac = Math.abs(dz * ca - dx * sa) / half;
          if (ac > 1) return;
          const v = w0 * ss(1, 0.6, ac);
          if (v > Fd.d[k]) Fd.d[k] = v;
        };
        each(darkN, cx - R, cx + R, cz - R, cz + R, mark(darkN));
        each(dark, cx - R - dark.c, cx + R + dark.c, cz - R - dark.c, cz + R + dark.c, mark(dark));
      }
    }
  }
  //
  const own = new Float32Array(G.n * G.n).fill(1e9),
    tierF = new Field(G.n, G.half, 0); //
  for (const S of info) {
    if (!S.wide || !gain) continue;
    const c = S.c,
      d0 = S.de,
      d1 = S.de + 900,
      reach = d1,
      prior = S.main ? 0.6 : 2.2 * (d0 < 35 ? 3 : 1);
    const gv = S.g.y,
      tail = c.proj(...L.trackAt(S.f - 40, 0, 8)),
      back = tail && tail.x < S.g.x ? -1 : 1;
    //
    //
    const NCOL = 24,
      frontD = new Float32Array(NCOL),
      hiD = new Float32Array(NCOL);
    for (let i = 0; i < NCOL; i++) {
      const a = c.colAz(((i + 0.5) / NCOL) * 2.4 - 1.2),
        dx = Math.cos(a),
        dz = Math.sin(a);
      let f0 = -1,
        topE = -9;
      for (let d = d0 * 0.8; d < d0 + 900; d += 4 + d * 0.03) {
        const x = c.p[0] + dx * d,
          z = c.p[2] + dz * d;
        if (!G.inside(x, z)) break;
        const y = H[G.idx(x, z)],
          cap = Math.min(24, topAt(x, z) - y);
        if (cap < 7 || T.waterAt?.(x, z) || (T.rockAt?.(x, z) || 0) > 0.7) continue;
        const e = (Math.min(y + cap, y + 18) - c.p[1]) / d;
        if (f0 < 0) {
          f0 = d;
          topE = e;
          hiD[i] = d + 40;
          continue;
        }
        if (e > topE + 0.04 * c.th && d < f0 + 400) {
          topE = e;
          hiD[i] = Math.max(hiD[i], d);
        }
      }
      frontD[i] = f0 < 0 ? d0 + 30 : f0 + 15;
      hiD[i] = f0 < 0 ? d0 + 120 : Math.max(hiD[i], frontD[i] + 50);
    }
    const col = (A, gx) => {
      const u = clamp(((gx + 1.2) / 2.4) * NCOL - 0.5, 0, NCOL - 1.001),
        i = u | 0;
      return mix(A[i], A[i + 1], u - i);
    };
    const lead0 = S.moved ? (c.proj(...L.trackAt(front(keyAt(S.sh, 0.3).t) - 8, 0, 2.5))?.x ?? S.g.x) : S.g.x,
      ex = clamp(lead0, -0.5, 0.5),
      fore = Math.max(0.5, 1 + ex * back);
    each(gold, c.p[0] - reach, c.p[0] + reach, c.p[2] - reach, c.p[2] + reach, (k, x, z) => {
      const d = Math.hypot(x - c.p[0], z - c.p[2]);
      if (d < d0 * 0.85 || d > d1) return;
      const g = c.proj(x, H[k] + 10, z);
      if (!g || Math.abs(g.x) > 1.25 || g.y < -1.3 || g.y > 1.3) return;
      const a0 = col(frontD, g.x),
        a1 = col(hiD, g.x),
        pri = Math.max(0, d - a0) * prior * 2 + (S.main ? 0 : 150 + (d0 < 35 ? 150 : 0));
      if (pri > own[k]) return;
      const t = sat((d - a0) / (a1 - a0)),
        s = (g.x - ex) * back;
      const n = vn(x / 25, z / 25, 411) * 0.12 + vn(x / 9, z / 9, 412) * 0.05;
      //
      const main = ss(0.2, 0.08, Math.abs(s - mix(0.02, 0.5, t) + n));
      const f = -s / fore + n * 0.5;
      //
      //
      //
      let other = 0,
        tier = 0;
      if (f > 0.05 && f < 1.6) {
        const split = a0 + 30 + 0.1 * d0 + 120 * ss(0.5, 1.1, f),
          inside = ss(0.05, 0.25, f);
        if (d < split) {
          other = 1 - inside;
          tier = inside * (0.5 - 0.5 * ss(0.2, 0.85, f));
        } else {
          other = ss(0.9, 0.7, f + 0.35 * t);
        }
      }
      const edge = S.frame ? ss(0.88, 1.02, g.x * S.side + n) : 0;
      own[k] = pri;
      const fade = ss(420, 200, d - a0);
      gold.d[k] = clamp(0.75 - 2.0 * Math.max(main, other, 0.8 * edge), -1, 1) * fade;
      tierF.d[k] = tier;
    });
  }
  return {
    peaks,
    views,
    info,
    shoulders: plan.shoulders || [],
    shoulder: plan.shoulderAt || (() => 0),
    tier: (x, z) => (G.inside(x, z) ? tierF.at(x, z) : 0),
    top: topAt,
    dark: (x, z) => (Math.abs(x) < 500 && Math.abs(z) < 500 ? darkN.at(x, z) : dark.at(x, z)),
    mass: (x, z) => (G.inside(x, z) ? gold.at(x, z) : 0),
    F,
    far,
    darkF: dark,
  };
}
