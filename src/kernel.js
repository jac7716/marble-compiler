import Module from 'manifold-3d';

/** Load the geometry kernel. In the browser build the wasm bytes are passed in. */
export async function loadKernel(options) {
  const kernel = await Module(options);
  kernel.setup();
  return kernel;
}
