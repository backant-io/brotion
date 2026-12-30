// node build.mjs: makes dist/ with the page and the preload script. desk.ts, rex.ts and window.ts become a part of the Mac app itself.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import esbuild from 'esbuild';
process.chdir(import.meta.dirname);
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist');
const o = { bundle: true, minify: true, logLevel: 'warning', legalComments: 'eof' };
await esbuild.build({ ...o, entryPoints: ['ui/app.ts', 'ui/app.css'], outdir: 'dist', format: 'iife', target: 'chrome130', loader: { '.ttf': 'file' }, assetNames: '[name]' });
await esbuild.build({ ...o, entryPoints: ['ui/web.ts', 'ui/remote.ts'], outdir: 'dist', format: 'iife', target: 'chrome130' });
await esbuild.build({ ...o, entryPoints: ['serve.ts', 'line.ts'], outdir: 'dist', outExtension: { '.js': '.mjs' }, format: 'esm', platform: 'node', target: 'node22', external: ['nodemailer'] });
await esbuild.build({ ...o, entryPoints: ['preload.ts'], outfile: 'dist/preload.js', format: 'cjs', platform: 'node', external: ['electron'] });
copyFileSync('ui/index.html', 'dist/index.html');
