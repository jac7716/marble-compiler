// Bundles the app, its styles and the geometry kernel into one HTML file that
// works offline, straight from disk.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const { outputFiles: [bundle] } = await build({
  entryPoints: ['app/main.js'], bundle: true, minify: true, write: false,
  format: 'esm', platform: 'browser', target: 'es2022', external: ['module', 'node:*'], loader: { '.wasm': 'binary' },
});
const script = bundle.text.replaceAll('</script', '<\\/script');
const html = readFileSync('app/index.html', 'utf8')
  .replace('/*STYLE*/', () => readFileSync('app/style.css', 'utf8'))
  .replace('/*SCRIPT*/', () => script);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/marble-compiler.html', html);
console.log(`dist/marble-compiler.html, ${Math.round(html.length / 1024)} KB`);
