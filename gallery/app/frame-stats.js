import { h, fmtMs, byKeyboard } from './util.js';
import { menuOpen } from './ui.js';

const EVERY_MS = 500;
const SPAN_MS = 1000;
const KEPT = 60;
const OPEN_MS = 120,
  CLOSE_MS = 220;

const whole = (n) => Math.round(n).toLocaleString('en-US');
const short = (n) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2) + 'B'
    : n >= 1e7
      ? (n / 1e6).toFixed(1) + 'M'
      : n >= 1e6
        ? (n / 1e6).toFixed(2) + 'M'
        : n >= 1e5
          ? Math.round(n / 1e3) + 'K'
          : whole(n);
const MB = 1048576;
const bytes = (n) =>
  n >= 1000 * MB
    ? (n / (1024 * MB)).toFixed(2) + ' GB'
    : n >= MB
      ? Math.round(n / MB) + ' MB'
      : Math.max(1, Math.round(n / 1024)) + ' KB';
const rate = (f) => (f < 9.95 && f > 0 ? f.toFixed(1) : String(Math.round(f)));
const put = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};

const W = 240,
  H = 32;

function sparkline() {
  const el = h('div', {
    class: 'fs-spark',
    'aria-hidden': 'true',
    html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="fs-area"/><path class="fs-line"/></svg>`,
  });
  const [area, line] = el.querySelectorAll('path');
  return {
    el,
    draw(list, floor) {
      if (list.length < 2) {
        line.setAttribute('d', '');
        area.setAttribute('d', '');
        return;
      }
      const top = Math.max(floor, ...list) * 1.12;
      const step = W / (KEPT - 1),
        x0 = W - (list.length - 1) * step;
      const d = list
        .map((v, i) => `${i ? 'L' : 'M'}${(x0 + i * step).toFixed(1)} ${(H - 1 - (v / top) * (H - 2)).toFixed(1)}`)
        .join('');
      line.setAttribute('d', d);
      area.setAttribute('d', `${d}L${W} ${H}L${x0.toFixed(1)} ${H}Z`);
    },
  };
}

export class FrameStats {
  constructor(stage) {
    this.stage = stage;
    this.engine = null;
    this.api = null;
    this.open = false;
    this.pinned = false;
    this.timer = 0;
    this.hush = false;
    this.wanted = false;

    this.num = h('span', { class: 'fs-num' });
    this.unit = h('span', { class: 'fs-unit' }, 'FPS');
    this.btn = h(
      'button',
      {
        class: 'btn btn-ghost fs-count',
        type: 'button',
        hidden: true,
        'aria-expanded': 'false',
        'aria-controls': 'frame-stats',
        'aria-label': 'Frame stats',
      },
      this.num,
      this.unit,
    );

    this.rows = {};
    const row = (id, label, spark) => {
      const dt = h('dt', {}, label),
        dd = h('dd', {});
      const el = h('div', { class: 'fs-row' + (spark ? ' fs-lead' : ''), 'data-stat': id, hidden: true }, dt, dd);
      const r = (this.rows[id] = { el, dt, dd, spark: null });
      if (spark) {
        r.spark = sparkline();
        dd.append((r.val = h('span', {})), r.spark.el);
      }
      return el;
    };
    this.list = h(
      'dl',
      { class: 'fs-list' },
      row('fps', 'FPS', true),
      row('ms', 'Frame time'),
      row('tris', 'Triangles drawn'),
      row('draws', 'Draw calls'),
      row('pipes', 'Shader pipelines'),
      row('bytes', 'GPU memory (est.)', true),
      row('size', 'Resolution'),
      row('load', 'Load time'),
    );
    this.panel = h(
      'div',
      { class: 'fs-panel', id: 'frame-stats', role: 'group', 'aria-label': 'Frame stats', hidden: true },
      this.list,
    );
    this.el = h('div', { class: 'fs-anchor' }, this.panel);
    this.reset();
    this.bind();
  }

  bind() {
    const { btn, panel } = this;
    const inside = (t) => !!t && (btn.contains(t) || panel.contains(t));
    for (const el of [btn, panel]) {
      el.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(this.timer);
        if (this.open || this.hush || e.buttons || menuOpen()) return;
        this.timer = setTimeout(() => {
          if (!menuOpen()) this.show(true);
        }, OPEN_MS);
      });
      el.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (el === btn) this.hush = false;
        clearTimeout(this.timer);
        if (this.open && !this.pinned) this.timer = setTimeout(() => this.show(false), CLOSE_MS);
      });
    }
    btn.addEventListener('click', (e) => {
      if (e.detail && !byKeyboard()) btn.blur();
      if (this.pinned) {
        this.pin(false);
        this.hush = !!e.detail;
      } else this.pin(true);
    });
    panel.addEventListener('click', () => {
      if (!this.pinned) this.pin(true);
    });
    this.outside = (e) => {
      if (e.pointerType !== 'mouse' && this.pinned && !inside(e.target) && !e.target.closest?.('.menu, .btn-options'))
        this.pin(false);
    };
    document.addEventListener('pointerdown', this.outside, true);
  }

  reset() {
    this.marks = [];
    this.fps = null;
    this.fpsLog = [];
    this.memLog = [];
    this.seen = -1;
    this.lastAt = 0;
    this.since = performance.now();
    this.resting = false;
    this.movedAt = -1e9;
    this.counts = null;
    this.wasPlaying = undefined;
    this.extra = false;
  }

  sync() {
    const e = this.stage.engine;
    const live = !!e && e.ready && !e.failed && !e.filmed && !!e.meter(this.open && e === this.engine);
    if (live && e === this.engine && e.api === this.api) return;
    if (!live && !this.engine) return;
    const keep = this.pinned || this.wanted;
    clearTimeout(this.timer);
    this.hush = false;
    this.pinned = false;
    this.open = false;
    this.paintOpen();
    this.btn.hidden = true;
    this.engine = live ? e : null;
    this.api = live ? e.api : null;
    this.wanted = keep;
    this.reset();
    if (live && keep) {
      this.wanted = false;
      this.reveal();
      this.pin(true);
    }
  }

  stop() {
    this.wanted = false;
    this.pinned = false;
    this.sync();
    this.wanted = false;
  }

  get available() {
    return !!this.engine;
  }

  reveal() {
    if (!this.btn.hidden) return;
    this.paintCount();
    this.btn.hidden = false;
  }

  pin(on) {
    clearTimeout(this.timer);
    if (!this.engine) return;
    this.pinned = !!on;
    this.show(this.pinned);
  }

  toggle() {
    if (this.engine) {
      this.reveal();
      this.pin(!this.pinned);
    }
  }

  show(on) {
    clearTimeout(this.timer);
    if (!this.engine) on = false;
    const was = this.open;
    this.open = !!on;
    if (this.engine) {
      this.counts = this.engine.meter(this.open) || this.counts;
      if (this.open && !was) {
        const st = this.stage;
        if (!st.playing && !this.engine.api.busy) {
          this.engine.lastDraw = null;
          st.dirty = true;
          this.extra = true;
        }
        this.paintPanel();
        clearTimeout(this.soon);
        this.soon = setTimeout(() => this.refresh(), 150);
      }
    }
    this.paintOpen();
  }

  paintOpen() {
    this.btn.setAttribute('aria-expanded', String(this.open));
    this.btn.toggleAttribute('data-pinned', this.pinned);
    this.panel.toggleAttribute('data-pinned', this.pinned);
    this.panel.hidden = !this.open;
  }

  refresh() {
    if (!this.engine || !this.open) return;
    this.counts = this.engine.meter(true) || this.counts;
    this.paintPanel();
  }

  tick() {
    const e = this.engine;
    if (!e) return;
    const now = performance.now();
    const st = this.stage;
    const n = e.drawn;
    if (n !== this.seen) {
      if (this.seen >= 0) {
        if (this.extra) this.extra = false;
        else {
          this.marks.push(now, n);
          if (!st.playing && st.camMode === 'free') this.movedAt = now;
        }
      }
      this.seen = n;
    }
    const resting = !st.playing && now - this.movedAt > 700;
    if (resting !== this.resting || this.wasPlaying !== st.playing) {
      if (this.wasPlaying !== undefined) {
        this.marks = [];
        this.since = now;
        this.fps = null;
        this.extra = false;
      }
      this.resting = resting;
      this.wasPlaying = st.playing;
      this.lastAt = now;
      if (resting) {
        this.reveal();
        this.paint();
      }
      return;
    }
    if (now - this.lastAt < EVERY_MS) return;
    this.lastAt = now;
    if (!resting) {
      this.measure(now);
      if (this.fps !== null) {
        this.fpsLog.push(this.fps);
        if (this.fpsLog.length > KEPT) this.fpsLog.shift();
      }
    }
    this.counts = e.meter(this.open) || this.counts;
    if (this.counts && this.counts.bytes && !resting) {
      this.memLog.push(this.counts.bytes);
      if (this.memLog.length > KEPT) this.memLog.shift();
    }
    if (this.fps !== null || resting) this.reveal();
    this.paint();
  }

  measure(now) {
    const m = this.marks;
    let i = 0;
    while (i + 4 < m.length && now - m[i + 2] >= SPAN_MS) i += 2;
    if (i) m.splice(0, i);
    const k = m.length;
    if (k < 4) {
      if (now - this.since >= 2000) this.fps = k ? 1000 / (now - this.since) : 0;
      return;
    }
    const t0 = m[0],
      t1 = m[k - 2],
      frames = m[k - 1] - m[1];
    let span = t1 - t0;
    const late = now - t1;
    if (late > Math.max(250, (3 * span) / frames)) span += late;
    if (span > 0) this.fps = (frames * 1000) / span;
  }

  paint() {
    if (!this.btn.hidden) this.paintCount();
    if (this.open) this.paintPanel();
  }

  paintCount() {
    const rest = this.resting;
    if (!rest && this.fps === null && !this.btn.hidden && this.num.textContent && !this.unit.hidden) return;
    put(this.num, rest ? 'Paused' : this.fps === null ? '–' : rate(this.fps));
    this.unit.hidden = rest;
    const label = rest
      ? 'Paused, frame stats'
      : this.fps === null
        ? 'Frame stats'
        : `${rate(this.fps)} FPS, frame stats`;
    if (this.btn.getAttribute('aria-label') !== label) this.btn.setAttribute('aria-label', label);
  }

  set(id, text) {
    const r = this.rows[id];
    const off = text == null;
    if (r.el.hidden !== off) r.el.hidden = off;
    if (!off) put(r.val || r.dd, text);
  }

  paintPanel() {
    const c = this.counts || {},
      e = this.engine;
    const f = this.resting ? null : this.fps;
    this.set('fps', this.resting ? 'Paused' : f === null ? '–' : rate(f));
    this.rows.fps.spark.draw(this.fpsLog, 60);
    this.set('ms', f > 0 ? (1000 / f).toFixed(f < 10 ? 0 : 1) + ' ms' : '–');
    this.set('tris', c.tris > 0 ? short(c.tris) : null);
    this.set('draws', c.draws > 0 ? whole(c.draws) : null);
    put(this.rows.pipes.dt, c.api === 'webgl2' ? 'Shader programs' : 'Shader pipelines');
    this.set('pipes', c.pipes > 0 ? whole(c.pipes) : null);
    this.set('bytes', c.bytes > 0 ? bytes(c.bytes) : null);
    if (c.bytes > 0) this.rows.bytes.spark.draw(this.memLog, 1);
    this.set('size', c.width > 1 && c.height > 1 ? `${c.width} × ${c.height}` : null);
    this.set('load', e && e.loadMs > 0 ? fmtMs(e.loadMs) : null);
  }
}
