import { readFile, writeFile } from 'node:fs/promises';

const moduleNames = ['album', 'art', 'scene', 'gestures', 'offline', 'app'];
const scopes = [];
for (const name of moduleNames) {
  let source = await readFile('src/' + name + '.js', 'utf8');
  const exports = [];
  source = source.replace(/^import\s+\{([^}]+)\}\s+from\s+'\.\/([a-z]+)\.js';$/gm,
    (_, bindings, dependency) => 'const {' + bindings + '} = modules.' + dependency + ';');
  source = source.replace(/^export (const|function|async function) (\w+)/gm, (_, declaration, id) => {
    exports.push(id);
    return declaration + ' ' + id;
  });
  if (/^(import|export)\s+(?!\()/m.test(source)) throw new Error('Unsupported module statement in ' + name);
  const factory = name === 'app' ? 'async () => {' : '() => {';
  scopes.push('modules.' + name + ' = ' + (name === 'app' ? 'await ' : '') +
    '(' + factory + '\n' + source + '\nreturn {' + exports.join(', ') + '};\n})();');
}
const script = ('const modules = Object.create(null);\n' + scopes.join('\n'))
  .replace(/<\/script/gi, '<\\/script');
const css = await readFile('src/style.css', 'utf8');
let page = (await readFile('index.html', 'utf8'))
  .replace('<html lang="en">', '<html lang="en" data-standalone>')
  .replace('<link rel="stylesheet" href="./src/style.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="./src/app.js"></script>', () => '<script type="module">\n' + script + '\n</script>');
if (process.env.CMU_THREE_PACKAGE && process.argv[2]?.endsWith('gift-runtime.html')) {
  const root = process.env.CMU_THREE_PACKAGE;
  const encode = value => 'data:text/javascript;base64,' + Buffer.from(value).toString('base64');
  const core = encode(await readFile(root + '/build/three.core.js'));
  const engine = (await readFile(root + '/build/three.module.js', 'utf8')).replaceAll('./three.core.js', 'cmu-core');
  const imports = { 'cmu-core': core, 'cmu-engine': encode(engine) };
  const license = await readFile(root + '/LICENSE', 'utf8');
  page = page.replace('</head>', () => '<script type="importmap">' + JSON.stringify({imports}) +
    '</script><!--' + license + '--></head>').replace('data-standalone', 'data-standalone data-inline-engine');
}
await writeFile(process.argv[2] || 'dist/Christmas-Memory-Universe.html', page);
