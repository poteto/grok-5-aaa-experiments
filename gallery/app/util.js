export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const byKeyboard = () => document.documentElement.hasAttribute('data-keys');
export const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

export function fmtTime(t, precise = true) {
  if (!Number.isFinite(t)) t = 0;
  t = Math.max(0, precise ? Math.round(t * 100) / 100 : t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  const ss = precise ? s.toFixed(2).padStart(5, '0') : String(Math.floor(s)).padStart(2, '0');
  return `${m}:${ss}`;
}

export const fmtLength = (t) => fmtTime(Math.round(t), false);

export function fmtLengthWords(t) {
  const n = Math.round(t);
  if (n < 60) return plural(n, 'second');
  const m = Math.floor(n / 60),
    s = n % 60;
  return plural(m, 'minute') + (s ? ' ' + plural(s, 'second') : '');
}

export function apiName(api) {
  const a = String(api || '').toLowerCase();
  const gpu = a.includes('webgpu'),
    gl = a.includes('webgl');
  if (gpu && gl) return 'WebGPU or WebGL2';
  if (gpu) return 'WebGPU';
  if (a === 'webgl') return 'WebGL';
  if (gl) return 'WebGL2';
  if (a === 'canvas' || a === '2d') return 'Canvas';
  return api ? String(api) : '';
}

export function fmtMs(ms) {
  if (ms == null || !Number.isFinite(ms)) return '–';
  return ms >= 1000 ? (ms / 1000).toFixed(ms >= 10000 ? 0 : 1) + ' s' : Math.round(ms) + ' ms';
}

export function plural(n, one) {
  return `${n} ${n === 1 ? one : one + 's'}`;
}

export const isLocal = (src) =>
  typeof src === 'string' && /^[\w.-]+(\/[\w.%~-]+)*$/.test(src) && !src.split('/').includes('..');

export function creditLink(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? url : null;
  } catch {
    return null;
  }
}

export const rootUrl = (path) => new URL(path, new URL('../', import.meta.url)).href;

export function recall(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function keep(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export class Spring {
  constructor(value = 0, { response = 0.35, damping = 1 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.set({ response, damping });
  }
  set({ response = this.response, damping = this.damping }) {
    this.response = response;
    this.damping = damping;
    const w = (2 * Math.PI) / response;
    this.k = w * w;
    this.c = 2 * damping * w;
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.value - this.target) - this.c * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
  get settled() {
    return Math.abs(this.value - this.target) < 1e-4 && Math.abs(this.velocity) < 1e-3;
  }
  jump(v) {
    this.value = this.target = v;
    this.velocity = 0;
  }
}

export class Animator {
  constructor(onFrame) {
    this.onFrame = onFrame;
    this.springs = new Set();
    this.raf = 0;
    this.last = 0;
  }
  wake() {
    if (this.raf) return;
    this.last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      let moving = false;
      for (const s of this.springs) {
        if (!s.settled) {
          s.step(dt);
          moving = true;
        } else if (s.value !== s.target) {
          s.jump(s.target);
        }
      }
      this.onFrame();
      this.raf = moving ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

export function project(v, rate = 0.998) {
  return ((v / 1000) * rate) / (1 - rate);
}

export function rubberband(over, dim, c = 0.55) {
  return (over * dim * c) / (dim + c * Math.abs(over));
}

export class VelocityTracker {
  constructor() {
    this.s = [];
  }
  reset() {
    this.s = [];
  }
  add(x, y, t = performance.now()) {
    this.s.push({ x, y, t });
    while (this.s.length > 2 && t - this.s[0].t > 100) this.s.shift();
  }
  get velocity() {
    if (this.s.length < 2) return { x: 0, y: 0 };
    const a = this.s[0],
      b = this.s[this.s.length - 1];
    const dt = (b.t - a.t) / 1000;
    if (dt <= 0 || performance.now() - b.t > 100) return { x: 0, y: 0 };
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }
}
