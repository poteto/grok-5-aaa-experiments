import { failure } from './failure.js';
import { joinWarm, endWarm } from './warm.js';
import { missing, missingNow } from './support.js';
import { rootUrl } from './util.js';

const START_MS = 300000,
  START_MAX_MS = 900000;
const RETRY_MS = 1000;
const EARLY_MS = 20000;

const SKIPPED = {
  webgpu: 'WebGPU is not available in this browser',
  adapter: 'No WebGPU adapter is available',
  webgl2: 'WebGL2 is not available in this browser',
};

const filmPage = (scene, fill) =>
  `${new URL('./film/', import.meta.url).href}?${new URLSearchParams({ src: scene.film, len: scene.filmLength || '', ...(fill ? { fill: 1 } : {}) })}`;

export class EngineFrame {
  constructor(scene, { onReady, onError, onKey, onFallback, onRetry, film } = {}) {
    this.onFallback = onFallback;
    this.onRetry = onRetry;
    this.heavy = scene.maxPixels > 0;
    this.scene = scene;
    this.ready = false;
    this.failed = false;
    this.api = null;
    this.el = document.createElement('div');
    this.el.className = 'layer';
    this.filmed = !!film;
    this.fellBack = null;
    this.retried = null;
    this.frame = this.makeFrame();
    this.el.append(this.frame);
    this.onReady = onReady;
    this.onError = onError;
    this.onKey = onKey;
    this.lastDraw = null;
    this.size = null;
    this.onMessage = (e) => {
      if (!e.source || e.source !== this.frame.contentWindow || !e.data || !e.data.__gallery) return;
      const m = e.data;
      if (m.type === 'ready') this.handleReady();
      else if (m.type === 'error') this.engineFailed(m);
      else if (m.type === 'key' && this.onKey) this.onKey(m);
      else if (m.type === 'warn') console.warn(`[${scene.slug}]`, m.message);
    };
    addEventListener('message', this.onMessage);
    this.checked = false;
    if (!this.filmed && this.mayFallBack()) {
      const code = missingNow(scene);
      if (code && code !== 'adapter') this.skip(code);
    }
    this.arm();
  }

  mayFallBack() {
    return !!this.scene.film && !window.__noFilmFallback;
  }

  skip(code) {
    this.fellBack = { ...this.explain({ message: SKIPPED[code], code }), skipped: true };
    this.filmed = true;
    this.checked = true;
  }

  makeFrame() {
    const f = document.createElement('iframe');
    f.className = 'layer-frame';
    f.title = this.scene.name || this.scene.slug || '';
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.setAttribute('scrolling', 'no');
    f.__meter = true;
    f.__views = true;
    return f;
  }

  engineFailed(m) {
    if (this.failed || this.disposed) return;
    if (this.filmed) {
      this.code = m.code;
      this.handleError(m.message);
      return;
    }
    const why = this.explain(m);
    const lighter =
      this.heavy &&
      !m.code &&
      !why.compile &&
      !window.__noFilmFallback &&
      (!this.ready || performance.now() - this.readyAt < EARLY_MS);
    if (!this.retried && ((m.lost && !this.ready) || lighter)) {
      this.retry(m.message, why);
      return;
    }
    this.code = m.code;
    this.handleError(m.message, why);
  }

  explain(m) {
    const now = performance.now();
    return failure(this.scene, m, {
      ms: now - ((this.ready ? this.readyAt : this.startedAt) || now),
      running: this.ready,
      size: this.size,
      dpr: this.dpr,
    });
  }

  retry(message, why) {
    console.warn(
      `[${this.scene.slug}] ${why && !why.lost ? 'failed' : 'lost its graphics context while starting'}, trying again:`,
      message,
    );
    this.retried = { message, why };
    endWarm(this.scene, true, true);
    if (this.heavy) {
      this.free();
      this.api = null;
      this.ready = false;
      this.lastDraw = null;
      this.el.removeAttribute('data-ready');
      this.lighter = true;
      if (this.onRetry) this.onRetry(this);
    } else if (this.onRetry) this.onRetry(this);
    const f = this.makeFrame();
    f.style.cssText = this.frame.style.cssText;
    this.frame.replaceWith(f);
    this.frame = f;
    this.arm();
    this.again = setTimeout(() => {
      if (!this.disposed && !this.failed) this.load(this.dpr);
    }, RETRY_MS);
  }

  arm() {
    clearTimeout(this.timeout);
    const expire = () => {
      if (this.ready) return;
      const message = this.filmed ? 'The recording took too long to load.' : 'The engine took too long to start.';
      this.handleError(message, this.filmed ? null : this.explain({ message, about: { step: 'timeout' } }));
    };
    this.timeout = setTimeout(expire, Math.min(START_MAX_MS, Math.max(START_MS, 3 * (this.scene.loadMs || 0))));
  }

  load(dpr) {
    this.dpr = dpr;
    const s = this.scene;
    if (this.filmed) {
      this.startedAt = performance.now();
      this.frame.src = filmPage(s, this.fill);
      return;
    }
    if (!this.checked) {
      this.checked = true;
      if (this.mayFallBack()) {
        this.startedAt = performance.now();
        missing(s).then((code) => {
          if (this.disposed || this.failed || this.filmed) return;
          if (!code) {
            this.load(this.dpr);
            return;
          }
          this.skip(code);
          endWarm(s, false);
          this.load(this.dpr);
          this.onFallback && this.onFallback(this);
        });
        return;
      }
    }
    const u = new URL(rootUrl(s.frame));
    u.searchParams.set('dpr', String(dpr));
    u.searchParams.set('seed', '1');
    if (s.api) u.searchParams.set('api', s.api);
    if (s.duration) u.searchParams.set('duration', String(s.duration));
    if (s.fovUnit) u.searchParams.set('fov', s.fovUnit);
    u.searchParams.set('scan', '1');
    if (this.heavy) u.searchParams.set('heavy', '1');
    this.startedAt = performance.now();
    if (!this.retried) joinWarm(s);
    const f = this.frame;
    f.addEventListener('load', () => {
      let host = null;
      try {
        host = f.contentWindow.__gallery;
      } catch {}
      if (!host && f.src && !this.filmed)
        setTimeout(() => {
          if (f !== this.frame || this.ready || this.filmed || this.failed) return;
          this.code = 'download';
          this.handleError('The scene could not be loaded.');
        }, 500);
    });
    f.src = u.href;
  }

  get waited() {
    return this.api && !this.failed ? this.api.waited || 0 : 0;
  }

  handleReady() {
    if (this.ready || this.failed || this.disposed) return;
    clearTimeout(this.timeout);
    this.api = this.frame.contentWindow.__gallery;
    this.ready = true;
    this.readyAt = performance.now();
    this.loadMs = this.readyAt - this.startedAt;
    endWarm(this.scene, !this.filmed);
    if (this.size) this.api.resize(this.size.w, this.size.h, this.size.dpr);
    if (this.filmed && this.api.setFill) this.api.setFill(!!this.fill);
    this.el.setAttribute('data-ready', '');
    this.onReady && this.onReady(this);
  }

  free() {
    try {
      if (this.api) this.closing = this.api.dispose();
    } catch {}
  }

  handleError(message, why) {
    if (this.failed || this.disposed) return;
    clearTimeout(this.again);
    endWarm(this.scene, true, why?.lost || why?.compile);
    if (!this.filmed) why ||= this.explain({ message, code: this.code });
    if (!this.filmed && this.mayFallBack()) {
      console.warn(`[${this.scene.slug}] engine failed, playing its recording:`, message);
      this.fellBack = { ...why, code: this.code, first: this.retried && this.retried.why };
      this.code = undefined;
      this.free();
      this.filmed = true;
      this.api = null;
      this.ready = false;
      this.lastDraw = null;
      this.el.removeAttribute('data-ready');
      const f = this.makeFrame();
      f.style.cssText = this.frame.style.cssText;
      this.frame.replaceWith(f);
      this.frame = f;
      this.arm();
      this.load(this.dpr);
      this.onFallback && this.onFallback(this);
      return;
    }
    clearTimeout(this.timeout);
    this.failed = true;
    this.message = message;
    this.why = why ? { ...why, code: this.code, first: this.retried && this.retried.why } : null;
    this.el.setAttribute('data-failed', '');
    this.onError && this.onError(this, message);
  }

  get duration() {
    return (this.api && this.api.duration) || (this.filmed && this.scene.filmLength) || this.scene.duration || 10;
  }

  rest() {
    if (this.filmed && this.api && this.api.rest) {
      try {
        this.api.rest();
      } catch {}
    }
  }

  resize(w, h, dpr) {
    const s = this.size;
    if (s && s.w === w && s.h === h && s.dpr === dpr) return;
    this.size = { w, h, dpr };
    if (this.api) {
      this.api.resize(w, h, dpr);
      this.lastDraw = null;
    }
  }

  setFill(on) {
    this.fill = on;
    if (this.filmed && this.api && this.api.setFill) this.api.setFill(on);
  }

  cameraAt(t) {
    return this.api && !this.filmed ? this.api.cameraAt(t) : null;
  }

  draw(t, cam, force) {
    if (!this.api || this.failed) return false;
    const key = cam ? JSON.stringify(cam) : '';
    const l = this.lastDraw;
    if (!force && l && l.t === t && l.key === key) return true;
    let ok = false;
    try {
      ok = this.api.draw(t, cam);
    } catch (err) {
      let about = {};
      try {
        about = (this.api.about && this.api.about(err)) || {};
      } catch {}
      this.engineFailed({
        message: err.message || String(err),
        stack: err.stack ? String(err.stack).slice(0, 2000) : '',
        lost: !!about.lost,
        about,
      });
      return false;
    }
    if (ok) {
      this.lastDraw = { t, key };
      this.lastCam = cam;
    }
    return ok;
  }

  stats() {
    try {
      return this.api ? this.api.stats() : null;
    } catch {
      return null;
    }
  }

  get drawn() {
    return this.api && !this.filmed ? this.api.drawn || 0 : 0;
  }
  meter(watching) {
    try {
      return this.api && !this.filmed && this.api.meter ? this.api.meter(watching) : null;
    } catch {
      return null;
    }
  }

  async snapshotAsync() {
    if (!this.api) return null;
    try {
      const l = this.lastDraw;
      if (l) this.api.draw(l.t, this.lastCam || null);
      return await this.api.snapshotAsync('image/png');
    } catch {
      return null;
    }
  }

  dispose() {
    this.disposed = true;
    endWarm(this.scene, false);
    clearTimeout(this.timeout);
    clearTimeout(this.again);
    removeEventListener('message', this.onMessage);
    this.free();
    this.api = null;
    this.frame.src = 'about:blank';
    this.el.remove();
  }
}
