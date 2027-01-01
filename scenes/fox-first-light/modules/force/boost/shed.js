const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const isArr = (a) => a && a.length >= 3 && isFinite(a[0] + a[1] + a[2]);
function flyP(p, v, k, t) {
  const e = (1 - Math.exp(-k * t)) / k,
    tv = -9.81 / k;
  return [p[0] + v[0] * e, p[1] + tv * t + (v[1] - tv) * e, p[2] + v[2] * e];
}

function picker(items, wf) {
  const cdf = [];
  let tot = 0;
  for (const it of items) {
    tot += Math.max(0, wf(it) || 0);
    cdf.push(tot);
  }
  const pick = (u) => {
    const x = u * tot;
    let a = 0,
      b = cdf.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (cdf[m] <= x) a = m + 1;
      else b = m;
    }
    return items[a];
  };
  pick.ok = tot > 0;
  return pick;
}

function analyse(api, R, name) {
  const { fox, P, H, S, HZ, NT, sc, act, at, velAt, g3, skinD, D, duration } = api;
  const gain = clamp(+(P.shedGain ?? 1) || 0, 0, 4);
  api.keep(api.emits, (e) => e.ownGen || (e[13] !== 1 && e[13] !== 2));
  api.stat.shed = 0;
  if (!(gain > 0) || P.coatOn === false || !act || !act.length) return null;
  const ci = (i) => clamp(i | 0, 2, NT - 3);
  const ev = (t) => {
    try {
      return (fox.evaluate && fox.evaluate(clamp(t, 0, duration))) || {};
    } catch (e) {
      return {};
    }
  };
  const U = sc / 0.76,
    Uv = Math.sqrt(U);
  const isHead = (g) => g === 1 || g === 6 || g === 2;
  const src = act.filter((p) => [0, 1, 2, 5, 6].includes(p.g) && p.X);
  if (!src.length) return null;
  const tImp = api.imp ? api.tImp : NaN;
  let s0 = 0;
  if (isFinite(tImp)) s0 = ci((tImp - 0.1) * HZ);
  else {
    let first = NT;
    const st = Math.max(1, Math.floor(src.length / 80));
    for (let n = 0; n < src.length; n += st) {
      const X = src[n].X;
      for (let i = 0; i < first; i += 4)
        if (H(X[i * 3], X[i * 3 + 2]) - X[i * 3 + 1] > 0.05 * U) {
          first = ci(i - 12);
          break;
        }
    }
    if (first >= NT) return null;
    s0 = first;
  }
  const cue = (api.events?.shakes || []).find((w) => w[1] > w[0] && w[0] * HZ > s0);
  const reach = cue ? Math.min(cue[1] + 0.3, s0 / HZ + 8) : 0;
  const lim = Math.max(ci(s0 + 5 * HZ), ci(reach * HZ));
  const known = api.eyes && api.eyes.length && len(api.noseC) > 0;
  let ec = [0, 0, 0];
  if (known) for (const e of api.eyes) ec = madd(ec, e, 1 / api.eyes.length);
  const rf = known ? nrm([api.noseC[0] - ec[0], 0, api.noseC[2] - ec[2]]) : [1, 0, 0],
    rl = cross(rf, [0, 1, 0]);
  const depth = (X, i) => H(X[i * 3], X[i * 3 + 2]) - X[i * 3 + 1];
  let patches = [];
  const hold = Math.round(0.3 * HZ);
  for (const pr of src) {
    const X = pr.X;
    let d = 0,
      iD = -1;
    for (let i = s0; i < lim; i += 3) {
      const h = depth(X, i);
      if (h > d) {
        d = h;
        iD = i;
      } else if (d > 0.03 * U && h < -0.1 * U) break;
    }
    if (d < 0.023 * U) continue;
    let out = -1;
    for (let i = iD; i < lim; i++) {
      if (depth(X, i) > 0.5 * Math.min(0.02 * U, d)) continue;
      let back = -1;
      for (let j = i + 3; j < Math.min(lim, i + hold); j += 3)
        if (depth(X, j) > 0.03 * U) {
          back = j;
          break;
        }
      if (back < 0) {
        out = i;
        break;
      }
      i = back;
    }
    if (out < 0 || api.room(pr.v) < 0.008 * sc) continue;
    const g = pr.g,
      r = g3(pr.v, 0),
      n0 = nrm(g3(pr.v, 4)),
      L = clamp(D[pr.v * 20 + 3] || 0, 0, 0.07 * U);
    const ve = len(velAt(X, ci(out + 3)));
    patches.push({
      pr,
      X,
      v: pr.v,
      g,
      face: isHead(g),
      r,
      n0,
      d,
      out,
      te: out / HZ,
      L,
      side: dot(n0, rl),
      ve,
      lift: Math.max(pr.coat || 0, L * 0.6) + 0.008,
      load: 0.35 + 0.65 * sstep(0.03, 0.16, d / U),
      along: known ? dot(sub(r, ec), rf) / sc : 0,
    });
  }
  if (patches.length < 3) return null;
  const heads = patches.filter((c) => c.face),
    lead = heads.length > 5 ? heads : patches;
  const outs = lead.map((c) => c.te).sort((a, b) => a - b);
  const exit = outs[outs.length >> 1],
    exit0 = outs[Math.floor(outs.length * 0.1)];
  patches = patches.filter((c) => Math.abs(c.te - exit) < 2);
  let faceArea = 0,
    bodyArea = 0;
  for (const c of patches)
    if (c.face) faceArea += c.pr.area;
    else bodyArea += c.pr.area;
  for (const c of patches)
    c.w = c.load * c.pr.area * (c.face ? 0.5 / (faceArea || 1) : 0.5 / (bodyArea || 1)) * (c.g === 2 ? 0.5 : 1);
  const areaK = clamp(Math.sqrt((faceArea + bodyArea) / (sc * sc) / 0.2), 0.5, 1.2);
  let vExit = 0;
  for (const c of patches) vExit += c.w * c.ve;
  vExit /= patches.reduce((s, c) => s + c.w, 0) || 1;
  const exitK = clamp(0.6 + (0.6 * vExit) / Uv, 0.7, 1.3);
  const posAt = (c, t) => {
    const f = clamp(t * HZ, 1, NT - 3),
      i = f | 0,
      u = f - i,
      a = at(c.X, i);
    return madd(a, sub(at(c.X, i + 1), a), u);
  };
  const nAt = (c, t) => skinD(c.v, ci(Math.round(t * HZ)), c.n0);
  const vAt = (c, t) => {
    const f = clamp(t * HZ, 2, NT - 3),
      i = f | 0,
      a = velAt(c.X, i);
    return madd(a, sub(velAt(c.X, i + 1), a), f - i);
  };
  const W = Math.round(0.13 * HZ);
  const drift = (c, i) => mul(sub(at(c.X, ci(i + W)), at(c.X, ci(i - W))), HZ / (ci(i + W) - ci(i - W)));
  const frames = new Map();
  const frame = (t) => {
    const key = Math.round(t * 15);
    let F = frames.get(key);
    if (F) return F;
    const i = ci((key / 15) * HZ),
      e = ev(i / HZ);
    let mid = [0, 0, 0],
      hd = [0, 0, 0],
      nh = 0;
    for (let n = 0; n < patches.length; n += 3) {
      const c = patches[n],
        q = at(c.X, i);
      mid = add(mid, q);
      if (c.face) {
        hd = add(hd, q);
        nh++;
      }
    }
    mid = mul(mid, 1 / Math.ceil(patches.length / 3));
    const a = isArr(e.com) ? [...e.com] : isArr(e.root) ? [...e.root] : mid;
    let b = isArr(e.head) ? [...e.head] : nh ? mul(hd, 1 / nh) : mid;
    if (len(sub(b, a)) < 0.05) b = mid;
    const ax = sub(b, a);
    let f = [ax[0], 0, ax[2]];
    if (len(f) < 1e-3) f = isArr(e.fwd) ? [e.fwd[0], 0, e.fwd[2]] : rf;
    f = nrm(f);
    F = { a, b, ax, f, l: cross(f, [0, 1, 0]) };
    frames.set(key, F);
    return F;
  };
  const radial = (t, p, n) => {
    const F = frame(t),
      l2 = dot(F.ax, F.ax) || 1,
      o = madd(F.a, F.ax, clamp(dot(sub(p, F.a), F.ax) / l2, 0, 1)),
      r = sub(p, o);
    return nrm(len(r) > 0.005 ? madd(nrm(r), n, 0.7) : n);
  };
  const jit = (v, s) => [v[0] + R.gauss() * s, v[1] + R.gauss() * s, v[2] + R.gauss() * s];
  const i0 = ci((exit0 - 0.1) * HZ),
    i1 = ci(Math.max(exit + 2.8, reach) * HZ),
    late = Math.max(0, i1 / HZ - exit - 2.8);
  const pick = (G, n) => G.filter((_, k) => k % Math.max(1, Math.floor(G.length / n)) === 0);
  const torso = patches.filter((c) => !c.face),
    skull = patches.filter((c) => c.g === 1 || c.g === 6);
  const samp = pick(skull.length > 5 ? skull : lead, 14),
    sampB = pick(torso, 8);
  const agit = new Float32Array(NT),
    flag = new Float32Array(NT);
  const measure = (G, i) => {
    let s = 0,
      n = 0;
    for (const c of G) {
      if (i < c.out) continue;
      const X = c.X,
        a = (i - 2) * 3,
        b = i * 3,
        e = (i + 2) * 3,
        k = (HZ * HZ) / 4;
      const acc =
        Math.hypot(X[e] - 2 * X[b] + X[a], X[e + 1] - 2 * X[b + 1] + X[a + 1], X[e + 2] - 2 * X[b + 2] + X[a + 2]) * k;
      if (acc > 600) continue;
      const hp = len(sub(velAt(X, i), drift(c, i)));
      s += Math.sqrt(0.5 * (acc / 12 / Uv) ** 2 + 0.5 * (hp / 0.4 / Uv) ** 2);
      n++;
    }
    return n >= G.length * 0.4 && n ? s / n : 0;
  };
  for (let i = i0; i <= i1; i++) agit[i] = Math.max(measure(samp, i), 0.8 * measure(sampB, i));
  if (ev(exit).shake != null)
    for (let i = i0; i <= i1; i += 3) {
      const f = +ev(i / HZ).shake || 0;
      if (f > 0.05) flag.fill(Math.min(1, f), i, Math.min(NT, i + 3));
    }
  if (!flag.some((f) => f > 0))
    for (const [a, b] of api.events?.shakes || [])
      if (b > a) flag.fill(0.8, clamp(Math.floor(a * HZ), 0, NT - 1), clamp(Math.ceil(b * HZ), 0, NT));
  const sm = new Float32Array(NT),
    sw = Math.max(1, Math.round(0.07 * HZ));
  for (let i = i0; i <= i1; i++) {
    let s = 0;
    for (let k = -sw; k <= sw; k++) s += agit[clamp(i + k, i0, i1)];
    sm[i] = s / (2 * sw + 1);
  }
  const level = (i) => sm[i] * (flag[i] ? 1.3 : 1);
  const bouts = [];
  let dose = 0;
  for (let i = i0; i <= i1; i++) {
    if (level(i) < 0.75) continue;
    let a = i,
      b = i,
      pk = 0;
    for (let j = i; j <= i1 && j - b < 0.2 * HZ; j++)
      if (level(j) >= 0.75) {
        b = j;
        pk = Math.max(pk, level(j));
      }
    i = b;
    if (b - a < 0.06 * HZ || pk < 1.05) continue;
    let dose1 = 0;
    for (let j = a; j <= b; j++) dose1 += Math.min(5, level(j) - 0.6) / HZ;
    const fade = 1 - 0.6 * sstep(1.6 + late, 2.8 + late, a / HZ - exit);
    bouts.push({ a: ci(a - 2), b: ci(b + 2), pk, dose: dose1 * fade });
    dose += dose1 * fade;
  }
  if (!bouts.length)
    for (let i = i0; i <= i1; i++) {
      if (!flag[i]) continue;
      let b = i,
        pk = 0,
        dose1 = 0;
      while (b < i1 && flag[b + 1]) b++;
      for (let j = i; j <= b; j++) {
        pk = Math.max(pk, sm[j]);
        dose1 += (flag[j] * clamp(0.4 + sm[j], 0.5, 1.5)) / HZ;
      }
      if (b - i >= 0.1 * HZ && b - i < 2.5 * HZ && pk > 0.25) bouts.push({ a: ci(i), b: ci(b), pk, dose: dose1 });
      i = b;
    }
  bouts.sort((x, y) => y.dose - x.dose);
  bouts.length = Math.min(bouts.length, 4);
  bouts.sort((x, y) => x.a - y.a);
  dose = bouts.reduce((s, q) => s + q.dose, 0);
  const busy = bouts.reduce((s, q) => s + (q.b - q.a) / HZ, 0);
  const throwK = !dose ? 0 : Math.min(1.15 * (1 - Math.exp(-Math.pow(dose / 1.1, 0.75))), 0.12 + 0.9 * busy);
  const strokes = [];
  const wide = picker(patches, (c) => c.w);
  const pool = [...new Set(Array.from({ length: 120 }, (_, i) => wide((i + 0.5) / 120)))];
  for (const B of bouts) {
    let ref = patches[0],
      best = -1;
    const pks = [];
    for (const c of samp.concat(sampB)) {
      let m = 0;
      for (let i = B.a; i <= B.b; i++) m = Math.max(m, len(sub(velAt(c.X, i), drift(c, i))));
      pks.push(m);
      if (samp.includes(c) && m > best) {
        best = m;
        ref = c;
      }
    }
    pks.sort((x, y) => x - y);
    B.v = clamp(pks[Math.floor(pks.length * 0.85)] || 1, 0.4, 6);
    const hpAt = (i) => sub(velAt(ref.X, i), drift(ref, i));
    const C = [0, 0, 0, 0, 0, 0];
    for (let i = B.a; i <= B.b; i++) {
      const v = hpAt(i);
      C[0] += v[0] * v[0];
      C[1] += v[0] * v[1];
      C[2] += v[0] * v[2];
      C[3] += v[1] * v[1];
      C[4] += v[1] * v[2];
      C[5] += v[2] * v[2];
    }
    let ax = nrm([1, 0.3, 0.7]);
    for (let k = 0; k < 20; k++)
      ax = nrm([
        C[0] * ax[0] + C[1] * ax[1] + C[2] * ax[2] + 1e-9,
        C[1] * ax[0] + C[3] * ax[1] + C[4] * ax[2],
        C[2] * ax[0] + C[4] * ax[1] + C[5] * ax[2],
      ]);
    const raw = [];
    let cur = null;
    for (let i = B.a; i <= B.b; i++) {
      const s = dot(hpAt(i), ax),
        sg = s > 0 ? 1 : -1;
      if (!cur || cur.sg !== sg || i - cur.a > 0.2 * HZ) {
        cur = { sg, a: i, b: i, i, s: 0 };
        raw.push(cur);
      }
      cur.b = i;
      if (Math.abs(s) > cur.s) {
        cur.s = Math.abs(s);
        cur.i = i;
      }
    }
    const mx = Math.max(1e-6, ...raw.map((s) => s.s)),
      good = raw.filter((s) => s.b - s.a >= 2 && s.s > 0.25 * mx);
    if (!good.length) good.push({ sg: 1, a: B.a, b: B.b, i: (B.a + B.b) >> 1, s: mx });
    const act1 = pool.map((c) => {
      let m = 0;
      for (let i = Math.max(B.a, c.out); i <= B.b; i += 2)
        m = Math.max(m, Math.min(8, len(sub(velAt(c.X, i), drift(c, i)))));
      return { c, m: clamp(m / B.v, 0, 1.3) };
    });
    const sum = good.reduce((s, q) => s + 0.4 + q.s / mx, 0),
      share = (B.dose + 0.02) / (dose + 0.02 * bouts.length);
    good.forEach((s, k) =>
      strokes.push({
        ...s,
        t: s.i / HZ,
        ta: s.a / HZ,
        tb: (s.b + 1) / HZ,
        e: s.s / mx,
        dir: mul(ax, s.sg),
        share: (share * (0.4 + s.s / mx)) / sum,
        vRef: B.v,
        act: act1,
      }),
    );
  }
  let acc = 0;
  for (const s of strokes) {
    s.u = clamp(acc + s.share / 2, 0, 1);
    acc += s.share;
  }
  const peakOf = (c, s) => {
    const key = s.i * 1e5 + c.v;
    if (pkm.has(key)) return pkm.get(key);
    const r = findPeak(c, s);
    pkm.set(key, r);
    return r;
  };
  const pkm = new Map();
  const findPeak = (c, s) => {
    let b = s.i,
      m = -1;
    const dr = drift(c, s.i);
    for (let i = ci(s.a - 2); i <= ci(s.b + 3); i++) {
      const q = len(sub(velAt(c.X, i), dr));
      if (q > m) {
        m = q;
        b = i;
      }
    }
    return b / HZ;
  };
  const drs = new Map();
  const swing = (c, t, s, target) => {
    const key = s.i * 1e5 + c.v;
    let dr = drs.get(key);
    if (!dr) drs.set(key, (dr = drift(c, s.i)));
    return madd(mul(sub(vAt(c, t), dr), clamp(Math.pow((target * Uv) / s.vRef, 0.75), 0.75, 2.0)), dr, 0.6);
  };
  const buf = [];
  const floorFor = (t, p, v, k) => {
    let gnd = S(p[0], p[2], t + 0.3);
    for (let j = 0; j < 2; j++) {
      const h = Math.max(0.02, p[1] - gnd),
        tv = clamp((v[1] + Math.sqrt(v[1] * v[1] + 19.6 * h)) / 9.81, 0.05, 1),
        q = flyP(p, v, k, tv);
      gnd = S(q[0], q[2], t + tv);
    }
    return Math.min(gnd, p[1] - 0.02);
  };
  const emit = (t, p, v, o) => {
    if (!(t >= 0 && t < duration) || !isFinite(p[0] + p[1] + p[2] + v[0] + v[1] + v[2])) return;
    if (p[1] < S(p[0], p[2], t) + 0.015) return;
    o.floor = floorFor(t, p, v, o.mode === 4 ? 1.1 : o.mode === 0 ? 2.6 : 3);
    if (o.cut) o.floor = Math.max(o.floor, flyP(p, v, 1.1, o.cut)[1]);
    buf.push([t, p, v, o]);
  };
  const commit = (cap = 660) => {
    buf.sort((a, b) => a[0] - b[0]);
    let pk = 0;
    for (let i = 0, j = 0; i < buf.length; i++) {
      while (buf[i][0] - buf[j][0] > 1.05) j++;
      pk = Math.max(pk, i - j + 1);
    }
    const keepF = Math.min(1, cap / Math.max(1, pk));
    let a = 0.5,
      live = 0,
      j = 0;
    const ts = [];
    for (const [t, p, v, o] of buf) {
      a += keepF;
      if (a < 1) continue;
      a -= 1;
      if (keepF < 1) {
        o.amount = Math.min(1, o.amount / keepF);
        o.powder = (o.powder || 0) / keepF;
      }
      api.emit(t, p, v, o);
      const e = api.emits[api.emits.length - 1];
      if (e) e.ownGen = name;
      ts.push(t);
      while (t - ts[j] > 1.05) j++;
      live = Math.max(live, ts.length - j);
    }
    Object.assign(api.stat, {
      shed: ts.length,
      shedPeak: live,
      shedStrokes: strokes.length,
      shedExit: +exit.toFixed(2),
      shedThrow: +throwK.toFixed(2),
      shedWin: bouts.map((b) => (b.a / HZ).toFixed(2) + '-' + (b.b / HZ).toFixed(2)).join(','),
    });
  };
  const onExit = (n, wf, fn) => {
    const pk = picker(patches, (c) => wf(c) * (0.6 + Math.min(c.ve, 1.5)));
    if (!pk.ok) return;
    for (let j = 0, m = Math.floor(n * exitK + R()); j < m; j++) {
      const c = pk((j + R()) / m),
        up = sstep(-0.3, 0.8, c.n0[1]);
      fn(c, c.te + 0.06 + (0.4 + 0.4 * up) * Math.pow(R(), 1.4), c.load);
    }
  };
  const onDrip = (n, wf, fn) => {
    const pk = picker(patches, wf);
    if (!pk.ok) return;
    const a = exit + 0.1,
      last = bouts.length ? bouts[bouts.length - 1].b / HZ : exit,
      b = Math.max(exit + 1.8, Math.min(last, exit + 2.6) + 0.9);
    const extra = 1 + 0.7 * throwK;
    scatter(
      R,
      a,
      b,
      n * extra,
      (t) => {
        let w =
          (0.25 + 0.75 * Math.exp(-Math.max(0, t - exit - 0.5) / 0.8)) *
          (0.3 + 0.7 * sstep(a, a + 0.4, t)) *
          (1 - sstep(1.3, 1.8, t - exit));
        for (const q of bouts) {
          const d = t - (q.b / HZ - 0.25);
          if (d > 0)
            w += 0.6 + 0.8 * throwK * (d < 0.12 ? d / 0.12 : Math.exp(-(d - 0.12) / 0.4)) * (1 - sstep(0.7, 1.1, d));
        }
        return w;
      },
      (t, u) => {
        let c = pk(R());
        for (let k = 0; k < 3 && c.te > t - 0.1; k++) c = pk(R());
        if (c.te <= t - 0.1) fn(c, t, u);
      },
      48,
    );
  };
  return {
    gain: gain * areaK,
    throwK,
    strokes,
    Uv,
    sc,
    posAt,
    nAt,
    vAt,
    swing,
    frame,
    radial,
    jit,
    emit,
    commit,
    peakOf,
    onExit,
    onDrip,
  };
}

function scatter(R, a, b, n, weight, fn, bins = 40) {
  if (!(b > a) || !(n > 0)) return;
  const idx = [...Array(bins).keys()],
    cdf = picker(idx, (k) => weight(a + ((k + 0.5) / bins) * (b - a)));
  if (!cdf.ok) return;
  const m = Math.floor(n + R());
  for (let k = 0; k < m; k++) fn(a + ((cdf((k + R()) / m) + R()) / bins) * (b - a), k / Math.max(1, m - 1));
}

function mottle(R, f) {
  const ph = [0, 1, 2, 3].map(() => R() * 6.28);
  return (p) =>
    clamp(
      0.55 +
        0.5 *
          (Math.sin(p[0] * f + ph[0]) * Math.sin(p[1] * f * 1.3 + ph[1]) +
            Math.sin(p[2] * f * 1.1 + p[0] * f * 0.6 + ph[2])) +
        0.2 * Math.sin(p[1] * f * 2.1 + ph[3]),
      0.05,
      1.4,
    );
}

export default function shedC(api) {
  const R = api.rng((api.seed || 1) * 6151 + 303);
  const A = analyse(api, R, 'shedC');
  if (!A) return;
  const cue = (api.events?.shakes || []).find((w) => w[1] > w[0] && w[0] > api.tImp);
  if (cue) {
    const kept = A.strokes.filter((s) => s.t > cue[0] - 0.08 && s.t < cue[1] + 0.1);
    if (kept.length > 1) {
      const tot = kept.reduce((a, s) => a + s.share, 0);
      let acc = 0;
      for (const s of kept) {
        s.share /= tot;
        s.u = acc + s.share / 2;
        acc += s.share;
      }
      A.strokes.splice(0, A.strokes.length, ...kept);
    }
  }
  const LIFT = api.P.fanLift ?? 0.28,
    ALONG = api.P.fanAlong ?? 0.4,
    FAST = api.P.fanFast ?? 1.2;
  const { gain: k, strokes, posAt, nAt, vAt, radial, jit, emit, frame, sc, Uv } = A;
  const mot = mottle(R, 30 / sc);
  const fore = (c) => (c.face ? 1.2 : 1 - 0.95 * sstep(0.18, 0.32, -c.along));
  const sgn = () => (R() < 0.5 ? -1 : 1);
  const ahead = (d, F, lim) => {
    const b = dot(d, F.f);
    return b < lim ? madd(d, F.f, (lim - b) * 0.9) : d;
  };
  const cluster = (t, p, v, m, core = true) => {
    const sp = len(v);
    emit(t, p, v, {
      mode: 1,
      spread: 0.05 + 0.02 * sp,
      size: 0.005 + 0.003 * m,
      tail: 0.16,
      amount: 0.6 + 0.35 * m,
      powder: 0,
    });
    emit(t + 0.012, p, jit(mul(v, 0.9), 0.08), {
      mode: 1,
      spread: 0.06 + 0.03 * sp,
      size: 0.007,
      tail: 0.22,
      amount: 0.5 + 0.4 * m,
      powder: 0,
    });
    if (!core) return;
    const vh = [v[0], clamp(v[1], -0.6, 0.55), v[2]],
      cut = R.range(0.17, 0.23);
    emit(t, p, vh, { mode: 4, spread: 0.025, size: 0.004, tail: 0.06, amount: 0.2 + 0.2 * m, powder: 0, cut });
    const q = flyP(p, vh, 1.1, cut * 0.85),
      e = Math.exp(-1.1 * cut * 0.85);
    emit(t + cut * 0.85, q, [vh[0] * e * 0.8, (-8.9 + (vh[1] + 8.9) * e) * 0.6, vh[2] * e * 0.8], {
      mode: 1,
      spread: 0.14,
      size: 0.008,
      tail: 0.3,
      amount: 0.25 + 0.2 * m,
      powder: 0,
    });
  };
  A.onExit(
    90 * k,
    (c) => c.w * mot(c.r) * fore(c) * (1 - 0.4 * sstep(0.5, 0.95, c.n0[1])),
    (c, t, load) => {
      const n = nAt(c, t),
        p0 = posAt(c, t),
        p = madd(p0, n, c.lift),
        rad = ahead(radial(t, p0, n), frame(t), -0.2);
      const v = jit(madd(mul(vAt(c, t), 0.8), rad, R.range(0.4, 0.85) * Uv), 0.1),
        r = R();
      if (r < 0.5)
        emit(t, p, madd(v, [0, 1, 0], 0.35), {
          mode: 2,
          spread: 0.12,
          size: sgn() * R.range(0.2, 0.5),
          tail: 0.5,
          amount: R.range(0.7, 1),
          powder: 0,
        });
      else if (r < 0.8) cluster(t, p, v, R.range(0.2, 0.8) * (0.6 + 0.4 * load), R() < 0.6);
      else
        emit(t, p, [v[0], Math.min(v[1], 0.2) - 0.2, v[2]], {
          mode: 0,
          spread: 0.1,
          size: 0.012,
          tail: 0.6,
          amount: R.range(0.45, 0.7),
          powder: 0,
        });
    },
  );
  A.onDrip(
    28 * k,
    (c) => c.w * mot(c.r) * fore(c) * (1 - sstep(0.1, 0.7, c.n0[1])) * (c.face ? 1.5 : 1),
    (c, t, u) => {
      const n = nAt(c, t),
        p = madd(posAt(c, t), n, c.lift + 0.005),
        v = jit(madd(mul(vAt(c, t), 0.7), n, R.range(0.15, 0.4)), 0.06);
      v[1] = Math.min(v[1], 0) - 0.2;
      const r = R();
      if (r < 0.4) {
        emit(t, p, v, {
          mode: 4,
          spread: 0.04,
          size: 0.005,
          tail: 0.2,
          amount: R.range(0.14, 0.26) * (1 - 0.3 * u),
          powder: 0,
          cut: 0.3,
        });
        if (R() < 0.4) {
          const t2 = t + R.range(0.05, 0.1);
          emit(t2, madd(posAt(c, t2), n, c.lift), v, {
            mode: 1,
            spread: 0.08,
            size: 0.008,
            tail: 0.3,
            amount: 0.5,
            powder: 0,
          });
        }
      } else if (r < 0.7)
        emit(t, p, madd(v, n, 0.2), { mode: 2, spread: 0.12, size: sgn() * 0.35, tail: 0.5, amount: 0.7, powder: 0 });
      else emit(t, p, v, { mode: 1, spread: 0.1, size: 0.01, tail: 0.4, amount: 0.8, powder: 0 });
    },
  );
  strokes.forEach((s, i) => {
    s.w =
      s.share * (0.5 + 0.5 * sstep(0.25, 0.85, s.e)) * (1.5 - 1.0 * s.u) * (i % 2 ? 0.35 : 1.3) * R.range(0.85, 1.15);
  });
  const wsum = strokes.reduce((a, s) => a + s.w, 0) || 1;
  const busy = strokes.reduce((a, s) => a + (s.tb - s.ta), 0);
  const budget = Math.min(300 * A.throwK, 320 * Math.max(0.35, busy)) * k,
    heavyN = 12 * k * A.throwK;
  const source = (c) => (c.face ? fore(c) * 0.5 * (1 - 0.9 * sstep(-0.02, 0.05, c.along)) : fore(c) * 1.5);
  const around = (d, F) => {
    const h = madd(d, F.f, -0.3 * Math.max(0, dot(d, F.f)) - 0.3 * Math.min(0, dot(d, F.f)));
    return nrm(h);
  };
  for (const s of strokes) {
    const F = frame(s.t),
      share = s.w / wsum,
      N = Math.min(Math.floor(budget * share + R()), Math.ceil(600 * k * Math.max(0.1, s.tb - s.ta)));
    if (!N) continue;
    const C = [];
    for (const q of s.act) {
      const c = q.c,
        f = source(c) * q.m * q.m;
      if (f < 0.02 || s.t < c.te) continue;
      const tp = A.peakOf(c, s),
        p = posAt(c, tp),
        n = nAt(c, tp),
        rad = radial(tp, p, n),
        vs = A.swing(c, tp, s, 2.2),
        vd = nrm(vs);
      C.push({
        c,
        tp,
        p,
        n,
        rad,
        vd,
        w: f * (0.5 + mot(c.r)) * (0.15 + sstep(-0.3, 0.6, dot(rad, vd))) * (0.2 + 0.8 * sstep(-0.5, 0.5, rad[1])),
      });
    }
    const pick = picker(C, (q) => q.w);
    if (!pick.ok) continue;
    let H0 = [0, 0, 0];
    for (const q of C) H0 = madd(H0, madd(mul(q.vd, 1.2), q.rad, 0.6), q.w * q.w);
    const side = dot(H0, F.l) || dot(s.dir, F.l);
    H0 = madd(nrm(H0), F.l, side < 0 ? -0.5 : 0.5);
    H0 = around(ahead(H0, F, -0.3), F);
    H0 = nrm([H0[0], clamp(H0[1] + 0.15 + LIFT, 0.1 + LIFT, 0.55 + LIFT), H0[2]]);
    const power = (0.85 + 0.2 * s.e) * clamp(0.75 + (0.12 * s.vRef) / Uv, 0.8, 1.0) * Uv;
    const L = [0, 1, 2, 3].map((i) => ({
      d: around(nrm(madd(jit(H0, 0.35), F.f, ALONG * [-1.3, -0.6, 0.2, 0.8][i] * R.range(0.7, 1.3))), F),
      s: R.range(0.75, 1.2),
      t: R.gauss() * 0.015,
    }));
    for (let j = 0; j < N; j++) {
      const q = pick(R()),
        l = L[j & 3],
        wide = j % 3 === 0;
      const t = q.tp + l.t + clamp(R.gauss() * 0.022, -0.04, 0.06);
      let d = wide
        ? add(madd(mul(q.rad, 1.0), q.vd, 0.7), jit([0, 0, 0], 0.3))
        : add(madd(mul(l.d, 0.9), add(mul(q.rad, 0.6), mul(q.vd, 0.5)), 0.7), jit([0, 0, 0], 0.2));
      d = around(nrm(d), F);
      d = nrm([d[0], clamp(d[1] + (wide ? 0.15 : 0.05) + LIFT * 0.6, -0.1 + LIFT, 0.7 + LIFT), d[2]]);
      const speed = R.range(1.1, 1.9) * FAST * power * l.s * (wide ? 0.85 : 1),
        start = madd(madd(posAt(q.c, t), q.n, q.c.lift + 0.01 + R.range(0, 0.025)), d, 0.015),
        v = mul(d, speed);
      const sg = dot(nrm(cross(d, [0, 1, 0])), q.vd) >= 0 ? 1 : -1;
      if (R() < 0.55)
        emit(t - 0.02, start, v, {
          mode: 2,
          spread: wide ? 0.18 : R.range(0.12, 0.18),
          size: sg * R.range(0.3, 0.7),
          tail: 0.5,
          amount: wide ? 0.75 : 1,
          powder: 0,
        });
      else
        emit(t + R() * 0.03, start, mul(v, 0.95), {
          mode: 1,
          spread: wide ? 0.26 : R.range(0.16, 0.24),
          size: 0.016,
          tail: 0.55,
          amount: wide ? 0.7 : 1,
          powder: !q.c.face && R() < 0.35 ? R.range(0.6, 1.0) : 0,
        });
    }
    for (let j = 0, m = Math.floor(heavyN * share + R()); j < m; j++) {
      const q = pick(R()),
        l = L[j & 3],
        t = q.tp + clamp(R.gauss() * 0.02, -0.03, 0.05);
      let d = around(nrm(add(madd(mul(l.d, 0.8), add(q.vd, mul(q.rad, 0.7)), 0.6), jit([0, 0, 0], 0.15))), F);
      d = nrm([d[0], clamp(d[1] + 0.1 + LIFT * 0.5, -0.1 + LIFT, 0.5 + LIFT), d[2]]);
      cluster(
        t,
        madd(posAt(q.c, t), q.n, q.c.lift + 0.015),
        mul(d, R.range(1.0, 1.6) * FAST * power),
        R.range(0.2, 0.6),
        !q.c.face,
      );
    }
  }
  A.commit();
}
