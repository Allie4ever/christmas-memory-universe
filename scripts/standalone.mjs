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
const page = (await readFile('index.html', 'utf8'))
  .replace('<html lang="en">', '<html lang="en" data-standalone>')
  .replace('<link rel="stylesheet" href="./src/style.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="./src/app.js"></script>', () => '<script type="module">\n' + script + '\n</script>');
await writeFile(process.argv[2] || 'dist/Christmas-Memory-Universe.html', page);
