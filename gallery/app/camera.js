import { clamp } from './util.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const UP = [0, 1, 0];

function focusOf(cam) {
  const f = cam && (cam.focusDistance ?? cam.focusDist);
  return typeof f === 'number' && Number.isFinite(f) && f > 0 ? f : null;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function lerpCam(a, b, t) {
  const out = {
    position: a.position.map((v, i) => v + (b.position[i] - v) * t),
    target: a.target.map((v, i) => v + (b.target[i] - v) * t),
    fovY: a.fovY + (b.fovY - a.fovY) * t,
  };
  const fa = focusOf(a) ?? dist(a.position, a.target);
  const fb = focusOf(b) ?? dist(b.position, b.target);
  out.focusDistance = fa + (fb - fa) * t;
  return out;
}

export class FreeCamera {
  constructor() {
    this.target = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0.3;
    this.dist = 10;
    this.fovY = (50 * Math.PI) / 180;
    this.vel = { yaw: 0, pitch: 0 };
    this.keys = new Set();
    this.baseDist = 10;
    this.dragging = false;
  }

  setFrom(cam) {
    let off = sub(cam.position, cam.target);
    const focus = focusOf(cam);
    const d0 = len(off);
    if (focus && d0 > 1e-6 && focus > d0 * 0.05 && focus < d0 * 20) off = mul(off, focus / d0);
    this.dist = Math.max(1e-3, len(off));
    this.baseDist = this.dist;
    this.pitch = Math.asin(clamp(off[1] / this.dist, -1, 1));
    this.yaw = Math.atan2(off[0], off[2]);
    this.target = sub(cam.position, off);
    this.fovY = cam.fovY;
    this.vel = { yaw: 0, pitch: 0 };
  }

  get camera() {
    const cp = Math.cos(this.pitch);
    const off = [
      Math.sin(this.yaw) * cp * this.dist,
      Math.sin(this.pitch) * this.dist,
      Math.cos(this.yaw) * cp * this.dist,
    ];
    return { position: add(this.target, off), target: this.target.slice(), fovY: this.fovY, focusDistance: this.dist };
  }

  get basis() {
    const cam = this.camera;
    const f = norm(sub(cam.target, cam.position));
    const r = norm(cross(f, UP));
    const u = cross(r, f);
    return { f, r, u };
  }

  get orbitRate() {
    return 0.005 * clamp(this.fovY / 0.8, 0.12, 1.2);
  }

  orbit(dx, dy) {
    this.yaw -= dx * this.orbitRate;
    this.pitch = clamp(this.pitch + dy * this.orbitRate, -1.52, 1.52);
  }

  pan(dx, dy, viewH) {
    const { r, u } = this.basis;
    const k = (2 * this.dist * Math.tan(this.fovY / 2)) / Math.max(1, viewH);
    this.target = add(this.target, add(mul(r, -dx * k), mul(u, dy * k)));
  }

  dolly(amount) {
    this.dist = clamp(this.dist * Math.exp(amount), this.baseDist * 0.02, this.baseDist * 40);
  }

  update(dt) {
    let moving = false;
    const decay = Math.exp(-dt * 5);
    if (!this.dragging) {
      if (Math.abs(this.vel.yaw) + Math.abs(this.vel.pitch) > 1e-4) {
        this.yaw += this.vel.yaw * dt;
        this.pitch = clamp(this.pitch + this.vel.pitch * dt, -1.52, 1.52);
        this.vel.yaw *= decay;
        this.vel.pitch *= decay;
        moving = true;
      }
    }
    const k = this.keys;
    if (k.size) {
      const { f, r } = this.basis;
      const fl = norm([f[0], 0, f[2]]);
      let mv = [0, 0, 0];
      if (k.has('KeyW')) mv = add(mv, k.has('ShiftLeft') || k.has('ShiftRight') ? f : fl);
      if (k.has('KeyS')) mv = add(mv, mul(k.has('ShiftLeft') || k.has('ShiftRight') ? f : fl, -1));
      if (k.has('KeyD')) mv = add(mv, r);
      if (k.has('KeyA')) mv = add(mv, mul(r, -1));
      if (k.has('KeyE')) mv = add(mv, UP);
      if (k.has('KeyQ')) mv = add(mv, mul(UP, -1));
      if (len(mv) > 0) {
        const speed = this.baseDist * (k.has('ShiftLeft') || k.has('ShiftRight') ? 1.6 : 0.6);
        this.target = add(this.target, mul(norm(mv), speed * dt));
        moving = true;
      }
    }
    return moving;
  }
}
