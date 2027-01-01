const tag = new WeakMap();

class Late {
  constructor(L, e, opts) {
    this.L = L;
    this.e = e;
    this.opts = opts;
    this.width = opts?.resizeWidth || e.w;
    this.height = opts?.resizeHeight || e.h;
    this.job = null;
    this.img = null;
    this.closed = false;
    this.uses = 0;
  }
  load() {
    return (this.job ||= this.L.fetchBlob(this.e)
      .then((b) => this.L.decode(b, this.opts))
      .then((img) => {
        if (img.width !== this.width || img.height !== this.height)
          throw new Error('unexpected size of ' + this.e.name);
        return (this.img = img);
      }));
  }
  close() {
    this.closed = true;
    this.L.all.delete(this);
    if (this.img && !this.uses) this.img.close();
  }
}

export function lateImages(sizes, ROOT, fetchBlob) {
  const known = new Map();
  for (const [dir, list] of sizes)
    for (const [n, w, h] of list)
      known.set(new URL(dir + n, ROOT).href, { href: new URL(dir + n, ROOT).href, name: dir + n, w, h });
  const decode0 = globalThis.createImageBitmap;
  const L = {
    on: true,
    decode: (b, o) => (o === undefined ? decode0.call(globalThis, b) : decode0.call(globalThis, b, o)),
    fetchBlob,
    made: 0,
    error: null,
    all: new Set(),
  };
  L.answer = (href) => {
    const e = L.on && known.get(href);
    if (!e) return null;
    const r = new Response(null, { status: 200 });
    r.blob = async () => {
      const b = new Blob([]);
      tag.set(b, e);
      return b;
    };
    r.arrayBuffer = async () => (await fetchBlob(e)).arrayBuffer();
    r.bytes = async () => new Uint8Array(await (await fetchBlob(e)).arrayBuffer());
    return Promise.resolve(r);
  };
  const hook = function (src, ...rest) {
    const e = src && typeof src === 'object' ? tag.get(src) : undefined;
    if (!e) return decode0.call(globalThis, src, ...rest);
    if (L.closed || rest.length > 1) return fetchBlob(e).then((b) => decode0.call(globalThis, b, ...rest));
    L.made++;
    const x = new Late(L, e, rest[0]);
    L.all.add(x);
    return Promise.resolve(x);
  };
  globalThis.createImageBitmap = hook;
  L.stop = () => {
    L.on = false;
    if (globalThis.createImageBitmap === hook) globalThis.createImageBitmap = decode0;
  };
  return L;
}

export function holdLate(B, L, width = 8) {
  const q = B.d.queue,
    copy = q.copyExternalImageToTexture,
    raw = B.o.copyExternalImageToTexture;
  const waiting = [];
  let busy = 0,
    last = null;
  const pump = () => {
    while (busy < width && waiting.length) {
      const w = waiting.shift();
      busy++;
      w.img
        .load()
        .then(
          (img) => {
            w.real = img;
          },
          (err) => {
            L.error ||= err;
          },
        )
        .then(() => {
          w.settled = true;
          w.res();
        });
    }
  };
  B.stats.late = 0;
  q.copyExternalImageToTexture = (src, dst, size) => {
    const img = src?.source;
    if (!(img instanceof Late)) return copy(src, dst, size);
    if (img.img && !img.uses) return copy({ ...src, source: img.img }, dst, size);
    if (!B.on) return;
    B.stats.late++;
    img.uses++;
    const w = {
      img,
      settled: false,
      real: null,
      get pipe() {
        return this.settled;
      },
    };
    w.done = new Promise((r) => {
      w.res = r;
    });
    w.ran = new Promise((r) => {
      w.over = r;
    });
    const s = { ...src },
      d = { ...dst, origin: dst.origin && (Array.isArray(dst.origin) ? dst.origin.slice() : { ...dst.origin }) },
      z = Array.isArray(size)
        ? size.slice()
        : size && typeof size === 'object' && !ArrayBuffer.isView(size)
          ? { ...size }
          : size;
    waiting.push(w);
    last = w;
    pump();
    B._hold([w], () => {
      try {
        if (w.real) {
          s.source = w.real;
          raw(s, d, z);
        }
      } finally {
        img.uses--;
        if (w.real && img.closed && !img.uses) w.real.close();
        busy--;
        w.over();
        pump();
      }
    });
  };
  B.lateDone = async () => {
    L.on = false;
    L.closed = true;
    if (last) await last.ran;
    for (const x of L.all)
      if (!x.img && !x.closed)
        await x.load().catch((err) => {
          L.error ||= err;
        });
    L.all.clear();
    L.stop();
    if (L.error) throw L.error;
    B.lateDone = null;
  };
}
