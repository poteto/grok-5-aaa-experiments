import { rehearse } from './rehearse.js';
import { shotCameras } from './cams.js';

const warn = (st, what, e) => {
  st.notes.push(`${what}: ${(e && e.message) || e}`);
  if (st.cfg.debug) console.warn('speed: ' + what, (e && e.stack) || e);
};

export function startSpeed(S, host) {
  const st = S && S.speed;
  if (!st || !st.armed || !host.ext) return null;
  const C = st.cfg;
  const api = { st };
  const live = () => st.on !== false;
  api.live = live;
  async function plates(R) {
    if (!C.plates || st.plates) return false;
    try {
      const px = S.passCtx;
      if (!px || !R.api) return false;
      const [P, K] = await Promise.all([import('./plates/index.js'), import('./cams.js')]);
      let cams = null;
      try {
        cams = await K.shotCameras(S);
      } catch (e) {
        warn(st, 'cams', e);
      }
      const cfg = C.plates && typeof C.plates === 'object' ? C.plates : {};
      const rec = globalThis.__speedHostRecord;
      let q;
      if (rec && rec.plates) globalThis.__speedHostRecord = undefined;
      try {
        q = P.attach({ R, S, st, cfg, px, host: px.host, cameras: () => cams });
      } finally {
        if (rec) globalThis.__speedHostRecord = rec;
      }
      const Q = await q;
      if (!Q) return false;
      st.plates = Q;
      st.info.plates = Q.info;
      if (Q.info && Q.info.state === 'failed') warn(st, 'plates', Q.info.error || 'failed');
      return true;
    } catch (e) {
      warn(st, 'plates', e);
      return false;
    }
  }
  api.ready = async (R) => {
    if (C.rehearse && !(S.stall2 && S.stall2.fastBoot))
      try {
        await rehearse(
          R,
          S,
          st,
          shotCameras(S).map((c) => c.cam),
        );
      } catch (e) {
        warn(st, 'rehearse', e);
      }
    if (C.plates) {
      if (globalThis.__speedMounts)
        st.mounted = async () => {
          st.mounted = null;
          return plates(R);
        };
      else await plates(R);
    }
  };
  st.core = api;
  return api;
}
