//
import * as S from './surf.js';
import { MOVE_WGSL, MOVE_CALL, MOVE_SHADOW } from './move.js';
import { joinRide } from './ride.js';
import { liteClock } from '../load/lite.js';

export const vsHelp = () => MOVE_WGSL;
export const vsCall = () => MOVE_CALL;
export const vsShadow = () => MOVE_SHADOW;
export const body = (kind) => (kind === 'decal' ? S.decalHelp() : '');
export const decal = (code) => {
  const p = S.decalPre(),
    at = 'let H = rlV(i.bi.y);';
  if (!p) return code;
  return code.includes(at) ? code.replace(at, at + ' ' + p) : code.replace('/*haul-decal*/', p);
};
export function haulDecalGroup(group) {
  const B = S.BINDINGS || [];
  const g = group(
    B.map((b) => b.layout),
    B.map((b) => b.entry),
  );
  return g;
}
export const haulDecalEntries = () => (S.BINDINGS || []).map((b) => b.entry);
export const haulJoin = (rig, ctx, BASE) => {
  const r = joinRide(rig, ctx, BASE);
  liteClock(rig);
  return r;
};
//
//
//
export function haulLod(L) {
  L[2] = [44, 138];
  L[3] = [38, 138];
}
