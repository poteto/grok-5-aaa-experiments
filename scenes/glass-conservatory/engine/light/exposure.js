export const settings = { contrast: 1.34, sat: 1.0, local: 0.7 };

export const METER = { ref: -2.4, kappa: 0.5, lo: -0.6, hi: 0.7 };

let LUT;
function lut() {
  if (LUT) return LUT;
  LUT = new Float32Array(65536);
  for (let h = 0; h < 32768; h++) {
    const e = h >> 10,
      m = h & 1023;
    LUT[h] = e === 31 ? 60000 : e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14;
  }
  return LUT;
}

export async function readMeter(r, cams, { w = 96, h = 54 } = {}) {
  if (!cams.length) return [];
  const d = r.device,
    U = GPUTextureUsage,
    row = Math.ceil((w * 8) / 256) * 256;
  const t = d.createTexture({ size: [w, h], format: 'rgba16float', usage: U.RENDER_ATTACHMENT | U.COPY_SRC }),
    out = t.createView();
  const buf = d.createBuffer({ size: row * h * cams.length, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const dyn = r.dyn;
  r.dyn = null;
  try {
    cams.forEach((c, i) => {
      r.renderView({
        position: c.position,
        target: c.target,
        up: c.up,
        fovY: c.fovY,
        fill: c.fill,
        out,
        w,
        h,
        time: c.time || 0,
      });
      const e = d.createCommandEncoder();
      e.copyTextureToBuffer({ texture: t }, { buffer: buf, offset: row * h * i, bytesPerRow: row }, [w, h]);
      d.queue.submit([e.finish()]);
    });
  } finally {
    r.dyn = dyn;
  }
  await buf.mapAsync(GPUMapMode.READ);
  const A = new Uint16Array(buf.getMappedRange()),
    L = lut();
  const res = cams.map((_, i) => {
    let s = 0,
      ws = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const q = ((i * h + y) * row) / 2 + x * 4,
          Y = 0.2126 * L[A[q]] + 0.7152 * L[A[q + 1]] + 0.0722 * L[A[q + 2]];
        const u = ((x + 0.5) / w) * 2 - 1,
          v = ((y + 0.5) / h) * 2 - 1,
          k = (1.5 - 0.6 * (u * u + v * v)) * (L[A[q + 3]] > 40 ? 0.3 : 1);
        s += k * Math.log2(Math.min(Math.max(Y, 0.03), 12));
        ws += k;
      }
    return s / ws;
  });
  buf.destroy();
  t.destroy();
  return res;
}

const near = (a, b, e) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
export class Meter {
  static async make(r, cameraAt, duration, o = {}, known = null) {
    const M = Object.assign(new Meter(), METER, o, { cameraAt, spans: {}, shots: {} });
    const N = 8,
      S = Math.ceil(duration * N),
      us = [0.15, 0.5, 0.85];
    for (let k = 0; k < S; k++) {
      const t = (k + 0.5) / N,
        id = cameraAt(t).shot;
      if (id == null) continue;
      (M.spans[id] ||= [t, t])[1] = t;
    }
    const ids = Object.keys(M.spans);
    const cams = (id) => {
      const [a, b] = M.spans[id];
      return us.map((u) => {
        const t = a + (b - a) * u;
        return { ...cameraAt(t), time: t };
      });
    };
    if (known && ids.length && JSON.stringify(known.spans) === JSON.stringify(M.spans)) {
      const id = ids[ids.length - 1],
        m = await readMeter(r, cams(id)),
        v = m.reduce((a, b) => a + b) / 3;
      if (Math.abs(v - known.shots[id]) < 0.02) {
        Object.assign(M.shots, known.shots);
        return M;
      }
    }
    const m = await readMeter(r, ids.flatMap(cams));
    ids.forEach((id, i) => {
      M.shots[id] = m.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b) / 3;
    });
    return M;
  }
  gain(m) {
    return 2 ** Math.min(this.hi, Math.max(this.lo, (this.ref - m) * this.kappa));
  }
  authored(cam, t) {
    if (cam.shot == null || !(cam.shot in this.shots) || cam.free) return null;
    const c = this.cameraAt(t);
    if (cam.shot !== c.shot) return null;
    const on = (q) => near(q.position, cam.position, 0.05) && near(q.target, cam.target, 0.1);
    if (on(c)) return c;
    const P = ((this.paths ||= {})[c.shot] ||= this.pathOf(c.shot));
    return P.some(on) ? c : null;
  }
  pathOf(id) {
    const [a, b] = this.spans[id],
      P = [];
    for (let k = 0, n = 256; k <= n; k++) {
      const q = this.cameraAt(Math.max(0, a - 0.07 + ((b - a + 0.14) * k) / n));
      if (String(q.shot) === String(id)) P.push(q);
    }
    return P;
  }
}

export const exposureFor = (r, cam, t) => {
  const M = r.meter,
    e = r.env.exposure,
    trim = cam.exposure || 1;
  r.meterLive = false;
  if (!M || M.off || r.env.debugView) return e * trim;
  if (M.authored(cam, t))
    return (
      e * M.gain(M.shots[cam.shot]) * trim * (r.trims?.[cam.shot]?.ev ?? 1) * (r.stormExposure ? r.stormExposure(t) : 1)
    );
  r.meterLive = true;
  return e * (trim === (M.cameraAt(t).exposure || 1) ? 1 : trim);
};
