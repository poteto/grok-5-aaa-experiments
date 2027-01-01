export function drawer(r) {
  const gl = r.gl,
    D = { bytes: 0, uploads: 0, made: 0 };
  const fill = (buf, data) => {
    r.state.bindVAO(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  };
  D.over = (g, buf, first, count, cpu) => {
    const m = Object.create(g);
    m.base = g;
    m.vlodBuf = buf || null;
    m.indexCount = count;
    m.drawRange = [first, count];
    m.cpu = cpu || null;
    m.bytes = 0;
    return m;
  };
  D.list = (g, idx, keep = true) => {
    const n = idx.length;
    if (!n) return D.over(g, null, 0, 0, new Uint32Array(0));
    const a = idx instanceof Uint32Array ? idx : Uint32Array.from(idx),
      buf = gl.createBuffer();
    fill(buf, a);
    D.bytes += n * 4;
    D.uploads++;
    const m = D.over(g, buf, 0, n, keep ? a : null);
    m.bytes = n * 4;
    return m;
  };
  D.pack = (g, lists) => {
    let n = 0;
    for (const l of lists) n += l ? l.length : 0;
    if (!n) return lists.map(() => null);
    const all = new Uint32Array(n),
      buf = gl.createBuffer();
    let at = 0;
    const out = lists.map((l) => {
      if (!l) return null;
      all.set(l, at);
      const m = D.over(g, buf, at, l.length, all.subarray(at, at + l.length));
      at += l.length;
      return m;
    });
    fill(buf, all);
    D.bytes += n * 4;
    out.find(Boolean).bytes = n * 4;
    return out;
  };
  D.drop = (m) => {
    if (m && Object.hasOwn(m, 'groups')) {
      for (const [, q] of m.groups) D.drop(q);
      delete m.groups;
    }
    if (m && m.bytes) {
      gl.deleteBuffer(m.vlodBuf);
      D.bytes -= m.bytes;
      m.bytes = 0;
    }
  };
  D.draw = (next, self, it, m, mat, pass, lis, morph) => {
    if (!m.indexCount) return;
    const m0 = it.mesh,
      a0 = it.material,
      own = m.vlodBuf !== undefined && Object.hasOwn(m, 'vlodBuf');
    const g = own ? m.base : m,
      r0 = g.drawRange,
      t0 = g.indexType;
    it.mesh = g;
    it.material = mat;
    if (own) {
      g.drawRange = m.drawRange;
      if (m.vlodBuf) {
        r.state.bindVAO(g.vao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.vlodBuf);
        g.indexType = gl.UNSIGNED_INT;
      }
    }
    if (morph) morph.on();
    try {
      return next.call(self, it, pass, lis);
    } finally {
      it.mesh = m0;
      it.material = a0;
      if (morph) morph.off();
      if (own) {
        g.drawRange = r0;
        if (m.vlodBuf) {
          r.state.bindVAO(g.vao);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.indexBuffer);
          g.indexType = t0;
        }
      }
    }
  };
  return D;
}
export function cutCache(D, most = 6) {
  const m = new Map();
  return {
    get(k) {
      const v = m.get(k);
      if (v) {
        m.delete(k);
        m.set(k, v);
      }
      return v;
    },
    put(k, v) {
      m.set(k, v);
      if (m.size > most) {
        const [q, o] = m.entries().next().value;
        m.delete(q);
        D.drop(o);
      }
      return v;
    },
    clear() {
      for (const v of m.values()) D.drop(v);
      m.clear();
    },
  };
}
export function slideTargets(P, A, B, limit = Infinity) {
  const nv = P.length / 3,
    to = new Uint32Array(nv),
    dist = new Float32Array(nv).fill(Infinity);
  for (let i = 0; i < nv; i++) to[i] = i;
  for (let i = 0; i < B.length; i++) dist[B[i]] = 0;
  const relax = (a, b) => {
    if (dist[a] === Infinity || dist[b] === 0) return;
    const s = to[a] * 3,
      p = b * 3,
      x = P[s] - P[p],
      y = P[s + 1] - P[p + 1],
      z = P[s + 2] - P[p + 2],
      d = Math.sqrt(x * x + y * y + z * z);
    if (d < dist[b]) {
      dist[b] = d;
      to[b] = to[a];
      moved = true;
    }
  };
  let moved = true;
  for (let pass = 0; pass < 8 && moved; pass++) {
    moved = false;
    for (let q = 0; q < A.length; q += 3) {
      const t = pass & 1 ? A.length - 3 - q : q,
        a = A[t],
        b = A[t + 1],
        c = A[t + 2];
      relax(a, b);
      relax(b, a);
      relax(b, c);
      relax(c, b);
      relax(c, a);
      relax(a, c);
    }
  }
  for (let i = 0; i < nv; i++) if (dist[i] > limit) to[i] = i;
  return to;
}
export function mendTargets(P, A, B, to) {
  const nv = P.length / 3,
    inB = new Uint8Array(nv);
  for (let i = 0; i < B.length; i++) inB[B[i]] = 1;
  let bad = 0;
  for (let i = 0; i < A.length; i++) {
    const v = A[i];
    if (to[v] >= nv || (!inB[to[v]] && to[v] !== v)) bad++;
  }
  if (!bad) return to;
  const fix = slideTargets(P, A, B),
    out = Uint32Array.from(to);
  for (let i = 0; i < nv; i++) if (out[i] >= nv || !inB[out[i]]) out[i] = fix[i];
  return out;
}
let prog = null;
function slideProgram(gl) {
  if (prog && prog.gl === gl) return prog;
  const sh = (t, s) => {
    const o = gl.createShader(t);
    gl.shaderSource(o, s);
    gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    return o;
  };
  const p = gl.createProgram();
  gl.attachShader(
    p,
    sh(
      gl.VERTEX_SHADER,
      '#version 300 es\nlayout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aQ; layout(location=3) in vec3 aM;\nuniform float uW; out vec3 oP; out vec3 oN;\nvoid main(){ oP = mix(aP, aQ, uW); vec3 n = mix(aN, aM, uW); float l = length(n); oN = l > 1e-6 ? n / l : aN; gl_Position = vec4(0.0); }',
    ),
  );
  gl.attachShader(
    p,
    sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision lowp float; out vec4 c; void main(){ c = vec4(0.0); }'),
  );
  gl.transformFeedbackVaryings(p, ['oP', 'oN'], gl.SEPARATE_ATTRIBS);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return (prog = { gl, p, u: gl.getUniformLocation(p, 'uW') });
}
export function slider(r, g, P, N, targets) {
  const gl = r.gl,
    st = r.state,
    G = slideProgram(gl),
    n = P.length / 3,
    size = n * 12,
    lv = [];
  const buf = (d, use) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, d, use);
    S.bytes += size;
    return b;
  };
  const point = (p, q) => {
    st.bindVAO(g.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, p);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, q);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  };
  let outP = null,
    outN = null,
    tf = null;
  const S = {
    bytes: 0,
    level: -1,
    w: 0,
    on() {
      point(outP, outN);
    },
    off() {
      point(g.buffers.positions.buf, g.buffers.normals.buf);
    },
    at(l, w) {
      w = Math.round(w * 128) / 128;
      if (!(w > 0)) return null;
      if (S.level === l && S.w === w) return S;
      st.bindVAO(null);
      if (!tf) {
        outP = buf(size, gl.DYNAMIC_COPY);
        outN = buf(size, gl.DYNAMIC_COPY);
        tf = gl.createTransformFeedback();
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, outP);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, outN);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      }
      let L = lv[l];
      if (!L) {
        const to = targets(l);
        if (!to) return null;
        const Q = new Float32Array(n * 3),
          M = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const j = to[i] * 3,
            o = i * 3;
          Q[o] = P[j];
          Q[o + 1] = P[j + 1];
          Q[o + 2] = P[j + 2];
          M[o] = N[j];
          M[o + 1] = N[j + 1];
          M[o + 2] = N[j + 2];
        }
        const bq = buf(Q, gl.STATIC_DRAW),
          bm = buf(M, gl.STATIC_DRAW),
          vao = gl.createVertexArray();
        st.bindVAO(vao);
        [g.buffers.positions.buf, g.buffers.normals.buf, bq, bm].forEach((b, i) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, b);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
        });
        L = lv[l] = { vao, bq, bm };
      }
      st.useProgram(G.p);
      gl.uniform1f(G.u, w);
      st.bindVAO(L.vao);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.endTransformFeedback();
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      st.bindVAO(null);
      S.level = l;
      S.w = w;
      return S;
    },
    dispose() {
      if (tf) {
        gl.deleteTransformFeedback(tf);
        gl.deleteBuffer(outP);
        gl.deleteBuffer(outN);
      }
      for (const L of lv)
        if (L) {
          gl.deleteVertexArray(L.vao);
          gl.deleteBuffer(L.bq);
          gl.deleteBuffer(L.bm);
        }
      S.bytes = 0;
    },
  };
  return S;
}
export function prefixEnds(I, E) {
  const ends = [];
  for (let t = 3; t <= I.length; t += 3) if (t === I.length || E[I[t]] !== E[I[t - 3]]) ends.push(t);
  return Uint32Array.from(ends);
}
export function prefixAt(levels, ends, l, allowed) {
  const a = levels[l],
    b = levels[l + 1];
  if (!b) return a.indices.length;
  const e0 = l ? a.error : b.error * 0.5;
  if (allowed <= e0) return a.indices.length;
  const f = Math.min(1, Math.log(allowed / e0) / Math.log(b.error / e0)),
    want = a.indices.length + (b.indices.length - a.indices.length) * f;
  let lo = 0,
    hi = ends.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ends[m] < want) lo = m + 1;
    else hi = m;
  }
  return Math.max(b.indices.length, Math.min(a.indices.length, ends[lo]));
}
