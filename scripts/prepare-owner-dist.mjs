import { cp, mkdir, copyFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const root = process.cwd();
const source = resolve(root, 'dist');
const target = resolve(root, 'dist-owner');

await mkdir(target, { recursive: true });
await copyFile(join(source, 'owner.html'), join(target, 'index.html'));
for (const name of await readdir(source)) {
  if (name === 'owner.html' || name === 'index.html') continue;
  await cp(join(source, name), join(target, name), { recursive: true, force: true });
}
console.log('Prepared standalone owner-control web build in dist-owner/');
