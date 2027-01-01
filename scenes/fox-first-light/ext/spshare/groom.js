import { W } from './hook.js';

const slim = (c) => ({
  start: c.start,
  count: c.count,
  bone: c.bone,
  ear: !!c.ear,
  face: !!c.face,
  head: !!c.head,
  len: c.len,
});
const isGroom = (p) =>
  !!p &&
  typeof p === 'object' &&
  Array.isArray(p.clusters) &&
  p.clusters.length > 0 &&
  p.nc > 0 &&
  p.K >= 2 &&
  typeof p.clusters[0]?.start === 'number';

export function groomIn(o, depth = 1) {
  if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return null;
  if (isGroom(o)) return o;
  if (isGroom(o.packed)) return o.packed;
  if (depth <= 0) return null;
  for (const k of Object.keys(o)) {
    let v;
    try {
      v = o[k];
    } catch {
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && (isGroom(v) || isGroom(v.packed)))
      return isGroom(v) ? v : v.packed;
  }
  return null;
}

const print = (H, nc) => {
  try {
    if (!H || !(H.byteLength >= nc * 48)) return null;
    const u =
        H instanceof ArrayBuffer ? new Uint32Array(H, 0, nc * 12) : new Uint32Array(H.buffer, H.byteOffset, nc * 12),
      o = [];
    for (let i = 0; i < 16; i++) {
      const s = Math.floor(((nc - 1) * i) / 15);
      o.push([12 * s + 7, u[12 * s + 7]], [12 * s, u[12 * s]]);
    }
    return o;
  } catch {
    return null;
  }
};
const alike = (g, H) => {
  if (!g.print || !H) return 0.5;
  const u = new Uint32Array(H, 0, H.byteLength >> 2);
  let n = 0;
  for (const [i, v] of g.print) if (u[i] === v) n++;
  return n / g.print.length;
};
const keep = (p, from) => ({
  nc: p.nc,
  K: p.K,
  KW: p.KW,
  nw: p.nw,
  wStart: p.wStart,
  clusters: p.clusters.map(slim),
  from,
  print: print(p.head, p.nc),
  bytes: p.head?.byteLength || 0,
});

export function listen(fresh = true) {
  const G = (W.groom ||= { seen: [], starts: new Map(), on: false });
  if (fresh) {
    G.seen = [];
    G.starts = new Map();
  }
  G.on = true;
  const P = globalThis.Worker?.prototype;
  if (!P || typeof P.postMessage !== 'function' || P.__spshareListen) return G;
  const post = P.postMessage,
    heard = (G.heard ||= new WeakSet());
  const f = function (...a) {
    try {
      if (G.on && !heard.has(this) && typeof this.addEventListener === 'function') {
        heard.add(this);
        this.addEventListener('message', (e) => {
          if (!G.on) return;
          try {
            const d = e.data,
              p = d && typeof d === 'object' ? groomIn(d) : null;
            if (p && G.seen.length < 8) G.seen.push(keep(p, 'worker'));
          } catch {}
        });
      }
    } catch {}
    return post.apply(this, a);
  };
  try {
    P.postMessage = f;
    P.__spshareListen = true;
    G.stop = () => {
      G.on = false;
      if (P.postMessage === f) {
        P.postMessage = post;
        delete P.__spshareListen;
      }
    };
  } catch {}
  return G;
}

export function noteJobs(buf, bytes, n) {
  const G = W.groom;
  if (!G?.on || n < 1) return;
  let S = G.starts.get(buf);
  if (!S) G.starts.set(buf, (S = { at: new Map(), frames: 0 }));
  if (S.frames > 600) return;
  S.frames++;
  const u = new Uint32Array(bytes),
    f = new Float32Array(bytes);
  for (let j = 0; j < n; j++) {
    const o = j * 8,
      src = u[o],
      cnt = u[o + 1],
      w = u[o + 3];
    if (!cnt || cnt > 64 || src >= 0x80000000) continue;
    const i0 = f[o + 5];
    if (!(i0 >= 0) || i0 > src || i0 !== Math.floor(i0)) continue;
    const s0 = src - i0,
      K = (w >> 8) & 255,
      e = src + cnt;
    let q = S.at.get(s0);
    if (!q) S.at.set(s0, (q = { end: 0, K, full: 0 }));
    if (e > q.end) q.end = e;
    if (f[o + 7] - f[o + 6] === 1 && f[o + 6] >= e - s0 && f[o + 6] - (e - s0) < 64) q.full = Math.max(q.full, e - s0);
  }
}

export function derive(H, Q, S, hero) {
  if (!S?.at.size) return null;
  const Hu = new Uint32Array(H),
    Hf = new Float32Array(H),
    total = Math.floor(Hu.length / 12);
  if (total < 2) return null;
  let nc = total;
  for (let s = 0; s < total; s++)
    if (((Hu[12 * s + 11] >>> 8) & 255) === 1) {
      nc = s;
      break;
    }
  if (hero?.stats?.generated > 0 && hero.stats.generated <= total && (nc === total || hero.stats.generated >= nc * 0.9))
    nc = hero.stats.generated;
  let K = 0,
    best = 0;
  for (const [s0, q] of S.at)
    if (s0 < nc && q.end - s0 > best) {
      best = q.end - s0;
      K = q.K;
    }
  if (!(K >= 2) || Hu[19] - Hu[7] !== K) K = Hu[19] - Hu[7];
  if (!(K >= 2 && K <= 32) || Q.byteLength < nc * K * 16) return null;
  const starts = [...S.at.keys()].filter((s) => s < nc).sort((a, b) => a - b);
  if (!starts.length) return null;
  if (starts[0] !== 0) starts.unshift(0);
  const bones = Array.isArray(hero?.bones) ? hero.bones.map((b) => (typeof b === 'string' ? b : b?.name || '')) : [];
  const clusters = [];
  for (let i = 0; i < starts.length; i++) {
    const st = starts[i],
      q = S.at.get(st);
    let end = i + 1 < starts.length ? starts[i + 1] : nc;
    if (q && q.end > end) return null;
    if (q?.full && st + q.full <= end) end = st + q.full;
    const n = end - st;
    if (n <= 0) continue;
    let L = 0,
      ears = 0,
      m = 0;
    const bone = Hu[12 * st + 11] & 255;
    for (let s = st; s < end; s += Math.max(1, n >> 6)) {
      L += Hf[12 * s + 9];
      const k = (Hu[12 * s + 11] >>> 8) & 255;
      if (k === 2 || k === 4) ears++;
      m++;
    }
    L /= m;
    const nm = bones[bone] || '',
      ear = nm ? /^ear/i.test(nm) : ears * 2 > m,
      head = ear || /^(head|jaw|eye)/i.test(nm);
    clusters.push({ start: st, count: n, bone, ear, head, face: head && !ear && L < 0.008, len: L });
  }
  return { nc, K, clusters, from: 'jobs' };
}

export function agrees(g, S) {
  if (!S?.at.size) return true;
  const at = new Map(g.clusters.map((c) => [c.start, c.count]));
  let n = 0,
    ok = 0;
  for (const [s0, q] of S.at) {
    if (s0 >= g.nc) continue;
    n++;
    const c = at.get(s0);
    if (c !== undefined && q.end - s0 <= c) ok++;
  }
  return !n || ok >= 0.9 * n;
}

const isHero = (h) =>
  !!h &&
  typeof h === 'object' &&
  typeof h.state === 'function' &&
  (typeof h.boneMatrices === 'function' || Array.isArray(h.bones));

function heroes(ctx) {
  const out = [],
    add = (h) => {
      if (isHero(h) && !out.includes(h)) out.push(h);
    };
  const look = (o) => {
    if (!o || typeof o !== 'object') return;
    add(o);
    add(o.hero);
  };
  try {
    look(ctx.world.fox);
    for (const m of ctx.renderer.modules || []) {
      look(m);
      if (m && typeof m.heroRef === 'object') look(m.heroRef);
    }
    for (const k of Object.keys(ctx.world)) {
      const v = ctx.world[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && v !== ctx.world.tunables) look(v);
    }
    for (const v of Object.values(ctx.world.tunables || {})) look(v);
  } catch {}
  return out;
}

export function finder(ctx, P) {
  const G = W.groom || listen(),
    made = new Map();
  const hero = () => ctx.world.fox?.hero || null;
  const mod = () =>
    (ctx.renderer.modules || []).find((m) => m?.hero && m.encodeSplats) ||
    (ctx.renderer.modules || []).find((m) => m?.name === 'fox') ||
    null;
  const fits = (g, hb, pb) => !!g && hb.size >= g.nc * 48 && pb.size >= g.nc * g.K * 16;
  const grooms = () => new Set([...W.groups.values()].filter((g) => !g.off).map((g) => g.r[5].buffer)).size;
  const table = (hb, pb, jb, late, who, I0) => {
    const H = W.cap.get(hb)?.mem,
      Q = W.cap.get(pb)?.mem,
      S = late ? G.starts.get(jb) : null;
    if (P.groom !== 2) {
      const c = [];
      for (const o of [I0, who.hero, who.mod, who.first ? ctx.world.fox : null]) {
        const own = o && groomIn(o);
        if (own && fits(own, hb, pb)) c.push(keep(own, 'host'));
      }
      for (const g of G.seen) if (fits(g, hb, pb)) c.push(g);
      const merit = (g) =>
        alike(g, H) * 4 +
        (g.bytes === hb.size ? 1 : 0) +
        (g.from === 'host' ? 0.5 : 0) +
        (who.hero?.stats?.generated === g.nc ? 0.5 : 0);
      c.sort((a, b) => merit(b) - merit(a));
      for (const g of c) {
        if (c.length > 1 && grooms() > 1 && alike(g, H) < 0.5 && g.from !== 'host') continue;
        if (agrees(g, S)) return g;
      }
    }
    if (!late) return null;
    return H && Q ? derive(H, Q, S, who.hero) : null;
  };
  const owner = (fox, hb, first) => {
    const I0 = fox?.inst,
      m = I0?.mod || fox?.mod || mod();
    if (I0?.hero) return { hero: I0.hero, mod: m, first };
    if (first && (!fox?.mod || fox.mod === mod())) return { hero: hero(), mod: m, first };
    const all = heroes(ctx),
      taken = new Set([...made.values()].map((I) => I.hero));
    const fitsH = (h) => {
      const n = h.stats?.generated;
      return !(n > 0) || (hb.size >= n * 48 && hb.size <= n * 48 * 1.1 + 65536);
    };
    let h = [m?.hero, m?.heroRef].find(isHero);
    if (!h) {
      let c = null;
      try {
        c = fox?.center?.();
      } catch {}
      const t = ctx.renderer.cur?.time ?? 0,
        d = (q) => {
          try {
            const p = q.state(t).com;
            return c && p ? Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) : 1e9;
          } catch {
            return 1e9;
          }
        };
      const L = all.filter((q) => !taken.has(q) && fitsH(q) && (first || q !== hero()));
      h = L.sort((a, b) => d(a) - d(b))[0] || null;
    }
    return { hero: h, mod: m, first };
  };
  const make = (id, r, ubo, late, fox) => {
    const hb = r[3]?.buffer,
      pb = r[4]?.buffer,
      jb = r[5]?.buffer;
    if (!hb || !pb || !jb || !W.cap.get(hb)?.mem || !W.cap.get(pb)?.mem || !W.jobs.has(jb)) return null;
    let I = made.get(jb);
    if (I) {
      if (id) I.id = id;
      if (ubo) I.bufs.heroU = ubo;
      if (fox) {
        if (fox.mod) I.mod = fox.inst?.mod || fox.mod;
        if (fox.inst?.hero) I.hero = fox.inst.hero;
        if (fox.inst?.M0) I.M0 = fox.inst.M0;
      }
      return I;
    }
    const first = !made.size && (!fox?.mod || fox.mod === mod());
    const who = owner(fox, hb, first);
    const g = table(hb, pb, jb, late, who, fox?.inst);
    if (!g) return null;
    I = {
      id: id || 'fox' + made.size,
      packed: g,
      bufs: { heroHeads: hb, heroPts: pb, heroJobs: jb, heroU: ubo },
      hero: who.hero,
      mod: who.mod,
      derived: g.from,
    };
    if (fox?.inst?.M0) I.M0 = fox.inst.M0;
    made.set(jb, I);
    return I;
  };
  return {
    early() {
      const ubo = [...W.ubo.keys()][0];
      for (const g of W.groups.values()) if (!g.off) make(null, g.r, ubo, false);
      return [...made.values()];
    },
    of(fox) {
      const g = W.groups.get(fox?.groups?.[3]);
      if (!g) return null;
      const I = make(fox.id, g.r, fox.ubuf || W.lights.get(fox.groups[2])?.ubo, true, fox);
      if (I && !I.checked) {
        I.checked = true;
        const S = G.starts.get(I.bufs.heroJobs);
        if (I.derived !== 'jobs' && !agrees(I.packed, S)) {
          made.delete(I.bufs.heroJobs);
          const J = make(fox.id, g.r, I.bufs.heroU, true, fox);
          if (J) {
            J.checked = true;
            J.stale = I;
            return J;
          }
          made.set(I.bufs.heroJobs, I);
        }
      }
      return I;
    },
    byId(id) {
      const L = [...made.values()];
      return L.find((i) => i.id === id) || (L.length === 1 ? L[0] : null);
    },
    all: () => [...made.values()],
    pending: () => W.groups.size > 0 && W.cap.size >= 2 && G.starts.size > 0,
  };
}
