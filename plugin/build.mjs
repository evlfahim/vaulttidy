import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [path.join(root, 'main.ts')],
  bundle: true,
  outfile: path.join(root, 'dist', 'main.js'),
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  external: ['obsidian', 'node:fs', 'node:path'],
  logLevel: 'info',
});

// Copy styles.css into dist so the build output is self-contained.
const { copyFile } = await import('node:fs/promises');
await copyFile(path.join(root, 'styles.css'), path.join(root, 'dist', 'styles.css'));
console.log('Copied styles.css -> dist/styles.css');
