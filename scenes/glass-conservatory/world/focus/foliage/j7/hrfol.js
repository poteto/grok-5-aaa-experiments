import { host, kitOnly } from '../../../heir/plant/foliage.js';
import f0 from './fern/index.js';
import f1 from './form/index.js';
import * as k2 from './palm/kit.js';
import f2 from './palm/index.js';
import * as k3 from './atelier-fern/_pub.js';
import { fam as f3 } from './atelier-fern/_fam.js';
import { host as h3 } from './atelier-fern/_rt.js';
import { fam as f4 } from './atelier-flowers/_fam.js';
import { host as h4 } from './atelier-fern/_rt.js';
import { fam as f5 } from './atelier-treefern/_fam.js';
import { host as h5 } from './atelier-fern/_rt.js';
import * as k6 from './atelier-vine/_pub.js';
import { fam as f6 } from './atelier-vine/_fam.js';
import { host as h6 } from './atelier-fern/_rt.js';
import { hrForget as g0 } from './atelier-fern/light.js';
import { hrForget as g1 } from './atelier-fern/next/light.js';
export function install(S, T) {
  S['fern'] = host(
    {
      id: 'botanist_fern',
      team: 'botanist',
      family: 'fern',
      src: 'botanist/drop-03',
      mode: 1,
      hasSwap: true,
      bot: 1,
      kit: 'botfern',
    },
    'fern',
    () => f0,
    S,
    null,
    T,
  );
  S['form'] = host(
    {
      id: 'botanist_form',
      team: 'botanist',
      family: 'form',
      src: 'botanist/drop-03',
      mode: 1,
      hasSwap: true,
      bot: 1,
      kit: 'form',
    },
    'form',
    () => f1,
    S,
    null,
    T,
  );
  S['palm'] = host(
    {
      id: 'botanist_palm',
      team: 'botanist',
      family: 'palm',
      src: 'botanist/drop-03',
      mode: 1,
      hasSwap: true,
      bot: 1,
      kit: 'palm',
      pins: {
        ids: {
          kentia: ['palm', 3.2],
          areca: ['palm', 2.8],
          'kentia-young': ['palm', 1.8],
          'kentia-old': ['palm', 5],
          'areca-young': ['palm', 1.7],
          'areca-old': ['palm', 4.5],
        },
      },
    },
    'palm',
    () => f2,
    S,
    k2,
    T,
  );
  S['at_fern'] = host(
    {
      id: 'atelier_fern',
      team: 'atelier',
      family: 'fern',
      src: 'atelier/drop-03',
      mode: 1,
      hasSwap: true,
      kit: 'fern',
      tune: { 'atp_chain-wing': 0 },
      pins: { ids: { lady: ['fern', 1.2], male: ['fern', 0.65], maid: ['maidenhair', 0.4] } },
    },
    'at_fern',
    (st) =>
      st === 2
        ? h3('at_fern', [{ ...f3, mod: kitOnly(f3.mod), swap: undefined, parts: undefined }])
        : h3('at_fern', [f3]),
    S,
    k3,
    T,
  );
  S['at_flowers'] = host(
    {
      id: 'atelier_flowers',
      team: 'atelier',
      family: 'flowers',
      src: 'atelier/drop-03',
      mode: 1,
      hasSwap: true,
      flowers: 1,
      kit: 'flowers',
    },
    'at_flowers',
    (st) =>
      st === 2
        ? h4('at_flowers', [{ ...f4, mod: kitOnly(f4.mod), swap: undefined, parts: undefined }])
        : h4('at_flowers', [f4]),
    S,
    null,
    T,
  );
  S['at_treefern'] = host(
    {
      id: 'atelier_treefern',
      team: 'atelier',
      family: 'treefern',
      src: 'atelier/drop-03',
      mode: 1,
      hasSwap: true,
      kit: 'treefern',
    },
    'at_treefern',
    (st) =>
      st === 2
        ? h5('at_treefern', [{ ...f5, mod: kitOnly(f5.mod), swap: undefined, parts: undefined }])
        : h5('at_treefern', [f5]),
    S,
    null,
    T,
  );
  S['at_vine'] = host(
    {
      id: 'atelier_vine',
      team: 'atelier',
      family: 'vine',
      src: 'atelier/drop-03',
      mode: 1,
      hasSwap: true,
      kit: 'vine',
      pins: { ids: { climber: ['climber', 4], hanging: ['hanging', 1.6] } },
    },
    'at_vine',
    (st) =>
      st === 2
        ? h6('at_vine', [{ ...f6, mod: kitOnly(f6.mod), swap: undefined, parts: undefined }])
        : h6('at_vine', [f6]),
    S,
    k6,
    T,
  );
  return S;
}
export const tools = {
  cutter: async () => {
    const [C, V, S] = await Promise.all([
      import('../../light/veil/clear.js'),
      import('../../light/veil/index.js'),
      import('../../../physics/settle-mesh.js'),
    ]);
    return { clear: C.clear, wells: V.wells, toVolumes: S.toVolumes, volD: S.volD };
  },
  forget: () => {
    g0();
    g1();
  },
};
