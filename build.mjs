// node build.mjs  ->  dist/drawing-atlas.oppx  (install in Open PDF Studio: Extensions > Install from file)
import { build } from 'esbuild';
import fs from 'node:fs';
import { zipStore } from './zip.mjs';

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist/pkg', { recursive: true });
await build({
  entryPoints: ['src/index.js'], bundle: true, format: 'esm', platform: 'browser',
  target: 'es2022', minify: false, outfile: 'dist/pkg/index.js', legalComments: 'eof',
});
// Keep the manifest in index.js and plugin.json in step.
const manifest = JSON.parse(fs.readFileSync('plugin.json', 'utf8'));
const js = fs.readFileSync('dist/pkg/index.js', 'utf8');
if (!js.includes(`version: "${manifest.version}"`)) throw new Error('plugin.json and src/index.js have different versions');
fs.copyFileSync('plugin.json', 'dist/pkg/plugin.json');
fs.copyFileSync('LICENSE', 'dist/pkg/LICENSE');
const files = ['plugin.json', 'index.js', 'LICENSE'].map((n) => ({ name: n, data: fs.readFileSync(`dist/pkg/${n}`) }));
fs.writeFileSync('dist/drawing-atlas.oppx', zipStore(files));
console.log(`dist/drawing-atlas.oppx  ${(fs.statSync('dist/drawing-atlas.oppx').size / 1024).toFixed(1)} KB`);
