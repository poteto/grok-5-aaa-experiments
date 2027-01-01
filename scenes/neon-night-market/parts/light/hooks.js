export const H = (globalThis.__lightHooks ||= {
  on: false,
  splices: {},
  tails: {},
  bufs: new WeakMap(),
  cubes: [],
  raw: null,
  log: [],
});

export function structSize(code, name = 'U') {
  const src = code.replace(/\/\/[^\n]*/g, '');
  const memo = {};
  const size = (t) => {
    t = t.trim();
    if (t === 'vec4f' || t === 'vec4<f32>' || t === 'vec4u' || t === 'vec4i') return 4;
    if (t === 'mat4x4f' || t === 'mat4x4<f32>') return 16;
    let m = /^array<\s*([^,]+?)\s*,\s*(\d+)u?\s*>$/.exec(t);
    if (m) return size(m[1]) * +m[2];
    if (memo[t] !== undefined) return memo[t];
    m = new RegExp('struct\\s+' + t + '\\s*\\{([^}]*)\\}').exec(src);
    if (!m) return 0;
    memo[t] = 0;
    let n = 0;
    for (const f of m[1].split(/,(?![^<]*>)/)) {
      if (!f.trim()) continue;
      const q = /^\s*\w+\s*:\s*(.+)$/s.exec(f);
      if (!q) return 0;
      const s = size(q[1]);
      if (!s) return 0;
      n += s;
    }
    return (memo[t] = n);
  };
  return size(name);
}

export function grow(code, name, field, n) {
  const re = new RegExp('(struct\\s+' + name + '\\s*\\{)([^}]*)\\}');
  const m = re.exec(code);
  if (!m) return null;
  let body = m[2];
  const bare = body.replace(/\/\/[^\n]*/g, '').trim();
  if (!bare.endsWith(',')) {
    const i = body.lastIndexOf(bare.slice(-1));
    body = body.slice(0, i + 1) + ',' + body.slice(i + 1);
  }
  return (
    code.slice(0, m.index) + m[1] + body + `\n  ${field}: array<vec4f, ${n}>,\n}` + code.slice(m.index + m[0].length)
  );
}

export const ROOM = 96;
export function tail(floats, n, fill, key) {
  if (n > ROOM || !grows(floats * 4)) return false;
  H.tails[floats * 4] = { n, fill, key, buf: new Float32Array(n * 4) };
  return true;
}

const grows = (sz) => sz === 64 || (sz >= 1024 && sz <= 8192 && sz % 16 === 0);

export function install() {
  if (typeof GPUDevice === 'undefined' || typeof GPUQueue === 'undefined' || H.on) return;
  H.on = true;
  const P = GPUDevice.prototype,
    make = P.createShaderModule,
    mkB = P.createBuffer,
    mkT = P.createTexture;
  H.raw = make;
  P.createShaderModule = function (desc) {
    if (desc && typeof desc.code === 'string') {
      let code = desc.code;
      for (const k in H.splices) {
        try {
          const c = H.splices[k](code, desc.label || '');
          if (c) code = c;
        } catch (e) {
          console.warn('light: ' + k + ' splice skipped (' + e.message + ')');
        }
      }
      if (code !== desc.code) return make.call(this, { ...desc, code });
    }
    return make.call(this, desc);
  };
  P.createBuffer = function (desc) {
    if (desc && desc.usage & 64 && grows(desc.size) && !desc.mappedAtCreation) {
      const b = mkB.call(this, { ...desc, size: desc.size + ROOM * 16 });
      H.bufs.set(b, desc.size);
      return b;
    }
    return mkB.call(this, desc);
  };
  P.createTexture = function (desc) {
    const t = mkT.call(this, desc);
    if (
      desc &&
      Array.isArray(desc.size) &&
      desc.size[2] === 6 &&
      desc.mipLevelCount === 6 &&
      desc.format === 'rgba16float' &&
      desc.usage === 20
    )
      H.cubes.push(t);
    return t;
  };
  const Q = GPUQueue.prototype,
    wb = Q.writeBuffer;
  H.wb = wb;
  Q.writeBuffer = function (b, off, data, ...rest) {
    const sz = H.bufs.get(b);
    if (sz !== undefined && off === 0 && data && H.tails[sz]) {
      const T = H.tails[sz];
      let view = null;
      if (data instanceof ArrayBuffer) {
        const o = rest[0] || 0,
          n = rest[1] ?? data.byteLength - o;
        if (n === sz) view = new Float32Array(data, o, sz / 4);
      } else if (data instanceof Float32Array) {
        const o = rest[0] || 0,
          n = rest[1] ?? data.length - o;
        if (n * 4 === sz) view = data.subarray(o, o + n);
      }
      if (T && view) {
        let out = view;
        try {
          const r = T.fill(view, T.buf);
          if (r) out = r;
        } catch (e) {
          T.buf.fill(0);
          if (!T.err) {
            T.err = 1;
            console.warn('light: ' + T.key + ' (' + e.message + ')');
          }
        }
        if (out !== view) wb.call(this, b, 0, out);
        else wb.call(this, b, off, data, ...rest);
        wb.call(this, b, sz, T.buf);
        return;
      }
    }
    return wb.call(this, b, off, data, ...rest);
  };
}
