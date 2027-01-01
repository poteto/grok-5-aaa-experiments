let fn = () => ({ position: [0, 30, 100], target: [0, 30, 0], fovY: 0.8 });
export const setCameraPath = (f) => {
  fn = f;
};
export const authoredCamera = (t) => fn(Math.max(0, t));
