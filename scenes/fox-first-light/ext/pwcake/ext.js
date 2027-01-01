import { PW } from '../../modules/force/pw/contract.js';
import { filledFrom } from '../../engine/rig.js';
import { fit, rigFromTufts, T_IN, STROKES } from './layout.js';
import { coatCode, log, STORE, SOFTK, PLACES } from './coat.js';
import { hostCode, hostLog, HOST_ROW, HOST_ROWS } from './host.js';
import { buildFling, flyP, flyV, FLING } from './fling.js';
import { buildPack, lumpAt, PACK } from './pack.js';
import { createDraw, packShade, SHADE, LF } from './draw.js';
import { cl, ss, mix, mad, sub, add, mul, dist, dot, cross, nrm, xp } from './math.js';

export const st = { on: true, P: null, info: {}, L: null, gen: null, O: {} };
const T0 = 12.33,
  T1 = 13.9,
  MAXL = 600,
  MAXE = 600;

function layoutOf(W) {
  if (st.L) return st.L;
  const H = W.fox?.hero,
    body = H?.body || W.fox,
    tufts = H?.coatContact?.tufts;
  if (!H || !tufts?.length || !H.bones) return null;
  const part = filledFrom?.get(body)?.part || body;
  const has = part.rig?.length === H.bones.length;
  st.info.rig = has ? 'body' : 'tufts';
  const rig = has ? part.rig : rigFromTufts(H.bones, tufts);
  st.L = fit(rig, part.marks, tufts);
  st.tufts = tufts;
  st.H = H;
  st.names = rig.map((b) => b.name);
  st.rest = has ? part.rest || body.rest : null;
  return st.L;
}
const topOf = (W) => {
  const T = W.terrain;
  return (x, z) => T.height(x, z) + (T.pwLift ? 0 : PW.lift);
};

const num = (v, d) => (Number.isFinite(+v) && v !== null ? +v : d);
const master = () => (st.on && st.P ? cl(num(st.P.k, 1)) : 0);
const coatK = () => (st.P ? cl(num(st.P.k, 1)) : 0);

export const BASE = { shake: 1.0, shakeHost: 1.0, clear: 0.3, body: 1.0 };
const LAYER = { shake: 'shake', shakeHost: 'shakeHost', shakeBody: 'body' };
function base(W) {
  const R = W.rspeed?.params;
  if (!R) return;
  const B = G('layers'),
    on = coatK() > 0 && num(st.O.fling, 1) > 0,
    b = Math.max(0, num(st.P?.base, 1));
  const S = (st.R0 ||= {});
  for (const n in LAYER) {
    if (n === 'shakeBody' && R[n] == null) continue;
    const l = LAYER[n],
      f = on ? (n === 'shakeBody' ? 1 : b) * num(B[l], BASE[l]) : 1;
    let s = S[n];
    if (!s || R[n] !== s.set) s = S[n] = { was: num(R[n], 1), set: R[n] };
    const v = n === 'shakeHost' ? cl(s.was * f) : Math.max(0, s.was * f);
    if (v !== R[n]) R[n] = v;
    s.set = R[n];
  }
}

function clearHost(api) {
  if (!st.O.replace || !layoutOf(api.world) || !(num(st.O.fling, 1) > 0)) return;
  let n = 0,
    w = 0;
  for (const e of api.emits) {
    const mine =
      e[3] > T0 &&
      e[3] < T1 &&
      (e.coat >= 0.6 ||
        e.coat === true ||
        e.ownGen === 'shedC' ||
        (!e.ownGen && !e.coat && (e[13] === 1 || e[13] === 2)));
    if (mine) {
      n++;
      continue;
    }
    api.emits[w++] = e;
  }
  api.emits.length = w;
  w = 0;
  for (const c of api.clumps) {
    if (c.vi >= 0 && c.t0 > T0 && c.t0 < T1) continue;
    api.clumps[w++] = c;
  }
  api.clumps.length = w;
  st.info.replaced = n;
  if (api.stat) api.stat.pwcake = n;
}

const G = (n) => ({ ...(st.P?.[n] || {}), ...(st.O[n] || {}) });

function header(t) {
  const k = st.hidden ? 0 : coatK(),
    on = k > 0 ? 1 : 0,
    S = G('soft');
  const amt = Math.min(2, k * num(st.P?.coat, 1)),
    keep = cl(num(S.keep, SOFTK.keep));
  const at = (lag) => {
    const a = STROKES[1].t - 0.05 + lag;
    return amt * ss(T_IN, T_IN + 0.4, t) * mix(1, keep * (1 - 0.3 * ss(a + 1, a + 6, t)), ss(a, a + 0.4, t));
  };
  const q = (v) => Math.round(v * 500) / 500;
  return new Float32Array([
    on,
    q(at(0) * num(S.head, 1)),
    q(at(0.06) * num(S.chest, 1)),
    cl(num(S.frost, 0)),
    st.L?.scale || 1,
    num(S.gain, 1),
    num(S.cover, 0.85),
    num(S.size, 1),
    q(at(0.08) * num(S.legs, SOFTK.legs)),
    cl(num(S.group, SOFTK.group)),
    num(S.body, SOFTK.body),
    num(S.most, SOFTK.most),
    num(S.thick, SOFTK.thick),
    cl(num(S.white, SOFTK.white)),
    cl(num(S.split, SOFTK.split)),
    cl(num(S.tight, SOFTK.tight)),
    cl(num(S.gaps, SOFTK.gaps)),
    cl(num(S.skin, SOFTK.skin)),
    cl(num(S.shared, SOFTK.shared)),
    0,
    ...(PLACES[num(S.place, SOFTK.place)] || PLACES[0]),
    0,
  ]);
}
const turn = (v, k, a) => {
  const c = Math.cos(a);
  return add(add(mul(v, c), mul(cross(k, v), Math.sin(a))), mul(k, dot(k, v) * (1 - c)));
};

function build(ctx) {
  const W = ctx.world,
    L = st.L,
    H = st.H;
  const top = topOf(W),
    T = W.terrain,
    off = W.snow?.offset;
  const floor = (x, z, t) => {
    let o = 0;
    try {
      o = off ? +off.call(W.snow, x, z, t) || 0 : 0;
    } catch {
      o = 0;
    }
    return top(x, z) + (T.pwLift ? o : Math.max(o - PW.lift, -0.03));
  };
  let cam = null;
  try {
    cam = (ctx.film || W.film)?.cameraAt?.(12.8) || null;
  } catch {
    cam = null;
  }
  const D = createDraw(ctx.renderer, MAXL, MAXE, num(G('soft').pads, SOFTK.pads) > 0);
  let pk = null,
    fk = null,
    sk = null,
    K = SHADE,
    lumps = [],
    gen = { emits: [], clumps: [], axis: [1, 0, 0] };
  const mats = (t) => H.boneMatrices(t);
  const sync = () => {
    const pa = G('pack'),
      sh = G('shape'),
      sd = G('shade');
    const a = JSON.stringify(pa),
      b = JSON.stringify([sh, st.O.fling, st.O.veil]),
      c = JSON.stringify(sd);
    if (a !== pk) {
      pk = a;
      lumps = D.pads ? buildPack(L, st.tufts, st.rest, st.names, pa) : [];
      st.info.lumps = lumps.length;
    }
    if (b !== fk) {
      fk = b;
      const g = num(st.O.fling, 1);
      gen =
        g > 0
          ? buildFling({
              mats,
              L,
              floor,
              cam,
              opt: { ...sh, count: (sh.count ?? FLING.count) * g, veil: num(st.O.veil, 1) * (sh.veil ?? 1) },
            })
          : { emits: [], clumps: [], axis: [1, 0, 0] };
      st.gen = gen;
      D.setEmits(gen.emits);
      st.info.emits = gen.emits.length;
      st.info.clumps = gen.clumps.length;
    }
    if (c !== sk) {
      sk = c;
      K = { ...SHADE, ...sd };
      packShade(D.U, K);
      D.U[20 + 25] = K.clearR * L.scale;
    }
  };
  sync();
  const lower = (t) => {
    const E = gen.emits;
    let a = 0,
      b = E.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (E[m].t < t) a = m + 1;
      else b = m;
    }
    return a;
  };
  let foxP = null;
  const wind = PW.wind || [-0.5, 0, 0.3];
  const list = [];
  const put = (i, o) => {
    const B = D.LB,
      j = i * LF;
    B.set(o.c, j);
    B[j + 3] = o.held;
    B.set(o.x, j + 4);
    B[j + 7] = o.seed;
    B.set(o.y, j + 8);
    B[j + 11] = o.a;
    B.set(o.z, j + 12);
    B[j + 15] = o.ball;
    B.set(o.v, j + 16);
    B[j + 19] = o.sink;
  };
  const pool = [];
  const at3 = (m, q, p, w, o) => {
    let i = 16 * q.b;
    o[0] = m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12] * w;
    o[1] = m[i + 1] * p[0] + m[i + 5] * p[1] + m[i + 9] * p[2] + m[i + 13] * w;
    o[2] = m[i + 2] * p[0] + m[i + 6] * p[1] + m[i + 10] * p[2] + m[i + 14] * w;
    if (q.w1 > 0.05) {
      i = 16 * q.b1;
      const k = q.w1;
      for (let a = 0; a < 3; a++)
        o[a] += (m[i + a] * p[0] + m[i + 4 + a] * p[1] + m[i + 8 + a] * p[2] + m[i + 12 + a] * w - o[a]) * k;
    }
  };
  const update = (f) => {
    sync();
    D.nL = D.nH = D.nE = 0;
    const k = master();
    if (k <= 0) return;
    const P = st.P,
      t = f.time,
      dt = f.historyValid ? (f.dt ?? 1 / 60) : 0;
    const SK = G('soft'),
      coat = k * num(P.coat, 1) * num(SK.pads, SOFTK.pads),
      wade = Math.min(1.3, coat) * num(st.O.wade, 1),
      keep = num(SK.keep, SOFTK.keep) / SOFTK.keep,
      g = k * num(P.fling, 1),
      veil = k;
    const m = mats(t),
      mp = dt ? mats(t - dt) : m;
    const eye = f.cam.position,
      fw = f.fwd;
    const depth = (c) => (c[0] - eye[0]) * fw[0] + (c[1] - eye[1]) * fw[1] + (c[2] - eye[2]) * fw[2];
    list.length = 0;
    if (!st.hidden)
      for (const q of lumps) {
        const s = lumpAt(q, t, coat, wade, keep);
        if (s < 0.08) continue;
        const o = (pool[list.length] ||= {
          c: [0, 0, 0],
          x: [0, 0, 0],
          y: [0, 0, 0],
          z: [0, 0, 0],
          v: [0, 0, 0],
          held: 1,
        });
        const { c, x, y, z, v } = o;
        at3(m, q, q.c, 1, c);
        at3(m, q, q.x, 0, x);
        at3(m, q, q.y, 0, y);
        if (dt) {
          at3(mp, q, q.c, 1, v);
          v[0] = c[0] - v[0];
          v[1] = c[1] - v[1];
          v[2] = c[2] - v[2];
        } else v[0] = v[1] = v[2] = 0;
        let l = 1 / (Math.hypot(y[0], y[1], y[2]) || 1);
        y[0] *= l;
        y[1] *= l;
        y[2] *= l;
        z[0] = x[1] * y[2] - x[2] * y[1];
        z[1] = x[2] * y[0] - x[0] * y[2];
        z[2] = x[0] * y[1] - x[1] * y[0];
        l = 1 / (Math.hypot(z[0], z[1], z[2]) || 1);
        z[0] *= l;
        z[1] *= l;
        z[2] *= l;
        x[0] = y[1] * z[2] - y[2] * z[1];
        x[1] = y[2] * z[0] - y[0] * z[2];
        x[2] = y[0] * z[1] - y[1] * z[0];
        const dn = s < 1 ? (1 - s) * q.r[1] * 0.3 : 0;
        for (let a = 0; a < 3; a++) {
          c[a] -= y[a] * dn;
          x[a] *= q.r[0] * s;
          y[a] *= q.r[1] * s;
          z[a] *= q.r[2] * s;
        }
        o.d = depth(c);
        o.seed = q.seed;
        o.a = ss(0.08, 0.25, s);
        o.ball = q.ball;
        o.sink = K.sink * L.scale + q.loft * 0.6;
        list.push(o);
      }
    list.sort((a, b) => b.d - a.d);
    const nH = Math.min(list.length, MAXL);
    for (let i = 0; i < nH; i++) put(i, list[i]);
    list.length = 0;
    if (g > 0 && t > T0 && t < T1 + 1.5) {
      for (const q of gen.clumps) {
        const a = t - q.t;
        if (a < 0 || a > q.tl + (q.brk ? 0 : 0.12)) continue;
        if (q.seed > g) continue;
        const aa = Math.min(a, q.tl),
          c = flyP(q.p, q.v, q.k, aa),
          v = a < q.tl ? mul(flyV(q.v, q.k, a), Math.min(dt, a)) : [0, 0, 0];
        const s = q.r * Math.min(1.3, Math.max(1, g)) * (a > q.tl ? 1 - (a - q.tl) / 0.12 : 1);
        if (s <= 1e-4) continue;
        const an = aa * q.rate + q.seed * 6.28;
        const x0 = nrm(cross(q.ax, [0.3, 1, 0.2])),
          x = turn(x0, q.ax, an),
          y = cross(q.ax, x);
        list.push({
          d: depth(c),
          c,
          x: mul(x, s * q.sh[0]),
          y: mul(y, s * q.sh[1]),
          z: mul(q.ax, s * q.sh[2]),
          held: q.src ? 1 - ss(0, 0.06, a) * 1 : 0,
          seed: q.seed,
          a: 1,
          ball: 1,
          v,
          sink: 0,
        });
      }
      list.sort((a, b) => b.d - a.d);
      const e0 = lower(t - Math.max(1.2, K.wlife * 1.45 + 0.15)),
        e1 = Math.min(lower(t), MAXE);
      D.nE = Math.max(0, e1 - e0);
      D.first = e0;
    }
    const nF = Math.min(list.length, MAXL - nH);
    for (let i = 0; i < nF; i++) {
      const o = list[i];
      o.held = Math.min(o.held, 0.49);
      put(nH + i, o);
    }
    D.nH = nH;
    D.nL = nH + nF;
    if (!D.nL && !D.nE) return;
    const hd = xp(m, L.hb, L.face || L.head),
      S = L.stations[2],
      bd = xp(m, S.b, S.c);
    const Rp = L.stations[4],
      rp = xp(m, Rp.b, Rp.c);
    D.U.set([...mad(rp, sub(rp, bd), 0.3), L.scale], 20 + 52);
    D.U.set([t, D.first, D.nE, g, ...gen.axis, veil, wind[0], wind[1], wind[2], 0, ...hd, 0, ...bd, 0]);
    foxP ||= ctx.renderer.modules?.find((m) => m.name === 'fox')?.params || W.fox?.params;
    const tn = foxP?.tune || {},
      g_ = (n, d) => num(tn[n], d);
    const ref = W.coatfin?.frame?.ref;
    D.U.set(
      [
        g_('ambient', 1.6),
        g_('fillK', 0.18),
        g_('shadeGain', 1.15) * K.level,
        g_('direct', 0.85) * g_('dirK', 1),
        g_('fill', 1),
        g_('knee', 0.8),
        g_('coatGain', 1),
        ref > 0 ? ref * 2.8 : 0,
      ],
      20 + 36,
    );
    D.upload();
  };
  return { D, update };
}

export const ext = {
  name: 'pwcake',
  order: 1500,
  knobs: { k: 1, coat: 1, fling: 1, base: 1 },
  store: STORE + HOST_ROWS,
  shader: (c, label) => hostCode(coatCode(c, label), label),
  early(ctx, api) {
    st.P = api.params;
    st.O = { ...(ctx.options?.pwcake || {}) };
    st.L = null;
    st.gen = null;
    st.R0 = null;
    Object.assign(api.params, {
      soft: { ...SOFTK },
      shape: { ...FLING },
      shade: { ...SHADE },
      pack: { ...PACK },
      layers: { ...BASE },
    });
    const fo = st.O.replace ? (globalThis.__follow ||= {}) : null;
    if (fo && !fo.cap?.pk) {
      const cap = fo.cap;
      fo.cap = (a) => {
        const r = cap?.(a);
        try {
          clearHost(a);
        } catch (e) {
          st.info.err = String(e.stack || e);
          console.warn('[pwcake] fling', st.info.err);
        }
        return r;
      };
      Object.assign(fo.cap, cap || {});
      fo.cap.pk = 1;
    }
    const dev = ctx.renderer?.device;
    if (dev && Object.hasOwn(dev, 'createShaderModule')) {
      let seen = false;
      const keep = this.shader;
      this.shader = (c, l) => {
        if (l === 'pwcakeProbe') seen = true;
        return keep(c, l);
      };
      dev.createShaderModule({ code: '// pwcake probe', label: 'pwcakeProbe' });
      this.shader = keep;
      if (!seen) {
        const ms = dev.createShaderModule.bind(dev);
        dev.createShaderModule = (d) => {
          let c = d?.code;
          try {
            c = hostCode(coatCode(c, d?.label), d?.label);
          } catch (e) {
            c = d.code;
          }
          return ms(c === d?.code ? d : { ...d, code: c });
        };
      }
    }
  },
  create(ctx, api) {
    const W = ctx.world,
      r = ctx.renderer;
    st.P = api.params;
    W.pwcake = { info: st.info, log, hostLog, st };
    const L = layoutOf(W);
    if (!L) {
      console.warn('[pwcake] no coat found');
      return null;
    }
    if (!log.hit.length) console.warn('[pwcake] coat snow left to the host', log.miss.join(' '));
    let key = '',
      now = 0;
    let held = false;
    const mask = (t) => {
      const g = num(st.O.fling, 1) > 0 ? master() * cl(num(G('layers').clear, BASE.clear)) : 0;
      if (g <= 0 || t < T0 - 0.2 || t > T1 + 0.5) {
        if (held) {
          held = false;
          api.store(HOST_ROW, new Float32Array(4));
        }
        return;
      }
      const m = st.H.boneMatrices(t),
        S = L.stations,
        at = (i) => xp(m, S[i].b, S[i].c);
      const win = W.rspeed?.info?.win,
        w0 = win?.[4] > 0 ? win[4] : T0 - 0.03,
        w1 = win?.[5] > 0 ? win[5] : T1 - 0.4;
      api.store(HOST_ROW, new Float32Array([...at(2), g, ...at(4), L.scale, ...at(5), w0, ...at(0), w1]));
      held = true;
    };
    const sync = (f) => {
      if (f) now = f.time;
      const h = header(now),
        k = h.join();
      if (k !== key) {
        key = k;
        api.store(0, h);
      }
      base(W);
      mask(now);
    };
    sync();
    const live = W.fxCoatLive;
    if (live?.set) {
      const set = live.set;
      live.set = (v) => {
        st.hidden = !v;
        sync();
        return set(v);
      };
    }
    let B = null;
    try {
      B = build(ctx);
    } catch (e) {
      st.info.err = String(e.stack || e);
      console.error('[pwcake] draw', st.info.err);
    }
    console.log('[pwcake]', JSON.stringify({ ...st.info, log, hostLog }));
    if (!B)
      return {
        name: 'pwcake',
        order: 15,
        hero: true,
        update(f) {
          sync(f);
        },
      };
    const D = B.D;
    let dead = false;
    const air = {
      name: 'pwcakeAir',
      order: 1305,
      fx: true,
      listed: true,
      drawTransparent(pass) {
        if (dead) return;
        D.air(pass);
        D.lumps(pass, D.nH, D.nL - D.nH);
      },
      drawTransparentDepth(pass) {
        if (dead) return;
        D.airZ(pass);
        D.lumpsZ(pass, D.nH, D.nL - D.nH);
      },
    };
    r.addModule(air);
    return {
      name: 'pwcake',
      order: 1290,
      hero: true,
      update(f) {
        sync(f);
        if (dead) return;
        try {
          B.update(f);
        } catch (e) {
          dead = true;
          st.info.err = String(e.stack || e);
          console.error('[pwcake]', st.info.err);
        }
      },
      drawTransparent(pass) {
        if (!dead) D.lumps(pass, 0, D.nH);
      },
      drawTransparentDepth(pass) {
        if (!dead) D.lumpsZ(pass, 0, D.nH);
      },
      dispose() {
        D.dispose();
      },
    };
  },
  off(v) {
    st.on = v;
  },
};
