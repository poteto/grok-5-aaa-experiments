import { tex } from '../../../engine/gpu.js';
import * as S from './wgsl.js';
import { regionsOf, shapeOf, addRegion } from './regions.js';

export const SHADE = {
  ao: 2.5,
  cavity: 2.0,
  face: 3.2,
  lobe: 1.0,
  sheen: 0.35,
  sun: 1.0,
  spread: 0.07,
  sunReach: 2.2,
  hold: 1.0,
  lim: 2.1,
  lift: 1.3,
  fade0: 0.0025,
  fade1: 0.0045,
  leaf: 0.9,
  leafSun: 0.7,
  leafReach: 0.7,
  deep: 0.5,
  blend: 0.12,
  maxPx: 100,
  minPx: 18,
  hue: 0.5,
  petalHue: 0.2,
  sunCav: 0.4,
  sunForm: 0.8,
  leak: 0.3,
  trim: 1.1,
  trimLeaf: 1.8,
  prior: 0.42,
  sunPrior: 0.12,
  anchor: 0.13,
  petalAnchor: 0.03,
  petalLim: 0.7,
  horizon: 1.2,
  sunPx: 120,
  bias: 1.5,
  cavPx: 12,
  block: 0,
  heavy: 0.6,
  half: 0.25,
  amount: 1,
  opening: 0,
  debug: 0,
};

const SUB = [0, 0, 1, 1, 1, 0, 0, 1],
  SUB3 = [1, 1, 0, 0, 2, 2, 2, 0, 0, 2, 1, 0, 2, 1, 0, 1];

export async function installLive(r, o = {}, pc = r.post, later = false) {
  const d = r.device,
    HDR = 'rgba16float';
  if (!pc?.mk) return null;
  pc.j8shade?.dispose();
  const n0 = pc.jobs.length;
  pc.mk('j8sKey', S.KEY, HDR);
  pc.mk('j8sTrace', S.TRACE, HDR);
  pc.mk('j8sMean', S.MEAN, [HDR, HDR]);
  pc.mk('j8sAccum', S.ACCUM, [HDR, HDR]);
  pc.mk('j8sApply', S.APPLY, HDR, {
    color: { srcFactor: 'zero', dstFactor: 'src' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  });
  const dbg = () => {
    if (pc.P.j8sDebug) return Promise.resolve();
    const n = pc.jobs.length;
    pc.mk('j8sDebug', S.DEBUG, HDR);
    return Promise.all(pc.jobs.splice(n));
  };
  if (o.debug) dbg();
  const jobs = Promise.all(pc.jobs.splice(n0));
  jobs.catch(() => {});
  await jobs;
  const U = new Float32Array((S.NK + S.MAXR * S.NR) * 4),
    K = { buffer: d.createBuffer({ size: U.length * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
  const F = {
    on: true,
    set: { ...SHADE, ...o },
    texs: [],
    key: null,
    last: -9,
    active: 0,
    bytes: 0,
    age: 0,
    alt: false,
    sparse: false,
    cover: 0,
  };
  const free = () => {
    for (const t of F.texs) t.destroy();
    F.texs = [];
    F.key = null;
    F.bytes = 0;
    F.sets = {};
  };
  const T = (w, h) => {
    const t = tex(d, w, h, HDR, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
    t.v = t.createView();
    F.texs.push(t);
    F.bytes += w * h * 8;
    return t;
  };
  const make = (b) => {
    if (F.key !== pc.lit) {
      free();
      F.key = pc.lit;
      F.last = -9;
      F.shared = { key: T(64, 36), m: T(32, 18), mp: T(32, 18), m2: T(32, 18), mp2: T(32, 18) };
      F.mi = 0;
    }
    if (F.sets[b]) return F.sets[b];
    const w = Math.ceil(r.w / b),
      h = Math.ceil(r.h / b);
    const X = { ...F.shared, cur: T(w, h), cur2: T(Math.ceil(w / 2), h), h: [T(w, h), T(w, h)], g: T(w, h) };
    const g = { col: r.hdrTex, ind: r.indTex, alb: r.albTex };
    return (F.sets[b] = {
      T: X,
      R: {
        key: { dep: r.depthMS, K },
        trace: { dep: r.depthMS, nrm: r.nrmTex, ...g, key: X.key, K },
        mean: [
          { src: X.cur, alb: r.albTex, old: X.m2, oldP: X.mp2, K },
          { src: X.cur, alb: r.albTex, old: X.m, oldP: X.mp, K },
        ],
        acc: [0, 1, 2, 3].map((i) => ({
          cur: X.cur,
          hist: X.h[(i & 1) ^ 1],
          mv: r.mvTex,
          ...g,
          mean: i & 2 ? X.m2 : X.m,
          meanP: i & 2 ? X.mp2 : X.mp,
          K,
        })),
        mout: [
          [X.m, X.mp],
          [X.m2, X.mp2],
        ],
        out: [0, 1].map((a) => [X.h[a], X.g]),
        apply: { src: X.g, ind: r.indTex, K },
      },
    });
  };
  const use = (b) => {
    const s = make(b);
    F.b = b;
    F.T = s.T;
    F.R = s.R;
  };
  F.update = (v = {}) => {
    Object.assign(F.set, v);
    F.last = -9;
    return F.set.debug ? dbg() : Promise.resolve();
  };
  F.add = (w, q) => addRegion(r, w, q);
  F.warm = () => {
    if (!pc.lit || !r.depthMS || !r.indTex) return;
    try {
      const e = d.createCommandEncoder();
      d.queue.writeBuffer(K.buffer, 0, U);
      for (const b of F.set.block ? [Math.max(1, Math.round(F.set.block))] : [3, 2]) {
        use(b);
        const X = F.T,
          B = F.R;
        pc.pass(e, 'j8sKey', X.key, B.key);
        pc.pass(e, 'j8sTrace', X.cur, B.trace);
        pc.pass(e, 'j8sTrace', X.cur2, B.trace);
        for (const a of [0, 1]) pc.pass(e, 'j8sMean', B.mout[a], B.mean[a]);
        for (const a of [0, 1, 2, 3])
          for (const c of [X.cur, X.cur2]) {
            B.acc[a].cur = c;
            pc.pass(e, 'j8sAccum', B.out[a & 1], B.acc[a]);
          }
      }
      d.queue.submit([e.finish()]);
    } catch (err) {
      console.warn('j8 shade warm-up: ' + err);
    }
    F.last = -9;
  };
  const pool = [],
    list = [],
    GRID = new Uint8Array(144);
  const slot = (i) => (pool[i] ||= { R: null, c: [0, 0, 0], h: [0, 0, 0], fe: 0, dist: 0, rect: [0, 0, 0, 0] });
  let lv0 = 1,
    lv1 = -1,
    lv = 1;
  const level = (t) => {
    const Mt = r.meter;
    if (!Mt?.spans || !Mt.shots || !Mt.gain || Mt.off) return pc.u[10];
    if (t >= lv0 && t < lv1) return lv;
    for (const id in Mt.spans) {
      const [a, b] = Mt.spans[id];
      if (t >= a - 0.07 && t < b + 0.07 && id in Mt.shots) {
        lv0 = a - 0.07;
        lv1 = b + 0.07;
        return (lv =
          (r.env.exposure || 1) * Mt.gain(Mt.shots[id]) * (Mt.cameraAt?.(t)?.exposure || 1) * (r.trims?.[id]?.ev ?? 1));
      }
    }
    return pc.u[10];
  };
  const cl = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  const fill = () => {
    const k = F.set,
      cam = pc.cam,
      t = pc.t,
      V = r.viewProj,
      M = r.frameData,
      eye = cam.position,
      s = r.env.sunDir;
    const zfar = (k.fade1 * M[21] * 810) / 2,
      all = regionsOf(r);
    list.length = 0;
    for (let n = 0; n < all.length; n++) {
      const R = all[n];
      if (R.off || !(R.strength > 0)) continue;
      let b;
      try {
        b = R.at ? R.at(t, cam) : R.box;
        if (b && !(b.min && b.max)) b = shapeOf(b);
      } catch (e) {
        R.off = true;
        console.warn('j8 shade region: ' + e);
        continue;
      }
      if (!b) continue;
      const q = slot(list.length),
        c = q.c,
        h = q.h,
        pad = R.pad ?? R.reach * 0.5;
      const L = R.cast > 1 ? Math.min(0.3, R.reach * k.sunReach * R.cast) : 0;
      const fe = R.feather ?? Math.max(0.02, R.reach * 1.2);
      let d2 = 0;
      for (let i = 0; i < 3; i++) {
        const e = -s[i] * L;
        c[i] = (b.min[i] + b.max[i]) / 2 + e / 2;
        h[i] = Math.max(0, (b.max[i] - b.min[i]) / 2) + pad + Math.abs(e) / 2;
        const g = Math.max(0, Math.abs(eye[i] - c[i]) - h[i] - fe);
        d2 += g * g;
      }
      const dist = Math.sqrt(d2);
      if (dist > (R.until ? Math.min(zfar, (R.until * M[21] * 810) / 2) : zfar)) continue;
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        behind = 0;
      for (let i = 0; i < 8; i++) {
        const x = c[0] + (i & 1 ? 1 : -1) * (h[0] + fe),
          y = c[1] + (i & 2 ? 1 : -1) * (h[1] + fe),
          z = c[2] + (i & 4 ? 1 : -1) * (h[2] + fe);
        const w = V[3] * x + V[7] * y + V[11] * z + V[15];
        if (w < 0.02) {
          behind++;
          continue;
        }
        const cx = (V[0] * x + V[4] * y + V[8] * z + V[12]) / w,
          cy = (V[1] * x + V[5] * y + V[9] * z + V[13]) / w;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
      }
      if (behind === 8) continue;
      if (behind) {
        x0 = y0 = -1;
        x1 = y1 = 1;
      }
      if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) continue;
      q.R = R;
      q.fe = fe;
      q.dist = dist;
      q.rect[0] = cl(x0);
      q.rect[1] = cl(y0);
      q.rect[2] = cl(x1);
      q.rect[3] = cl(y1);
      list.push(q);
    }
    if (list.length > S.MAXR) fold(list, S.MAXR);
    if (!list.length) return 0;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1,
      cover = 0;
    GRID.fill(0);
    for (const q of list) {
      const a = q.rect;
      if (a[0] < x0) x0 = a[0];
      if (a[1] < y0) y0 = a[1];
      if (a[2] > x1) x1 = a[2];
      if (a[3] > y1) y1 = a[3];
      const gx1 = Math.min(16, Math.ceil((a[2] + 1) * 8)),
        gy1 = Math.min(9, Math.ceil((a[3] + 1) * 4.5));
      for (let y = Math.floor((a[1] + 1) * 4.5); y < gy1; y++)
        for (let x = Math.floor((a[0] + 1) * 8); x < gx1; x++)
          if (!GRID[y * 16 + x]) {
            GRID[y * 16 + x] = 1;
            cover++;
          }
    }
    cover /= 144;
    F.cover = cover;
    const fr = r.temporal.frames;
    let fresh = F.last !== fr - 1 || pc.u[9] > 0.5 || F.key !== pc.lit ? 1 : 0;
    const b = k.block ? Math.max(1, Math.round(k.block)) : fresh ? (cover >= k.heavy ? 3 : 2) : F.b;
    if (b !== F.b) fresh = 1;
    use(b);
    F.last = fr;
    F.fresh = !!fresh;
    F.age = fresh ? 0 : F.age + 1;
    F.sparse = F.b > 1 && k.half <= 1 && cover >= k.half;
    const alt = (F.alt = F.sparse && F.age >= 6 && fr >= 6);
    const n = alt ? fr >> 1 : fr,
      SB = b > 2 ? SUB3 : SUB,
      sub = (b > 2 ? n & 7 : n & 3) * 2,
      px = r.h / 810;
    const put = (i, a, b, c, e) => {
      U[i * 4] = a;
      U[i * 4 + 1] = b;
      U[i * 4 + 2] = c;
      U[i * 4 + 3] = e;
    };
    put(0, k.ao, k.cavity, k.face, k.lobe);
    put(1, k.sheen, k.sun, k.spread, k.sunReach);
    put(2, k.hold, k.lim, k.lift, k.fade0);
    put(3, k.fade1, list.length, k.amount, k.debug);
    put(4, k.leaf, k.leafSun, k.deep, k.blend);
    put(5, k.maxPx * px, k.minPx * px, k.hue, k.sunCav);
    put(6, eye[0], eye[1], eye[2], zfar);
    put(
      7,
      M[0] * s[0] + M[4] * s[1] + M[8] * s[2],
      M[1] * s[0] + M[5] * s[1] + M[9] * s[2],
      -(M[2] * s[0] + M[6] * s[1] + M[10] * s[2]),
      pc.u[10],
    );
    U[55] = level(t);
    put(
      8,
      (x0 * 0.5 + 0.5) * r.w - 2,
      (0.5 - y1 * 0.5) * r.h - 2,
      (x1 * 0.5 + 0.5) * r.w + 2,
      (0.5 - y0 * 0.5) * r.h + 2,
    );
    put(9, fresh, F.b > 1 ? SB[sub] : 0, F.b > 1 ? SB[sub + 1] : 0, F.b);
    put(10, k.sunPx * px, k.bias, k.cavPx * px, k.horizon);
    put(11, k.trim, k.trimLeaf, alt ? 1 + (fr & 1) : 0, k.leafReach);
    put(12, k.leak, k.sunForm, k.petalHue, k.anchor);
    put(13, b === 2 && !k.block && cover >= k.heavy ? 1 : 2, k.prior, k.sunPrior, U[55]);
    put(14, k.petalAnchor, k.petalLim, 0, 0);
    for (let i = 0; i < list.length; i++) {
      const { R, c, h, fe } = list[i],
        j = S.NK + i * S.NR;
      put(j, c[0], c[1], c[2], fe);
      put(j + 1, h[0], h[1], h[2], R.reach);
      put(j + 2, R.thick, R.opacity, R.strength, R.sun);
      put(
        j + 3,
        R.ao,
        R.face,
        R.sheen,
        R.only === 'leaf' ? 1 : R.only === 'solid' ? -1 : R.only === 'green' ? 2 : R.only === 'noPetal' ? 3 : 0,
      );
      put(j + 4, R.cast || 1, R.until || 1e3, R.kind === 'petal' ? 1 : 0, 0);
    }
    d.queue.writeBuffer(K.buffer, 0, U, 0, (S.NK + list.length * S.NR) * 4);
    return list.length;
  };
  const feat = {
    name: 'j8-shade',
    owner: 'shade',
    after_gi(e) {
      F.active = 0;
      if (!F.on || r.skip?.gi || r.env.debugView || pc.set.giDebug || !pc.lit || !r.depthMS || !(F.set.amount > 0))
        return;
      F.scan?.();
      if (F.held?.() || (!F.set.opening && pc.cam?.shot === 0 && pc.t < 6)) return;
      F.active = fill();
      if (!F.active) return;
      const T = F.T,
        B = F.R,
        a = pc.k,
        fr = r.temporal.frames,
        cur = F.alt ? T.cur2 : T.cur,
        early = F.fresh || F.age < 8;
      if (early || (fr & 3) === 0) pc.pass(e, 'j8sKey', T.key, B.key);
      pc.pass(e, 'j8sTrace', cur, B.trace);
      if (early || (fr & 3) === 2) {
        F.mi ^= 1;
        B.mean[F.mi].src = cur;
        pc.pass(e, 'j8sMean', B.mout[F.mi], B.mean[F.mi]);
      }
      const acc = B.acc[a + F.mi * 2];
      acc.cur = cur;
      pc.pass(e, 'j8sAccum', B.out[a], acc);
      if (F.set.debug && pc.P.j8sDebug?.pipe)
        pc.pass(e, 'j8sDebug', pc.lit, { ...B.apply, hist: T.h[a], nrm: r.nrmTex, key: T.key });
      else pc.pass(e, 'j8sApply', pc.lit, B.apply, true);
    },
    dispose: () => F.dispose(),
  };
  F.dispose = () => {
    free();
    K.buffer.destroy();
    const i = r.features.indexOf(feat);
    if (i >= 0) r.features.splice(i, 1);
    if (pc.j8shade === F) pc.j8shade = null;
  };
  F.attachNow = () => {
    if (!r.features.includes(feat)) r.features.push(feat);
  };
  if (!later) F.attachNow();
  pc.j8shade = F;
  return F;
}

const byDist = (a, b) => a.dist - b.dist,
  soft = (q) => q.R.kind === 'leaf' || q.R.kind === 'petal';
function fold(list, max) {
  list.sort(byDist);
  for (let n = max; n < list.length; n++) {
    const q = list[n];
    let best = null,
      bd = Infinity;
    for (let j = 0; j < max; j++) {
      const m = list[j],
        d = Math.hypot(m.c[0] - q.c[0], m.c[1] - q.c[1], m.c[2] - q.c[2]) + (soft(m) === soft(q) ? 0 : 2);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    if (bd > 3) continue;
    for (let i = 0; i < 3; i++) {
      const lo = Math.min(best.c[i] - best.h[i], q.c[i] - q.h[i]),
        hi = Math.max(best.c[i] + best.h[i], q.c[i] + q.h[i]);
      best.c[i] = (lo + hi) / 2;
      best.h[i] = (hi - lo) / 2;
    }
    const a = best.rect,
      b = q.rect;
    a[0] = Math.min(a[0], b[0]);
    a[1] = Math.min(a[1], b[1]);
    a[2] = Math.max(a[2], b[2]);
    a[3] = Math.max(a[3], b[3]);
  }
  list.length = max;
}
