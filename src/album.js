const signature = 'CMU-ALBUM\u0001';
const encoder = new TextEncoder();
export const maxPhotos = 100;
export const maxAlbumBytes = 260 * 1024 * 1024;
const maxPhotoBytes = 12 * 1024 * 1024;
const maxAudioBytes = 30 * 1024 * 1024;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const audioTypes = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/aac', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/flac', 'audio/webm']);

export const defaults = Object.freeze({
  name: 'Christmas Memory Universe',
  recipient: 'My Dearest Friend',
  envelopeTo: 'To {name}',
  envelopeNote: 'A little universe of our memories.',
  welcome: 'Some memories deserve a place among the stars.',
  greeting: 'Merry Christmas,\nmy dear.',
  dedication: 'Some moments become memories.\nSome memories become stars.\nSome people become a little universe of their own.',
  ending: 'If I could collect every beautiful moment we shared,\nI would turn them into stars,\nand build a little universe just for us.\n\nMerry Christmas.\nHere’s to the memories still waiting for us.',
  endingEnabled: true,
  treeColor: '#f7bb77',
  particleColor: '#dca2f5',
  frame: 'cream',
  speed: 1,
  density: 1,
  snow: true,
  volume: .45
});

const sampleDetails = [
  ['01', 'A winter evening', 'When the sky turned the color of mulled wine.'],
  ['02', 'Under the same sky', 'We stayed out a little longer just to see the stars.'],
  ['03', 'The long way home', 'We took the scenic route, as usual.'],
  ['04', 'December light', 'The afternoon ended in gold.'],
  ['05', 'A sky full of wishes', 'There were more stars than we could count.'],
  ['06', 'Somewhere quiet', 'I remember how still everything felt.'],
  ['07', 'Before the snow', 'We watched the clouds until the first flakes fell.'],
  ['08', 'The last light', 'A little moment I wish I could keep.']
];

export function newAlbum() {
  return {
    settings: { ...defaults },
    photos: sampleDetails.map(([id, title, story], sample) => ({
      id: 'sample-' + id, title, date: '', story, sample, cropX: 50, cropY: 50, cropZoom: 1, width: 800, height: 640
    })),
    audio: null
  };
}

function number(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function sanitizeSettings(value) {
  const result = { ...defaults };
  for (const [key, fallback] of Object.entries(defaults)) {
    const raw = value?.[key];
    if (typeof fallback === 'boolean' && typeof raw === 'boolean') result[key] = raw;
    if (typeof fallback === 'string' && typeof raw === 'string') result[key] = raw.slice(0, key === 'ending' ? 5000 : 700);
  }
  for (const key of ['treeColor', 'particleColor']) {
    if (!/^#[0-9a-f]{6}$/i.test(result[key])) result[key] = defaults[key];
  }
  if (!['cream', 'rose', 'gold'].includes(result.frame)) result.frame = defaults.frame;
  result.speed = number(value?.speed, .45, 1.75, 1);
  result.density = number(value?.density, .32, 1.35, 1);
  result.volume = number(value?.volume, 0, 1, .45);
  return result;
}

function photoFields(photo) {
  return {
    id: String(photo.id || '').slice(0, 80),
    title: typeof photo.title === 'string' ? photo.title.slice(0, 150) : '',
    date: typeof photo.date === 'string' ? photo.date.slice(0, 30) : '',
    story: typeof photo.story === 'string' ? photo.story.slice(0, 2000) : '',
    cropX: number(photo.cropX, 0, 100, 50),
    cropY: number(photo.cropY, 0, 100, 50),
    cropZoom: number(photo.cropZoom, 1, 2.5, 1),
    width: number(photo.width, 1, 4096, 800),
    height: number(photo.height, 1, 4096, 640)
  };
}

export function packAlbum(album) {
  const parts = [];
  const add = (blob, max, formats) => {
    if (!(blob instanceof Blob) || !formats.has(blob.type) || blob.size === 0 || blob.size > max) {
      throw new Error('A media file is invalid or exceeds the size limit.');
    }
    parts.push(blob);
    return { bytes: blob.size, type: blob.type };
  };
  if (album.photos.length > maxPhotos) throw new Error('This album has too many photos.');
  const photos = album.photos.map(photo => ({
    ...photoFields(photo),
    ...(Number.isInteger(photo.sample)
      ? { sample: photo.sample }
      : { image: add(photo.image, maxPhotoBytes, imageTypes), thumb: add(photo.thumb, maxPhotoBytes, imageTypes) })
  }));
  const audio = album.audio ? add(album.audio, maxAudioBytes, audioTypes) : null;
  const header = encoder.encode(JSON.stringify({ version: 1, settings: sanitizeSettings(album.settings), photos, audio }));
  const headerLength = new Uint8Array(4);
  new DataView(headerLength.buffer).setUint32(0, header.byteLength);
  const result = new Blob([signature, headerLength, header, ...parts], { type: 'application/octet-stream' });
  if (result.size > maxAlbumBytes) throw new Error('The full album exceeds the 260 MB limit.');
  return result;
}

export async function unpackAlbum(file, progress = () => {}, validatePhoto = () => {}) {
  if (!file || file.size < signature.length + 4 || file.size > maxAlbumBytes) {
    throw new Error('Choose a .memoryalbum file under 260 MB.');
  }
  const prefix = await file.slice(0, signature.length + 4).arrayBuffer();
  if (new TextDecoder().decode(prefix.slice(0, signature.length)) !== signature) {
    throw new Error('This file is not a Christmas Memory Universe album.');
  }
  const length = new DataView(prefix).getUint32(signature.length);
  let offset = prefix.byteLength + length;
  if (length > 2 * 1024 * 1024 || offset > file.size) throw new Error('The album header is damaged.');
  const manifest = JSON.parse(await file.slice(prefix.byteLength, offset).text());
  if (manifest?.version !== 1) throw new Error('This album was made with an unsupported format version.');
  if (!Array.isArray(manifest.photos) || manifest.photos.length > maxPhotos) throw new Error('The album photo list is invalid.');
  const take = (entry, max, formats) => {
    if (!entry || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > max ||
        !formats.has(entry.type) || offset + entry.bytes > file.size) throw new Error('A media entry is damaged.');
    const part = file.slice(offset, offset + entry.bytes, entry.type);
    offset += entry.bytes;
    return part;
  };
  const photos = [];
  const ids = new Set();
  for (const record of manifest.photos) {
    const photo = photoFields(record);
    if (!photo.id || ids.has(photo.id)) throw new Error('The album contains an invalid photo ID.');
    ids.add(photo.id);
    if (Number.isInteger(record.sample) && record.sample >= 0 && record.sample < sampleDetails.length) {
      photo.sample = record.sample;
    } else {
      photo.image = take(record.image, maxPhotoBytes, imageTypes);
      photo.thumb = take(record.thumb, maxPhotoBytes, imageTypes);
      await validatePhoto(photo);
    }
    photos.push(photo);
    progress(Math.round(photos.length / Math.max(1, manifest.photos.length) * 90));
  }
  const audio = manifest.audio ? take(manifest.audio, maxAudioBytes, audioTypes) : null;
  if (offset !== file.size) throw new Error('The album contains unexpected data.');
  return { settings: sanitizeSettings(manifest.settings), photos, audio };
}

let database;
function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('christmas-memory-universe-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('albums');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close any other open tabs for this album.'));
  });
  return database;
}

export async function loadAlbum(key = 'current') {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('albums').objectStore('albums').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveAlbum(value, key = 'current', creating = false) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const txn = db.transaction('albums', 'readwrite');
    txn.oncomplete = resolve;
    txn.onabort = () => reject(txn.error || new Error('The save was interrupted.'));
    const store = txn.objectStore('albums');
    if (value && key !== 'current' && !creating) {
      const check = store.getKey(key);
      check.onsuccess = () => {
        if (check.result === undefined) txn.abort();
        else write();
      };
    } else write();
    function write() {
    if (value) {
      store.put({...value, schemaVersion: 2}, key);
      store.put({key, name: value.settings.name, updated: Date.now()}, 'project:' + key);
    } else {
      store.delete(key);
      store.delete('project:' + key);
    }
    }
  });
}

function resized(blob, maxSide) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#262131';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(bytes => {
        if (!bytes) return reject(new Error('The photo could not be saved.'));
        resolve({ bytes, width: canvas.width, height: canvas.height });
      }, 'image/jpeg', maxSide > 500 ? .89 : .85);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Choose a photo this browser can open, such as JPEG, PNG, or WebP.'));
    };
    image.src = url;
  });
}

export async function preparePhoto(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size > 45 * 1024 * 1024) {
    throw new Error('Choose a raster photo under 45 MB.');
  }
  const full = await resized(file, 2200);
  const thumbnail = await resized(full.bytes, 420);
  return {
    id: crypto.randomUUID(), title: '', date: '', story: '', cropX: 50, cropY: 50, cropZoom: 1,
    width: full.width, height: full.height, image: full.bytes, thumb: thumbnail.bytes
  };
}

export async function validateImageBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth > 4096 || image.naturalHeight > 4096) throw new Error('A photo exceeds the supported resolution.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function validAudio(file) {
  return file && audioTypes.has(file.type) && file.size > 0 && file.size <= maxAudioBytes;
}

export function fadeVolume(initial, target, elapsed) {
  const progress = Math.max(0, Math.min(1, elapsed / 520));
  return Math.max(0, Math.min(1, initial + (target - initial) * progress));
}

export async function listProjects() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('albums').objectStore('albums').getAll(IDBKeyRange.bound('project:', 'project:~'));
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated - a.updated));
    request.onerror = () => reject(request.error);
  });
}
