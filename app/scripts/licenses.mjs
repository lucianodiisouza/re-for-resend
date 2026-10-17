// Writes src/data/licenses.json: every package the app ships (dependencies, walked transitively),
// with version and license, for Ajustes > Sobre > Licenças. Run after changing dependencies.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.cwd();
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

// Node resolution: look in node_modules from the requiring package up to the root.
function resolve(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const p = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(p)) return p;
    if (dir === root || !dir.startsWith(root)) return null;
  }
}

const seen = new Map();
const queue = Object.keys(read(join(root, 'package.json')).dependencies ?? {}).map((n) => [n, root]);
while (queue.length) {
  const [name, from] = queue.shift();
  const p = resolve(name, from);
  if (!p) continue;
  const pkg = read(p);
  const key = `${pkg.name}@${pkg.version}`;
  if (seen.has(key)) continue;
  const license =
    typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? pkg.licenses?.[0]?.type ?? 'UNKNOWN');
  seen.set(key, { name: pkg.name, version: pkg.version, license });
  for (const d of Object.keys(pkg.dependencies ?? {})) queue.push([d, dirname(p)]);
}

const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(join(root, 'src/data/licenses.json'), JSON.stringify(list) + '\n');
console.log(`${list.length} packages`);
