import { makeDriver } from './drive.js';
import {
  EXTRA,
  ROW_T2,
  ROW_T3,
  ROW_S,
  ROW_U,
  ROW_F,
  ROW_L,
  ROW_M,
  ROW_G,
  furFits,
  strandCode,
  findSplit,
} from './look.js';
import { FUR_KNOBS, packFur, tuftMeans } from './fur.js';
import { tableOn, SITES } from './patch.js';
import { markGrid } from './blend.js';

const BASE = {
  light: 0.9,
  depth: 1.1,
  form: 1.15,
  scene: 0.9,
  warm: 0.6,
  contact: 0.5,
  glint: 0.4,
  loose: 1.0,
  push: 0.6,
  spread: 0.55,
  ceiling: 0.42,
  shed: 1,
  force: 1,
  hold: 1,
  gain: 1.0,
  linger: 1.6,
  patch: 1,
  patchSize: 1,
  seed: 0,
  muzzle: 0.7,
  faceGain: 0.9,
  faceTop: 0.24,
  bodyGain: 0.75,
  legGain: 0.3,
  edge: 16,
  solid: 0.92,
  skirt: 0.06,
  rag: 0.8,
  stray: 1.0,
  clump: 1.6,
  lift: 0.6,
  relief: 1.2,
  clean: 1,
  granule: 0.46,
  settle: 0.7,
  granuleF: 170,
  clearTip: 0.6,
  fleck: 1.45,
  tear: 1,
  fleckK: 1.15,
  granuleS: 1.2,
  snowFill: 1.0,
  crumb: 1,
  snowSun: 0.9,
  core: 3.2,
  merge: 0.5,
  shoulder: 0,
  snowHue: 0.7,
  lone: 0.03,
  cluster: 90,
  broken: 0.4,
  gather: 0.6,
  ...FUR_KNOBS,
};

export const LOOKS = [{ name: 'crumbs', ...BASE }];
const KEYS = Object.keys(BASE);
const TAIL = 16400;

export const st = {
  extra: EXTRA,
  on: true,
  ok: false,
  buf: null,
  dev: null,
  D: null,
  live: null,
  P: null,
  data: new Float32Array(EXTRA * 4),
  world: null,
  err: null,
  opt: {},
};

export function resolve(P) {
  const L = LOOKS[Math.max(0, Math.min(LOOKS.length - 1, Math.round(P.look || 0)))],
    K = {};
  for (const k of KEYS) K[k] = P[k] != null && P[k] >= 0 ? +P[k] : L[k];
  return K;
}
export function defaults(P) {
  for (const k of KEYS) if (!(k in P)) P[k] = -1;
  return P;
}

export function pack(D, tufts, K, master, q = 1) {
  const d = st.data,
    F = D.F;
  d[0] = F ? 1 : 2;
  d[1] = master;
  d[2] = q >= 0.5 ? 1 : 0;
  d.set([K.light, K.depth, 0, K.form, K.scene, K.warm, K.contact, K.glint, 0, 0, K.loose, 0], 16);
  d[32] = st.split?.[0] || 0;
  d[33] = st.split?.[1] || 0;
  d.set(
    [
      K.granule,
      K.settle,
      Math.max(50, K.granuleF),
      K.clearTip,
      K.fleck,
      K.tear,
      K.fleckK,
      K.granuleS,
      K.snowFill,
      0,
      K.crumb,
      K.snowSun,
      K.core,
      K.merge,
      K.shoulder,
      K.snowHue,
      Math.min(1, K.lone),
      Math.max(20, K.cluster),
      K.broken,
      0,
    ],
    ROW_L * 4,
  );
  const LP = st.world?.light?.params;
  packFur(d, ROW_F, K, master, d[2], st.means, st.grid, LP?.coatGriz > 0 ? Math.min(1, K.beside) : 0);
  const n = Math.min(D.n, 4096);
  let full = false;
  if (!F) {
    d[3] = 0;
    if (st.buf) st.dev.queue.writeBuffer(st.buf, st.buf.size - TAIL - EXTRA * 16 + ROW_F * 16, d, ROW_F * 4, 8 * 4);
    return 4;
  }
  const R = {
    sg: Math.max(0.5, K.edge),
    cap: Math.min(1, Math.max(0.3, K.solid)),
    sk: Math.min(0.8, Math.max(0, K.skirt)),
    gran: K.granule,
    rag: K.rag,
    hair: K.stray,
    core: K.core,
    merge: K.merge,
    fill: 1,
    zk: Math.max(0.2, K.gather),
  };
  const pk = `${F.key}|${Object.values(R).join()}`;
  if (pk !== st.pk || st.pF !== F) {
    st.pk = pk;
    st.pF = F;
    full = true;
    tableOn(F.hz, R, d, ROW_T2 * 4);
    tableOn(F.rz, { ...R, fill: 0.75 }, d, ROW_T3 * 4);
    F.sites.forEach((S, j) => {
      const u = (S.seed * 0.618) % 1,
        v = (S.seed * 0.377) % 1;
      d.set([...S.c, S.r, ...S.a, S.s, ...S.n, S.kind, S.seed, S.stretch, u, v], (ROW_S + 4 * j) * 4);
    });
    st.near = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const q = tufts[i],
        o = (ROW_U + 4 * i) * 4,
        p = [0, 1, 2].map((k) => q.root[k] + 0.8 * (q.tip[k] - q.root[k]));
      let near = 0;
      if (F.region[i]) {
        const L = [];
        F.sites.forEach((S, j) => {
          const dd = Math.hypot(p[0] - S.c[0], p[1] - S.c[1], p[2] - S.c[2]);
          if (dd < S.r * 5 + 0.03) L.push([dd, j + 1]);
        });
        L.sort((a, b) => a[0] - b[0]);
        near = (L[0]?.[1] || 0) + 32 * (L[1]?.[1] || 0);
      }
      st.near[i] = near ? 1 : 0;
      d[o + 4] = q.root[0];
      d[o + 5] = q.root[1];
      d[o + 6] = q.root[2];
      d[o + 7] = D.B.ok ? D.B.pack[i] : 0.5;
      d[o + 13] = F.region[i] || 2;
      d[o + 14] = near;
    }
  }
  const left = D.leftK || 0,
    keep = 1 - (D.swept || 0);
  d.set(
    [
      1,
      R.sg,
      R.cap,
      F.sc,
      R.sk,
      K.rag,
      K.clump,
      K.lift,
      F.hm,
      R.zk / F.hsd,
      left,
      K.relief,
      ...F.o,
      K.stray,
      F.bm,
      R.zk / F.bsd,
      F.lm,
      R.zk / F.lsd,
      Math.min(SITES, F.sites.length),
      K.bodyGain,
      D.swept || 0,
      K.legGain,
    ],
    36,
  );
  let any = left > 0 ? 1 : 0;
  const idle = keep <= 0 || D.idle;
  if (!idle || !st.idle || left !== st.left || full) {
    const G = [K.bodyGain, 1, K.bodyGain, K.legGain];
    for (let i = 0; i < n; i++) {
      const o = (ROW_U + 4 * i) * 4,
        r = F.region[i],
        g = G[r] * keep;
      let c = idle ? 0 : D.cov[i] * g;
      if (c <= 0.006) c = 0;
      const site = st.near[i] && left > 0 ? left : 0;
      if (c > 0) {
        any = 1;
        d[o + 1] = D.grad[3 * i] * g;
        d[o + 2] = D.grad[3 * i + 1] * g;
        d[o + 3] = D.grad[3 * i + 2] * g;
        d[o + 12] = D.loose[i];
      }
      d[o] = c > 0 ? c : site > 0 ? -1 : 0;
      d[o + 15] = site;
    }
    st.idle = idle;
    st.left = left;
    st.dirty = true;
  }
  d[3] = any;
  if (full) {
    st.dirty = false;
    return ROW_M * 4;
  }
  if (st.buf)
    st.dev.queue.writeBuffer(
      st.buf,
      st.buf.size - TAIL - EXTRA * 16 + ROW_F * 16,
      d,
      ROW_F * 4,
      (ROW_L - ROW_F + 5) * 4,
    );
  if (st.dirty) {
    st.dirty = false;
    return (ROW_U + 4 * n) * 4;
  }
  return ROW_U * 4;
}

const scratch = new Float32Array(4100);

export function install(FH) {
  if (FH.PARTS.some((p) => p.name === 'coat')) return;
  const prev = FH.last('coatSnow');
  const hostFill = (t, data, api) => {
    if (prev?.fill) prev.fill(t, data, api);
  };
  const fill = (t, data, api) => {
    hostFill(t, data, api);
    st.filled = true;
    if (!st.buf || !st.ok || !st.P) return;
    const off = st.buf.size - TAIL - EXTRA * 16;
    try {
      const master = st.on ? Math.max(0, Math.min(1, st.P.k)) : 0;
      if (master <= 0 || st.err) {
        st.data[0] = 0;
        st.dev.queue.writeBuffer(st.buf, off, st.data, 0, 4);
        return;
      }
      if (st.live !== api.live) {
        st.live = api.live;
        const host = (tt, out) => {
          scratch.fill(0);
          scratch[0] = 1;
          for (const [i, p, g] of api.live)
            scratch[4 + i] = Math.min(1, api.C.at(p, tt) * g * (api.params.snowGain ?? 1));
          hostFill(tt, scratch, api);
          out.set(scratch.subarray(4, 4 + out.length));
        };
        st.D = makeDriver(api.H, api.world || st.world, api.tufts, host, st.opt);
        console.log('[coat]', JSON.stringify(st.D.B.stats || { none: true }));
      }
      const K = resolve(st.P);
      st.D.frame(t, data.subarray(4), K);
      const len = pack(st.D, api.tufts, K, master, st.P.quality ?? 1);
      st.dev.queue.writeBuffer(st.buf, off, st.data, 0, len);
    } catch (e) {
      st.err = String(e.stack || e);
      console.warn('[coat] off:', st.err);
      st.data[0] = 0;
      st.dev.queue.writeBuffer(st.buf, off, st.data, 0, 4);
    }
  };
  FH.PARTS.push({ name: 'coat', coatSnow: { head: prev?.head, block: prev?.block, fill } });
}

function grab(buf, label) {
  try {
    if (buf.mapState !== 'mapped') return buf;
    const get = buf.getMappedRange.bind(buf),
      un = buf.unmap.bind(buf);
    let r = null;
    buf.getMappedRange = (...a) => (r = get(...a));
    buf.unmap = () => {
      try {
        if (r) (st.grab ||= {})[label] = new Uint8Array(r.slice(0));
      } catch (e) {
        st.grab = null;
      }
      delete buf.getMappedRange;
      delete buf.unmap;
      return un();
    };
  } catch (e) {}
  return buf;
}

function splice(code) {
  if (!st.buf || code.includes('const CT_X')) return code;
  let c = strandCode(code);
  if (!c) {
    st.ok = false;
    return code;
  }
  st.fur = furFits(code);
  st.ok = true;
  return st.after ? st.after(c) : c;
}

export const ext = {
  name: 'coat',
  order: 900,
  knobs: { k: 1, look: 0, quality: 1 },
  shader(code, label) {
    if (label === 'coatProbe') st.seen = true;
    if (label === 'heroStrand') return splice(code);
    if (!st.split && code.includes('onFox')) st.split = findSplit(code);
    return code;
  },
  async early(ctx, api) {
    let FH;
    try {
      FH = await import('../../modules/force/hooks.js');
    } catch (e) {
      console.warn('[coat] no force hooks', e);
      return;
    }
    if (!FH?.PARTS || !FH.last) return;
    install(FH);
    st.P = defaults(api.params);
    st.world = ctx.world;
    st.dev = ctx.renderer.device;
    st.opt = ctx.options.coat?.phys || {};
    Object.assign(st.P, ctx.options.coat?.knobs || {});
    const dev = st.dev,
      mk = dev.createBuffer.bind(dev);
    dev.createBuffer = (d) => {
      if (d?.label === 'heroHeads' || d?.label === 'heroPts') return grab(mk(d), d.label);
      if (d?.label !== 'heroInert') return mk(d);
      st.buf = mk({ ...d, size: Math.ceil(d.size / 16) * 16 + EXTRA * 16 });
      try {
        if (st.grab?.heroHeads && st.grab.heroPts) {
          const t0 = performance.now(),
            M = tuftMeans(st.grab.heroHeads, st.grab.heroPts);
          if (M) {
            dev.queue.writeBuffer(st.buf, st.buf.size - TAIL - EXTRA * 16 + ROW_M * 16, M);
            st.means = true;
          }
          const G = M && markGrid(st.grab.heroHeads, st.grab.heroPts);
          if (G) {
            dev.queue.writeBuffer(st.buf, st.buf.size - TAIL - EXTRA * 16 + ROW_G * 16, G);
            st.grid = true;
          }
          st.meansMs = Math.round(performance.now() - t0);
        }
      } catch (e) {
        console.warn('[coat] no tuft means', e);
      }
      st.grab = null;
      return st.buf;
    };
    st.seen = false;
    if (Object.hasOwn(dev, 'createShaderModule')) dev.createShaderModule({ code: '// coat probe', label: 'coatProbe' });
    if (Object.hasOwn(dev, 'createShaderModule') && !st.seen) {
      const ms = dev.createShaderModule.bind(dev);
      dev.createShaderModule = (d) => {
        if (d?.label !== 'heroStrand') return ms(d);
        let c = d.code;
        try {
          c = splice(d.code);
        } catch (e) {
          console.warn('[coat] splice failed', e);
          st.ok = false;
        }
        return ms(c === d.code ? d : { ...d, code: c });
      };
    }
  },
  create(ctx) {
    ctx.world.coatStats = () => ({
      ...(st.D?.B.stats || {}),
      ok: st.ok,
      fur: st.fur,
      means: st.means ? st.meansMs : -1,
      grid: !!st.grid,
      beside: st.world?.light?.params?.coatGriz || 0,
      buf: !!st.buf,
      err: st.err,
      split: st.split || null,
      forceOK: st.D?.forceOK,
      half: st.D?.half,
      brief: st.D?.brief,
      hold: st.D?.holdInfo,
    });
    if (!st.buf) return null;
    return {
      name: 'coat',
      order: 5000,
      update() {
        if (!st.filled && st.data[0] > 0) {
          st.data[0] = 0;
          st.dev.queue.writeBuffer(st.buf, st.buf.size - TAIL - EXTRA * 16, st.data, 0, 4);
        }
        st.filled = false;
      },
    };
  },
  off(v) {
    st.on = v;
  },
};
