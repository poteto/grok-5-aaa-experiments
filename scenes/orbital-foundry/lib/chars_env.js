export const loadStageMaterials = () => import('../stage/materials.js');
export const loadHost = () => import('../successor/installed.js').catch(() => null);
export const gate = true;
export const defaults = { bake: 60, bakeMB: 1024, bakeAdapt: true };
