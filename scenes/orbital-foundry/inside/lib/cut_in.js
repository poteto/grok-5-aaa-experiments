import '../join-share/files.js';

const G = globalThis,
  S = (G.__cutIn = { cull: 'idle' });
const REC = G.__cutInRec || null;
let P = null,
  D = null;
if (!REC && typeof fetch === 'function' && !G.__cutInOff) {
  P = fetch(new URL('../join-fast/cull/cull.bin', import.meta.url))
    .then((r) => {
      if (!r.ok) throw 0;
      return r.arrayBuffer();
    })
    .then(async (b) => {
      let u = new Uint8Array(b);
      if (u[0] === 0x1f && u[1] === 0x8b)
        u = new Uint8Array(
          await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
        );
      const n = new DataView(u.buffer, u.byteOffset).getUint32(0, true),
        h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n)));
      const o = (4 + n + 3) & ~3;
      h.bits = new Uint32Array(u.slice(o).buffer);
      return (D = h);
    })
    .catch(() => null);
}
function mix(h, u, n, step = 1) {
  for (let i = 0; i < n; i += step) {
    h = Math.imul(h ^ u[i], 0x01000193);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
const str = (h, s) => {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
};
const merge = (L) => {
  const o = [];
  for (const [a, z] of L.slice().sort((p, q) => p[0] - q[0])) {
    const l = o[o.length - 1];
    if (l && a <= l[1]) l[1] = Math.max(l[1], z);
    else o.push([a, z]);
  }
  return o;
};
/*                                                                           */
export function watch(idx, pos, nV) {
  if (!P && !REC) return null;
  const p = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const W = {
    geo: [idx.length, nV, mix(0x811c9dc5, idx, idx.length), mix(0x9e3779b9, p, nV * 3, 7)].join('.'),
    n: idx.length,
    first: new Map(),
    later: [],
    lost: false,
    on: true,
    write(at, u, h) {
      if (!W.on || at >= W.n) return;
      const f = W.first.get(at);
      if (!f && !W.seen(at, u.length)) W.first.set(at, { n: u.length, h });
      else W.later.push([at, at + u.length]);
    },
    seen(at, n) {
      for (const [a, f] of W.first) if (a < at + n && a + f.n > at) return true;
      return false;
    },
    lose() {
      if (W.on) W.lost = true;
    },
  };
  return W;
}
function keyOf(E, M, lod, opt, W, trackOf) {
  let h = str(0x811c9dc5, W.geo + JSON.stringify(opt));
  const L = [];
  for (let i = 0; ; i++) {
    const b = M.batch(i);
    if (!b) break;
    L.push(b.first);
  }
  h = mix(h, L, L.length);
  if (lod)
    for (const H of lod.s.hosts) {
      if (H.soft) continue;
      const f = W.first.get(H.i0);
      h = str(h, `|${H.i0}:${H.batch}:${H.rest}:${f ? f.n + ':' + f.h : '-'}`);
      const U = [];
      for (const u of H.units) {
        const t = u.up || u;
        if (t.bn && U[U.length - 2] !== t.b0) U.push(t.b0, t.bn);
      }
      h = mix(h, U, U.length);
    }
  for (const s of E.shots) {
    const a = trackOf(E.camAt, s.t0, s.t1, 4).a;
    h = str(h, s.id + s.t0 + s.t1 + s.index + Array.from(a, (v) => Math.round(v * 1e4)).join(','));
  }
  return h.toString(36) + '.' + L.length;
}
/*                                                                          */
export async function open(E, M, lod, opt, W, trackOf) {
  if (!W || !M.batch) return null;
  if (!W.on) {
    S.cull = 'rebuilt';
    return null;
  }
  W.on = false;
  const no = (why) => {
    S.cull = why;
    return null;
  };
  try {
    const key = keyOf(E, M, lod, opt, W, trackOf);
    if (REC) {
      const ids = new Map();
      for (let i = 0; M.batch(i); i++) ids.set(M.batch(i), i);
      Object.assign(REC, {
        key,
        w: E.w,
        h: E.h,
        whole: lod ? [...lod.at].map(([i, L]) => [i, merge(L)]) : [],
        shots: [],
      });
      return {
        put(s, q, A, B) {
          const by = [...q.by.values()].map((R) => [
            ids.get(R.b),
            R.key,
            R.bad ? 1 : 0,
            R.kind,
            R.move,
            R.seen,
            R.max,
            R.vars.map((e) => [e.first, e.n, e.w0, e.words, e.hits]),
          ]);
          REC.shots.push({ id: s.id, n: q.n, by, A: Array.from(A), B: Array.from(B) });
        },
      };
    }
    const d = D || (await P);
    if (!d) return no('missing');
    if (d.key !== key) return no('changed');
    if (W.lost) return no('indices');
    if (Math.abs(d.w / d.h - E.w / E.h) >= 0.005 || E.h > d.h * 1.25) return no('size');
    return {
      h: d.h,
      take(cand, log) {
        if (cand.length !== d.shots.length) return no('changed');
        const whole = new Map();
        if (lod) {
          const was = new Map(d.whole);
          for (const H of lod.s.hosts) {
            if (H.soft || !lod.at.has(H.i0)) continue;
            const b = M.batch(H.batch),
              L = [...(was.get(H.i0) || []), ...lod.at.get(H.i0)];
            for (const [a, z] of W.later)
              if (a < b.first + b.count && z > b.first)
                L.push([
                  Math.max(0, Math.floor((a - b.first) / 3)),
                  Math.min(b.count / 3, Math.ceil((z - b.first) / 3)),
                ]);
            whole.set(H.i0, merge(L));
          }
        }
        const out = [];
        for (let i = 0; i < cand.length; i++) {
          const c = d.shots[i];
          if (c.id !== cand[i].id) return no('changed');
          const by = new Map();
          for (const [id, k, bad, kind, move, seen, max, vars] of c.by) {
            const b = M.batch(id);
            if (!b) return no('changed');
            for (const [f, n] of vars) {
              if (bad) break;
              if (f !== b.first || n !== b.count) return no('changed');
              if (!whole.has(f) && log.sig(f, n) !== '') return no('indices');
            }
            by.set(b, {
              b,
              key: k,
              bad: !!bad,
              kind,
              move,
              seen,
              max,
              vars: vars.map(([first, n, w0, words, hits]) => ({ first, n, sig: log.sig(first, n), w0, words, hits })),
            });
          }
          out.push({
            n: c.n,
            by,
            A: d.bits.subarray(c.at, c.at + c.len),
            B: d.bits.subarray(c.at + c.len, c.at + 2 * c.len),
          });
        }
        for (const [i, L] of whole) lod.at.set(i, L);
        S.cull = 'stored';
        return out;
      },
    };
  } catch (e) {
    return no('failed');
  }
}
