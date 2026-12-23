// Finds the best arrangement and builds its parts without freezing the page.
import { loadKernel } from '../src/kernel.js';
import { designAll, compileAll } from '../src/chain.js';
import { printFiles, chainFiles } from '../src/export.js';

/** `designs` is what an earlier search found. With `print`, the answer is the files to print instead of the parts to show. */
async function work({ source, options, wasm, designs, print }) {
  if (!designs) { designs = designAll(source, options); postMessage({ stage: 'building' }); }
  const kernel = await loadKernel({ wasmBinary: wasm });
  // Files are built from scratch, with extra checks, so there is no need for the other parts.
  if (print) { const all = compileAll(null, source, { ...options, designs, parts: designs.diagrams.map(() => []) }); return { files: all.chain ? chainFiles(kernel, all) : printFiles(kernel, all.machines[0]) }; }
  return { designs, parts: compileAll(kernel, source, { ...options, designs }).machines.map((m) => m.parts) };
}

onmessage = async ({ data }) => {
  try {
    const done = await work(data);
    postMessage(done, done.parts ? done.parts.flat().flatMap((p) => [p.vertices.buffer, p.triangles.buffer]) : done.files.map((f) => f.data?.buffer).filter(Boolean));
  } catch (error) { postMessage({ error: { name: error.name, message: error.message } }); }
};
