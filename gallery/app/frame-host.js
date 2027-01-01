import { createMeter } from './gpu-meter.js';
import { keepViews } from './view-keep.js';

const params = new URLSearchParams(location.search);
const post = (msg) => {
  try {
    parent.postMessage({ __gallery: true, ...msg }, location.origin);
  } catch {}
};

const state = {
  ctrl: null,
  canvas: null,
  fovUnit: 'deg',
  cam: null,
  duration: 0,
  time: null,
  camKey: '',
  size: { w: 1, h: 1, dpr: 1 },
  sizeMode: 'css',
  pending: null,
  waitFrom: 0,
  lateSize: false,
  frames: 0,
  renderMs: 0,
  loadMs: 0,
  settleLeft: 0,
  owedAt: 0,
  settleBroken: false,
  helperCalls: 0,
  film: false,
};

let noWebGpu = Promise.resolve(false);
let noWebGl = false;
const heavy = params.has('heavy');
let step = 'load';
let gpuError = '';
const uncompiled = [];
let meter = null;
let kept = null;
let views = null;
let viewsLoad = null;
let entryUrl = null,
  mod = null;

async function fail(err) {
  if (state.gaveUp) return;
  const message = String((err && (err.message || err.reason)) || err || 'Unknown error');
  const code = (await noWebGpu) || (noWebGl && !graphics.length ? 'webgl2' : undefined);
  // The news that a device is lost can trail the error it caused.
  if (!state.started && !graphicsLost() && graphics.some((g) => g.device && !g.freed))
    await new Promise((r) => setTimeout(r, 150));
  if (state.gaveUp) return;
  const lost =
    (!state.started && (graphicsLost() || LOST.test(message))) ||
    (heavy && state.started && (graphicsDead() || LOST.test(message)));
  if (lost) state.gaveUp = true;
  post({
    type: 'error',
    code,
    ...(lost ? { lost: true } : {}),
    message,
    stack: err && err.stack ? String(err.stack).slice(0, 2000) : '',
    about: about(err),
  });
}

function compileFailed(err) {
  if (!err) return false;
  if (err.name === 'GPUPipelineError' || (err.cause && err.cause.name === 'GPUPipelineError')) return true;
  const message = String(err.message || err.reason || err);
  return uncompiled.some((t) => message.includes(t));
}
function noteUncompiled(text) {
  const t = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  if (t && t.length > 8 && uncompiled.length < 20 && !uncompiled.includes(t)) uncompiled.push(t.slice(0, 200));
}

function about(err) {
  const g = graphics.find((x) => x.device && x.canvas) || graphics.find((x) => x.device);
  let gpuMB = 0;
  try {
    const s = state.ctrl && state.ctrl.stats && state.ctrl.stats();
    gpuMB = Number(s && s.gpuMB) || 0;
  } catch {}
  return {
    step: state.started ? 'play' : step,
    size: state.canvas ? [state.canvas.width, state.canvas.height] : null,
    frames: state.frames,
    ...(gpuError ? { gpuError } : {}),
    ...(compileFailed(err) ? { compile: true } : {}),
    ...(g && g.info ? { gpu: g.info } : {}),
    ...(gpuMB ? { gpuMB: Math.round(gpuMB) } : {}),
  };
}

const LOST =
  /(?:context|device)[\s_-]*(?:(?:was|is|has been|been)\s+)?(?:lost|removed|hung|reset)(?![a-z])|\blost\s+(?:the\s+)?(?:webgl2?\s+|webgpu\s+|gpu\s+|graphics\s+)?(?:context|device)\b|external Instance reference no longer exists/i;
const graphics = [];
const graphicsLost = () => graphics.some((g) => !g.freed && (g.lost || (g.isLost && g.isLost())));
const graphicsDead = () => {
  const live = graphics.filter((g) => !g.freed),
    gone = live.filter((g) => g.lost || (g.isLost && g.isLost()));
  return gone.length > 0 && (gone.length === live.length || gone.some((g) => g.canvas && g.canvas.isConnected));
};
function lostGraphics(g, why) {
  if (g.freed || g.lost) return;
  g.lost = true;
  setTimeout(() => {
    if ((!state.started || heavy) && graphicsDead())
      fail(new Error(`The graphics context was lost${why ? `: ${why}` : ''}`));
  }, 200);
}
function wrap(proto, name, make) {
  const orig = proto && proto[name];
  if (typeof orig !== 'function') return;
  const fn = make(orig);
  try {
    Object.defineProperty(proto, name, { ...Object.getOwnPropertyDescriptor(proto, name), value: fn });
  } catch {}
}
function watchGraphics() {
  for (const C of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
    wrap(
      C && C.prototype,
      'getExtension',
      (orig) =>
        ({
          getExtension(name) {
            const ext = orig.apply(this, arguments);
            const g = ext && /lose_context/i.test(name) && graphics.find((x) => x.ctx === this);
            if (g && !g.hooked) {
              g.hooked = true;
              const lose = ext.loseContext;
              ext.loseContext = function () {
                if (!g.isLost()) g.freed = true;
                return lose.apply(this, arguments);
              };
            }
            return ext;
          },
        }).getExtension,
    );
  }
  for (const C of [globalThis.HTMLCanvasElement, globalThis.OffscreenCanvas]) {
    wrap(
      C && C.prototype,
      'getContext',
      (orig) =>
        ({
          getContext(kind) {
            const ctx = orig.apply(this, arguments);
            if (!ctx && kind === 'webgl2' && params.get('api') === 'webgl2' && this === state.canvas) noWebGl = true;
            if (ctx && /webgl/.test(kind) && !graphics.some((g) => g.ctx === ctx)) {
              const isLost = ctx.isContextLost.bind(ctx);
              const g = { ctx, canvas: this, isLost };
              graphics.push(g);
              this.addEventListener('webglcontextlost', (e) => lostGraphics(g, e.statusMessage));
            }
            return ctx;
          },
        }).getContext,
    );
  }
  wrap(
    globalThis.GPUAdapter && GPUAdapter.prototype,
    'requestDevice',
    (orig) =>
      ({
        requestDevice() {
          let info = '';
          try {
            const i = this.info;
            if (i) info = [i.vendor, i.architecture].filter(Boolean).join(' ');
          } catch {}
          return orig.apply(this, arguments).then((device) => {
            const g = { ctx: device, device: true, info };
            graphics.push(g);
            try {
              device.addEventListener('uncapturederror', (e) => {
                if (!e.error) return;
                if (!gpuError)
                  gpuError = `${(e.error.constructor && e.error.constructor.name) || 'GPUError'}: ${String(e.error.message).slice(0, 500)}`;
                const wgsl =
                  heavy && /Error while parsing WGSL: (?:\S*:\d+:\d+ )?error: ([^\n]+)/.exec(String(e.error.message));
                if (wgsl) noteUncompiled(wgsl[1]);
              });
            } catch {}
            device.lost.then(
              (info) => {
                if (info.reason === 'destroyed') g.freed = true;
                else lostGraphics(g, info.message);
              },
              () => {},
            );
            return device;
          });
        },
      }).requestDevice,
  );
  if (heavy)
    for (const name of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
      wrap(
        globalThis.GPUDevice && GPUDevice.prototype,
        name,
        (orig) =>
          ({
            [name]() {
              return orig.apply(this, arguments).catch((err) => {
                noteUncompiled(err && err.message);
                throw err;
              });
            },
          })[name],
      );
    }
  wrap(
    globalThis.GPUCanvasContext && GPUCanvasContext.prototype,
    'configure',
    (orig) =>
      ({
        configure(conf) {
          const out = orig.apply(this, arguments);
          const g = conf && graphics.find((x) => x.ctx === conf.device);
          if (g) g.canvas = this.canvas;
          return out;
        },
      }).configure,
  );
}

addEventListener('error', (e) => {
  if (!state.ctrl) fail(e.error || e.message);
  else post({ type: 'warn', message: String(e.message || e) });
});
addEventListener('unhandledrejection', (e) => {
  if (!state.ctrl) fail(e.reason);
  else post({ type: 'warn', message: String((e.reason && e.reason.message) || e.reason) });
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const vec3 = (v) =>
  (Array.isArray(v) || ArrayBuffer.isView(v)) && v.length >= 3 && isNum(+v[0]) && isNum(+v[1]) && isNum(+v[2]);
const validCam = (c) => c && vec3(c.position) && vec3(c.target) && isNum(c.fovY) && c.fovY > 0;

function extras(c) {
  const out = {};
  for (const k of Object.keys(c)) if (k !== 'position' && k !== 'target' && k !== 'fovY') out[k] = c[k];
  return out;
}

function toRad(c) {
  if (!validCam(c)) return null;
  return {
    ...extras(c),
    position: [+c.position[0], +c.position[1], +c.position[2]],
    target: [+c.target[0], +c.target[1], +c.target[2]],
    fovY: state.fovUnit === 'deg' ? (c.fovY * Math.PI) / 180 : c.fovY,
  };
}
function fromRad(c) {
  return {
    ...extras(c),
    position: c.position.slice(),
    target: c.target.slice(),
    fovY: state.fovUnit === 'deg' ? (c.fovY * 180) / Math.PI : c.fovY,
  };
}
const camKey = (c) => {
  if (!c) return '';
  try {
    return JSON.stringify([c.position, c.target, c.fovY, extras(c)]);
  } catch {
    return JSON.stringify([c.position, c.target, c.fovY]);
  }
};

function call(name, ...a) {
  const c = state.ctrl;
  if (!c || typeof c[name] !== 'function') return undefined;
  return c[name](...a);
}

function applySize() {
  const { w, h, dpr } = state.size;
  const c = state.ctrl;
  if (!c) return;
  if (typeof c.resize === 'function') {
    if (state.sizeMode === 'device') c.resize(Math.round(w * dpr), Math.round(h * dpr), 1);
    else c.resize(w, h, dpr);
    // Some engines read width and height as device pixels and multiply by dpr again.
    if (
      state.sizeMode === 'css' &&
      dpr > 1.01 &&
      state.canvas.width > w * dpr * dpr * 0.9 &&
      state.canvas.width > w * dpr * 1.2
    ) {
      state.sizeMode = 'device';
      c.resize(Math.round(w * dpr), Math.round(h * dpr), 1);
    }
  } else {
    state.canvas.width = Math.round(w * dpr);
    state.canvas.height = Math.round(h * dpr);
  }
  oweSettle(SETTLE);
}

const SETTLE = 16;
const HELPER_DELAY_MS = 120;

function oweSettle(n) {
  state.settleLeft = Math.max(state.settleLeft, n);
  state.owedAt = performance.now();
}

const hasSettleHelper = () => !state.settleBroken && typeof state.ctrl?.settle === 'function';

function stepSize(a, b) {
  const d = b - a;
  if (d >= 0) return d;
  const w = d + state.duration;
  return w >= 0 && w <= 0.25 ? w : -d;
}

const LENS_FIELDS = [
  'aperture',
  'fStop',
  'focalLength',
  'focalMm',
  'sensorHeight',
  'sensorHeightMm',
  'blades',
  'bladeRotation',
];

function freeCamFor(cam, t) {
  let authored = null;
  try {
    authored = call('getCamera', t);
  } catch {}
  const out = { position: cam.position, target: cam.target, fovY: cam.fovY };
  const fd = cam.focusDistance;
  if (authored && typeof authored === 'object') {
    for (const k of LENS_FIELDS) if (isNum(authored[k])) out[k] = authored[k];
    if (isNum(fd) && fd > 0) {
      if ('focusDist' in authored) out.focusDist = fd;
      if ('focusDistance' in authored || !('focusDist' in authored)) out.focusDistance = fd;
    }
  } else if (isNum(fd) && fd > 0) out.focusDistance = fd;
  return out;
}

const thenable = (r) => !!r && typeof r.then === 'function';

function settled() {
  state.pending = null;
  state.waitFrom = 0;
  if (state.lateSize) {
    state.lateSize = false;
    try {
      applySize();
    } catch (err) {
      post({ type: 'warn', message: 'resize failed: ' + (err && err.message) });
    }
  }
}

function renderNow(before, counted = false) {
  const c = state.ctrl;
  if (!c) return;
  const t0 = performance.now();
  const m = counted ? meter : null;
  let r;
  const v = views;
  const one = v ? () => v.frame(() => c.renderFrame(), state.time, state.cam) : () => c.renderFrame();
  try {
    r = thenable(before)
      ? Promise.resolve(before).then(() => (state.ctrl ? one() : undefined))
      : v
        ? one()
        : c.renderFrame();
  } catch (err) {
    if (m) m.end();
    post({ type: 'warn', message: 'renderFrame failed: ' + (err && err.message) });
    throw err;
  }
  state.frames++;
  const ms = performance.now() - t0;
  state.renderMs = state.renderMs ? state.renderMs * 0.9 + ms * 0.1 : ms;
  if (thenable(r)) {
    state.waitFrom = t0 || 0.001;
    state.pending = Promise.resolve(r)
      .catch((err) => post({ type: 'warn', message: 'renderFrame failed: ' + (err && err.message) }))
      .finally(() => {
        if (m) m.end();
        settled();
      });
  } else if (m) m.end();
  return r;
}

const shown = () => (views && views.canvas && views.canvas()) || state.canvas;

const api = {
  get ready() {
    return !!state.ctrl;
  },
  get duration() {
    return state.duration;
  },
  get fovUnit() {
    return state.fovUnit;
  },
  get busy() {
    return !!state.pending;
  },
  get waited() {
    return state.waitFrom ? performance.now() - state.waitFrom : 0;
  },
  get settling() {
    return state.settleLeft > 0;
  },
  rest() {
    if (state.film)
      try {
        call('rest');
      } catch {}
  },
  setFill(on) {
    if (state.film) call('setFill', on);
  },
  get blocked() {
    return state.film && !!state.ctrl?.blocked;
  },
  unblock() {
    if (state.film) call('unblock');
  },
  info() {
    return {
      duration: state.duration,
      fovUnit: state.fovUnit,
      loadMs: state.loadMs,
      sizeMode: state.sizeMode,
      hasCamera: typeof state.ctrl?.getCamera === 'function',
      ...(state.film ? { film: true } : {}),
      settleHelper: hasSettleHelper(),
      isolated: crossOriginIsolated,
    };
  },
  cameraAt(t) {
    try {
      return toRad(call('getCamera', t));
    } catch {
      return null;
    }
  },
  draw(t, cam) {
    if (!state.ctrl) return false;
    if (state.pending) return false;
    if (cam) cam = freeCamFor(cam, t);
    const key = camKey(cam);
    const moved = t !== state.time;
    const jumped = state.time === null || (moved && stepSize(state.time, t) > 0.25);
    const counted = !!meter && state.started;
    if (counted) meter.begin();
    const set = moved ? call('setTime', t) : undefined;
    let camChanged = false;
    if (key !== state.camKey) {
      call('setCamera', cam ? fromRad(cam) : null);
      state.camKey = key;
      state.cam = cam || null;
      camChanged = true;
    }
    state.time = t;
    renderNow(set, counted);
    if ((jumped || moved || camChanged) && !state.film) oweSettle(SETTLE);
    return true;
  },
  settle() {
    if (!state.ctrl || state.pending || state.settleLeft <= 0) return false;
    if (hasSettleHelper() && !(views && views.active)) {
      if (performance.now() - state.owedAt < HELPER_DELAY_MS) return false;
      const n = state.settleLeft;
      state.settleLeft = 0;
      let r;
      try {
        r = state.ctrl.settle(n);
      } catch (err) {
        state.settleBroken = true;
        state.settleLeft = n;
        post({ type: 'warn', message: 'settle failed, falling back to renderFrame: ' + (err && err.message) });
        return true;
      }
      state.helperCalls++;
      if (r && typeof r.then === 'function') {
        state.pending = r
          .catch((err) => {
            state.settleBroken = true;
            state.settleLeft = n;
            post({ type: 'warn', message: 'settle failed, falling back to renderFrame: ' + (err && err.message) });
          })
          .finally(settled);
      }
      return true;
    }
    renderNow();
    state.settleLeft--;
    return true;
  },
  resize(w, h, dpr) {
    const s = state.size;
    if (s.w === w && s.h === h && s.dpr === dpr && state.sized) return;
    state.size = { w: Math.max(1, w), h: Math.max(1, h), dpr: Math.max(0.25, dpr || 1) };
    state.sized = true;
    if (state.waitFrom) {
      state.lateSize = true;
      return;
    }
    applySize();
  },
  stats() {
    let s = {};
    try {
      s = call('stats') || {};
    } catch {}
    return { ...s, galleryRenderMs: state.renderMs, frames: state.frames, gallerySettleCalls: state.helperCalls };
  },
  snapshot(type = 'image/png', q) {
    try {
      if (!state.waitFrom) renderNow();
      return shown().toDataURL(type, q);
    } catch {
      return null;
    }
  },
  async snapshotAsync(type = 'image/png', q) {
    try {
      while (state.pending) await state.pending;
      const r = renderNow();
      // Read in the same task the frame was drawn in, before the browser clears the canvas.
      return thenable(r) ? await r.then(() => shown().toDataURL(type, q)) : shown().toDataURL(type, q);
    } catch {
      return null;
    }
  },
  canvasSize() {
    return [state.canvas.width, state.canvas.height];
  },
  get drawn() {
    return meter ? meter.drawn : 0;
  },
  meter(watching) {
    if (!meter) return null;
    meter.watch(watching);
    return { ...meter.read(), width: state.canvas.width, height: state.canvas.height };
  },
  views(slug) {
    if (!kept || !state.ctrl) return Promise.resolve(null);
    return (
      viewsLoad ||
      (viewsLoad = import('./views/core.js')
        .then((m) =>
          m.open({
            slug,
            keep: kept,
            win: window,
            ctrl: state.ctrl,
            mod,
            entry: entryUrl,
            canvas: state.canvas,
            duration: state.duration,
            get time() {
              return state.time;
            },
            get free() {
              return !!state.cam;
            },
            camera: (t) => state.cam || api.cameraAt(t === undefined ? state.time : t),
            idle: async () => {
              while (state.pending) await state.pending;
            },
            attach(v) {
              if (state.ctrl) views = v;
            },
            async redraw(n = 1) {
              for (let i = 0; i < n; i++) {
                while (state.pending) await state.pending;
                if (!state.ctrl) return;
                await renderNow();
              }
            },
            refresh(n = SETTLE) {
              oweSettle(n);
            },
            async nudge() {
              while (state.pending) await state.pending;
              const t = state.time,
                o = t > 0.5 ? t - 0.5 : t + 0.5;
              await call('setTime', o);
              await renderNow();
              while (state.pending) await state.pending;
              await renderNow(call('setTime', t));
            },
          }),
        )
        .then(
          (v) => {
            if (!state.ctrl) {
              try {
                v && v.dispose();
              } catch {}
              return null;
            }
            views = v;
            return v;
          },
          () => {
            views = null;
            viewsLoad = null;
            return null;
          },
        ))
    );
  },
  about(err) {
    return { ...about(err), lost: heavy && graphicsDead() };
  },
  dispose() {
    try {
      call('pause');
    } catch {}
    if (views) {
      try {
        views.dispose();
      } catch {}
      views = null;
    }
    const said = (err) => String((err && (err.stack || err.message)) || err || 'dispose() failed').slice(0, 600);
    let out = null;
    try {
      const r = call('dispose');
      if (thenable(r)) out = Promise.resolve(r).then(() => null, said);
    } catch (err) {
      out = said(err);
    }
    state.ctrl = null;
    if (meter) {
      meter.stop();
      meter = null;
    }
    if (kept) {
      kept.stop();
      kept = null;
    }
    return out;
  },
};

export async function boot(entry, more = {}) {
  state.film = more.film === true;
  const canvas = document.getElementById('gallery-canvas');
  state.canvas = canvas;
  if (!state.film) {
    watchGraphics();
    // Asked of the page that holds this frame, so that the address the engine sees stays as it was.
    let asked = false;
    try {
      asked = window.frameElement && window.frameElement.__meter;
    } catch {}
    if (asked) {
      try {
        if (window.frameElement.__views) kept = keepViews(window, params.get('api') === 'webgl2');
      } catch {
        kept = null;
      }
      try {
        meter = createMeter({ nested: kept && kept.nest });
      } catch {
        meter = null;
      }
    }
  }
  window.__gallery = api;
  const t0 = performance.now();
  try {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight);
    const dpr = Number(params.get('dpr')) || Math.min(2, devicePixelRatio || 1);
    state.size = { w, h, dpr };
    // Engines that size themselves from the canvas before mount see the real size.
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (/webgpu/i.test(params.get('api') || ''))
      noWebGpu = navigator.gpu
        ? Promise.resolve()
            .then(() => navigator.gpu.requestAdapter())
            .then(
              (a) => (a ? false : 'adapter'),
              () => 'adapter',
            )
        : Promise.resolve('webgpu');
    const src = new URL(entry, location.href);
    if (src.origin !== location.origin) throw new Error('The scene must be served by this site');
    entryUrl = src.href;
    mod = await import(src.href);
    const mount =
      mod.mount || (mod.default && mod.default.mount) || (typeof mod.default === 'function' ? mod.default : null);
    if (typeof mount !== 'function') throw new Error('scene.js does not export mount()');
    const opts = {
      autoplay: false,
      debug: false,
      capture: false,
      seed: Number(params.get('seed')) || 1,
      width: w,
      height: h,
      dpr,
      renderOnSet: false,
      ...more.options,
    };
    step = 'mount';
    const ctrl = await mount(canvas, opts);
    if (!ctrl || typeof ctrl.renderFrame !== 'function')
      throw new Error('mount() did not return a controller with renderFrame()');
    state.ctrl = ctrl;
    step = 'first';
    try {
      call('pause');
    } catch {}
    state.duration = isNum(ctrl.duration) && ctrl.duration > 0 ? ctrl.duration : Number(params.get('duration')) || 10;
    let probe = null;
    try {
      probe = call('getCamera', 0);
    } catch {}
    if (params.get('fov')) state.fovUnit = params.get('fov');
    else if (validCam(probe)) {
      let top = probe.fovY;
      if (top <= Math.PI) {
        for (let i = 1; i < 32; i++) {
          try {
            const c = call('getCamera', (state.duration * i) / 32);
            if (validCam(c)) top = Math.max(top, c.fovY);
          } catch {}
        }
      }
      state.fovUnit = top > Math.PI ? 'deg' : 'rad';
    }
    state.sized = true;
    applySize();
    call('setCamera', null);
    if (state.film) state.settleLeft = 0;
    const set = call('setTime', 0);
    state.time = 0;
    await renderNow(set);
    await renderNow();
    state.loadMs = performance.now() - t0;
    if (state.gaveUp) return;
    if (graphicsDead()) throw new Error('The graphics context was lost');
    state.started = true;
    post({ type: 'ready', info: api.info() });
  } catch (err) {
    fail(err);
  }
}

addEventListener('keydown', (e) =>
  post({ type: 'key', key: e.key, code: e.code, shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey }),
);
addEventListener('keyup', (e) => post({ type: 'key', up: true, key: e.key, code: e.code }));
