//
//
//
//
//
//
//
//
//
//
//
import { xf34 } from './track.js';

export const CB = { body: 0, truckF: 1, truckR: 2, wheels: [3, 4, 5, 6], couplerF: 7, couplerR: 8 };
export const CAR_BONES = 9;

/* 
                         
                                            
                                    
                                 
                                                  
                                   
 */
export function carSpec(o) {
  const s = { couplerY: 0.876, ...o };
  s.pivF = -s.truckF;
  s.pivR = -s.truckR;
  s.pinFl = -s.pinF;
  s.pinRl = -s.pinR;
  return s;
}

function setRotZYaw(o, az, ay, x, y, z) {
  const c = Math.cos(az),
    s = Math.sin(az),
    cy = Math.cos(ay),
    sy = Math.sin(ay);
  o[0] = cy * c;
  o[1] = s;
  o[2] = -sy * c;
  o[3] = cy * -s;
  o[4] = c;
  o[5] = -sy * -s;
  o[6] = sy;
  o[7] = 0;
  o[8] = cy;
  o[9] = x;
  o[10] = y;
  o[11] = z;
}
function setYaw(o, a, x, y, z) {
  setRotZYaw(o, 0, a, x, y, z);
}

/*                                                                 */
function relYaw(M, dx, dz) {
  //
  const f = dx * M[0] + dz * M[2];
  const r = dx * M[6] + dz * M[8];
  return Math.atan2(-r, f);
}

/* 
                                     
                                                                                                              
                                                                                                
 */
export function poseCar(spec, st, tp, sRun, loc, aimF, aimR, wheelPhase = 0) {
  loc[CB.body].set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const M = st.M;
  const trucks = [
    [CB.truckF, st.sF, spec.truckF, 0],
    [CB.truckR, st.sR, spec.truckR, 2],
  ];
  for (const [b, s, station, wi] of trucks) {
    //
    const h = spec.truckWB / 2;
    const pa = tp.pos(s + h),
      pb = tp.pos(s - h);
    const yaw = relYaw(M, pa[0] - pb[0], pa[2] - pb[2]);
    //
    const px = -station;
    setYaw(loc[b], yaw, px, 0, 0);
    const c = Math.cos(yaw),
      sn = Math.sin(yaw);
    for (let k = 0; k < 2; k++) {
      const off = k === 0 ? h : -h;
      const wx = px + c * off,
        wz = -sn * off;
      const ang = -(sRun / spec.wheelR) + wheelPhase + k * 1.3 + wi;
      setRotZYaw(loc[CB.wheels[wi + k]], ang, yaw, wx, spec.wheelR, wz);
    }
  }
  //
  for (const [b, pin, aim, dir] of [
    [CB.couplerF, spec.pinF, aimF, 1],
    [CB.couplerR, spec.pinR, aimR, -1],
  ]) {
    let yaw = dir > 0 ? 0 : Math.PI;
    if (aim) {
      const p = xf34(M, [-pin, spec.couplerY, 0]);
      yaw = relYaw(M, aim[0] - p[0], aim[2] - p[2]);
    }
    setYaw(loc[b], yaw, -pin, spec.couplerY, 0);
  }
}
