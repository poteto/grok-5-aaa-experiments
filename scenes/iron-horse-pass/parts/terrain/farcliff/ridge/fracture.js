import { clamp, sat, mix } from '../../range/rutil.js';
const F32 = (n) => new Float32Array(n);
export function fracture(nu, nv, cell, R, o) {
  const NN = nu * nv,
    rr = (a, b) => a + (b - a) * R();
  const off = F32(NN),
    tone = F32(NN),
    age = F32(NN),
    edge = F32(NN).fill(1e3),
    line = F32(NN),
    open = F32(NN),
    id = new Int32Array(NN).fill(-1),
    big = new Int32Array(NN).fill(-1);
  const idx = new Int32Array(NN),
    stack = [];
  const { sets, dmg, group, mask } = o;
  let ng = 1;
  if (group) for (let k = 0; k < NN; k++) if (group[k] >= ng) ng = group[k] + 1;
  const cnt = new Int32Array(ng + 1),
    G = (k) => (group ? group[k] : 0);
  for (let k = 0; k < NN; k++) if (!mask || mask[k]) cnt[G(k) + 1]++;
  for (let p = 0; p < ng; p++) cnt[p + 1] += cnt[p];
  const st = cnt.slice();
  for (let k = 0; k < NN; k++) if (!mask || mask[k]) idx[st[G(k)]++] = k;
  for (let p = 0; p < ng; p++)
    if (cnt[p + 1] > cnt[p])
      stack.push({
        a: cnt[p],
        b: cnt[p + 1],
        lev: 0,
        t: 0,
        age: 0.6,
        big: -1,
        stop: 1,
        last: -1,
        g: p,
        faint: 0,
        rot: 0,
        ...(o.onRoot ? o.onRoot(p) : {}),
      });
  const leaves = [],
    bigs = [],
    traces = [],
    share = sets.map(() => 0);
  const U = (k) => (k % nu) * cell,
    V = (k) => ((k / nu) | 0) * cell;
  const asp = o.aspect ?? 1.6,
    sc = o.scale || 1,
    ex = o.ex ?? 2,
    wander = o.wander ?? 0;
  while (stack.length) {
    const B = stack.pop(),
      a = B.a,
      b = B.b,
      n = b - a;
    const size = Math.sqrt(n) * cell,
      stp = Math.max(1, (n / 128) | 0);
    let su = 0,
      sv = 0,
      dm = 0,
      ns = 0,
      k0 = idx[a + (n >> 1)];
    for (let q = a; q < b; q += stp) {
      const k = idx[q];
      su += U(k);
      sv += V(k);
      dm += dmg[k];
      ns++;
    }
    su /= ns;
    sv /= ns;
    dm /= ns;
    {
      let bd = 1e9;
      for (let q = a; q < b; q += stp) {
        const k = idx[q],
          d = Math.abs(U(k) - su) + Math.abs(V(k) - sv);
        if (d < bd) {
          bd = d;
          k0 = k;
        }
      }
    }
    if (B.big < 0 && size < o.bigSize) {
      B.big = bigs.length;
      const g = {
        u: su,
        v: sv,
        size,
        dm,
        k: k0,
        g: B.g,
        r: R(),
        t: rr(-1, 1),
        age: clamp(B.age + rr(-0.25, 0.25), 0, 1),
        stop: Math.exp(rr(-0.5, 0.5)),
        d: 0,
        tu: 0,
        tv: 0,
        rough: 0,
      };
      if (o.onBig) o.onBig(g);
      bigs.push(g);
      if (g.d || g.tu || g.tv)
        for (let q = a; q < b; q++) {
          const k = idx[q];
          off[k] += g.d + g.tu * (U(k) - su) + g.tv * (V(k) - sv);
        }
      B.age = g.age;
      B.t += g.t;
      B.stop = g.stop;
      B.rough = g.rough;
      B.rot += g.rot || 0;
    }
    dm = sat(dm + (B.rough || 0));
    const stop = Math.max(o.min, o.calm * Math.pow(o.broken / o.calm, dm) * B.stop * Math.exp(rr(-0.4, 0.4)));
    let faint = B.faint;
    if (!faint && size < stop) faint = size > (o.faintMin ?? 1e9) && R() < (o.faint ?? 0) ? 1 : -1;
    let leaf = faint < 0 || (faint > 0 && (size < o.faintMin || faint > (o.faintN ?? 4))) || n < 8 || B.lev > 26;
    if (!leaf) {
      let best = -1,
        bs = 0,
        be0 = 0,
        be1 = 0,
        bl0 = 0,
        bl1 = 0,
        bnx = 0,
        bny = 0,
        ban = 0;
      const master = size > o.bigSize * 0.8;
      const as = faint ? mix(asp, 1.5, 0.6) : mix(asp, o.asp2 ?? asp, dm);
      for (let s = 0; s < sets.length; s++) {
        const S = sets[s];
        if (S.kind === 2 && size > o.bigSize * (o.obl ?? 1.3)) continue;
        const an =
          S.a +
          B.rot +
          (R() + R() - 1) * (S.sp ?? 0.08) * (master ? 0.8 : 1.2 + dm) * (S.kind === 1 ? (o.cjit ?? 1) : 1);
        const nx = -Math.sin(an),
          ny = Math.cos(an);
        let e0 = 1e9,
          e1 = -1e9,
          l0 = 1e9,
          l1 = -1e9;
        for (let q = a; q < b; q += stp) {
          const k = idx[q],
            u = U(k) - su,
            v = V(k) - sv,
            e = u * nx + v * ny,
            l = v * nx - u * ny;
          if (e < e0) e0 = e;
          if (e > e1) e1 = e;
          if (l < l0) l0 = l;
          if (l > l1) l1 = l;
        }
        const ext = (e1 - e0) * (S.kind === 0 ? as : 1);
        let w = S.w * (o.pick ? -Math.log(1 - R() * 0.999) : 0.25 + 1.5 * R());
        if (S.kind === 1) w *= mix(o.cross ?? 1, 1, faint ? 0.3 : dm);
        else if (S.kind === 2) w *= mix(o.obw ?? 1, 1, dm);
        if (master) w *= S.kind === 0 ? (B.lev < 2 ? (o.persist ?? 4) : 1.5) : (o.mcross ?? 1);
        else if (s === B.last) w *= o.again ?? 0.45;
        const sco = o.pick ? Math.pow(ext, ex + (o.ex2 ?? 0) * dm) * w : ext * ext * w;
        if (sco > bs && e1 - e0 > cell * 3) {
          bs = sco;
          best = s;
          be0 = e0;
          be1 = e1;
          bl0 = l0;
          bl1 = l1;
          bnx = nx;
          bny = ny;
          ban = an;
        }
      }
      if (best < 0) leaf = true;
      else {
        const S = sets[best],
          nx = bnx,
          ny = bny,
          span = be1 - be0,
          len = Math.max(bl1 - bl0, cell),
          lm = (bl0 + bl1) / 2;
        const t =
          S.kind === 2
            ? R() < 0.5
              ? rr(0.12, 0.4)
              : rr(0.6, 0.88)
            : R() < 0.4
              ? R() < 0.5
                ? rr(0.15, 0.32)
                : rr(0.68, 0.85)
              : rr(0.3, 0.7);
        const at = mix(be0, be1, t);
        const L = Math.ceil(len / cell) + 2,
          tr = F32(L),
          sA = F32(L),
          sC = F32(L);
        const lim = Math.min(span * 0.22, (at - be0) * 0.6, (be1 - at) * 0.6, 14 * sc) * (faint ? 0.5 : 1);
        const run = Math.max(rr(30, 70) * sc * (o.run ?? 1), len * 0.25);
        let x = 0,
          y = wander ? rr(-0.4, 0.4) * lim : 0;
        const many = len > run * 1.3;
        while (x < L) {
          let l = run * rr(0.5, 1.6),
            sl = rr(-0.06, 0.06);
          if (wander && !faint && R() < wander) {
            const T = sets[(R() * sets.length) | 0];
            let da = Math.atan(Math.tan(T.a - ban));
            if (Math.abs(da) < 0.2 || Math.abs(da) > 0.7) da = rr(0.25, 0.5) * (R() < 0.5 ? 1 : -1);
            sl = Math.tan(da);
            if (Math.abs(y) > lim * 0.5) sl = -Math.sign(y) * Math.abs(sl);
            l = Math.min(l, (lim * rr(0.5, 1.3)) / Math.abs(sl));
          }
          const m = Math.max(2, Math.round(l / cell)),
            am = many && !faint ? (R() < 0.15 ? 0.15 : rr(0.5, 1.4)) : 1,
            cm = R() < 0.6 ? rr(0.4, 1) : 0.1;
          for (let q = 0; q < m && x < L; q++, x++) {
            y = clamp(y + sl * cell, -lim, lim);
            tr[x] = y;
            sA[x] = am;
            sC[x] = cm;
          }
          if (many && R() < 0.2) y = clamp(y + rr(-1, 1) * Math.min(lim * 0.5, 3 * sc), -lim, lim);
        }
        const bow = S.kind === 1 && o.pick && R() < 0.4 ? (rr(-0.05, 0.05) * 4) / len : 0;
        const g = o.gain(size, dm);
        const steep = Math.abs(nx) > 0.7;
        const sgn = steep ? (R() < 0.5 ? 1 : -1) : (R() < (o.ledge ?? 0.7) ? -1 : 1) * (ny > 0 ? 1 : -1);
        const kw = S.kind === 1 ? (o.cw ?? 1) : 1;
        const amp = faint
          ? rr(0.15, 0.5) * sc * sgn * (o.famp ?? 1)
          : Math.min(o.cap ?? 5, o.amp * size) * g * kw * (0.2 + 2.1 * R() ** 2.2) * sgn;
        const tl = faint ? 0.04 * (o.famp ?? 1) : o.tilt * g * Math.min(1.3, Math.sqrt((o.tref ?? 20) / size));
        const t1u = rr(-1, 1) * tl,
          t1v = rr(-0.6, 0.6) * tl,
          t2u = rr(-1, 1) * tl,
          t2v = rr(-0.6, 0.6) * tl;
        let f0 = -1,
          f1 = 2;
        const fr = rr(0.15, 0.4);
        const pf = faint
          ? 0.95
          : master
            ? steep
              ? (o.mfade ?? 0.4)
              : 0.95
            : (o.fade ?? 0.6) + (steep ? 0 : 0.3) - 0.5 * dm;
        if (R() < pf) {
          const m = R(),
            Lf = faint ? rr(0.25, 0.55) : steep || dm > 0.4 ? rr(0.4, 0.85) : rr(0.25, 0.6);
          if (m < 0.4) f1 = Lf;
          else if (m < 0.8) f0 = 1 - Lf;
          else {
            f0 = rr(0.1, 0.9 - Lf * 0.8);
            f1 = f0 + Lf * 0.8;
          }
        }
        const c1 = (be0 + at) / 2,
          c2 = (be1 + at) / 2,
          w1 = Math.max(cell, at - be0),
          w2 = Math.max(cell, be1 - at);
        const ramp = !faint && R() < (o.ramp ?? 0.35) ? 1 / (span * rr(0.3, 0.8)) : 0;
        const ease = o.pick ? 0.6 * (1 - dm) : 0;
        const crack = !faint && R() < (master ? 0.45 : (o.crack ?? 0.15) * (0.4 + 1.4 * dm)) ? rr(0.35, 1) : 0,
          cw = Math.max(cell * 1.5, Math.min(2.6 * sc, size * 0.025 * rr(0.5, 1.6)));
        const ln = faint ? rr(0.1, 0.35) : master ? rr(0.3, 0.75) : rr(0.05, 0.45) * (0.5 + dm),
          lw = Math.max(cell * 1.3, 1.1 * sc);
        const lip = Math.max(cell * 1.6, Math.abs(amp) * 0.7);
        const dt = rr(-1, 1) * o.tone * (faint ? 0.5 : 1);
        const younger = !faint && R() < 0.04 + 0.12 * dm ? rr(0.1, 0.3) : 0;
        const strong = !faint && Math.abs(amp) > 0.6 * sc;
        let lo = a,
          hi = b - 1;
        while (lo <= hi) {
          const k = idx[lo],
            u = (k % nu) * cell - su,
            v = ((k / nu) | 0) * cell - sv,
            l = v * nx - u * ny,
            e = u * nx + v * ny,
            ll = l - lm;
          let si = ((l - bl0) / cell) | 0;
          si = si < 0 ? 0 : si >= L ? L - 1 : si;
          const q1 = (l - bl0) / len;
          const d = e - at - tr[si] - bow * ll * ll;
          const f = sat((q1 - f0) / fr) * sat((f1 - q1) / fr),
            sa = sA[si],
            ad = d < 0 ? -d : d;
          if (strong && f > 0.4 && sa > 0.3 && ad < edge[k]) edge[k] = ad;
          if (ad < lw) {
            const c = Math.min(1, 1.5 * (1 - ad / lw)) * ln * f * Math.min(1, sa);
            if (c > line[k]) line[k] = c;
          }
          let z = (d < 0 ? -0.5 : 0.5) * amp * f * sa * (ad < lip ? ad / lip : 1);
          if (ramp) z *= 1.5 * Math.max(0, 1 - ad * ramp);
          if (crack && ad < cw) {
            const c = (1 - ad / cw) * crack * f * sC[si];
            z -= c * cw;
            if (c > open[k]) open[k] = c;
          }
          const tf = f * (1 - ease * 0.7 * sat(ad / (d < 0 ? w1 : w2))) * Math.min(1, 0.3 + ad / (cell * 1.5));
          if (d < 0) {
            const px = (e - c1) * nx - ll * ny,
              py = (e - c1) * ny + ll * nx;
            off[k] += z + (t1u * px + t1v * py) * tf;
            lo++;
          } else {
            const px = (e - c2) * nx - ll * ny,
              py = (e - c2) * ny + ll * nx;
            off[k] += z + (t2u * px + t2v * py) * tf;
            idx[lo] = idx[hi];
            idx[hi] = k;
            hi--;
          }
        }
        if (lo - a > 2 && b - lo > 2) {
          const g0 = Math.max(0, f0),
            g1 = Math.min(1, f1),
            gm = bl0 + (len * (g0 + g1)) / 2;
          if (!faint) share[best] += len * (g1 - g0);
          if (strong)
            traces.push({
              u: su + at * nx - gm * ny,
              v: sv + at * ny + gm * nx,
              du: -ny,
              dv: nx,
              len: len * (g1 - g0),
              amp,
              kind: S.kind,
              dm,
            });
          const nf = faint ? faint + 1 : 0,
            rough = B.rough || 0,
            sp1 = Math.exp(rr(-0.3, 0.3));
          stack.push({
            a,
            b: lo,
            lev: B.lev + 1,
            t: B.t - dt * 0.5,
            age: sat(B.age + rr(-0.05, 0.05) - (sgn > 0 ? younger : 0)),
            big: B.big,
            stop: B.stop * sp1,
            last: best,
            g: B.g,
            faint: nf,
            rot: B.rot,
            rough,
          });
          stack.push({
            a: lo,
            b,
            lev: B.lev + 1,
            t: B.t + dt * 0.5,
            age: sat(B.age + rr(-0.05, 0.05) - (sgn < 0 ? younger : 0)),
            big: B.big,
            stop: B.stop / sp1,
            last: best,
            g: B.g,
            faint: nf,
            rot: B.rot,
            rough,
          });
          continue;
        }
      }
    }
    const L = { u: su, v: sv, size, dm, t: B.t, age: B.age, r: R(), d: 0, big: B.big, k: k0, a, b };
    if (o.onLeaf) o.onLeaf(L);
    const li = leaves.length;
    leaves.push(L);
    for (let q = a; q < b; q++) {
      const k = idx[q];
      id[k] = li;
      big[k] = B.big;
      tone[k] = L.t;
      age[k] = L.age;
      off[k] += L.d;
    }
  }
  return { off, tone, age, edge, line, open, id, big, leaves, bigs, traces, idx, share };
}
