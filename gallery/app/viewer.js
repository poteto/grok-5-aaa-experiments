import { sceneTitle } from './title.js';
import {
  h,
  clamp,
  fmtTime,
  fmtLengthWords,
  apiName,
  Spring,
  Animator,
  VelocityTracker,
  project,
  rubberband,
  reducedMotion,
  finePointer,
  byKeyboard,
  recall,
  keep,
  creditLink,
} from './util.js';
import { sceneLink } from './route.js';
import { icon } from './icons.js';
import { Stage } from './stage.js';
import { MADE } from './making.js';
import { CreditBadge } from './credit-badge.js';
import { FrameStats } from './frame-stats.js';
import { ViewMenu } from './view-menu.js';
import { menu, segmented, toast, clearToast, closeMenu, menuOpen } from './ui.js';
import { explain, details } from './failure.js';
import { forgetAdapter } from './support.js';

const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
const SLOW_MS = 5000;
const NOTICE_MS = 9000;

const madeOf = (slug) => (Object.hasOwn(MADE, slug) ? MADE[slug] : null);
const wide = () => matchMedia('(min-width: 1100px)').matches;
const fullScreenEl = () => {
  try {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  } catch {
    return null;
  }
};
const canFullScreen = (el) => {
  try {
    return (
      !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
      !!(el.requestFullscreen || el.webkitRequestFullscreen)
    );
  } catch {
    return false;
  }
};
const attempt = (fn) => {
  try {
    const r = fn();
    if (r && r.catch) r.catch(() => {});
  } catch {}
};
const leaveFullScreen = () =>
  attempt(() => (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()));
const outside = (l) => {
  const href = creditLink(l.url);
  return href
    ? h(
        'a',
        { class: 'credit-link', href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' },
        l.name,
      )
    : l.name;
};
const zoomKey = () => (/Mac|iP/.test(navigator.platform) ? '⌘ scroll' : 'Ctrl scroll');

function glowOf(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#050506';
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const k = 20 / Math.max(...c, 50);
  return `rgb(${c.map((v) => Math.round(4 + v * k)).join(',')})`;
}

export class Viewer {
  constructor(root, { catalog, onNavigate, onClose, onMode }) {
    this.onMode = onMode;
    this.root = root;
    this.catalog = catalog;
    this.onNavigate = onNavigate;
    this.onClose = onClose;
    this.build();
  }

  build() {
    const r = this.root;
    r.innerHTML = '';
    this.stageEl = h('div', { class: 'stage' });
    this.poster = h('div', { class: 'stage-poster' });
    this.loadingText = h('span', { class: 'loading-text' }, 'Starting engine');
    this.loadingNote = h('span', { class: 'loading-note' }, 'First start can take a while');
    this.loadingEl = h(
      'div',
      { class: 'stage-loading', role: 'status' },
      h('div', { class: 'spinner' }),
      this.loadingText,
      this.loadingNote,
    );
    this.loadingFilm = h('button', {
      class: 'btn loading-film',
      type: 'button',
      hidden: true,
      html: icon('film', 16) + '<span>Watch the recording</span>',
    });
    this.loadingFilm.addEventListener('click', () => this.watchFilm());
    this.errorEl = h('div', { class: 'stage-error', hidden: true });
    this.notice = h('div', { class: 'film-notice', role: 'status', hidden: true });

    this.backBtn = h('button', {
      class: 'btn btn-ghost back',
      type: 'button',
      'aria-label': 'All scenes',
      'data-tip': 'All scenes',
      'data-key': 'Esc',
      'data-tip-side': 'bottom',
      html: icon('back', 18) + '<span class="back-label">Scenes</span>',
    });
    this.backBtn.addEventListener('click', () => this.onClose());
    this.titleBtn = h('button', {
      class: 'title-btn',
      type: 'button',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    });
    this.titleBtn.addEventListener('click', () => this.openSceneMenu());

    this.infoBtn = h('button', {
      class: 'btn btn-icon btn-ghost btn-about',
      type: 'button',
      'data-tip': 'About this scene',
      'data-key': 'I',
      'data-tip-side': 'bottom',
      'aria-label': 'About this scene',
      'aria-pressed': 'false',
      html: icon('info', 18),
    });
    this.infoBtn.addEventListener('click', () => this.togglePanel());
    this.moreBtn = h('button', {
      class: 'btn btn-icon btn-ghost btn-options',
      type: 'button',
      'data-tip': 'View options',
      'data-tip-side': 'bottom',
      'aria-label': 'View options',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      html: icon('sliders', 18),
    });
    this.moreBtn.addEventListener('click', () => this.openViewMenu());
    this.fsBtn = h('button', {
      class: 'btn btn-icon btn-ghost fs-btn',
      type: 'button',
      'data-tip': 'Full screen',
      'data-key': 'F',
      'data-tip-side': 'bottom',
      'aria-label': 'Full screen',
      html: icon('expand', 18),
    });
    this.fsBtn.addEventListener('click', () => this.toggleFullscreen());

    this.topbar = h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'tb-left' }, this.backBtn, h('div', { class: 'tb-title' }, this.titleBtn)),
      h('div', { class: 'tb-right' }, h('div', { class: 'tb-group' }, this.infoBtn, this.moreBtn, this.fsBtn)),
    );

    this.playBtn = h('button', {
      class: 'btn btn-play',
      type: 'button',
      'aria-label': 'Pause',
      'data-tip': 'Pause',
      'data-key': 'Space',
      html: `<span class="play-ic is-play">${icon('play', 18)}</span><span class="play-ic is-pause">${icon('pause', 18)}</span>`,
    });
    this.playBtn.addEventListener('click', () => this.stage.setPlaying(!this.stage.playing));
    this.stepBackBtn = h('button', {
      class: 'btn btn-icon btn-ghost step',
      type: 'button',
      'aria-label': 'Back one frame',
      'data-tip': 'Back one frame',
      'data-key': '←',
      html: icon('stepBack', 16),
    });
    this.stepFwdBtn = h('button', {
      class: 'btn btn-icon btn-ghost step',
      type: 'button',
      'aria-label': 'Forward one frame',
      'data-tip': 'Forward one frame',
      'data-key': '→',
      html: icon('stepFwd', 16),
    });
    this.stepBackBtn.addEventListener('click', () => this.stage.step(-1));
    this.stepFwdBtn.addEventListener('click', () => this.stage.step(1));
    this.timeEl = h(
      'div',
      { class: 'time' },
      h('span', { class: 'time-cur' }, '0:00.00'),
      h('span', { class: 'time-sep' }, '/'),
      h('span', { class: 'time-dur' }, '0:00.00'),
    );
    this.scrub = this.buildScrubber();
    this.speedBtn = h(
      'button',
      {
        class: 'btn btn-ghost speed',
        type: 'button',
        'aria-label': 'Playback speed',
        'data-tip': 'Playback speed',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
      },
      '1×',
    );
    this.speedBtn.addEventListener('click', () =>
      menu(
        this.speedBtn,
        SPEEDS.map((s) => ({
          label: s + '×',
          checked: s === this.stage.speed,
          onSelect: () => this.stage.setSpeed(s),
        })),
        { side: 'top', align: 'center', width: 112 },
      ),
    );

    this.camSeg = segmented(
      [
        { value: 'path', icon: 'path', tip: 'Camera path', key: 'V', label: 'Path' },
        { value: 'free', icon: 'orbit', tip: 'Free camera', key: 'V', label: 'Free' },
      ],
      { value: 'path', label: 'Camera', onChange: (v) => this.setCam(v) },
    );
    this.camSeg.el.classList.add('cam-seg');
    this.filmBtn = h('button', {
      class: 'btn btn-ghost film-btn',
      type: 'button',
      hidden: true,
      html: icon('film', 16) + '<span>Recording</span>',
    });
    this.filmBtn.addEventListener('click', () => this.explainFilm());
    this.liveBtn = h('button', {
      class: 'btn btn-ghost live-btn',
      type: 'button',
      hidden: true,
      html: icon('live', 16) + '<span>Go live</span>',
    });
    this.liveBtn.addEventListener('click', () => this.goLive());
    this.snapBtn = h('button', {
      class: 'btn btn-icon btn-ghost btn-snap',
      type: 'button',
      'aria-label': 'Save snapshot',
      'data-tip': 'Save snapshot',
      html: icon('snapshot', 18),
    });
    this.snapBtn.addEventListener('click', () => this.saveSnapshot());

    this.dock = h(
      'div',
      { class: 'dock' },
      h(
        'div',
        { class: 'dock-row dock-time' },
        this.playBtn,
        h('div', { class: 'steps' }, this.stepBackBtn, this.stepFwdBtn),
        this.scrub.el,
        this.timeEl,
        this.speedBtn,
      ),
      h(
        'div',
        { class: 'dock-row dock-tools' },
        this.camSeg.el,
        this.filmBtn,
        this.liveBtn,
        h('div', { class: 'dock-spacer' }),
        this.snapBtn,
      ),
    );

    this.hint = h('div', { class: 'stage-hint', role: 'status' });
    this.resetBtn = h('button', {
      class: 'btn reset-view',
      type: 'button',
      hidden: true,
      html: icon('reset', 15) + '<span></span>',
    });
    this.resetBtn.addEventListener('click', () => {
      if (this.stage.zoom.s > 1.001) this.stage.setZoom(1);
      else this.stage.resetFree();
    });

    this.panel = h('aside', { class: 'panel', 'aria-label': 'About this scene' });
    this.panelScrim = h('div', { class: 'panel-scrim' });
    this.panelScrim.addEventListener('click', () => this.togglePanel(false));

    this.stageWrap = h(
      'div',
      { class: 'stage-wrap' },
      this.poster,
      this.stageEl,
      this.loadingEl,
      this.loadingFilm,
      this.errorEl,
      this.hint,
      this.notice,
      this.resetBtn,
    );
    r.append(this.stageWrap, this.topbar, this.dock, this.panelScrim, this.panel);

    this.stage = new Stage(this.stageEl, {
      onChange: (what) => this.onStageChange(what),
      onStatus: (st) => this.onStatus(st),
    });
    this.badge = new CreditBadge(this.stageWrap, this.stage.input);
    this.stats = new FrameStats(this.stage);
    this.infoBtn.before(this.stats.btn);
    this.topbar.lastChild.append(this.stats.el);
    this.views = new ViewMenu(this.stage, {
      stats: this.stats,
      wrap: this.stageWrap,
      onAvailable: () => this.panel.querySelector('.hints')?.parentElement.replaceWith(this.controlHints()),
      onMode: (mode) => {
        if (this.onMode && this.scene) this.onMode(this.scene.slug, mode);
      },
    });
    this.stats.btn.before(this.views.btn);
    this.stage.onFrame = () => this.onFrame();
    this.stage.setFrame(recall('gallery.frame') || '16:9');
    this.stage.onKeyFromFrame = (m) => {
      if (m.up) {
        this.onKeyUp({ key: m.key, code: m.code });
        return;
      }
      document.documentElement.setAttribute('data-keys', '');
      this.onKey({
        key: m.key,
        code: m.code,
        shiftKey: m.shift,
        metaKey: m.meta,
        ctrlKey: m.ctrl,
        altKey: m.alt,
        preventDefault() {},
        target: document.body,
      });
    };

    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('keyup', (e) => this.onKeyUp(e));
    addEventListener('blur', () => this.stage.clearKeys());
    const fsHandler = () => {
      const on = !!fullScreenEl();
      this.fsBtn.innerHTML = icon(on ? 'shrink' : 'expand', 18);
      this.fsBtn.dataset.tip = on ? 'Exit full screen' : 'Full screen';
      this.fsBtn.setAttribute('aria-label', this.fsBtn.dataset.tip);
      this.root.toggleAttribute('data-fs', on);
    };
    document.addEventListener('fullscreenchange', fsHandler);
    document.addEventListener('webkitfullscreenchange', fsHandler);
    if (!canFullScreen(this.root)) this.fsBtn.hidden = true;

    this.idleT = 0;
    const wake = (e) => {
      if (e && e.type === 'pointermove' && e.pointerType === 'mouse') this.pointerSeen = true;
      this.wake();
    };
    r.addEventListener('pointermove', wake);
    r.addEventListener('pointerdown', wake);
    r.addEventListener('touchstart', () => {}, { passive: true }); // lets iOS show :active
    r.addEventListener('focusin', (e) => {
      if (e.target.matches(':focus-visible')) this.root.removeAttribute('data-idle');
    });
    this.panelOpen = wide() && recall('gallery.about') === '1';
    this.applyPanel(true);
  }

  buildScrubber() {
    const track = h('div', { class: 'scrub-track' });
    const fill = h('div', { class: 'scrub-fill' });
    const marks = h('div', { class: 'scrub-ticks' });
    const knob = h('div', { class: 'scrub-knob' });
    const hover = h('div', { class: 'scrub-hover' }, h('span', {}));
    const ghost = h('div', { class: 'scrub-ghost' });
    const rail = h('div', { class: 'scrub-rail' }, track, ghost, fill, marks);
    const el = h(
      'div',
      { class: 'scrub', role: 'slider', tabindex: '0', 'aria-label': 'Timeline', 'aria-valuemin': '0' },
      rail,
      knob,
      hover,
    );
    let dragging = false,
      wasPlaying = false,
      id = null;
    const tAt = (e) => {
      const r = rail.getBoundingClientRect();
      return clamp((e.clientX - r.left) / r.width, 0, 1) * this.stage.duration;
    };
    const showAt = (e) => {
      const r = rail.getBoundingClientRect();
      const x = clamp(e.clientX - r.left, 0, r.width);
      hover.firstChild.textContent = fmtTime(tAt(e));
      hover.style.transform = `translateX(${clamp(x, 24, Math.max(24, r.width - 24))}px)`;
      ghost.style.transform = `scaleX(${r.width ? x / r.width : 0})`;
    };
    el.addEventListener('pointerdown', (e) => {
      if (dragging || e.button !== 0) return;
      showAt(e);
      dragging = true;
      id = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      wasPlaying = this.stage.playing;
      this.stage.setPlaying(false);
      this.stage.seek(tAt(e));
      el.setAttribute('data-dragging', '');
    });
    el.addEventListener('pointermove', (e) => {
      if (dragging && e.pointerId !== id) return;
      showAt(e);
      if (dragging && e.pointerId === id) this.stage.seek(tAt(e));
    });
    const end = (e) => {
      if (!dragging || e.pointerId !== id) return;
      dragging = false;
      el.removeAttribute('data-dragging');
      if (wasPlaying) this.stage.setPlaying(true);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 1 : 1 / 60;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        this.stage.setPlaying(false);
        this.stage.seek(Math.max(0, this.stage.time - big));
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        this.stage.setPlaying(false);
        this.stage.seek(this.stage.time + big);
      }
      if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        this.stage.seek(0);
      }
      if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        this.stage.seek(this.stage.duration);
      }
    });
    let width = 0,
      at = [0, 0],
      said = '',
      ticksFor = 0;
    const paint = (t, d) => {
      at = [t, d];
      const p = d ? clamp(t / d, 0, 1) : 0;
      fill.style.transform = `scaleX(${p})`;
      knob.style.transform = `translateX(${p * width}px)`;
      const say = Math.round(t * 10) + '/' + d;
      if (say === said) return;
      said = say;
      el.setAttribute('aria-valuenow', t.toFixed(2));
      el.setAttribute('aria-valuemax', d.toFixed(2));
      el.setAttribute('aria-valuetext', `${fmtTime(t)} of ${fmtTime(d)}`);
    };
    new ResizeObserver(([e]) => {
      width = e.contentRect.width;
      paint(...at);
    }).observe(rail);
    return {
      el,
      paint,
      setTicks: (d) => {
        if (d === ticksFor) return;
        ticksFor = d;
        marks.innerHTML = '';
        const every = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => d / s <= 8) || 600;
        for (let t = every; t < d - every / 4; t += every)
          marks.append(h('div', { class: 'scrub-tick', style: { left: (t / d) * 100 + '%' } }));
      },
    };
  }

  open(scene, opts = {}) {
    const same = this.scene === scene;
    if (same) {
      if (Number.isFinite(opts.t)) this.stage.seek(opts.t);
      if (opts.mode !== undefined) this.views.follow(opts.mode);
      return;
    }
    this.scene = scene;
    this.root.toggleAttribute('data-made', !!madeOf(scene.slug));
    closeMenu();
    clearToast();
    this.hideNotice();
    this.root.removeAttribute('data-hide-ui');
    this.stage.clear();
    this.views.ask(opts.mode || '');
    this.stage.resetCamera();
    this.stage.setZoom(1);
    this.toldFilm = false;
    this.setPoster();
    this.badge.open(madeOf(scene.slug));
    this.load(false);
    this.stage.seek(Number.isFinite(opts.t) ? opts.t : 0);
    this.renderChrome();
    this.renderPanel();
    this.wake();
    this.stage.setPlaying(true);
    this.onFrame();
  }

  setPoster() {
    const s = this.scene;
    const src = s.thumb || s.thumbSm;
    this.poster.innerHTML = '';
    this.poster.style.background = s.color || '#000';
    this.stageWrap.style.setProperty('--glow', glowOf(s.color));
    if (src)
      this.poster.append(
        h('img', { src, alt: '', decoding: 'async', draggable: 'false', onerror: (e) => e.target.remove() }),
      );
    this.poster.removeAttribute('data-hidden');
  }

  load(film) {
    this.errorEl.hidden = true;
    this.errorEl.innerHTML = '';
    this.stopLoading();
    this.stage.setScene(this.scene, { film });
    this.scrub.setTicks(this.stage.duration);
  }

  renderChrome() {
    const s = this.scene;
    const idx = this.catalog.scenes.indexOf(s);
    this.titleBtn.innerHTML = '';
    this.titleBtn.setAttribute('aria-label', `${s.name}, choose a scene`);
    this.titleBtn.append(
      h('span', { class: 'title-idx' }, String(idx + 1).padStart(2, '0')),
      h('span', { class: 'title-name' }, s.name),
      h('span', { class: 'title-chev', html: icon('chevronDown', 16) }),
    );
    document.title = sceneTitle(s.name);
    this.paintCam(true);
    this.renderHint();
    this.updatePlayBtn();
  }

  renderHint() {
    const st = this.stage;
    let t = '';
    if (st.camModeShown === 'free')
      t = finePointer()
        ? 'Drag to orbit · Right-drag to pan · Scroll to zoom · WASD to move · Double-click to reset'
        : 'Drag to orbit · Pinch to zoom · Two fingers to pan';
    this.hintDue = !!t && st.loading;
    if (this.hintDue || this.root.hasAttribute('data-dead')) t = '';
    if (t) this.hint.textContent = t;
    this.hint.toggleAttribute('data-show', !!t);
    clearTimeout(this.hintT);
    this.paintReset();
    if (t) this.hintT = setTimeout(() => this.hint.removeAttribute('data-show'), 4200);
  }

  paintReset() {
    const st = this.stage,
      zoomed = st.zoom.s > 1.001;
    this.resetBtn.hidden = st.loading || !(zoomed || st.camModeShown === 'free');
    const text = zoomed ? `${st.zoom.s.toFixed(1)}× · Reset zoom` : 'Reset camera';
    if (this.resetBtn.lastChild.textContent !== text) this.resetBtn.lastChild.textContent = text;
  }

  updatePlayBtn() {
    const p = this.stage.playing;
    this.playBtn.setAttribute('aria-label', p ? 'Pause' : 'Play');
    this.playBtn.dataset.tip = p ? 'Pause' : 'Play';
    this.root.toggleAttribute('data-playing', p);
  }

  onStageChange(what) {
    const e = this.stage.engine;
    this.views.changed(what);
    if (what === 'play') {
      this.updatePlayBtn();
      this.wake();
    }
    if (what === 'speed') {
      this.speedBtn.textContent = this.stage.speed + '×';
      this.speedBtn.toggleAttribute('data-set', this.stage.speed !== 1);
    }
    if (what === 'zoom') this.paintReset();
    if (what === 'ready' || what === 'error') {
      if (this.hintDue) this.renderHint();
      else this.paintReset();
    }
    if (what === 'camera') {
      this.paintCam();
      this.renderHint();
    }
    if ((what === 'camera' && this.stage.camModeShown === 'free') || (what === 'zoom' && this.stage.zoom.s > 1.001))
      this.badge.fade();
    if (what === 'film') {
      this.stopLoading();
      this.onStatus(e);
      this.setPoster();
      this.scrub.setTicks(this.stage.duration);
      this.paintCam(true);
      this.renderPanel();
    }
    if (what === 'retry') {
      this.setPoster();
      this.paintReset();
    }
    if (what === 'ready') {
      this.scrub.setTicks(this.stage.duration);
      this.paintCam(true);
      if (e.fellBack && !this.toldFilm) {
        this.toldFilm = true;
        if (!(this.panelOpen && wide())) this.showNotice();
      }
      if (this.stage.duration !== this.scene.duration) this.renderPanel();
    }
    if (what === 'wait') this.paintWait();
  }

  paintWait() {
    const on = this.stage.waiting && !this.root.hasAttribute('data-loading');
    this.root.toggleAttribute('data-waiting', on);
    if (on)
      this.loadingText.textContent = this.stage.filmed
        ? 'Loading this part of the recording'
        : this.views.waiting || 'Loading this part of the scene';
  }

  slowNote() {
    const ms = this.scene && this.scene.loadMs;
    return ms >= 10000 ? `Usually about ${Math.round(ms / 5000) * 5} s` : 'First start can take a while';
  }

  stopLoading() {
    clearTimeout(this.slowTimer);
    this.slowTimer = 0;
    this.loadingEl.removeAttribute('data-slow');
    this.loadingFilm.hidden = true;
    this.root.removeAttribute('data-waiting');
  }

  onStatus(st) {
    this.stats.sync();
    this.views.sync();
    if (!st || !this.scene) return;
    const e = this.stage.engine;
    const loading = !st.ready && !st.failed;
    this.root.toggleAttribute('data-loading', loading);
    this.root.toggleAttribute('data-dead', !!st.failed);
    if (loading) {
      this.root.removeAttribute('data-waiting');
      this.loadingText.textContent = e.filmed
        ? 'Loading recording'
        : e.retried
          ? e.lighter
            ? 'Starting again at a lower resolution'
            : 'Starting again'
          : 'Starting live scene';
      if (!e.filmed) {
        if (!this.slowTimer)
          this.slowTimer = setTimeout(() => {
            this.loadingEl.setAttribute('data-slow', '');
            this.loadingFilm.hidden = !this.scene || !this.scene.film;
          }, SLOW_MS);
        this.loadingNote.textContent = this.slowNote();
      } else this.loadingNote.textContent = '';
    } else {
      this.stopLoading();
      if (this.stage.waiting) this.paintWait();
      this.poster.setAttribute('data-hidden', '');
    }
    if (st.failed) this.showError(e);
    else this.errorEl.hidden = true;
    if (st.failed) this.badge.clear();
    else if (st.ready) this.badge.start();
    this.paintCam(true);
  }

  showError(e) {
    const box = this.errorEl;
    box.innerHTML = '';
    box.hidden = false;
    this.hideNotice();
    const filmBroke = e.filmed;
    const why = e.fellBack || e.why;
    const said = why ? explain(why) : null;
    const title = filmBroke ? 'The recording didn\u2019t load' : said.title;
    const text = filmBroke
      ? said
        ? `The recording couldn\u2019t be played. ${said.text}`
        : 'The recording couldn\u2019t be played. Check that the local server is running and try again.'
      : said.text;
    const actions = [];
    const button = (label, run, solid) =>
      h('button', { class: 'btn ' + (solid ? 'btn-solid' : 'btn-ghost'), type: 'button', onclick: run }, label);
    if (filmBroke)
      actions.push(button('Try again', () => (e.fellBack && said.again ? this.goLive() : this.watchFilm()), true));
    else if (said.again) actions.push(button('Try again', () => this.goLive(), true));
    if (!filmBroke && this.scene.film)
      actions.push(button('Watch the recording', () => this.watchFilm(), !actions.length));
    actions.push(button('All scenes', () => this.onClose(), !actions.length));
    const clip = this.scene.preview;
    if (clip && !reducedMotion()) {
      const v = h('video', {
        muted: true,
        loop: true,
        playsinline: true,
        autoplay: true,
        'aria-hidden': 'true',
        src: clip,
      });
      v.muted = true;
      this.poster.querySelector('video')?.remove();
      this.poster.append(v);
    }
    this.poster.removeAttribute('data-hidden');
    const more = filmBroke ? (said && said.details ? why : null) : said.details ? why : null;
    box.append(
      h(
        'div',
        { class: 'err-card', role: 'alert' },
        h('div', { class: 'err-title' }, title),
        h('div', { class: 'err-msg' }, text),
        h('div', { class: 'err-actions' }, actions),
        more ? this.detailsOf(more) : null,
      ),
    );
  }

  detailsOf(f) {
    const pre = h('pre', { class: 'fell-why' });
    const copy = h(
      'button',
      { class: 'btn btn-sm fell-copy', type: 'button', onclick: () => this.copy(details(f), 'Error details copied') },
      'Copy details',
    );
    const box = h('details', { class: 'fell-details' }, h('summary', {}, 'Technical details'), pre, copy);
    const fill = () => {
      pre.textContent = box.open ? details(f) : '';
    };
    box.addEventListener('toggle', fill);
    return box;
  }

  onFrame() {
    const st = this.stage;
    const d = st.duration;
    this.scrub.paint(st.time, d);
    const cur = fmtTime(st.time);
    if (cur !== this._cur) {
      this.timeEl.firstChild.textContent = cur;
      this._cur = cur;
    }
    const dur = fmtTime(d);
    if (dur !== this._dur) {
      this.timeEl.lastChild.textContent = dur;
      this._dur = dur;
    }
    this.stats.tick();
  }

  setCam(v) {
    if (v === 'free') {
      this.stage.setCamMode('free');
      if (!this.stage.freeInit && !this.stage.loading)
        toast(
          this.stage.filmed
            ? 'Free camera isn\u2019t available for a recording'
            : 'Free camera isn\u2019t available for this scene',
        );
    } else this.stage.setCamMode('path');
    this.paintCam();
  }

  paintCam(instant) {
    const st = this.stage,
      e = st.engine;
    const filmed = st.filmed;
    this.camSeg.el.hidden = filmed;
    this.filmBtn.hidden = !filmed;
    this.liveBtn.hidden = !filmed || !!e.fellBack;
    this.filmBtn.dataset.tip = filmed && e.fellBack ? 'Why this is a recording' : 'You\u2019re watching a recording';
    this.camSeg.set(st.camModeShown, instant);
    this.root.toggleAttribute('data-free', st.camModeShown === 'free');
    this.root.toggleAttribute('data-filmed', filmed);
    this.snapBtn.disabled = !e || !e.ready || e.failed;
  }

  stepScene(d) {
    const list = this.catalog.scenes;
    if (list.length < 2) return;
    const i = list.indexOf(this.scene);
    this.onNavigate(list[(i + d + list.length) % list.length].slug);
  }

  openSceneMenu() {
    const items = this.catalog.scenes.map((s) => ({
      id: s.slug,
      label: s.name,
      hint: s.tagline,
      checked: s === this.scene,
      thumb: s.thumbSm || s.thumb || null,
      color: s.color,
      onSelect: () => {
        if (s !== this.scene) this.onNavigate(s.slug);
      },
      group: 'Scenes',
    }));
    menu(this.titleBtn, items, { align: 'start' });
  }

  openViewMenu() {
    const st = this.stage,
      e = st.engine;
    const filmed = st.filmed;
    const q = (v, label, hint) => ({
      id: 'quality-' + v,
      label,
      hint,
      checked: st.quality === v,
      group: 'Resolution',
      onSelect: () => st.setQuality(v),
    });
    const capped = this.scene.maxPixels > 0;
    const said = e && e.fellBack ? explain(e.fellBack) : null;
    const source = !this.scene.film
      ? []
      : !filmed
        ? [
            {
              id: 'film',
              label: 'Watch the recording',
              hint: 'Plays right away, with a fixed camera',
              group: 'Playback',
              onSelect: () => this.watchFilm(),
            },
          ]
        : !said
          ? [
              {
                id: 'live',
                label: 'Run it live',
                hint: 'Explore with the free camera',
                group: 'Playback',
                onSelect: () => this.goLive(),
              },
            ]
          : said.again
            ? [
                {
                  id: 'live',
                  label: 'Try the live version again',
                  hint: 'A recording is playing now',
                  group: 'Playback',
                  onSelect: () => this.goLive(),
                },
              ]
            : [];
    menu(
      this.moreBtn,
      [
        ...(filmed
          ? []
          : [
              q(
                'auto',
                'Auto',
                capped
                  ? 'Fits this heavy scene to your screen and holds frame rate'
                  : 'Lowers resolution to hold frame rate',
              ),
              q('high', 'Full', 'Native pixel density'),
              q('medium', 'Medium', capped ? '75% of Auto' : '75% of native'),
              q('low', 'Low', capped ? '50% of Auto' : '50% of native'),
            ]),
        {
          id: 'frame-wide',
          label: 'Widescreen 16:9',
          hint: 'The frame each scene was composed for',
          checked: st.frameMode === '16:9',
          group: 'Frame',
          onSelect: () => this.setFrame('16:9'),
        },
        {
          id: 'frame-fill',
          label: 'Fill the window',
          hint: 'Crop to cover the whole view',
          checked: st.frameMode === 'fill',
          group: 'Frame',
          onSelect: () => this.setFrame('fill'),
        },
        ...source,
        {
          id: 'loop',
          label: 'Loop playback',
          checked: st.loop,
          group: 'Playback',
          onSelect: () => {
            st.loop = !st.loop;
          },
        },
        ...(this.stats.available
          ? [
              {
                id: 'stats',
                label: 'Show frame stats',
                checked: this.stats.pinned,
                group: 'Playback',
                onSelect: () => this.stats.toggle(),
              },
            ]
          : []),
        ...(st.zoom.s === 1 ? [] : [{ id: 'zoom', label: 'Reset zoom', group: 'View', onSelect: () => st.setZoom(1) }]),
        {
          id: 'snapshot',
          label: 'Save snapshot',
          hint: 'PNG of this frame',
          disabled: !e || !e.ready || e.failed,
          group: 'View',
          onSelect: () => this.saveSnapshot(),
        },
        { id: 'link', label: 'Copy link to this moment', group: 'View', onSelect: () => this.copyLink() },
        ...(finePointer()
          ? [
              {
                id: 'keys',
                label: 'Keyboard shortcuts',
                meta: '?',
                group: 'View',
                onSelect: () => this.toggleHelp(true),
              },
            ]
          : []),
      ],
      { align: 'end', width: 280 },
    );
  }

  watchFilm() {
    if (!this.scene || !this.scene.film) return;
    const e = this.stage.engine;
    const fell = e && e.fellBack;
    this.switchTo(true);
    if (fell) {
      this.stage.engine.fellBack = fell;
      this.toldFilm = true;
      this.paintCam(true);
      this.renderPanel();
    }
  }

  goLive() {
    if (!this.scene) return;
    forgetAdapter();
    this.toldFilm = false;
    this.switchTo(false);
  }

  switchTo(film) {
    this.hideNotice();
    this.stage.resetCamera();
    this.setPoster();
    this.load(film);
    this.paintCam(true);
    this.renderHint();
    this.renderPanel();
    this.wake();
  }

  explainFilm() {
    const e = this.stage.engine;
    if (!e || !e.fellBack) {
      toast('You\u2019re watching a recording of this scene', { icon: 'film' });
      return;
    }
    if (this.panelOpen && wide()) {
      this.panel.querySelector('.panel-body').scrollTop = 0;
      return;
    }
    if (this.notice.hidden) this.showNotice(true);
    else this.hideNotice();
  }

  showNotice(stay) {
    const e = this.stage.engine;
    if (!e || !e.fellBack) return;
    const said = explain(e.fellBack);
    const n = this.notice;
    n.replaceChildren(
      h(
        'div',
        { class: 'notice-body' },
        h('div', { class: 'notice-title' }, 'Playing a recording'),
        h('div', { class: 'notice-text' }, said.text),
        said.again || said.details
          ? h(
              'div',
              { class: 'notice-actions' },
              said.again
                ? h(
                    'button',
                    { class: 'btn btn-sm fell-again', type: 'button', onclick: () => this.goLive() },
                    'Try again',
                  )
                : null,
              said.details
                ? h(
                    'button',
                    { class: 'btn btn-sm btn-ghost notice-more', type: 'button', onclick: () => this.showDetails() },
                    'Details',
                  )
                : null,
            )
          : null,
      ),
      h('button', {
        class: 'btn btn-icon btn-ghost notice-close',
        type: 'button',
        'aria-label': 'Dismiss',
        html: icon('close', 16),
        onclick: () => this.hideNotice(),
      }),
    );
    n.hidden = false;
    clearTimeout(this.noticeT);
    if (stay) return;
    const arm = () => {
      this.noticeT = setTimeout(() => {
        if (document.hidden || n.matches(':hover') || n.contains(document.activeElement)) {
          arm();
          return;
        }
        this.hideNotice();
      }, NOTICE_MS);
    };
    arm();
  }

  hideNotice() {
    clearTimeout(this.noticeT);
    this.notice.hidden = true;
  }

  showDetails() {
    this.hideNotice();
    this.togglePanel(true);
    const box = this.panel.querySelector('.fell-details');
    if (box) {
      box.open = true;
      box.querySelector('.fell-why').textContent = details(this.stage.engine.fellBack);
    }
    this.panel.querySelector('.panel-body').scrollTop = 0;
  }

  fellNote(e) {
    const said = explain(e.fellBack);
    return h(
      'div',
      { class: 'note fell' },
      h('span', { class: 'note-dot' }),
      h(
        'div',
        { class: 'fell-body' },
        h('div', { class: 'fell-title' }, 'Playing a recording'),
        h('div', { class: 'fell-text' }, said.text),
        said.again
          ? h(
              'div',
              { class: 'fell-actions' },
              h(
                'button',
                { class: 'btn btn-sm fell-again', type: 'button', onclick: () => this.goLive() },
                'Try again',
              ),
            )
          : null,
        said.details ? this.detailsOf(e.fellBack) : null,
      ),
    );
  }

  setFrame(f) {
    this.stage.setFrame(f);
    keep('gallery.frame', this.stage.frameMode);
  }

  async saveSnapshot() {
    const s = this.scene,
      t = this.stage.time;
    const shot = await this.stage.snapshotAsync();
    if (!shot) {
      toast('Nothing to save yet', { icon: 'snapshot' });
      return;
    }
    const a = h('a', { href: shot, download: `${s.slug}-${t.toFixed(2)}s.png` });
    document.body.append(a);
    a.click();
    a.remove();
    toast('Snapshot saved', { icon: 'snapshot' });
  }

  copy(text, done, fallback) {
    return Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .catch((err) => {
        if (!fallback || !fallback()) throw err;
      })
      .then(
        () => {
          toast(done, { icon: 'check' });
          return true;
        },
        () => {
          toast('Couldn\u2019t copy');
          return false;
        },
      );
  }

  copyLink() {
    this.copy(
      new URL(sceneLink(this.scene.slug, this.stage.time, this.views.link), location.origin).href,
      'Link copied',
    );
  }

  toggleFullscreen() {
    if (fullScreenEl()) leaveFullScreen();
    else if (canFullScreen(this.root))
      attempt(() =>
        this.root.requestFullscreen ? this.root.requestFullscreen() : this.root.webkitRequestFullscreen(),
      );
  }

  togglePanel(force) {
    this.sheetDrag = null;
    this.panelOpen = force ?? !this.panelOpen;
    this.settleSheet();
    if (wide()) keep('gallery.about', this.panelOpen ? '1' : '0');
    if (this.panelOpen) this.hideNotice();
    this.applyPanel();
  }

  applyPanel(instant) {
    // Beside the stage, the docked panel moves at once: easing its width would resize the engine every frame.
    const enter = !instant && wide() && this.panelOpen && !byKeyboard() && !reducedMotion();
    if (enter)
      this.panel.animate(
        [
          { opacity: 0, transform: 'translateX(16px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    if (instant || wide() || byKeyboard()) {
      instant = true;
      this.root.setAttribute('data-instant', '');
    }
    this.root.toggleAttribute('data-panel', this.panelOpen);
    this.infoBtn.setAttribute('aria-pressed', String(this.panelOpen));
    if (!this.panelOpen && this.panel.contains(document.activeElement)) this.infoBtn.focus({ preventScroll: true });
    this.panel.inert = !this.panelOpen;
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => this.root.removeAttribute('data-instant')));
  }

  wake() {
    this.root.removeAttribute('data-idle');
    clearTimeout(this.idleT);
    this.idleT = setTimeout(() => {
      if (!this.pointerSeen) return;
      if (
        this.stage.playing &&
        !menuOpen() &&
        !this.stats.open &&
        !this.root.querySelector('.dock:hover, .topbar:hover, .panel:hover') &&
        !this.stage.loading &&
        !this.helpOpen &&
        this.notice.hidden &&
        !(this.panelOpen && !wide())
      ) {
        this.root.setAttribute('data-idle', '');
      }
    }, 4000);
  }

  renderPanel() {
    const s = this.scene,
      e = this.stage.engine;
    const p = this.panel;
    const scroll = this.panelFor === s && p.querySelector('.panel-body') ? p.querySelector('.panel-body').scrollTop : 0;
    this.panelFor = s;
    p.innerHTML = '';
    const close = h('button', {
      class: 'btn btn-icon btn-ghost panel-close',
      type: 'button',
      'aria-label': 'Close',
      html: icon('close', 18),
    });
    close.addEventListener('click', () => this.togglePanel(false));
    const head = h(
      'div',
      { class: 'panel-head' },
      h('div', { class: 'panel-grip', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'panel-titles' },
        h('div', { class: 'panel-kicker' }, 'About this scene'),
        h('h2', { class: 'panel-title' }, s.name),
        s.tagline ? h('div', { class: 'panel-tag' }, s.tagline) : null,
      ),
      close,
    );

    const body = h('div', { class: 'panel-body' });
    if (e && e.fellBack) body.append(this.fellNote(e));
    if (s.description) body.append(h('p', { class: 'panel-desc' }, s.description));
    const api = apiName(s.api);
    body.append(
      h(
        'dl',
        { class: 'facts' },
        h('div', {}, h('dt', {}, 'Length'), h('dd', { class: 'fact-length' }, fmtLengthWords(this.stage.duration))),
        api ? h('div', {}, h('dt', {}, 'Graphics'), h('dd', { class: 'fact-api' }, api)) : null,
      ),
    );
    const made = madeOf(s.slug);
    if (made) body.append(...this.making(made));
    body.append(this.controlHints());
    p.append(head, body);
    body.scrollTop = scroll;
    this.bindSheet(head, body);
  }

  making(m) {
    const copy = h('button', {
      class: 'btn btn-sm make-copy',
      type: 'button',
      'aria-label': 'Copy prompt',
      html: icon('copy', 14) + '<span>Copy</span>',
    });
    const said = h('p', {}, m.prompt);
    const byHand = () => {
      const sel = getSelection();
      sel.selectAllChildren(said);
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      if (ok) {
        sel.removeAllRanges();
        copy.focus({ preventScroll: true });
      }
      return ok;
    };
    let back = 0;
    copy.addEventListener('click', async () => {
      if (!(await this.copy(m.prompt, 'Prompt copied', byHand))) return;
      copy.innerHTML = icon('check', 14) + '<span>Copied</span>';
      clearTimeout(back);
      back = setTimeout(() => {
        copy.innerHTML = icon('copy', 14) + '<span>Copy</span>';
      }, 1800);
    });
    const prompt = h(
      'section',
      { class: 'sec make' },
      h('div', { class: 'make-head' }, h('h3', { class: 'sec-title' }, 'Distilled prompt'), copy),
      h('div', { class: 'make-prompt' }, said),
      h('p', { class: 'make-note' }, 'A summary of the direction behind this scene, written afterward.'),
    );
    const steps = h(
      'section',
      { class: 'sec make' },
      h('h3', { class: 'sec-title' }, 'How it evolved'),
      h(
        'ol',
        { class: 'steps-line' },
        m.steps.map((t, i) => {
          const fb = t.feedback
            ? h(
                'p',
                { class: 'tl-fb' },
                h(
                  'span',
                  { class: 'tl-label' },
                  t.after ? 'Reaction: ' : t.scope === 'all' ? 'Feedback on all scenes: ' : 'Feedback: ',
                ),
                t.quote ? '\u201c' + t.feedback + '\u201d' : t.feedback,
              )
            : null;
          const ch = h('p', { class: 'tl-change' }, h('span', { class: 'tl-label' }, 'Changed: '), t.change);
          return h(
            'li',
            { class: 'tl-step', 'data-last': i === m.steps.length - 1 },
            h(
              'div',
              { class: 'tl-side' },
              h('img', {
                class: 'tl-thumb',
                src: t.thumb,
                alt: '',
                width: 88,
                height: 50,
                loading: 'lazy',
                decoding: 'async',
                draggable: 'false',
              }),
            ),
            h('div', { class: 'tl-main' }, h('div', { class: 'tl-title' }, t.title), t.after ? [ch, fb] : [fb, ch]),
          );
        }),
      ),
    );
    if (Array.isArray(m.credits) && m.credits.length) return [prompt, steps, this.credits(m.credits)];
    return [prompt, steps];
  }

  credits(list) {
    return h(
      'section',
      { class: 'sec make credits' },
      h('h3', { class: 'sec-title' }, 'Credits'),
      h(
        'ul',
        { class: 'credit-list' },
        list.map((c) =>
          h(
            'li',
            { class: 'credit' },
            h('p', { class: 'credit-by' }, c.by),
            h(
              'p',
              { class: 'credit-from' },
              c.sources.flatMap((l, i) => (i ? [', ', outside(l)] : [outside(l)])),
              '\u00a0\u00b7 ',
              outside(c.license),
            ),
            c.modified ? h('p', { class: 'credit-mod' }, c.modified) : null,
          ),
        ),
      ),
    );
  }

  controlHints() {
    const filmed = this.stage.filmed;
    const keys = finePointer();
    const rows = keys
      ? [
          ['Play or pause', 'Space'],
          ['Step one frame', '← →'],
          ...(filmed
            ? [['Zoom into the image', zoomKey()]]
            : [
                ['Free camera', 'V'],
                ['Move in free camera', 'W A S D'],
                ['Reset free camera', 'R'],
              ]),
          ...(this.views.available ? [['Next view mode', 'M']] : []),
          ['Full screen', 'F'],
          ['Previous or next scene', '[ ]'],
        ]
      : [
          ['Jump to a moment', 'Drag the timeline'],
          ...(filmed
            ? []
            : [
                ['Explore freely', 'Tap Free'],
                ['Orbit', 'Drag'],
                ['Zoom', 'Pinch'],
                ['Pan', 'Two fingers'],
              ]),
        ];
    const key = (k) => (keys ? k.split(' ').map((x) => h('kbd', {}, x)) : k);
    return h(
      'section',
      { class: 'sec' },
      h('h3', { class: 'sec-title' }, 'Controls'),
      h(
        'ul',
        { class: 'hints' },
        rows.map(([label, k]) => h('li', {}, h('span', {}, label), h('span', { class: 'help-keys' }, key(k)))),
      ),
      keys
        ? h('button', { class: 'more-link', type: 'button', onclick: () => this.toggleHelp(true) }, 'All shortcuts')
        : null,
    );
  }

  paintSheet(y) {
    this.panel.style.transform = `translateY(${y.toFixed(2)}px)`;
    this.panelScrim.style.opacity = clamp(1 - y / (this.sheetH || 1), 0, 1).toFixed(3);
  }

  settleSheet() {
    if (this.sheetAnim) this.sheetAnim.stop();
    this.panel.removeAttribute('data-dragging');
    this.panelScrim.removeAttribute('data-dragging');
    this.panel.style.transform = '';
    this.panelScrim.style.opacity = '';
    this.panel.style.visibility = '';
  }

  sheetStart(y) {
    if (!this.sheet) {
      this.sheet = new Spring(0, { response: 0.32, damping: 1 });
      this.sheetAnim = new Animator(() => {
        const sp = this.sheet;
        if (sp.settled || (sp.target > 0 && sp.value >= 1)) {
          this.settleSheet();
          return;
        }
        this.paintSheet(sp.value * this.sheetH);
      });
      this.sheetAnim.springs.add(this.sheet);
    }
    this.sheetAnim.stop();
    const now = new DOMMatrixReadOnly(
      getComputedStyle(this.panel).transform === 'none' ? undefined : getComputedStyle(this.panel).transform,
    ).m42;
    this.sheetH = this.panel.offsetHeight;
    this.sheetDrag = { y0: y - now, y: now };
    this.sheetV = new VelocityTracker();
    this.sheetV.add(0, y);
    this.panel.setAttribute('data-dragging', '');
    this.panelScrim.setAttribute('data-dragging', '');
    this.paintSheet(now);
  }

  sheetMove(y) {
    let dy = y - this.sheetDrag.y0;
    if (dy < 0) dy = reducedMotion() ? 0 : rubberband(dy, this.sheetH, 0.2);
    this.sheetV.add(0, y);
    this.sheetDrag.y = dy;
    this.paintSheet(dy);
  }

  sheetEnd(cancel) {
    const { y } = this.sheetDrag,
      H = this.sheetH;
    this.sheetDrag = null;
    const v = cancel ? 0 : this.sheetV.velocity.y;
    const off = !cancel && y > 0 && (y + project(v) > H * 0.4 || v > 500) && v > -200;
    this.panelOpen = !off;
    this.root.toggleAttribute('data-panel', !off);
    this.infoBtn.setAttribute('aria-pressed', String(!off));
    this.panel.inert = off;
    if (reducedMotion()) {
      this.settleSheet();
      return;
    }
    this.panel.style.visibility = 'visible';
    const sp = this.sheet;
    sp.set({ response: 0.32, damping: !off && Math.abs(v) > 500 ? 0.85 : 1 });
    sp.value = y / H;
    sp.velocity = v / H;
    sp.target = off ? 1.05 : 0;
    this.sheetAnim.wake();
  }

  bindSheet(head, body) {
    let id = null;
    head.addEventListener('pointerdown', (e) => {
      if (id !== null || this.sheetDrag || wide() || e.button !== 0 || e.target.closest('button')) return;
      id = e.pointerId;
      head.setPointerCapture(id);
      this.sheetStart(e.clientY);
    });
    head.addEventListener('pointermove', (e) => {
      if (e.pointerId === id && this.sheetDrag) this.sheetMove(e.clientY);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      if (this.sheetDrag) this.sheetEnd(e.type === 'pointercancel');
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) head.addEventListener(t, end);

    let pull = null;
    body.addEventListener(
      'touchstart',
      (e) => {
        if (pull && pull.on && this.sheetDrag) this.sheetEnd(true);
        pull =
          e.touches.length === 1 && !wide() && body.scrollTop <= 0
            ? { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false }
            : null;
      },
      { passive: true },
    );
    body.addEventListener(
      'touchmove',
      (e) => {
        if (!pull) return;
        const t = e.touches[0];
        if (!pull.on) {
          const dx = t.clientX - pull.x,
            dy = t.clientY - pull.y;
          if (dy <= 0 || Math.abs(dx) > dy || body.scrollTop > 0 || !e.cancelable) {
            if (dy || dx) pull = null;
            return;
          }
          e.preventDefault();
          if (dy < 6) return;
          pull.on = true;
          this.sheetStart(t.clientY);
        }
        if (e.cancelable) e.preventDefault();
        if (this.sheetDrag) this.sheetMove(t.clientY);
      },
      { passive: false },
    );
    const done = (e) => {
      if (pull && pull.on && this.sheetDrag) this.sheetEnd(e.type === 'touchcancel');
      pull = null;
    };
    body.addEventListener('touchend', done);
    body.addEventListener('touchcancel', done);
  }

  onKey(e) {
    if (this.root.hidden || !this.scene) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))
      return;
    if (e.metaKey || e.ctrlKey || menuOpen()) return;
    const k = e.key;
    if (this.helpOpen) {
      if (k === 'Escape' || k === '?') {
        e.preventDefault();
        this.toggleHelp(false);
      } else if (k === 'Tab') {
        e.preventDefault();
        this.helpEl.querySelector('button').focus();
      }
      return;
    }

    if (this.stage.camMode === 'free' && !e.altKey && this.stage.keyDown(e)) {
      e.preventDefault();
      return;
    }

    if (k === ' ' || e.code === 'Space') {
      if (t && (t.tagName === 'SUMMARY' || (t.tagName === 'BUTTON' && t.matches(':focus-visible')))) return;
      e.preventDefault();
      this.stage.setPlaying(!this.stage.playing);
      this.wake();
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      if (this.views.cancel()) return;
      if (this.stats.open && !(this.panelOpen && !wide())) {
        this.stats.hush = true;
        this.stats.pin(false);
      } else if (this.stage.zoom.s > 1) this.stage.setZoom(1);
      else if (this.panelOpen && !wide()) this.togglePanel(false);
      else if (fullScreenEl()) leaveFullScreen();
      else this.onClose();
      return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (t && t.closest && t.closest('.seg')) return;
      e.preventDefault();
      const dir = k === 'ArrowLeft' ? -1 : 1;
      if (e.shiftKey) this.stage.seek(clamp(this.stage.time + dir, 0, this.stage.duration));
      else this.stage.step(dir);
      this.wake();
      return;
    }
    if (k === ',' || k === '.') {
      this.stage.step(k === ',' ? -1 : 1);
      return;
    }
    if (k === 'v' || k === 'V') {
      if (!this.stage.filmed) this.setCam(this.stage.camModeShown === 'free' ? 'path' : 'free');
      return;
    }
    if (k === 'r' || k === 'R') {
      this.stage.resetFree();
      return;
    }
    if (k === 'i' || k === 'I') {
      this.togglePanel();
      return;
    }
    if (k === 'f' || k === 'F') {
      this.toggleFullscreen();
      return;
    }
    if (k === '[') {
      this.stepScene(-1);
      return;
    }
    if (k === ']') {
      this.stepScene(1);
      return;
    }
    if (k === 'h' || k === 'H') {
      this.root.toggleAttribute('data-hide-ui');
      return;
    }
    if (k === 'l' || k === 'L') {
      this.stage.loop = !this.stage.loop;
      toast(this.stage.loop ? 'Loop on' : 'Loop off', { icon: 'loop' });
      return;
    }
    if (k === '0') {
      this.stage.seek(0);
      return;
    }
    if (k === '?') {
      this.toggleHelp(true);
      return;
    }
    if (k === 'm' || k === 'M') {
      if (!e.repeat && !e.altKey) {
        this.views.cycle(e.shiftKey ? -1 : 1);
        this.wake();
      }
      return;
    }
    if (k === 'g' || k === 'G') {
      this.stats.toggle();
      this.wake();
      return;
    }
  }

  onKeyUp(e) {
    this.stage.keyUp(e);
  }

  toggleHelp(on) {
    if (on && this.helpOpen) return;
    this.helpOpen = on;
    if (!on) {
      if (!this.helpEl) return;
      const el = this.helpEl;
      this.helpEl = null;
      if (el.contains(document.activeElement) && this.helpFrom?.isConnected)
        this.helpFrom.focus({ preventScroll: true });
      if (byKeyboard()) el.remove();
      else {
        el.removeAttribute('data-open');
        el.inert = true;
        setTimeout(() => el.remove(), 180);
      }
      return;
    }
    this.helpFrom = document.activeElement;
    const rows = [
      ['Space', 'Play or pause'],
      ['← →', 'Step one frame'],
      ['Shift ← →', 'Step one second'],
      ['0', 'Back to start'],
      ['V', 'Free camera on or off'],
      ['W A S D', 'Move in free camera'],
      ['Q E', 'Move down or up'],
      ['R', 'Reset free camera'],
      ...(this.views.available
        ? [
            ['M', 'Next view mode'],
            ['Shift M', 'Previous view mode'],
          ]
        : []),
      [zoomKey(), 'Zoom into the image'],
      ['L', 'Loop on or off'],
      ['I', 'About this scene'],
      ['F', 'Full screen'],
      ['H', 'Hide controls'],
      ['G', 'Frame stats'],
      ['[ ]', 'Previous or next scene'],
      ['Esc', 'Back to scenes'],
    ];
    const card = h(
      'div',
      { class: 'help-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keyboard shortcuts', tabindex: '-1' },
      h(
        'div',
        { class: 'help-head' },
        h('h2', {}, 'Keyboard shortcuts'),
        h('button', {
          class: 'btn btn-icon btn-ghost',
          type: 'button',
          'aria-label': 'Close',
          html: icon('close', 18),
          onclick: () => this.toggleHelp(false),
        }),
      ),
      h(
        'div',
        { class: 'help-grid' },
        rows.map(([k, v]) =>
          h(
            'div',
            { class: 'help-row' },
            h('span', {}, v),
            h(
              'span',
              { class: 'help-keys' },
              k.split(' ').map((x) => h('kbd', {}, x)),
            ),
          ),
        ),
      ),
    );
    const el = h('div', { class: 'help' }, card);
    el.addEventListener('click', (e) => {
      if (e.target === el) this.toggleHelp(false);
    });
    this.root.append(el);
    this.helpEl = el;
    if (byKeyboard()) el.setAttribute('data-instant', '');
    else el.getBoundingClientRect();
    el.setAttribute('data-open', '');
    card.focus({ preventScroll: true });
  }

  leave() {
    this.stage.clear();
    this.views.ask('');
    this.stats.stop();
    this.views.sync();
    this.stage.resetCamera();
    this.sheetDrag = null;
    if (!wide()) {
      this.settleSheet();
      this.panelOpen = false;
      this.applyPanel(true);
    }
    clearTimeout(this.idleT);
    clearTimeout(this.hintT);
    this.stopLoading();
    this.hideNotice();
    this.badge.clear();
    this.poster.querySelector('video')?.remove();
    this.root.removeAttribute('data-loading');
    this.scene = null;
    closeMenu();
    clearToast();
    if (fullScreenEl()) leaveFullScreen();
    this.toggleHelp(false);
  }
}
