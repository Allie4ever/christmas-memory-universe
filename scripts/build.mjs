import { copyFile, cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/src', { recursive: true });
await copyFile('index.html', 'dist/index.html');
const modules = ['album.js', 'app.js', 'art.js', 'gestures.js', 'offline.js', 'scene.js', 'style.css'];
for (const file of modules) await copyFile('src/' + file, 'dist/src/' + file);
const vendorFiles = await readdir('vendor').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return [];
});
if (vendorFiles.length) await cp('vendor', 'dist/vendor', { recursive: true, filter: path => !/\.(memoryalbum|zip|mp4|mp3)$/i.test(path) });
await writeFile('dist/.nojekyll', '');
console.log('Built the public site in dist/.');
