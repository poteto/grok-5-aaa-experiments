export function chartUV(cage, bind) {
  const U = cage.uvs,
    P = cage.positions,
    I = cage.indices,
    n = bind.index.length / 3,
    out = new Float32Array(n * 2),
    B = bind.index,
    W = bind.weight;
  const id = new Int32Array(P.length / 3),
    seen = new Map();
  for (let v = 0; v < id.length; v++) {
    const k = `${Math.round(P[v * 3] * 500)},${Math.round(P[v * 3 + 1] * 500)},${Math.round(P[v * 3 + 2] * 500)}`;
    let q = seen.get(k);
    if (q === undefined) seen.set(k, (q = v));
    id[v] = q;
  }
  let tris = null;
  const around = (q) => {
    if (!tris) {
      tris = new Map();
      for (let t = 0; t < I.length; t++) {
        const g = id[I[t]],
          l = tris.get(g);
        if (l) l.push(t - (t % 3));
        else tris.set(g, [t - (t % 3)]);
      }
    }
    return tris.get(q) || [];
  };
  const far = (x, y) => Math.abs(U[x * 2] - U[y * 2]) + Math.abs(U[x * 2 + 1] - U[y * 2 + 1]) > 0.04;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    let s = [B[o], B[o + 1], B[o + 2]];
    if (far(s[0], s[1]) || far(s[0], s[2]) || far(s[1], s[2])) {
      const m = W[o] >= W[o + 1] && W[o] >= W[o + 2] ? 0 : W[o + 1] >= W[o + 2] ? 1 : 2,
        g = s.map((v) => id[v]);
      let hit = null;
      for (const t of around(g[m])) {
        const f = g.map((q, k) => {
          for (let j = 0; j < 3; j++) if (id[I[t + j]] === q) return I[t + j];
          return W[o + k] > 1e-4 ? -1 : I[t];
        });
        if (f[0] >= 0 && f[1] >= 0 && f[2] >= 0) {
          hit = f;
          break;
        }
      }
      s = hit || [s[m], s[m], s[m]];
    }
    for (let k = 0; k < 2; k++)
      out[i * 2 + k] = U[s[0] * 2 + k] * W[o] + U[s[1] * 2 + k] * W[o + 1] + U[s[2] * 2 + k] * W[o + 2];
  }
  return out;
}
export function streamMap(uv, indices, { size = 1024, pad = 4, crop = true } = {}) {
  let u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1;
  if (crop) {
    u0 = v0 = Infinity;
    u1 = v1 = -Infinity;
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i] * 2;
      u0 = Math.min(u0, uv[v]);
      v0 = Math.min(v0, uv[v + 1]);
      u1 = Math.max(u1, uv[v]);
      v1 = Math.max(v1, uv[v + 1]);
    }
    if (!(u1 >= u0)) {
      u0 = v0 = 0;
      u1 = v1 = 1;
    }
    const e = (Math.max(u1 - u0, v1 - v0) * pad) / size;
    u0 -= e;
    v0 -= e;
    u1 += e;
    v1 += e;
  }
  const du = u1 - u0 || 1,
    dv = v1 - v0 || 1,
    N = size * size;
  const T = new Int32Array(N).fill(-1),
    X = new Float32Array(N),
    Y = new Float32Array(N);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 2,
      b = indices[t + 1] * 2,
      c = indices[t + 2] * 2;
    const ax = ((uv[a] - u0) / du) * size,
      ay = ((uv[a + 1] - v0) / dv) * size,
      bx = ((uv[b] - u0) / du) * size,
      by = ((uv[b + 1] - v0) / dv) * size,
      cx = ((uv[c] - u0) / du) * size,
      cy = ((uv[c + 1] - v0) / dv) * size;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    if (x1 - x0 > size / 4 || y1 - y0 > size / 4) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - cx,
          py = y + 0.5 - cy,
          p = ((by - cy) * px + (cx - bx) * py) / den,
          q = ((cy - ay) * px + (ax - cx) * py) / den;
        if (p < -0.01 || q < -0.01 || p + q > 1.01) continue;
        const k = y * size + x;
        T[k] = t;
        X[k] = p;
        Y[k] = q;
      }
  }
  for (let s = 0; s < pad; s++) {
    const S = T.slice();
    for (let y = 1; y < size - 1; y++)
      for (let x = 1; x < size - 1; x++) {
        const k = y * size + x;
        if (S[k] >= 0) continue;
        const f =
          S[k - 1] >= 0
            ? k - 1
            : S[k + 1] >= 0
              ? k + 1
              : S[k - size] >= 0
                ? k - size
                : S[k + size] >= 0
                  ? k + size
                  : -1;
        if (f >= 0) {
          T[k] = S[f];
          X[k] = X[f];
          Y[k] = Y[f];
        }
      }
  }
  let m = 0;
  for (let k = 0; k < N; k++) if (T[k] >= 0) m++;
  const at = new Int32Array(m);
  m = 0;
  for (let k = 0; k < N; k++) if (T[k] >= 0) at[m++] = k;
  const outs = [],
    cap = (k) => k[0].toUpperCase() + k.slice(1);
  let tex = null,
    all = null;
  const M = {
    size,
    rect: [u0, v0, du, dv],
    covered: m / N,
    upload(renderer, layers) {
      const o = M.fill(layers),
        n = N * 4;
      if (!all || all.length !== n * o.length) {
        all = new Float32Array(n * o.length);
        tex = null;
      }
      o.forEach((x, i) => all.set(x, i * n));
      if (!tex)
        tex = renderer.textures.fromData(all, size, size * o.length, { format: 'rgba16f', mips: false, wrap: 'clamp' });
      else {
        const gl = renderer.gl;
        gl.bindTexture(gl.TEXTURE_2D, tex.handle);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size * o.length, gl.RGBA, gl.FLOAT, all);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      if (renderer.state) renderer.state.reset();
      return tex;
    },
    glsl(name, count = 1) {
      const C = cap(name),
        e = (0.5 / size).toFixed(6);
      return `vec4 ${name}At(vec2 uv, float layer) { vec2 q = clamp((uv - u${C}R.xy) / u${C}R.zw, ${e}, 1.0 - ${e}); return textureLod(t${C}, vec2(q.x, (q.y + layer) / ${count}.0), 0.0); }\n`;
    },
    attach(material, name, t = tex) {
      const Mo = material.model,
        P = { [name + 'R']: { type: 'vec4', default: M.rect } };
      Mo.extraParams = { ...Mo.extraParams, ...P };
      Mo.params = { ...Mo.params, ...P };
      Mo.textures = { ...Mo.textures, [name]: {} };
      material.params[name + 'R'] = M.rect;
      material.textures[name] = t;
      Mo.version++;
      material.version++;
      return t;
    },
    dispose() {
      if (tex) tex.dispose();
      tex = null;
    },
    fill(layers) {
      return layers.map(([D, st, off = 0, ch = Math.min(4, st - off)], l) => {
        const O = (outs[l] ||= new Float32Array(N * 4));
        for (let i = 0; i < m; i++) {
          const k = at[i],
            t = T[k],
            p = X[k],
            q = Y[k],
            r = 1 - p - q,
            a = indices[t] * st + off,
            b = indices[t + 1] * st + off,
            c = indices[t + 2] * st + off;
          for (let j = 0; j < ch; j++) O[k * 4 + j] = D[a + j] * p + D[b + j] * q + D[c + j] * r;
        }
        return O;
      });
    },
  };
  return M;
}
