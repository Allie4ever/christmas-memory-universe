import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/src', { recursive: true });
let index = await readFile('index.html', 'utf8');
const modules = ['album.js', 'app.js', 'art.js', 'gestures.js', 'offline.js', 'scene.js', 'style.css'];
for (const file of modules) await copyFile('src/' + file, 'dist/src/' + file);
const threePath = process.env.CMU_THREE_PACKAGE;
if (threePath) {
  await mkdir('dist/vendor', { recursive: true });
  for (const file of ['three.module.js', 'three.core.js']) {
    await copyFile(threePath + '/build/' + file, 'dist/vendor/' + file);
  }
  await copyFile(threePath + '/LICENSE', 'dist/vendor/three-LICENSE.txt');
  index = index.replace('</head>', '  <meta name="cmu-three" content="./vendor/three.module.js">\n</head>');
}
await writeFile('dist/index.html', index);
await writeFile('dist/.nojekyll', '');
console.log('Built the public site in dist/.');

import { execFileSync } from 'node:child_process';
execFileSync(process.execPath, ['scripts/standalone.mjs', 'dist/gift-runtime.html']);
