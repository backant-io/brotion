// node check.cjs FILE...: says what is wrong in a recipe, for a writer who cannot see the page
import { readFileSync } from 'node:fs';
import { readRecipe } from '../model';
let bad = 0;
for (const f of process.argv.slice(2)) {
  const text = readFileSync(f, 'utf8'), r = readRecipe(text), p = [...r.problems];
  if (!/^\s*# dashboard\b/.test(text)) p.unshift('The first line must be "# dashboard".');
  bad += p.length;
  console.log(p.length ? p.map(x => `${f}: ${x}`).join('\n') : `${f}: correct, ${r.widgets.length} parts`);
}
process.exit(bad ? 1 : 0);
