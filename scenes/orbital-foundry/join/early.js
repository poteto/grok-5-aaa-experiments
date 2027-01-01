// Runs before the exterior's modules and remembers the page's own GPU submit.
export const pageSubmit = globalThis.GPUQueue?.prototype.submit;
