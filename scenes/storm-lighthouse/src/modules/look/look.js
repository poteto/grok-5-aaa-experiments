import { LookShadows } from './shadows.js';

export function flashSource(ev) {
  if (ev.kind === 'bolt') {
    const g = ev.ground || ev.pos;
    return [(ev.pos[0] + g[0]) / 2, Math.max(320, g[1] + 250), (ev.pos[2] + g[2]) / 2];
  }
  return [ev.pos[0], Math.min(ev.pos[1], 450), ev.pos[2]];
}

export class LookModule {
  static id = 'look';
  static needs = ['stack'];
  order = 100;
  constructor() {
    this.enabled = true;
  }
  init(ctx) {
    this.ctx = ctx;
    const e = ctx.engine;
    this.enabled = ctx.options.look !== false;
    this.fill = 1.0;
    this.shadows = new LookShadows(e);
    this.grade = { set() {} };
    ctx.services.look = this;
  }
  prepare(enc, fr) {
    if (this.enabled) this.shadows.update(enc, fr, flashSource);
  }
}

export async function installLook(ctx) {
  const e = ctx.engine;
  if (!e || e.lookModule || !e.makeGlobalBG) return e?.lookModule;
  const m = (e.lookModule = new LookModule());
  await e.addModule(m);
  return m;
}
