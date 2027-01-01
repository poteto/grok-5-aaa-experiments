export const MODULES = [{ name: 'vole', load: () => import('./vole_wrap.js'), after: 'fox' }];

export const MOTION = () => import('./keyed.js');
