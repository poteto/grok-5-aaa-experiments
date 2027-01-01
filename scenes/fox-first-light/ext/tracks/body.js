import { clamp, ss, xp, xd, sub, len, dir2 } from './util.js';

export const PART = { body: 0, head: 1, leg: 2, tail: 3, chest: 4, muzzle: 5, upper: 6 };

export function readBody(W, height, duration, t0 = -0.5, opt = {}) {
  const F = W.fox,
    H = F.hero,
    B = H?.body?.rest?.skinIndex && H.body.boneMatrices ? H.body : F;
  const M0 = F.motion || W.motion || {};
  const events = (F.contactEvents || M0.contactEvents || []).filter(
    (e) => e && isFinite(e.x) && isFinite(e.z) && isFinite(e.t0),
  );
  const beats = F.beats || M0.beats;
  const span = (c) => c && typeof c === 'object';
  const cues = [].concat(F.cues || M0.cues || []).filter(span);
  const list = [].concat(Array.isArray(beats) ? beats : beats?.beats || beats?.list || []).filter(span);
  if (!cues.length) cues.push(...list);
  const moments = F.beats?.moments || M0.beats?.moments || {};
  let win = {};
  try {
    win = W.physics?.windows || {};
  } catch {}
  const num = (...v) => v.find((x) => typeof x === 'number' && isFinite(x));
  const ed = opt.edit || beats?.edit || M0.beats?.edit;
  const edit =
    ed && isFinite(ed.t0) && isFinite(ed.t1) && ed.t1 > ed.t0
      ? { t0: ed.t0, t1: Math.min(ed.t1, duration) }
      : { t0: 0, t1: duration };
  const chanF = F.channels || M0.channels;
  const chan = (t) => {
    try {
      return (typeof chanF === 'function' ? chanF(t) : null) || {};
    } catch {
      return {};
    }
  };
  const evF = B.evaluate || F.evaluate;
  const ev = (t) => (evF ? evF(t) : null) || {};
  const R = B.rest,
    D = R?.data,
    NV = R?.vertexCount || 0,
    SI = R?.skinIndex,
    SW = R?.skinWeight,
    st = R?.stride || 20;
  const names = (B.bones || []).map((b) => (typeof b === 'string' ? b : b?.name || ''));
  const NB = B.boneCount || names.length || B.boneMatrices(0).length >> 4;
  const dom = new Uint16Array(NV);
  let y0 = 1e9,
    y1 = -1e9;
  const bc = Array.from({ length: NB }, () => ({ c: [0, 0, 0], n: 0, lo: 1e9, v: [] }));
  for (let v = 0; v < NV; v++) {
    let b = SI[v * 4],
      w = SW ? SW[v * 4] : 1;
    if (SW)
      for (let k = 1; k < 4; k++)
        if (SW[v * 4 + k] > w) {
          w = SW[v * 4 + k];
          b = SI[v * 4 + k];
        }
    dom[v] = b = Math.min(b, NB - 1);
    const o = v * st,
      q = bc[b];
    q.c[0] += D[o];
    q.c[1] += D[o + 1];
    q.c[2] += D[o + 2];
    q.n++;
    q.v.push(v);
    if (D[o + 1] < q.lo) q.lo = D[o + 1];
    y0 = Math.min(y0, D[o + 1]);
    y1 = Math.max(y1, D[o + 1]);
  }
  for (const q of bc) if (q.n) q.c = q.c.map((x) => x / q.n);
  if (!NV) {
    y0 = 0;
    y1 = 0.5;
  }
  const sc = clamp((y1 - y0) / 0.5, 0.5, 2.5);
  const find = (re) => names.findIndex((n) => re.test(n));
  const hb = find(/^head$/i),
    cb = find(/chest/i) >= 0 ? find(/chest/i) : find(/spine3/i),
    pb = find(/pelvis|hips/i);
  const HZ = 60,
    N = Math.ceil((duration - t0) * HZ) + 1,
    mats = new Array(N);
  const idx = (t) => clamp(Math.round((t - t0) * HZ), 0, N - 1),
    time = (i) => t0 + i / HZ;
  const mat = (i) => (mats[i] ||= Float32Array.from(B.boneMatrices(time(i))));
  const at = (t) => mat(idx(t));
  const hc = new Map();
  const G = (x, z) => {
    const k = (Math.round(x * 40) + 20000) * 40000 + Math.round(z * 40) + 20000;
    let h = hc.get(k);
    if (h === undefined) hc.set(k, (h = height(x, z)));
    return h;
  };
  let pawEv = events
    .filter((e) => e.kind === 'paw')
    .slice()
    .sort((a, b) => a.t0 - b.t0);
  if (!pawEv.length)
    try {
      pawEv = (W.physics?.stances || [])
        .filter((q) => q && isFinite(q.x) && isFinite(q.t0) && isFinite(q.t1))
        .map((q) => ({ kind: 'paw', leg: q.leg, t0: q.t0, t1: q.t1, x: q.x, z: q.z, radius: q.radius, depth: q.depth }))
        .sort((a, b) => a.t0 - b.t0);
    } catch {}
  const feet = [];
  const cand = [];
  for (let b = 0; b < NB; b++) {
    const q = bc[b];
    if (q.n < 4 || q.lo - y0 > 0.05 * sc) continue;
    if (/tail/i.test(names[b])) continue;
    cand.push({ b, p: [q.c[0], q.lo, q.c[2]], name: names[b] });
  }
  const named = cand.filter((c) => /toe|paw|foot|hoof/i.test(c.name));
  for (const c of (named.length >= 2 ? named : cand).slice(0, 8)) feet.push({ ...c, leg: null });
  const votes = {};
  for (const e of pawEv.filter((e) => e.t1 > t0 && e.t0 < duration).slice(0, 60)) {
    if (e.leg == null) continue;
    const m = at(clamp((e.t0 + e.t1) / 2, t0, duration));
    let best = -1,
      bd = 0.12;
    feet.forEach((f, i) => {
      const p = xp(m, f.b, ...f.p);
      const d = Math.hypot(p[0] - e.x, p[2] - e.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) {
      const V = (votes[e.leg] ||= {});
      V[best] = (V[best] || 0) + 1;
    }
  }
  const pairs = [];
  for (const l in votes) for (const i in votes[l]) pairs.push([votes[l][i], l, +i]);
  const used = new Set();
  for (const [, l, i] of pairs.sort((a, b) => b[0] - a[0]))
    if (!used.has(l) && feet[i].leg == null) {
      used.add(l);
      feet[i].leg = l;
    }
  for (const f of feet) {
    f.tr = new Float32Array(N * 4);
    const o = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      xp(mat(i), f.b, f.p[0], f.p[1], f.p[2], o);
      f.tr[i * 4] = o[0];
      f.tr[i * 4 + 1] = o[1];
      f.tr[i * 4 + 2] = o[2];
      f.tr[i * 4 + 3] = G(o[0], o[2]) - o[1];
    }
    f.front = /^(f|F)|front|fore/i.test(f.leg || f.name);
  }
  const footAt = (f, t) => {
    const i = idx(t) * 4;
    return [f.tr[i], f.tr[i + 1], f.tr[i + 2], f.tr[i + 3]];
  };
  const footVel = (f, t, h = 0.033) => {
    const a = footAt(f, t - h),
      b = footAt(f, t + h);
    return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h), (b[2] - a[2]) / (2 * h)];
  };
  let steps = [];
  for (const e of pawEv) {
    const f = feet.find((q) => q.leg != null && q.leg === String(e.leg));
    const s = {
      leg: e.leg,
      f,
      t0: e.t0,
      t1: Math.max(e.t1 ?? e.t0 + 0.3, e.t0 + 0.03),
      x: e.x,
      z: e.z,
      r: clamp(e.radius || 0.03, 0.02, 0.05),
      str: e.strength ?? 0.45,
      d: e.depth || 0.04,
      dir: e.dir,
      path: e.path,
      front: f ? f.front : /^F/i.test(e.leg || ''),
    };
    if (f && s.t1 > t0 && s.t0 < duration) {
      const p = footAt(f, clamp((Math.max(s.t0, t0) + Math.min(s.t1, duration)) / 2, t0, duration));
      const off = Math.hypot(p[0] - e.x, p[2] - e.z);
      if (off < 0.08) {
        s.x = p[0];
        s.z = p[2];
        s.d = p[3];
        s.tracked = true;
      } else if (off < 0.6) s.stray = true;
    }
    steps.push(s);
  }
  const inT = steps.filter((s) => s.t1 > t0 + 0.2 && s.t0 < duration - 0.2);
  if (feet.length >= 2 && inT.length > 8 && inT.filter((s) => s.tracked).length < 0.5 * inT.length) steps = [];
  const dwells = (f) => {
    const out = [];
    let a = -1;
    for (let i = 1; i < N; i++) {
      const o = i * 4,
        sp = Math.hypot(f.tr[o] - f.tr[o - 4], f.tr[o + 2] - f.tr[o - 2]) * HZ,
        on = f.tr[o + 3] > 0.005 && sp < 0.4;
      if (on && a < 0) a = i;
      if ((!on || i === N - 1) && a >= 0) {
        if (i - a > 4) {
          const p = footAt(f, time((a + i) >> 1));
          out.push({
            leg: f.leg ?? f.name,
            f,
            t0: time(a),
            t1: time(i),
            x: p[0],
            z: p[2],
            d: p[3],
            r: 0.03,
            str: 0.45,
            tracked: true,
            front: f.front,
          });
        }
        a = -1;
      }
    }
    return out;
  };
  if (!steps.length)
    for (const f of feet) {
      f.leg = f.name;
      steps.push(...dwells(f));
    }
  else if (steps.some((s) => s.stray)) {
    const stray = steps.filter((s) => s.stray);
    steps = steps.filter((s) => !s.stray);
    for (const f of new Set(stray.map((s) => s.f))) {
      const mine = steps.filter((s) => s.f === f);
      for (const d of dwells(f))
        if (
          stray.some((s) => s.f === f && d.t0 < s.t1 + 0.1 && d.t1 > s.t0 - 0.1) &&
          !mine.some((s) => d.t0 < s.t1 && d.t1 > s.t0)
        )
          steps.push(d);
    }
  }
  steps.sort((a, b) => a.t0 - b.t0);
  const last = {};
  for (const s of steps) {
    const k = s.leg ?? '_';
    if (s.leg != null && last[k]) {
      last[k].next = s;
      s.prev = last[k];
    }
    last[k] = s;
  }
  for (const s of steps) {
    const e = ev(clamp(s.t0, t0, duration)),
      fw = e.fwd || [1, 0, 0];
    let d = s.dir ? dir2(s.dir[0], s.dir[s.dir.length - 1]) : dir2(fw[0], fw[2]);
    s.face = d;
    const mv = (a, b) => {
      if (!a || !b) return null;
      const x = b.x - a.x,
        z = b.z - a.z,
        l = Math.hypot(x, z);
      return l > 0.06 && l < 2.4 ? { d: [x / l, z / l], l } : null;
    };
    s.inn = mv(s.prev, s);
    s.out = mv(s, s.next);
    s.dir = s.out?.d || s.inn?.d || d;
    s.speed = s.out && s.next ? s.out.l / Math.max(0.08, s.next.t0 - s.t1) : 1;
    if (s.tracked) {
      const v = footVel(s.f, s.t0 - 0.02);
      s.vIn = v;
      s.vOut = footVel(s.f, s.t1 + 0.04);
    }
  }
  let I = F.impact || opt.impact || M0.impact || null;
  if (!I) {
    const e = events.find((e) => e.kind === 'impact');
    if (e)
      I = {
        t: e.t0,
        position: [e.x, height(e.x, e.z), e.z],
        velocity: [e.dir?.[0] || 0, -2.5, e.dir?.[1] || 0],
        strength: e.strength ?? 1,
        radius: e.radius,
      };
  }
  const noseEv = events.find((e) => e.kind === 'nose');
  if (!I && noseEv)
    I = {
      t: noseEv.t0,
      position: [noseEv.x, height(noseEv.x, noseEv.z), noseEv.z],
      velocity: [0, -2, 0],
      strength: noseEv.strength ?? 0.8,
    };
  if (!I)
    for (let t = 0; t < duration; t += 1 / 30) {
      const n = ev(t).nose;
      if (!n) break;
      if (G(n[0], n[2]) - n[1] > 0.08) {
        let t1 = t;
        while (t1 > t - 0.5) {
          const q = ev(t1).nose;
          if (G(q[0], q[2]) - q[1] < 0) break;
          t1 -= 1 / 60;
        }
        const p = ev(t1).nose,
          q = ev(t1 - 0.05).nose;
        I = {
          t: t1,
          position: [p[0], height(p[0], p[2]), p[2]],
          velocity: sub(p, q).map((x) => x / 0.05),
          strength: 1,
        };
        break;
      }
    }
  let dive = null;
  if (I && I.position && isFinite(I.t)) {
    const tI = I.t,
      P = I.position,
      V = I.velocity || [0, -2.5, 0];
    const e0 = ev(tI),
      fw = e0.fwd || [1, 0, 0];
    const hv = Math.hypot(V[0], V[2]);
    const d = hv > 0.4 ? dir2((V[0] / hv) * 0.5 + fw[0] * 0.5, (V[2] / hv) * 0.5 + fw[2] * 0.5) : dir2(fw[0], fw[2]);
    let clear = null,
      deep = 0,
      tDeep = tI;
    for (let t = tI; t < Math.min(duration, tI + 6); t += 1 / 30) {
      const n = ev(t).nose || ev(t).head;
      if (!n) break;
      const dep = G(n[0], n[2]) - n[1];
      if (dep > deep) {
        deep = dep;
        tDeep = t;
      }
      if (t > tI + 0.15 && dep < 0) {
        clear = t;
        break;
      }
    }
    const buried = cues.find((c) => /buried|plunge/i.test(c.kind || c.id || ''));
    const near = (v, a, b) => (typeof v === 'number' && v >= tI + a && v <= tI + b ? v : undefined);
    const same = typeof win.impact === 'number' && Math.abs(win.impact - tI) < 0.3 ? win : {};
    const mi = num(moments.impact, moments.land),
      mo = mi !== undefined && Math.abs(mi - tI) > 0.3 ? {} : moments;
    const tC = Math.max(
      tI + 0.3,
      clear ?? near(num(mo.headClear, buried?.t1, same.clear, noseEv?.t1), 0.1, 6) ?? tI + 1.2,
    );
    const before = steps.filter(
      (s) => s.t0 < tI - 0.25 && s.t1 <= tI - 0.1 && s.t1 > tI - 2 && (!s.next || s.next.t0 > tI - 0.1),
    );
    const air = cues.find((c) => /^(air|flight)$/i.test(c.kind || c.id || ''));
    const off = before.length ? Math.max(...before.map((s) => s.t1)) : null;
    const launch =
      near(off, -1.8, -0.15) ??
      near(num(mo.liftOff, mo.takeoff, mo.launch, air?.t0, same.launch), -1.8, -0.15) ??
      tI - 0.5;
    const from = before.filter((s) => s.t1 > launch - 0.15);
    const L0 = from.length ? from.reduce((a, s) => [a[0] + s.x / from.length, a[1] + s.z / from.length], [0, 0]) : null;
    for (const s of from) s.launch = true;
    const comAt = (t) => {
      const e = ev(clamp(t, t0, duration));
      return e.com || e.root || null;
    };
    let gone = null;
    const c0 = comAt(tC + 0.5);
    if (c0)
      for (let t = tC + 0.5; t < duration; t += 0.1) {
        const c = comAt(t);
        if (c && Math.hypot(c[0] - c0[0], c[2] - c0[2]) > 0.6) {
          gone = t;
          break;
        }
      }
    const exitB = list.find((b) => /exit|leave/i.test(b.id || '') || b.role === 'closing');
    let leave = near(
      num(mo.firstStepAway, mo.leave, same.leave, mo === moments ? exitB?.t0 : undefined),
      tC - tI - 0.3,
      15,
    );
    if (leave === undefined || (gone !== null && leave > gone + 0.5))
      leave = gone !== null ? Math.max(tC, gone - 0.6) : Math.min(duration, tC + 2.5);
    const out = clamp(near(same.out, tC - tI, 6) ?? tC + 0.6, tC, Math.max(tC, leave));
    dive = {
      t: tI,
      x: P[0],
      z: P[2],
      y: height(P[0], P[2]),
      v: V,
      speed: len(V),
      str: clamp(I.strength ?? 1, 0.3, 1.5),
      dir: d,
      r: I.radius || 0.13,
      clear: tC,
      deep,
      tDeep,
      leave,
      launch,
      out,
      from: L0,
      leap: L0 ? Math.hypot(P[0] - L0[0], P[2] - L0[1]) : 0.7,
    };
  }
  const partOf = (v) => {
    const o = v * st,
      g = Math.round(D[o + 15]),
      n = names[dom[v]] || '';
    if (g === 8 || g === 10 || /eye|lid|ear/i.test(n) || g === 2) return -1;
    if (g === 4 || /tail/i.test(n)) return PART.tail;
    if (g === 6 || g === 7 || /jaw/i.test(n)) return PART.muzzle;
    if (g === 1 || /head/i.test(n)) return PART.head;
    if (/femur|humerus|_fem|_hum|scap/i.test(n)) return PART.upper;
    if (g === 3 || g === 9 || /radius|tibia|meta|toe|_(rad|tib|mc|mt)/i.test(n)) return PART.leg;
    if (g === 5 || /chest|neck/i.test(n)) return PART.chest;
    return PART.body;
  };
  const samples = (cell, keep = () => true) => {
    const seen = new Set(),
      out = [];
    for (let v = 0; v < NV; v++) {
      const part = partOf(v);
      if (part < 0 || !keep(part)) continue;
      const o = v * st,
        k =
          (Math.floor(D[o] / cell) + 512) * 1048576 +
          (Math.floor(D[o + 1] / cell) + 512) * 1024 +
          Math.floor(D[o + 2] / cell) +
          512;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        v,
        b: dom[v],
        part,
        p: [D[o], D[o + 1], D[o + 2]],
        n: [D[o + 4], D[o + 5], D[o + 6]],
        fur: D[o + 3],
        comb: [D[o + 8], D[o + 9], D[o + 10]],
      });
    }
    return out;
  };
  const cue = (re) =>
    cues
      .filter((c) => re.test(c.kind || c.id || c.name || ''))
      .map((c) => ({ t0: c.t0 ?? c.t, t1: c.t1 ?? (c.t0 ?? c.t) + 0.3, kind: c.kind || c.id || c.name }))
      .filter((c) => isFinite(c.t0));
  const drive = (t, ...ks) => {
    const c = chan(t);
    for (const k of ks) if (isFinite(c[k])) return clamp(+c[k], 0, 1);
    return 0;
  };
  return {
    F,
    B,
    H,
    D,
    NV,
    st,
    dom,
    names,
    NB,
    bc,
    sc,
    y0,
    hb,
    cb,
    pb,
    HZ,
    N,
    t0,
    duration,
    idx,
    time,
    mat,
    at,
    G,
    height,
    ev,
    chan,
    drive,
    cues,
    cue,
    moments,
    events,
    feet,
    footAt,
    footVel,
    steps,
    dive,
    impact: I,
    edit,
    list,
    samples,
    partOf,
  };
}

export function legCross(A, f, t) {
  if (!f.lv) {
    f.lv = [];
    const side = f.name.slice(-1),
      front = /^f/i.test(f.name);
    for (let b = 0; b < A.NB; b++) {
      const n = A.names[b] || '';
      if (b !== f.b && !(n.slice(-1) === side && (front ? /meta(carpus)|radius/i : /meta(tarsus)|tibia/i).test(n)))
        continue;
      const V = A.bc[b].v,
        st = Math.max(1, Math.floor(V.length / 60));
      for (let i = 0; i < V.length; i += st) f.lv.push(V[i]);
    }
  }
  const p = A.footAt(f, t);
  if (p[3] < 0.005 || p[3] > 0.15) return [p[0], p[2], 0.02];
  const M = A.at(t),
    o = [0, 0, 0],
    g = A.G(p[0], p[2]);
  let x = 0,
    z = 0,
    w = 0;
  for (const v of f.lv) {
    xp(M, A.dom[v], A.D[v * A.st], A.D[v * A.st + 1], A.D[v * A.st + 2], o);
    const d = Math.abs(o[1] - g);
    if (d < 0.02) {
      const k = 1 - d / 0.02;
      x += o[0] * k;
      z += o[2] * k;
      w += k;
    }
  }
  if (w <= 0) return [p[0], p[2], 0.02];
  x /= w;
  z /= w;
  if (Math.hypot(x - p[0], z - p[2]) > 0.08) return [p[0], p[2], 0.02];
  return [x, z, 0.022];
}
