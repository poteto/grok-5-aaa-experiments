import { buildFan } from './fan.js';
import { packRig } from './drive.js';

export function grow({ site, o }) {
  const org = buildFan(site, o || {});
  return { ...org, rig: packRig(org.rig, o?.seed || 1) };
}
