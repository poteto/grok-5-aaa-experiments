import { warm, take } from './rig-side.js';

const SIDE = new URL('./rig-packw.js', import.meta.url);
const at = (p) => new URL('../../modules/' + p, import.meta.url).href;
const SHARED = ['forge/groomk/knobs.js', 'decorate/look/params.js', 'creature/fix/tailroot.js'];
let J = null,
  mods = null,
  shared = null;

const load = () =>
  (mods ||= Promise.all([
    import('./rig-pack.js'),
    import(at('decorate/look/build.js')),
    ...SHARED.map((f) => import(at(f)).catch(() => null)),
  ]));

const loadShared = () =>
  Promise.all(SHARED.map((f) => import(at(f)).catch(() => null))).then((SH) => {
    shared = settings(SH);
  });
if (globalThis.__fxPack || typeof WorkerGlobalScope !== 'undefined') loadShared();
const settings = (SH) => {
  const out = {};
  SHARED.forEach((f, i) => {
    const m = SH[i];
    if (m)
      for (const k in m) {
        const v = m[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) out[f + ':' + k] = v;
      }
  });
  return out;
};
const src = (f) => {
  try {
    return Function.prototype.toString.call(f).replace(/\s+/g, ' ');
  } catch {
    return '';
  }
};
const norm = (s) => s.replace(/\s+/g, ' ');

const OVERWRITES = [
  'const S = ctx._shade; if (!S?.rec || !Pk.order) return;',
  'on, zone } = S, nc = Pk.nc, K = Pk.K;',
  'for (let i = 0; i < nc; i++) { const s = Pk.order[i]; if (!on[s]) continue;',
  'if (zone[s] === ZONE.head) continue;',
  'for (let k = 0; k < K; k++) { const q = 4 * (K * i + k); out[q + 3] = pt[K * s + k];',
  'if (k < 3 && !(O.hostLock > 0)) out[q + 1] = (out[q + 1] & 0xffff) >>> 0; } } Pk.pts = out;',
].map(norm);

const PICKS = [
  'const z = R.zone[s] || 0; if (!z || z > 4 || !(C.width[s] > 0)) continue; const mine = R.on[s] > 0; if (!mine && (z === ZONE.head || !O.adopt)) continue;',
  'if (G?.on && G.on[s] && !(mine && G.d && G.d[12 * s + 5] > 0 && G.d[12 * s + 3] === 0)) G.on[s] = 0;',
].map(norm);

const INPLACE = new Set(['eyes', 'ears', 'muzzle', 'groom', 'rig', 'fur']);

export function arm(ctx, o, list, sync) {
  drop();
  const R = ctx.P?.rig || {},
    C = ctx.C;
  if (!globalThis.__fxPack || R.quick === 0 || !o || o.lookLive || !C?.count || C.k !== 5 || !C.ao) return;
  const j = (J = { ctx, o, sync, info: (ctx.fx.info.quick = {}), w: null, job: null });
  const i = list.findIndex(([n]) => n === 'shade'),
    S = i >= 0 ? list[i][2] : null;
  j.shade = S;
  const code = S?.packed ? src(S.packed) : '',
    body = code.slice(code.indexOf(OVERWRITES[2]), code.indexOf(OVERWRITES[4]) + OVERWRITES[4].length);
  j.skip =
    !!S &&
    R.skip !== 0 &&
    OVERWRITES.every((l) => code.includes(l)) &&
    (code.match(/\b(continue|return|break)\b/g) || []).length === 3 &&
    body.length > 0 &&
    list.slice(0, i).every(([n, M, raw]) => !raw.packed || INPLACE.has(n) || raw.inplace);
  const pick = S?.settle ? src(S.settle) : '';
  j.picks = PICKS.every((l) => pick.includes(l)) && !pick.includes('packNow');
  if (!shared) loadShared();
  if (S?.settle && (j.picks || pick.includes('packNow')) && R.ahead !== 0) {
    j.w = take(SIDE);
    if (j.w)
      j.w.onerror = (e) => {
        e.preventDefault?.();
        stop(j);
      };
  }
}

export function prepare(R = {}) {
  if (globalThis.__fxPack && R.quick !== 0 && R.ahead !== 0) {
    warm(SIDE);
    if (!shared) loadShared();
  }
}
function stop(j) {
  try {
    j.w?.terminate();
  } catch {}
  j.w = null;
}
export function drop() {
  if (J) stop(J);
  J = null;
}

function skipped(j, S = j.ctx._shade) {
  const nc = j.ctx.C.count;
  if (!j.skip || !S?.O || S.O.hostLock > 0 || !S.on || !S.zone || S.on.length !== nc || S.zone.length !== nc)
    return null;
  const out = new Uint8Array(nc);
  let c = 0;
  for (let s = 0; s < nc; s++)
    if (S.on[s] && S.zone[s] > 1 && S.zone[s] <= 4) {
      out[s] = 1;
      c++;
    }
  return c ? out : null;
}

function record(spec) {
  const list = [];
  const walk = (v) => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'function') throw new Error('fn');
      return;
    }
    if (ArrayBuffer.isView(v)) {
      const w =
        v.byteOffset % 4 === 0 && v.byteLength % 4 === 0
          ? new Int32Array(v.buffer, v.byteOffset, v.byteLength >> 2)
          : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      list.push([v, w, w.slice()]);
      return;
    }
    const k = Object.keys(v);
    list.push([v, k, k.map((q) => v[q]), 1]);
    for (const q of k) walk(v[q]);
  };
  const k = Object.keys(spec).filter((q) => q !== 'fx');
  list.push([spec, k, k.map((q) => spec[q]), 2]);
  for (const q of k) walk(spec[q]);
  return list;
}
function same(list) {
  for (const [v, a, b, kind] of list) {
    if (kind) {
      const k = kind === 2 ? Object.keys(v).filter((q) => q !== 'fx') : Object.keys(v);
      if (k.length !== a.length) return false;
      for (let i = 0; i < k.length; i++) if (k[i] !== a[i] || !Object.is(v[k[i]], b[i])) return false;
      continue;
    }
    if (v.byteLength !== b.byteLength) return false;
    for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  }
  return true;
}
const sameSkip = (a, b) => {
  if (!a || !b) return a === b;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

function send(j, S, undo) {
  if (j.job || !j.w || !globalThis.__fxLook) {
    undo?.();
    return;
  }
  const t0 = performance.now();
  try {
    j.sync(j.ctx);
    const spec = j.ctx.spec,
      { fx, ...copy } = spec,
      look = j.o.look !== false ? { ...globalThis.__fxLook(), ...j.o.lookSet } : null,
      skip = skipped(j, S),
      w = j.w;
    const held = record(spec);
    const reply = new Promise((res) => {
      w.onmessage = (e) => res(e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        res({ err: 'worker error' });
      };
      w.onmessageerror = () => res({ err: 'unreadable reply' });
    });
    w.postMessage({ spec: copy, o: j.o, look, set: shared, skip });
    j.job = { reply, held, skip, look: JSON.stringify(look) };
    j.info.sent = Math.round(performance.now() - t0);
  } catch (e) {
    j.info.ahead = String(e?.message || e);
    stop(j);
  } finally {
    undo?.();
  }
}

function foresee(j) {
  const ctx = j.ctx,
    S = ctx._shade,
    F = ctx.fur,
    C = ctx.C;
  if (!S?.O || !F?.rec || ctx.K !== 5) return null;
  const R = F.sync ? F.sync() : F.rec,
    nc = C.count,
    O = S.O,
    G = C.groom,
    W = C.width;
  const on = new Uint8Array(nc),
    zone = new Uint8Array(nc),
    was = G?.on ? G.on.slice() : null;
  let cnt = 0;
  for (let s = 0; s < nc; s++) {
    const z = R.zone[s] || 0;
    if (!z || z > 4 || !(W[s] > 0)) continue;
    const mine = R.on[s] > 0;
    if (!mine && (z === 1 || !O.adopt)) continue;
    on[s] = 1;
    zone[s] = z;
    cnt++;
    if (G?.on && G.on[s] && !(mine && G.d && G.d[12 * s + 5] > 0 && G.d[12 * s + 3] === 0)) G.on[s] = 0;
  }
  const undo = () => {
    if (was) G.on.set(was);
  };
  if (!cnt) {
    undo();
    return null;
  }
  return { S: { O, on, zone }, undo };
}

export function during(ctx, name, fn) {
  const j = J;
  if (!j || j.ctx !== ctx || name !== 'shade' || !j.w) return fn();
  if (j.picks) {
    try {
      const f = foresee(j);
      if (f) send(j, f.S, f.undo);
    } catch (e) {
      j.info.ahead = String(e?.message || e);
      stop(j);
    }
  } else
    ctx.packNow = () => {
      delete ctx.packNow;
      send(j);
    };
  try {
    return fn();
  } finally {
    delete ctx.packNow;
    if (!j.job) stop(j);
  }
}

export function pack(ctx, spec, o, look) {
  const j = J;
  J = null;
  if (!j) return null;
  if (
    j.ctx !== ctx ||
    j.dead ||
    spec.coat !== ctx.C ||
    !spec.coat?.count ||
    spec.coat.k !== 5 ||
    !spec.coat.ao ||
    o.lookLive
  ) {
    stop(j);
    return null;
  }
  const S = ctx._shade,
    skip = S?.rec ? skipped(j) : null;
  return async (form) => {
    const t0 = performance.now();
    try {
      const [PK, LK, ...SH] = await load();
      const want = o.look !== false ? look : null;
      if (j.job) {
        const A = j.job;
        if (same(A.held) && sameSkip(A.skip, skip) && A.look === JSON.stringify(want)) {
          let tm;
          const r = await Promise.race([
            A.reply,
            new Promise((res) => {
              tm = setTimeout(() => res({ err: 'timed out' }), 15000);
            }),
          ]);
          clearTimeout(tm);
          if (r && !r.err && r.P && r.set === JSON.stringify(settings(SH))) {
            const P = r.P;
            P.index = spec.mesh.index;
            P.form = form;
            if (P.look && r.ownSet) P.look.set = look;
            if (r.marks) spec.marks = r.marks;
            if (r.nose) spec.nose = r.nose;
            if (spec.coat.groom && r.hc !== undefined) spec.coat.groom.hc = r.hc;
            Object.assign(j.info, {
              ahead: 1,
              pack: r.ms,
              waited: Math.round(performance.now() - t0),
              ...(skip ? { skip: 1 } : {}),
            });
            return P;
          }
          j.info.ahead = r?.err || (r?.P ? 'settings differ' : 'no reply');
        } else j.info.ahead = 'coat changed after sending';
      }
      stop(j);
      const t1 = performance.now();
      let P;
      try {
        P = PK.packSpecimen(spec, o, skip);
      } catch (e) {
        j.info.failed = String(e?.message || e);
        return null;
      }
      P.form = form;
      if (o.look !== false) {
        try {
          LK.buildLook(spec, P, P.order, { ...o, lookSet: look });
        } catch (e) {
          console.warn('[look] off', e);
          P.lookErr = String(e.stack || e);
        }
      }
      Object.assign(j.info, { pack: Math.round(performance.now() - t1), ...(skip ? { skip: 1 } : {}) });
      return P;
    } catch (e) {
      j.info.failed = String(e?.message || e);
      return null;
    } finally {
      stop(j);
    }
  };
}
