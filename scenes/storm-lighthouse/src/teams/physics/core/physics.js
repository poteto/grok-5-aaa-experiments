import { CollisionWorld, KIND, KIND_NAMES } from './collision.js';
import { WindField } from './wind.js';
import { VegetationField } from './veg.js';
import { World } from './core.js';
import { Track } from './track.js';
import { particleBodies, makeSeeker } from './seek.js';

export function waterHook(src) {
  if (src == null) return null;
  if (typeof src === 'number')
    return (x, z, t, o) => {
      o[0] = src;
      o[1] = o[2] = o[3] = 0;
      return o;
    };
  if (typeof src === 'function')
    return (x, z, t, o) => {
      o[0] = NaN;
      o[1] = o[2] = o[3] = 0;
      const r = src(x, z, t, o);
      if (r === null || r === false) return null;
      if (typeof r === 'number') o[0] = r;
      else if (r && r !== o) {
        if (r.length >= 1) {
          o[0] = r[0];
          o[1] = r[1] || 0;
          o[2] = r[2] || 0;
          o[3] = r[3] || 0;
        } else {
          o[0] = r.height ?? r.h;
          const v = r.velocity ?? r.vel;
          if (v) {
            o[1] = v[0];
            o[2] = v[1];
            o[3] = v[2];
          }
        }
      }
      return o[0] === o[0] && o[0] > -Infinity ? o : null;
    };
  return (x, z, t, o) => {
    const s = src.get ? src.get() : src;
    if (!s || !s.heightAt) return null;
    const h = s.heightAt(x, z, t);
    if (!Number.isFinite(h)) return null;
    o[0] = h;
    o[1] = o[2] = o[3] = 0;
    if (s.velocityAt) {
      const v = s.velocityAt(x, z, t);
      if (v) {
        o[1] = v[0];
        o[2] = v[1];
        o[3] = v[2];
      }
    } else if (s.grid && s.grid.at && s.grid.at.length >= 4) {
      o[2] = s.grid.at(x, z, t, 1);
      o[1] = s.grid.at(x, z, t, 2);
      o[3] = s.grid.at(x, z, t, 3);
    } else o[2] = (s.heightAt(x, z, t + 0.05) - s.heightAt(x, z, t - 0.05)) * 10;
    return o;
  };
}

export function createPhysics(o = {}) {
  const g = o.gravity ?? 9.81,
    loop = o.loop ?? 24,
    looping = o.looping ?? true,
    wrap = (t) => (looping ? ((t % loop) + loop) % loop : t);
  let cw = o.collision || null;
  if (!cw) {
    const st = o.station || {},
      co = { ...(o.collisionOptions || {}) };
    const top = st.top,
      ground = st.ground;
    const host = st.collision;
    if (st.world && st.world.meshes && st.world.meshes.length && co.meshes !== false) {
      if (typeof st.world.info?.surfaceKind === 'function') co.kindHint ||= st.world.info.surfaceKind;
      if (top) {
        co.base ||= top.at;
        co.fallback ??= -50;
      }
      if ((ground || top) && co.floor === undefined) co.floor = (ground || top).at;
      cw = new CollisionWorld(co).addMeshes(st.world);
    } else cw = new CollisionWorld(co);
    if (!cw.pending.length) {
      if (host?.grid?.heights) cw.addHeightGrid(host.grid);
      else if (top || ground) cw.addHeightGrid(top || ground);
    }
    if (o.meshes) cw.addMeshes(o.meshes);
    if (o.triangles)
      for (const s of Array.isArray(o.triangles) && typeof o.triangles[0] === 'object' ? o.triangles : [o.triangles])
        cw.addTriangles(s);
    for (const gr of o.grid ? [].concat(o.grid) : []) cw.addHeightGrid(gr);
  }
  cw.kindFriction ||= o.kindFriction || [0.6, 0.5, 0.55, 0.7];
  const ensure = () => (cw.built ? cw : cw.build());
  if (!o.lazy) ensure();
  const windField =
    o.wind instanceof WindField
      ? o.wind
      : o.wind === null
        ? null
        : new WindField({ loop, ...(typeof o.wind === 'object' ? o.wind : {}) });
  let windFn = typeof o.wind === 'function' ? o.wind : windField ? windField.sample : null;
  let waterFn = waterHook(o.water);
  const wbuf = [0, 0, 0, 0];
  const world = new World({ gravity: g, ...(o.world || {}) });
  world.setCollision(cw.built ? cw : null);
  const hookWorld = () => {
    world.wind = windFn;
    world.water = waterFn;
  };
  const syncWorld = () => {
    world.setCollision(ensure());
    track = null;
  };
  hookWorld();
  const vegs = [];
  let track = null;
  const ground = o.station?.ground;
  const heightAt = (x, z) => ensure().heightAt(x, z);
  const groundAt = ground ? (x, z) => ground.at(x, z) : heightAt;
  const pushv = [0, 0, 0];
  const impacts = () => (typeof o.impacts === 'function' ? o.impacts() : o.impacts) || [];
  const wdir = windField ? [windField.dx, windField.dz] : [1, 0];
  const impactAt = (x, y, z, t, out = [0, 0, 0]) => {
    out[0] = out[1] = out[2] = 0;
    for (const e of impacts()) {
      const a = wrap(t - e.t),
        R = (e.radius || e.width || 20) * 1.5;
      if (a > 4 || a < 0) continue;
      const dx = x - (e.pos ? e.pos[0] : e.x),
        dz = z - (e.pos ? e.pos[2] : e.z),
        d = Math.hypot(dx, dz);
      if (d > R) continue;
      const f = 40 * (e.strength ?? e.energy ?? 1) * (1 - d / R) * Math.exp(-a * 1.2) * Math.max(0, 1 - y / 40),
        D = e.dir || wdir;
      out[0] += (D[0] * 0.7 + (dx / (d || 1)) * 0.3) * f;
      out[2] += (D[D.length - 1] * 0.7 + (dz / (d || 1)) * 0.3) * f;
      out[1] += f * 0.6;
    }
    return out;
  };
  const legacy = particleBodies({
    gravity: g,
    loop,
    looping,
    impact: impactAt,
    wind: (x, y, z, t, out) => {
      out[0] = out[1] = out[2] = 0;
      return windFn ? windFn(x, y, z, t, out) : out;
    },
    water: (x, z, t, out) => (waterFn ? waterFn(x, z, t, out) : null),
    push: (x, y, z, r) => {
      const c = ensure();
      if (c.nearest(x, y, z, Math.max(r, 0.25)) === -1 || c.q[0] >= r) return null;
      const d = r - c.q[0];
      pushv[0] = c.q[4] * d;
      pushv[1] = c.q[5] * d;
      pushv[2] = c.q[6] * d;
      return pushv;
    },
  });
  if (o.applyImpacts) world.force = (x, y, z, t, out) => impactAt(x, y, z, t, out);
  const api = {
    gravity: g,
    loop,
    looping,
    time: 0,
    anchors: o.station?.world?.info?.anchors || [],
    get collision() {
      return ensure();
    },
    stowMeshes: () => {
      if (!cw.built) cw.stow?.();
    },
    world,
    windField,
    get windWGSL() {
      return windField ? windField.wgsl() : '';
    },
    KIND,
    KIND_NAMES,
    heightAt,
    groundAt,
    kindAt: (x, z) => ensure().kindAt(x, z),
    normalAt: (x, z, out) => ensure().normalAt(x, z, out),
    raycast: (...a) => ensure().raycast(...a),
    closestPoint: (...a) => ensure().closestPoint(...a),
    sphere: (x, y, z, r, out) => ensure().sphere(x, y, z, r, out),
    sweepSphere: (p, r, d, m, out) => ensure().sweepSphere(p, r, d, m, out),
    surfaceBelow: (x, z, y, out) => ensure().surfaceBelow(x, z, y, out),
    sdf: (x, y, z, m) => ensure().sdf(x, y, z, m),
    exportHeightfield: (opts) => ensure().exportHeightfield(opts),
    exportDistanceField: (opts) => ensure().exportDistanceField(opts),
    contact(x, y, z, r = 0) {
      const c = ensure(),
        t = c.nearest(x, y, z, r + 1);
      if (t !== -1) return { depth: r - c.q[0], normal: [c.q[4], c.q[5], c.q[6]], kind: c.q[7] };
      const h = c.heightAt(x, z),
        n = c.normalAt(x, z);
      return {
        depth: Number.isFinite(h) ? (c.ni && y < h ? r - c.sdf(x, y, z, 4) : (h - y) * n[1] + r) : -Infinity,
        normal: n,
        kind: c.kindAt(x, z),
      };
    },
    wind(x, y, z, t = api.time, out = [0, 0, 0]) {
      out[0] = out[1] = out[2] = 0;
      if (windFn) windFn(x, y, z, t, out);
      return out;
    },
    water(x, z, t = api.time, out = [0, 0, 0, 0]) {
      return waterFn ? waterFn(x, z, t, out) : null;
    },
    setWind(fn) {
      windFn = fn instanceof WindField ? fn.sample : fn;
      hookWorld();
      legacy.reset();
      track = null;
    },
    setWater(src) {
      waterFn = waterHook(src);
      hookWorld();
      legacy.reset();
      track = null;
    },
    seaHeightAt: (x, z, t) => (waterFn && waterFn(x, z, t, wbuf) ? wbuf[0] : 0),
    windAt: o.windAt || ((t, out = [0, 0, 0]) => api.wind(0, 10, 0, t, out)),
    gustAt:
      o.gustAt ||
      ((t) =>
        windField
          ? Math.min(1, Math.max(0, 0.5 + windField.gust(0, 0, t) / (4 * windField.intensity * windField.speed || 1)))
          : 0.5),
    impactAt,
    addBody: (d) => (d.rest ? legacy.add(d) : (syncWorld(), world.addBody(d))),
    addRigidBody: (d) => (syncWorld(), world.addBody(d)),
    addVegetation(d = {}) {
      const v = new VegetationField(windField, {
        looping,
        ...d,
        points: d.points || VegetationField.scatter(ensure(), d),
      });
      vegs.push(v);
      return v;
    },
    vegetation: vegs,
    step: (dt) => world.step(dt),
    bake({
      duration = loop,
      fps = 30,
      warmup = 0,
      quantum = 0.002,
      softQuantum,
      repeat = looping && duration === loop,
    } = {}) {
      syncWorld();
      const per = Math.max(1, Math.round(world.hz / fps)),
        rate = world.hz / per;
      world.time = -Math.round(warmup * world.hz) / world.hz;
      const shift = looping ? loop : 0,
        w0 = world.force;
      if (w0) world.force = (x, y, z, t, out) => w0(x, y, z, t < 0 ? t + shift : t, out);
      const wf = world.wind,
        af = world.water;
      if (wf) world.wind = (x, y, z, t, out) => wf(x, y, z, t < 0 ? t + shift : t, out);
      if (af) world.water = (x, z, t, out) => af(x, z, t < 0 ? t + shift : t, out);
      for (let i = Math.round(warmup * world.hz); i > 0; i--) world.tick();
      world.time = 0;
      world.wind = wf;
      world.water = af;
      world.force = w0;
      track = new Track(world, rate, { quantum, softQuantum, loop: repeat });
      track.record();
      for (let f = 0, n = Math.round(duration * rate); f < n; f++) {
        for (let i = 0; i < per; i++) world.tick();
        track.record();
      }
      return track;
    },
    get track() {
      return track;
    },
    setTrack(t) {
      if (t instanceof Track) track = t;
      else {
        track = Track.decode(t);
        track.loop = looping && Math.abs(track.duration - loop) < 0.5 / track.fps;
      }
      return track;
    },
    seek: (t = api.time, out) => (track ? track.sample(t, out) : null),
    createSeeker: (d) => makeSeeker({ loop, looping, ...d }),
    update(fr) {
      api.time = fr.t;
    },
    dispose() {
      legacy.reset();
      track = null;
    },
  };
  for (const k of Object.getOwnPropertyNames(World.prototype))
    if (k.startsWith('add') && k !== 'addBody') api[k] = (d) => (syncWorld(), world[k](d));
  for (const k of ['getBody', 'applyForce', 'applyTorque', 'applyImpulse']) api[k] = (...a) => world[k](...a);
  return api;
}
