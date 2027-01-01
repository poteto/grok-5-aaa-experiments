const v3 = (v, deep = 0) => {
  if (!v || typeof v !== 'object') return null;
  if (v.length >= 3 && Number.isFinite(+v[0]) && Number.isFinite(+v[1]) && Number.isFinite(+v[2]))
    return [+v[0], +v[1], +v[2]];
  if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) return [v.x, v.y, v.z];
  if (deep < 1)
    for (const k of ['p', 'c', 'pos', 'at', 'centre', 'center']) {
      const p = v3(v[k], 1);
      if (p) return p;
    }
  return null;
};

function along(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++)
      if (t <= keys[i][0]) {
        const [a, p] = keys[i - 1],
          [b, q] = keys[i],
          u = (t - a) / Math.max(1e-6, b - a);
        return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
      }
    return keys[keys.length - 1][1];
  };
}

function listOf(src) {
  if (!src) return [];
  if (Array.isArray(src)) return src.flatMap((e, j) => (Array.isArray(e) ? e.map((x) => ({ shot: j, ...x })) : e));
  if (src instanceof Map) return [...src].map(([k, e]) => ({ shot: k, ...e }));
  if (typeof src === 'function') {
    try {
      return listOf(src());
    } catch {
      return [];
    }
  }
  if (typeof src !== 'object') return [];
  for (const k of ['list', 'schools', 'courses', 'shots', 'each']) if (Array.isArray(src[k])) return listOf(src[k]);
  if (src.at || src.pts || src.keys) return [src];
  return Object.entries(src)
    .filter(([, e]) => e && typeof e === 'object')
    .map(([k, e]) => ({ shot: k, ...e }));
}

function shotIndex(id, shots) {
  if (typeof id === 'number') return id;
  if (id && typeof id === 'object') id = id.index ?? id.id;
  const s = String(id),
    i = shots.findIndex((x) => String(x.sh.id) === s);
  if (i >= 0) return i;
  if (/^\d+$/.test(s)) return +s;
  const m = /^(?:s|c|shot)[-_ ]?(\d+)$/i.exec(s);
  return m ? +m[1] - 1 : -1;
}

const caller = (e) => (t) => {
  const o = [NaN, NaN, NaN];
  try {
    return v3(e.at(t, o)) || v3(o);
  } catch {
    return null;
  }
};

export function coursesOf(S, shots, R) {
  const out = shots.map(() => []);
  const take = (src) => {
    let got = 0;
    listOf(src).forEach((e, j) => {
      if (!e || typeof e !== 'object' || e.n === 0 || e.off) return;
      const id =
        e.shot ?? e.si ?? e.index ?? e.s ?? (typeof e.id === 'string' && shotIndex(e.id, shots) >= 0 ? e.id : j);
      const si = shotIndex(id, shots),
        s = shots[si];
      if (!s) return;
      let at = typeof e.at === 'function' ? caller(e) : null;
      if (!at) {
        let keys = null;
        if (Array.isArray(e.keys) && e.keys.length)
          keys = e.keys
            .map((k) =>
              Array.isArray(k) ? (k.length === 4 ? [+k[0], v3(k.slice(1))] : [+k[0], v3(k[1])]) : [+k.t, v3(k)],
            )
            .filter((k) => k[1] && Number.isFinite(k[0]));
        else {
          const P = (e.pts || e.points || e.course || e.path || []).map?.((p) => v3(p)).filter(Boolean) || [];
          if (P.length) keys = P.map((p, i) => [s.t0 + (s.len * i) / Math.max(1, P.length - 1), p]);
        }
        if (!keys?.length) {
          const h = v3(e.home || e.c || e.p);
          if (!h) return;
          keys = [[s.t0, h]];
        }
        at = along(keys);
      }
      let mid = at(s.t0 + s.len / 2) || at(s.t0 + s.len * 0.25) || at(s.t0 + s.len * 0.75);
      if (!mid) return;
      const x = e.ext ?? e.size ?? e.r ?? e.radius;
      const ext =
        typeof x === 'number'
          ? [x, x * 0.6, x * 0.7]
          : x && x.length >= 2 && +x[0] > 0
            ? [+x[0], +x[1], +(x[2] ?? x[0])]
            : [1.9, 1.1, 1.3];
      const ride = typeof e.ride === 'function' ? caller({ at: (t, o) => e.ride(t, o) }) : null;
      out[si].push({
        at,
        ext,
        ride,
        mid,
        n: +e.n || +e.count || 170,
        L: +e.L || 0.36,
        replaces: e.replaces ?? e.replace ?? e.hides ?? e.hide,
      });
      got++;
    });
    return got;
  };
  let from = 'none';
  if (take(S.school)) from = 'surge.school';
  else if (take(S.schools)) from = 'surge.schools';
  else if (take(R.courses)) from = 'courses';
  return { per: out, from, live: from.startsWith('surge') };
}
