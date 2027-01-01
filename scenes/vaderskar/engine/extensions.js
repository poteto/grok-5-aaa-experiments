import { installExtras as vkInstallExtras } from './extras/index.js';
import { installOutdoorDetail as vkInstallOutdoor } from './outdoor-detail/index.js';
import { installDspeedCuts as vkInstallDspeedCuts } from './dspeed-cuts/index.js';
import { installPerf as vkInstallLB } from './dspeed-load/index.js';
import { installLoad2 as vkInstallL2 } from './dspeed-load2/index.js';
import { installDspeedLight as vkInstallDspeedLight } from './dspeed-light/index.js';
import { installDspeed as vkInstallDspeed } from './dspeed/index.js';

import { GI_PARAMS, installGI } from './light/gi.js';
import { CONTACT_PARAMS, installContact } from './light/contact.js';
import { SLICES, SLICE_PARAMS } from './light/shade.js';
import { CANOPY_PARAMS, installCanopy } from './light/canopy.js';
export const EXTENSION_PARAMS = { ...GI_PARAMS, ...CONTACT_PARAMS, ...SLICE_PARAMS, ...CANOPY_PARAMS };
export async function installExtensions(E) {
  E.lateInit ||= [];
  vkInstallExtras(E);
  E.lateInit ||= [];
  vkInstallOutdoor(E);
  for (const [m] of SLICES) await m.install?.(E);
  await installGI(E);
  await installCanopy(E);
  const contact = installContact(E);
  contact.catch(() => {});
  const wait = () => contact;
  wait.label = 'contact.compile';
  E.lateInit.push(wait);
  vkInstallDspeed(E);
  vkInstallDspeedLight(E);
  vkInstallL2(E);
  vkInstallLB(E);
  vkInstallDspeedCuts(E);
}
