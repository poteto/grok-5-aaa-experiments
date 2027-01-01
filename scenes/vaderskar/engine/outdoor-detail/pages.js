export const CFG = {
  texel: 1 / 2048,
  levels: 8,
  inner: 120,
  border: 4,
  slot: 128,
  side: 16,
  layers: 5,
  win: 64,
  aniso: 3,
  batch: 16,
};

export const texelOf = (l) => CFG.texel * 2 ** l;
export const pageOf = (l) => CFG.texel * 2 ** l * CFG.inner;

export function createRegions() {
  const grids = [];
  return {
    grids,
    add(points, cell = 0.5) {
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (let i = 0; i < points.length; i += 3) {
        x0 = Math.min(x0, points[i]);
        x1 = Math.max(x1, points[i]);
        z0 = Math.min(z0, points[i + 2]);
        z1 = Math.max(z1, points[i + 2]);
      }
      if (x0 > x1) return;
      cell = Math.max(cell, Math.max(x1 - x0, z1 - z0) / 256);
      x0 -= cell;
      z0 -= cell;
      const nx = Math.ceil((x1 - x0) / cell) + 2,
        nz = Math.ceil((z1 - z0) / cell) + 2;
      const lo = new Float32Array(nx * nz).fill(1e9),
        hi = new Float32Array(nx * nz).fill(-1e9);
      let y0 = 1e9,
        y1 = -1e9;
      for (let i = 0; i < points.length; i += 3) {
        const k = Math.floor((points[i + 2] - z0) / cell) * nx + Math.floor((points[i] - x0) / cell),
          y = points[i + 1];
        if (y < lo[k]) lo[k] = y;
        if (y > hi[k]) hi[k] = y;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      grids.push({ x0, z0, x1: x0 + nx * cell, z1: z0 + nz * cell, y0, y1, cell, nx, nz, lo, hi });
    },
    range(x, z, s, out) {
      let a = 1e9,
        b = -1e9;
      for (const g of grids) {
        if (x > g.x1 || z > g.z1 || x + s < g.x0 || z + s < g.z0) continue;
        const m = 0.25;
        const i0 = Math.max(0, Math.floor((x - m - g.x0) / g.cell)),
          i1 = Math.min(g.nx - 1, Math.floor((x + s + m - g.x0) / g.cell));
        const j0 = Math.max(0, Math.floor((z - m - g.z0) / g.cell)),
          j1 = Math.min(g.nz - 1, Math.floor((z + s + m - g.z0) / g.cell));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * g.nx + i;
            if (g.lo[k] < a) a = g.lo[k];
            if (g.hi[k] > b) b = g.hi[k];
          }
      }
      out[0] = a;
      out[1] = b;
      return a <= b;
    },
  };
}

const key = (l, x, y) => (l * 65536 + (x + 32768)) * 65536 + (y + 32768);
const pack = (p, fade) => ((p.slot + 1) | (p.l << 12) | (fade << 16)) >>> 0;

export function createPages({ regions, capacity = CFG.side * CFG.side * CFG.layers, maxFoot = 0.07 }) {
  const { levels, win, aniso } = CFG,
    N = win * win;
  const table = new Uint32Array(levels * N * 2);
  const own = new Array(levels * N).fill(null);
  const origin = new Int32Array(levels * 2);
  const live = new Map();
  const free = [];
  for (let i = capacity - 1; i >= 0; i--) free.push(i);
  let frame = 0,
    dirty = true,
    fading = false,
    shown = null,
    shownExact = false;
  const st = {
    want: 0,
    generated: 0,
    total: 0,
    pending: 0,
    bias: 0,
    levels: new Array(levels).fill(0),
    used: 0,
    version: 0,
  };
  function select(views, bias, limit) {
    const V = views[0],
      k = V.pixelAngle * 2 ** bias,
      top = levels - 1,
      S = pageOf(top);
    const org = new Int32Array(levels * 2),
      map = new Map();
    let cx = 0,
      cy = 0,
      cz = 0,
      fx = 0,
      fz = 0;
    for (const v of views) {
      cx += v.pos[0] / views.length;
      cy += v.pos[1] / views.length;
      cz += v.pos[2] / views.length;
      fx += v.fwd[0] / views.length;
      fz += v.fwd[2] / views.length;
    }
    const fl = Math.hypot(fx, fz);
    if (fl > 1e-4) {
      fx /= fl;
      fz /= fl;
    }
    for (let l = 0; l < levels; l++) {
      const s = pageOf(l),
        ahead = Math.min((texelOf(l) / k) * 1.2, s * win * 0.3) * fl;
      org[l * 2] = Math.floor((cx + fx * ahead) / s) - win / 2;
      org[l * 2 + 1] = Math.floor((cz + fz * ahead) / s) - win / 2;
    }
    const r = [0, 0];
    for (const v of views) {
      const [ex0, ey0, ez0] = v.pos,
        kv = v.pixelAngle * 2 ** bias,
        reach = maxFoot / v.pixelAngle;
      const visit = (l, x, y) => {
        const rx = x - org[l * 2],
          ry = y - org[l * 2 + 1];
        if (rx < 0 || ry < 0 || rx >= win || ry >= win) return;
        const s = pageOf(l),
          x0 = x * s,
          z0 = y * s;
        const dh = Math.hypot(Math.max(x0 - ex0, 0, ex0 - x0 - s), Math.max(z0 - ez0, 0, ez0 - z0 - s));
        if (dh > reach) return;
        if (!regions.range(x0, z0, s, r)) return;
        const lo = r[0] - 0.03 - s * 0.05,
          hi = r[1] + 0.08 + s * 0.05;
        const y0 = lo - 0.2,
          y1 = hi + 0.35;
        const mx = x0 + s / 2,
          my = (y0 + y1) / 2,
          mz = z0 + s / 2,
          e = s / 2 + s * 0.1 + 0.05,
          ey = (y1 - y0) / 2;
        for (let i = 0; i < 5; i++) {
          const p = v.planes[i];
          if (
            p[0] * mx + p[1] * my + p[2] * mz + p[3] + Math.abs(p[0]) * e + Math.abs(p[1]) * ey + Math.abs(p[2]) * e <
            0
          )
            return;
        }
        const dy = Math.max(lo - ey0, 0, ey0 - hi),
          d = Math.hypot(dh, dy);
        const graze = Math.max(1, d / Math.max(dy + 0.3, 0.05) / (aniso * 1.25));
        const f = d * kv * graze;
        if (d * v.pixelAngle > maxFoot) return;
        const id = key(l, x, y),
          was = map.get(id);
        const down = l > 0 && f < texelOf(l) * 0.8;
        let keep = true;
        if (down && l > 1 && l < top - 2 && !(l & 1)) {
          const fx = Math.max(Math.abs(x0 - ex0), Math.abs(ex0 - x0 - s)),
            fz = Math.max(Math.abs(z0 - ez0), Math.abs(ez0 - z0 - s));
          const fy = Math.max(Math.abs(ey0 - lo), Math.abs(ey0 - hi));
          const a = x * 2 - org[l * 2 - 2],
            b = y * 2 - org[l * 2 - 1];
          if (Math.hypot(fx, fy, fz) * kv * 1.5 < texelOf(l - 1) && a >= 0 && b >= 0 && a + 1 < win && b + 1 < win)
            keep = false;
        }
        if (keep) {
          if (was) {
            if (d < was.d) was.d = d;
          } else map.set(id, { l, x, y, k: id, d, lo: y0, hi: y1 });
        }
        if (map.size > limit) return;
        if (down)
          for (let c = 0; c < 4; c++) {
            visit(l - 1, x * 2 + (c & 1), y * 2 + (c >> 1));
            if (map.size > limit) return;
          }
      };
      for (const g of regions.grids) {
        const a0 = Math.floor(Math.max(g.x0, ex0 - reach) / S),
          a1 = Math.floor(Math.min(g.x1, ex0 + reach) / S);
        const b0 = Math.floor(Math.max(g.z0, ez0 - reach) / S),
          b1 = Math.floor(Math.min(g.z1, ez0 + reach) / S);
        for (let y = b0; y <= b1; y++)
          for (let x = a0; x <= a1; x++) {
            visit(top, x, y);
            if (map.size > limit) return null;
          }
      }
    }
    return { org, list: [...map.values()] };
  }
  function demand(views) {
    const limit = Math.floor(capacity * 0.9);
    let b = views[0].bias || 0,
      sel = select(views, b, limit);
    for (let i = 0; !sel && i < 16; i++) {
      b += 0.25;
      sel = select(views, b, limit);
    }
    sel ||= { org: new Int32Array(levels * 2), list: [] };
    sel.list.sort((p, q) => q.l - p.l || p.d - q.d || p.k - q.k);
    sel.bias = b;
    const cut = levels - 3,
      has = new Set(sel.list.map((w) => w.k));
    const covered = (w) => {
      const s = pageOf(w.l - 1);
      for (let c = 0; c < 4; c++) {
        const x = w.x * 2 + (c & 1),
          y = w.y * 2 + (c >> 1);
        if (!has.has(key(w.l - 1, x, y)) && regions.range(x * s, y * s, s, [0, 0])) return false;
      }
      return true;
    };
    sel.boxes = sel.list.filter((w) => w.l === cut || (w.l > cut && !covered(w)));
    return sel;
  }
  function evict(n) {
    if (free.length >= n) return;
    const old = [];
    for (const p of live.values()) if (p.used !== frame) old.push(p);
    old.sort((a, b) => a.used - b.used || a.l - b.l);
    for (const p of old) {
      if (free.length >= n) break;
      live.delete(p.k);
      free.push(p.slot);
      dirty = true;
    }
  }
  function fill(sel, room, exact, jobs) {
    let need = 0;
    for (const w of sel.list) if (!live.has(w.k)) need++;
    if (!need) return 0;
    if (room <= 0) return need;
    evict(Math.min(need, room));
    let pending = 0,
      made = 0;
    for (const w of sel.list) {
      if (live.has(w.k)) continue;
      if (made >= room || !free.length) {
        pending++;
        continue;
      }
      const p = { l: w.l, x: w.x, y: w.y, k: w.k, slot: free.pop(), used: frame, fade: exact ? 1 : 0 };
      live.set(w.k, p);
      jobs.push(p);
      made++;
    }
    return pending;
  }
  function build(sel, exact, dt) {
    table.fill(0);
    own.fill(null);
    origin.set(sel.org);
    st.levels.fill(0);
    fading = false;
    let lowest = levels;
    const put = (p) => {
      const rx = p.x - origin[p.l * 2],
        ry = p.y - origin[p.l * 2 + 1];
      if (rx < 0 || ry < 0 || rx >= win || ry >= win) return;
      p.fade = exact ? 1 : Math.min(1, p.fade + dt / 0.25);
      if (p.fade < 1) fading = true;
      own[p.l * N + ry * win + rx] = p;
      st.levels[p.l]++;
      if (p.l < lowest) lowest = p.l;
    };
    if (exact)
      for (const w of sel.list) {
        const p = live.get(w.k);
        if (p) put(p);
      }
    else for (const p of live.values()) put(p);
    for (let l = levels - 1; l >= lowest; l--) {
      const ox = origin[l * 2],
        oy = origin[l * 2 + 1],
        up = l + 1 < levels;
      const px = up ? origin[l * 2 + 2] : 0,
        py = up ? origin[l * 2 + 3] : 0;
      for (let y = 0; y < win; y++) {
        const qy = ((y + oy) >> 1) - py,
          rowOk = up && qy >= 0 && qy < win;
        for (let x = 0; x < win; x++) {
          const i = l * N + y * win + x,
            p = own[i];
          let a = 0,
            b = 0;
          if (rowOk) {
            const qx = ((x + ox) >> 1) - px;
            if (qx >= 0 && qx < win) {
              const j = ((l + 1) * N + qy * win + qx) * 2;
              a = table[j];
              b = table[j + 1];
            }
          }
          if (p) {
            const fd = Math.round(p.fade * 255);
            if (fd >= 255) {
              a = pack(p, 255);
              b = 0;
            } else if (fd > 0) {
              b = a >>> 16 >= 128 || !b ? a : b;
              a = pack(p, fd);
            }
          }
          table[i * 2] = a;
          table[i * 2 + 1] = b;
        }
      }
    }
    api.lowest = Math.min(lowest, levels - 1);
    st.version++;
    dirty = false;
    shown = sel;
    shownExact = exact;
  }
  function update(sel, { exact, cap, dt }) {
    frame++;
    const jobs = [];
    const steady = sel === shown && exact === shownExact && !dirty && !fading && (!st.pending || cap <= 0);
    if (!steady) {
      for (const w of sel.list) {
        const p = live.get(w.k);
        if (p) p.used = frame;
      }
      st.pending = fill(sel, exact ? Infinity : cap, exact, jobs);
      build(sel, exact, dt);
      st.want = sel.list.length;
      st.bias = sel.bias;
    }
    st.generated = jobs.length;
    st.total += jobs.length;
    st.used = live.size;
    return jobs;
  }
  function clear() {
    for (const p of live.values()) free.push(p.slot);
    live.clear();
    table.fill(0);
    dirty = true;
    shown = null;
    st.version++;
    st.pending = 0;
    st.want = 0;
  }
  const api = {
    table,
    origin,
    demand,
    update,
    clear,
    stats: st,
    lowest: 0,
    get bias() {
      return shown ? shown.bias : 0;
    },
  };
  return api;
}
