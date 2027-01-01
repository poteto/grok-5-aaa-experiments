const ok = (c) => !!c && Array.isArray(c.position) && Array.isArray(c.target) && (c.squareFov || c.fovY) > 0;

function sources(S, R) {
  const K = S.kitchen || {},
    out = [];
  for (const o of [K.fire, K.fgpu, K.food, ...[].concat(S.streams || [], R.streams || [])]) {
    if (!o || typeof o !== 'object') continue;
    try {
      const s = typeof o.store === 'function' ? o.store() : o.store && typeof o.store === 'object' ? o.store : null;
      const q =
        s && typeof s.has === 'function' && typeof s.readyAt === 'function'
          ? s
          : typeof o.has === 'function' && typeof o.readyAt === 'function'
            ? o
            : null;
      if (q && !out.includes(q)) out.push(q);
    } catch (e) {}
  }
  return out;
}
const have = (L, t) =>
  L.every((s) => {
    try {
      return !!s.has(t);
    } catch (e) {
      return true;
    }
  });

const spanOf = (S, st) => {
  const K = S.kitchen;
  return Math.min(12, (K && K.drive && +K.drive.dur) || st.span || 3);
};

function moments(S, span) {
  const N = Math.max(4, Math.min(24, Math.round(span * 4))),
    T = [];
  for (let i = 0; i < N; i++) T.push(((i + 0.5) / N) * span);
  const extra = [];
  try {
    const f = S.kitchen && S.kitchen.fire;
    if (f && typeof f.power === 'function') {
      let best = 0,
        at = -1;
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * span,
          p = +f.power(t);
        if (p > best) {
          best = p;
          at = t;
        }
      }
      if (at >= 0) extra.push(at);
    }
    const SP = f && f.data && f.data.sparks;
    if (SP && SP.length >= 8) {
      let first = null;
      for (let o = 0, k = 0; o + 8 <= SP.length && k < 100000; k++) {
        const n = SP[o + 5];
        if (!(n >= 0)) break;
        if (!first || SP[o] < first[0]) first = [SP[o], SP[o + 1]];
        o += 8 + n * 3;
      }
      if (first && first[0] >= 0 && first[0] < span)
        extra.push(Math.min(span, first[0] + Math.min(0.1, Math.max(0, first[1]) / 2)));
    }
  } catch (e) {}
  return { T, extra };
}

export async function rehearse(R, S, st, cams) {
  const C = st.cfg,
    d0 = R.draw;
  if (typeof d0 !== 'function' || globalThis.__speedHostRecord) return;
  const span = spanOf(S, st),
    { T, extra } = moments(S, span);
  const limit = C.rehearseWait ?? 400;
  if (limit > 0)
    try {
      const L = sources(S, R),
        W = [];
      for (const s of L)
        if (![...T, ...extra].every((t) => have([s], t)))
          W.push(Promise.resolve(s.ready && s.ready.then ? s.ready : s.readyAt(span)).catch(() => false));
      if (W.length) {
        let id;
        await Promise.race([
          Promise.all(W),
          new Promise((r) => {
            id = setTimeout(r, limit);
          }),
        ]);
        clearTimeout(id);
      }
    } catch (e) {}
  let done = false;
  const mine = (t, cam, mode) => {
    if (done) return d0(t, cam, mode);
    done = true;
    if (R.draw === mine) R.draw = d0;
    if (mode || st.on === false || !C.rehearse || !ok(cam) || cam.samples > 1 || R.off) return d0(t, cam, mode);
    const t0 = performance.now();
    let n = 0,
      missed = 0;
    try {
      for (let i = 0; i < 3; i++) {
        d0(t, cam, mode);
        n++;
      }
      const L = sources(S, R),
        own = () => cam,
        views = cams && cams.length ? cams : [own];
      const go = (x, v) => {
        if (!have(L, x)) {
          missed++;
          return;
        }
        let c = null;
        try {
          c = v(x);
        } catch (e) {
          c = null;
        }
        d0(x, ok(c) ? c : cam, mode);
        n++;
      };
      for (const x of extra) go(x, views[0]);
      for (let i = 0; i < T.length; i++) {
        go(T[i], i % 2 === 0 ? views[0] : views[1 + ((i >> 1) % Math.max(1, views.length - 1))] || views[0]);
      }
      for (const p of [R, ...(R.passes || [])])
        for (const k of ['resetHistory', 'resetTemporal'])
          if (p && typeof p[k] === 'function') {
            p[k]();
            break;
          }
    } catch (e) {
      st.notes.push('rehearse: ' + ((e && e.message) || e));
    }
    st.info.rehearse = { frames: n, ms: Math.round(performance.now() - t0), ...(missed ? { missed } : {}) };
    return d0(t, cam, mode);
  };
  R.draw = mine;
}
