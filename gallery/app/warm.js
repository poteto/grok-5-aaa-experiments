import { finePointer, isLocal, rootUrl } from './util.js';
import { warmAsked } from './route.js';
import { missingNow } from './support.js';

const REST_MS = 800;
const HOVER_MS = 200;
const OFF = 'gallery.warm.off',
  BUSY = 'gallery.warm.busy';
const OFF_MS = 7 * 864e5;

const get = (k) => {
  try {
    return Number(localStorage.getItem(k)) || 0;
  } catch {
    return 0;
  }
};
const put = (k, v) => {
  try {
    if (v) localStorage.setItem(k, String(v));
    else localStorage.removeItem(k);
  } catch {}
};

function allowed() {
  const q = warmAsked();
  if (q === '0') return false;
  if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return false;
  if (q === '1') return true;
  const ua = navigator.userAgentData;
  if (!finePointer() || !ua || ua.mobile || !ua.brands.some((b) => /Chromium/.test(b.brand))) return false;
  if (navigator.connection?.saveData || (navigator.deviceMemory || 8) < 4) return false;
  // A mark left by a page that ended while warming, long enough ago not to be another tab at work.
  const busy = get(BUSY);
  if (busy && Date.now() - busy > 150000) {
    put(BUSY, 0);
    put(OFF, Date.now());
  }
  return Date.now() - get(OFF) > OFF_MS;
}

const state = { src: null, along: false };
let on = null,
  worker = null,
  featured = null,
  wanted = null,
  away = false,
  timer = 0,
  hover = 0;
const over = new Set(),
  rested = new Set(),
  along = new Set();
const fits = (s) => !!(s && s.warm && s.frame) && !(s.maxPixels > 0) && isLocal(s.warm.src) && !missingNow(s);
const usable = (s) =>
  fits(s) && !over.has(s.warm.src) && (on ??= allowed()) && (s.warm.api !== 'webgpu' || !!navigator.gpu);
const early = (s) => usable(s) && !s.warm.only && !rested.has(s.warm.src);

function idle() {
  if (state.src) put(BUSY, 0);
  state.src = null;
}
function halt() {
  clearTimeout(timer);
  clearTimeout(hover);
  if (worker && state.src) worker.postMessage({ halt: 1 });
  idle();
}
function giveUp(remember) {
  if (remember) put(OFF, Date.now());
  on = false;
  halt();
  if (worker) {
    worker.terminate();
    worker = null;
  }
}
function later(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const r = early(wanted) ? wanted : featured;
    if (!away && early(r)) start(r);
  }, ms);
}

function heard({ data }) {
  if (data.state === 'running') return;
  if (data.state === 'lost') {
    giveUp(true);
    return;
  }
  if (!state.src || rootUrl(state.src) !== data.url || data.state === 'halted') return;
  (state.along || data.state !== 'done' ? over : rested).add(state.src);
  idle();
  if (!away) later(300);
}

function start(r, beside = false) {
  if (document.hidden || !usable(r) || (state.src === r.warm.src && (state.along || !beside))) return;
  try {
    if (!worker) {
      worker = new Worker(new URL('./warm-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = heard;
      worker.onerror = (e) => {
        e.preventDefault();
        giveUp(false);
      };
      addEventListener('pagehide', halt);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) halt();
        else if (!away) later(REST_MS);
      });
    }
    worker.postMessage({ warm: rootUrl(r.warm.src), along: beside });
    state.src = r.warm.src;
    state.along = beside;
    if (r.warm.along || r.warm.only) along.add(r.warm.src);
    put(BUSY, Date.now());
  } catch {
    giveUp(false);
  }
}

export function warmFeatured(r) {
  if (early(r)) featured = r;
}

export function warmOnHover(el, r) {
  if (!early(r)) return;
  const go = () => {
    clearTimeout(hover);
    hover = setTimeout(() => {
      if (away) return;
      wanted = r;
      clearTimeout(timer);
      if (early(r)) start(r);
    }, HOVER_MS);
  };
  const stop = () => clearTimeout(hover);
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'touch') go();
  });
  el.addEventListener('pointerleave', stop);
  el.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible')) go();
  });
  el.addEventListener('focusout', stop);
}

export function resumeWarm() {
  away = false;
  wanted = null;
  halt();
  if (featured) later(REST_MS);
}

export function leaveWarm() {
  away = true;
  if (!along.has(state.src)) {
    halt();
    return;
  }
  clearTimeout(timer);
  clearTimeout(hover);
  timer = setTimeout(halt, 1000);
}

export function joinWarm(r) {
  if (!away) return;
  if ((r.warm?.along || r.warm?.only) && usable(r)) {
    clearTimeout(timer);
    start(r, true);
  } else halt();
}

export function endWarm(r, settled, lost) {
  if (!fits(r)) return;
  if (settled) over.add(r.warm.src);
  if (away && state.src === r.warm.src) {
    if (lost) giveUp(true);
    else halt();
  }
}
