import { fishKeys } from '../fish/playback.js';

export const STRIDE = 8;

const SCHOOL = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'amp', 'light'];
const REEF = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'phase', 'amp', 'bend', 'row'];
const CRUISE = /fusilier|jack|roamer|cross|shoal/i;
let offered = null;

export function dropReserve() {
  for (const G of offered?.groups || [])
    if (G.reserve) for (let i = 0; i < G.count; i++) if (G.reserve[i]) G.sizes[i] = 0;
}

export function listen(ctx, keep = false) {
  const S = ctx.shared;
  if (!S) return;
  offered = null;
  const before = S.flowTracks;
  const hook = async (tracks) => {
    if (typeof before === 'function') await before(tracks);
    offered = tracks;
    S.schoolsTracks = tracks;
  };
  hook.schools = true;
  S.flowTracks = hook;
  if (keep) return Promise.resolve();
}

function group(o) {
  const { data: D, samples: K, stride: C } = o,
    at = (i, k) => (i * K + k) * C;
  return Object.assign({ rate: 8, start: 0 }, o, {
    index: at,
    get(i, k, out = [0, 0, 0, 0, 0, 0]) {
      const a = at(i, k);
      for (let c = 0; c < 6; c++) out[c] = D[a + c];
      return out;
    },
    set(i, k, v) {
      const a = at(i, k);
      for (let c = 0; c < v.length && c < C; c++) if (v[c] !== undefined) D[a + c] = v[c];
    },
  });
}

function copied(o, make) {
  let D = make();
  const g = group({ ...o, data: null });
  Object.defineProperty(g, 'data', { get: () => D || (D = make()), enumerable: true });
  g.get = (i, k, out = [0, 0, 0, 0, 0, 0]) => {
    const A = g.data,
      a = g.index(i, k);
    for (let c = 0; c < 6; c++) out[c] = A[a + c];
    return out;
  };
  g.set = (i, k, v) => {
    const A = g.data,
      a = g.index(i, k);
    for (let c = 0; c < v.length && c < g.stride; c++) if (v[c] !== undefined) A[a + c] = v[c];
  };
  g.drop = () => {
    D = null;
  };
  return g;
}

function schoolKeys(o, raw) {
  const sync = (i, k) => raw.keys?.sync(i, k);
  if (!raw.byKey) {
    raw.keysHeld = true;
    const g = group({ ...o, data: raw.D.subarray(0, raw.n * raw.K * 8) }),
      set = g.set;
    g.set = (i, k, v) => {
      set(i, k, v);
      sync(i, k);
    };
    g.sync = () => sync();
    return g;
  }
  const F = fishKeys(raw, 8),
    who = {},
    g = copied(o, () => F.get(who)),
    set = g.set,
    drop = g.drop;
  g.set = (i, k, v) => {
    set(i, k, v);
    sync(i, k);
  };
  g.sync = () => sync();
  g.drop = () => {
    drop();
    F.drop(who);
  };
  return g;
}

function assemble(life, span) {
  const groups = [];
  for (const s of [life.big, life.more].filter(Boolean))
    for (const g of s.groups || []) {
      if (!g.D || !g.L || !g.n) continue;
      const o = {
        id: String(g.id),
        source: s.composed ? 'composed' : 'school',
        kind: g.kind || (g.cloud ? 'cloud' : 'school'),
        count: g.n,
        samples: g.K,
        stride: 8,
        layout: SCHOOL,
        sizes: g.L.subarray(0, g.n),
        raw: g,
      };
      groups.push(schoolKeys(o, g));
    }
  if (life.groups?.length && life.evaluate) {
    const R = life.tracks;
    if (R)
      for (const g of life.groups) {
        const per = R.K * R.CH;
        groups.push(
          group({
            id: g.id,
            source: 'reef',
            kind: g.kind,
            count: g.count,
            samples: R.K,
            stride: R.CH,
            layout: REEF,
            sizes: R.L.subarray(g.start, g.start + g.count),
            data: R.D.subarray(g.start * per, (g.start + g.count) * per),
            first: g.start,
          }),
        );
      }
    else {
      const rate = 8,
        start = Math.max(0, span[0]),
        K = Math.ceil((span[1] - start) * rate) + 1,
        C = 10,
        n = life.count;
      const L = new Float32Array(n),
        evaluate = life.evaluate;
      const read = () => {
        const D = new Float32Array(n * K * C),
          o = new Float32Array(n * 16);
        for (let k = 0; k < K; k++) {
          evaluate.call(life, start + k / rate, o);
          for (let i = 0; i < n; i++) {
            const q = i * 16,
              a = (i * K + k) * C;
            let yaw = Math.atan2(o[q + 4], o[q + 6]);
            if (k) yaw += 2 * Math.PI * Math.round((D[a - C + 3] - yaw) / (2 * Math.PI));
            D[a] = o[q];
            D[a + 1] = o[q + 1];
            D[a + 2] = o[q + 2];
            D[a + 3] = yaw;
            D[a + 4] = Math.asin(Math.max(-1, Math.min(1, o[q + 5])));
            D[a + 5] = o[q + 7];
            D[a + 6] = o[q + 8];
            D[a + 7] = o[q + 9];
            D[a + 8] = o[q + 10];
            D[a + 9] = o[q + 12];
            if (!k) L[i] = o[q + 3];
          }
        }
        return D;
      };
      let D = read();
      for (const g of life.groups)
        groups.push(
          copied(
            {
              id: g.id,
              source: 'reef',
              kind: g.kind,
              count: g.count,
              samples: K,
              stride: C,
              layout: REEF,
              start,
              sizes: L.subarray(g.start, g.start + g.count),
              first: g.start,
            },
            () => (D ||= read()).subarray(g.start * K * C, (g.start + g.count) * K * C),
          ),
        );
      for (const g of groups)
        if (g.source === 'reef' && g.drop) {
          const d = g.drop;
          g.drop = evaluate.driven
            ? null
            : () => {
                d();
                D = null;
              };
        }
    }
  }
  return { groups, duration: life.world?.T ?? 36, world: life.world };
}

export function hostTracks(ctx, span = [0, 36]) {
  const S = ctx.shared,
    life = S.fish;
  const mod = (ctx.engine?.modules || []).find((m) => m.name === 'fish');
  const src = mod?.schools || life;
  let tracks = offered && offered.groups ? offered : S.schoolsTracks?.groups ? S.schoolsTracks : null;
  const hooked = !!tracks;
  if (!tracks && src) tracks = assemble(src, span);
  if (!tracks) return [];
  const list = tracks.groups.filter((g) => g && g.count > 0 && g.samples > 1 && g.data && !g.added);
  if (!list.length) return [];
  const W = tracks.world || src?.world || {};
  const reefAt = new Map((src?.groups || []).map((g) => [g.id, g.start]));
  const plan = new Map((src?.plan || []).map((p) => [p.start, p]));
  let n = 0;
  const groups = list.map((g) => {
    const kind = String(g.kind || ''),
      reef = g.source === 'reef';
    const first = reef ? (g.first ?? reefAt.get(g.id)) : undefined,
      p = reef ? plan.get(first) : null;
    const mode = p?.K?.mode;
    const cruise = reef
      ? mode
        ? mode === 'roam'
        : CRUISE.test(kind)
      : g.raw?.cloud || /cloud/.test(g.id)
        ? false
        : true;
    const G = {
      id: g.id,
      source: g.source,
      kind,
      start: n,
      count: g.count,
      cruise,
      cross: !!p?.cross || kind === 'cross',
      main: g.source === 'composed',
      reserve: g.reserve,
      home: p?.p,
      sim: !!p?.sim || kind === 'cross' || kind === 'shoal',
      swellK: reef ? (cruise ? 0.3 : 0.6) : 0,
      first,
      g,
    };
    n += g.count;
    return G;
  });
  const sample = (t, out) => {
    for (const G of groups) {
      const g = G.g,
        D = g.base || g.data,
        C = g.stride,
        K = g.samples,
        L = g.base0 || g.sizes;
      let x = (t - (g.start || 0)) * (g.rate || 8);
      x = x < 0 ? 0 : x > K - 1.0001 ? K - 1.0001 : x;
      const k = x | 0,
        u = x - k;
      for (let i = 0, a = k * C, q = G.start * STRIDE; i < G.count; i++, a += K * C, q += STRIDE) {
        const b = a + C,
          yaw = D[a + 3] + (D[b + 3] - D[a + 3]) * u,
          p = D[a + 4] + (D[b + 4] - D[a + 4]) * u,
          c = Math.cos(p);
        out[q] = D[a] + (D[b] - D[a]) * u;
        out[q + 1] = D[a + 1] + (D[b + 1] - D[a + 1]) * u;
        out[q + 2] = D[a + 2] + (D[b + 2] - D[a + 2]) * u;
        out[q + 3] = L[i];
        out[q + 4] = Math.sin(yaw) * c;
        out[q + 5] = Math.sin(p);
        out[q + 6] = Math.cos(yaw) * c;
        out[q + 7] = D[a + 5] + (D[b + 5] - D[a + 5]) * u;
      }
    }
  };
  let drive = null,
    now = 0,
    poll = null;
  const ways = [],
    done = new Set();
  const reef = groups.filter((G) => G.source === 'reef' && G.first !== undefined);
  if (reef.length && src?.evaluate && mod?.preUpdate) {
    const evaluate = src.evaluate,
      pre = mod.preUpdate;
    let stale = false,
      last = null;
    const wrapped = function (t, out) {
      evaluate.call(src, t, out);
      if (poll) poll();
      if (drive) for (const G of reef) drive(t, out, 16, G.start, G.start + G.count, G.first - G.start);
    };
    const again = (st) => pre.call(mod, { ...st, time: st.time + 1e-6 });
    const preWrapped = function (st) {
      if (poll) poll();
      if (stale) {
        stale = false;
        again(st);
      }
      last = st;
      return pre.call(mod, st);
    };
    ways.push({
      on() {
        src.evaluate = wrapped;
        mod.preUpdate = preWrapped;
        stale = true;
      },
      off() {
        if (src.evaluate === wrapped) src.evaluate = evaluate;
        if (mod.preUpdate === preWrapped) mod.preUpdate = pre;
        if (last) {
          again(last);
          pre.call(mod, last);
        }
      },
      refresh() {
        stale = true;
      },
    });
    reef.forEach((G) => done.add(G));
  }
  const byRaw = new Map(groups.filter((G) => G.g.raw).map((G) => [G.g.raw, G]));
  for (const wall of [S.wallLife, S.wallMore]) {
    if (!wall?.draw?.update || !wall.groups || !wall.D || !wall.ST) continue;
    const draw = wall.draw,
      update = draw.update,
      mine = [];
    for (const g of wall.groups) {
      const G = byRaw.get(g);
      if (G) {
        mine.push([g, G]);
        done.add(G);
      }
    }
    if (!mine.length) continue;
    const wrapped = function (D, ...rest) {
      if (drive && D === wall.D) {
        if (poll) poll();
        const t = Number.isFinite(ctx.engine?.time) ? ctx.engine.time : now;
        for (const [g, G] of mine) if (!g.off) drive(t, D, wall.ST, G.start, G.start + G.count, g.start - G.start);
      }
      return update.call(draw, D, ...rest);
    };
    ways.push({
      on() {
        draw.update = wrapped;
      },
      off() {
        if (draw.update === wrapped) draw.update = update;
      },
      refresh() {},
    });
  }
  const keyed = groups.filter((G) => !done.has(G));
  if (keyed.length) ways.push(intoKeys(keyed, () => drive, span));
  let extra = null;
  if (!keyed.some((G) => G.reserve) && groups.some((G) => G.reserve)) {
    extra = new Uint8Array(n);
    for (const G of groups) if (G.reserve) extra.set(G.reserve.subarray(0, G.count), G.start);
  } else if (groups.some((G) => G.reserve)) dropReserve();
  const sg = [0, 0, 0];
  const counts = {};
  for (const G of groups) counts[G.source] = (counts[G.source] || 0) + G.count;
  return [
    {
      name:
        (hooked ? 'flowTracks ' : '') +
        Object.entries(counts)
          .map(([k, v]) => `${k}:${v}`)
          .join(' ') +
        (keyed.length ? ` (${keyed.length} groups by keys)` : ''),
      count: n,
      groups,
      tracks,
      sample,
      extra,
      swell: W.surge?.dispAt
        ? (t, G, out) => {
            out[0] = out[1] = out[2] = 0;
            if (G.sim || !G.home || !G.swellK) return out;
            const o = W.surge.dispAt(G.home[0], G.home[1], G.home[2], t, sg) || sg;
            if (Number.isFinite(o[0])) for (let c = 0; c < 3; c++) out[c] = Math.max(-1, Math.min(1, o[c])) * G.swellK;
            return out;
          }
        : null,
      free: W.free ? (x, y, z) => W.free(x, y, z) : null,
      clock(t) {
        now = t;
      },
      release() {
        for (const G of groups) if (done.has(G)) G.g.drop?.();
      },
      attach(d, _, p) {
        drive = d;
        poll = p || null;
        for (const w of ways) w.on();
      },
      detach() {
        drive = null;
        poll = null;
        for (const w of ways) w.off();
      },
      refresh() {
        for (const w of ways) w.refresh();
      },
    },
  ];
}

function intoKeys(groups, get, span) {
  const D = new Float32Array(Math.max(...groups.map((G) => G.count)) * 16);
  const restore = () => {
    for (const { g } of groups)
      if (g.base) {
        g.data.set(g.base);
        g.sizes.set(g.base0);
        g.sync?.();
      }
  };
  const write = () => {
    restore();
    const drive = get();
    if (!drive) return;
    for (const G of groups) {
      const g = G.g,
        A = g.data,
        B = g.base,
        C = g.stride,
        K = g.samples,
        rate = g.rate || 8,
        t0 = g.start || 0;
      const amp = g.layout ? g.layout.indexOf('amp') : -1,
        bend = g.layout ? g.layout.indexOf('bend') : -1;
      const k0 = Math.max(0, Math.ceil((span[0] - t0) * rate - 1e-6)),
        k1 = Math.min(K - 1, Math.floor((span[1] - t0) * rate - 1e-6));
      for (let k = k0; k <= k1; k++) {
        for (let i = 0; i < G.count; i++) {
          const a = (i * K + k) * C,
            q = i * 16,
            c = Math.cos(B[a + 4]);
          D[q] = B[a];
          D[q + 1] = B[a + 1];
          D[q + 2] = B[a + 2];
          D[q + 3] = g.base0[i];
          D[q + 4] = Math.sin(B[a + 3]) * c;
          D[q + 5] = Math.sin(B[a + 4]);
          D[q + 6] = Math.cos(B[a + 3]) * c;
          D[q + 7] = B[a + 5];
          D[q + 9] = amp >= 0 ? B[a + amp] : 1;
          D[q + 10] = bend >= 0 ? B[a + bend] : 0;
          D[q + 12] = 0.5;
        }
        drive(Math.max(span[0], t0 + k / rate), D, 16, G.start, G.start + G.count, -G.start);
        for (let i = 0; i < G.count; i++) {
          const a = (i * K + k) * C,
            q = i * 16;
          let dy = Math.atan2(D[q + 4], D[q + 6]) - B[a + 3];
          dy -= 2 * Math.PI * Math.round(dy / (2 * Math.PI));
          A[a] = D[q];
          A[a + 1] = D[q + 1];
          A[a + 2] = D[q + 2];
          A[a + 3] = B[a + 3] + dy;
          A[a + 4] = Math.asin(Math.max(-1, Math.min(1, D[q + 5])));
          A[a + 5] = D[q + 7];
          if (amp >= 0) A[a + amp] = D[q + 9];
          if (bend >= 0) A[a + bend] = D[q + 10];
          if (D[q + 3] <= 0) g.sizes[i] = 0;
        }
      }
      g.sync?.();
    }
  };
  return {
    on() {
      for (const { g } of groups) {
        g.base = g.data.slice();
        g.base0 = g.sizes.slice();
      }
      write();
    },
    off() {
      restore();
      for (const { g } of groups) {
        g.base = g.base0 = null;
      }
    },
    refresh: write,
  };
}
