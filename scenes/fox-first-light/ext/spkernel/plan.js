const fin = Number.isFinite;
const v3 = (p) => p && p.length >= 3 && fin(p[0]) && fin(p[1]) && fin(p[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const tryf = (f, d = null) => {
  try {
    const v = f();
    return v === undefined ? d : v;
  } catch {
    return d;
  }
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function shotsOf(lists, t0, t1, extra = []) {
  const cuts = [t0, t1];
  for (const L of lists)
    if (Array.isArray(L))
      for (const s of L.slice(0, 400)) {
        if (fin(s)) {
          cuts.push(s);
          continue;
        }
        const a = Array.isArray(s) ? s[0] : (s?.t0 ?? s?.start ?? s?.from ?? s?.t),
          b = Array.isArray(s)
            ? s[1]
            : (s?.t1 ??
              s?.end ??
              s?.to ??
              (fin(a) && fin(s?.dur ?? s?.duration) ? a + (s.dur ?? s.duration) : undefined));
        if (fin(a) && fin(b) && b > a) cuts.push(a, b);
        else if (fin(a) && b === undefined) cuts.push(a);
      }
  for (const c of extra) if (fin(c)) cuts.push(c);
  const C = cuts.filter((c) => c >= t0 && c <= t1).sort((a, b) => a - b),
    out = [];
  let a = t0;
  for (const c of C)
    if (c - a > 0.02) {
      out.push([a, c]);
      a = c;
    }
  if (!out.length) out.push([t0, t1]);
  else out[out.length - 1][1] = t1;
  return out;
}

const HOT =
  /impact|hit|clash|clinch|shove|lunge|leap|jump|pounce|launch|lift|land|rear|roll|tumble|fall|down|slam|strike|struck|snap|bite|barge|charge|throw|toss|shake|dive|bur(y|ied)|tackle|fight|brawl|contact|touch|collide|crash|vault|flip|snarl|tug|grab|catch|caught|steal|drop|skid|\bpin|yank|pull|struggle|push|scramble|takeoff|brake|burst|spring|kick|action|air|flight|apex|top|peak|emerge|attack|swipe|wrest|scuffle|grapple|fight/i;
const CALM = /breath|exhale|inhale|blink|rest|idle|wait|listen|watch|travel|calm|establish/i;
const TKEY = /^(t|t0|t1|tc|at|time|top|apex|start|end|from|to|until|resume|t[A-Z_]\w*|\w+(T|At|Time|Start|End|0|1))$/;
const MAPS = /^(t|cue|cues|moments|beats|times|timeline|when)$/;
const SKIP =
  /^(ownMeta|marks|arena|route|path|grip|cam|camera|src|stats|cfg|bake|module|shots|filmShots|cut|zero|move|ground|groundBox|view|exit|ending|cuts|replaces|splice|dropped|keep|shift|detail|breathEvents|exhales|breath|subjects|layout|params|keys|wrestle|more|edit|huntFrame|clear)$/;

function harvest(out, x, w, depth = 0, name = '', seen = new Set()) {
  if (!x || typeof x !== 'object' || depth > 4 || seen.has(x) || ArrayBuffer.isView(x)) return;
  seen.add(x);
  const hot = HOT.test(name) ? 1.5 : CALM.test(name) ? 0.4 : 1;
  if (Array.isArray(x)) {
    if (!x.length) return;
    const e0 = x[0];
    if (Array.isArray(e0) && (x.length > 30 || (e0.length > 2 && e0.every(fin) && !/acts|shakes|holds?/.test(name))))
      return;
    if (x.length > 600) return;
    const share = x.length > 24 ? Math.sqrt(24 / x.length) : 1;
    for (const e of x) {
      if (Array.isArray(e)) {
        if (!fin(e[0])) continue;
        const tag = e.filter((q) => typeof q === 'string').join(' '),
          k = w * share * hot * (HOT.test(tag) ? 1.4 : 1);
        if (fin(e[1]) && e[1] > e[0] && e[1] - e[0] < 60 && (e.length === 2 || /acts/.test(name)))
          span(out, e[0], e[1], k);
        else out.push({ t: e[0], w: k });
      } else if (fin(e)) {
        if (/cuts|times|marks|beats/.test(name)) out.push({ t: e, w: w * share });
      } else harvest(out, e, w * share * hot, depth + 1, '', seen);
    }
    return;
  }
  if (MAPS.test(name) && Object.values(x).filter(fin).length >= 2) {
    for (const k in x) {
      const v = x[k];
      if (/^(t0|t1|duration|len|length|end|start|shift|rate|hz)$/.test(k)) continue;
      if (fin(v)) out.push({ t: v, w: w * (HOT.test(k) ? 1.5 : CALM.test(k) ? 0.5 : 1) });
      else if (v && typeof v === 'object') harvest(out, v, w, depth + 1, k, seen);
    }
    return;
  }
  const tag = [x.kind, x.id, x.name, x.role, x.type].filter((q) => typeof q === 'string').join(' ');
  if (x.kind === 'paw' || x.kind === 'step' || x.kind === 'foot') return;
  let k = w * hot * (HOT.test(tag) ? 1.5 : CALM.test(tag) ? 0.5 : 1);
  const s = x.strength ?? x.s ?? x.energy;
  if (fin(s) && s > 0 && s <= 3) k *= 0.6 + 0.5 * Math.min(s, 1.5);
  const a = x.t0 ?? x.start ?? x.tStart,
    b = x.t1 ?? x.end ?? x.tEnd;
  if (fin(a) && fin(b) && b > a) span(out, a, b, k);
  else if (fin(a)) out.push({ t: a, w: k });
  for (const key in x) {
    const v = x[key];
    if (fin(v)) {
      if (key === 't0' || key === 't1' || key === 'start' || key === 'end' || key === 'tStart' || key === 'tEnd')
        continue;
      if (TKEY.test(key) && !/^(dt|len|shift|hitT|r0|r1|x0|x1|z0|z1|y0|y1|s0|s1|u0|u1|v0|v1|k0|k1)$/.test(key))
        out.push({ t: v, w: k * (key === 't' || key === 'tc' ? 1.2 : 1) });
    } else if (v && typeof v === 'object' && !SKIP.test(key)) harvest(out, v, w * 0.9, depth + 1, key, seen);
  }
}
function span(out, a, b, w) {
  const d = b - a;
  if (d > 20) return;
  if (d < 0.3) {
    out.push({ t: (a + b) / 2, w: w * 1.3, d });
    return;
  }
  const k = w * (d < 1.5 ? 1.1 : 0.7);
  out.push({ t: a + Math.min(0.12, d * 0.25), w: k, d }, { t: (a + b) / 2, w: k * 0.9, d });
  if (d < 4) out.push({ t: b - Math.min(0.1, d * 0.2), w: k * 0.7, d });
}

const QUIET = /^(breath|blink|inhale|pupil|srcT|srcW|com|heading|visible|w:|t$|time|dt|index|seed|mass|id$)/i;

function bodyOf(I, W) {
  const M0 = I?.M0,
    H = I?.hero || (M0 ? null : W.fox?.hero);
  const state =
    typeof H?.state === 'function' ? (t) => H.state(t) : typeof M0?.state === 'function' ? (t) => M0.state(t) : null;
  const com = typeof M0?.com === 'function' ? (t) => M0.com(t) : null;
  if (!state && !com) return null;
  return {
    I,
    id: I?.id || 'fox',
    vis: typeof M0?.visible === 'function' ? (t) => !!tryf(() => M0.visible(t), true) : () => true,
    at: (t) =>
      tryf(() => {
        const s = state ? state(t) : null;
        if (s && v3(s.com)) return s;
        const c = com?.(t);
        return v3(c) ? { com: c } : null;
      }),
  };
}

export function survey({ W, r, inst, t0, t1, cam, turn }) {
  const len = t1 - t0,
    n = clamp(Math.round(len * 15), 60, 900),
    h = len / n;
  const T = Float64Array.from({ length: n }, (_, i) => t0 + (i + 0.5) * h);
  const bodies = (inst.length ? inst : [null]).map((I) => bodyOf(I, W)).filter(Boolean);
  for (const B of bodies) {
    B.S = new Array(n);
    B.on = new Uint8Array(n);
    B.sig = {};
    B.rear = new Float32Array(n);
  }
  const C = new Array(n),
    L = new Array(n);
  const ground = W.terrain?.height ? (x, z) => tryf(() => W.terrain.height(x, z), NaN) : () => NaN;
  const w8 = new Float32Array(16);
  for (let i = 0; i < n; i++) {
    const t = T[i];
    turn?.(t);
    C[i] = tryf(() => cam(t));
    for (const B of bodies) {
      if (!B.vis(t)) continue;
      const s = B.at(t);
      if (!s) continue;
      B.on[i] = 1;
      const c = [s.com[0], s.com[1], s.com[2]],
        hd = v3(s.head) ? [s.head[0], s.head[1], s.head[2]] : c;
      const f = v3(s.headFwd) ? s.headFwd : s.fwd;
      const q = (B.S[i] = {
        c,
        h: hd,
        f: v3(f) ? [f[0], f[1], f[2]] : null,
        ph: s.phase,
        g: ground(c[0], c[2]),
        up: v3(s.root) ? c[1] - s.root[1] : NaN,
        ext: 0,
        touch: 0,
      });
      if (s.bounds && v3(s.bounds.min) && v3(s.bounds.max)) q.ext = dist(s.bounds.min, s.bounds.max);
      if (Array.isArray(s.contacts)) {
        let paws = 0;
        for (const e of s.contacts) {
          if (!e) continue;
          if (e.kind === 'paw' || e.kind === undefined) paws++;
          else q.touch += 1 + (+e.strength || 0);
        }
        q.air = paws ? 0 : 1;
      }
      for (const k in s) {
        const v = s[k];
        if (typeof v === 'number' && !QUIET.test(k)) (B.sig[k] ||= new Float32Array(n).fill(NaN))[i] = v;
      }
      const I = B.I;
      if (I) {
        if (typeof I.hackle === 'function')
          (B.sig['~hackle'] ||= new Float32Array(n).fill(NaN))[i] = +tryf(() => I.hackle(t), 0) || 0;
        if (typeof I.curve === 'function') {
          w8[0] = 0;
          tryf(() => I.curve(t, null, w8, 0));
          B.rear[i] = w8[0] || 0;
        }
      }
    }
    const d = r.sun?.dir;
    L[i] = v3(d) ? [d[0], d[1], d[2]] : null;
  }
  for (const B of bodies) {
    const I = B.I,
      ch = I?.take?.ch,
      f = typeof I?.chan === 'function' ? I.chan : typeof I?.M0?.chan === 'function' ? (t, k) => I.M0.chan(t, k) : null;
    if (!Array.isArray(ch) || !f) continue;
    for (const k of ch.slice(0, 64)) {
      if (
        typeof k !== 'string' ||
        QUIET.test(k) ||
        /^(pf:|effort|gape)/.test(k) ||
        (k === 'hackle' && B.sig['~hackle']) ||
        B.sig[k]
      )
        continue;
      const a = new Float32Array(n).fill(NaN);
      for (let i = 0; i < n; i++)
        if (B.on[i]) {
          const v = tryf(() => f(T[i], k), NaN);
          if (fin(v)) a[i] = v;
        }
      B.sig['~' + k] = a;
    }
  }
  return { t0, t1, n, h, T, bodies, C, L };
}

export function cutsSeen(V, cam) {
  const out = [],
    { C, T, n } = V;
  const jump = (a, b) => {
    if (!a || !b || !v3(a.position) || !v3(b.position) || !v3(a.target) || !v3(b.target)) return false;
    if (a.shotId !== b.shotId) return true;
    if (a.shotId !== undefined) return false;
    const fa = [0, 1, 2].map((k) => a.target[k] - a.position[k]),
      fb = [0, 1, 2].map((k) => b.target[k] - b.position[k]);
    const dd = (fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2]) / (Math.hypot(...fa) * Math.hypot(...fb) || 1);
    return (
      dist(a.position, b.position) > 1.5 ||
      dd < 0.95 ||
      Math.max(a.fovY, b.fovY) / Math.max(1e-3, Math.min(a.fovY, b.fovY)) > 1.3
    );
  };
  for (let i = 1; i < n; i++)
    if (jump(C[i - 1], C[i])) {
      let a = T[i - 1],
        b = T[i];
      if (C[i].shotId !== C[i - 1].shotId)
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2,
            c = tryf(() => cam(m));
          if (c?.shotId === C[i - 1].shotId) a = m;
          else b = m;
        }
      out.push(b);
    }
  return out;
}

function episodes(V, a, w, out, { body = null, most = 4, both = true, floor = 1e-4 } = {}) {
  const { n, h, T } = V,
    vals = [];
  for (let i = 0; i < n; i++) if (fin(a[i])) vals.push(a[i]);
  if (vals.length < 3) return;
  vals.sort((x, y) => x - y);
  const lo = vals[0],
    hi = vals[vals.length - 1],
    med = vals[vals.length >> 1],
    R = hi - lo;
  if (!(R > floor * Math.max(1, Math.abs(med)))) return;
  for (const sg of both ? [1, -1] : [1]) {
    const reach = sg > 0 ? hi - med : med - lo;
    if (!(reach > Math.max(R * 0.15, floor))) continue;
    const dev = (i) => (fin(a[i]) ? (sg * (a[i] - med)) / reach : 0);
    const eps = [];
    for (let i = 0; i < n; i++) {
      if (dev(i) <= 0.25) continue;
      let j = i,
        p = i;
      while (j + 1 < n && dev(j + 1) > 0.25) {
        j++;
        if (dev(j) > dev(p)) p = j;
      }
      let q = p;
      while (q < j && dev(q + 1) >= dev(p) - 0.02) q++;
      const pk = (p + q) >> 1,
        d = (j - i + 1) * h,
        m = dev(p);
      eps.push({ t: T[pk], m, d, w: w * (0.4 + 0.6 * m) * (0.6 + 0.8 / (1 + d)) });
      i = j;
    }
    eps.sort((x, y) => y.w - x.w);
    const top = eps.reduce((b, e) => (!b || e.m > b.m ? e : b), null);
    const keep = eps.slice(0, most);
    if (top && !keep.includes(top)) keep.push(top);
    keep.forEach((e, k) => out.push({ t: e.t, w: (e.w * (e === top ? 1.3 : 1)) / (1 + 0.15 * k), d: e.d, body }));
  }
}

function peaks(V, a, k, gap, w, out, body = null, min = 0) {
  const { n, T } = V,
    idx = [];
  for (let i = 0; i < n; i++)
    if (a[i] > min && (i === 0 || !(a[i - 1] > a[i])) && (i === n - 1 || !(a[i + 1] > a[i]))) idx.push(i);
  idx.sort((x, y) => a[y] - a[x]);
  const got = [],
    top = idx.length ? a[idx[0]] : 1;
  for (const i of idx) {
    if (got.length >= k) break;
    if (got.some((j) => Math.abs(T[j] - T[i]) < gap)) continue;
    got.push(i);
    out.push({ t: T[i], w: (w * (0.5 + (0.5 * a[i]) / top)) / (1 + 0.08 * got.length), body });
  }
}

function jumpsOf(V, story) {
  const out = [],
    { n, h, T } = V;
  for (const L of [globalThis.__reloc?.cuts, story?.relocate])
    if (Array.isArray(L))
      for (const c of L.slice(0, 32)) {
        const t = fin(c) ? c : c?.t;
        if (fin(t)) out.push(t);
      }
  for (const B of V.bodies) {
    B.seg = new Int32Array(n);
    let k = 0;
    for (let i = 1; i < n; i++) {
      const a = B.S[i - 1],
        b = B.S[i];
      if (a && b) {
        const d = dist(a.c, b.c),
          p = B.S[i - 2],
          q = B.S[i + 1];
        const around = Math.max(p ? dist(p.c, a.c) : 0, q ? dist(b.c, q.c) : 0);
        if (d > 0.8 && d > 4 * around + 0.3) {
          k++;
          out.push(T[i]);
        } else if (out.some((t) => t > T[i - 1] && t <= T[i])) k++;
      }
      B.seg[i] = k;
    }
  }
  return out;
}

function motion(V, shots, out, heat) {
  const { n, h, T, bodies, C, L } = V;
  const arr = () => new Float32Array(n).fill(NaN);
  const warm = (i, v) => {
    if (v > heat[i]) heat[i] = v;
  };
  const k2 = Math.max(1, Math.round(0.1 / h));
  for (const B of bodies) {
    const S = B.S,
      sp = arr(),
      acc = arr(),
      pitch = arr(),
      up = arr(),
      ext = arr(),
      touch = arr(),
      air = arr(),
      turn = arr(),
      size = arr(),
      face = arr();
    for (let i = 0; i < n; i++) {
      const s = S[i];
      if (i && B.on[i] !== B.on[i - 1]) {
        const j = B.on[i] ? Math.min(n - 1, i + 1) : Math.max(0, i - 2);
        out.push({ t: T[B.on[j] ? j : B.on[i] ? i : i - 1], w: 1.6, body: B });
      }
      if (!s) continue;
      const p = S[i - 1];
      if (p && s.ph !== p.ph && s.ph !== undefined) {
        let j = i;
        while (j + 1 < n && S[j + 1] && S[j + 1].ph === s.ph) j++;
        const d = (j - i + 1) * h;
        out.push({
          t: T[d < 1 ? (i + j) >> 1 : Math.min(j, i + 2)],
          w: (HOT.test(String(s.ph)) ? 1.3 : 0.8) * (d < 1 ? 1.3 : 1),
          d,
          body: B,
        });
      }
      const dx = s.h[0] - s.c[0],
        dy = s.h[1] - s.c[1],
        dz = s.h[2] - s.c[2];
      pitch[i] = Math.atan2(dy, Math.hypot(dx, dz));
      up[i] = fin(s.g) ? s.c[1] - s.g : s.up;
      if (s.ext > 0) ext[i] = s.ext;
      touch[i] = s.touch;
      if (s.air !== undefined) air[i] = s.air;
      const a = S[i - k2],
        b = S[i + k2];
      if (a && b && B.seg[i - k2] === B.seg[i + k2]) {
        const v0 = [0, 1, 2].map((c) => (s.c[c] - a.c[c]) / (k2 * h)),
          v1 = [0, 1, 2].map((c) => (b.c[c] - s.c[c]) / (k2 * h));
        const s0 = Math.hypot(...v0),
          s1 = Math.hypot(...v1);
        if (s0 < 25 && s1 < 25) {
          sp[i] = (s0 + s1) / 2;
          acc[i] = dist(v0, v1) / (k2 * h);
          if (s.f && a.f && b.f) turn[i] = dist(a.f, b.f) / (2 * k2 * h);
        }
      }
      const c = C[i];
      if (c && v3(c.position)) {
        const d = dist(c.position, s.c);
        size[i] = 2 * d * Math.tan(c.fovY / 2);
        if (s.f) {
          const v = [0, 1, 2].map((q) => c.position[q] - s.h[q]),
            l = Math.hypot(...v) || 1;
          face[i] = (v[0] * s.f[0] + v[1] * s.f[1] + v[2] * s.f[2]) / l;
        }
      }
    }
    B.size = size;
    const lift = arr(),
      R = Math.round(1.5 / h);
    for (let i = 0; i < n; i++)
      if (fin(up[i])) {
        let m = up[i];
        for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j += 2)
          if (up[j] < m && B.seg[j] === B.seg[i]) m = up[j];
        lift[i] = up[i] - m;
      }
    const o = { body: B };
    episodes(V, B.rear, 2.4, out, { ...o, most: 5, both: false });
    episodes(V, pitch, 1.5, out, { ...o, most: 4, floor: 0.1 });
    episodes(V, touch, 1.5, out, { ...o, most: 5, both: false });
    episodes(V, air, 0.9, out, { ...o, most: 3, both: false });
    episodes(V, ext, 0.8, out, { ...o, most: 2, floor: 0.05 });
    for (const k in B.sig)
      episodes(
        V,
        B.sig[k],
        /hackle/.test(k) ? 2.2 : /shake|snow|rear|form|press|hit|touch|contact/i.test(k) ? 1.6 : 1.0,
        out,
        { ...o, most: /hackle/.test(k) ? 5 : 3, floor: 0.01 },
      );
    const accS = Float32Array.from(acc, (v) => (fin(v) ? v : 0));
    peaks(V, accS, 8, 0.8, 1.4, out, B, 4);
    peaks(
      V,
      Float32Array.from(lift, (v) => (fin(v) ? v : 0)),
      5,
      0.8,
      1.2,
      out,
      B,
      0.15,
    );
    peaks(
      V,
      Float32Array.from(sp, (v) => (fin(v) ? v : 0)),
      3,
      2,
      0.8,
      out,
      B,
      1,
    );
    peaks(
      V,
      Float32Array.from(turn, (v) => (fin(v) ? v : 0)),
      3,
      1,
      0.8,
      out,
      B,
      2,
    );
    for (let i = 0; i < n; i++) {
      if (!S[i]) continue;
      warm(
        i,
        clamp(accS[i] / 30, 0, 1) * 0.8 +
          (lift[i] > 0.2 ? 0.3 : 0) +
          (touch[i] > 0 ? 0.5 : 0) +
          (B.rear[i] > 0 ? 0.4 : 0),
      );
    }
    const ext2 = (a, i0, i1, w, ratio) => {
      let lo = -1,
        hi = -1;
      for (let i = i0; i < i1; i++)
        if (fin(a[i])) {
          if (lo < 0 || a[i] < a[lo]) lo = i;
          if (hi < 0 || a[i] > a[hi]) hi = i;
        }
      if (lo < 0 || lo === hi || !ratio(a[lo], a[hi])) return;
      out.push({ t: T[lo], w, body: B, cam: 1 }, { t: T[hi], w, body: B, cam: 1 });
    };
    ext2(size, 0, n, 1.8, (x, y) => y > x * 1.3);
    ext2(face, 0, n, 1.2, (x, y) => y - x > 0.6);
    for (const [a, b] of shots)
      if (b - a > 1.2) {
        const i0 = Math.max(0, Math.ceil((a - V.t0) / h - 0.5)),
          i1 = Math.min(n, Math.ceil((b - V.t0) / h - 0.5));
        ext2(size, i0, i1, 0.7, (x, y) => y > x * 1.6);
        ext2(face, i0, i1, 0.6, (x, y) => y - x > 0.8);
      }
  }
  for (let x = 0; x < bodies.length; x++)
    for (let y = x + 1; y < bodies.length; y++) {
      const A = bodies[x],
        B = bodies[y],
        near = new Float32Array(n),
        shade = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = A.S[i],
          b = B.S[i];
        if (!a || !b) continue;
        const d = dist(a.c, b.c),
          g = Math.min(d, dist(a.h, b.h) + 0.2, dist(a.h, b.c) + 0.1, dist(a.c, b.h) + 0.1);
        near[i] = Math.max(0, 2.5 - g);
        warm(i, clamp((2.2 - g) / 1.4, 0, 1));
        const l = L[i];
        if (l && d < 9) {
          const v = [b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]],
            al = Math.abs(v[0] * l[0] + v[1] * l[1] + v[2] * l[2]);
          const off = Math.sqrt(Math.max(0, d * d - al * al));
          shade[i] = Math.max(0, 1.6 + 0.06 * al - off);
          if (shade[i] > 0) warm(i, 0.4);
        }
      }
      const who = B.I?.M0 ? B : A;
      peaks(V, near, 10, 0.7, 2.6, out, who, 0.3);
      episodes(V, near, 2.4, out, { body: who, most: 5, both: false });
      episodes(V, shade, 1.8, out, { body: who, most: 5, both: false });
      peaks(V, shade, 4, 1.5, 1.4, out, who, 0.2);
    }
}

function listed(W, story, LAY, inst, out) {
  const P2 = globalThis.__pursuit,
    seen = new Set(),
    H = (x, w, name) => tryf(() => harvest(out, x, w, 0, name, seen));
  if (story) {
    H(story.t, 1.2, 't');
    for (const k of Object.keys(story)) {
      if (k === 't' || k === 'acts' || SKIP.test(k)) continue;
      const v = story[k];
      if (v && typeof v === 'object')
        H(v, /impact|shove|leap|harass|hit|clash|fight|brawl/i.test(k) ? 1.3 : /vole|raven/i.test(k) ? 0.5 : 0.9, k);
    }
    if (Array.isArray(story.acts))
      for (const a of story.acts.slice(0, 60))
        if (Array.isArray(a) && fin(a[0]) && fin(a[1]) && a[1] > a[0]) span(out, a[0], a[1], 0.8);
  }
  H(P2?.seq, 0.9, 'seq');
  const F = W.film,
    TL = W.timeline;
  H(F?.cues || TL?.cues || LAY?.CUES, 0.9, 'cues');
  H(F?.beats || TL?.list || LAY?.BEAT_LIST, 0.8, 'beats');
  if (F?.leap && typeof F.leap === 'object')
    for (const k in F.leap)
      if (fin(F.leap[k]) && !/height|top|length|len|dist|apexY/i.test(k)) out.push({ t: F.leap[k], w: 1.5 });
  const X = W.fxEvents;
  if (X) for (const k of ['impacts', 'shakes', 'all', 'eject', 'shed', 'breaks', 'later']) H(X[k], 1.5, k);
  if (X && typeof X === 'object')
    for (const k of Object.keys(X).slice(0, 24)) if (Array.isArray(X[k]) && HOT.test(k)) H(X[k], 1.2, k);
  H(W.filmEvents?.list, 0.6, 'events');
  H(W.scuffle?.events, 0.8, 'events');
  const srcs = [
    W.fox,
    W.motion,
    W.rival,
    ...inst.flatMap((I) => [I?.M0, I?.body, I?.take?.meta && { meta: I.take.meta }]),
  ];
  for (const s of srcs) {
    if (!s || typeof s !== 'object') continue;
    if (s.impact) H(s.impact, 2, 'impact');
    if (Array.isArray(s.contactEvents))
      H(s.contactEvents.filter((e) => e && e.kind && e.kind !== 'paw').slice(0, 200), 1.3, 'contact');
    H(s.cues, 0.8, 'cues');
    const m = s.meta;
    if (m && typeof m === 'object')
      for (const k of Object.keys(m))
        if (!SKIP.test(k) && k !== 'contactEvents' && m[k] && typeof m[k] === 'object')
          H(m[k], /impact|leap|flight/i.test(k) ? 1.2 : 0.8, k);
  }
  for (const I of inst)
    for (const v of [I?.live?.from, I?.live?.to]) if (fin(v)) out.push({ t: v + 0.2, w: 1.5 }, { t: v + 0.5, w: 1.2 });
  const st = W.light?.state;
  for (const x of [
    W.light?.shots,
    W.light?.keys,
    st?.shots,
    st?.keys,
    st?.shotLight,
    W.light?.perShot,
    LAY?.LIGHT,
    LAY?.LIGHTS,
    LAY?.SHOT_LIGHT,
    st?.shotPlan,
    W.light?.cues,
    st?.cues,
  ])
    if (x && typeof x === 'object') H(x, 1.5, 'light');
}

class Picked {
  constructor() {
    this.a = [];
  }
  near(t) {
    const a = this.a;
    let lo = 0,
      hi = a.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (a[m] < t) lo = m + 1;
      else hi = m;
    }
    return Math.min(lo < a.length ? a[lo] - t : Infinity, lo > 0 ? t - a[lo - 1] : Infinity);
  }
  add(t) {
    const a = this.a;
    let lo = 0,
      hi = a.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (a[m] < t) lo = m + 1;
      else hi = m;
    }
    a.splice(lo, 0, t);
  }
}

function fill(V, heat, have, count) {
  if (count <= 0) return [];
  const { n, h, t0, t1 } = V,
    cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + (1 + heat[i]) * h;
  const M = (t) => {
    const x = clamp((t - t0) / h, 0, n),
      i = Math.min(n - 1, x | 0);
    return cum[i] + (cum[i + 1] - cum[i]) * (x - i);
  };
  const inv = (m) => {
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const q = (lo + hi) >> 1;
      if (cum[q] <= m) lo = q;
      else hi = q;
    }
    return t0 + (lo + (m - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo])) * h;
  };
  const H = have.map(M).sort((a, b) => a - b),
    tot = cum[n];
  const lay = (m) => {
    const s = tot / m,
      out = [];
    let j = 0;
    for (let i = 0; i < m; i++) {
      const x = (i + 0.5) * s;
      while (j < H.length && H[j] < x) j++;
      const d = Math.min(j < H.length ? H[j] - x : Infinity, j > 0 ? x - H[j - 1] : Infinity);
      if (d >= s * 0.5) out.push(x);
    }
    return out;
  };
  let lo = count,
    hi = count + H.length * 2 + 2;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (lay(m).length >= count) hi = m;
    else lo = m + 1;
  }
  const out = lay(lo)
    .slice(0, Math.max(count, 0) + 8)
    .map(inv);
  return out;
}

export function plan({ W, r, inst, story, LAY, t0, t1, other, cam, turn, samples, checks }) {
  const len = t1 - t0,
    P2 = globalThis.__pursuit;
  const V = survey({ W, r, inst, t0, t1, cam, turn });
  const main = [LAY?.SHOTS, W.film?.shots, story?.shots, W.shots, W.timeline?.shots].find(
    (l) => Array.isArray(l) && l.length,
  );
  const lists = [main, P2?.filmShots];
  const known = shotsOf(lists, t0, t1, other || []);
  const jumps = tryf(() => jumpsOf(V, story), []);
  for (const B of V.bodies) B.seg ||= new Int32Array(V.n);
  let found = [...tryf(() => cutsSeen(V, cam), []), ...jumps.filter((t) => t > t0 && t < t1)].filter(
    (c) => !known.some((s) => Math.abs(s[0] - c) < 0.15 || Math.abs(s[1] - c) < 0.15),
  );
  if (found.length > 60) found = found.filter((_, i) => i % Math.ceil(found.length / 60) === 0);
  const shots = found.length ? shotsOf(lists, t0, t1, [...(other || []), ...found]) : known;
  const cand = [],
    heat = new Float32Array(V.n);
  tryf(() => motion(V, shots, cand, heat));
  const ev = [];
  tryf(() => listed(W, story, LAY, inst, ev));
  ev.sort((a, b) => a.t - b.t);
  let last = null;
  for (const e of ev) {
    if (!(e.t > t0 && e.t < t1)) continue;
    if (last && e.t - last.t < 0.1) {
      last.w = Math.min(1.5, Math.max(last.w, e.w * 0.7) + 0.03);
      continue;
    }
    last = { ...e, w: e.w * 0.7 };
    cand.push(last);
  }
  for (const e of cand) {
    if (e.cam) continue;
    const i = clamp(Math.floor((e.t - t0) / V.h), 0, V.n - 1),
      R = Math.round(0.4 / V.h);
    for (let j = Math.max(0, i - R); j <= Math.min(V.n - 1, i + R); j++)
      heat[j] = Math.max(heat[j], Math.min(0.6, e.w * 0.25));
  }
  const hot = heat.map((v) => 0.8 * Math.min(v, 1));
  const total = samples || clamp(Math.round(len * 2.6), 60, 180);
  const P = new Picked(),
    first = [];
  const put = (t, body = null) => {
    t = clamp(t, t0, t1 - 1e-3);
    P.add(t);
    first.push({ t, body: body?.I || null });
  };
  const thin = Math.max(1, Math.ceil(shots.length / 120));
  shots.forEach(([a, b], i) => {
    if (i % thin) return;
    const d = b - a;
    put(a);
    if (d > 0.4) put(a + d / 2);
  });
  if (other)
    for (const c of other)
      for (const d of [-0.1, 0.4]) if (c + d > t0 && c + d < t1 && P.near(c + d) > 0.05) put(c + d);
  cand.sort((a, b) => b.w - a.w);
  const room = Math.max(Math.round(total * 0.4), Math.round((total - first.length) * 0.6));
  const gap = clamp((len / total) * 0.8, 0.1, 0.4);
  let used = 0;
  const rest = [];
  for (const e of cand) {
    if (!(e.t >= t0 && e.t < t1)) continue;
    if (used < room && P.near(e.t) >= (e.w > 2.2 ? gap * 0.6 : gap)) {
      put(e.t, e.cam ? null : e.body);
      used++;
    } else rest.push(e);
  }
  for (const t of fill(V, hot, P.a, Math.max(Math.round(len * 0.5), total - first.length))) put(t);
  first.sort((a, b) => a.t - b.t);
  const nCheck = checks ?? clamp(Math.round(len * 4.5), 80, 280);
  const Q = new Picked();
  for (const t of P.a) Q.add(t);
  const check = [];
  const add = (t, body = null) => {
    t = clamp(t, t0, t1 - 1e-3);
    Q.add(t);
    check.push({ t, body: body?.I || null });
  };
  for (const [a, b] of shots) {
    const d = b - a;
    if (d > 0.3 && check.length < 120) {
      const t = b - Math.min(0.03, d / 6);
      if (Q.near(t) > 0.02) add(t);
    }
  }
  const g2 = clamp((len / (total + nCheck)) * 0.9, 0.05, 0.2);
  let left = Math.round(nCheck * 0.25);
  for (const e of rest) {
    if (left <= 0) break;
    if (Q.near(e.t) >= g2) {
      add(e.t, e.cam ? null : e.body);
      left--;
    }
  }
  if (nCheck > 0) for (const t of fill(V, hot, Q.a, Math.max(0, nCheck - check.length))) add(t);
  check.sort((a, b) => a.t - b.t);
  return {
    shots,
    first,
    check: nCheck > 0 ? check : [],
    info: { shots: shots.length, found: found.length, events: cand.length, picked: used },
  };
}
