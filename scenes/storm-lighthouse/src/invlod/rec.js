import './fetch.js';
import CFG from './config.js';
const R = { stones: [], extra: {}, on: true };
globalThis.INVLOD = R;
export function reset() {
  R.stones = [];
  R.extra = {};
  R.on = true;
  globalThis.INVLOD = R;
}

export function begin(opts = {}) {
  reset();
  if (
    (CFG.files || []).includes('pieces.bin') &&
    !opts.invLodLive &&
    !opts.invLod &&
    opts.invLodRelief === undefined &&
    opts.invLodQuality === undefined &&
    !opts.invLodCams
  ) {
    R.on = false;
    delete globalThis.INVLOD;
  }
}

export function release() {
  for (const s of R.stones)
    if (s.proto) {
      delete s.proto.invB;
      if (s.proto.geo) delete s.proto.geo.invO;
    }
  R.stones = [];
  R.extra = {};
  R.grp = null;
  delete globalThis.INVLOD;
  delete globalThis.INVLOD_FETCH;
}
R.block = (g, o) => {
  g.invO = o;
};
R.flat = (src, geo, proto, M, seed, wear, o, v0, i0) => {
  R.stones.push({
    kind: 'block',
    src,
    geo,
    proto,
    name: proto.flags?.name || '',
    o: proto.geo.invO || null,
    M: Array.from(M),
    seed,
    wear,
    add: o,
    v0,
    v1: geo.nv,
    i0,
    i1: geo.ni,
  });
};
R.quad = (geo, st, S, A, B, C, D, out, o, v0, i0, grp) => {
  if (geo.ni === i0) return;
  R.stones.push({
    kind: 'quad',
    src: 'works',
    geo,
    style: typeof st === 'string' ? st : 'custom',
    S,
    q: [A, B, C, D].map((p) => [p[0], p[1], p[2]]),
    out: [out[0], out[1], out[2]],
    o,
    v0,
    v1: geo.nv,
    i0,
    i1: geo.ni,
    grp,
  });
};

R.note = (k, v) => {
  (R.extra[k] ||= []).push(v);
};
export default R;
