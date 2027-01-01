import { at as calmAt, calmGen } from '../wokfire/calm.js';

const D2R = Math.PI / 180;
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const unit = (c) => {
  const l = lum(c) || 1;
  return [c[0] / l, c[1] / l, c[2] / l];
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const had = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => mul(a, 1 / (len(a) || 1));
export const mix = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const v3 = (c) => (typeof c === 'number' ? [c, c, c] : [+c[0] || 0, +c[1] || 0, +c[2] || 0]);
export const AX = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function merge(a, b) {
  const o = { ...a };
  for (const k in b || {}) o[k] = isObj(a && a[k]) && isObj(b[k]) ? merge(a[k], b[k]) : b[k];
  return o;
}

export function kelvin(K) {
  const T = clamp(K, 1667, 25000),
    t = 1e3 / T;
  const x =
    T <= 4000
      ? -0.2661239 * t ** 3 - 0.2343589 * t ** 2 + 0.8776956 * t + 0.17991
      : -3.0258469 * t ** 3 + 2.1070379 * t ** 2 + 0.2226347 * t + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y,
    Z = (1 - x - y) / y;
  return unit(
    [3.2406 * X - 1.5372 - 0.4986 * Z, -0.9689 * X + 1.8758 + 0.0415 * Z, 0.0557 * X - 0.204 + 1.057 * Z].map((v) =>
      Math.max(v, 0.002),
    ),
  );
}
export const saturate = (c, s) => {
  const u = unit(c);
  return s === 1 ? u : unit(u.map((x) => Math.max(0, 1 + (x - 1) * s)));
};

export const limit = (c, max) => {
  const u = unit(c),
    m = Math.max(...u);
  return max > 1 && m > max ? saturate(u, (max - 1) / (m - 1)) : u;
};

const hash = (n, s) => {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul((s * 16) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, s) => {
  const i = Math.floor(x),
    u = x - i,
    w = u * u * (3 - 2 * u);
  return (hash(i, s) * (1 - w) + hash(i + 1, s) * w) * 2 - 1;
};

export function flutter(t, rate = 1, s = 0) {
  const x = t * rate + 41.3;
  return (
    1.15 *
    Math.tanh(
      1.3 *
        (0.6 * Math.sin(x * 31 + 2.4 * vnoise(x * 2.7, s + 5)) +
          0.5 * vnoise(x * 8, s + 1) +
          0.3 * vnoise(x * 17, s + 2)),
    )
  );
}

export function fireSignal(S, emit) {
  const K = S.kitchen,
    wk = (S.layout && S.layout.stall && S.layout.stall.wok) || [-1.05, 1.02, -3.6];
  let FL =
    (K && K.fire && K.fire.lights && ((t) => K.fire.lights(t))) ||
    (typeof S.fireLights === 'function' ? S.fireLights : null);
  const dur = clamp((K && K.drive && K.drive.dur) || 3, 1, 12),
    fps = 60,
    n = Math.round(dur * fps) + 1;
  let src = FL ? 'emitters' : 'none',
    rest0 = null;
  if (!FL && emit) {
    let best = null,
      bd = 4;
    for (const e of S.emitters || [])
      if (e.kind === 'fire') {
        const d = len(sub(emit.pos(e, 0), wk));
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
    if (best) {
      src = 'emitter';
      rest0 = emit.pos(best, 0);
      let f = (t) => emit.str(best, t);
      const s = [];
      for (let i = 0; i < n; i += 4) s.push(f(i / fps));
      s.sort((a, b) => a - b);
      if (best.flares && s[s.length - 1] - s[s.length >> 2] < 1e-3) f = (t) => emit.flare(best.flares, t);
      FL = (t) => [{ pos: emit.pos(best, t), r: 0.2, I: mul([1, 0.49, 0.16], Math.max(0, f(t))) }];
    }
  }
  const burner =
    K && K.drive && K.drive.burner
      ? [K.drive.burner.x, K.drive.burner.top, K.drive.burner.z]
      : rest0
        ? [rest0[0], rest0[1] - 0.1, rest0[2]]
        : [wk[0], wk[1] - 0.1, wk[2]];
  const W = new Float32Array(n),
    C = new Float32Array(n * 3),
    col = [0, 0, 0],
    frames = [];
  for (let i = 0; i < n; i++) {
    let w = 0;
    const L = [];
    for (const q of (FL && FL(i / fps)) || []) {
      if (!q || !q.pos) continue;
      const I = v3(q.I ?? 0),
        k = Math.max(0, lum(I));
      L.push({ pos: v3(q.pos), k, r: q.r || 0.1 });
      w += k;
      for (let c = 0; c < 3; c++) {
        C[i * 3 + c] += q.pos[c] * k;
        col[c] += I[c];
      }
    }
    W[i] = w;
    frames.push(L);
  }
  let peak = 0,
    ip = 0;
  for (let i = 0; i < n; i++)
    if (W[i] > peak) {
      peak = W[i];
      ip = i;
    }
  const sorted = Array.from(W).sort((a, b) => a - b),
    lo = sorted[n >> 2],
    span = peak - lo,
    live = span > 1e-3;
  const top = [0, 0, 0];
  let wt = 0;
  if (live)
    for (let i = 0; i < n; i++)
      if ((W[i] - lo) / span > 0.4) {
        for (let c = 0; c < 3; c++) top[c] += C[i * 3 + c];
        wt += W[i];
      }
  const centroid = wt > 0 ? top.map((x) => x / wt) : [burner[0], burner[1] + 0.15, burner[2]];
  const up = [0, 0, 0],
    core = [0, 0, 0];
  let wu = 0,
    spread = 0,
    ws = 0,
    wc = 0;
  if (live)
    for (let i = 0; i < n; i += 2)
      if ((W[i] - lo) / span > 0.4)
        for (const q of frames[i]) {
          if (q.k <= 0) continue;
          {
            const k3 = q.k ** 3;
            for (let c = 0; c < 3; c++) core[c] += q.pos[c] * k3;
            wc += k3;
          }
          const h = Math.max(0, q.pos[1] - centroid[1]);
          if (h > 0.2) {
            for (let c = 0; c < 3; c++) up[c] += q.pos[c] * q.k;
            wu += q.k;
          }
          spread += q.k * len(sub(q.pos, centroid));
          ws += q.k;
        }
  const crown = wu > 0 ? up.map((x) => x / wu) : [centroid[0], centroid[1] + 0.3, centroid[2]];
  const P = new Float32Array(n * 3),
    V = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    V[i] = live ? clamp((W[i] - lo) / span, 0, 1.2) : 0;
    const a = [0, 0, 0];
    let w = 0;
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) {
      w += W[j];
      for (let c = 0; c < 3; c++) a[c] += C[j * 3 + c];
    }
    const lv = clamp(V[i] * 2.5);
    for (let c = 0; c < 3; c++) P[i * 3 + c] = w > 0 ? centroid[c] + (a[c] / w - centroid[c]) * lv : centroid[c];
  }
  const at = (A, s, t) => {
    const f = clamp(t * fps, 0, n - 1.0001),
      i = f | 0,
      u = f - i;
    return s === 1
      ? A[i] * (1 - u) + A[i + 1] * u
      : [0, 1, 2].map((c) => A[i * 3 + c] * (1 - u) + A[i * 3 + 3 + c] * u);
  };
  const level = (t) => at(V, 1, calmAt(t));
  const abs = K && K.fire && K.fire.peakI && K.fire.ref ? clamp(K.fire.peakI[0] / K.fire.ref, 0.5, 1.3) : 1;
  return {
    src,
    live,
    dur,
    burner,
    centroid,
    crown,
    core: wc > 0 ? core.map((x) => x / wc) : centroid,
    spread: ws > 0 ? spread / ws : 0.15,
    abs,
    peakI: peak,
    tPeak: live ? ip / fps : 1.8,
    color: lum(col) > 0 ? unit(col) : unit([1, 0.49, 0.16]),
    level,
    centre: (t) => at(P, 3, calmAt(t)),
    after: (t) => {
      let g = 0;
      for (let k = 0; k < 8; k++) g = Math.max(g, level(Math.max(0, t - k * 0.05)) * Math.exp(-k * 0.3));
      return g;
    },
  };
}

export function falloff(l, p) {
  const dv = sub(p, l.pos),
    d2 = Math.max(dot(dv, dv), 1e-6);
  let k = 1 / (d2 + l.r * l.r);
  if (l.dir) {
    const c = dot(dv, l.dir) / Math.sqrt(d2);
    k *= l.co === undefined ? Math.max(c, 0) : sstep(l.co, Math.max(l.ci, l.co + 1e-3), c);
  }
  if (l.reach > 0) {
    const q = d2 / (l.reach * l.reach);
    k /= 1 + q * q;
  }
  return k;
}
export const irradiance = (l, p) => mul(l.I, falloff(l, p));

const angle = (a) => (a > 3.2 ? a * D2R : a);

export function source(q, i, F) {
  if (!q || q.off) return null;
  const work = [F.burner[0], F.burner[1] + 0.1, F.burner[2]];
  const point = (a) => (a === 'work' || a === 'wok' ? work : Array.isArray(a) || ArrayBuffer.isView(a) ? v3(a) : null);
  const at = point(q.at) || work;
  let pos = point(q.pos || q.p || q.position);
  if (!pos) return null;
  if (q.move) pos = add(pos, v3(q.move));
  const size = Array.isArray(q.size) ? [q.size[0], q.size[1] ?? q.size[0]] : null;
  const r = Math.max(0.01, q.r ?? q.radius ?? (size ? Math.sqrt((size[0] * size[1]) / Math.PI) : 0.08));
  const l = {
    id: String(q.id ?? q.name ?? 'lamp' + i),
    kind: q.kind || 'bulb',
    pos,
    r,
    I: [0, 0, 0],
    reach: q.reach || 0,
    key: !!q.key,
    vis: q.vis ?? 1,
    anim: typeof q.anim === 'function' ? q.anim : null,
    src: q,
  };
  if (size) {
    l.extent = size;
    l.axis = q.axis ? nrm(v3(q.axis)) : null;
  }
  const aim = point(q.aim),
    dir = q.dir ? nrm(v3(q.dir)) : aim ? nrm(sub(aim, pos)) : null;
  if (dir) {
    l.dir = dir;
    const cone = q.cone ? angle(q.cone) : 0;
    if (cone > 0) {
      l.cone = Math.min(cone, 3.1);
      l.inner = Math.min(q.inner !== undefined ? angle(q.inner) : cone * 0.6, l.cone - 0.01);
      l.co = Math.cos(l.cone);
      l.ci = Math.cos(l.inner);
    }
  }
  const col = q.K ? kelvin(q.K) : q.c || q.color || q.colour ? unit(v3(q.c || q.color || q.colour)) : [1, 1, 1];
  const c = q.sat !== undefined ? saturate(col, q.sat) : col;
  if (q.I !== undefined) l.I = v3(q.I);
  else if (q.E !== undefined) {
    const k = falloff(l, at);
    if (k < 1e-4) return null;
    l.I = mul(typeof q.E === 'number' ? c : unit(v3(q.E)), (typeof q.E === 'number' ? q.E : lum(v3(q.E))) / k);
  } else if (q.power !== undefined) l.I = mul(q.color ? v3(q.color) : c, q.power * Math.PI);
  if (q.gain !== undefined) l.I = mul(l.I, q.gain);
  return lum(l.I) > 0 ? l : null;
}

export function makeRig(C, F, set) {
  const all = [],
    gone = [];
  (set.lights || []).forEach((q, i) => {
    const l = source(q, i, F);
    if (l) all.push(l);
    else if (q && Array.isArray(q.pos)) gone.push({ id: q.id, pos: q.pos, src: q });
  });
  const direct = C.order.map((id) => all.find((l) => l.id === id)).filter(Boolean),
    key = direct[0] || null;
  const g = C.gain,
    wb = C.wb,
    lwb = C.camWb ? [1, 1, 1] : wb;
  for (const l of all) {
    l.I0 = l.I;
    l.I = mul(limit(had(l.I, lwb), C.satMax), lum(l.I) * g);
  }
  const amb = C.amb,
    ref = C.ref,
    fc = C.fire,
    strength = 1 + (F.abs - 1) * fc.abs;
  const raw = (t) => {
    const e = fc.ease || 0;
    if (!e) return F.level(t);
    let a = 0,
      w = 0;
    for (let i = -3; i <= 3; i++) {
      const k = 1 - Math.abs(i) / 4;
      a += k * F.level(Math.max(0, t + (i / 3) * e));
      w += k;
    }
    return a / w;
  };
  const level0 = (t) => {
    const v = Math.max(0, raw(t));
    return (fc.curve === 1 ? v : v ** fc.curve) * strength;
  };
  let level = level0;
  if (fc.attack > 0 && F.live) {
    const fps = 120,
      n = Math.round(F.dur * fps) + 1,
      Y = new Float32Array(n),
      up = 1 - Math.exp(-1 / (fps * fc.attack));
    let a = 0,
      b = 0,
      top0 = 0,
      top = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fps,
        v0 = Math.max(0, F.level(t)),
        v = (fc.curve === 1 ? v0 : v0 ** fc.curve) * strength;
      top0 = Math.max(top0, v);
      a = v > a ? a + (v - a) * up : v;
      b = a;
      Y[i] = b;
      top = Math.max(top, b);
    }
    const g2 = top > 0 ? Math.min(1.3, top0 / top) : 1;
    level = (t) => {
      const f = clamp(calmAt(t) * fps, 0, n - 1.0001),
        i = f | 0;
      return (Y[i] + (Y[i + 1] - Y[i]) * (f - i)) * g2;
    };
  }
  const flick = (t, k = fc.flicker, s = 3) => (k ? Math.exp(k * flutter(t, fc.rate, s)) : 1);
  const { back, side, flank, scale: fscale, unreach, bounceFrom } = C.solved;
  const fcol = C.fcol || limit(saturate(had(F.color, mix([1, 1, 1], lwb, fc.balance)), fc.sat), fc.max);
  const place = (c0, lv, t, s) => {
    const c = add(c0, mul(flank, Math.min(1, lv * 8)));
    const w = fc.wander * Math.min(1, lv * 2),
      u = Math.min(1, lv * 1.5),
      a = w * flutter(t, fc.rate * 0.6, s + 11),
      b = w * flutter(t, fc.rate * 0.6, s + 17);
    return [c[0] + side[0] * b, Math.max(c[1], F.burner[1] + 0.12) + (fc.lift + fc.rise) * u + a, c[2] + side[2] * b];
  };
  const fireI = (t) => (fc.idle + fc.peak * level(t)) * fscale;
  let cacheT = NaN,
    cacheF = [];
  let __g = 0,
    __h = 0;
  const fire = (t) => {
    if (t === cacheT && __g === calmGen()) return cacheF;
    __g = calmGen();
    const lv = level(t),
      I = (fc.idle + fc.peak * lv) * fscale,
      out = [];
    if (I > 0)
      out.push({
        id: 'fire',
        kind: 'fire',
        fire: true,
        pos: place(F.centre(t), lv, t, 3),
        r: fc.r,
        I: mul(fcol, I * flick(t)),
        reach: fc.reach,
      });
    cacheT = t;
    cacheF = out;
    return out;
  };
  const pub = (l, t) => {
    const k = l.anim ? l.anim(t) : 1;
    const q = {
      id: l.id,
      kind: l.kind,
      pos: l.pos,
      r: l.r,
      I: k === 1 ? l.I : mul(l.I, k),
      reach: l.reach,
      fire: false,
    };
    if (l.dir) {
      q.dir = l.dir;
      if (l.cone) {
        q.cone = l.cone;
        q.inner = l.inner;
      }
    }
    if (l === key) q.key = true;
    if (l.extent) {
      q.size = l.extent;
      if (l.axis) q.axis = l.axis;
    }
    return q;
  };
  let shT = NaN,
    shF = [];
  const shared = (t) => {
    const k = (fc.share ?? 1) * unreach;
    if (k === 1) return fire(t);
    if (t !== shT || __h !== calmGen()) {
      shT = t;
      __h = calmGen();
      const off = mul(flank, -0.6 * Math.min(1, level(t) * 8));
      shF = fire(t).map((f) => ({ ...f, pos: add(f.pos, off), I: mul(f.I, k), reach: 0 }));
    }
    return shF;
  };
  const lights = (t) => [...direct, ...all.filter((l) => !direct.includes(l))].map((l) => pub(l, t)).concat(shared(t));
  let exposure = () => 1;
  if (fc.adapt > 0 && F.live) {
    const fps = 60,
      n = Math.round(F.dur * fps) + 1,
      X2 = new Float32Array(n);
    let a = 0,
      top = 0;
    const up = 1 - Math.exp(-1 / (fps * Math.max(fc.lag, 0.01))),
      dn = 1 - Math.exp(-1 / (fps * Math.max(fc.release, 0.01)));
    for (let i = 0; i < n; i++) {
      const v = Math.min(1, F.level(i / fps) * 1.3);
      a += (v - a) * (v > a ? up : dn);
      X2[i] = a;
      top = Math.max(top, a);
    }
    for (let i = 0; i < n; i++) X2[i] = 2 ** (-fc.adapt * Math.min(1.2, strength) * (X2[i] / Math.max(top, 0.5)));
    exposure = (t) => {
      const f = clamp(calmAt(t) * fps, 0, n - 1.0001),
        i = f | 0;
      return X2[i] + (X2[i + 1] - X2[i]) * (f - i);
    };
  }
  const ambient = (t) => {
    const lv = level(t);
    if (!(fc.bounce > 0) || lv <= 0) return amb;
    const b = (fc.bounce * fc.peak * ref * lv * flick(t, fc.flicker * 0.6)) / Math.PI;
    return amb.map((c, i) => add(c, mul(fcol, b * Math.max(0, 0.8 + fc.bounceDir * dot(AX[i], bounceFrom)))));
  };
  const setFireE = (t) => (fc.setE || fc.peak * ref) * level(t) * flick(t, fc.flicker * 0.8);
  return {
    C,
    F,
    set,
    from: set.from || 'stand-in',
    back,
    side,
    all,
    direct,
    key,
    gone,
    setFireE,
    gain: g,
    wb,
    exposure,
    ref,
    amb,
    fcol,
    fireI,
    fireScale: fscale,
    unreach,
    level,
    flick,
    fire,
    shared,
    lights,
    ambient,
  };
}
