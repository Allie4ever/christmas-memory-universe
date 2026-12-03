import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fadeVolume, newAlbum, packAlbum, sanitizeSettings, unpackAlbum } from '../src/album.js';
import { zipFiles } from '../src/offline.js';

test('versioned files preserve order, settings, photo content, and music', async () => {
  const album = newAlbum();
  album.settings.recipient = '星星 ✷';
  album.settings.ending = 'First line\nSecond line';
  album.photos = [
    { ...album.photos[2], sample: undefined, story: '雪夜', image: new Blob(['photo bytes'], { type: 'image/jpeg' }),
      thumb: new Blob(['thumbnail'], { type: 'image/jpeg' }) },
    album.photos[0]
  ];
  album.audio = new Blob(['audio bytes'], { type: 'audio/mpeg' });
  const progress = [];
  const restored = await unpackAlbum(packAlbum(album), value => progress.push(value));
  assert.deepEqual(restored.settings, album.settings);
  assert.deepEqual(restored.photos.map(photo => photo.id), album.photos.map(photo => photo.id));
  assert.equal(restored.photos[0].story, '雪夜');
  assert.equal(await restored.photos[0].image.text(), 'photo bytes');
  assert.equal(await restored.photos[0].thumb.text(), 'thumbnail');
  assert.equal(await restored.audio.text(), 'audio bytes');
  assert.deepEqual(progress, [45, 90]);
});

test('invalid files, truncated media, and trailing bytes are rejected', async () => {
  await assert.rejects(unpackAlbum(new Blob(['incorrect header'])), /not a Christmas/);
  const album = newAlbum();
  album.audio = new Blob(['sound'], { type: 'audio/mpeg' });
  const layout = packAlbum(album);
  await assert.rejects(unpackAlbum(layout.slice(0, layout.size - 1)), /media entry/);
  await assert.rejects(unpackAlbum(new Blob([layout, 'extra'])), /unexpected data/);
});

test('duplicate IDs and unsafe formats cannot be imported', async () => {
  const album = newAlbum();
  album.photos.push(album.photos[0]);
  await assert.rejects(unpackAlbum(packAlbum(album)), /invalid photo ID/);
  album.audio = new Blob(['text'], { type: 'text/html' });
  assert.throws(() => packAlbum(album), /media file/);
});

test('settings constrain values that affect rendering and foreground controls', () => {
  const settings = sanitizeSettings({ treeColor: 'invalid', speed: 99, frame: 'invalid', volume: -9, snow: 'yes' });
  assert.equal(settings.treeColor, '#f7bb77');
  assert.equal(settings.speed, 1.75);
  assert.equal(settings.frame, 'cream');
  assert.equal(settings.volume, 0);
  assert.equal(settings.snow, true);
});

test('offline package produces a valid ZIP local header, central directory and checksum', async () => {
  const zip = await zipFiles([['abc.txt', '123456789']]);
  const view = new DataView(await zip.arrayBuffer());
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(14, true), 0xcbf43926);
  assert.equal(view.getUint16(26, true), 7);
  const directory = 30 + 7 + 9;
  assert.equal(view.getUint32(directory, true), 0x02014b50);
  assert.equal(view.getUint32(directory + 42, true), 0);
  assert.equal(view.getUint32(view.byteLength - 22, true), 0x06054b50);
  assert.equal(view.getUint32(view.byteLength - 6, true), directory);
});

test('audio fades handle early and late animation frames in both directions', () => {
  assert.equal(fadeVolume(0, .45, -3), 0);
  assert.equal(fadeVolume(1, 0, -3), 1);
  assert.equal(fadeVolume(0, .45, 260), .225);
  assert.equal(fadeVolume(.45, 0, 650), 0);
});
