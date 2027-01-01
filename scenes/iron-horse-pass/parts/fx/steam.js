import { add, sub, mul, mad, dot, cross, norm, len, clamp, smooth, hash, qrot, apply, curve, isV3 } from './util.js';
const UP = [0, 1, 0];
const flat = (v) => norm([v[0], 0, v[2]]);
function jetsFrom(ctx) {
  const ph = ctx.physics,
    desc = ph.desc || {},
    loco = ctx.train.vehicles?.[0] || desc.train?.vehicles?.[0] || {};
  let jets = (desc.jets || [])
    .filter((j) => j && j.kind === 'cock' && isV3(j.position) && (j.carrier ?? 0) >= 0)
    .map((j) => ({ ...j }));
  if (!jets.length) {
    const E = ph.timing || ctx.layout.EVENTS || {},
      st = loco.steam?.cylStation ?? 3.9;
    jets = [];
    [E.drain_cocks_open, E.second_cock_clearing].forEach((w, i) => {
      if (w && w[1] > w[0])
        for (const g of [1, -1])
          jets.push({
            name: i ? 'deck' : 'cock',
            kind: 'cock',
            carrier: 0,
            position: [-st + 0.4, 0.25, g * 1.17],
            direction: i ? [-0.3, -0.45, g * 0.85] : [0.4, -0.42, g * 0.8],
            open: [
              [w[0] - 0.2, 0],
              [w[0], 1],
              [w[1], 1],
              [w[1] + 0.2, 0],
            ],
            pulse: g > 0 ? 0 : Math.PI / 2,
            speed: 160,
            diameter: 0.035,
          });
    });
  }
  const cocks = (Array.isArray(ctx.train.anchors?.cocks) ? ctx.train.anchors.cocks : []).filter(
    (c) => c && isV3(c.pos || c),
  );
  return jets.map((j, i) => {
    j.i = i;
    j.dir = norm(isV3(j.direction) ? j.direction : [0.3, -0.4, Math.sign(j.position[2]) || 1]);
    const pj = ph.jets?.find?.((o) => o.name && o.name === j.name);
    j.deck = pj?.role
      ? pj.role === 'deck'
      : /^deck/.test(j.name || '') || (!/^cock/.test(j.name || '') && j.dir[1] < -0.55);
    let b = null,
      bd = 1.5;
    for (const c of cocks) {
      const p = c.pos || c;
      if (p[2] * j.position[2] < 0) continue;
      let d = len(sub(p, j.position));
      if (
        typeof c.end === 'string' &&
        c.end.length < 12 &&
        String(j.anchor || j.name || '')
          .toLowerCase()
          .includes(c.end.toLowerCase())
      )
        d -= 0.5;
      if (d < bd) {
        bd = d;
        b = p;
      }
    }
    if (b && !(j.carrier > 0)) j.position = Array.from(b).slice(0, 3);
    j.aim = j.dir;
    if (j.deck)
      j.dir = norm([
        clamp(j.dir[0] / Math.max(0.3, Math.abs(j.dir[2])), -0.5, 0.3) * 0.6,
        -0.35,
        Math.sign(j.position[2]) || 1,
      ]);
    else j.dir = norm([0.3 * j.dir[0], -1.1, j.dir[2]]);
    return j;
  });
}
export function makeSteam(ctx, W, lib) {
  const tr = ctx.train,
    ph = ctx.physics,
    dur = ph.duration || ph.desc?.duration || ctx.layout.DURATION || 35;
  const jets = jetsFrom(ctx);
  const ex = (Array.isArray(ph.exhaust) ? ph.exhaust : []).filter(
    (e) => e && Number.isFinite(e.t) && Number.isFinite(e.strength) && e.t > -2,
  );
  const beatAt = (t, q) => {
    if (ex.length > 4 && ex[ex.length - 1].t > t) {
      let lo = 0,
        hi = ex.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (ex[m].t <= t) lo = m;
        else hi = m;
      }
      return 0.6 * ex[lo].strength + 0.4 * ex[hi].strength;
    }
    return (q.effort ?? 0.8) - 0.1;
  };
  const power = (j, t, q) => {
    const o = curve(j.open, t, 1);
    if (o <= 0) return 0;
    return o * (j.followEffort === false || j.deck ? 1 : clamp(0.35 + 0.75 * beatAt(t, q), 0.5, 1.35));
  };
  const slips = (ph.slips || []).filter((s) => Number.isFinite(s.t0) && Number.isFinite(s.t1));
  const slimAt = (t) => {
    let k = 0;
    for (const s of slips) k = Math.max(k, smooth(s.t0 - 1.3, s.t0 - 0.9, t) * (1 - smooth(s.t1 + 0.6, s.t1 + 1.3, t)));
    return Math.max(k, smooth(0.5, 3, tr.state(t).slip || 0));
  };
  const mom = (j) => clamp(Math.sqrt(((j.speed ?? 160) * (j.diameter ?? 0.036)) / 6), 0.8, 1.15);
  const rev = (q) => (q.beats ?? (q.crank ?? 0) / (Math.PI / 2)) / 4;
  const pose = (j, t) => tr.pose(Math.max(0, j.carrier ?? 0), t);
  const events = [];
  const hitOf = (j, t) => {
    const P = pose(j, t),
      o = apply(P, j.position),
      dW = norm(qrot(P.quaternion, j.dir)),
      s = tr.state(t).s + j.position[0],
      f = W.frame(s);
    let L = 1.2;
    const deck0 = W.onDeck(s);
    const surf = (p) => (deck0 ? f.p[1] + W.deckTop : W.ground(p, f));
    if (dW[1] < -0.05) for (let k = 0; k < 3; k++) L = clamp((o[1] - surf(mad(o, dW, L))) / -dW[1], 0.25, 0.9);
    else L = 1.5;
    const h = mad(o, dW, L),
      lat = dot(sub(h, f.p), f.r);
    return { o, dW, h, L, s, f, lat, deck: deck0 && Math.abs(lat) < W.deckHalf + 0.5 };
  };
  const DUTY = 0.25,
    per = (j) => (j.deck ? 2 : 1),
    rateOf = (j, q) => Math.max(0.3, (q.beatRate ?? 4) / 4) * per(j);
  for (const j of jets) {
    const dt = 1 / 120;
    let prev = null,
      last = -9,
      wasOpen = false,
      reopen = false;
    j.ph = (j.pulse ?? 0) / (2 * Math.PI) / per(j);
    const keys = Array.isArray(j.open) ? j.open : null;
    let lo = 0,
      hi = dur;
    if (keys && keys.length) {
      const on = keys.map((k, i) => (k[1] > 0 ? i : -1)).filter((i) => i >= 0);
      if (!on.length) continue;
      lo = Math.max(0, keys[Math.max(0, on[0] - 1)][0]);
      hi = on[on.length - 1] === keys.length - 1 ? dur : Math.min(dur, keys[on[on.length - 1] + 1][0]);
    }
    j.lo = lo;
    j.hi = hi;
    for (let t = lo; t <= hi; t += dt) {
      const q = tr.state(t),
        cyc = Math.floor((rev(q) - j.ph) * per(j));
      if (events.length < 400 && (prev !== null ? cyc !== prev : power(j, t, q) > 0.5)) {
        const w = power(j, t, q);
        if (w > 0.15) {
          events.push({ j, t0: t, D: clamp(DUTY / rateOf(j, q), 0.08, 0.4), w, id: events.length, cyc });
          last = t;
        }
      }
      const op = curve(j.open, t, 1) > 0.2;
      if (
        op &&
        !wasOpen &&
        reopen &&
        !j.deck &&
        t - last > 0.8 / rateOf(j, q) &&
        (((rev(tr.state(t + 0.25 / rateOf(j, q))) - j.ph) * per(j)) | 0) === cyc &&
        events.length < 400
      ) {
        events.push({
          j,
          t0: t + 0.02 * (j.i & 3),
          D: 0.15,
          w: 0.6 * Math.max(0.8, power(j, t + 0.1, q)),
          id: events.length,
          cyc: 2,
          first: true,
        });
        last = t;
      }
      if (wasOpen && !op) reopen = true;
      wasOpen = op;
      prev = cyc;
    }
  }
  const DJ = jets.filter((j) => j.deck && j.hi !== undefined);
  if (DJ.length) {
    const span = (j) => {
      let a = -1,
        b = -1;
      for (let t = j.lo; t <= j.hi; t += 0.02)
        if (power(j, t, tr.state(t)) > 0.5) {
          if (a < 0) a = t;
          b = t;
        }
      return [a, b];
    };
    for (let i = events.length - 1; i >= 0; i--) if (events[i].j.deck) events.splice(i, 1);
    DJ.forEach((j, i) => {
      const [a, b] = span(j);
      if (a < 0) return;
      const T = b - a,
        n = T > 0.7 ? 2 : 1,
        off = j.position[2] > 0 ? 0 : 0.5;
      for (let k = 0; k < n; k++)
        events.push({ j, t0: a + T * (0.12 + (0.8 * (k + off)) / n), D: 0.2, w: 1, id: 400 + i * 4 + k, cyc: k });
    });
  }
  events.sort((a, b) => a.t0 - b.t0);
  const lats = {};
  const lattice = (d) => {
    const key = d ? 1 : 0;
    if (!lats[key]) {
      const ss = events.filter((e) => !!e.j.deck === !!d);
      const s = tr.state(ss[ss.length >> 1].t0).s,
        an = W.frame(s),
        ax = flat(an.f);
      lats[key] = { o: an.p, x: ax, y: UP, z: [-ax[2], 0, ax[0]] };
    }
    return lats[key];
  };
  for (const ev of events) {
    const j = ev.j,
      H = hitOf(j, ev.t0),
      f = H.f,
      side = Math.sign(j.position[2]) || 1,
      X = flat(f.f),
      Z = mul(flat(f.r), side),
      r = (k) => hash(ev.id, k);
    const rear = /rear|back/i.test(j.name || ''),
      air = W.airAt([H.h[0], H.h[1] + (H.deck ? -3 : 0.8), H.h[2]], ev.t0, H.deck ? 12 : 0.8);
    const slim = (ev.slim = H.deck || j.deck ? 0 : slimAt(ev.t0));
    const m = mom(j) * (0.6 + 0.4 * ev.w) * (0.9 + 0.2 * r(1)) * (rear ? 0.82 : 1);
    Object.assign(ev, { H, side, seed: r(2) * 10 + 1 });
    ev.fr0 = lattice(j.deck);
    const burst = (o) => {
      const q0 = tr.state(ev.t0);
      ev.stroke = true;
      ev.V = Math.max(2.0, Math.abs(q0.speed || 4));
      const fw = (q0.speed ?? 1) < 0 ? -1 : 1;
      ev.X = norm([X[0] * fw, f.f[1] * fw, X[2] * fw]);
      ev.Z = Z;
      const cr = cross(Z, ev.X);
      ev.Y = cr[1] < 0 ? mul(cr, -1) : cr;
      const lean = clamp(j.aim[0] / Math.max(0.3, Math.abs(j.aim[2])), -1, 1) * fw;
      Object.assign(ev, o(lean, q0));
      ev.dur = Math.min(ev.dur, ev.life * 0.6);
      ev.cv = ev.V * 0.12 + ev.wx;
    };
    if (H.deck || (j.deck && H.s <= W.s0 && W.s0 - H.s < 1.5)) {
      H.deck = true;
      ev.air = true;
      const lat0 = Math.abs(dot(sub(H.o, f.p), f.r)),
        edge = Math.max(0.1, W.deckHalf - lat0),
        s = clamp(m, 0.7, 1.15);
      const outM = (j.steamOut > 0 ? clamp(+j.steamOut, 1, 5) : 3.0) * s * (0.9 + 0.2 * r(4));
      burst((lean) => ({
        n0: [H.o[0], f.p[1] + W.deckTop, H.o[2]],
        edge,
        fall: clamp(H.o[1] - f.p[1] - W.deckTop, 0.2, 1),
        slope: 0,
        dur: 0.11 + 0.04 * r(6),
        k: edge + outM * 0.75,
        lag: 0.15,
        carry: 0.22,
        dip: 1.5 + 0.4 * r(16),
        liftv: (j.steamUp > 0 ? clamp(+j.steamUp, 0.6, 4) : 1.3) * (0.85 + 0.3 * r(8)),
        sweep: clamp(-0.35 + 0.3 * lean, -0.55, -0.25) + (r(14) - 0.5) * 0.2,
        wid: 0.65 + 0.15 * r(5),
        life: 2.3 + 0.25 * r(7),
        tau: 5.0 * (0.7 + 0.3 * ev.w) * (0.85 + 0.3 * r(10)),
        cz: clamp(dot(air, Z) * 0.3, 0.15, 1.0),
        wx: clamp(dot(air, X) * 0.5, -1, 1),
        r0: 0.28,
        fan: 0.8,
        thin: 3,
        veil: 1.1,
        core: 1.0,
      }));
      ev.R = ev.k;
      ev.depth = ev.dip - ev.fall;
      continue;
    }
    const gp = mad(H.h, Z, -0.05);
    ev.o = [gp[0], W.ground(gp, f), gp[2]];
    if (slim > 0.5) {
      ev.spit = true;
      const ang = (tr.state(ev.t0 + 0.2).sand > 0.05 ? 1.1 : 0.85) + 0.2 * r(3) + (rear ? 0 : 0.3);
      ev.X = norm(add(mul(X, -Math.cos(ang)), mul(Z, Math.sin(ang))));
      const zf = [-ev.X[2], 0, ev.X[0]];
      ev.Z = dot(zf, Z) > 0 ? zf : mul(zf, -1);
      ev.o = [H.o[0], W.ground(H.o, f), H.o[2]];
      ev.top = clamp(H.o[1] - ev.o[1], 0.15, 0.7);
      ev.o[1] = H.o[1] - ev.top;
      const dy = 2.5 * f.f[1] * dot(ev.X, X);
      ev.X = norm([ev.X[0] * 2.5, dy, ev.X[2] * 2.5]);
      const cr = cross(ev.Z, ev.X);
      ev.Y = cr[1] < 0 ? mul(cr, -1) : cr;
      if (!rear && tr.state(ev.t0 + 0.3).sand > 0.05) {
        ev.life = -1;
        ev.len = 1;
        ev.R = 0;
        continue;
      }
      ev.len = (1.3 + 0.6 * r(4)) * (rear ? 1 : 1.1);
      ev.wid = 0.12 + 0.06 * r(5);
      if (slips.some((S) => ev.t0 < S.t0 + 0.1 && ev.t0 > S.t0 - 2)) ev.wid *= 0.7;
      ev.life = 0.45 + 0.15 * r(7);
      ev.R = ev.len * 0.4;
      {
        let sandy = 2;
        for (let u = 0; u <= 1; u += 0.05)
          if (tr.state(ev.t0 + u).sand > 0.05) {
            sandy = u;
            break;
          }
        ev.life += sandy <= 0.2 ? 0.2 : 0.4;
        if (!rear) ev.life = Math.min(ev.life, sandy);
        if (!rear && ev.life < 0.6) {
          ev.life = -1;
          continue;
        }
      }
      ev.carry = norm(f.f);
      ev.sv = clamp(tr.state(ev.t0).speed || 4, 0, 15);
      if ((!rear && ev.cyc & 1) || (rear && ev.cyc % 3 === 1)) {
        ev.life = -1;
        continue;
      }
      ev.low = slips.some((S) => ev.t0 < S.t0 + 0.1 && ev.t0 > S.t0 - 2) ? 0.6 : 1;
      ev.gain = 4.0 * (0.5 + 0.5 * ev.low) * (0.8 + 0.4 * r(10)) * Math.min(1.2, ev.w + 0.3);
      ev.rise = r(8) * 0.1;
      ev.veilK = tr.state(ev.t0 + 0.2).sand > 0.05 ? 0.3 : ev.low < 1 ? 0.35 : 1;
      if (tr.state(ev.t0 + 0.2).sand > 0.05) {
        ev.len *= 0.7;
        ev.gain *= ev.first ? 0.38 : 0.5;
        ev.wid *= 0.8;
        ev.low = 0.7;
      }
      ev.bend = (r(11) - 0.2) * 0.4;
      ev.rise = (0.08 + r(8) * 0.15) * ev.low;
      ev.lowY = Math.min(ev.top, 0.06 + 0.08 * ev.low);
      ev.len *= ev.low < 1 ? 0.8 : 0.95;
      ev.gain *= 0.8;
      ev.bk = [-dot(ev.carry, ev.X), 0, -dot(ev.carry, ev.Z)];
      continue;
    }
    {
      const s = clamp((j.deck ? 0.7 : 1) * m, 0.5, 1.25),
        g0 = W.ground(H.o, f);
      const outM = (j.steamOut > 0 ? clamp(+j.steamOut, 0.6, 4) : 1.6) * s * (0.82 + 0.3 * r(4)),
        upM = (j.steamUp > 0 ? clamp(+j.steamUp, 0.6, 3) : 1.5) * (0.7 + 0.3 * s) * (0.9 + 0.2 * r(8));
      const fall = clamp(H.o[1] - g0, 0.2, 0.9),
        g1 = W.ground(mad(H.o, Z, 2.2), f),
        gm = W.ground(mad(H.o, Z, 0.5), f);
      const after = slips.some((S) => ev.t0 > S.t1);
      let life = after ? (rear ? 1.9 : 2.5) + 0.4 * r(7) : (rear ? 1.1 : 1.45) + 0.3 * r(7);
      for (const S of slips) if (ev.t0 < S.t0) life = Math.min(life, Math.max(0.6, S.t0 - 0.4 - ev.t0));
      burst((lean, q0) => ({
        n0: [H.o[0], g0, H.o[2]],
        edge: -1,
        fall,
        slope: clamp((gm - g1) / 1.7, 0, 0.5),
        outM,
        upM,
        dur: clamp(DUTY / rateOf(j, q0), 0.18, 0.28),
        k: outM * (rear ? 0.65 : 0.7),
        lag: 0.08,
        carry: 0.4,
        dip: 0.05 + 0.1 * r(16),
        liftv: upM * (rear ? 0.55 : 0.7) * (after ? 0.85 : 1),
        sweep: clamp(lean * 0.6, -0.4, 0.4) + (rear ? -0.05 : 0.45) + (r(14) - 0.5) * 0.4,
        wid: (0.3 + 0.14 * r(5)) * (0.6 + 0.4 * s),
        life,
        tau: 6.5 * (0.4 + 0.6 * ev.w) * (0.9 + 0.2 * r(10)),
        cz: Math.max(clamp(dot(air, Z) * 0.15, -0.1, 0.4) + 0.15, 0.1),
        wx: clamp(dot(air, X) * 0.4, -0.8, 0.8),
        fan: 0.35 + 0.3 * r(17),
        r0: 0.25,
        thin: 3.0,
        veil: rear ? 0.38 : 0.56,
        core: 0.6,
        jet: rear ? 1.5 : 2.0,
        curl: 0.6,
      }));
      ev.R = 1.5 * s;
      if (after && !j.deck) {
        ev.body = 1.4;
        ev.life = 2.9 + 0.3 * r(7);
        ev.wake = true;
        ev.wv = 0.85 + 0.3 * r(21);
        ev.wr = r(22);
        let next = 1e9;
        for (const S of slips) if (ev.t0 < S.t0) next = Math.min(next, Math.max(0.6, S.t0 - 0.4 - ev.t0));
        ev.life = Math.min(ev.life, next);
        if (ev.life <= ev.body) {
          ev.wake = false;
          ev.body = 0;
        }
      }
    }
  }
  return { events, jets, stems() {}, emit() {} };
}
