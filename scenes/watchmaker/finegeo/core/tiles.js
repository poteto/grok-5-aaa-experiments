export class Verts {
  constructor(cap = 1 << 16) {
    this.cap = cap;
    this.n = 0;
    this.P = new Float32Array(cap * 3);
    this.N = new Float32Array(cap * 3);
    this.U = new Float32Array(cap * 2);
    this.V = new Float32Array(cap * 2);
    this.K = new Float32Array(cap * 4);
    this.I = new Uint32Array(cap * 6);
    this.m = 0;
  }
  more() {
    this.cap *= 2;
    for (const [k, s] of [
      ['P', 3],
      ['N', 3],
      ['U', 2],
      ['V', 2],
      ['K', 4],
    ]) {
      const o = new Float32Array(this.cap * s);
      o.set(this[k]);
      this[k] = o;
    }
  }
  v(x, y, z, nx, ny, nz, u, w, a, b, k0, k1, k2, k3) {
    if (this.n === this.cap) this.more();
    const q = this.n++,
      i = q * 3,
      j = q * 2,
      k = q * 4,
      l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    this.P[i] = x;
    this.P[i + 1] = y;
    this.P[i + 2] = z;
    this.N[i] = nx * l;
    this.N[i + 1] = ny * l;
    this.N[i + 2] = nz * l;
    this.U[j] = u;
    this.U[j + 1] = w;
    this.V[j] = a;
    this.V[j + 1] = b;
    this.K[k] = k0;
    this.K[k + 1] = k1;
    this.K[k + 2] = k2;
    this.K[k + 3] = k3;
    return q;
  }
  t(a, b, c) {
    if (this.m + 3 > this.I.length) {
      const o = new Uint32Array(this.I.length * 2);
      o.set(this.I);
      this.I = o;
    }
    const P = this.P,
      N = this.N,
      i = a * 3,
      j = b * 3,
      k = c * 3;
    const ux = P[j] - P[i],
      uy = P[j + 1] - P[i + 1],
      uz = P[j + 2] - P[i + 2],
      vx = P[k] - P[i],
      vy = P[k + 1] - P[i + 1],
      vz = P[k + 2] - P[i + 2];
    const d = (uy * vz - uz * vy) * N[i] + (uz * vx - ux * vz) * N[i + 1] + (ux * vy - uy * vx) * N[i + 2];
    this.I[this.m++] = a;
    if (d < 0) {
      this.I[this.m++] = c;
      this.I[this.m++] = b;
    } else {
      this.I[this.m++] = b;
      this.I[this.m++] = c;
    }
  }
  q(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
  data(extra) {
    const n = this.n;
    return {
      positions: this.P.slice(0, n * 3),
      normals: this.N.slice(0, n * 3),
      uvs: this.U.slice(0, n * 2),
      uvs2: this.V.slice(0, n * 2),
      colors: this.K.slice(0, n * 4),
      indices: this.I.slice(0, this.m),
      ...extra,
    };
  }
}

export function field(g, w, h, x0, z0, tx) {
  const get = (x, z) => {
    let u = (x - x0) / tx - 0.5,
      v = (z - z0) / tx - 0.5;
    u = u < 0 ? 0 : u > w - 1.001 ? w - 1.001 : u;
    v = v < 0 ? 0 : v > h - 1.001 ? h - 1.001 : v;
    const i = u | 0,
      j = v | 0,
      k = j * w + i,
      a = u - i,
      b = v - j;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + w] * (1 - a) + g[k + w + 1] * a) * b;
  };
  return { g, w, h, x0, z0, tx, get };
}

export function blur(F, r) {
  const { w, h } = F,
    a = F.g.slice(),
    t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < h; j++) {
      let s = 0;
      const o = j * w;
      for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
      for (let i = 0; i < w; i++) {
        t[o + i] = s / (2 * r + 1);
        s += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += t[Math.min(h - 1, Math.max(0, j)) * w + i];
      for (let j = 0; j < h; j++) {
        a[j * w + i] = s / (2 * r + 1);
        s += t[Math.min(h - 1, j + r + 1) * w + i] - t[Math.max(0, j - r) * w + i];
      }
    }
  }
  return field(a, w, h, F.x0, F.z0, F.tx);
}

export async function loadField(url, w, h, x0, z0, tx, unit = 100) {
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = new Int8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (buf.length !== w * h) return null;
  const g = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    let v = 0;
    for (let i = 0; i < w; i++) {
      v = ((v + buf[j * w + i]) << 24) >> 24;
      g[j * w + i] = v / unit;
    }
  }
  return field(g, w, h, x0, z0, tx);
}

export function liveField(ctrl, chart, w, h, x0, z0, tx) {
  const T = ctrl.finetex;
  if (!T || !T.height) return null;
  try {
    const g = T.height(chart, x0, z0, tx, w, h);
    for (let i = 0; i < g.length; i += 997) if (!isFinite(g[i])) return null;
    return field(g, w, h, x0, z0, tx);
  } catch (e) {
    return null;
  }
}

export function narrow(I, tiles) {
  const spans = new Map();
  for (const t of tiles) {
    for (const l of t.lv) if (l[1]) spans.set(l[0], l[1]);
    if (t.lv[0][2]) spans.set(t.fib, t.lv[0][2]);
  }
  const at = {},
    lo = new Map();
  let ns = 0,
    nw = 0;
  for (const [f, n] of spans) {
    let a = 0xffffffff,
      b = 0;
    for (let i = f; i < f + n; i++) {
      const v = I[i];
      if (v < a) a = v;
      if (v > b) b = v;
    }
    if (b - a < 65536) {
      lo.set(f, a);
      ns += n;
    } else nw += n;
  }
  const S = new Uint16Array(ns),
    W = new Uint32Array(nw);
  ns = nw = 0;
  for (const [f, n] of spans) {
    const a = lo.get(f);
    if (a !== undefined) {
      at[f] = [ns, a];
      for (let i = 0; i < n; i++) S[ns + i] = I[f + i] - a;
      ns += n;
    } else {
      at[f] = [nw, -1];
      W.set(I.subarray(f, f + n), nw);
      nw += n;
    }
  }
  return { S, W, at };
}

export function tileSet(r, D, gpu, I, tiles) {
  const gl = r.gl;
  let most = 0;
  for (const t of tiles) most += Math.max(...t.lv.map((l) => l[1] + (l[2] || 0)));
  const buf = gl.createBuffer();
  r.state.bindVAO(null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, most * 4, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  const m = D.over(gpu, buf, 0, 0, null),
    pick = new Int32Array(tiles.length).fill(-9),
    { S, W, at } = I;
  let list = null,
    idle = 0;
  const take = (cpu, f, c, n) => {
    if (!c) return;
    const [s, o] = at[f];
    if (o < 0) cpu.set(W.subarray(s, s + c), n);
    else for (let i = s, e = s + c; i < e; i++) cpu[n++] = S[i] + o;
  };
  return {
    m,
    tiles,
    tris: 0,
    select(choose, extra) {
      let dirty = false;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i],
          l = choose(t, i);
        let key = -1;
        if (l >= 0) {
          const e = extra && t.lv[l][2] ? extra(t, l) : 0;
          key = l * 4194304 + e;
        }
        if (pick[i] !== key) {
          pick[i] = key;
          dirty = true;
        }
      }
      if (dirty) {
        let n = 0;
        let need = 0;
        for (let i = 0; i < tiles.length; i++) {
          const key = pick[i];
          if (key < 0) continue;
          const l = Math.floor(key / 4194304);
          need += tiles[i].lv[l][1] + key - l * 4194304;
        }
        if (!list || list.length < need) list = new Uint32Array(Math.min(most, Math.ceil(need * 1.2)));
        const cpu = list;
        clearTimeout(idle);
        idle = setTimeout(() => {
          list = null;
        }, 500);
        for (let i = 0; i < tiles.length; i++) {
          const key = pick[i];
          if (key < 0) continue;
          const l = Math.floor(key / 4194304),
            e = key - l * 4194304,
            [f, c] = tiles[i].lv[l];
          take(cpu, f, c, n);
          take(cpu, tiles[i].fib, e, n + c);
          n += c + e;
        }
        m.indexCount = n;
        m.drawRange[1] = n;
        this.tris = n / 3;
        if (n) {
          r.state.bindVAO(null);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cpu, gl.DYNAMIC_DRAW, 0, n);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
        }
      }
      return this.tris;
    },
    free() {
      clearTimeout(idle);
      list = null;
      gl.deleteBuffer(buf);
      gpu.dispose();
    },
  };
}
export const sees = (pl, c, R) => {
  if (!pl) return true;
  for (let k = 0; k < pl.length; k++) {
    const p = pl[k];
    if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -R) return false;
  }
  return true;
};
