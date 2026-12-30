// The test page: node dev/build.mjs [--serve]. Reads dev/data.json (your export) or dev/sample.json.
import path from 'node:path';
import esbuild from 'esbuild';
const o = { entryPoints: ['dev/main.tsx'], bundle: true, outdir: 'dev/out', format: 'esm', jsx: 'automatic', loader: { '.woff2': 'dataurl', '.ttf': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
  // AFFiNE has the fonts as fonts/brand/NAME.woff2. Here they are brand/fonts/NAME.ttf
  plugins: [{ name: 'fonts', setup: b => b.onResolve({ filter: /fonts\/brand\// }, a => ({ path: path.resolve('../brand/fonts', path.basename(a.path, '.woff2') + '.ttf') })) }] };
if (process.argv.includes('--serve')) { const c = await esbuild.context(o); const s = await c.serve({ servedir: 'dev', host: '127.0.0.1', port: 8790 }); console.log(`http://localhost:${s.port}`); } else await esbuild.build(o);
