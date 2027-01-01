//
import { clamp, sat, mix, ss, hash, rand, JOINTS, norm, cross, dot, sub, mul, add, mad } from './kit.js';

//
//
export const FW = 16; //
export function fracture(site, F, P, D, nv, limO, limI, skip, H) {
  const R = rand(F.gSeed * 31 + 7 + (H ? H.seed : 0)),
    bold = F.gBold,
    tab = F.gTab,
    J = JOINTS.map((j) => j.n);
  const fac = new Int32Array(nv).fill(-1),
    T = new Float32Array(nv),
    WD = [],
    WS = [];
  let FT = new Float32Array(FW * 4096),
    FL = new Float32Array(4096),
    SH = new Float32Array(4096),
    nf = 0;
  const idx = new Int32Array(nv);
  let m = 0;
  for (let i = 0; i < nv; i++) if (!skip[i]) idx[m++] = i;
  const snap = (n, t) => {
    let b = J[0],
      bd = 0;
    for (const j of J) {
      const d = dot(j, n);
      if (Math.abs(d) > Math.abs(bd)) {
        bd = d;
        b = j;
      }
    }
    const s = bd < 0 ? -1 : 1;
    return norm([n[0] + (b[0] * s - n[0]) * t, n[1] + (b[1] * s - n[1]) * t, n[2] + (b[2] * s - n[2]) * t]);
  };
  const toward = (n, ref, minDot) => {
    const d = dot(n, ref);
    if (d >= minDot) return n; //
    const o = mad(n, ref, -d),
      l = Math.hypot(o[0], o[1], o[2]) || 1,
      s = Math.sqrt(1 - minDot * minDot) / l;
    return norm([ref[0] * minDot + o[0] * s, ref[1] * minDot + o[1] * s, ref[2] * minDot + o[2] * s]);
  };
  const jit = (n, a) => norm([n[0] + (R() - 0.5) * 2 * a, n[1] + (R() - 0.5) * 2 * a, n[2] + (R() - 0.5) * 2 * a]);
  const stats = (a, b) => {
    let x = 0,
      y = 0,
      z = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      lo = 0,
      li = 0;
    const st = Math.max(1, ((b - a) / 160) | 0);
    let c = 0;
    for (let i = a; i < b; i += st) {
      const v = idx[i],
        o = v * 3;
      x += P[o];
      y += P[o + 1];
      z += P[o + 2];
      nx += D[o];
      ny += D[o + 1];
      nz += D[o + 2];
      lo += limO[v];
      li += limI[v];
      c++;
    }
    return {
      c: [x / c, y / c, z / c],
      n: norm([nx, ny, nz]),
      coh: Math.hypot(nx, ny, nz) / c,
      lo: lo / c,
      li: li / c,
      st,
    };
  };
  const ext = (a, b, n, st) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = a; i < b; i += st) {
      const o = idx[i] * 3,
        d = P[o] * n[0] + P[o + 1] * n[1] + P[o + 2] * n[2];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return [lo, hi];
  };
  //
  const KT = new Float32Array(512);
  for (let i = 0; i < 512; i++) KT[i] = R() * 2 - 1;
  const pl = (u) => {
    const i = Math.floor(u),
      f = u - i,
      a = KT[i & 511];
    return a + (KT[(i + 1) & 511] - a) * f;
  };
  const dist = (n, d, x, y, z) =>
    n[0] * x +
    n[1] * y +
    n[2] * z -
    d -
    0.55 * pl((x * 0.31 + y * 0.23 - z * 0.27) * 0.6 + d * 3.1) -
    0.2 * pl((x * 0.5 - y * 0.7 + z * 0.6) * 0.9 + d);
  const part = (a, b, n, d) => {
    let i = a,
      j = b - 1;
    while (i <= j) {
      const o = idx[i] * 3;
      if (dist(n, d, P[o], P[o + 1], P[o + 2]) < 0) i++;
      else {
        const t = idx[i];
        idx[i] = idx[j];
        idx[j] = t;
        j--;
      }
    }
    return i;
  };
  //
  const chooseDir = (a, b, S, aniso) => {
    let best = null,
      bs = -1;
    for (let q = 0; q < 4; q++) {
      let n = J[q];
      const dn = dot(n, S.n);
      if (Math.abs(dn) > 0.8) continue;
      const [lo, hi] = ext(a, b, n, S.st),
        sc = (hi - lo) ** 1.5 * aniso[q] * (0.7 + 0.6 * R());
      if (sc > bs) {
        bs = sc;
        best = { n, lo, hi, q };
      }
    }
    if (!best || bs < 1e-3) {
      const n = Math.abs(S.n[1]) < 0.8 ? norm(cross(S.n, [0, 1, 0])) : [1, 0, 0];
      const [lo, hi] = ext(a, b, n, S.st);
      best = { n, lo, hi, q: 0 };
    }
    return best;
  };
  function leaf(a, b, S, G) {
    if (b <= a) return;
    if ((nf + 1) * FW > FT.length) {
      const t = new Float32Array(FT.length * 2);
      t.set(FT);
      FT = t;
      const u = new Float32Array(FL.length * 2);
      u.set(FL);
      FL = u;
      const w = new Float32Array(SH.length * 2);
      w.set(SH);
      SH = w;
    }
    const f = nf++,
      o = f * FW;
    up[f] = cur;
    const c = S.c,
      k = site.k(c[0], c[2]);
    const free = sat((Math.max(S.lo, S.li) - 1) / 3.5);
    const hl = Math.hypot(S.n[0], S.n[2]) || 1e-3,
      slope = hl / Math.max(S.n[1], 0.05);
    let sh = G.off * (0.15 + 0.85 * free) + (1 - free) * (R() - 0.5) * 0.4;
    if (G.cleft) sh = -S.li * (0.7 + 0.3 * R());
    else if (G.hang && slope > 1) sh += G.hang * clamp((c[1] - G.y) / 8, -1, 1);
    sh = clamp(sh, -S.li * 0.85 - (G.cleft ? 9 : 0), S.lo * 0.8);
    if (G.cleft) sh = Math.max(sh, -S.li);
    const size = G.size || 6;
    const jt = 0.04 + 0.14 * G.dmg;
    let n1 = toward(snap(jit(norm(add(mul(S.n, 1 - G.coh), mul(G.n, G.coh))), jt), 0.3 * free + 0.1), S.n, 0.8),
      d1,
      two = 0;
    const cs = Math.cos(G.tw),
      sn = Math.sin(G.tw),
      ox = (S.n[0] * cs - S.n[2] * sn) / hl,
      oz = (S.n[0] * sn + S.n[2] * cs) / hl;
    if (free > 0.3 && !G.cleft && G.step && slope > 0.45 && slope < 3) {
      //
      const top = toward(norm([S.n[0] * G.fl + J[2][0] * 0.3, 1, S.n[2] * G.fl + J[2][2] * 0.3]), S.n, 0.55);
      const fr = toward(snap(norm([ox, 0.25 + G.lean, oz]), 0.3), S.n, 0.55);
      const bulge = Math.min(size * 0.25, 0.5 * (S.lo + S.li) * 0.6 + 0.3);
      n1 = top;
      d1 = dot(top, c) + (sh + bulge) * dot(top, S.n);
      FT[o + 4] = fr[0];
      FT[o + 5] = fr[1];
      FT[o + 6] = fr[2];
      FT[o + 7] = dot(fr, c) + (sh + bulge) * dot(fr, S.n);
      two = 1;
    } else {
      if (free > 0.3 && slope > 1.2 && !G.cleft)
        n1 = toward(snap(norm([ox, S.n[1] * 0.6 + G.lean * 0.6, oz]), 0.3), S.n, 0.82);
      if (G.face && !G.cleft)
        n1 = toward(
          norm([
            G.face[0] * Math.cos(G.tw) - G.face[2] * Math.sin(G.tw),
            G.face[1] + G.lean * 0.5,
            G.face[0] * Math.sin(G.tw) + G.face[2] * Math.cos(G.tw),
          ]),
          S.n,
          0.7,
        );
      if (free <= 0.3) n1 = toward(jit(norm([S.n[0] * 0.7, S.n[1] + 0.1, S.n[2] * 0.7]), 0.08), S.n, 0.95);
      d1 = dot(n1, c) + sh * dot(n1, S.n);
      if (free > 0.3 && !G.cleft && size > 4 && R() < 0.15 + 0.4 * G.dmg) {
        const t1 = norm(cross(n1, Math.abs(n1[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
          t2 = cross(n1, t1),
          ph = R() * 6.283,
          tl = 0.45 + 0.35 * R();
        const n2 = toward(norm(add(n1, add(mul(t1, Math.cos(ph) * tl), mul(t2, Math.sin(ph) * tl)))), S.n, 0.6);
        FT[o + 4] = n2[0];
        FT[o + 5] = n2[1];
        FT[o + 6] = n2[2];
        FT[o + 7] = dot(n2, mad(c, S.n, sh)) + size * (0.08 + 0.2 * R());
        two = 1;
      }
    }
    FT[o] = n1[0];
    FT[o + 1] = n1[1];
    FT[o + 2] = n1[2];
    FT[o + 3] = d1;
    FT[o + 8] = two;
    FT[o + 9] = R();
    FT[o + 10] = sat(G.tone + (R() - 0.5) * 0.18);
    FT[o + 11] = G.cleft ? 0 : F.fresh[k] * (0.7 + 0.3 * R());
    FT[o + 12] = G.cleft ? 1 : sat((G.look ?? G.dmg) + (R() - 0.5) * 0.2);
    FT[o + 13] = G.cleft ? 1 : Math.max(F.flow[k] * 0.8, G.flow);
    FT[o + 14] = sh;
    FT[o + 15] = G.cleft ? 1 : 0;
    FL[f] = G.cleft ? 0.3 : 1;
    //
    if (!G.cleft) {
      let lo = 1e9,
        hi = -1e9;
      const raw = [];
      for (let i = a; i < b; i += S.st) {
        const v = idx[i];
        raw.push(plane(o, v, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
      }
      raw.sort((p, q) => p - q);
      lo = raw[(raw.length * 0.1) | 0];
      hi = raw[Math.min(raw.length - 1, (raw.length * 0.9) | 0)];
      const span = hi - lo,
        room = (S.lo + S.li) * 0.95;
      let mv = 0;
      if (span > room) {
        FL[f] = Math.max(0.25, room / span);
        const mid = (lo + hi) / 2,
          want = clamp(mid, -S.li + room / 2, S.lo - room / 2);
        FT[o + 14] = want;
        mv = 0;
        FL[f] = -FL[f];
        FT[o + 14] = mid;
        SH[f] = want;
      } else {
        if (hi > S.lo) mv = S.lo - hi;
        else if (lo < -S.li) mv = -S.li - lo;
        FT[o + 3] += mv * dot(n1, S.n);
        FT[o + 7] += mv * (FT[o + 4] * S.n[0] + FT[o + 5] * S.n[1] + FT[o + 6] * S.n[2]);
        FT[o + 14] = sh + mv;
      }
    }
    WD[f] = G.wd && !G.cleft ? G.wd : null;
    WS[f] = 0.25 + 0.75 * free;
    for (let i = a; i < b; i++) {
      const v = idx[i];
      fac[v] = f;
      T[v] = at(v, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    }
  }
  function plane(o, v, x, y, z) {
    const p = v * 3,
      dx = D[p],
      dy = D[p + 1],
      dz = D[p + 2];
    const den = FT[o] * dx + FT[o + 1] * dy + FT[o + 2] * dz;
    let t = (FT[o + 3] - FT[o] * x - FT[o + 1] * y - FT[o + 2] * z) / Math.max(den, 0.45);
    if (FT[o + 8]) {
      const e2 = FT[o + 4] * dx + FT[o + 5] * dy + FT[o + 6] * dz;
      if (e2 > 0.3) {
        const t2 = (FT[o + 7] - FT[o + 4] * x - FT[o + 5] * y - FT[o + 6] * z) / Math.max(e2, 0.45);
        if (t2 < t) t = t2;
      }
    }
    return t;
  }
  function at(v, x, y, z) {
    const f = fac[v];
    if (f < 0) return 0;
    const o = f * FW,
      sh = FT[o + 14];
    let t = plane(o, v, x, y, z);
    t = FL[f] < 0 ? SH[f] - (t - sh) * FL[f] : sh + (t - sh) * FL[f];
    const W = WD[f];
    if (W)
      for (let i = 0; i < W.length; i++) {
        const w = W[i],
          e = Math.max(0, w.sg * (w.n[0] * x + w.n[1] * y + w.n[2] * z - w.d));
        t += w.A * WS[f] * (w.keep + (1 - w.keep) * sat(1 - e / w.fl));
      }
    const L = t > 0 ? limO[v] : limI[v],
      m = Math.abs(t),
      kn = L * 0.85;
    if (m > kn) {
      const r = L - kn;
      t = Math.sign(t) * (r > 1e-3 ? kn + r * (1 - Math.exp((kn - m) / r)) : kn);
    }
    return t;
  }
  const ISO = [1, 1, 1, 0.8];
  function rec(a, b, G, depth) {
    if (b - a <= 0) return;
    const S = stats(a, b);
    const sp = chooseDir(a, b, S, G ? (Math.max(S.lo, S.li) < 1.6 ? ISO : G.aniso) : H ? H.aniso : [1.1, 1, 0.9, 0.5]);
    const len = sp.hi - sp.lo;
    if (!G && (len < (H ? H.zone : 26) * (0.7 + 0.7 * R()) || b - a < 200)) {
      const k = site.k(S.c[0], S.c[2]),
        mi = F.gMass[k] * 8,
        kind = tab[mi] || 0;
      const dmg = sat(Math.max((tab[mi + 1] ?? 0.4) * 0.8, F.dmg[k] * 0.8) + (R() - 0.45) * 0.45);
      const hang = (tab[mi + 3] || 0) * (R() < 0.8 ? 1 : 0);
      G = {
        dmg,
        kind,
        hang,
        y: S.c[1],
        tone: sat((tab[mi + 2] ?? 0.5) * 0.5 + R() * 0.5),
        off: (R() - 0.5) * 5 * bold,
        n: S.n,
        coh: 0.5,
        lean: hang > 0 || R() < 0.18 ? -0.3 - 0.3 * R() : 0.4 * R() - 0.05,
        step: R() < (kind === 0 ? 0.6 : kind === 1 ? 0.2 : 0.45),
        tw: (R() - 0.5) * 0.7,
        fl: 0.15 + 0.3 * R(),
        min: (dmg < 0.35 ? 16 : dmg < 0.65 ? 10 : 5) * (0.8 + 0.45 * R()),
        aniso: [1.1, 1.0, 0.9 + 0.4 * R(), 0.5],
        flow: R() < 0.15 ? 0.6 + 0.4 * R() : 0,
        cleft: 0,
        lvl: 0,
      };
      if (H) H.zoneOf(G, S, R);
      //
      if (S.li > 3 && len > 10 && R() < (H ? H.cleft : 0.4)) {
        let q = sp;
        const n = J[0];
        if (Math.abs(dot(n, S.n)) < 0.7) {
          const [lo, hi] = ext(a, b, n, S.st);
          if (hi - lo > 10) q = { n, lo, hi };
        }
        const w = 1.8 + 2.2 * R(),
          at0 = R() < 0.5;
        const qd = at0 ? q.lo + w + len * 0.1 * R() : q.hi - w - len * 0.1 * R(),
          cut = part(a, b, q.n, qd);
        const C = { ...G, cleft: 1, min: 7, tone: G.tone * 0.6 };
        if (cut > a && cut < b) {
          two(a, cut, b, at0 ? C : G, at0 ? G : C, q.n, qd, depth);
          return;
        }
      }
    }
    let stop = false;
    if (G) {
      const held = Math.max(S.lo, S.li) < 1.6;
      const target = (held ? 14 : G.min) * Math.exp((R() - 0.5) * 0.9);
      //
      let res = 0,
        c = 0;
      for (let i = a; i < b; i += S.st) {
        const o = idx[i] * 3;
        res += Math.abs((P[o] - S.c[0]) * S.n[0] + (P[o + 1] - S.c[1]) * S.n[1] + (P[o + 2] - S.c[2]) * S.n[2]);
        c++;
      }
      res /= c;
      const tol = held ? 1.2 : (0.8 + 0.4 * Math.max(S.lo, S.li)) * (G.tol || 1);
      stop = (len < target && (res < tol || len < 5)) || len < 2.2 || b - a < 12 || depth > 24;
      if (S.coh < 0.7 && len > 6 && b - a >= 12 && depth <= 24) stop = false;
    }
    if (stop) {
      leaf(a, b, S, { ...G, size: len });
      return;
    }
    const n = jit(sp.n, 0.1),
      [lo, hi] = ext(a, b, n, S.st),
      d = mix(lo, hi, 0.3 + 0.4 * R());
    const cut = part(a, b, n, d);
    if (cut === a || cut === b) {
      if (G) leaf(a, b, S, { ...G, size: len });
      else leaf(a, b, S, { dmg: 0.3, tone: 0.5, off: 0, n: S.n, coh: 0, lean: 0, tw: 0, fl: 0.3, flow: 0, size: len });
      return;
    }
    if (!G) {
      two(a, cut, b, null, null, n, d, depth);
      return;
    }
    const amp = [3.4, 2.0, 1.1, 0.7, 0.5][Math.min(4, G.lvl)] * (0.4 + 0.9 * G.dmg) * bold;
    const kid = (s) => ({
      ...G,
      lvl: G.lvl + 1,
      off: G.off + s,
      n: norm(add(G.n, S.n)),
      tw: G.tw + (R() - 0.5) * 0.25,
      lean: G.lean + (R() - 0.5) * 0.25,
      step: R() < 0.12 ? !G.step : G.step,
      tone: G.tone + (R() - 0.5) * 0.1,
    });
    const sgn = R() < 0.5 ? 1 : -1;
    //
    const A1 = amp * (0.4 + 0.8 * R()),
      fl = len * (0.5 + 0.9 * R()),
      keep = R() < 0.35 ? 0.6 : 0.1;
    const g1 = kid(0),
      g2 = kid(-sgn * amp * 0.3 * R());
    g1.wd = [...(G.wd || []), { n, d, sg: -1, A: sgn * A1, fl, keep }];
    two(a, cut, b, g1, g2, n, d, depth);
  }
  const tree = [],
    up = [];
  function two(a, c, b, g1, g2, n, d, depth) {
    const me = tree.length,
      par = cur;
    tree.push({ n, d, par, depth: par < 0 ? 0 : tree[par].depth + 1 });
    cur = me;
    rec(a, c, g1, depth + 1);
    cur = me;
    rec(c, b, g2, depth + 1);
    cur = par;
  }
  let cur = -1;
  rec(0, m, null, 0);
  //
  const joint = (f, g) => {
    let a = up[f],
      b = up[g];
    if (a < 0 || b < 0) return null;
    while (a !== b) {
      if (tree[a].depth > tree[b].depth) a = tree[a].par;
      else b = tree[b].par;
    }
    return tree[a];
  };
  return { fac, T, FT, nf, at, joint, dist };
}
