// Bundles the app, its styles and the geometry kernel into one HTML file that
// works offline, straight from disk.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const options = { bundle: true, minify: true, write: false, platform: 'browser', target: 'es2022', external: ['module', 'node:*'] };
// The geometry kernel works out where its wasm file is, although it is handed the bytes. A worker made from text has no address of its own.
const { outputFiles: [worker] } = await build({ ...options, entryPoints: ['app/worker.js'], format: 'iife', define: { 'import.meta.url': '"file:///"' } });
const { outputFiles: [bundle] } = await build({
  ...options,
  entryPoints: ['app/main.js'], format: 'esm', loader: { '.wasm': 'binary' }, define: { WORKER_SOURCE: JSON.stringify(worker.text) },
});
const script = bundle.text.replaceAll('</script', '<\\/script');
const html = readFileSync('app/index.html', 'utf8')
  .replace('/*STYLE*/', () => readFileSync('app/style.css', 'utf8'))
  .replace('/*SCRIPT*/', () => script);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/marble-compiler.html', html);
console.log(`dist/marble-compiler.html, ${Math.round(html.length / 1024)} KB`);
