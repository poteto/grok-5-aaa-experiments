import { h, clamp, VelocityTracker, reducedMotion } from './util.js';
import { EngineFrame } from './engine.js';
import { FreeCamera, lerpCam } from './camera.js';

const QUALITY = { auto: 0, high: 1, medium: 0.75, low: 0.5 };
const HOLD_MS = 250,
  TELL_MS = 600;
const LIGHTER = 0.5;
const CRAWL = 4;
const ease = (t) => 1 - Math.pow(1 - t, 3);

export class Stage {
  constructor(root, { onChange, onStatus } = {}) {
    this.root = root;
    this.onChange = onChange || (() => {});
    this.onStatus = onStatus || (() => {});
    this.layers = h('div', { class: 'layers' });
    this.input = h('div', { class: 'stage-input' });
    root.append(this.layers, this.input);

    this.zoom = { s: 1, x: 0, y: 0 };
    this.time = 0;
    this.playing = true;
    this.speed = 1;
    this.loop = true;
    this.camMode = 'path';
    this.free = new FreeCamera();
    this.freeInit = false;
    this.camBlend = null;
    this.freeOut = null;
    this.quality = 'auto';
    this.autoScale = 1;
    this.frameEma = 16.7;
    this.slowFor = 0;
    this.fastFor = 0;
    this.crawl = 0;
    this.lastNow = 0;
    this.dirty = true;
    this.engine = null;
    this.owed = 0;
    this.held = false;
    this.heldMs = 0;
    this.waiting = false;

    this.bindInput();
    new ResizeObserver(() => this.layout()).observe(root);
    this.tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this.tick);
    document.addEventListener('visibilitychange', () => {
      this.lastNow = 0;
    });
  }

  setScene(scene, { film = false } = {}) {
    this.clear();
    const e = new EngineFrame(scene, {
      film,
      onReady: () => this.engineReady(),
      onError: (eng, msg) => this.engineError(eng, msg),
      onFallback: () => {
        this.root.removeAttribute('data-ready');
        this.resetCamera();
        this.onChange('camera');
        this.emitStatus();
        this.onChange('film');
      },
      onKey: (m) => this.onKeyFromFrame && this.onKeyFromFrame(m),
      onRetry: (eng) => {
        if (eng.heavy) {
          const s = eng.size;
          eng.lighter = Math.min(eng.scene.maxPixels, s ? s.w * s.h * s.dpr * s.dpr : Infinity) * LIGHTER;
          this.autoScale = 1;
          this.slowFor = this.fastFor = this.crawl = 0;
          this.frameEma = 16.7;
          this.root.removeAttribute('data-ready');
          eng.dpr = this.dpr();
          this.layout();
        }
        this.emitStatus();
        this.onChange('retry');
      },
    });
    this.engine = e;
    e.setFill(this.frameMode === 'fill');
    this.layers.append(e.el);
    this.layout();
    e.load(this.dpr());
    this.dirty = true;
    this.emitStatus();
  }

  clear() {
    if (this.engine) this.engine.dispose();
    this.engine = null;
    this.root.removeAttribute('data-ready');
    this.held = false;
    this.owed = 0;
    this.waiting = false;
    this.crawl = 0;
    this.slowFor = this.fastFor = 0;
    this.frameEma = 16.7;
    this.free.keys.clear();
    this.free.dragging = false;
    this.paintZoom();
  }

  get duration() {
    const e = this.engine;
    return Math.max(0.001, (e && e.duration) || 10);
  }

  get loading() {
    const e = this.engine;
    return !!e && !e.ready && !e.failed;
  }
  get filmed() {
    return !!this.engine && this.engine.filmed;
  }

  engineReady() {
    this.dirty = true;
    this.layout();
    this.root.setAttribute('data-ready', '');
    if (this.time >= this.duration) this.time = this.duration - 1e-4;
    if (this.camMode === 'free' && !this.freeInit) {
      this.enterFree(true);
      if (!this.freeInit) {
        this.resetCamera();
        this.onChange('camera');
      }
    }
    this.emitStatus();
    this.onChange('ready');
  }

  engineError(eng, msg) {
    console.warn('engine error', eng.scene.slug, msg);
    this.emitStatus();
    this.onChange('error');
  }

  emitStatus() {
    const e = this.engine;
    this.onStatus(e ? { ready: e.ready, failed: e.failed } : null);
  }

  dpr() {
    const base = Math.min(2, devicePixelRatio || 1);
    const q = this.quality === 'auto' ? this.autoScale : QUALITY[this.quality] || 1;
    return Math.max(0.35, +(this.capped(base) * q).toFixed(3));
  }

  capped(base) {
    const e = this.engine;
    if (!e || !e.heavy || e.filmed) return base;
    const limit = e.lighter || (this.quality === 'high' ? 0 : e.scene.maxPixels);
    if (!limit) return base;
    const area = this.root.clientWidth * this.root.clientHeight;
    return area > 0 ? Math.min(base, Math.floor(Math.sqrt(limit / area) * 1000) / 1000) : base;
  }

  setFrame(f) {
    this.frameMode = f === 'fill' ? 'fill' : '16:9';
    const wrap = this.root.parentElement;
    if (wrap) wrap.dataset.frame = this.frameMode;
    if (this.engine) this.engine.setFill(this.frameMode === 'fill');
    if (wrap && wrap.parentElement) wrap.parentElement.toggleAttribute('data-room', this.frameMode === '16:9');
    this.layout();
  }

  layout() {
    const W = this.root.clientWidth,
      H = this.root.clientHeight;
    if (this.engine && W && H) this.engine.resize(W, H, this.dpr());
    this.paintZoom();
    this.dirty = true;
  }

  paintZoom() {
    const { s, x, y } = this.zoom;
    if (this.engine) this.engine.frame.style.transform = s === 1 ? '' : `translate3d(${x}px,${y}px,0) scale(${s})`;
    this.root.toggleAttribute('data-zoomed', s > 1.001);
  }

  setZoom(s, cx, cy) {
    const W = this.root.clientWidth,
      H = this.root.clientHeight;
    s = clamp(s, 1, 8);
    if (s === 1) {
      this.zoom = { s: 1, x: 0, y: 0 };
      this.paintZoom();
      this.onChange('zoom');
      return;
    }
    const px = cx ?? W / 2,
      py = cy ?? H / 2;
    const k = s / this.zoom.s;
    let x = px - (px - this.zoom.x) * k;
    let y = py - (py - this.zoom.y) * k;
    x = clamp(x, W - W * s, 0);
    y = clamp(y, H - H * s, 0);
    this.zoom = { s, x, y };
    this.paintZoom();
    this.onChange('zoom');
  }

  get drawTime() {
    return Math.min(this.time, this.duration - 1e-4);
  }

  authoredCam() {
    const e = this.engine;
    return e && e.ready ? e.cameraAt(this.drawTime) : null;
  }

  stopGlide() {
    this.camBlend = null;
    this.freeOut = null;
  }

  resetCamera() {
    this.camMode = 'path';
    this.freeInit = false;
    this.free.keys.clear();
    this.free.dragging = false;
    this.stopGlide();
    this.dirty = true;
  }

  enterFree(force) {
    if (this.camMode === 'free' && !force) return;
    const c = this.authoredCam();
    if (!c) {
      this.camMode = 'free';
      this.freeInit = false;
      return;
    }
    this.free.setFrom(c);
    this.freeInit = true;
    this.camMode = 'free';
    this.stopGlide();
    this.dirty = true;
    this.onChange('camera');
  }

  setCamMode(m) {
    if (m === 'free') {
      if (this.filmed) return;
      this.enterFree();
      if (!this.freeInit && !this.loading) this.resetCamera();
      this.onChange('camera');
      return;
    }
    if (this.camMode === 'free' && this.freeInit && !reducedMotion()) {
      this.camBlend = { from: this.freeOut || this.free.camera, t: 0 };
      this.camMode = 'blend';
    } else if (this.camMode !== 'blend') {
      this.camMode = 'path';
      this.stopGlide();
    }
    this.free.keys.clear();
    this.free.dragging = false;
    this.dirty = true;
    this.onChange('camera');
  }

  get camModeShown() {
    return this.camMode === 'free' ? 'free' : 'path';
  }

  resetFree() {
    const c = this.authoredCam();
    if (!c || this.camMode !== 'free') return;
    if (reducedMotion()) {
      this.free.setFrom(c);
      this.dirty = true;
      return;
    }
    this.camBlend = { from: this.freeOut || this.free.camera, t: 0, reset: true };
    this.dirty = true;
  }

  setPlaying(p) {
    this.playing = !!p;
    if (!p && this.engine) this.engine.rest();
    if (p && this.engine && this.engine.api && this.engine.api.blocked) this.engine.api.unblock();
    if (p && !this.loop && this.time >= this.duration - 1e-3) this.seek(0);
    this.lastNow = 0;
    this.onChange('play');
  }

  seek(t) {
    const d = this.duration;
    this.time = clamp(Number(t) || 0, 0, d);
    if (this.time >= d) this.time = d - 1e-4;
    this.dirty = true;
    this.onChange('time');
  }

  step(frames) {
    this.setPlaying(false);
    const d = this.duration;
    let t = this.time + frames / 60;
    if (t < 0) t += d;
    if (t >= d) t -= d;
    this.seek(t);
  }

  setSpeed(s) {
    this.speed = s;
    this.onChange('speed');
  }

  setQuality(q) {
    if (!(q in QUALITY)) return;
    this.quality = q;
    if (q === 'auto') this.autoScale = 1;
    else if (this.engine && this.engine.ready) this.engine.lighter = 0;
    this.slowFor = this.fastFor = 0;
    this.layout();
    this.onChange('quality');
  }

  adapt(dtMs) {
    if (this.quality !== 'auto' || !this.playing || this.filmed) return;
    this.frameEma = this.frameEma * 0.92 + dtMs * 0.08;
    if (this.frameEma > 24) {
      this.slowFor += dtMs;
      this.fastFor = 0;
    } else if (this.frameEma < 18) {
      this.fastFor += dtMs;
      this.slowFor = 0;
    } else {
      this.slowFor = this.fastFor = 0;
    }
    if (this.slowFor > 1500 && this.autoScale > 0.5) {
      this.autoScale = Math.max(0.5, +(this.autoScale - 0.15).toFixed(2));
      this.slowFor = 0;
      this.frameEma = 16.7;
      this.layout();
      this.onChange('quality');
    } else if (this.fastFor > 6000 && this.autoScale < 1 && !(this.engine && this.engine.lighter)) {
      this.autoScale = Math.min(1, +(this.autoScale + 0.1).toFixed(2));
      this.fastFor = 0;
      this.layout();
      this.onChange('quality');
    }
  }

  watchWaits(dtMs) {
    const e = this.engine;
    const w = e ? e.waited : 0;
    const held = w > HOLD_MS;
    if (held) this.heldMs += this.held ? dtMs : w;
    else if (this.held) this.owed = 0;
    const resumed = this.held && !held;
    this.held = held;
    const tell = w > TELL_MS && !this.loading;
    if (tell !== this.waiting) {
      this.waiting = tell;
      this.onChange('wait');
    }
    return held || resumed;
  }

  tick(now) {
    this.raf = requestAnimationFrame(this.tick);
    if (document.hidden || !this.engine) {
      this.lastNow = 0;
      return;
    }
    const dtMs = this.lastNow ? now - this.lastNow : 16.7;
    this.lastNow = now;
    const dt = Math.min(0.1, dtMs / 1000);
    const held = this.watchWaits(dtMs);
    const eng = this.engine;
    if (!held && eng.ready && !eng.failed) {
      this.owed += dtMs;
      const busy = this.playing && eng.api?.busy;
      const ms = this.owed;
      if (!busy) this.owed = 0;
      if (!busy && ms < 250) {
        this.crawl = 0;
        this.adapt(ms);
      } else if (!busy && this.playing && ++this.crawl >= CRAWL) {
        this.frameEma = Math.max(this.frameEma, 100);
        this.adapt(Math.min(ms, 1600));
      }
      if (this.playing && eng.api && eng.api.blocked) this.setPlaying(false);
      if (this.playing) {
        const d = this.duration;
        this.time += dt * this.speed;
        if (this.time >= d) {
          if (this.loop) this.time %= d;
          else {
            this.time = d - 1e-4;
            this.setPlaying(false);
          }
        }
        this.dirty = true;
      }
    }

    if (this.camMode === 'free' && this.freeInit) {
      if (this.free.update(dt)) this.dirty = true;
      if (this.camBlend && this.camBlend.reset) {
        this.camBlend.t = Math.min(1, this.camBlend.t + dt / 0.45);
        const target = this.authoredCam();
        if (target) {
          this.freeOut = lerpCam(this.camBlend.from, target, ease(this.camBlend.t));
          if (this.camBlend.t >= 1) {
            this.free.setFrom(target);
            this.stopGlide();
          }
        } else this.stopGlide();
        this.dirty = true;
      }
    } else if (this.camMode === 'blend' && this.camBlend) {
      this.camBlend.t = Math.min(1, this.camBlend.t + dt / 0.5);
      const target = this.authoredCam();
      if (!target || this.camBlend.t >= 1) {
        this.camMode = 'path';
        this.stopGlide();
      } else this.freeOut = lerpCam(this.camBlend.from, target, ease(this.camBlend.t));
      this.dirty = true;
    }

    if (this.dirty) this.render();
    else if (!this.playing && eng.ready && eng.api && eng.api.settling) eng.api.settle();
    this.onFrame && this.onFrame();
  }

  render() {
    const e = this.engine;
    if (!e || !e.ready || e.failed) return;
    let cam = null;
    if (this.camMode === 'blend') cam = this.freeOut;
    else if (this.camMode === 'free' && this.freeInit) cam = this.freeOut || this.free.camera;
    if (e.draw(this.drawTime, cam)) this.dirty = false;
  }

  bindInput() {
    const el = this.input;
    const vt = new VelocityTracker();
    let drag = null;
    const pointers = new Map();
    const local = (e) => {
      const r = this.root.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onDown = (e) => {
      if (e.button === 2 || e.button === 1) e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && this.camMode === 'free') {
        const [p1, p2] = [...pointers.values()];
        drag = { kind: 'pinch', d: Math.hypot(p1.x - p2.x, p1.y - p2.y), cx: (p1.x + p2.x) / 2, cy: (p1.y + p2.y) / 2 };
        return;
      }
      if (drag) return;
      vt.reset();
      vt.add(e.clientX, e.clientY);

      if (this.camMode === 'free') {
        const pan = e.button === 2 || e.button === 1 || e.shiftKey;
        drag = { kind: pan ? 'pan' : 'orbit', x: e.clientX, y: e.clientY, id: e.pointerId };
        this.free.dragging = true;
        this.free.vel.yaw = this.free.vel.pitch = 0;
        this.stopGlide();
        this.root.setAttribute('data-dragging', '');
        return;
      }
      if (this.zoom.s > 1)
        drag = { kind: 'zoompan', x: e.clientX, y: e.clientY, zx: this.zoom.x, zy: this.zoom.y, id: e.pointerId };
    };

    const onMove = (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!drag) return;
      if (drag.kind === 'pinch' && pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        const cx = (p1.x + p2.x) / 2,
          cy = (p1.y + p2.y) / 2;
        this.free.dolly(Math.log(drag.d / Math.max(1, d)));
        this.free.pan(cx - drag.cx, cy - drag.cy, this.root.clientHeight);
        drag.d = d;
        drag.cx = cx;
        drag.cy = cy;
        this.dirty = true;
        return;
      }
      if (e.pointerId !== drag.id) return;
      vt.add(e.clientX, e.clientY);
      if (drag.kind === 'zoompan') {
        const W = this.root.clientWidth,
          H = this.root.clientHeight,
          s = this.zoom.s;
        this.zoom.x = clamp(drag.zx + e.clientX - drag.x, W - W * s, 0);
        this.zoom.y = clamp(drag.zy + e.clientY - drag.y, H - H * s, 0);
        this.paintZoom();
        return;
      }
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.kind === 'orbit') this.free.orbit(dx, dy);
      else this.free.pan(dx, dy, this.root.clientHeight);
      this.dirty = true;
    };

    const onUp = (e) => {
      pointers.delete(e.pointerId);
      if (!drag) return;
      if (drag.kind === 'pinch') {
        if (pointers.size < 2) {
          drag = null;
          this.free.dragging = false;
          this.root.removeAttribute('data-dragging');
        }
        return;
      }
      if (e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      this.root.removeAttribute('data-dragging');
      this.free.dragging = false;
      if (d.kind === 'orbit' && !reducedMotion() && performance.now() - (vt.s[vt.s.length - 1] || { t: 0 }).t < 80) {
        const v = vt.velocity;
        this.free.vel.yaw = -v.x * this.free.orbitRate * 0.6;
        this.free.vel.pitch = v.y * this.free.orbitRate * 0.6;
      }
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, onUp);
    el.addEventListener('contextmenu', (e) => {
      if (this.camMode === 'free') e.preventDefault();
    });

    el.addEventListener(
      'wheel',
      (e) => {
        if (this.camMode === 'free') {
          e.preventDefault();
          const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
          this.free.dolly(dy * (e.ctrlKey ? 0.01 : 0.0015));
          this.stopGlide();
          this.dirty = true;
          return;
        }
        if (e.ctrlKey || e.metaKey || this.zoom.s > 1) {
          e.preventDefault();
          const p = local(e);
          if (e.ctrlKey || e.metaKey) this.setZoom(this.zoom.s * Math.exp(-e.deltaY * 0.01), p.x, p.y);
          else {
            const W = this.root.clientWidth,
              H = this.root.clientHeight,
              s = this.zoom.s;
            this.zoom.x = clamp(this.zoom.x - e.deltaX, W - W * s, 0);
            this.zoom.y = clamp(this.zoom.y - e.deltaY, H - H * s, 0);
            this.paintZoom();
          }
        }
      },
      { passive: false },
    );

    el.addEventListener('dblclick', () => {
      if (this.zoom.s > 1) this.setZoom(1);
      else if (this.camMode === 'free') this.resetFree();
    });
  }

  keyDown(e) {
    if (this.camMode !== 'free') return false;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      this.free.keys.add(e.code);
      this.stopGlide();
      return true;
    }
    return false;
  }
  keyUp(e) {
    this.free.keys.delete(e.code);
  }
  clearKeys() {
    this.free.keys.clear();
  }

  async snapshotAsync() {
    const e = this.engine;
    if (!e || !e.ready || e.failed) return null;
    e.lastDraw = null;
    this.render();
    return e.snapshotAsync();
  }
}
