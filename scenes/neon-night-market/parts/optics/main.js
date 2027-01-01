import * as SC from './scene.js';
import * as SH from './shade.js';

const HDR = 16;
const H = (globalThis.__optics ||= { info: {} });
export const STATE = H;

function hookShaders() {
  const L = (globalThis.__lightHooks ||= {
    on: false,
    splices: {},
    tails: {},
    bufs: new WeakMap(),
    cubes: [],
    raw: null,
    log: [],
  });
  const splice = (code, label) => {
    if (
      !H.on ||
      (label !== 's2-main' && label !== 's2-props') ||
      !code.includes('@fragment fn fs(') ||
      code.includes('fn opOn(') ||
      /@group\(1\)\s*@binding\(1[4-9]/.test(code)
    )
      return code;
    try {
      const c = SH.splice(code);
      H.info.spliced = (H.info.spliced || 0) + 1;
      return c;
    } catch (e) {
      H.info.err = String(e.message);
      console.warn('optics: splice skipped for ' + label + ' (' + e.message + ')');
      return code;
    }
  };
  delete L.splices.optics;
  L.splices.optics = splice;
  if (!L.on && !H.own) {
    H.own = true;
    const P = GPUDevice.prototype,
      make = P.createShaderModule;
    P.createShaderModule = function (desc) {
      if (desc && typeof desc.code === 'string' && !L.on) {
        const c = L.splices.optics(desc.code, desc.label || '');
        if (c !== desc.code) return make.call(this, { ...desc, code: c });
      }
      return make.call(this, desc);
    };
  }
}

const mkBuf = (d, data) => {
  const b = d.createBuffer({
    size: Math.max(1024, Math.ceil(data.byteLength / 16) * 16),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
};
function ensure(d) {
  if (H.d === d && H.sb) return;
  H.d = d;
  H.fixed = null;
  H.sb = mkBuf(d, new Uint32Array(256));
}

function head() {
  const P = new Float32Array(HDR * 4),
    K = H.cfg;
  SH.PARAMS.forEach((k, i) => {
    const v = K[k];
    P[i] = typeof v === 'number' ? v : +v || 0;
  });
  if (H.fixed) P.set(H.fixed, HDR * 4 - 8);
  return P;
}

export function install(S, cfg) {
  const R = S.stall2 && S.stall2.R;
  if (!R || !String(R.makePass).includes('__optics') || !String(R.makeShared).includes('__optics')) {
    H.on = false;
    console.warn('optics: hooks missing in stall2/render.js');
    return false;
  }
  H.on = true;
  H.cfg = { ...SH.DEFAULTS, ...cfg };
  hookShaders();
  H.lay = (d, vis, L) => {
    if (vis !== 2 || L.length !== 14 || !L[6] || !L[6].texture || L[6].texture.viewDimension !== 'cube-array') return L;
    ensure(d);
    H.base = L.length;
    return [...L, { buffer: { type: 'read-only-storage' } }];
  };
  H.grp = (layout, res, G) => (H.base && layout === G.L1 && res.length === H.base ? [...res, H.sb] : res);
  H.scene = (d, D, X) => {
    ensure(d);
    build(d, D, X);
  };
  H.set = (o) => {
    Object.assign(H.cfg, o);
    if (H.sb && H.fixed) H.d.queue.writeBuffer(H.sb, 0, head());
    const p = S.stall2.plates;
    if (p && typeof p === 'object') p.rev = (p.rev || 0) + 1;
  };
  return true;
}

function build(d, D, X) {
  const t0 = performance.now(),
    Hd = D.H;
  const R = SC.recover(D, SC.lamps(Hd, (X.C && X.C.live) || Hd.live || []));
  const oOb = HDR + R.A.length / 4;
  const all = new Uint32Array(oOb * 4 + R.ids.length / 2);
  H.fixed = [HDR, oOb, D.nv, R.V.length, 0, 0, 0, 0];
  all.set(new Uint32Array(head().buffer), 0);
  all.set(new Uint32Array(R.A.buffer), HDR * 4);
  all.set(new Uint32Array(R.ids.buffer), oOb * 4);
  if (H.sb) H.sb.destroy();
  H.sb = mkBuf(d, all);
  Object.assign(H.info, {
    ms: Math.round(performance.now() - t0),
    objects: R.V.filter((v) => v.w > 0.02).length,
    mb: +(all.byteLength / 1e6).toFixed(1),
  });
}
