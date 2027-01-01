export const CRAG = { shot: 'crag', shift: 10, simOffset: -5.3, hostOffset: 4.7, span: [10, 17.0], at: [-27.5, -6.6] };
export const OFF_ALL = 'reachliquid';

export function inCrag(fr, engine) {
  const s = fr?.shot ?? engine?.frameInfo?.shot;
  if (s && s.id !== undefined) return s.id === CRAG.shot;
  const ft = fr?.filmT ?? engine?.frameInfo?.filmT;
  if (ft !== undefined) return ft >= 0 && ft < CRAG.span[1] - CRAG.shift;
  return true;
}

export function cragOffset(fr) {
  return inCrag(fr) ? CRAG.simOffset : 1e6;
}

export function cragFilm(fr) {
  return fr?.filmT === undefined ? undefined : fr.filmT + CRAG.shift;
}
export function isOff(engine, part) {
  const o = engine?.off;
  return !!o && (o.has(OFF_ALL) || (!!part && (Array.isArray(part) ? part.some((k) => o.has(k)) : o.has(part))));
}

const DRAW = ['drawVolume', 'drawWater', 'drawTransparent', 'drawOpaque', 'drawPostTAA', 'drawSky', 'drawShadow'];
const frameOf = (args, e) =>
  args.find((a) => a && typeof a === 'object' && a.t !== undefined && (a.shot !== undefined || a.cam !== undefined)) ||
  e?.currentFrame;

function idle(e, part, self, f, args) {
  const o = e?.off;
  if (!o) return;
  const added = [OFF_ALL, ...[part].flat()].filter((k) => k && !o.has(k));
  added.forEach((k) => o.add(k));
  try {
    return f.apply(self, args);
  } finally {
    added.forEach((k) => o.delete(k));
  }
}
const wrapPrep = (f, part) =>
  function (...args) {
    const e = this.__reachEngine;
    return inCrag(frameOf(args, e), e) && !isOff(e, part) ? f.apply(this, args) : idle(e, part, this, f, args);
  };
const wrapDraw = (f, part) =>
  function (...args) {
    const e = this.__reachEngine;
    if (!inCrag(frameOf(args, e), e)) {
      if (this.state) this.state.active = false;
      return;
    }
    return isOff(e, part) ? idle(e, part, this, f, args) : f.apply(this, args);
  };

export function gate(Cls, part, tune, alias) {
  if (alias) part = [part, alias];
  const P = Cls.prototype,
    init = P.init;
  if (typeof P.prepare === 'function') P.prepare = wrapPrep(P.prepare, part);
  for (const k of DRAW) if (typeof P[k] === 'function') P[k] = wrapDraw(P[k], part);
  P.init = async function (ctx, ...r) {
    this.__reachEngine = ctx.engine;
    const out = await init?.call(this, ctx, ...r);
    if (Object.hasOwn(this, 'prepare') && typeof this.prepare === 'function')
      this.prepare = wrapPrep(this.prepare, part);
    for (const k of DRAW)
      if (Object.hasOwn(this, k) && typeof this[k] === 'function') this[k] = wrapDraw(this[k], part);
    if (this.ready !== false && !isOff(ctx.engine, part)) globalThis.__reachliquidOn = true;
    try {
      await tune?.(this, ctx);
    } catch (e) {
      console.warn('[reach] tuning skipped', e);
    }
    return out;
  };
  return Cls;
}

export function plumeMuted(x, z, t, big, box) {
  if (!box) return false;
  const s = ((t % 24) + 24) % 24;
  return s > CRAG.hostOffset - 1.5 && s < CRAG.hostOffset + 7.0 && x > box[0] && x < box[2] && z > box[1] && z < box[3];
}

export function screenBox(M, lo, hi, pad = 0) {
  if (!M) return null;
  let x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0;
  for (let c = 0; c < 8; c++) {
    const x = c & 1 ? hi[0] + pad : lo[0] - pad,
      y = c & 2 ? hi[1] + pad : lo[1] - pad,
      z = c & 4 ? hi[2] + pad : lo[2] - pad;
    const w = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (w < 0.5) return null;
    const u = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / w) * 0.5 + 0.5,
      v = 0.5 - ((M[1] * x + M[5] * y + M[9] * z + M[13]) / w) * 0.5;
    x0 = Math.min(x0, u);
    x1 = Math.max(x1, u);
    y0 = Math.min(y0, v);
    y1 = Math.max(y1, v);
  }
  const cl = (v) => Math.min(1, Math.max(0, v));
  return [cl(x0), cl(y0), cl(x1), cl(y1)];
}

export function scissor(b, w, h, grow = 0) {
  if (!b) return [0, 0, w, h];
  const x = Math.max(0, Math.min(w - 1, Math.floor(b[0] * w) - grow)),
    y = Math.max(0, Math.min(h - 1, Math.floor(b[1] * h) - grow));
  return [
    x,
    y,
    Math.max(1, Math.min(w, Math.ceil(b[2] * w) + grow) - x),
    Math.max(1, Math.min(h, Math.ceil(b[3] * h) + grow) - y),
  ];
}
