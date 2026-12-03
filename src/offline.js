const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, start) => {
  let n = start;
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

async function checksum(blob) {
  const reader = blob.stream().getReader();
  let value = 0xffffffff;
  while (true) {
    const { done, value: block } = await reader.read();
    if (done) break;
    for (const byte of block) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

export async function zipFiles(entries) {
  const local = [], central = [];
  let offset = 0, centralSize = 0;
  const records = [];
  for (const [name, input] of entries) {
    const data = input instanceof Blob ? input : new Blob([input]);
    const fileName = encoder.encode(name);
    const crc = await checksum(data);
    records.push({ fileName, data, crc });
  }
  for (const { fileName, data, crc } of records) {
    const header = new Uint8Array(30);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x800, true);
    view.setUint16(12, 0x5d18, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.size, true);
    view.setUint32(22, data.size, true);
    view.setUint16(26, fileName.length, true);
    local.push(header, fileName, data);
    const directory = new Uint8Array(46);
    const dir = new DataView(directory.buffer);
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    directory.set(header.subarray(4, 30), 6);
    dir.setUint32(42, offset, true);
    central.push(directory, fileName);
    offset += header.length + fileName.length + data.size;
    centralSize += directory.length + fileName.length;
  }
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, records.length, true);
  view.setUint16(10, records.length, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], { type: 'application/zip' });
}

export async function offlineGift(album, progress) {
  const files = ['index.html', 'src/style.css', 'src/app.js', 'src/album.js', 'src/art.js', 'src/scene.js', 'src/gestures.js', 'src/offline.js'];
  const entries = [['gift.memoryalbum', album]];
  for (const name of files) {
    const response = await fetch(new URL('../' + name, import.meta.url));
    if (!response.ok) throw new Error('The website files could not be added to the offline gift.');
    entries.push([name, await response.blob()]);
    progress('Preparing offline gift · ' + (entries.length - 1) + ' / ' + files.length);
  }
  entries.push(['READ-ME.txt', [
    'Christmas Memory Universe — Offline Gift',
    '',
    '1. Extract the entire ZIP into one folder before opening anything.',
    '2. Open Terminal (macOS) or PowerShell (Windows) in that folder.',
    '3. With Python 3 installed, run:',
    '   macOS:   python3 -m http.server 8000 --bind 127.0.0.1',
    '   Windows: py -m http.server 8000 --bind 127.0.0.1',
    '4. Visit http://localhost:8000/?offline in your browser.',
    '5. Click the seal. To shut down the local server, press Control+C in Terminal.',
    '',
    'The offline gift uses Canvas animations. Mouse and touch controls work offline.',
    'Camera hand tracking and WebGL rendering are available in the connected website.',
    'You can also send just gift.memoryalbum and import it on the connected website.',
    'This ZIP contains private files. Share it directly with your intended recipient.'
  ].join('\n')]);
  return zipFiles(entries);
}
