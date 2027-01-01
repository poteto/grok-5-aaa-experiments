import { installTags } from './contact-tags.js';

export const CONTACT_PARAMS = { 'light.contactQuality': { value: 1, min: 0, max: 3, label: 'Unused' } };

export async function installContact(E) {
  const O = E.host.options || {};
  const opt = O.contactTags;
  const tags = opt === 0 || opt === false || opt === '0' ? { tagged: {}, skipped: [] } : installTags(E);
  E.modules.push({
    name: 'host.contact',
    debug: 0,
    tags,
    field: null,
    dispose() {
      tags.remove?.();
    },
  });
}
