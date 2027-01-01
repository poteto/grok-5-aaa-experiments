import { seatLive } from './rig-vole-live.js';
import { local, putLocal, applyL, rToV, vToR, mulR } from './rig-math.js';

let R = null,
  J = [];
const D2R = Math.PI / 180;

function carriage(c, side) {
  if (!c || !(c[0] || c[1] || c[2])) return null;
  const a = vToR([0, -side * c[0] * D2R, 0]),
    b = vToR([0, 0, c[1] * D2R]),
    d = vToR([side * c[2] * D2R, 0, 0]);
  return mulR(mulR(d, b), a);
}

export function setup(fx) {
  R = fx?.rig || null;
  J = [];
  if (!R?.joints) return;
  for (const j of R.joints) {
    const d = [j.c[0] - j.o[0], j.c[1] - j.o[1], j.c[2] - j.o[2]],
      gain = j.gain ?? 1,
      max = (j.max || 0) * D2R,
      C = carriage(j.carry, j.side);
    const shape = gain !== 1 || max > 0 || !!C;
    J.push({ ...j, d, gain, max, C, shape, on: shape || Math.hypot(...d) > 1e-6 });
  }
  if (!J.some((j) => j.on)) J = [];
}

export function pose(m) {
  if (!J.length) return m;
  const L = J.map((j) => local(m, j.p, j.b));
  for (let i = 0; i < J.length; i++) {
    const j = J[i],
      l = L[i];
    const q = applyL(l, j.o),
      s = [q[0] - j.o[0], q[1] - j.o[1], q[2] - j.o[2]];
    let Rm = l.R;
    if (j.shape) {
      let v = rToV(Rm).map((x) => x * j.gain);
      if (j.max > 0) {
        const a = Math.hypot(...v);
        if (a > 1e-9) {
          const k = (j.max * Math.tanh(a / j.max)) / a;
          v = v.map((x) => x * k);
        }
      }
      Rm = vToR(v);
      if (j.C) Rm = mulR(j.C, Rm);
    }
    const c = j.c,
      t = [0, 1, 2].map((r) => c[r] + s[r] - (Rm[3 * r] * c[0] + Rm[3 * r + 1] * c[1] + Rm[3 * r + 2] * c[2]));
    putLocal(m, j.p, j.b, { R: Rm, t });
  }
  return m;
}

function keepForeleg(P, I, n0) {
  const mesh = P.mesh;
  if (!n0 || !(P.n > n0) || !I.bufs || !(mesh instanceof ArrayBuffer) || mesh.byteLength !== P.n * 96) return;
  const T = (I.world.tunables ||= {});
  const val = T.foreleg;
  let cnt = P.n,
    on = false;
  const restore = () => {
    if (!on) return;
    on = false;
    delete mesh.byteLength;
    Object.defineProperty(P, 'n', { value: cnt, writable: true, enumerable: true, configurable: true });
  };
  const plain = (v) =>
    Object.defineProperty(T, 'foreleg', { value: v, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(T, 'foreleg', {
    configurable: true,
    enumerable: true,
    get: () => val,
    set(v) {
      plain(v);
      if (P.mesh !== mesh || I.bufs.heroRest) return;
      cnt = P.n;
      on = true;
      Object.defineProperty(mesh, 'byteLength', { value: n0 * 96, configurable: true });
      Object.defineProperty(P, 'n', {
        configurable: true,
        enumerable: true,
        set: (x) => {
          cnt = x;
        },
        get: () => {
          if (I.bufs.heroRest) restore();
          return on ? n0 : cnt;
        },
      });
      queueMicrotask(restore);
    },
  });
  unarm = () => {
    restore();
    if (Object.getOwnPropertyDescriptor(T, 'foreleg')?.get) plain(val);
  };
}
let unarm = null;

export const live = {
  needs: (k) => (k === 'pose' ? J.length > 0 : k === 'inertia' ? !!R && R.sway != null && R.sway !== 1 : true),
  prepare(P, spec, I) {
    setup(spec?.fx?.foxaux);
    {
      try {
        keepForeleg(P, I, spec?.fx?.foxaux?.n0 || R?.n0);
      } catch (e) {
        console.warn('[foxaux] foreleg', e);
      }
    }
  },
  async create(ctx) {
    const I = ctx.world?.foxbody?.I;
    if (I && R?.vole?.seat) await seatLive(ctx, I);
  },
  attach() {
    if (unarm) {
      unarm();
      unarm = null;
    }
  },
  pose(m, t, slot, I) {
    return pose(m);
  },
  inertia(t, inert, api, I) {
    if (!R || R.sway === 1 || R.sway == null) return;
    for (let b = 8; b < 16; b++) for (let k = 0; k < 3; k++) inert[12 * b + k] *= R.sway;
  },
};
